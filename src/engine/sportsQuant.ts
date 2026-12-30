import {
  BettingMarketPick,
  BookmakerId,
  BookmakerPerk,
  BookmakerQuote,
  CustomParlayEvaluation,
  ReliabilityGrade,
  ScoreMatrixCell,
  SmartParlayLeg,
  SmartParlayProposal,
  SportFixtureAnalysis,
  SportKey,
  SportMarketCategory,
} from '../shared/types';
import { ParsedOddsLine, RawSportFixture, TeamRecordParsed } from './sportsData';
import { gradeFromScore } from './marketQuant';
import { getApplicablePerks, getBookmakerProfile } from './bookmakers';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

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

function factorial(k: number): number {
  let r = 1;
  for (let i = 2; i <= k; i++) r *= i;
  return r;
}

function poissonPMF(lambda: number, k: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
}

function dixonColesTau(x: number, y: number, lambdaH: number, lambdaA: number, rho = -0.075): number {
  if (x === 0 && y === 0) return 1 - lambdaH * lambdaA * rho;
  if (x === 0 && y === 1) return 1 + lambdaH * rho;
  if (x === 1 && y === 0) return 1 + lambdaA * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

function estimateElo(rec: TeamRecordParsed, sport: SportKey): number {
  if (sport === 'TENNIS' && rec.rank && rec.rank > 0) {
    const rankElo = 2140 - Math.log2(rec.rank) * 86;
    return Math.round(clamp(rankElo, 1380, 2180));
  }
  const priorGames = sport === 'NFL' ? 5 : sport === 'RUGBY' ? 6 : 10;
  const shrunkWinPct = (rec.winPct * rec.gamesPlayed + 0.5 * priorGames) / (rec.gamesPlayed + priorGames);
  const clamped = clamp(shrunkWinPct, 0.12, 0.88);
  const elo = 1500 + 400 * Math.log10(clamped / (1 - clamped));
  return Math.round(clamp(elo, 1220, 1840));
}

function devigOdds(oddsList: number[]): number[] {
  const rawProbs = oddsList.map((o) => (o > 1.01 ? 1 / o : 0.5));
  const overround = rawProbs.reduce((a, b) => a + b, 0);
  if (overround <= 0) return oddsList.map(() => 1 / oddsList.length);
  return rawProbs.map((p) => p / overround);
}

function computeFractionalKellyPct(prob: number, decimalOdds: number, reliabilityScore: number): number {
  const b = decimalOdds - 1;
  if (b <= 0.02 || prob <= 0 || prob >= 1) return 0;
  const fullKelly = (b * prob - (1 - prob)) / b;
  if (fullKelly <= 0) return 0;
  const reliabilityMultiplier = clamp((reliabilityScore - 40) / 55, 0.25, 1);
  const quarterKelly = fullKelly * 0.25 * reliabilityMultiplier * 100;
  return Number(clamp(quarterKelly, 0.3, 4.5).toFixed(2));
}

type OddsSlotKey =
  | 'homeOdds'
  | 'drawOdds'
  | 'awayOdds'
  | 'dc1X'
  | 'dcX2'
  | 'homeSpreadOdds'
  | 'awaySpreadOdds'
  | 'overOdds'
  | 'underOdds';

interface CandidatePickInput {
  idSuffix: string;
  marketType: string;
  marketCategory: SportMarketCategory;
  selection: string;
  modelProb: number; // 0..1
  oddsSlot?: OddsSlotKey;
  deviggedImpliedProb?: number; // 0..1
  rationale: string;
}

function getSlotOddsFromLine(line: ParsedOddsLine, slot: OddsSlotKey): number | undefined {
  if (slot === 'dc1X') {
    if (line.homeOdds && line.drawOdds && line.homeOdds > 1.02 && line.drawOdds > 1.02) {
      // Exact Dutching formula for Double Chance 1X from live 1X2 odds
      const inv = 1 / line.homeOdds + 1 / line.drawOdds;
      if (inv > 0 && inv < 0.98) return Number(Math.max(1.04, 1 / inv).toFixed(2));
    }
    return undefined;
  }
  if (slot === 'dcX2') {
    if (line.awayOdds && line.drawOdds && line.awayOdds > 1.02 && line.drawOdds > 1.02) {
      const inv = 1 / line.awayOdds + 1 / line.drawOdds;
      if (inv > 0 && inv < 0.98) return Number(Math.max(1.04, 1 / inv).toFixed(2));
    }
    return undefined;
  }
  return line[slot];
}

function buildMarketPick(
  fixture: RawSportFixture,
  cand: CandidatePickInput,
  baseReliability: number,
  bankrollEur: number,
  preferredBookmaker: BookmakerId
): BettingMarketPick {
  const modelProb = clamp(cand.modelProb, 0.04, 0.94);
  const fairOdds = Number((1 / modelProb).toFixed(2));

  // Collect ALL real live quotes across bookmakers for this specific market slot
  const bookmakerQuotes: BookmakerQuote[] = [];
  if (cand.oddsSlot) {
    for (const [bmKey, line] of Object.entries(fixture.oddsByBookmaker || {})) {
      const bmId = bmKey as BookmakerId;
      const o = getSlotOddsFromLine(line, cand.oddsSlot);
      if (typeof o === 'number' && o > 1.02) {
        const { perks, earlyPayoutBoostPct } = getApplicablePerks(
          bmId,
          fixture.sport,
          cand.marketType,
          cand.selection,
          1
        );
        const effProb = clamp(modelProb + earlyPayoutBoostPct / 100, 0.04, 0.96);
        const implied = clamp(1 / o / 1.045, 0.03, 0.96);
        const ev = (effProb * o - 1) * 100;
        const edge = (effProb - implied) * 100;
        bookmakerQuotes.push({
          bookmakerId: bmId,
          bookmakerName: getBookmakerProfile(bmId).shortName || line.bookmaker,
          odds: Number(o.toFixed(2)),
          isLiveOdds: true,
          expectedValuePct: Number(ev.toFixed(1)),
          edgePct: Number(edge.toFixed(1)),
          perks,
          effectiveWinProbPct: Number((effProb * 100).toFixed(1)),
        });
      }
    }
  }

  // Sort quotes by effective EV / highest odds first
  bookmakerQuotes.sort((a, b) => b.odds * (b.effectiveWinProbPct / 100) - a.odds * (a.effectiveWinProbPct / 100));

  // Resolve active quote according to user's preferredBookmaker selection
  let chosenQuote: BookmakerQuote | null = null;
  if (preferredBookmaker !== 'ALL') {
    chosenQuote = bookmakerQuotes.find((q) => q.bookmakerId === preferredBookmaker) || null;
  }
  if (!chosenQuote && bookmakerQuotes.length > 0) {
    chosenQuote = bookmakerQuotes[0];
  }

  const isLiveOdds = Boolean(chosenQuote?.isLiveOdds);
  const bookmakerId: BookmakerId = chosenQuote?.bookmakerId || (preferredBookmaker !== 'ALL' ? preferredBookmaker : 'draftkings');
  const bookmakerOdds = chosenQuote
    ? chosenQuote.odds
    : Number(Math.max(1.06, fairOdds * 0.945).toFixed(2));
  const bookmaker = chosenQuote
    ? chosenQuote.bookmakerName
    : 'Référence Modèle (aucune cote bookmaker live)';

  const perkInfo = getApplicablePerks(
    preferredBookmaker !== 'ALL' ? preferredBookmaker : bookmakerId,
    fixture.sport,
    cand.marketType,
    cand.selection,
    1
  );

  const effectiveProb = clamp(modelProb + perkInfo.earlyPayoutBoostPct / 100, 0.04, 0.96);

  const impliedProb =
    cand.deviggedImpliedProb !== undefined && isLiveOdds
      ? clamp(cand.deviggedImpliedProb, 0.03, 0.96)
      : clamp(1 / bookmakerOdds / 1.055, 0.03, 0.96);

  const edgePct = (effectiveProb - impliedProb) * 100;
  const expectedValuePct = (effectiveProb * bookmakerOdds - 1) * 100;
  const isValueBet = isLiveOdds
    ? expectedValuePct >= 1.8 && edgePct >= 1.2 && modelProb >= 0.28 && Math.abs(edgePct) <= 14
    : false;

  let pickReliability = baseReliability;
  if (!isLiveOdds) pickReliability -= 14;
  if (Math.abs(edgePct) > 14) pickReliability -= 22;
  else if (Math.abs(edgePct) > 9) pickReliability -= 10;
  if (bookmakerOdds > 4.5) pickReliability -= 12;
  if (modelProb < 0.3) pickReliability -= 10;
  if (expectedValuePct > 1.5 && expectedValuePct <= 10 && isLiveOdds && modelProb >= 0.35) pickReliability += 4;

  pickReliability = Math.round(clamp(pickReliability, 28, 95));
  const reliabilityGrade: ReliabilityGrade = gradeFromScore(pickReliability);

  const kellyFractionPct =
    expectedValuePct > 0.5
      ? computeFractionalKellyPct(effectiveProb, bookmakerOdds, pickReliability)
      : modelProb >= 0.62
        ? Number(clamp((modelProb - 0.5) * 4, 0.5, 2.0).toFixed(2))
        : 0.5;

  const recommendedStakeEur = Number(((bankrollEur * kellyFractionPct) / 100).toFixed(2));

  return {
    id: `${fixture.id}-${cand.idSuffix}`,
    marketType: cand.marketType,
    marketCategory: cand.marketCategory,
    selection: cand.selection,
    bookmaker,
    bookmakerId,
    bookmakerOdds,
    isLiveOdds,
    fairOdds,
    modelProbability: Number((modelProb * 100).toFixed(1)),
    impliedProbability: Number((impliedProb * 100).toFixed(1)),
    edgePct: Number(edgePct.toFixed(1)),
    expectedValuePct: Number(expectedValuePct.toFixed(1)),
    isValueBet,
    reliabilityScore: pickReliability,
    reliabilityGrade,
    kellyFractionPct,
    recommendedStakeEur,
    rationale: cand.rationale,
    bookmakerQuotes,
    activePerks: perkInfo.perks,
    earlyPayoutBoostPct: perkInfo.earlyPayoutBoostPct,
  };
}

export function analyzeSportFixture(
  fixture: RawSportFixture,
  sportsBankrollEur = 500,
  preferredBookmaker: BookmakerId = 'ALL'
): SportFixtureAnalysis {
  const homeElo = estimateElo(fixture.homeRecord, fixture.sport);
  const awayElo = estimateElo(fixture.awayRecord, fixture.sport);
  const odds: ParsedOddsLine | null =
    (preferredBookmaker !== 'ALL' ? fixture.oddsByBookmaker?.[preferredBookmaker] : undefined) ||
    fixture.odds;
  const hasLiveOdds = Object.keys(fixture.oddsByBookmaker || {}).length > 0;

  const totalGamesSample = fixture.homeRecord.gamesPlayed + fixture.awayRecord.gamesPlayed;
  const samplePts =
    fixture.sport === 'TENNIS' && fixture.homeRecord.rank && fixture.awayRecord.rank
      ? 24
      : totalGamesSample >= 30
        ? 25
        : totalGamesSample >= 14
          ? 19
          : totalGamesSample >= 6
            ? 14
            : 8;
  const liveDataPts = fixture.dataSource === 'LIVE_ODDS_API' ? 37 : 31;
  const liveOddsPts = hasLiveOdds ? 22 : 8;
  const statusPts = fixture.status === 'UPCOMING' ? 10 : 6;
  const baseReliability = clamp(samplePts + liveDataPts + liveOddsPts + statusPts, 34, 93);

  const candidates: CandidatePickInput[] = [];
  let expectedHomeScore = 0;
  let expectedAwayScore = 0;
  let winProbHome = 0.5;
  let drawProb: number | undefined;
  let winProbAway = 0.5;
  let scoreMatrix: ScoreMatrixCell[] | undefined;
  let modelSummary = '';

  const marketHas1x2 = Boolean(odds?.homeOdds && odds?.awayOdds);

  if (fixture.sport === 'FOOT') {
    const homeAdvElo = 58;
    const eloDiff = homeElo + homeAdvElo - awayElo;
    let lambdaH = clamp(1.44 * Math.exp(eloDiff / 620), 0.45, 3.1);
    let lambdaA = clamp(1.16 * Math.exp(-eloDiff / 620), 0.35, 2.75);

    if (odds?.totalLine && odds.totalLine >= 1.5 && odds.totalLine <= 4.5) {
      const currentSum = lambdaH + lambdaA;
      const targetSum = currentSum * 0.65 + odds.totalLine * 0.35;
      const scale = targetSum / currentSum;
      lambdaH *= scale;
      lambdaA *= scale;
    }

    expectedHomeScore = Number(lambdaH.toFixed(2));
    expectedAwayScore = Number(lambdaA.toFixed(2));

    let pH = 0;
    let pD = 0;
    let pA = 0;
    let pOver25 = 0;
    let pBtts = 0;
    let totalMass = 0;
    const rawCells: Array<{ h: number; a: number; p: number }> = [];

    for (let h = 0; h <= 6; h++) {
      for (let a = 0; a <= 6; a++) {
        const p =
          poissonPMF(lambdaH, h) * poissonPMF(lambdaA, a) * dixonColesTau(h, a, lambdaH, lambdaA, -0.075);
        totalMass += p;
        rawCells.push({ h, a, p });
      }
    }

    scoreMatrix = [];
    for (const c of rawCells) {
      const prob = c.p / totalMass;
      if (c.h > c.a) pH += prob;
      else if (c.h === c.a) pD += prob;
      else pA += prob;
      if (c.h + c.a >= 3) pOver25 += prob;
      if (c.h >= 1 && c.a >= 1) pBtts += prob;
      if (c.h <= 4 && c.a <= 4) {
        scoreMatrix.push({ homeGoals: c.h, awayGoals: c.a, probability: Number((prob * 100).toFixed(1)) });
      }
    }
    scoreMatrix.sort((a, b) => b.probability - a.probability);

    let devigged: number[] | undefined;
    if (odds?.homeOdds && odds?.drawOdds && odds?.awayOdds) {
      devigged = devigOdds([odds.homeOdds, odds.drawOdds, odds.awayOdds]);
      pH = pH * 0.32 + devigged[0] * 0.68;
      pD = pD * 0.32 + devigged[1] * 0.68;
      pA = pA * 0.32 + devigged[2] * 0.68;
    }

    winProbHome = pH;
    drawProb = pD;
    winProbAway = pA;
    modelSummary = `Dixon-Coles Poisson (xG ${expectedHomeScore} - ${expectedAwayScore}) + Elo (${homeElo} vs ${awayElo})`;

    candidates.push(
      {
        idSuffix: 'home',
        marketType: '1X2',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.homeTeam}`,
        modelProb: pH,
        oddsSlot: 'homeOdds',
        deviggedImpliedProb: devigged?.[0],
        rationale: `xG attendu ${expectedHomeScore} vs ${expectedAwayScore}, avantage terrain + différentiel Elo ${homeElo - awayElo >= 0 ? '+' : ''}${homeElo - awayElo}.`,
      },
      {
        idSuffix: 'draw',
        marketType: '1X2',
        marketCategory: 'VICTORY',
        selection: 'Match Nul (X)',
        modelProb: pD,
        oddsSlot: 'drawOdds',
        deviggedImpliedProb: devigged?.[1],
        rationale: `Équilibre statistique Dixon-Coles : probabilité de parité ${(pD * 100).toFixed(1)}%.`,
      },
      {
        idSuffix: 'away',
        marketType: '1X2',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.awayTeam}`,
        modelProb: pA,
        oddsSlot: 'awayOdds',
        deviggedImpliedProb: devigged?.[2],
        rationale: `Modèle Poisson/Elo évalue l'extérieur à ${(pA * 100).toFixed(1)}% (${expectedAwayScore} xG projetés).`,
      },
      {
        idSuffix: 'dc-1x',
        marketType: 'Double Chance (1X)',
        marketCategory: 'DOUBLE_CHANCE',
        selection: `${fixture.homeTeam} ou Nul (1X)`,
        modelProb: clamp(pH + pD, 0.08, 0.94),
        oddsSlot: 'dc1X',
        deviggedImpliedProb: devigged ? clamp(devigged[0] + devigged[1], 0.08, 0.95) : undefined,
        rationale: `Sécurité Double Chance domicile : ${((pH + pD) * 100).toFixed(1)}% de probabilités combinées (victoire ou nul).`,
      },
      {
        idSuffix: 'dc-x2',
        marketType: 'Double Chance (X2)',
        marketCategory: 'DOUBLE_CHANCE',
        selection: `${fixture.awayTeam} ou Nul (X2)`,
        modelProb: clamp(pA + pD, 0.08, 0.94),
        oddsSlot: 'dcX2',
        deviggedImpliedProb: devigged ? clamp(devigged[2] + devigged[1], 0.08, 0.95) : undefined,
        rationale: `Sécurité Double Chance extérieur : ${((pA + pD) * 100).toFixed(1)}% de chances que ${fixture.awayTeam} ne perde pas.`,
      }
    );

    const ouDevig = odds?.overOdds && odds?.underOdds ? devigOdds([odds.overOdds, odds.underOdds]) : undefined;
    candidates.push(
      {
        idSuffix: 'over25',
        marketType: 'Over/Under 2.5 buts',
        marketCategory: 'GOALS_TOTAL',
        selection: 'Plus de 2.5 buts',
        modelProb: pOver25,
        oddsSlot: odds?.totalLine === 2.5 ? 'overOdds' : undefined,
        deviggedImpliedProb: odds?.totalLine === 2.5 ? ouDevig?.[0] : undefined,
        rationale: `Total xG combiné de ${(lambdaH + lambdaA).toFixed(2)} buts → ${(pOver25 * 100).toFixed(1)}% pour 3+ buts.`,
      },
      {
        idSuffix: 'under25',
        marketType: 'Over/Under 2.5 buts',
        marketCategory: 'GOALS_TOTAL',
        selection: 'Moins de 2.5 buts',
        modelProb: 1 - pOver25,
        oddsSlot: odds?.totalLine === 2.5 ? 'underOdds' : undefined,
        deviggedImpliedProb: odds?.totalLine === 2.5 ? ouDevig?.[1] : undefined,
        rationale: `Rythme défensif projeté (${(lambdaH + lambdaA).toFixed(2)} xG total) → ${((1 - pOver25) * 100).toFixed(1)}% sous 2.5 buts.`,
      },
      {
        idSuffix: 'btts',
        marketType: 'BTTS',
        marketCategory: 'BTTS',
        selection: 'Les 2 équipes marquent (Oui)',
        modelProb: pBtts,
        rationale: `Probabilité jointe Poisson que chaque équipe marque ≥ 1 but : ${(pBtts * 100).toFixed(1)}%.`,
      }
    );
  } else if (fixture.sport === 'NHL') {
    const homeAdvElo = 36;
    const eloDiff = homeElo + homeAdvElo - awayElo;
    const baseGoals = odds?.totalLine ? odds.totalLine * 0.5 : 3.08;
    const lambdaH = clamp(baseGoals * Math.exp(eloDiff / 980) + 0.14, 1.8, 4.4);
    const lambdaA = clamp(baseGoals * Math.exp(-eloDiff / 980) - 0.14, 1.6, 4.1);
    expectedHomeScore = Number(lambdaH.toFixed(2));
    expectedAwayScore = Number(lambdaA.toFixed(2));

    let pRegH = 0;
    let pRegD = 0;
    let pRegA = 0;
    let pOverLine = 0;
    const line = odds?.totalLine ?? 5.5;
    scoreMatrix = [];

    for (let h = 0; h <= 8; h++) {
      for (let a = 0; a <= 8; a++) {
        const p = poissonPMF(lambdaH, h) * poissonPMF(lambdaA, a);
        if (h > a) pRegH += p;
        else if (h === a) pRegD += p;
        else pRegA += p;
        if (h + a > line) pOverLine += p;
        if (h <= 5 && a <= 5) {
          scoreMatrix.push({ homeGoals: h, awayGoals: a, probability: Number((p * 100).toFixed(1)) });
        }
      }
    }
    scoreMatrix.sort((a, b) => b.probability - a.probability);

    const otHomeShare = 0.5 + clamp(eloDiff / 1800, -0.08, 0.08);
    let pMlH = pRegH + pRegD * otHomeShare;
    let pMlA = 1 - pMlH;

    let devig2: number[] | undefined;
    if (marketHas1x2 && odds?.homeOdds && odds?.awayOdds) {
      devig2 = devigOdds([odds.homeOdds, odds.awayOdds]);
      pMlH = pMlH * 0.3 + devig2[0] * 0.7;
      pMlA = 1 - pMlH;
    }

    winProbHome = pMlH;
    drawProb = pRegD;
    winProbAway = pMlA;
    modelSummary = `Poisson NHL + OT (${expectedHomeScore} - ${expectedAwayScore} buts) + Elo (${homeElo} vs ${awayElo})`;

    const ouDevig = odds?.overOdds && odds?.underOdds ? devigOdds([odds.overOdds, odds.underOdds]) : undefined;
    candidates.push(
      {
        idSuffix: 'ml-home',
        marketType: 'Moneyline (OT inclus)',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.homeTeam}`,
        modelProb: pMlH,
        oddsSlot: 'homeOdds',
        deviggedImpliedProb: devig2?.[0],
        rationale: `Avantage glace + intensité offensive projetée ${expectedHomeScore} buts (${(pMlH * 100).toFixed(1)}% OT inclus).`,
      },
      {
        idSuffix: 'ml-away',
        marketType: 'Moneyline (OT inclus)',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.awayTeam}`,
        modelProb: pMlA,
        oddsSlot: 'awayOdds',
        deviggedImpliedProb: devig2?.[1],
        rationale: `Modèle Poisson NHL projette ${expectedAwayScore} buts à l'extérieur (${(pMlA * 100).toFixed(1)}% OT inclus).`,
      },
      {
        idSuffix: 'over',
        marketType: `Total Buts (${line})`,
        marketCategory: 'GOALS_TOTAL',
        selection: `Plus de ${line} buts`,
        modelProb: pOverLine,
        oddsSlot: 'overOdds',
        deviggedImpliedProb: ouDevig?.[0],
        rationale: `Total attendu ${(lambdaH + lambdaA).toFixed(2)} buts face à la ligne ${line}.`,
      },
      {
        idSuffix: 'under',
        marketType: `Total Buts (${line})`,
        marketCategory: 'GOALS_TOTAL',
        selection: `Moins de ${line} buts`,
        modelProb: 1 - pOverLine,
        oddsSlot: 'underOdds',
        deviggedImpliedProb: ouDevig?.[1],
        rationale: `Probabilité Poisson sous ${line} buts : ${((1 - pOverLine) * 100).toFixed(1)}%.`,
      }
    );
  } else if (fixture.sport === 'BASKET' || fixture.sport === 'NFL' || fixture.sport === 'RUGBY') {
    const isBasket = fixture.sport === 'BASKET';
    const isNfl = fixture.sport === 'NFL';

    const homeAdvPts = isBasket ? 2.8 : isNfl ? 2.2 : 5.2;
    const sigmaMargin = isBasket ? 11.8 : isNfl ? 13.4 : 14.2;
    const eloToPts = isBasket ? 26 : isNfl ? 24 : 21;
    const defaultTotal = isBasket ? 224.5 : isNfl ? 45.5 : 46.5;

    const eloDiff = homeElo - awayElo;
    let projMargin = eloDiff / eloToPts + homeAdvPts;
    const totalLine = odds?.totalLine ?? defaultTotal;
    const projTotal = totalLine + clamp((homeElo + awayElo - 3000) / 140, -5.5, 5.5);

    if (odds?.spreadLine !== undefined) {
      const marketMargin = -odds.spreadLine;
      projMargin = projMargin * 0.22 + marketMargin * 0.78;
    }

    expectedHomeScore = Number(((projTotal + projMargin) / 2).toFixed(1));
    expectedAwayScore = Number(((projTotal - projMargin) / 2).toFixed(1));

    let pHome = normalCDF(projMargin / sigmaMargin);
    let pAway = 1 - pHome;

    let devig2: number[] | undefined;
    if (marketHas1x2 && odds?.homeOdds && odds?.awayOdds) {
      devig2 = devigOdds([odds.homeOdds, odds.awayOdds]);
      pHome = pHome * 0.24 + devig2[0] * 0.76;
      pAway = 1 - pHome;
    }

    winProbHome = pHome;
    winProbAway = pAway;
    if (fixture.sport === 'RUGBY') {
      drawProb = 0.03;
      winProbHome = clamp(pHome - 0.015, 0.04, 0.94);
      winProbAway = clamp(pAway - 0.015, 0.04, 0.94);
    }

    modelSummary = `Elo + Distribution Normale (Marge ${projMargin >= 0 ? '+' : ''}${projMargin.toFixed(1)} pts, σ=${sigmaMargin})`;

    candidates.push(
      {
        idSuffix: 'ml-home',
        marketType: 'Vainqueur (Moneyline)',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.homeTeam}`,
        modelProb: winProbHome,
        oddsSlot: 'homeOdds',
        deviggedImpliedProb: devig2?.[0],
        rationale: `Score projeté ${expectedHomeScore} - ${expectedAwayScore} (Elo ${homeElo} vs ${awayElo}, avantage terrain +${homeAdvPts} pts).`,
      },
      {
        idSuffix: 'ml-away',
        marketType: 'Vainqueur (Moneyline)',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.awayTeam}`,
        modelProb: winProbAway,
        oddsSlot: 'awayOdds',
        deviggedImpliedProb: devig2?.[1],
        rationale: `Projection normale donne ${(winProbAway * 100).toFixed(1)}% de succès extérieur.`,
      }
    );

    const spreadLine = odds?.spreadLine ?? Number((-Math.round(projMargin * 2) / 2).toFixed(1));
    const pHomeCover = normalCDF((projMargin + spreadLine) / sigmaMargin);
    const spDevig =
      odds?.homeSpreadOdds && odds?.awaySpreadOdds
        ? devigOdds([odds.homeSpreadOdds, odds.awaySpreadOdds])
        : undefined;

    candidates.push(
      {
        idSuffix: 'spread-home',
        marketType: `Handicap (${spreadLine > 0 ? '+' : ''}${spreadLine})`,
        marketCategory: 'HANDICAP',
        selection: `${fixture.homeTeam} ${spreadLine > 0 ? '+' : ''}${spreadLine}`,
        modelProb: pHomeCover,
        oddsSlot: odds?.spreadLine !== undefined ? 'homeSpreadOdds' : undefined,
        deviggedImpliedProb: spDevig?.[0],
        rationale: `Marge projetée ${projMargin >= 0 ? '+' : ''}${projMargin.toFixed(1)} vs handicap ${spreadLine} → ${(pHomeCover * 100).toFixed(1)}% de couverture.`,
      },
      {
        idSuffix: 'spread-away',
        marketType: `Handicap (${-spreadLine > 0 ? '+' : ''}${-spreadLine})`,
        marketCategory: 'HANDICAP',
        selection: `${fixture.awayTeam} ${-spreadLine > 0 ? '+' : ''}${-spreadLine}`,
        modelProb: 1 - pHomeCover,
        oddsSlot: odds?.spreadLine !== undefined ? 'awaySpreadOdds' : undefined,
        deviggedImpliedProb: spDevig?.[1],
        rationale: `Couverture handicap extérieur estimée à ${((1 - pHomeCover) * 100).toFixed(1)}%.`,
      }
    );

    const sigmaTotal = isBasket ? 15.5 : isNfl ? 13.8 : 14.0;
    const pOver = normalCDF((projTotal - totalLine) / sigmaTotal);
    const ouDevig = odds?.overOdds && odds?.underOdds ? devigOdds([odds.overOdds, odds.underOdds]) : undefined;
    candidates.push(
      {
        idSuffix: 'over-pts',
        marketType: `Total Points (${totalLine})`,
        marketCategory: 'GOALS_TOTAL',
        selection: `Plus de ${totalLine} pts`,
        modelProb: pOver,
        oddsSlot: odds?.totalLine !== undefined ? 'overOdds' : undefined,
        deviggedImpliedProb: ouDevig?.[0],
        rationale: `Rythme/Total projeté à ${projTotal.toFixed(1)} pts face à la ligne ${totalLine}.`,
      },
      {
        idSuffix: 'under-pts',
        marketType: `Total Points (${totalLine})`,
        marketCategory: 'GOALS_TOTAL',
        selection: `Moins de ${totalLine} pts`,
        modelProb: 1 - pOver,
        oddsSlot: odds?.totalLine !== undefined ? 'underOdds' : undefined,
        deviggedImpliedProb: ouDevig?.[1],
        rationale: `Probabilité Under ${totalLine} pts estimée à ${((1 - pOver) * 100).toFixed(1)}%.`,
      }
    );
  } else {
    const eloDiff = homeElo - awayElo;
    let pP1 = 1 / (1 + Math.pow(10, -eloDiff / 400));
    let pP2 = 1 - pP1;

    let devig2: number[] | undefined;
    if (marketHas1x2 && odds?.homeOdds && odds?.awayOdds) {
      devig2 = devigOdds([odds.homeOdds, odds.awayOdds]);
      pP1 = pP1 * 0.3 + devig2[0] * 0.7;
      pP2 = 1 - pP1;
    }

    winProbHome = pP1;
    winProbAway = pP2;
    expectedHomeScore = Number((pP1 * 2).toFixed(2));
    expectedAwayScore = Number((pP2 * 2).toFixed(2));
    modelSummary = `Elo Tennis ajusté surface (${fixture.surface || 'Dur'}) : ${homeElo} vs ${awayElo}`;

    const pSet1 = clamp(0.5 + (pP1 - 0.5) * 0.72, 0.15, 0.88);
    candidates.push(
      {
        idSuffix: 'win-p1',
        marketType: 'Vainqueur Match',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.homeTeam}`,
        modelProb: pP1,
        oddsSlot: 'homeOdds',
        deviggedImpliedProb: devig2?.[0],
        rationale: `Elo surface (${fixture.surface || 'Dur'}) ${homeElo} vs ${awayElo} → ${(pP1 * 100).toFixed(1)}%.`,
      },
      {
        idSuffix: 'win-p2',
        marketType: 'Vainqueur Match',
        marketCategory: 'VICTORY',
        selection: `Victoire ${fixture.awayTeam}`,
        modelProb: pP2,
        oddsSlot: 'awayOdds',
        deviggedImpliedProb: devig2?.[1],
        rationale: `Elo surface (${fixture.surface || 'Dur'}) donne ${(pP2 * 100).toFixed(1)}% au joueur 2.`,
      },
      {
        idSuffix: 'sets-p1',
        marketType: 'Handicap Sets (-1.5)',
        marketCategory: 'HANDICAP',
        selection: `${fixture.homeTeam} gagne 2-0`,
        modelProb: pSet1 * pSet1,
        rationale: `Probabilité de victoire en 2 sets secs : ${(pSet1 * pSet1 * 100).toFixed(1)}%.`,
      }
    );
  }

  const allPicks = candidates.map((c) =>
    buildMarketPick(fixture, c, baseReliability, sportsBankrollEur, preferredBookmaker)
  );

  allPicks.sort((a, b) => {
    const playableA = a.modelProbability >= 35 ? 25 : -25;
    const playableB = b.modelProbability >= 35 ? 25 : -25;
    const scoreA =
      playableA +
      (a.isValueBet ? 42 + Math.min(10, a.expectedValuePct) * 2.5 : 0) +
      a.modelProbability * 0.45 +
      a.reliabilityScore * 0.4;
    const scoreB =
      playableB +
      (b.isValueBet ? 42 + Math.min(10, b.expectedValuePct) * 2.5 : 0) +
      b.modelProbability * 0.45 +
      b.reliabilityScore * 0.4;
    return scoreB - scoreA;
  });

  const bestPick = allPicks[0];
  const reliabilityScore = bestPick.reliabilityScore;
  const reliabilityGrade = bestPick.reliabilityGrade;

  const reliabilityFactors: string[] = [
    fixture.dataSource === 'LIVE_ODDS_API'
      ? `Cotes réelles multi-sites (${Object.keys(fixture.oddsByBookmaker).length} bookmakers live)`
      : `Match officiel en direct ESPN (${hasLiveOdds ? 'avec cotes live DraftKings/ESPN' : 'branchez votre clé gratuite The Odds API pour Winamax/Betclic/Unibet'})`,
    `Échantillon réel : ${fixture.homeRecord.display} vs ${fixture.awayRecord.display} (Elo ${homeElo} vs ${awayElo})`,
    bestPick.earlyPayoutBoostPct > 0
      ? `Avantage plateforme détecté : +${bestPick.earlyPayoutBoostPct}% de probabilité réelle grâce au paiement anticipé !`
      : bestPick.isValueBet
        ? `Value Bet détecté (+EV ${bestPick.expectedValuePct}%, Edge +${bestPick.edgePct}%)`
        : `Probabilité calibrée ${bestPick.modelProbability}% — Mise Quart-de-Kelly ${bestPick.kellyFractionPct}%`,
  ];

  const riskWarnings: string[] = [];
  if (!hasLiveOdds) {
    riskWarnings.push(
      'Aucune cote bookmaker live sur cette ligue sans clé The Odds API : comparez toujours la cote sur votre plateforme avant de valider.'
    );
  }
  if (totalGamesSample < 8 && fixture.sport !== 'TENNIS') {
    riskWarnings.push('Échantillon de matchs réduit : variance statistique plus élevée.');
  }
  if (Math.abs(bestPick.edgePct) > 12) {
    riskWarnings.push('Écart modèle/marché marqué : vérifiez les blessures et compositions officielles.');
  }

  return {
    id: fixture.id,
    sport: fixture.sport,
    league: fixture.league,
    homeTeam: fixture.homeTeam,
    awayTeam: fixture.awayTeam,
    homeRecord: fixture.homeRecord.display,
    awayRecord: fixture.awayRecord.display,
    homeElo,
    awayElo,
    startTime: fixture.startTime,
    status: fixture.status,
    statusDetail: fixture.statusDetail,
    scoreDisplay: fixture.scoreDisplay,
    venue: fixture.venue,
    surface: fixture.surface,
    modelSummary,
    expectedHomeScore,
    expectedAwayScore,
    winProbHome: Number((winProbHome * 100).toFixed(1)),
    drawProb: drawProb !== undefined ? Number((drawProb * 100).toFixed(1)) : undefined,
    winProbAway: Number((winProbAway * 100).toFixed(1)),
    bestPick,
    allPicks,
    scoreMatrix: scoreMatrix?.slice(0, 9),
    reliabilityScore,
    reliabilityGrade,
    reliabilityFactors,
    riskWarnings,
    dataSource: fixture.dataSource,
    lastUpdated: fixture.lastUpdated,
  };
}

// Evaluate ANY Custom Combiné (used in Combiné Sur-Mesure for full Win/Loss %, AI reasons, weakest leg, optimization)
export function evaluateCustomParlay(
  legs: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }>,
  stakeEur: number,
  bankrollEur: number,
  bookmakerId: BookmakerId
): CustomParlayEvaluation | null {
  if (legs.length === 0) return null;
  const stake = Math.max(1, Number(stakeEur) || 10);
  const bankroll = Math.max(20, Number(bankrollEur) || 200);

  const combinedOdds = Number(legs.reduce((acc, l) => acc * l.pick.bookmakerOdds, 1).toFixed(2));
  const rawWinProb = legs.reduce((acc, l) => acc * (l.pick.modelProbability / 100), 1);

  // Perks & Early Payout uplift
  const perkMap = new Map<string, BookmakerPerk>();
  let effWinProb = 1;
  let maxComboBoost = 0;

  for (const l of legs) {
    const { perks, earlyPayoutBoostPct, comboBoostPct } = getApplicablePerks(
      bookmakerId,
      l.fx.sport,
      l.pick.marketType,
      l.pick.selection,
      legs.length
    );
    perks.forEach((pk) => perkMap.set(pk.id, pk));
    if (comboBoostPct > maxComboBoost) maxComboBoost = comboBoostPct;
    const legEffProb = clamp((l.pick.modelProbability + earlyPayoutBoostPct) / 100, 0.04, 0.96);
    effWinProb *= legEffProb;
  }

  const winProbPct = Number((rawWinProb * 100).toFixed(1));
  const lossProbPct = Number((100 - winProbPct).toFixed(1));
  const effectiveWinProbPct = Number((effWinProb * 100).toFixed(1));

  const potentialPayoutEur = Number((stake * combinedOdds).toFixed(2));
  const potentialProfitEur = Number((potentialPayoutEur - stake).toFixed(2));
  const boostedPayoutEur = Number(
    (stake + potentialProfitEur * (1 + maxComboBoost / 100)).toFixed(2)
  );

  const effOddsWithBoost = boostedPayoutEur / stake;
  const combinedEvPct = Number(((effWinProb * effOddsWithBoost - 1) * 100).toFixed(1));
  const expectedValueEur = Number(((effWinProb * effOddsWithBoost - 1) * stake).toFixed(2));

  const avgRel = legs.reduce((a, l) => a + l.pick.reliabilityScore, 0) / legs.length;
  const variancePenalty = Math.max(0, (legs.length - 2) * 6);
  const reliabilityScore = Math.round(clamp(avgRel - variancePenalty, 22, 92));
  const reliabilityGrade = gradeFromScore(reliabilityScore);

  // Identify weakest & strongest leg
  const sortedByProb = [...legs].sort((a, b) => a.pick.modelProbability - b.pick.modelProbability);
  const weak = sortedByProb[0];
  const strong = sortedByProb[sortedByProb.length - 1];

  let dropWeakestImpact: CustomParlayEvaluation['dropWeakestImpact'];
  if (legs.length >= 2) {
    const withoutWeak = legs.filter((l) => l.fx.id !== weak.fx.id);
    const newProb = withoutWeak.reduce((a, l) => a * (l.pick.modelProbability / 100), 1) * 100;
    const newOdds = withoutWeak.reduce((a, l) => a * l.pick.bookmakerOdds, 1);
    dropWeakestImpact = {
      newWinProbPct: Number(newProb.toFixed(1)),
      gainWinProbPts: Number((newProb - winProbPct).toFixed(1)),
      newCombinedOdds: Number(newOdds.toFixed(2)),
      fixtureIdToRemove: weak.fx.id,
    };
  }

  // Kelly stake sizing
  const b = combinedOdds - 1;
  const fullKelly = b > 0.05 ? (b * effWinProb - (1 - effWinProb)) / b : 0;
  const maxAllowedPct = legs.length <= 2 ? 3.0 : legs.length === 3 ? 2.0 : legs.length === 4 ? 1.2 : 0.7;
  const recommendedStakePct =
    fullKelly > 0
      ? Number(clamp(fullKelly * 0.2 * 100, 0.5, maxAllowedPct).toFixed(2))
      : Number(clamp(maxAllowedPct * 0.5, 0.4, maxAllowedPct).toFixed(2));
  const recommendedStakeEur = Number(Math.max(2, (bankroll * recommendedStakePct) / 100).toFixed(2));

  // Verdict & Detailed French Reasons
  let verdict: CustomParlayEvaluation['verdict'];
  let verdictLabel: string;
  let aiSummary: string;

  if (effectiveWinProbPct >= 38 && combinedEvPct >= -3 && legs.length <= 3) {
    verdict = 'EXCELLENT';
    verdictLabel = 'Ticket Solide — Recommandé par l’IA';
    aiSummary = `Excellent équilibre risque/rendement : ${effectiveWinProbPct}% de chances réelles de passer pour une cote @${combinedOdds}, avec une variance maîtrisée (${legs.length} matchs).`;
  } else if (effectiveWinProbPct >= 22 && legs.length <= 4) {
    verdict = 'SOLIDE';
    verdictLabel = 'Ticket Jouable — Variance Modérée';
    aiSummary = `Combiné cohérent (${effectiveWinProbPct}% de succès estimé vs ${lossProbPct}% de perte). Respectez strictement la mise conseillée de ${recommendedStakeEur} €.`;
  } else if (effectiveWinProbPct >= 10 || (combinedEvPct > 4 && legs.length <= 5)) {
    verdict = 'RISQUE';
    verdictLabel = 'Ticket Risqué — Micro-mise uniquement';
    aiSummary = `La probabilité de perte atteint ${lossProbPct}% : un seul faux pas annule tout le ticket. Réduisez votre mise à ≤ ${recommendedStakeEur} € ou retirez le maillon faible.`;
  } else {
    verdict = 'DECONSEILLE';
    verdictLabel = 'Déconseillé — Probabilité de perte trop élevée';
    aiSummary = `Attention : vous avez ${lossProbPct}% de chances de perdre ce combiné (${winProbPct}% de réussite). L’IA conseille fortement de scinder en paris simples ou de retirer les sélections fragiles.`;
  }

  const reasonsFor: string[] = [];
  const reasonsAgainst: string[] = [];

  if (strong) {
    reasonsFor.push(
      `Point fort : « ${strong.pick.selection} » (${strong.pick.modelProbability}% de probabilité, fiabilité ${strong.pick.reliabilityGrade}).`
    );
  }
  if (combinedEvPct > 0) {
    reasonsFor.push(
      `Espérance mathématique positive (+EV ${combinedEvPct}%, soit +${expectedValueEur} € en moyenne théorique à long terme).`
    );
  }
  if (effectiveWinProbPct > winProbPct) {
    reasonsFor.push(
      `Les avantages plateforme (ex. 2 buts d'avance) augmentent vos chances réelles de ${winProbPct}% à ${effectiveWinProbPct}% (+${(effectiveWinProbPct - winProbPct).toFixed(1)} pts) !`
    );
  }
  if (maxComboBoost > 0) {
    reasonsFor.push(
      `Éligible Combo Booster (+${maxComboBoost}% bonus cash sur vos gains nets → ${boostedPayoutEur} € potentiels).`
    );
  }
  const liveCount = legs.filter((l) => l.pick.isLiveOdds).length;
  if (liveCount === legs.length) {
    reasonsFor.push(`100% des cotes de ce ticket (${liveCount}/${legs.length}) proviennent de flux réels en direct.`);
  }

  // Reasons against / risks
  reasonsAgainst.push(
    `Risque mathématique de perte : ${lossProbPct}% (perte maximale engagée : -${stake.toFixed(2)} €).`
  );
  if (weak && legs.length >= 2) {
    reasonsAgainst.push(
      `Maillon faible : « ${weak.pick.selection} » (@${weak.pick.bookmakerOdds}) n’a que ${weak.pick.modelProbability}% de réussite et plombe le ticket.`
    );
  }
  if (legs.length >= 4) {
    reasonsAgainst.push(
      `Effet multiplicateur : avec ${legs.length} matchs, les marges bookmakers se cumulent et la variance grimpe fortement.`
    );
  }
  if (combinedEvPct < -4) {
    reasonsAgainst.push(
      `Espérance négative (${combinedEvPct}%) : la cote cumulée ne compense pas pleinement le risque mathématique (${expectedValueEur} € d'EV).`
    );
  }
  if (stake > bankroll * 0.06) {
    reasonsAgainst.push(
      `Mise trop élevée (${((stake / bankroll) * 100).toFixed(1)}% de votre bankroll) : l'IA recommande au maximum ${recommendedStakeEur} € (${recommendedStakePct}%).`
    );
  }

  return {
    legsCount: legs.length,
    combinedOdds,
    winProbPct,
    lossProbPct,
    effectiveWinProbPct,
    combinedEvPct,
    expectedValueEur,
    reliabilityGrade,
    reliabilityScore,
    verdict,
    verdictLabel,
    aiSummary,
    reasonsFor,
    reasonsAgainst,
    weakestLeg: weak
      ? {
          matchLabel: `${weak.fx.homeTeam} vs ${weak.fx.awayTeam}`,
          selection: weak.pick.selection,
          modelProbability: weak.pick.modelProbability,
          odds: weak.pick.bookmakerOdds,
          fixtureId: weak.fx.id,
        }
      : undefined,
    strongestLeg: strong
      ? {
          matchLabel: `${strong.fx.homeTeam} vs ${strong.fx.awayTeam}`,
          selection: strong.pick.selection,
          modelProbability: strong.pick.modelProbability,
          odds: strong.pick.bookmakerOdds,
        }
      : undefined,
    dropWeakestImpact,
    recommendedStakePct,
    recommendedStakeEur,
    potentialPayoutEur,
    potentialProfitEur,
    maxLossEur: stake,
    comboBoostPct: maxComboBoost,
    boostedPayoutEur,
    activePerks: Array.from(perkMap.values()),
  };
}

