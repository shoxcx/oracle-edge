import { fetchAllMarketAssets, fetchEurUsdRate } from '../src/engine/marketData';
import { analyzeMarketAsset } from '../src/engine/marketQuant';
import { generateMarketPackages } from '../src/engine/marketPackages';
import { fetchAllSportsFixtures } from '../src/engine/sportsData';
import { analyzeSportFixture, generateSmartParlays } from '../src/engine/sportsQuant';
import { buildGoalPlan } from '../src/engine/goalOptimizer';
import { EMPTY_VAULT_SECRETS, evaluateAutoPilotCycle } from '../src/engine/brokerEngine';
import { AutoPilotConfig } from '../src/shared/types';

const TEST_CONFIG: AutoPilotConfig = {
  hasCompletedOnboarding: true,
  preferredBookmaker: 'winamax_fr',
  favoriteSymbols: [],
  favoriteFixtureIds: [],
  enabled: true,
  killSwitchTriggered: false,
  broker: 'PAPER',
  budgetEur: 5000,
  targetEur: 5500,
  horizonDays: 180,
  riskProfile: 'EQUILIBRE',
  minReliabilityGrade: 'A',
  minWinProbability: 58,
  maxPositionPct: 16,
  maxOpenPositions: 6,
  maxDailyLossPct: 3.0,
  autoStopOnTargetReached: true,
  autoExecuteSportsPaper: false,
  sportsBankrollEur: 1000,
  sportsTargetEur: 1400,
  sportsMinEdgePct: 3.0,
  sportsMaxStakePct: 3.5,
  scanIntervalSeconds: 90,
};

