import {
  FeasibilityVerdict,
  GoalPlanInput,
  GoalPlanResult,
  MarketRecommendation,
  MonteCarloStep,
  PlannedAllocation,
  ReliabilityGrade,
  RiskProfile,
  SportFixtureAnalysis,
} from '../shared/types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function gradeRank(g: ReliabilityGrade): number {
  switch (g) {
    case 'A+':
      return 5;
    case 'A':
      return 4;
    case 'B+':
      return 3;
    case 'B':
      return 2;
    default:
      return 1;
  }
}

// Fast deterministic PRNG + Box-Muller normal with occasional fat-tail shock (Student-t proxy)
function createRng(seed: number) {
  let s = seed >>> 0 || 1337;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const normal = () => {
    const u1 = Math.max(1e-7, next());
    const u2 = next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  const fatTailNormal = () => {
    const z = normal();
    // 5% probability of a 1.8x tail shock (captures realistic market/sports variance)
    return next() < 0.05 ? z * 1.8 : z;
  };
  return { next, normal, fatTailNormal };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp((p / 100) * (sorted.length - 1), 0, sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

const RISK_PARAMS: Record<
  RiskProfile,
  {
    maxCryptoPct: number;
    minCashBufferPct: number;
    maxSingleAssetPct: number;
    sportShareInHybrid: number;
    targetAnnualVol: number;
    maxExpectedAnnualDrift: number;
    stopLossDiscipline: number;
  }
> = {
  PRUDENT: {
    maxCryptoPct: 0,
    minCashBufferPct: 22,
    maxSingleAssetPct: 18,
    sportShareInHybrid: 0.08,
    targetAnnualVol: 0.11,
    maxExpectedAnnualDrift: 0.085,
    stopLossDiscipline: 0.06,
  },
  EQUILIBRE: {
    maxCryptoPct: 12,
    minCashBufferPct: 12,
    maxSingleAssetPct: 20,
    sportShareInHybrid: 0.15,
    targetAnnualVol: 0.17,
    maxExpectedAnnualDrift: 0.135,
    stopLossDiscipline: 0.09,
  },
  DYNAMIQUE: {
    maxCryptoPct: 25,
    minCashBufferPct: 6,
    maxSingleAssetPct: 22,
    sportShareInHybrid: 0.22,
    targetAnnualVol: 0.25,
    maxExpectedAnnualDrift: 0.19,
    stopLossDiscipline: 0.12,
  },
  AGRESSIF: {
    maxCryptoPct: 40,
    minCashBufferPct: 2,
    maxSingleAssetPct: 26,
    sportShareInHybrid: 0.3,
    targetAnnualVol: 0.36,
    maxExpectedAnnualDrift: 0.25,
    stopLossDiscipline: 0.16,
  },
};

export function buildGoalPlan(
  input: GoalPlanInput,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[]
): GoalPlanResult {
  const budget = Math.max(50, Number(input.budgetEur) || 1000);
  const target = Math.max(budget * 1.01, Number(input.targetEur) || budget * 1.25);
  const horizonDays = clamp(Math.round(Number(input.horizonDays) || 180), 7, 1825);
  const years = horizonDays / 365;

  const requiredGainPct = ((target - budget) / budget) * 100;
  const requiredAnnualizedCagrPct = (Math.pow(target / budget, 1 / Math.max(years, 0.05)) - 1) * 100;
  const rp = RISK_PARAMS[input.riskProfile];

  const allocations: PlannedAllocation[] = [];

  // Determine Bourse / Sport / Cash budget split
  const cashPct = input.mode === 'SPORT' ? Math.max(20, rp.minCashBufferPct) : rp.minCashBufferPct;
  const activePct = 100 - cashPct;
  const sportSleevePct =
    input.mode === 'SPORT'
      ? activePct
      : input.mode === 'BOURSE'
        ? 0
        : Math.round(activePct * rp.sportShareInHybrid);
  const marketSleevePct = activePct - sportSleevePct;

  let portfolioAnnualDrift = 0;
  let portfolioAnnualVol = 0;

  // 1. Construct Bourse Sleeve (Inverse-Volatility × Score × Reliability weighting)
  if (marketSleevePct > 0) {
    let eligible = markets
      .filter((m) => m.action === 'STRONG_BUY' || m.action === 'BUY' || m.compositeScore >= 54)
      .filter((m) => (rp.maxCryptoPct === 0 ? m.assetClass !== 'CRYPTO' : true));

    if (eligible.length < 3) {
      eligible = [...markets].filter((m) => (rp.maxCryptoPct === 0 ? m.assetClass !== 'CRYPTO' : true));
    }

    // Rank by risk-adjusted composite score + reliability
    eligible.sort((a, b) => {
      const sa = a.compositeScore * 0.55 + a.reliabilityScore * 0.35 + a.indicators.sharpeRatio * 8;
      const sb = b.compositeScore * 0.55 + b.reliabilityScore * 0.35 + b.indicators.sharpeRatio * 8;
      return sb - sa;
    });

    // Always include at least 1 core ETF for prudent/balanced diversification if available
    const selected: MarketRecommendation[] = [];
    if (input.riskProfile === 'PRUDENT' || input.riskProfile === 'EQUILIBRE') {
      const topEtf = eligible.find((m) => m.assetClass === 'ETF');
      if (topEtf) selected.push(topEtf);
    }

    let cryptoCount = 0;
    const maxAssets = input.riskProfile === 'PRUDENT' ? 5 : 6;
    for (const m of eligible) {
      if (selected.length >= maxAssets) break;
      if (selected.some((s) => s.symbol === m.symbol)) continue;
      if (m.assetClass === 'CRYPTO') {
        if (rp.maxCryptoPct <= 0 || cryptoCount >= 2) continue;
        cryptoCount++;
      }
      selected.push(m);
    }

    // Compute inverse-volatility weighted shares
    const rawWeights = selected.map((m) => {
      const invVol = 1 / Math.max(10, m.indicators.annualizedVolatilityPct);
      const qualityBoost = (m.compositeScore / 60) * (m.reliabilityScore / 75);
      return invVol * qualityBoost;
    });
    const sumRaw = rawWeights.reduce((a, b) => a + b, 0) || 1;

    let cryptoAssigned = 0;
    const finalWeights = selected.map((m, idx) => {
      let w = (rawWeights[idx] / sumRaw) * marketSleevePct;
      w = Math.min(w, rp.maxSingleAssetPct);
      if (m.assetClass === 'CRYPTO') {
        const remainingCrypto = Math.max(0, rp.maxCryptoPct - cryptoAssigned);
        w = Math.min(w, remainingCrypto);
        cryptoAssigned += w;
      }
      return w;
    });

    // Normalize back to marketSleevePct
    const sumFinal = finalWeights.reduce((a, b) => a + b, 0) || 1;
    const scale = marketSleevePct / sumFinal;

    for (let i = 0; i < selected.length; i++) {
      const m = selected[i];
      const wPct = Number((finalWeights[i] * scale).toFixed(1));
      const amount = Number(((budget * wPct) / 100).toFixed(2));
      const slPct = Number(((Math.abs(m.entryPrice - m.stopLoss) / m.entryPrice) * 100).toFixed(1));
      const tpPct = Number(((Math.abs(m.takeProfit2 - m.entryPrice) / m.entryPrice) * 100).toFixed(1));

      // Conservatively shrunk expected annual drift for this asset
      const assetDrift = clamp(
        (m.indicators.annualizedReturnPct / 100) * 0.35 + ((m.compositeScore - 50) / 50) * 0.08,
        0.03,
        rp.maxExpectedAnnualDrift * 1.25
      );
      const assetVol = clamp(m.indicators.annualizedVolatilityPct / 100, 0.08, 0.85);
      const horizonRetPct = Number(((Math.exp(assetDrift * years) - 1) * 100).toFixed(1));

      portfolioAnnualDrift += (wPct / 100) * assetDrift;
      portfolioAnnualVol += Math.pow((wPct / 100) * assetVol, 2);

      allocations.push({
        id: `alloc-mkt-${m.symbol}`,
        category: 'BOURSE',
        label: `${m.symbol} — ${m.name}`,
        symbolOrSport: m.symbol,
        weightPct: wPct,
        amountEur: amount,
        estimatedWinProb: m.winProbability,
        reliabilityGrade: m.reliabilityGrade,
        stopLossPct: slPct,
        takeProfitPct: tpPct,
        expectedReturnHorizonPct: horizonRetPct,
        rationale: `Score ${m.compositeScore}/100 (${m.action}), Sharpe ${m.indicators.sharpeRatio}, Stop ATR -${slPct}% / Cible +${tpPct}%.`,
      });
    }
    // Account for realistic cross-asset correlation (~0.45) when aggregating volatility
    portfolioAnnualVol = Math.sqrt(portfolioAnnualVol * 1.65);
  }

  // 2. Construct Sports Bankroll Sleeve (Value Betting + Fractional Kelly Discipline)
  if (sportSleevePct > 0) {
    const sortedSports = [...sports].sort((a, b) => {
      const sa = (a.bestPick.isValueBet ? 40 : 0) + a.bestPick.expectedValuePct * 3 + a.reliabilityScore;
      const sb = (b.bestPick.isValueBet ? 40 : 0) + b.bestPick.expectedValuePct * 3 + b.reliabilityScore;
      return sb - sa;
    });

    const topSports = sortedSports.slice(0, 4);
    const avgEdge =
      topSports.length > 0
        ? clamp(
            topSports.reduce((acc, s) => acc + Math.max(0, s.bestPick.expectedValuePct), 0) / topSports.length / 100,
            0.008,
            0.045
          )
        : 0.018;
    const avgGrade: ReliabilityGrade = topSports[0]?.reliabilityGrade || 'B';
    const avgProb =
      topSports.length > 0
        ? Number((topSports.reduce((a, s) => a + s.bestPick.modelProbability, 0) / topSports.length).toFixed(1))
        : 55;

    const sportBudget = Number(((budget * sportSleevePct) / 100).toFixed(2));
    const unitStakeEur = Number((sportBudget * (input.riskProfile === 'PRUDENT' ? 0.015 : input.riskProfile === 'EQUILIBRE' ? 0.025 : 0.035)).toFixed(2));

    // Realistic sports betting edge compounds slowly & carries high variance (approx 2.5% ROI on turnover, 1.5 bets/day)
    const betsPerYear = input.riskProfile === 'PRUDENT' ? 220 : input.riskProfile === 'EQUILIBRE' ? 320 : 420;
    const stakeFrac = unitStakeEur / Math.max(1, sportBudget);
    const realisticRoiPerBet = clamp(avgEdge * 0.55, 0.005, 0.032);
    const sportAnnualDrift = clamp(betsPerYear * stakeFrac * realisticRoiPerBet, 0.04, 0.28);
    const sportAnnualVol = clamp(Math.sqrt(betsPerYear) * stakeFrac * 1.08, 0.18, 0.58);

    portfolioAnnualDrift += (sportSleevePct / 100) * sportAnnualDrift;
    portfolioAnnualVol = Math.hypot(portfolioAnnualVol, (sportSleevePct / 100) * sportAnnualVol);

    allocations.push({
      id: 'alloc-sport-bankroll',
      category: 'SPORT',
      label: 'Bankroll Value-Betting Multi-Sports (6 Sports)',
      symbolOrSport: 'FOOT/BASKET/NHL/NFL/TENNIS/RUGBY',
      weightPct: Number(sportSleevePct.toFixed(1)),
      amountEur: sportBudget,
      estimatedWinProb: avgProb,
      reliabilityGrade: avgGrade,
      stopLossPct: Number((rp.stopLossDiscipline * 100).toFixed(0)),
      expectedReturnHorizonPct: Number(((Math.exp(sportAnnualDrift * years) - 1) * 100).toFixed(1)),
      rationale: `Gestion Quart-de-Kelly : mise unitaire conseillée ${unitStakeEur} € (${(stakeFrac * 100).toFixed(1)}% bankroll), uniquement sur Value Bets (+EV) fiabilité ${gradeRank(avgGrade) >= 4 ? 'A/A+' : 'B+/A'}.`,
    });
  }

  // 3. Cash Reserve Cushion (earns ~3% money market yield & reduces drawdown)
  if (cashPct > 0) {
    const cashEur = Number(((budget * cashPct) / 100).toFixed(2));
    portfolioAnnualDrift += (cashPct / 100) * 0.03;
    allocations.push({
      id: 'alloc-cash-reserve',
      category: 'CASH',
      label: 'Réserve de Sécurité & Liquidités (Fonds € / Monétaire)',
      symbolOrSport: 'CASH EUR',
      weightPct: Number(cashPct.toFixed(1)),
      amountEur: cashEur,
      estimatedWinProb: 99,
      reliabilityGrade: 'A+',
      expectedReturnHorizonPct: Number((3 * years).toFixed(1)),
      rationale: `Amortisseur anti-drawdown permettant de saisir les replis techniques sans liquider en perte.`,
    });
  }

  // Blend empirical portfolio volatility with risk profile discipline
  const effectiveDrift = clamp(portfolioAnnualDrift, 0.035, rp.maxExpectedAnnualDrift * 1.15);
  const effectiveVol = clamp(portfolioAnnualVol * 0.7 + rp.targetAnnualVol * 0.3, 0.06, 0.55);

  // 4. Monte Carlo Engine: 2,000 trajectories with fat tails and target-lock stop
  const NUM_SIMS = 2000;
  const numSteps = Math.min(36, Math.max(12, Math.round(horizonDays / 5)));
  const dtYears = years / numSteps;
  const driftStep = (effectiveDrift - 0.5 * effectiveVol * effectiveVol) * dtYears;
  const volStep = effectiveVol * Math.sqrt(dtYears);

  const rng = createRng(Math.round(budget * 17 + target * 31 + horizonDays * 13));
  const stepValues: number[][] = Array.from({ length: numSteps + 1 }, () => new Array<number>(NUM_SIMS));

  let hitTargetCount = 0;
  let lossAtEndCount = 0;
  const maxDrawdowns: number[] = new Array<number>(NUM_SIMS);

  for (let s = 0; s < NUM_SIMS; s++) {
    let val = budget;
    let peak = budget;
    let maxDD = 0;
    let reached = false;
    stepValues[0][s] = val;

    for (let t = 1; t <= numSteps; t++) {
      if (!reached) {
        const shock = rng.fatTailNormal();
        const stepRet = Math.exp(driftStep + volStep * shock) - 1;
        // Apply portfolio stop-loss dampening against catastrophic single-step crash
        const boundedRet = Math.max(-rp.stopLossDiscipline * 1.35, stepRet);
        val = Math.max(budget * 0.05, val * (1 + boundedRet));

        if (val > peak) peak = val;
        const dd = (peak - val) / peak;
        if (dd > maxDD) maxDD = dd;

        if (val >= target) {
          reached = true;
          val = target; // AutoPilot locks gains at target!
        }
      }
      stepValues[t][s] = val;
    }

    if (reached) hitTargetCount++;
    if (val < budget) lossAtEndCount++;
    maxDrawdowns[s] = maxDD * 100;
  }

  const simulationCurve: MonteCarloStep[] = [];
  for (let t = 0; t <= numSteps; t++) {
    const arr = stepValues[t].slice().sort((a, b) => a - b);
    const day = Math.round((t / numSteps) * horizonDays);
    simulationCurve.push({
      day,
      label: day === 0 ? 'J0' : day >= 365 ? `${(day / 365).toFixed(1)}a` : `J${day}`,
      p10: Number(percentile(arr, 10).toFixed(0)),
      p25: Number(percentile(arr, 25).toFixed(0)),
      p50: Number(percentile(arr, 50).toFixed(0)),
      p75: Number(percentile(arr, 75).toFixed(0)),
      p90: Number(percentile(arr, 90).toFixed(0)),
      target: Number(target.toFixed(0)),
    });
  }

  const finalArr = stepValues[numSteps].slice().sort((a, b) => a - b);
  maxDrawdowns.sort((a, b) => a - b);

  const probabilityToReachTarget = Number(((hitTargetCount / NUM_SIMS) * 100).toFixed(1));
  const probabilityOfLoss = Number(((lossAtEndCount / NUM_SIMS) * 100).toFixed(1));
  const expectedMedianEndValue = Number(percentile(finalArr, 50).toFixed(0));
  const expectedP90EndValue = Number(percentile(finalArr, 90).toFixed(0));
  const expectedP10EndValue = Number(percentile(finalArr, 10).toFixed(0));
  const expectedMaxDrawdownPct = Number(percentile(maxDrawdowns, 50).toFixed(1));

  // Estimate realistic horizon for >= 60% probability at effectiveDrift
  const neededYearsForMedian = Math.log(target / budget) / Math.max(0.03, effectiveDrift - 0.35 * effectiveVol * effectiveVol);
  const recommendedHorizonDays = clamp(Math.round(neededYearsForMedian * 365 * 1.15), 30, 3650);

  let verdict: FeasibilityVerdict;
  let verdictTitle: string;
  let verdictExplanation: string;

  if (probabilityToReachTarget >= 55 && requiredAnnualizedCagrPct <= 45) {
    verdict = 'ATTEIGNABLE';
    verdictTitle = 'Objectif statistiquement atteignable';
    verdictExplanation = `Sur 2 000 simulations Monte Carlo, votre objectif de ${target.toLocaleString('fr-FR')} € (+${requiredGainPct.toFixed(1)}%) est atteint dans ${probabilityToReachTarget}% des scénarios sur ${horizonDays} jours avec un risque maîtrisé.`;
  } else if (probabilityToReachTarget >= 25) {
    verdict = 'AMBITIEUX';
    verdictTitle = 'Objectif ambitieux — faisable avec discipline';
    verdictExplanation = `L'objectif requiert un rendement annualisé de +${requiredAnnualizedCagrPct.toFixed(1)}%/an (${probabilityToReachTarget}% de probabilité d'atteinte sur ${horizonDays}j). Un horizon d'environ ${Math.round(recommendedHorizonDays / 30)} mois augmenterait nettement les chances de succès.`;
  } else if (probabilityToReachTarget >= 8) {
    verdict = 'TRES_RISQUE';
    verdictTitle = 'Objectif très risqué sur cet horizon';
    verdictExplanation = `Seuls ${probabilityToReachTarget}% des scénarios atteignent ${target.toLocaleString('fr-FR')} € en ${horizonDays} jours (CAGR requis : +${requiredAnnualizedCagrPct.toFixed(0)}%/an). La probabilité de terminer sous le capital initial est de ${probabilityOfLoss}%.`;
  } else {
    verdict = 'IRREALISTE';
    verdictTitle = 'Objectif statistiquement irréaliste sur ce délai';
    verdictExplanation = `Passer de ${budget.toLocaleString('fr-FR')} € à ${target.toLocaleString('fr-FR')} € en ${horizonDays} jours demande +${requiredAnnualizedCagrPct.toFixed(0)}%/an (probabilité simulée : ${probabilityToReachTarget}%). Aucune IA sérieuse ne peut promettre ce rythme sans risque élevé de perte totale. Horizon réaliste conseillé : ~${Math.round(recommendedHorizonDays / 30)} mois.`;
  }

  const actionSteps: string[] = [
    `1. Allouer strictement ${budget.toLocaleString('fr-FR')} € dédiés (ne jamais engager votre épargne de précaution vitale).`,
    `2. Démarrer en mode Paper Trading (Simulation) pendant 14 jours pour valider la calibration des signaux sur vos actifs.`,
    `3. Activer le garde-fou « Arrêt automatique à l'objectif » (${target.toLocaleString('fr-FR')} €) et la perte max journalière (${(rp.stopLossDiscipline * 40).toFixed(1)}%).`,
    input.mode !== 'BOURSE'
      ? `4. En Paris Sportifs, respecter impérativement le critère Quart-de-Kelly (max 3-4% de bankroll par ticket) et privilégier les Value Bets (+EV) notés A / A+.`
      : `4. Rééquilibrer le portefeuille toutes les 2 à 4 semaines vers les signaux Bourse de fiabilité A / A+ avec Stop-Loss ATR actif.`,
  ];

  const warnings: string[] = [
    `Les projections Monte Carlo intègrent des chocs de volatilité (queues épaisses) mais ne garantissent aucun rendement futur.`,
    `Probabilité simulée de terminer sous le capital initial (${budget.toLocaleString('fr-FR')} €) : ${probabilityOfLoss}% (Drawdown médian estimé : -${expectedMaxDrawdownPct}%).`,
  ];

  return {
    input: { ...input, budgetEur: budget, targetEur: target, horizonDays },
    requiredGainPct: Number(requiredGainPct.toFixed(1)),
    requiredAnnualizedCagrPct: Number(Math.min(9999, requiredAnnualizedCagrPct).toFixed(1)),
    probabilityToReachTarget,
    probabilityOfLoss,
    expectedMedianEndValue,
    expectedP90EndValue,
    expectedP10EndValue,
    expectedMaxDrawdownPct,
    verdict,
    verdictTitle,
    verdictExplanation,
    recommendedHorizonDays,
    allocations,
    simulationCurve,
    actionSteps,
    warnings,
  };
}
