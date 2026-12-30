import {
  BettingMarketPick,
  MarketRecommendation,
  SmartParlayProposal,
  SportFixtureAnalysis,
  SportKey,
} from '../shared/types';
import { isMatchTonight } from './sportsQuant';

export interface ArbitrageOpportunity {
  id: string;
  sport: SportKey;
  league: string;
  matchLabel: string;
  startTime: string;
  marketType: string;
  outcomeA: { label: string; odds: number; bookmaker: string };
  outcomeB: { label: string; odds: number; bookmaker: string };
  marginPct: number; // positive = guaranteed surebet profit %, negative = tightest market vig
  isSurebet: boolean;
  stakeAPct: number;
  stakeBPct: number;
}

export interface HedgeCalculation {
  mode: 'EQUAL_PROFIT' | 'RISK_FREE';
  originalStakeEur: number;
  originalOdds: number;
  potentialGrossWinEur: number;
  counterOdds: number;
  hedgeStakeEur: number;
  profitIfOriginalWinsEur: number;
  profitIfCounterWinsEur: number;
  guaranteedMinProfitEur: number;
  roiPct: number;
  isProfitable: boolean;
  summary: string;
}

export interface EveningBetItem {
  id: string;
  kind: 'COMBINE' | 'SINGLE';
  title: string;
  subtitle: string;
  sport?: SportKey;
  odds: number;
  winProbPct: number;
  stakeEur: number;
  potentialPayoutEur: number;
  potentialProfitEur: number;
  rationale: string;
  fixtureId?: string;
  pickId?: string;
  parlayId?: string;
}

export interface EveningBettingPlan {
  sessionBudgetEur: number;
  allocatedEur: number;
  reserveEur: number;
  items: EveningBetItem[];
  maxPotentialPayoutEur: number;
  expectedReturnEur: number;
  probAnyWinPct: number;
  summary: string;
}

export interface CompoundPoint {
  month: number;
  label: string;
  investedEur: number;
  prudentEur: number;
  balancedEur: number;
  dynamicEur: number;
}

export interface ScalingPlan {
  symbol: string;
  name: string;
  investmentEur: number;
  entryPriceEur: number;
  stopLossEur: number;
  tp1Eur: number;
  tp2Eur: number;
  runnerEur: number;
  tranches: Array<{
    step: string;
    sharePct: number;
    amountEur: number;
    targetPriceEur: number;
    gainPct: number;
    netProfitEur: number;
    rule: string;
  }>;
  maxRiskEur: number;
  totalTargetProfitEur: number;
  riskRewardFinal: number;
}

// 1. Scan real multi-bookmaker quotes for Surebets (Arbitrage) or lowest-vig +EV opportunities
export function scanArbitrageOpportunities(sports: SportFixtureAnalysis[]): ArbitrageOpportunity[] {
  const results: ArbitrageOpportunity[] = [];

  for (const fx of sports) {
    // Check 2-way complementary pairs: home vs away (non-draw sports) and Over vs Under
    const pairs: Array<[BettingMarketPick | undefined, BettingMarketPick | undefined, string]> = [];

    if (fx.sport !== 'FOOT' && fx.sport !== 'RUGBY') {
      const homeP = fx.allPicks.find((p) => p.id.endsWith('-ml-home') || p.id.endsWith('-win-p1'));
      const awayP = fx.allPicks.find((p) => p.id.endsWith('-ml-away') || p.id.endsWith('-win-p2'));
      pairs.push([homeP, awayP, 'Vainqueur (2 issues)']);
    }

    const overP = fx.allPicks.find((p) => p.id.includes('-over'));
    const underP = fx.allPicks.find((p) => p.id.includes('-under'));
    if (overP && underP) {
      pairs.push([overP, underP, overP.marketType]);
    }

    for (const [pA, pB, marketLabel] of pairs) {
      if (!pA || !pB) continue;
      const bestA = pA.bookmakerQuotes[0];
      const bestB = pB.bookmakerQuotes[0];
      const oddsA = bestA ? bestA.odds : pA.bookmakerOdds;
      const oddsB = bestB ? bestB.odds : pB.bookmakerOdds;
      if (oddsA <= 1.03 || oddsB <= 1.03) continue;

      const invSum = 1 / oddsA + 1 / oddsB;
      const marginPct = Number(((1 / invSum - 1) * 100).toFixed(2));
      const stakeAPct = Number((((1 / oddsA) / invSum) * 100).toFixed(1));
      const stakeBPct = Number((100 - stakeAPct).toFixed(1));

      results.push({
        id: `arb-${fx.id}-${pA.id}`,
        sport: fx.sport,
        league: fx.league,
        matchLabel: `${fx.homeTeam} vs ${fx.awayTeam}`,
        startTime: fx.startTime,
        marketType: marketLabel,
        outcomeA: { label: pA.selection, odds: oddsA, bookmaker: bestA ? bestA.bookmakerName : pA.bookmaker },
        outcomeB: { label: pB.selection, odds: oddsB, bookmaker: bestB ? bestB.bookmakerName : pB.bookmaker },
        marginPct,
        isSurebet: marginPct > 0.1,
        stakeAPct,
        stakeBPct,
      });
    }
  }

  return results.sort((a, b) => b.marginPct - a.marginPct).slice(0, 10);
}

