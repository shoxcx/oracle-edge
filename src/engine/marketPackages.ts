import {
  MarketPackageAllocation,
  MarketPackageProposal,
  MarketRecommendation,
  ReliabilityGrade,
} from '../shared/types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function gradeFromAvg(score: number): ReliabilityGrade {
  if (score >= 85) return 'A+';
  if (score >= 76) return 'A';
  if (score >= 66) return 'B+';
  if (score >= 55) return 'B';
  return 'C';
}

// Fast analytical log-normal quantile forecast (P25 conservative, P50 median, P75 optimistic)
function forecastHorizon(
  budget: number,
  annualDrift: number,
  annualVol: number,
  days: number
): { conservativeEur: number; medianEur: number; optimisticEur: number; medianGainPct: number } {
  const t = days / 365;
  const muT = (annualDrift - 0.5 * annualVol * annualVol) * t;
  const sigT = annualVol * Math.sqrt(t);
  // Z-scores for P25 (-0.674), P50 (0), P75 (+0.674)
  const p25 = budget * Math.exp(muT - 0.674 * sigT);
  const p50 = budget * Math.exp(muT);
  const p75 = budget * Math.exp(muT + 0.674 * sigT);
  return {
    conservativeEur: Number(p25.toFixed(0)),
    medianEur: Number(p50.toFixed(0)),
    optimisticEur: Number(p75.toFixed(0)),
    medianGainPct: Number((((p50 - budget) / Math.max(1, budget)) * 100).toFixed(1)),
  };
}

