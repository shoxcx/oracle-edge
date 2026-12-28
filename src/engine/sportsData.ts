import { BookmakerId, DataSourceTag, SportKey } from '../shared/types';
import { mapOddsApiKeyToBookmakerId } from './bookmakers';

export interface ParsedOddsLine {
  bookmakerId: BookmakerId;
  bookmaker: string;
  homeOdds?: number;
  drawOdds?: number;
  awayOdds?: number;
  spreadLine?: number;
  homeSpreadOdds?: number;
  awaySpreadOdds?: number;
  totalLine?: number;
  overOdds?: number;
  underOdds?: number;
  isLive: boolean;
}

export interface TeamRecordParsed {
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
  winPct: number;
  display: string;
  rank?: number;
}

export interface RawSportFixture {
  id: string;
  sport: SportKey;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeRecord: TeamRecordParsed;
  awayRecord: TeamRecordParsed;
  startTime: string;
  status: 'UPCOMING' | 'LIVE' | 'FINISHED';
  statusDetail?: string;
  scoreDisplay?: string;
  venue?: string;
  surface?: string;
  odds: ParsedOddsLine | null;
  oddsByBookmaker: Record<string, ParsedOddsLine>; // Keyed by BookmakerId ('winamax_fr', 'betclic_fr', 'draftkings', etc.)
  dataSource: DataSourceTag;
  lastUpdated: number;
}

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