// 2. Smart Hedge / Cashout Calculator (Lock guaranteed profit on live ticket or final leg of a combiné)
export function computeHedgePlan(
  originalStakeEur: number,
  originalOdds: number,
  counterOdds: number,
  mode: 'EQUAL_PROFIT' | 'RISK_FREE'
): HedgeCalculation {
  const stake = Math.max(1, Number(originalStakeEur) || 20);
  const o1 = Math.max(1.05, Number(originalOdds) || 4.0);
  const o2 = Math.max(1.05, Number(counterOdds) || 2.1);

  const potentialGrossWin = stake * o1;

  let hedgeStake: number;
  if (mode === 'EQUAL_PROFIT') {
    // Equal payout whether original wins or counter wins: potentialGrossWin = hedgeStake * o2
    hedgeStake = potentialGrossWin / o2;
  } else {
    // Risk-free: if counter wins, recover exact originalStake + hedgeStake -> hedgeStake * o2 = stake + hedgeStake
    hedgeStake = stake / Math.max(0.05, o2 - 1);
  }

  hedgeStake = Number(Math.max(0, hedgeStake).toFixed(2));
  const totalOutlay = stake + hedgeStake;
  const profitIfOriginalWins = Number((potentialGrossWin - totalOutlay).toFixed(2));
  const profitIfCounterWins = Number((hedgeStake * o2 - totalOutlay).toFixed(2));
  const guaranteedMinProfit = Math.min(profitIfOriginalWins, profitIfCounterWins);
  const roiPct = Number(((guaranteedMinProfit / stake) * 100).toFixed(1));
  const isProfitable = guaranteedMinProfit > 0;

  let summary: string;
  if (mode === 'EQUAL_PROFIT') {
    summary = isProfitable
      ? `Étape 1 : Mise ${hedgeStake.toFixed(2)} € sur l'équipe adverse (@${o2.toFixed(2)}). Résultat : peu importe qui gagne le dernier match, tu repars avec +${guaranteedMinProfit.toFixed(2)} € de bénéfice net garanti dans ta poche !`
      : `La cote adverse (@${o2.toFixed(2)}) est trop basse pour garantir un bénéfice net pour le moment. Attends qu'elle remonte ou laisse ton ticket courir.`;
  } else {
    summary =
      profitIfOriginalWins > 0
        ? `Mode 0 € de perte : mise ${hedgeStake.toFixed(2)} € sur l'adversaire (@${o2.toFixed(2)}). Si ton combiné perd, tu récupères toute ta mise (0 € perdu) ; s'il passe, tu gagnes +${profitIfOriginalWins.toFixed(2)} € net !`
        : `La cote adverse est trop faible pour rembourser intégralement ta mise sur ce ticket.`;
  }

  return {
    mode,
    originalStakeEur: stake,
    originalOdds: o1,
    potentialGrossWinEur: Number(potentialGrossWin.toFixed(2)),
    counterOdds: o2,
    hedgeStakeEur: hedgeStake,
    profitIfOriginalWinsEur: profitIfOriginalWins,
    profitIfCounterWinsEur: profitIfCounterWins,
    guaranteedMinProfitEur: guaranteedMinProfit,
    roiPct,
    isProfitable,
    summary,
  };
}