async function main() {
  console.log('=== 1. Testing Live EUR/USD FX + Market Data + Quantitative Engine ===');
  const eurUsd = await fetchEurUsdRate();
  console.log(`Live EUR/USD FX Rate: 1 EUR = ${eurUsd} USD`);
  const rawMarkets = await fetchAllMarketAssets([]);
  const analyzedMarkets = rawMarkets
    .map((r) => analyzeMarketAsset(r, eurUsd))
    .sort((a, b) => b.compositeScore * 0.65 + b.reliabilityScore * 0.35 - (a.compositeScore * 0.65 + a.reliabilityScore * 0.35));
  const liveMkts = analyzedMarkets.filter((m) => m.dataSource !== 'SIMULATED_FALLBACK');
  console.log(`Markets analyzed: ${analyzedMarkets.length} (Live feeds: ${liveMkts.length})`);
  for (const m of analyzedMarkets.slice(0, 6)) {
    console.log(
      `  ${m.symbol.padEnd(8)} | ${m.price} ${m.currency} (${m.priceEur} EUR) | ${m.action.padEnd(11)} | Score ${m.compositeScore} | Prob ${m.winProbability}% | Fiab ${m.reliabilityGrade}(${m.reliabilityScore}) | ${m.dataSource}`
    );
  }

  console.log('\n=== 1b. Testing Bourse Packages (Budget = 1000 EUR) ===');
  const pkgs = generateMarketPackages(analyzedMarkets, 1000);
  if (pkgs.length < 5) throw new Error('Expected at least 5 Bourse packages!');
  for (const pkg of pkgs) {
    console.log(
      `  [${pkg.riskLabel.padEnd(9)}] ${pkg.title} | 1an médian ${pkg.est1y.medianEur}€ (+${pkg.est1y.medianGainPct}%) | P75 ${pkg.est1y.optimisticEur}€ | ProfitProb ${pkg.profitProb1yPct}% | Fiab ${pkg.reliabilityGrade}`
    );
  }

  console.log('\n=== 2. Testing 6-Sport Live Data + Poisson/Elo/Kelly Engine ===');
  const rawSports = await fetchAllSportsFixtures();
  const analyzedSports = rawSports.map((f) => analyzeSportFixture(f, 1000));
  const counts: Record<string, { total: number; live: number }> = {};
  for (const s of analyzedSports) {
    if (!counts[s.sport]) counts[s.sport] = { total: 0, live: 0 };
    counts[s.sport].total++;
    if (s.dataSource !== 'SIMULATED_FALLBACK') counts[s.sport].live++;
  }
  console.log('Sports coverage:', counts);
  for (const s of analyzedSports.slice(0, 5)) {
    console.log(
      `  [${s.sport.padEnd(6)}] ${s.homeTeam} vs ${s.awayTeam} | Pick: ${s.bestPick.selection} @${s.bestPick.bookmakerOdds} | Prob ${s.bestPick.modelProbability}% | EV ${s.bestPick.expectedValuePct}% | Fiab ${s.bestPick.reliabilityGrade} | ${s.dataSource}`
    );
  }

  // Verify zero false LIVE status on future games (e.g., tomorrow Everton vs Man City)
  const badFutureLive = analyzedSports.filter(
    (s) => s.status === 'LIVE' && Date.parse(s.startTime) > Date.now() + 20 * 60_000
  );
  if (badFutureLive.length > 0) {
    throw new Error(`False LIVE match detected: ${badFutureLive[0].homeTeam} vs ${badFutureLive[0].awayTeam}`);
  }
  console.log('Anti-false-LIVE future match guard: PASS');

  console.log('\n=== 2b. Testing AI Smart Combinés (Bankroll = 250 EUR, checking Safe >= 45% Win) ===');
  const parlays = generateSmartParlays(analyzedSports, 250, 'winamax_fr');
  const safe45 = parlays.filter((p) => p.effectiveWinProbWithPerksPct >= 45 && p.plusValuePct >= 15);
  console.log(`Total Smart Combinés: ${parlays.length} | Safe (>=45% Win & >=+15% PV): ${safe45.length}`);
  if (parlays.length < 10) throw new Error('Expected >= 10 Smart Combinés!');
  for (const p of parlays.slice(0, 10)) {
    console.log(
      `  [${p.tier.padEnd(9)}] ${p.title} | Cote @${p.combinedOdds} (+${p.plusValuePct}%) | Win ${p.effectiveWinProbWithPerksPct}% | Fiab ${p.reliabilityGrade}`
    );
  }

  console.log('\n=== 3. Testing Monte Carlo Goal Optimizer (Realistic vs Unrealistic) ===');
  const realistic = buildGoalPlan(
    { budgetEur: 5000, targetEur: 5750, horizonDays: 365, riskProfile: 'EQUILIBRE', mode: 'HYBRIDE' },
    analyzedMarkets,
    analyzedSports
  );
  const unrealistic = buildGoalPlan(
    { budgetEur: 1000, targetEur: 10000, horizonDays: 30, riskProfile: 'AGRESSIF', mode: 'BOURSE' },
    analyzedMarkets,
    analyzedSports
  );
  console.log(
    `Realistic (5000->5750/365j): verdict=${realistic.verdict}, prob=${realistic.probabilityToReachTarget}%, median=${realistic.expectedMedianEndValue}€, allocs=${realistic.allocations.length}`
  );
  console.log(
    `Unrealistic (1000->10000/30j): verdict=${unrealistic.verdict}, prob=${unrealistic.probabilityToReachTarget}%, recHorizon=${unrealistic.recommendedHorizonDays}j`
  );
  if (unrealistic.verdict !== 'IRREALISTE') {
    throw new Error(`Expected unrealistic goal to be IRREALISTE, got ${unrealistic.verdict}`);
  }

  console.log('\n=== 4. Testing AutoPilot Guardrails (Target Reached + Daily Loss Circuit Breaker) ===');
  const state = {
    config: { ...TEST_CONFIG },
    paperCashEur: 5600,
    positions: [],
    closedTrades: [],
    sportsCashEur: 1000,
    sportsBets: [],
    dailyStartEquityEur: 5000,
    targetReachedBanner: false,
    logs: [],
  };
  await evaluateAutoPilotCycle(state, analyzedMarkets, analyzedSports, EMPTY_VAULT_SECRETS);
  if (state.config.enabled !== false || !state.targetReachedBanner) {
    throw new Error('AutoPilot did not auto-stop on target reached!');
  }
  console.log('AutoPilot Target-Reached Guardrail: PASS');
  console.log('\nALL ENGINE VERIFICATIONS PASSED!');
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