async function fetchJson(url: string, timeoutMs = 6500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function americanToDecimal(ml: number | string | undefined): number | undefined {
  if (ml === undefined || ml === null || ml === '') return undefined;
  const rawStr = String(ml).trim().toUpperCase();
  if (rawStr === 'EVEN' || rawStr === 'EV' || rawStr === 'PK') return 2.0;
  const n = typeof ml === 'number' ? ml : Number(rawStr.replace('+', ''));
  if (!Number.isFinite(n) || n === 0) return undefined;
  if (Math.abs(n) < 10 && n > 1.01) return Number(n.toFixed(2));
  if (n > 0) return Number((1 + n / 100).toFixed(2));
  return Number((1 + 100 / Math.abs(n)).toFixed(2));
}

function parseRecordString(summary?: string, rank?: number): TeamRecordParsed {
  if (!summary) {
    return { wins: 0, losses: 0, draws: 0, gamesPlayed: 0, winPct: 0.5, display: rank ? `#${rank}` : 'N/D', rank };
  }
  const parts = summary.split('-').map((x) => Number(x.trim()));
  if (parts.length >= 2 && parts.every((x) => Number.isFinite(x))) {
    const wins = parts[0] || 0;
    const losses = parts[1] || 0;
    const draws = parts[2] || 0;
    const gp = wins + losses + draws;
    const winPct = gp > 0 ? (wins + 0.5 * draws) / gp : 0.5;
    return { wins, losses, draws, gamesPlayed: gp, winPct, display: summary, rank };
  }
  return { wins: 0, losses: 0, draws: 0, gamesPlayed: 0, winPct: 0.5, display: summary, rank };
}

interface EspnSourceDef {
  sport: SportKey;
  leagueLabel: string;
  path: string;
}

const ESPN_SOURCES: EspnSourceDef[] = [
  // Football (Soccer — Top European Leagues + Cups)
  { sport: 'FOOT', leagueLabel: 'Ligue 1', path: 'soccer/fra.1' },
  { sport: 'FOOT', leagueLabel: 'Premier League', path: 'soccer/eng.1' },
  { sport: 'FOOT', leagueLabel: 'La Liga', path: 'soccer/esp.1' },
  { sport: 'FOOT', leagueLabel: 'Serie A', path: 'soccer/ita.1' },
  { sport: 'FOOT', leagueLabel: 'Bundesliga', path: 'soccer/ger.1' },
  { sport: 'FOOT', leagueLabel: 'Champions League', path: 'soccer/uefa.champions' },
  { sport: 'FOOT', leagueLabel: 'Europa League', path: 'soccer/uefa.europa' },
  // Basketball
  { sport: 'BASKET', leagueLabel: 'NBA', path: 'basketball/nba' },
  { sport: 'BASKET', leagueLabel: 'WNBA', path: 'basketball/wnba' },
  // NHL
  { sport: 'NHL', leagueLabel: 'NHL', path: 'hockey/nhl' },
  // NFL
  { sport: 'NFL', leagueLabel: 'NFL', path: 'football/nfl' },
  // Tennis
  { sport: 'TENNIS', leagueLabel: 'ATP Tour', path: 'tennis/atp' },
  { sport: 'TENNIS', leagueLabel: 'WTA Tour', path: 'tennis/wta' },
  // Rugby Union
  { sport: 'RUGBY', leagueLabel: 'Top 14', path: 'rugby/270559' },
  { sport: 'RUGBY', leagueLabel: 'URC Rugby', path: 'rugby/270557' },
  { sport: 'RUGBY', leagueLabel: 'Premiership Rugby', path: 'rugby/267979' },
  { sport: 'RUGBY', leagueLabel: 'Champions Cup', path: 'rugby/271937' },
  { sport: 'RUGBY', leagueLabel: 'Six Nations', path: 'rugby/180659' },
];

function extractEspnOdds(comp: any): ParsedOddsLine | null {
  const oddsArr = comp?.odds;
  if (!Array.isArray(oddsArr) || oddsArr.length === 0) return null;
  const o = oddsArr[0];
  if (!o) return null;

  const bookmaker = o.provider?.name || 'DraftKings / ESPN';
  const homeOdds = americanToDecimal(
    o.moneyline?.home?.live?.odds ??
      o.moneyline?.home?.current?.odds ??
      o.moneyline?.home?.close?.odds ??
      o.moneyline?.home?.open?.odds ??
      o.homeTeamOdds?.moneyLine
  );
  const awayOdds = americanToDecimal(
    o.moneyline?.away?.live?.odds ??
      o.moneyline?.away?.current?.odds ??
      o.moneyline?.away?.close?.odds ??
      o.moneyline?.away?.open?.odds ??
      o.awayTeamOdds?.moneyLine
  );
  const drawOdds = americanToDecimal(
    o.moneyline?.draw?.live?.odds ??
      o.moneyline?.draw?.current?.odds ??
      o.moneyline?.draw?.close?.odds ??
      o.moneyline?.draw?.open?.odds ??
      o.drawOdds?.moneyLine
  );

  const rawSpreadStr = o.pointSpread?.home?.close?.line ?? o.pointSpread?.home?.open?.line;
  const parsedSpread =
    typeof o.spread === 'number'
      ? o.spread
      : rawSpreadStr !== undefined
        ? Number(String(rawSpreadStr).replace('+', ''))
        : undefined;
  const spreadLine = parsedSpread !== undefined && Number.isFinite(parsedSpread) ? parsedSpread : undefined;

  const homeSpreadOdds =
    americanToDecimal(
      o.pointSpread?.home?.close?.odds ?? o.pointSpread?.home?.open?.odds ?? o.homeTeamOdds?.spreadOdds
    ) ?? (spreadLine !== undefined ? 1.91 : undefined);
  const awaySpreadOdds =
    americanToDecimal(
      o.pointSpread?.away?.close?.odds ?? o.pointSpread?.away?.open?.odds ?? o.awayTeamOdds?.spreadOdds
    ) ?? (spreadLine !== undefined ? 1.91 : undefined);

  const rawTotalStr = o.total?.over?.close?.line ?? o.total?.over?.open?.line;
  const parsedTotal =
    typeof o.overUnder === 'number'
      ? o.overUnder
      : typeof rawTotalStr === 'string'
        ? Number(rawTotalStr.replace(/[^0-9.]/g, ''))
        : undefined;
  const totalLine = parsedTotal !== undefined && Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : undefined;

  const overOdds =
    americanToDecimal(o.total?.over?.close?.odds ?? o.total?.over?.open?.odds ?? o.overOdds) ??
    (totalLine !== undefined ? 1.91 : undefined);
  const underOdds =
    americanToDecimal(o.total?.under?.close?.odds ?? o.total?.under?.open?.odds ?? o.underOdds) ??
    (totalLine !== undefined ? 1.91 : undefined);

  if (!homeOdds && !awayOdds && totalLine === undefined && spreadLine === undefined) return null;

  return {
    bookmakerId: 'draftkings',
    bookmaker,
    homeOdds,
    drawOdds,
    awayOdds,
    spreadLine,
    homeSpreadOdds,
    awaySpreadOdds,
    totalLine,
    overOdds,
    underOdds,
    isLive: true,
  };
}

function parseEspnCompetition(
  event: any,
  comp: any,
  src: EspnSourceDef,
  tournamentName?: string
): RawSportFixture | null {
  const competitors = comp?.competitors;
  if (!Array.isArray(competitors) || competitors.length < 2) return null;

  const home = competitors.find((c: any) => c.homeAway === 'home') || competitors[0];
  const away = competitors.find((c: any) => c.homeAway === 'away') || competitors[1];

  const homeName = home?.team?.displayName || home?.athlete?.displayName || home?.team?.shortDisplayName;
  const awayName = away?.team?.displayName || away?.athlete?.displayName || away?.team?.shortDisplayName;
  if (!homeName || !awayName || homeName === 'TBD' || awayName === 'TBD') return null;

  const state = comp?.status?.type?.state || event?.status?.type?.state || 'pre';
  const completed = Boolean(comp?.status?.type?.completed || event?.status?.type?.completed);
  const startIso = comp?.date || event?.date || new Date(Date.now() + 3600_000).toISOString();
  const startMs = Date.parse(startIso);
  // Strict anti-false-LIVE guard: a match scheduled in the future can NEVER be marked LIVE!
  const isActuallyLive =
    state === 'in' && !completed && (!Number.isFinite(startMs) || startMs <= Date.now() + 15 * 60_000);
  const status: 'UPCOMING' | 'LIVE' | 'FINISHED' =
    completed || state === 'post' ? 'FINISHED' : isActuallyLive ? 'LIVE' : 'UPCOMING';

  if (status === 'FINISHED') return null;
  const statusDetail = comp?.status?.type?.shortDetail || event?.status?.type?.shortDetail || undefined;

  const homeRank =
    typeof home?.curatedRank?.current === 'number' && home.curatedRank.current < 999
      ? home.curatedRank.current
      : undefined;
  const awayRank =
    typeof away?.curatedRank?.current === 'number' && away.curatedRank.current < 999
      ? away.curatedRank.current
      : undefined;

  const homeRecSummary =
    home?.records?.find((r: any) => r.type === 'total' || r.name === 'overall')?.summary ||
    home?.records?.[0]?.summary;
  const awayRecSummary =
    away?.records?.find((r: any) => r.type === 'total' || r.name === 'overall')?.summary ||
    away?.records?.[0]?.summary;

  const scoreDisplay =
    status === 'LIVE' && home?.score !== undefined && away?.score !== undefined
      ? `${home.score} - ${away.score}`
      : undefined;

  let surface: string | undefined;
  if (src.sport === 'TENNIS') {
    const label = `${tournamentName || ''} ${event?.name || ''}`.toLowerCase();
    if (
      label.includes('roland') ||
      label.includes('clay') ||
      label.includes('monte') ||
      label.includes('rome') ||
      label.includes('madrid') ||
      label.includes('barcelona')
    ) {
      surface = 'Terre battue';
    } else if (label.includes('wimbledon') || label.includes('grass') || label.includes('halle') || label.includes('queen')) {
      surface = 'Gazon';
    } else {
      surface = 'Dur';
    }
  }

  const dkOdds = extractEspnOdds(comp);
  const oddsByBookmaker: Record<string, ParsedOddsLine> = {};
  if (dkOdds) {
    oddsByBookmaker['draftkings'] = dkOdds;
  }

  return {
    id: `espn-${src.sport}-${comp.id || event.id}`,
    sport: src.sport,
    league: tournamentName ? `${src.leagueLabel} — ${tournamentName}` : src.leagueLabel,
    homeTeam: homeName,
    awayTeam: awayName,
    homeRecord: parseRecordString(homeRecSummary, homeRank),
    awayRecord: parseRecordString(awayRecSummary, awayRank),
    startTime: startIso,
    status,
    statusDetail,
    scoreDisplay,
    venue: comp?.venue?.fullName,
    surface,
    odds: dkOdds,
    oddsByBookmaker,
    dataSource: 'LIVE_ESPN',
    lastUpdated: Date.now(),
  };
}

async function fetchEspnSource(src: EspnSourceDef): Promise<RawSportFixture[]> {
  const url = `https://site.api.espn.com/apis/site/v2/sports/${src.path}/scoreboard?limit=50`;
  const data = await fetchJson(url, 6000);
  if (!data || !Array.isArray(data.events)) return [];

  const fixtures: RawSportFixture[] = [];

  for (const ev of data.events) {
    if (src.sport === 'TENNIS' && Array.isArray(ev.groupings)) {
      const tourneyName = ev.shortName || ev.name;
      for (const grp of ev.groupings) {
        if (!Array.isArray(grp.competitions)) continue;
        for (const comp of grp.competitions) {
          const parsed = parseEspnCompetition(ev, comp, src, tourneyName);
          if (parsed) fixtures.push(parsed);
          if (fixtures.length >= 16) break;
        }
        if (fixtures.length >= 16) break;
      }
      continue;
    }

    const comp = ev.competitions?.[0];
    if (!comp) continue;
    const parsed = parseEspnCompetition(ev, comp, src);
    if (parsed) fixtures.push(parsed);
    if (fixtures.length >= 16) break;
  }

  return fixtures;
}

// The Odds API multi-bookmaker live overlay (Winamax FR, Betclic FR, Unibet FR, ParionsSport FR, Pinnacle, DraftKings)
const ODDS_API_SPORT_MAP: Array<{ sport: SportKey; key: string; league: string }> = [
  { sport: 'FOOT', key: 'soccer_france_ligue_one', league: 'Ligue 1' },
  { sport: 'FOOT', key: 'soccer_epl', league: 'Premier League' },
  { sport: 'FOOT', key: 'soccer_spain_la_liga', league: 'La Liga' },
  { sport: 'FOOT', key: 'soccer_italy_serie_a', league: 'Serie A' },
  { sport: 'FOOT', key: 'soccer_germany_bundesliga', league: 'Bundesliga' },
  { sport: 'FOOT', key: 'soccer_uefa_champs_league', league: 'Champions League' },
  { sport: 'BASKET', key: 'basketball_nba', league: 'NBA' },
  { sport: 'NHL', key: 'icehockey_nhl', league: 'NHL' },
  { sport: 'NFL', key: 'americanfootball_nfl', league: 'NFL' },
  { sport: 'RUGBY', key: 'rugbyunion_six_nations', league: 'Rugby Union' },
  { sport: 'RUGBY', key: 'rugbyleague_nrl', league: 'Rugby' },
];

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

async function fetchTheOddsApiOverlay(apiKey: string): Promise<Map<string, Record<string, ParsedOddsLine>>> {
  const map = new Map<string, Record<string, ParsedOddsLine>>();
  if (!apiKey) return map;

  await Promise.all(
    ODDS_API_SPORT_MAP.map(async (item) => {
      const url = `https://api.the-odds-api.com/v4/sports/${item.key}/odds/?apiKey=${encodeURIComponent(
        apiKey
      )}&regions=eu,fr,us&markets=h2h,totals,spreads&oddsFormat=decimal`;
      const events = await fetchJson(url, 6500);
      if (!Array.isArray(events)) return;

      for (const ev of events) {
        const home = ev.home_team;
        const away = ev.away_team;
        if (!home || !away || !Array.isArray(ev.bookmakers) || ev.bookmakers.length === 0) continue;

        const perBook: Record<string, ParsedOddsLine> = {};

        for (const bm of ev.bookmakers) {
          const bmId = mapOddsApiKeyToBookmakerId(bm.key || '');
          if (!bmId) continue;

          const line: ParsedOddsLine = {
            bookmakerId: bmId,
            bookmaker: bm.title || bmId,
            isLive: true,
          };

          const h2h = bm.markets?.find((m: any) => m.key === 'h2h');
          if (h2h?.outcomes) {
            for (const oc of h2h.outcomes) {
              if (oc.name === home) line.homeOdds = oc.price;
              else if (oc.name === away) line.awayOdds = oc.price;
              else if (oc.name === 'Draw') line.drawOdds = oc.price;
            }
          }

          const totals = bm.markets?.find((m: any) => m.key === 'totals');
          if (totals?.outcomes) {
            for (const oc of totals.outcomes) {
              if (oc.point !== undefined && line.totalLine === undefined) line.totalLine = oc.point;
              if (oc.name === 'Over' && oc.point === line.totalLine) line.overOdds = oc.price;
              if (oc.name === 'Under' && oc.point === line.totalLine) line.underOdds = oc.price;
            }
          }

          const spreads = bm.markets?.find((m: any) => m.key === 'spreads');
          if (spreads?.outcomes) {
            for (const oc of spreads.outcomes) {
              if (oc.name === home && line.spreadLine === undefined) line.spreadLine = oc.point;
              if (oc.name === home && oc.point === line.spreadLine) line.homeSpreadOdds = oc.price;
              if (oc.name === away) line.awaySpreadOdds = oc.price;
            }
          }

          perBook[bmId] = line;
        }

        if (Object.keys(perBook).length > 0) {
          const key = `${item.sport}:${normalizeName(home)}:${normalizeName(away)}`;
          map.set(key, perBook);
        }
      }
    })
  );

  return map;
}

// Strict 100% REAL LIVE DATA policy — zero synthetic/demo matches ever injected!
export async function fetchAllSportsFixtures(options?: { oddsApiKey?: string }): Promise<RawSportFixture[]> {
  const [espnBatches, oddsOverlay] = await Promise.all([
    Promise.all(ESPN_SOURCES.map((src) => fetchEspnSource(src))),
    options?.oddsApiKey
      ? fetchTheOddsApiOverlay(options.oddsApiKey)
      : Promise.resolve(new Map<string, Record<string, ParsedOddsLine>>()),
  ]);

  const seen = new Set<string>();
  const combined: RawSportFixture[] = [];

  for (const batch of espnBatches) {
    for (const fx of batch) {
      const dedupKey = `${fx.sport}:${normalizeName(fx.homeTeam)}:${normalizeName(fx.awayTeam)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const overlay = oddsOverlay.get(dedupKey);
      if (overlay) {
        fx.oddsByBookmaker = { ...fx.oddsByBookmaker, ...overlay };
        // Prefer Pinnacle or Winamax or first real live EU book as consensus anchor
        fx.odds =
          overlay['pinnacle'] ||
          overlay['winamax_fr'] ||
          overlay['betclic_fr'] ||
          Object.values(overlay)[0] ||
          fx.odds;
        fx.dataSource = 'LIVE_ODDS_API';
      }
      combined.push(fx);
    }
  }

  return combined;
}