// 3. Automatic Evening Bankroll Splitter (Maximizes EV while protecting capital)
export function buildEveningBettingPlan(
  sessionBudgetEur: number,
  riskStyle: 'PRUDENT' | 'EQUILIBRE' | 'OFFENSIF',
  sports: SportFixtureAnalysis[],
  parlays: SmartParlayProposal[],
  tonightOnly: boolean
): EveningBettingPlan {
  const budget = Math.max(10, Number(sessionBudgetEur) || 50);
  const eligibleSports = tonightOnly
    ? sports.filter((s) => isMatchTonight(s.startTime, s.status))
    : sports;
  const eligibleParlays = tonightOnly
    ? parlays.filter((p) => p.legs.every((l) => isMatchTonight(l.startTime, l.status)))
    : parlays;

  const items: EveningBetItem[] = [];

  // Split ratios depending on risk profile
  const split =
    riskStyle === 'PRUDENT'
      ? { safeComboPct: 0.35, single1Pct: 0.35, single2Pct: 0.2, reservePct: 0.1 }
      : riskStyle === 'EQUILIBRE'
        ? { safeComboPct: 0.4, single1Pct: 0.3, single2Pct: 0.2, reservePct: 0.1 }
        : { safeComboPct: 0.45, single1Pct: 0.25, single2Pct: 0.25, reservePct: 0.05 };

  // Pick 1 best safe combiné (>=45% win preferred)
  const bestCombo =
    eligibleParlays.find((p) => p.effectiveWinProbWithPerksPct >= 45 && p.plusValuePct >= 20) ||
    eligibleParlays[0];

  const usedFixtures = new Set<string>();
  if (bestCombo) {
    const stake = Number((budget * split.safeComboPct).toFixed(2));
    const payout = Number((stake * bestCombo.combinedOdds).toFixed(2));
    bestCombo.legs.forEach((l) => usedFixtures.add(l.fixtureId));
    items.push({
      id: `plan-combo-${bestCombo.id}`,
      kind: 'COMBINE',
      title: bestCombo.title,
      subtitle: `${bestCombo.legs.length} matchs • ${bestCombo.legs.map((l) => l.selection).join(' + ')}`,
      odds: bestCombo.combinedOdds,
      winProbPct: bestCombo.effectiveWinProbWithPerksPct,
      stakeEur: stake,
      potentialPayoutEur: payout,
      potentialProfitEur: Number((payout - stake).toFixed(2)),
      rationale: `Pilier combiné : +${bestCombo.plusValuePct}% de plus-value avec ${bestCombo.effectiveWinProbWithPerksPct}% de chances de passer.`,
      parlayId: bestCombo.id,
    });
  }

  // Pick top 2 distinct single bets (+EV or highest reliability * probability)
  const rankedSingles = [...eligibleSports]
    .filter((fx) => !usedFixtures.has(fx.id))
    .sort((a, b) => {
      const sa = (a.bestPick.isValueBet ? 35 : 0) + a.bestPick.expectedValuePct * 2 + a.bestPick.modelProbability * 0.6 + a.reliabilityScore * 0.4;
      const sb = (b.bestPick.isValueBet ? 35 : 0) + b.bestPick.expectedValuePct * 2 + b.bestPick.modelProbability * 0.6 + b.reliabilityScore * 0.4;
      return sb - sa;
    });

  const singleShares = [split.single1Pct, split.single2Pct];
  for (let i = 0; i < Math.min(2, rankedSingles.length); i++) {
    const fx = rankedSingles[i];
    const pk = fx.bestPick;
    const stake = Number((budget * singleShares[i]).toFixed(2));
    const payout = Number((stake * pk.bookmakerOdds).toFixed(2));
    items.push({
      id: `plan-single-${fx.id}`,
      kind: 'SINGLE',
      title: `${pk.selection} (${fx.homeTeam} vs ${fx.awayTeam})`,
      subtitle: `${fx.league} • ${pk.marketType}`,
      sport: fx.sport,
      odds: pk.bookmakerOdds,
      winProbPct: pk.modelProbability,
      stakeEur: stake,
      potentialPayoutEur: payout,
      potentialProfitEur: Number((payout - stake).toFixed(2)),
      rationale: pk.isValueBet
        ? `Value Bet simple (+EV ${pk.expectedValuePct}%) pour sécuriser la soirée.`
        : `Pari simple haute fiabilité (${pk.reliabilityGrade}) — réduit la variance du combiné.`,
      fixtureId: fx.id,
      pickId: pk.id,
    });
  }

  const allocatedEur = Number(items.reduce((s, x) => s + x.stakeEur, 0).toFixed(2));
  const reserveEur = Number(Math.max(0, budget - allocatedEur).toFixed(2));
  const maxPotentialPayoutEur = Number(items.reduce((s, x) => s + x.potentialPayoutEur, 0).toFixed(2));
  const expectedReturnEur = Number(
    items.reduce((s, x) => s + (x.winProbPct / 100) * x.potentialPayoutEur, 0).toFixed(2)
  );
  const probAllLose = items.reduce((acc, x) => acc * (1 - x.winProbPct / 100), 1);
  const probAnyWinPct = items.length > 0 ? Number(((1 - probAllLose) * 100).toFixed(1)) : 0;

  return {
    sessionBudgetEur: budget,
    allocatedEur,
    reserveEur,
    items,
    maxPotentialPayoutEur,
    expectedReturnEur,
    probAnyWinPct,
    summary:
      items.length > 0
        ? `Répartition intelligente de ${allocatedEur} € sur ${items.length} tickets indépendants (${reserveEur} € gardés en réserve) : ${probAnyWinPct}% de probabilité d'encaisser au moins un gain.`
        : 'Pas assez de matchs disponibles sur ce filtre pour composer un plan complet.',
  };
}