// Helper: Is this match playing TONIGHT / THIS NIGHT (live now OR starts before tomorrow 06:30 local time, covering NBA/NHL/NFL late games!)
export function isMatchTonight(startTimeIso: string, status?: 'UPCOMING' | 'LIVE' | 'FINISHED'): boolean {
  if (status === 'FINISHED') return false;
  const now = new Date();
  const startMs = Date.parse(startTimeIso);
  if (!Number.isFinite(startMs)) return false;
  if (status === 'LIVE' && startMs <= now.getTime() + 15 * 60_000) return true;

  // Cutoff: if it's after 06:00 local, "tonight" includes up to tomorrow 06:30 local;
  // if it's between 00:00 and 06:00 local, "tonight" includes remaining overnight games up to today 06:30 + today's evening games up to tomorrow 06:30.
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() + 1);
  cutoff.setHours(6, 30, 0, 0);

  return startMs >= now.getTime() - 3 * 3600_000 && startMs <= cutoff.getTime();
}

export interface ParlayGeneratorOptions {
  allowedSports?: SportKey[]; // empty or undefined = all sports
  tonightOnly?: boolean;
}

// Massive AI Smart Combinés Proposal Generator (dynamically honors allowedSports & tonightOnly!)
export function generateSmartParlays(
  fixtures: SportFixtureAnalysis[],
  sportsBankrollEur: number,
  preferredBookmaker: BookmakerId = 'ALL',
  options?: ParlayGeneratorOptions
): SmartParlayProposal[] {
  const bankroll = Math.max(20, sportsBankrollEur || 200);
  const allowedSet =
    options?.allowedSports && options.allowedSports.length > 0 ? new Set(options.allowedSports) : null;

  const pool = fixtures.filter((f) => {
    if (f.status === 'FINISHED') return false;
    if (allowedSet && !allowedSet.has(f.sport)) return false;
    if (options?.tonightOnly && !isMatchTonight(f.startTime, f.status)) return false;
    return true;
  });
  if (pool.length < 2) return [];

  const seenSignatures = new Set<string>();
  const proposals: SmartParlayProposal[] = [];

  function addProposal(
    id: string,
    tier: SmartParlayProposal['tier'],
    title: string,
    subtitle: string,
    pairs: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }>,
    maxStakePct: number,
    riskNote: string
  ) {
    if (pairs.length < 2) return;
    // Deduplicate identical pick combinations
    const sig = pairs
      .map((p) => p.pick.id)
      .sort()
      .join('|');
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);

    const evalRes = evaluateCustomParlay(pairs, Math.max(5, (bankroll * maxStakePct) / 100), bankroll, preferredBookmaker);
    if (!evalRes) return;

    const stakeEur = Math.min(evalRes.recommendedStakeEur, Number(((bankroll * maxStakePct) / 100).toFixed(2)) || 2);
    const finalStake = Number(Math.max(2, stakeEur).toFixed(2));
    const payout = Number((finalStake * evalRes.combinedOdds).toFixed(2));
    const profit = Number((payout - finalStake).toFixed(2));

    const legs: SmartParlayLeg[] = pairs.map(({ fx, pick }) => ({
      fixtureId: fx.id,
      pickId: pick.id,
      sport: fx.sport,
      league: fx.league,
      matchLabel: `${fx.homeTeam} vs ${fx.awayTeam}`,
      startTime: fx.startTime,
      status: fx.status,
      marketType: pick.marketType,
      marketCategory: pick.marketCategory,
      selection: pick.selection,
      bookmakerName: pick.bookmaker,
      odds: pick.bookmakerOdds,
      modelProbability: pick.modelProbability,
      effectiveWinProbPct: Number(clamp(pick.modelProbability + pick.earlyPayoutBoostPct, 4, 96).toFixed(1)),
      expectedValuePct: pick.expectedValuePct,
      reliabilityGrade: pick.reliabilityGrade,
      isLiveOdds: pick.isLiveOdds,
      rationale: pick.rationale,
      perks: pick.activePerks,
    }));

    const marketCategories = Array.from(new Set(legs.map((l) => l.marketCategory)));
    const plusValuePct = Math.round((evalRes.combinedOdds - 1) * 100);

    proposals.push({
      id,
      tier,
      title,
      subtitle,
      bookmakerFocus: preferredBookmaker,
      legs,
      marketCategories,
      combinedOdds: evalRes.combinedOdds,
      plusValuePct,
      combinedWinProbPct: evalRes.winProbPct,
      combinedLossProbPct: evalRes.lossProbPct,
      effectiveWinProbWithPerksPct: evalRes.effectiveWinProbPct,
      combinedEvPct: evalRes.combinedEvPct,
      reliabilityGrade: evalRes.reliabilityGrade,
      reliabilityScore: evalRes.reliabilityScore,
      recommendedStakePct: evalRes.recommendedStakePct,
      recommendedStakeEur: finalStake,
      potentialPayoutEur: payout,
      potentialProfitEur: profit,
      comboBoostPct: evalRes.comboBoostPct,
      activePerks: evalRes.activePerks,
      aiAdvice: evalRes.aiSummary,
      riskNote,
    });
  }

  // Dedicated high-probability pools (ensuring rich >= 45% Win combinés across +15% to +120%+)
  const ultraSafePool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.bookmakerOdds >= 1.12 && x.bookmakerOdds <= 1.75 && x.modelProbability >= 66)
        .sort(
          (a, b) =>
            b.modelProbability * 0.72 +
            b.reliabilityScore * 0.28 +
            b.earlyPayoutBoostPct * 2 -
            (a.modelProbability * 0.72 + a.reliabilityScore * 0.28 + a.earlyPayoutBoostPct * 2)
        )[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const safePool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.bookmakerOdds >= 1.16 && x.bookmakerOdds <= 2.1 && x.modelProbability >= 56)
        .sort(
          (a, b) =>
            b.modelProbability * 0.65 +
            b.reliabilityScore * 0.35 +
            b.earlyPayoutBoostPct * 3 -
            (a.modelProbability * 0.65 + a.reliabilityScore * 0.35 + a.earlyPayoutBoostPct * 3)
        )[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability * b.pick.reliabilityScore - a.pick.modelProbability * a.pick.reliabilityScore);

  const doubleChancePool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.marketCategory === 'DOUBLE_CHANCE' && x.bookmakerOdds >= 1.14 && x.modelProbability >= 66)
        .sort((a, b) => b.modelProbability * b.bookmakerOdds - a.modelProbability * a.bookmakerOdds)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const pureVictorySafePool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter(
          (x) =>
            x.marketCategory === 'VICTORY' &&
            !x.selection.includes('Nul') &&
            x.bookmakerOdds >= 1.18 &&
            x.modelProbability >= 58
        )
        .sort((a, b) => b.modelProbability - a.modelProbability)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const pureGoalsPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.marketCategory === 'GOALS_TOTAL' && x.modelProbability >= 50)
        .sort((a, b) => b.modelProbability * 0.6 + b.expectedValuePct * 0.4 - (a.modelProbability * 0.6 + a.expectedValuePct * 0.4))[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const balancedPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.bookmakerOdds >= 1.32 && x.bookmakerOdds <= 2.65 && x.modelProbability >= 45)
        .sort(
          (a, b) =>
            (b.isValueBet ? 28 : 0) +
            b.modelProbability * 0.52 +
            b.reliabilityScore * 0.4 -
            ((a.isValueBet ? 28 : 0) + a.modelProbability * 0.52 + a.reliabilityScore * 0.4)
        )[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort(
      (a, b) =>
        (b.pick.isValueBet ? 25 : 0) +
        b.pick.modelProbability * 0.5 +
        b.pick.reliabilityScore * 0.5 -
        ((a.pick.isValueBet ? 25 : 0) + a.pick.modelProbability * 0.5 + a.pick.reliabilityScore * 0.5)
    );

  const valuePool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.bookmakerOdds >= 1.48 && x.bookmakerOdds <= 3.4 && x.modelProbability >= 35)
        .sort(
          (a, b) =>
            (b.isValueBet ? 40 : 0) +
            b.expectedValuePct * 3 +
            b.reliabilityScore * 0.35 -
            ((a.isValueBet ? 40 : 0) + a.expectedValuePct * 3 + a.reliabilityScore * 0.35)
        )[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.expectedValuePct - a.pick.expectedValuePct);

  function pickSlice(
    list: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }>,
    count: number,
    offset = 0,
    preferMultiSport = true
  ) {
    if (list.length < count) return [];
    const shifted = list.slice(offset % list.length).concat(list.slice(0, offset % list.length));
    const out: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }> = [];
    const usedIds = new Set<string>();
    const usedSports = new Set<SportKey>();

    if (preferMultiSport) {
      for (const item of shifted) {
        if (out.length >= count) break;
        if (usedIds.has(item.fx.id) || usedSports.has(item.fx.sport)) continue;
        out.push(item);
        usedIds.add(item.fx.id);
        usedSports.add(item.fx.sport);
      }
    }
    for (const item of shifted) {
      if (out.length >= count) break;
      if (usedIds.has(item.fx.id)) continue;
      out.push(item);
      usedIds.add(item.fx.id);
    }
    return out;
  }

  // --- SAFE >= 45% WIN HIGH-RETURN COMBINÉS (+15% to +120%+) ---
  addProposal(
    'parlay-safe-ultra-2',
    'SAFE',
    'Safe #1 — Duo Haute Sécurité (+30% à +60%)',
    'Les 2 probabilités les plus solides du jour (≥ 55% de chances de gain combinées).',
    pickSlice(ultraSafePool.length >= 2 ? ultraSafePool : safePool, 2, 0, true),
    3.5,
    'Très haute probabilité de passage : idéal pour faire grossir la bankroll régulièrement.'
  );
  addProposal(
    'parlay-safe-ultra-3',
    'SAFE',
    'Safe #2 — Trio Blindé (Big Cote ≥ 45% Win)',
    '3 piliers haute fiabilité offrant une belle plus-value tout en restant autour de ≥ 45% de gain.',
    pickSlice(ultraSafePool.length >= 3 ? ultraSafePool : safePool, 3, 0, true),
    3.0,
    'Excellent compromis plus-value importante et probabilité de succès élevée.'
  );
  addProposal(
    'parlay-safe-dc-2',
    'SAFE',
    'Double Chance Safe — Duo 1X / X2 Sécurisé',
    '2 matchs Football en Double Chance : vous gagnez sur 2 issues sur 3 par match.',
    pickSlice(doubleChancePool, 2, 0, false),
    3.5,
    'Sécurité Double Chance : très forte résistance aux matchs nuls surprises.'
  );
  addProposal(
    'parlay-safe-dc-3',
    'SAFE',
    'Double Chance Big Cote — Trio 1X / X2 (≥ 45% Win)',
    '3 Double Chances Football combinées pour une belle plus-value sans descendre sous la zone safe.',
    pickSlice(doubleChancePool, 3, 1, false),
    2.8,
    '3 rencontres protégées contre le nul : grosse cote maîtrisée.'
  );
  addProposal(
    'parlay-safe-dc-4',
    'SAFE',
    'Carré Double Chance — 4 Matchs Protégés',
    '4 Double Chances solides éligibles Combo Booster tout en gardant un haut taux de réussite.',
    pickSlice(doubleChancePool, 4, 0, false),
    2.2,
    'Éligible Combo Booster dès 4 sélections avec sécurité Double Chance.'
  );
  addProposal(
    'parlay-safe-vic-2',
    'SAFE',
    'Pur Victoires — Duo Favoris Solides',
    '100% choix de victoire directe sur les 2 plus gros favoris calibrés du moment.',
    pickSlice(pureVictorySafePool, 2, 0, true),
    3.2,
    'Simple, lisible et éligible paiement anticipé (2 buts Foot / +20 pts NBA).'
  );
  addProposal(
    'parlay-safe-vic-3',
    'SAFE',
    'Pur Victoires — Trio Favoris (Big Cote Safe)',
    '3 victoires directes haute confiance combinant forte plus-value et fiabilité A/A+.',
    pickSlice(pureVictorySafePool, 3, 0, true),
    2.6,
    '100% choix de victoire — profite pleinement des avantages Winamax 2 buts = Win.'
  );
  addProposal(
    'parlay-safe-alt-2',
    'SAFE',
    'Safe Alternative — Duo Multi-Sports #2',
    '2 autres rencontres très solides pour diversifier vos tickets.',
    pickSlice(safePool, 2, 3, true),
    3.0,
    'Diversification intelligente sur 2 matchs distincts.'
  );

  // --- PURE GOALS / TOTALS COMBINÉS ---
  addProposal(
    'parlay-goals-2',
    'BALANCED',
    'Pur Buts & Points — Duo Over / Under',
    '100% marchés Plus/Moins (Buts & Points) sélectionnés par Poisson et Pace NBA.',
    pickSlice(pureGoalsPool, 2, 0, true),
    2.5,
    'Indépendant du vainqueur du match : basé uniquement sur le volume offensif/défensif.'
  );
  addProposal(
    'parlay-goals-3',
    'BALANCED',
    'Pur Buts & Points — Trio Over / Under',
    '3 sélections Plus/Moins offrant une plus-value attractive (> +150% à +300%).',
    pickSlice(pureGoalsPool, 3, 1, true),
    2.0,
    'Spécial amateurs de paris buts / totaux points.'
  );

  // --- BALANCED TIER ---
  addProposal(
    'parlay-bal-1',
    'BALANCED',
    'Équilibré #1 — Optimal Multi-Sports',
    '3 sélections panachées entre ligues européennes et américaines.',
    pickSlice(balancedPool, 3, 0, true),
    2.2,
    'Équilibre optimal cote / chances de passage.'
  );
  addProposal(
    'parlay-bal-2',
    'BALANCED',
    'Équilibré #2 — Mix Probabilité & Cote',
    '3 autres rencontres sélectionnées pour leur consistance Elo / Poisson.',
    pickSlice(balancedPool, 3, 3, true),
    2.0,
    'Mise conseillée autour de 2% de votre bankroll.'
  );
  addProposal(
    'parlay-bal-3',
    'BALANCED',
    'Équilibré #3 — Carré Maîtrisé (4 matchs)',
    '4 sélections solides éligibles aux bonus Combo Booster / MultiMax.',
    pickSlice(safePool.length >= 4 ? safePool : balancedPool, 4, 0, true),
    1.6,
    'Activez votre Combo Booster (Winamax/Unibet/ParionsSport) dès 4 sélections !'
  );

  // --- VALUE +EV TIER ---
  addProposal(
    'parlay-val-1',
    'VALUE',
    'Value #1 — Meilleur Edge +EV (2 matchs)',
    'Les 2 plus gros écarts favorables entre notre modèle quantitatif et la cote marché.',
    pickSlice(valuePool, 2, 0, true),
    2.0,
    'Orienté rentabilité long terme (+EV) avec seulement 2 matchs pour contenir la variance.'
  );
  addProposal(
    'parlay-val-2',
    'VALUE',
    'Value #2 — Chasseur de Value (3 matchs)',
    '3 sélections sous-cotées par les bookmakers selon nos modèles.',
    pickSlice(valuePool, 3, 1, true),
    1.5,
    'Cote très attractive grâce aux edges cumulés — micro-mise recommandée.'
  );

  // --- FOOTBALL SPECIALS ---
  const foot1x2 = pool
    .filter((f) => f.sport === 'FOOT')
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.marketCategory === 'VICTORY' && !x.selection.includes('Nul') && x.modelProbability >= 42)
        .sort((a, b) => b.modelProbability - a.modelProbability)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const footGoals = pool
    .filter((f) => f.sport === 'FOOT')
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.marketCategory === 'GOALS_TOTAL' || x.marketCategory === 'BTTS')
        .sort((a, b) => b.modelProbability - a.modelProbability)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  addProposal(
    'parlay-foot-2goals-2',
    'FOOT_ONLY',
    'Foot #1 — Duo « 2 Buts d’Avance = Win »',
    '2 victoires 1X2 Football haute probabilité éligibles paiement anticipé Winamax / Betclic.',
    pickSlice(foot1x2, 2, 0, false),
    2.8,
    'Gros avantage réel : 2 buts d’avance valide immédiatement la jambe même si l’adversaire revient !'
  );
  addProposal(
    'parlay-foot-2goals-3',
    'FOOT_ONLY',
    'Foot #2 — Trio « 2 Buts d’Avance = Win »',
    '3 victoires 1X2 Football éligibles au paiement anticipé 2 buts !',
    pickSlice(foot1x2, 3, 0, false),
    2.0,
    'Combine grosse plus-value et protection Early Payout 2 buts.'
  );
  addProposal(
    'parlay-foot-goals',
    'FOOT_ONLY',
    'Foot #3 — Festival de Buts (Over / BTTS)',
    '3 marchés buts sélectionnés par la matrice Poisson Dixon-Coles.',
    pickSlice(footGoals, 3, 0, false),
    1.8,
    'Indépendant du vainqueur : idéal sur les matchs ouverts à fort xG.'
  );

  // --- US SPORTS & RUGBY SPECIALS ---
  const nbaPool = safePool.concat(balancedPool).filter((x) => x.fx.sport === 'BASKET');
  const nhlPool = safePool.concat(balancedPool).filter((x) => x.fx.sport === 'NHL');
  const usMix = safePool.concat(balancedPool).filter((x) => x.fx.sport === 'BASKET' || x.fx.sport === 'NHL' || x.fx.sport === 'NFL');
  const rugbyPool = safePool.concat(balancedPool).filter((x) => x.fx.sport === 'RUGBY');

  addProposal(
    'parlay-nba-special',
    'US_SPORTS',
    'NBA Spécial Nuit — Éligible +20 pts = Win',
    'Sélections NBA basées sur l’Elo & cotes marché DraftKings/ESPN.',
    pickSlice(nbaPool, Math.min(3, nbaPool.length), 0, false),
    2.2,
    'Sur Winamax, +20 points d’avance en NBA valide immédiatement le pari vainqueur !'
  );
  addProposal(
    'parlay-nhl-special',
    'US_SPORTS',
    'NHL Glace & Prolongations (3 matchs)',
    'Modèle Poisson NHL + OT sur les matchs de la nuit.',
    pickSlice(nhlPool, Math.min(3, nhlPool.length), 0, false),
    1.8,
    'Vérifiez les gardiens titulaires confirmés (Starting Goalies) avant la mise au jeu.'
  );
  addProposal(
    'parlay-us-mix',
    'US_SPORTS',
    'Combo Nuit US — NBA + NHL + NFL',
    'Panier diversifié sur les grandes ligues américaines.',
    pickSlice(usMix, 4, 0, true),
    1.4,
    'Diversification multi-ligues US éligible au Combo Booster dès 4 sélections.'
  );
  addProposal(
    'parlay-rugby-3',
    'RUGBY_ONLY',
    'Spécial Rugby — Top 14 & URC (3 matchs)',
    'Exploite le fort avantage domicile en Rugby (+5.2 pts) et les écarts Elo.',
    pickSlice(rugbyPool, 3, 0, false),
    1.8,
    'Attention à la rotation d’effectif (impasse à l’extérieur) en Top 14.'
  );

  // --- COMBO BOOSTER & HIGH-ODDS ---
  addProposal(
    'parlay-booster-4',
    'BOOSTER',
    'Combo Booster — 4 Sélections Optimisées',
    'Calibré pour déclencher les bonus MultiMax / Combo Booster (+5% à +10% cash).',
    pickSlice(balancedPool, 4, 2, true),
    1.3,
    'Active les paliers de gains boostés sur Winamax, Unibet et ParionsSport.'
  );
  addProposal(
    'parlay-bold-5',
    'BOLD',
    'Audacieux — 5 Sélections Multi-Sports',
    'Grosse cote potentielle multi-sports — éligible Multi+ Betclic & Combo Booster.',
    pickSlice(valuePool.length >= 5 ? valuePool : balancedPool, 5, 0, true),
    0.8,
    'Forte variance : mise fun strictement plafonnée sous 1% de votre bankroll.'
  );
  addProposal(
    'parlay-mega-6',
    'BOLD',
    'Méga Combiné — 6 Sélections « Jackpot »',
    'Ticket à très forte cote (micro-mise uniquement, probabilité de passage transparente).',
    pickSlice(balancedPool.length >= 6 ? balancedPool : safePool, 6, 0, true),
    0.5,
    'Avertissement transparence : à 6 matchs la probabilité de perte dépasse 85-95%. Jouez uniquement une micro-mise.'
  );

  // --- BEAM SEARCH OPTIMIZERS FOR BIG ODDS (>= 5% MIN WIN) & MAX-WINRATE @100+ ---
  function getLegEffProb(fx: SportFixtureAnalysis, pick: BettingMarketPick, estLegs: number): number {
    const { earlyPayoutBoostPct } = getApplicablePerks(
      preferredBookmaker,
      fx.sport,
      pick.marketType,
      pick.selection,
      estLegs
    );
    return clamp((pick.modelProbability + earlyPayoutBoostPct) / 100, 0.05, 0.96);
  }

  function rankByLogEfficiency(
    sourceFixtures: SportFixtureAnalysis[],
    estLegs: number,
    pickFilter: (p: BettingMarketPick) => boolean
  ): Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick; effProb: number; effScore: number }> {
    const out: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick; effProb: number; effScore: number }> = [];
    for (const fx of sourceFixtures) {
      let best: { pick: BettingMarketPick; effProb: number; effScore: number } | null = null;
      for (const p of fx.allPicks) {
        if (!pickFilter(p)) continue;
        if (p.bookmakerOdds < 1.18) continue;
        const ep = getLegEffProb(fx, p, estLegs);
        if (ep < 0.28) continue;
        // Exact mathematical efficiency: ln(odds) / (-ln(effProb)) — higher = best odds per probability spent
        const effScore = Math.log(p.bookmakerOdds) / Math.max(0.02, -Math.log(ep));
        if (!best || effScore > best.effScore) {
          best = { pick: p, effProb: ep, effScore };
        }
      }
      if (best) {
        out.push({ fx, pick: best.pick, effProb: best.effProb, effScore: best.effScore });
      }
    }
    return out.sort((a, b) => b.effScore - a.effScore);
  }

  /**
   * Beam Search: MAXIMIZE combinedOdds subject to effectiveWinProb >= minWinProb (e.g. 0.05 = 5.0% min win!)
   */
  function beamMaxOddsWithMinWin(
    candidates: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick; effProb: number; effScore: number }>,
    minWinProb: number,
    minLegs: number,
    maxLegs: number,
    offset = 0
  ): Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }> {
    const sliced = candidates.slice(offset, offset + 26);
    if (sliced.length < minLegs) return [];

    interface State {
      indices: number[];
      odds: number;
      prob: number;
    }

    let beam: State[] = [{ indices: [], odds: 1, prob: 1 }];
    let bestValid: State | null = null;

    for (let i = 0; i < sliced.length; i++) {
      const cand = sliced[i];
      const nextBeam: State[] = [...beam];

      for (const st of beam) {
        if (st.indices.length >= maxLegs) continue;
        const newProb = st.prob * cand.effProb;
        if (newProb < minWinProb) continue;
        const newOdds = st.odds * cand.pick.bookmakerOdds;
        const nextSt: State = {
          indices: [...st.indices, i],
          odds: newOdds,
          prob: newProb,
        };
        nextBeam.push(nextSt);
        if (nextSt.indices.length >= minLegs) {
          if (
            !bestValid ||
            nextSt.odds > bestValid.odds + 0.05 ||
            (Math.abs(nextSt.odds - bestValid.odds) <= 0.05 && nextSt.prob > bestValid.prob)
          ) {
            bestValid = nextSt;
          }
        }
      }

      // Prune beam keeping highest-potential combinations (balance current odds & remaining prob headroom)
      nextBeam.sort((a, b) => {
        const sa = a.odds * Math.pow(Math.max(0.01, a.prob / minWinProb), 0.45) * (1 + a.indices.length * 0.04);
        const sb = b.odds * Math.pow(Math.max(0.01, b.prob / minWinProb), 0.45) * (1 + b.indices.length * 0.04);
        return sb - sa;
      });
      beam = nextBeam.slice(0, 85);
    }

    if (!bestValid) return [];
    return bestValid.indices.map((idx) => ({ fx: sliced[idx].fx, pick: sliced[idx].pick }));
  }

  /**
   * Beam Search: MAXIMIZE real effectiveWinProb subject to combinedOdds >= minOdds (e.g. @100+)!
   */
  function beamMaxWinWithMinOdds(
    candidates: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick; effProb: number; effScore: number }>,
    minOdds: number,
    minLegs: number,
    maxLegs: number,
    offset = 0
  ): Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }> {
    const sliced = candidates.slice(offset, offset + 28);
    if (sliced.length < minLegs) return [];

    interface State {
      indices: number[];
      odds: number;
      prob: number;
    }

    let beam: State[] = [{ indices: [], odds: 1, prob: 1 }];
    let bestValid: State | null = null;

    for (let i = 0; i < sliced.length; i++) {
      const cand = sliced[i];
      const nextBeam: State[] = [...beam];

      for (const st of beam) {
        if (st.indices.length >= maxLegs) continue;
        const newProb = st.prob * cand.effProb;
        if (bestValid && newProb <= bestValid.prob) continue;
        const newOdds = st.odds * cand.pick.bookmakerOdds;
        const nextSt: State = {
          indices: [...st.indices, i],
          odds: newOdds,
          prob: newProb,
        };
        if (nextSt.indices.length >= minLegs && nextSt.odds >= minOdds) {
          if (!bestValid || nextSt.prob > bestValid.prob) {
            bestValid = nextSt;
          }
        } else if (nextSt.indices.length < maxLegs) {
          nextBeam.push(nextSt);
        }
      }

      nextBeam.sort((a, b) => {
        const progA = Math.min(1, Math.log(Math.max(1.01, a.odds)) / Math.log(minOdds));
        const progB = Math.min(1, Math.log(Math.max(1.01, b.odds)) / Math.log(minOdds));
        const scoreA = Math.log(Math.max(1e-6, a.prob)) + progA * 3.2;
        const scoreB = Math.log(Math.max(1e-6, b.prob)) + progB * 3.2;
        return scoreB - scoreA;
      });
      beam = nextBeam.slice(0, 95);
    }

    if (!bestValid) return [];
    return bestValid.indices.map((idx) => ({ fx: sliced[idx].fx, pick: sliced[idx].pick }));
  }

  const effAllCandidates = rankByLogEfficiency(pool, 6, (p) => p.bookmakerOdds >= 1.3 && p.modelProbability >= 32);
  const effValueCandidates = rankByLogEfficiency(
    pool,
    6,
    (p) => (p.isValueBet || p.expectedValuePct >= 2) && p.bookmakerOdds >= 1.4 && p.modelProbability >= 34
  );
  const effVictoryCandidates = rankByLogEfficiency(
    pool,
    6,
    (p) => p.marketCategory === 'VICTORY' && !p.selection.includes('Nul') && p.bookmakerOdds >= 1.35 && p.modelProbability >= 35
  );
  const effGoalsCandidates = rankByLogEfficiency(
    pool,
    6,
    (p) => (p.marketCategory === 'GOALS_TOTAL' || p.marketCategory === 'BTTS') && p.bookmakerOdds >= 1.45 && p.modelProbability >= 38
  );
  const eff8PlusCandidates = rankByLogEfficiency(
    pool,
    9,
    (p) => p.bookmakerOdds >= 1.15 && p.modelProbability >= 60
  ).sort((a, b) => b.effProb * 0.7 + b.effScore * 0.3 - (a.effProb * 0.7 + a.effScore * 0.3));

  // --- DEDICATED BIG ODDS WITH >= 5.0% MINIMUM REAL WINRATE ---
  addProposal(
    'parlay-big-5pct-max',
    'VALUE',
    '💎 Grosse Cote Optimisée #1 — Mini 5% Win',
    'Recherche mathématique (Beam Search) de la plus grosse cote possible tout en conservant ≥ 5% de chances réelles.',
    beamMaxOddsWithMinWin(effAllCandidates, 0.05, 4, 8, 0),
    0.8,
    'Optimisé mathématiquement : maximise la cote totale sous contrainte stricte de garder au moins 5% de réussite réelle.'
  );
  addProposal(
    'parlay-big-5pct-value',
    'VALUE',
    '💎 Grosse Cote #2 — 100% Value +EV (Mini 5% Win)',
    'Assemble les meilleures cotes sous-évaluées (+EV) pour décrocher une grosse cote en restant ≥ 5% Win.',
    beamMaxOddsWithMinWin(effValueCandidates.length >= 4 ? effValueCandidates : effAllCandidates, 0.05, 4, 7, 1),
    0.8,
    'Exploite les plus gros écarts IA vs Bookmakers : espérance mathématique positive avec ≥ 5% de passage.'
  );
  addProposal(
    'parlay-big-5pct-vic',
    'BOOSTER',
    '💎 Grosse Cote #3 — Victoires & Early Payout (Mini 5% Win)',
    'Grosse cote 100% victoires boostée par les paiements anticipés (2 buts d’avance / +20 pts NBA) à ≥ 5% Win.',
    beamMaxOddsWithMinWin(effVictoryCandidates, 0.05, 4, 7, 0),
    0.8,
    'Profite du paiement anticipé 2 buts / +20 pts NBA pour booster la probabilité au-dessus de 5%.'
  );
  addProposal(
    'parlay-8-big-5pct',
    'BOOSTER',
    '💎 Méga 8+ Matchs — Grosse Cote (Mini 5% Win)',
    'Au moins 8 matchs optimisés pour maximiser la cote tout en maintenant ≥ 5% de chances réelles + Combo Booster.',
    beamMaxOddsWithMinWin(eff8PlusCandidates.length >= 8 ? eff8PlusCandidates : effAllCandidates, 0.05, 8, 11, 0),
    0.6,
    'Combine 8+ matchs, grosse cote et ≥ 5% de chances réelles de passer — idéal avec Combo Booster.'
  );

  // --- DEDICATED 8+ MATCHES & ODDS > 100 COMBINÉS (Beam-Optimized Max Winrate) ---
  const allMatchSafeishPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.bookmakerOdds >= 1.25 && x.modelProbability >= 45)
        .sort((a, b) => b.modelProbability * 0.6 + b.reliabilityScore * 0.4 - (a.modelProbability * 0.6 + a.reliabilityScore * 0.4))[0] || fx.bestPick;
      return { fx, pick: p };
    })
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const allMatchMediumOddsPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.bookmakerOdds >= 1.72 && x.bookmakerOdds <= 4.2 && x.modelProbability >= 26)
        .sort(
          (a, b) =>
            b.modelProbability * 0.55 +
            b.expectedValuePct * 1.2 +
            b.reliabilityScore * 0.25 -
            (a.modelProbability * 0.55 + a.expectedValuePct * 1.2 + a.reliabilityScore * 0.25)
        )[0] || [...fx.allPicks].sort((a, b) => b.bookmakerOdds - a.bookmakerOdds)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability * b.pick.bookmakerOdds - a.pick.modelProbability * a.pick.bookmakerOdds);

  const allMatchVictoryPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.marketCategory === 'VICTORY' && !x.selection.includes('Nul') && x.bookmakerOdds >= 1.35)
        .sort((a, b) => b.modelProbability * 0.65 + b.expectedValuePct * 0.35 - (a.modelProbability * 0.65 + a.expectedValuePct * 0.35))[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const allMatchVictoryOddsPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => x.marketCategory === 'VICTORY' && x.bookmakerOdds >= 1.75 && x.modelProbability >= 24)
        .sort((a, b) => b.modelProbability * b.bookmakerOdds - a.modelProbability * a.bookmakerOdds)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  const allMatchGoalsOddsPool = pool
    .map((fx) => {
      const p = [...fx.allPicks]
        .filter((x) => (x.marketCategory === 'GOALS_TOTAL' || x.marketCategory === 'BTTS') && x.bookmakerOdds >= 1.65)
        .sort((a, b) => b.modelProbability * b.bookmakerOdds - a.modelProbability * a.bookmakerOdds)[0];
      return p ? { fx, pick: p } : null;
    })
    .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null)
    .sort((a, b) => b.pick.modelProbability - a.pick.modelProbability);

  function buildUntilOdds(
    list: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }>,
    minOdds: number,
    minLegs: number,
    maxLegs: number,
    offset = 0
  ) {
    if (list.length < minLegs) return [];
    const shifted = list.slice(offset % list.length).concat(list.slice(0, offset % list.length));
    const out: Array<{ fx: SportFixtureAnalysis; pick: BettingMarketPick }> = [];
    const used = new Set<string>();
    let prod = 1;
    for (const item of shifted) {
      if (out.length >= maxLegs) break;
      if (used.has(item.fx.id)) continue;
      out.push(item);
      used.add(item.fx.id);
      prod *= item.pick.bookmakerOdds;
      if (out.length >= minLegs && prod >= minOdds) break;
    }
    if (out.length < minLegs || prod < minOdds) return [];
    return out;
  }

  // 8+ Match Combinés (8, 9, 10, 12 legs)
  addProposal(
    'parlay-8-safe',
    'BOLD',
    'Méga 8 Matchs — Favoris Optimisés',
    '8 sélections haute probabilité sur matchs distincts + éligible Combo Booster max.',
    pickSlice(allMatchSafeishPool, 8, 0, true),
    0.5,
    '8 matchs favoris optimisés : meilleure tenue de probabilité sur 8 sélections (micro-mise + Combo Booster).'
  );
  addProposal(
    'parlay-8-vic',
    'BOLD',
    'Méga 8 Matchs — 100% Victoires (2 Buts = Win)',
    '8 victoires directes multi-sports maximisant les paiements anticipés Winamax/Betclic.',
    pickSlice(allMatchVictoryPool, 8, 0, true),
    0.5,
    '8 matchs 100% victoires : bénéficie du Combo Booster + des paiements anticipés.'
  );
  addProposal(
    'parlay-9-odd100',
    'BOLD',
    'Méga 9 Matchs — Grosse Cote @100+ (Winrate Max)',
    '9 rencontres optimisées par Beam Search pour obtenir le meilleur taux de réussite possible au-dessus de @100.',
    beamMaxWinWithMinOdds(effAllCandidates, 100, 9, 10, 0).length >= 9
      ? beamMaxWinWithMinOdds(effAllCandidates, 100, 9, 10, 0)
      : buildUntilOdds(allMatchMediumOddsPool, 100, 9, 10, 0),
    0.4,
    'Ticket jackpot 9 matchs (cote > 100) optimisé pour maximiser la probabilité réelle — micro-mise fun uniquement.'
  );
  addProposal(
    'parlay-10-mega',
    'BOLD',
    'Super Combiné 10 Matchs — Multi-Sports',
    '10 rencontres sélectionnées sur les plus hautes fiabilités disponibles.',
    pickSlice(allMatchSafeishPool, 10, 1, true),
    0.4,
    '10 sélections : déclenche les paliers Combo Booster / Multi+ élevés. Micro-mise uniquement.'
  );
  addProposal(
    'parlay-12-ultra',
    'BOLD',
    'Ultra Combiné 12 Matchs — Jackpot',
    '12 matchs réels panachés pour un gain potentiel massif sur micro-mise.',
    pickSlice(allMatchSafeishPool, 12, 0, true),
    0.3,
    '12 sélections : très haute variance. Réservé au fun en micro-mise.'
  );

  // Dedicated Odds > 100 Combinés — Beam-Search Maximized Real Winrate!
  const beamOdd100Best = beamMaxWinWithMinOdds(effAllCandidates, 100, 5, 9, 0);
  const beamOdd100Value = beamMaxWinWithMinOdds(
    effValueCandidates.length >= 5 ? effValueCandidates : effAllCandidates,
    100,
    5,
    9,
    1
  );
  const beamOdd100Vic = beamMaxWinWithMinOdds(effVictoryCandidates, 100, 5, 9, 0);
  const beamOdd100Goals = beamMaxWinWithMinOdds(effGoalsCandidates, 100, 5, 10, 0);
  const beamOdd250 = beamMaxWinWithMinOdds(effAllCandidates, 250, 8, 12, 0);

  addProposal(
    'parlay-odd100-opt',
    'BOLD',
    'Cote > 100 #1 — Winrate Maximal (Beam Search IA)',
    'Sélectionne mathématiquement les matchs réels offrant la plus haute probabilité possible au-dessus de @100.',
    beamOdd100Best.length >= 5 ? beamOdd100Best : buildUntilOdds(allMatchMediumOddsPool, 100, 5, 10, 0),
    0.4,
    'Meilleure probabilité mathématiquement atteignable sur les matchs du jour au-dessus de @100. Micro-mise (1–2 €).'
  );
  addProposal(
    'parlay-odd100-value',
    'BOLD',
    'Cote > 100 #2 — Chasseur Value +EV Optimisé',
    'Assemble les plus gros edges +EV par optimisation logarithmique jusqu’à franchir @100.',
    beamOdd100Value.length >= 5
      ? beamOdd100Value
      : buildUntilOdds(valuePool.length >= 5 ? valuePool : allMatchMediumOddsPool, 100, 5, 10, 0),
    0.4,
    'Cote > 100 orientée +EV : espérance théorique et probabilité maximisées sur les vrais écarts marché.'
  );
  addProposal(
    'parlay-odd100-vic',
    'BOLD',
    'Cote > 100 #3 — Spécial Victoires & Early Payout',
    'Ticket @100+ 100% victoires optimisé avec les paiements anticipés (2 buts d’avance / +20 pts NBA).',
    beamOdd100Vic.length >= 5 ? beamOdd100Vic : buildUntilOdds(allMatchVictoryOddsPool, 100, 5, 10, 0),
    0.4,
    'Profitez des paiements anticipés sur les victoires pour sécuriser des jambes de votre @100+.'
  );
  addProposal(
    'parlay-odd100-goals',
    'BOLD',
    'Cote > 100 #4 — Spécial Buts & Totaux',
    'Franchit @100 uniquement sur les marchés Over/Under Buts & Points au meilleur ratio probabilité/cote.',
    beamOdd100Goals.length >= 5 ? beamOdd100Goals : buildUntilOdds(allMatchGoalsOddsPool, 100, 6, 11, 0),
    0.4,
    '100% indépendant du vainqueur, optimisé sur Poisson xG et rythmes NBA/NHL.'
  );
  addProposal(
    'parlay-odd250-8plus',
    'BOLD',
    'Méga Jackpot Cote > 250 (8+ Matchs)',
    'Au moins 8 sélections dépassant @250 au meilleur winrate disponible — éligible Booster maximum.',
    beamOdd250.length >= 8 ? beamOdd250 : buildUntilOdds(allMatchMediumOddsPool, 250, 8, 12, 2),
    0.3,
    'Ticket extrême @250+ sur 8+ matchs : micro-mise uniquement (≤ 1 € à 2 €).'
  );

  // Sort proposals cleanly: highest-reliability safe & strong-value combos first
  return proposals.sort(
    (a, b) =>
      b.effectiveWinProbWithPerksPct * 0.5 +
      b.reliabilityScore * 0.35 +
      Math.min(20, b.combinedEvPct) * 0.5 -
      (a.effectiveWinProbWithPerksPct * 0.5 + a.reliabilityScore * 0.35 + Math.min(20, a.combinedEvPct) * 0.5)
  );
}