// Normal CDF approximation for P(End > Budget)
function normalCDF(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

export function generateMarketPackages(
  markets: MarketRecommendation[],
  budgetEur: number
): MarketPackageProposal[] {
  const budget = Math.max(50, Number(budgetEur) || 1000);
  if (markets.length < 3) return [];

  const sortedAll = [...markets].sort(
    (a, b) =>
      b.compositeScore * 0.55 +
      b.reliabilityScore * 0.35 +
      b.indicators.sharpeRatio * 6 -
      (a.compositeScore * 0.55 + a.reliabilityScore * 0.35 + a.indicators.sharpeRatio * 6)
  );

  function buildPackage(
    id: string,
    tier: MarketPackageProposal['tier'],
    title: string,
    subtitle: string,
    riskLabel: MarketPackageProposal['riskLabel'],
    selected: MarketRecommendation[],
    cashReservePct: number,
    maxAnnualDriftCap: number,
    strategySummary: string
  ): MarketPackageProposal | null {
    if (selected.length < 2) return null;
    const investablePct = 100 - cashReservePct;

    // Weight by inverse volatility * composite score
    const rawW = selected.map((m) => {
      const invVol = 1 / Math.max(10, m.indicators.annualizedVolatilityPct);
      return invVol * (m.compositeScore / 55) * (m.reliabilityScore / 75);
    });
    const sumW = rawW.reduce((a, b) => a + b, 0) || 1;

    const allocations: MarketPackageAllocation[] = selected.map((m, idx) => {
      const wPct = Number(((rawW[idx] / sumW) * investablePct).toFixed(1));
      const amtEur = Number(((budget * wPct) / 100).toFixed(2));
      const slPct = Number(((Math.abs(m.entryPrice - m.stopLoss) / Math.max(0.01, m.entryPrice)) * 100).toFixed(1));
      const tpPct = Number(((Math.abs(m.takeProfit2 - m.entryPrice) / Math.max(0.01, m.entryPrice)) * 100).toFixed(1));
      return {
        symbol: m.symbol,
        name: m.name,
        assetClass: m.assetClass,
        priceEur: m.priceEur,
        weightPct: wPct,
        amountEur: amtEur,
        winProbability: m.winProbability,
        reliabilityGrade: m.reliabilityGrade,
        stopLossPct: slPct,
        takeProfitPct: tpPct,
      };
    });

    // Aggregate realistic drift & volatility (conservatively shrunk to avoid overpromising)
    let portDrift = (cashReservePct / 100) * 0.03;
    let sumSqVol = 0;
    let avgRel = 0;

    for (let i = 0; i < selected.length; i++) {
      const m = selected[i];
      const w = allocations[i].weightPct / 100;
      const assetDrift = clamp(
        (m.indicators.annualizedReturnPct / 100) * 0.35 + ((m.compositeScore - 50) / 50) * 0.085,
        0.04,
        maxAnnualDriftCap * 1.2
      );
      const assetVol = clamp(m.indicators.annualizedVolatilityPct / 100, 0.08, 0.85);
      portDrift += w * assetDrift;
      sumSqVol += Math.pow(w * assetVol, 2);
      avgRel += m.reliabilityScore;
    }

    const effectiveDrift = clamp(portDrift, 0.045, maxAnnualDriftCap);
    // Account for realistic correlation ~0.48
    const effectiveVol = clamp(Math.sqrt(sumSqVol * 1.75), 0.075, 0.48);

    const est30d = forecastHorizon(budget, effectiveDrift, effectiveVol, 30);
    const est90d = forecastHorizon(budget, effectiveDrift, effectiveVol, 90);
    const est1y = forecastHorizon(budget, effectiveDrift, effectiveVol, 365);

    const zProfit1y = (effectiveDrift - 0.5 * effectiveVol * effectiveVol) / Math.max(0.05, effectiveVol);
    const profitProb1yPct = Number(clamp(normalCDF(zProfit1y) * 100, 48, 86).toFixed(1));
    const expectedMaxDrawdownPct = Number(clamp(effectiveVol * 85, 5, 38).toFixed(1));
    const relScore = Math.round(avgRel / selected.length);

    return {
      id,
      tier,
      title,
      subtitle,
      riskLabel,
      budgetEur: budget,
      cashReservePct,
      cashReserveEur: Number(((budget * cashReservePct) / 100).toFixed(2)),
      reliabilityGrade: gradeFromAvg(relScore),
      reliabilityScore: relScore,
      profitProb1yPct,
      expectedAnnualReturnPct: Number((effectiveDrift * 100).toFixed(1)),
      expectedMaxDrawdownPct,
      est30d,
      est90d,
      est1y,
      allocations,
      strategySummary,
    };
  }

  const packages: MarketPackageProposal[] = [];

  // 1. Pack Défensif / Sérénité (ETFs + Low-Vol Blue Chips)
  const defensivePool = sortedAll
    .filter((m) => m.assetClass !== 'CRYPTO')
    .sort((a, b) => a.indicators.annualizedVolatilityPct - b.indicators.annualizedVolatilityPct);
  const pDef = buildPackage(
    'pack-defensif',
    'DEFENSIF',
    'Pack Sérénité & ETFs Core',
    'Exposition diversifiée ETFs + géants peu volatils avec 20% de matelas cash.',
    'FAIBLE',
    defensivePool.slice(0, 4),
    20,
    0.1,
    'Idéal pour faire croître un capital en limitant les secousses : volatilité compressée et coussin de liquidités.'
  );
  if (pDef) packages.push(pDef);

  // 2. Pack Équilibré A/A+ (ETFs + Meilleures actions US & EU)
  const etfs = sortedAll.filter((m) => m.assetClass === 'ETF');
  const stocksTop = sortedAll.filter((m) => m.assetClass === 'US_STOCK' || m.assetClass === 'EU_STOCK');
  const balancedSel = [...etfs.slice(0, 2), ...stocksTop.slice(0, 3)];
  const pBal = buildPackage(
    'pack-equilibre',
    'EQUILIBRE',
    'Pack Équilibré Oracle A/A+',
    'Le meilleur compromis rendement/risque : 2 ETFs piliers + 3 leaders actions notés A/A+.',
    'MODERE',
    balancedSel,
    10,
    0.15,
    'Cœur de portefeuille recommandé par Oracle : combine stabilité indicielle et surperformance des signaux A/A+.'
  );
  if (pBal) packages.push(pBal);

  // 3. Pack CAC 40 / Europe PEA (100% EUR)
  const euPool = sortedAll.filter((m) => m.assetClass === 'EU_STOCK' || m.symbol === 'CW8.PA');
  const pEu = buildPackage(
    'pack-europe',
    'EUROPE_PEA',
    'Pack Europe & CAC 40 (Éligible PEA)',
    '100% valeurs cotées en Euros (MSCI World + champions CAC 40), zéro risque de change USD.',
    'MODERE',
    euPool.slice(0, 5),
    8,
    0.14,
    'Élimine la volatilité EUR/USD et cible les plus beaux signaux techniques de la Bourse de Paris.'
  );
  if (pEu) packages.push(pEu);

  // 4. Pack Croissance Tech & IA US
  const techPool = sortedAll.filter((m) => m.assetClass === 'US_STOCK' || m.symbol === 'QQQ');
  const pTech = buildPackage(
    'pack-tech',
    'TECH_IA',
    'Pack Croissance Tech & IA (Wall Street)',
    'Sélection des leaders américains (Semi-conducteurs, Cloud, IA, Nasdaq) en momentum positif.',
    'DYNAMIQUE',
    techPool.slice(0, 5),
    5,
    0.21,
    'Cible la croissance bénéficiaire US avec Stop-Loss ATR strict pour couper court aux retournements.'
  );
  if (pTech) packages.push(pTech);

  // 5. Pack Dynamique Hybride + Crypto
  const cryptoPool = sortedAll.filter((m) => m.assetClass === 'CRYPTO');
  const dynSel = [...stocksTop.slice(0, 3), ...cryptoPool.slice(0, 2)];
  const pDyn = buildPackage(
    'pack-crypto-dyn',
    'DYNAMIQUE_CRYPTO',
    'Pack Dynamique Actions + Crypto',
    'Moteur Actions US/EU couplé aux cryptos majeures (BTC/ETH/SOL) pour accélérer le potentiel.',
    'ELEVE',
    dynSel,
    5,
    0.26,
    'Pondération par parité de volatilité : la poche crypto reste automatiquement encadrée pour protéger le capital.'
  );
  if (pDyn) packages.push(pDyn);

  // 6. Pack Offensif Momentum Pur
  const offPool = sortedAll.filter((m) => m.action === 'STRONG_BUY' || m.action === 'BUY');
  const pOff = buildPackage(
    'pack-offensif',
    'OFFENSIF',
    'Pack Offensif — Top Signaux Momentum',
    'Concentration sur les 4 actifs affichant les meilleurs scores quantitatifs & Profit Factors du jour.',
    'ELEVE',
    (offPool.length >= 3 ? offPool : sortedAll).slice(0, 4),
    0,
    0.29,
    'Potentiel de gain maximal sur 3-12 mois, contrepartie d’une volatilité plus marquée : Stop-Loss obligatoire.'
  );
  if (pOff) packages.push(pOff);

  return packages;
}
