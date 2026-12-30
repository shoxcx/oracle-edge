import { fetchAllMarketAssets, fetchEurUsdRate } from '../src/engine/marketData';
import { analyzeMarketAsset } from '../src/engine/marketQuant';
import { generateMarketPackages } from '../src/engine/marketPackages';
import { fetchAllSportsFixtures } from '../src/engine/sportsData';
import { analyzeSportFixture, generateSmartParlays, isMatchTonight } from '../src/engine/sportsQuant';
import { buildEveningBettingPlan, computeCompoundProjection, computeHedgePlan, scanArbitrageOpportunities } from '../src/engine/gainTools';
import { buildGoalPlan } from '../src/engine/goalOptimizer';
import { fetchLiveNewsAndInjuries } from '../src/engine/newsData';
import { getMarketContextAlerts, getMatchContextAlerts } from '../src/engine/contextAlerts';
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

  console.log('\n=== 2b. Testing Dynamic Multi-Sport + Tonight-Only Combinés & Gain Tools ===');
  const parlays = generateSmartParlays(analyzedSports, 250, 'winamax_fr');
  const safe45 = parlays.filter((p) => p.effectiveWinProbWithPerksPct >= 45 && p.plusValuePct >= 15);
  const footBasketOnly = generateSmartParlays(analyzedSports, 250, 'winamax_fr', { allowedSports: ['FOOT', 'BASKET'] });
  const badSportInFiltered = footBasketOnly.some((p) => p.legs.some((l) => l.sport !== 'FOOT' && l.sport !== 'BASKET'));
  if (badSportInFiltered) throw new Error('Multi-sport combiné filter leaked an unselected sport!');
  const tonightMatches = analyzedSports.filter((s) => isMatchTonight(s.startTime, s.status));
  const tonightParlays = generateSmartParlays(analyzedSports, 250, 'winamax_fr', { tonightOnly: true });
  const hedge = computeHedgePlan(25, 5.5, 2.25, 'EQUAL_PROFIT');
  if (!hedge.isProfitable || hedge.guaranteedMinProfitEur <= 0) throw new Error('Hedge calculator failed profitable case!');
  const eveningPlan = buildEveningBettingPlan(50, 'EQUILIBRE', analyzedSports, parlays, false);
  const compound = computeCompoundProjection(1000, 150, 3);
  const arbs = scanArbitrageOpportunities(analyzedSports);
  const bigOdds5Pct = parlays.filter((p) => p.combinedOdds >= 10 && p.effectiveWinProbWithPerksPct >= 5);
  const oddOver100 = parlays.filter((p) => p.combinedOdds >= 100);
  const legs8Plus = parlays.filter((p) => p.legs.length >= 8);
  console.log(
    `Total Smart Combinés: ${parlays.length} | Safe (>=45%): ${safe45.length} | Grosses Cotes >=5% Win: ${bigOdds5Pct.length} | Cote > 100: ${oddOver100.length} | 8+ Matchs: ${legs8Plus.length} | Foot+NBA only: ${footBasketOnly.length} | Tonight matches: ${tonightMatches.length} (${tonightParlays.length} combinés)`
  );
  if (bigOdds5Pct.length === 0) throw new Error('Expected at least 1 big-odds combiné (>= @10) with >= 5% real winrate!');
  if (oddOver100.length === 0) throw new Error('Expected at least 1 combiné with odds >= 100!');
  if (legs8Plus.length === 0) throw new Error('Expected at least 1 combiné with 8+ matches!');
  for (const p of bigOdds5Pct.slice(0, 5)) {
    console.log(`  [BIG>=5% ] ${p.title} (${p.legs.length} matchs) | Cote @${p.combinedOdds} | Win ${p.effectiveWinProbWithPerksPct}%`);
  }
  for (const p of oddOver100.slice(0, 4)) {
    console.log(`  [COTE100+] ${p.title} (${p.legs.length} matchs) | Cote @${p.combinedOdds} | Win ${p.effectiveWinProbWithPerksPct}%`);
  }
  for (const p of legs8Plus.slice(0, 4)) {
    console.log(`  [8+MATCHS] ${p.title} (${p.legs.length} matchs) | Cote @${p.combinedOdds} | Win ${p.effectiveWinProbWithPerksPct}%`);
  }
  console.log(
    `Gain Tools -> Hedge guaranteed profit: +${hedge.guaranteedMinProfitEur}€ | EveningPlan items: ${eveningPlan.items.length} (${eveningPlan.probAnyWinPct}% any-win) | 3Y Balanced DCA: ${compound[compound.length - 1].balancedEur}€ | Arb scanned: ${arbs.length}`
  );
  if (parlays.length < 10) throw new Error('Expected >= 10 Smart Combinés!');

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

  console.log('\n=== 5. Testing Live News & Injuries Engine (Bourse CEO/Crash + Sports Blessures/Compos) ===');
  const newsFeed = await fetchLiveNewsAndInjuries(analyzedMarkets, analyzedSports, []);
  const bourseNews = newsFeed.items.filter((i) => i.domain === 'BOURSE' || i.domain === 'CRYPTO');
  const sportNews = newsFeed.items.filter((i) => i.domain === 'SPORT');
  const crashCeoNews = newsFeed.items.filter((i) => i.category === 'CRASH_CEO');
  const injuryNews = newsFeed.items.filter((i) => i.category === 'INJURY' || i.category === 'LINEUP');
  const withImages = newsFeed.items.filter((i) => Boolean(i.imageUrl));
  const rawHtmlLeak = newsFeed.items.filter((i) => /<a\s+href=|&lt;a/i.test(i.summary) || /<a\s+href=|&lt;a/i.test(i.title));
  if (rawHtmlLeak.length > 0) throw new Error(`Raw HTML leaked into news summary: ${rawHtmlLeak[0].summary}`);
  const headshotsCount = newsFeed.injuries.filter((i) => Boolean(i.headshotUrl)).length;
  const alertedMatches = analyzedSports.filter((fx) => getMatchContextAlerts(fx, newsFeed).hasRiskAlert);
  const alertedMarkets = analyzedMarkets.filter((m) => getMarketContextAlerts(m, newsFeed).length > 0);
  console.log(
    `Live News: ${newsFeed.items.length} articles (${withImages.length} avec images HD, 0 HTML brut) | Bourse/Crypto: ${bourseNews.length}, Sport: ${sportNews.length}, Chute/CEO: ${crashCeoNews.length}, Blessures/Compos: ${injuryNews.length}`
  );
  console.log(
    `ESPN Official Injuries: ${newsFeed.injuries.length} (${headshotsCount} photos joueurs) | Contextual Alerts -> ${alertedMatches.length} matchs avec alerte blessure/compo, ${alertedMarkets.length} actions avec alerte chute/actu`
  );
  if (withImages.length < 15) throw new Error(`Expected >= 15 news articles with real images, got ${withImages.length}`);
  console.log(`Active News Sources: ${newsFeed.sourcesActive.join(', ')}`);
  for (const n of newsFeed.items.slice(0, 5)) {
    console.log(`  [${n.domain.padEnd(6)}|${n.category.padEnd(12)}] ${n.title.slice(0, 88)} (${n.source})`);
  }
  for (const inj of newsFeed.injuries.slice(0, 3)) {
    console.log(`  [INFIRMERIE ${inj.league}] ${inj.playerName} (${inj.team}) — ${inj.statusLabelFr}${inj.isPlayingSoon ? ' [MATCH BIENTÔT]' : ''}`);
  }
  if (newsFeed.items.length < 10) throw new Error('Expected >= 10 live news articles!');
  if (newsFeed.injuries.length === 0) throw new Error('Expected live ESPN injuries!');

  console.log('\nALL ENGINE VERIFICATIONS PASSED!');
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