// 4. Compound Interest + Monthly DCA Simulator (1 to 5 years)
export function computeCompoundProjection(
  initialEur: number,
  monthlyDepositEur: number,
  years: number
): CompoundPoint[] {
  const init = Math.max(0, Number(initialEur) || 1000);
  const dca = Math.max(0, Number(monthlyDepositEur) || 100);
  const months = Math.max(6, Math.min(60, Math.round(years * 12)));

  const rPrud = 0.07 / 12;
  const rBal = 0.12 / 12;
  const rDyn = 0.18 / 12;

  let pPrud = init;
  let pBal = init;
  let pDyn = init;
  let invested = init;

  const points: CompoundPoint[] = [
    {
      month: 0,
      label: 'Départ',
      investedEur: Math.round(invested),
      prudentEur: Math.round(pPrud),
      balancedEur: Math.round(pBal),
      dynamicEur: Math.round(pDyn),
    },
  ];

  for (let m = 1; m <= months; m++) {
    invested += dca;
    pPrud = pPrud * (1 + rPrud) + dca;
    pBal = pBal * (1 + rBal) + dca;
    pDyn = pDyn * (1 + rDyn) + dca;

    if (m % (months > 24 ? 3 : 1) === 0 || m === months) {
      points.push({
        month: m,
        label: m % 12 === 0 ? `An ${m / 12}` : `M${m}`,
        investedEur: Math.round(invested),
        prudentEur: Math.round(pPrud),
        balancedEur: Math.round(pBal),
        dynamicEur: Math.round(pDyn),
      });
    }
  }

  return points;
}

// 5. Institutional 3-Tranche Scaling-Out Plan for any Bourse Asset
export function computeScalingPlan(asset: MarketRecommendation, investmentEur: number): ScalingPlan {
  const inv = Math.max(50, Number(investmentEur) || 500);
  const fx = asset.price > 0 ? asset.priceEur / asset.price : 1;
  const entry = asset.priceEur;
  const sl = Number((asset.stopLoss * fx).toFixed(entry > 50 ? 2 : 4));
  const tp1 = Number((asset.takeProfit1 * fx).toFixed(entry > 50 ? 2 : 4));
  const tp2 = Number((asset.takeProfit2 * fx).toFixed(entry > 50 ? 2 : 4));
  const runner = Number((entry + (tp2 - entry) * 1.45).toFixed(entry > 50 ? 2 : 4));

  const riskPct = Math.max(0.01, Math.abs(entry - sl) / Math.max(0.01, entry));
  const maxRiskEur = Number((inv * riskPct).toFixed(2));

  const specs = [
    {
      step: 'Étape 1 — Encaisser une partie',
      sharePct: 50,
      target: tp1,
      rule: 'Tu vends la moitié (50%) dès ce premier objectif et tu places ton stop de sécurité à ton prix d’achat : tu ne peux plus perdre d’argent.',
    },
    {
      step: 'Étape 2 — Objectif principal',
      sharePct: 30,
      target: tp2,
      rule: 'Tu vends 30% de plus pour sécuriser le gros du bénéfice si l’action continue sa hausse.',
    },
    {
      step: 'Étape 3 — Bonus si ça explose',
      sharePct: 20,
      target: runner,
      rule: 'Tu gardes les 20% restants pour profiter d’une grosse envolée sans aucun risque de perte.',
    },
  ];

  const tranches = specs.map((sp) => {
    const amountEur = Number(((inv * sp.sharePct) / 100).toFixed(2));
    const gainPct = Number((((sp.target - entry) / Math.max(0.01, entry)) * 100).toFixed(1));
    const netProfitEur = Number(((amountEur * gainPct) / 100).toFixed(2));
    return {
      step: sp.step,
      sharePct: sp.sharePct,
      amountEur,
      targetPriceEur: sp.target,
      gainPct,
      netProfitEur,
      rule: sp.rule,
    };
  });

  const totalTargetProfitEur = Number(tranches.reduce((s, t) => s + t.netProfitEur, 0).toFixed(2));
  const riskRewardFinal = Number((totalTargetProfitEur / Math.max(1, maxRiskEur)).toFixed(2));

  return {
    symbol: asset.symbol,
    name: asset.name,
    investmentEur: inv,
    entryPriceEur: entry,
    stopLossEur: sl,
    tp1Eur: tp1,
    tp2Eur: tp2,
    runnerEur: runner,
    tranches,
    maxRiskEur,
    totalTargetProfitEur,
    riskRewardFinal,
  };
}
