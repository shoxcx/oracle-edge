import {
  MarketRecommendation,
  NewsCategory,
  NewsDomain,
  NewsFeedSnapshot,
  NewsImpact,
  NewsItem,
  PlayerInjuryItem,
  SportFixtureAnalysis,
  SportKey,
} from '../shared/types';

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, application/xml, text/xml, */*',
};

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers: FETCH_HEADERS, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeStr(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const KNOWN_COMPANY_ALIASES: Array<{ keywords: string[]; symbol: string }> = [
  { keywords: ['nvidia', 'nvda'], symbol: 'NVDA' },
  { keywords: ['apple', 'aapl', 'iphone'], symbol: 'AAPL' },
  { keywords: ['microsoft', 'msft'], symbol: 'MSFT' },
  { keywords: ['tesla', 'tsla', 'elon musk'], symbol: 'TSLA' },
  { keywords: ['amazon', 'amzn'], symbol: 'AMZN' },
  { keywords: ['google', 'alphabet', 'googl'], symbol: 'GOOGL' },
  { keywords: ['meta', 'facebook', 'zuckerberg'], symbol: 'META' },
  { keywords: ['amd', 'advanced micro'], symbol: 'AMD' },
  { keywords: ['lvmh', 'bernard arnault', 'mc.pa'], symbol: 'MC.PA' },
  { keywords: ['totalenergies', 'total energies', 'tte.pa'], symbol: 'TTE.PA' },
  { keywords: ['airbus', 'air.pa'], symbol: 'AIR.PA' },
  { keywords: ['sanofi', 'san.pa'], symbol: 'SAN.PA' },
  { keywords: ['bnp paribas', 'bnp.pa'], symbol: 'BNP.PA' },
  { keywords: ['air liquide', 'ai.pa'], symbol: 'AI.PA' },
  { keywords: ['schneider', 'su.pa'], symbol: 'SU.PA' },
  { keywords: ['l oreal', "l'oreal", 'or.pa'], symbol: 'OR.PA' },
  { keywords: ['bitcoin', 'btc'], symbol: 'BTC-USD' },
  { keywords: ['ethereum', 'eth', 'ether'], symbol: 'ETH-USD' },
  { keywords: ['solana', 'sol'], symbol: 'SOL-USD' },
];

function classifyNews(
  title: string,
  summary: string,
  baseDomain: NewsDomain,
  sportHint?: SportKey
): {
  domain: NewsDomain;
  sport?: SportKey;
  category: NewsCategory;
  impact: NewsImpact;
  impactExplanation: string;
} {
  const txt = normalizeStr(`${title} ${summary}`);

  // Detect crypto override
  let domain: NewsDomain = baseDomain;
  if (
    domain === 'BOURSE' &&
    /\b(bitcoin|btc|ethereum|eth|solana|crypto|blockchain|binance|coinbase|stablecoin)\b/.test(txt)
  ) {
    domain = 'CRYPTO';
  }

  // Detect sport override when coming from general French sports RSS
  let sport: SportKey | undefined = sportHint;
  if (domain === 'SPORT' && !sport) {
    if (/\b(nba|basket|lakers|celtics|warriors|bucks|nuggets|wembanyama|spurs|knicks|thunder|sixers)\b/.test(txt)) {
      sport = 'BASKET';
    } else if (/\b(nhl|hockey|canadiens|oilers|bruins|rangers|maple leafs|avalanche)\b/.test(txt)) {
      sport = 'NHL';
    } else if (/\b(nfl|quarterback|touchdown|chiefs|eagles|49ers|bills|ravens|cowboys|super bowl)\b/.test(txt)) {
      sport = 'NFL';
    } else if (/\b(top 14|rugby|xv de france|stade toulousain|rochelle|six nations|champions cup)\b/.test(txt)) {
      sport = 'RUGBY';
    } else if (/\b(atp|wta|tennis|roland garros|wimbledon|open d australie|djokovic|alcaraz|sinner|swiatek)\b/.test(txt)) {
      sport = 'TENNIS';
    } else {
      sport = 'FOOT';
    }
  }

  if (domain === 'SPORT') {
    const isInjury =
      /\b(blesse[es]?|blessures?|forfaits?|absents?|absences?|indisponibles?|operation|entorse|dechirure|suspendus?|suspensions?|carton rouge|infirmerie|injury|injuries|injured|ruled out|out for|sidelined|concussion|hamstring|ankle|knee|torn|fracture|questionable|doubtful|ir)\b/.test(
        txt
      );
    const isLineup =
      /\b(compos?|compositions?|onze de depart|titulaires?|remplacants?|banc|groupe convoque|effectifs?|lineups?|starting xi|starters?|transferts?|mercato|recrues?|trades?|signed|coachs?|entraineurs?|vire|limoge)\b/.test(
        txt
      );

    if (isInjury) {
      return {
        domain,
        sport,
        category: 'INJURY',
        impact: 'ALERT',
        impactExplanation:
          'Absence ou blessure signalée : vérifie si un joueur clé manque avant de parier sur cette équipe (impact fort sur les cotes et le nombre de buts/points).',
      };
    }
    if (isLineup) {
      return {
        domain,
        sport,
        category: 'LINEUP',
        impact: 'ALERT',
        impactExplanation:
          'Info composition / effectif / mercato : un changement de titulaires ou de coach peut faire bouger la performance réelle du prochain match.',
      };
    }
    return {
      domain,
      sport,
      category: 'SPORT_NEWS',
      impact: 'NEUTRAL',
      impactExplanation:
        'Actualité sportive en direct utile pour évaluer la forme, la motivation et le contexte des équipes.',
    };
  }

  // Bourse / Crypto classification
  const isCrashOrCeo =
    /\b(chute|plonge|devisse|effondre|degringole|krach|alerte|avertissement|profit warning|ceo|pdg|dg|directeur general|demission|licenciement|proces|amende|scandale|controverse|enquete|faillite|rappel|baisse|recul|crash|plunge|plunges|tumbles|slumps|drops|falls|lawsuit|probe|recall|layoff|downgrade|misses|warning)\b/.test(
      txt
    );
  const isEarningsOrUp =
    /\b(hausse|bondit|envole|record|flambe|resultats|benefice|chiffre d affaires|dividende|contrat|rachat|acquisition|upgrade|surges|soars|jumps|rallies|beats|record high|bullish|approval|deal|partnership)\b/.test(
      txt
    );
  const isMacro =
    /\b(fed|bce|taux|inflation|pib|emploi|chomage|petrole|or|dollar|euro|tarif|douane|recession|banque centrale|interest rate|cpi|tariff|central bank)\b/.test(
      txt
    );

  if (isCrashOrCeo) {
    return {
      domain,
      category: 'CRASH_CEO',
      impact: 'NEGATIVE',
      impactExplanation:
        'Alerte risque / gouvernance / chute : une mauvaise décision de direction, un avertissement ou un litige provoque souvent une forte volatilité à court terme.',
    };
  }
  if (isEarningsOrUp) {
    return {
      domain,
      category: 'EARNINGS_UP',
      impact: 'POSITIVE',
      impactExplanation:
        'Catalyseur positif (résultats, contrat ou forte dynamique) : peut soutenir la tendance haussière sur les prochains jours.',
    };
  }
  if (isMacro) {
    return {
      domain,
      category: 'MACRO_MARKET',
      impact: 'ALERT',
      impactExplanation:
        'Info macroéconomique (taux, inflation, géopolitique) : influence l’ensemble de la Bourse et des cryptos en même temps.',
    };
  }
  return {
    domain,
    category: 'MACRO_MARKET',
    impact: 'NEUTRAL',
    impactExplanation: 'Actualité financière en direct sur les marchés et entreprises suivies.',
  };
}

function matchRelatedEntities(
  text: string,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  explicitSymbols: string[] = []
): { relatedSymbols: string[]; relatedTeams: string[] } {
  const norm = normalizeStr(text);
  const symSet = new Set<string>(explicitSymbols.filter(Boolean));

  for (const alias of KNOWN_COMPANY_ALIASES) {
    if (alias.keywords.some((kw) => norm.includes(kw))) {
      symSet.add(alias.symbol);
    }
  }
  for (const m of markets) {
    const cleanName = normalizeStr(m.name.split(' ')[0]);
    const cleanSym = normalizeStr(m.symbol.replace('.PA', '').replace('-USD', ''));
    if (cleanName.length >= 4 && norm.includes(cleanName)) {
      symSet.add(m.symbol);
    } else if (cleanSym.length >= 3 && new RegExp(`\\b${cleanSym}\\b`).test(norm)) {
      symSet.add(m.symbol);
    }
  }

  const teamSet = new Set<string>();
  for (const fx of sports) {
    for (const team of [fx.homeTeam, fx.awayTeam]) {
      const nt = normalizeStr(team);
      const parts = nt.split(/\s+/).filter((p) => p.length >= 4 && !['city', 'united', 'club', 'saint', 'real', 'stade', 'olympique', 'athletic'].includes(p));
      if (nt.length >= 4 && norm.includes(nt)) {
        teamSet.add(team);
      } else if (parts.some((p) => new RegExp(`\\b${p}\\b`).test(norm))) {
        teamSet.add(team);
      }
    }
  }

  return {
    relatedSymbols: Array.from(symSet).slice(0, 4),
    relatedTeams: Array.from(teamSet).slice(0, 4),
  };
}

async function fetchGoogleNewsRss(
  query: string,
  baseDomain: NewsDomain,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  limit = 14
): Promise<NewsItem[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=fr&gl=FR&ceid=FR:fr`;
    const res = await fetchWithTimeout(url, 6500);
    if (!res.ok) return [];
    const xml = await res.text();
    const rawItems = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const out: NewsItem[] = [];

    for (const raw of rawItems.slice(0, limit)) {
      const rawTitle = raw.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
      const rawLink = raw.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
      const rawPubDate = raw.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
      const rawSource = raw.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';
      const rawDesc = raw.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '';

      let title = decodeXmlEntities(rawTitle);
      const source = decodeXmlEntities(rawSource) || 'Google Actualités';
      // Strip trailing " - Source" from Google News title
      if (source && title.endsWith(` - ${source}`)) {
        title = title.slice(0, -(` - ${source}`.length)).trim();
      }
      const link = decodeXmlEntities(rawLink);
      if (!title || !link) continue;

      const parsedDate = Date.parse(rawPubDate);
      const publishedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now();
      let summary = decodeXmlEntities(rawDesc);
      if (!summary || normalizeStr(summary).startsWith(normalizeStr(title).slice(0, 28))) {
        summary = `Source : ${source}. Cliquez pour lire l'article complet et les détails.`;
      }

      const cls = classifyNews(title, summary, baseDomain);
      const rel = matchRelatedEntities(`${title} ${summary}`, markets, sports);

      out.push({
        id: `gn-${Buffer.from(title.slice(0, 48)).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 18)}-${publishedAt}`,
        title,
        summary: summary.slice(0, 260),
        source,
        url: link,
        publishedAt,
        domain: cls.domain,
        sport: cls.sport,
        category: cls.category,
        impact: cls.impact,
        impactExplanation: cls.impactExplanation,
        relatedSymbols: rel.relatedSymbols,
        relatedTeams: rel.relatedTeams,
        language: 'fr',
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchYahooTickerNews(
  tickers: string[],
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[]
): Promise<NewsItem[]> {
  const results = await Promise.all(
    tickers.map(async (sym) => {
      try {
        const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(sym)}&newsCount=4&quotesCount=0`;
        const res = await fetchWithTimeout(url, 5500);
        if (!res.ok) return [];
        const data: any = await res.json();
        const items: NewsItem[] = [];
        for (const n of data?.news || []) {
          if (!n?.title || !n?.link) continue;
          const publishedAt = n.providerPublishTime ? n.providerPublishTime * 1000 : Date.now();
          const cls = classifyNews(n.title, '', 'BOURSE');
          const rel = matchRelatedEntities(
            n.title,
            markets,
            sports,
            Array.isArray(n.relatedTickers) ? [sym, ...n.relatedTickers] : [sym]
          );
          items.push({
            id: `yh-${n.uuid || Math.random().toString(36).slice(2, 10)}`,
            title: n.title,
            summary: `Actualité directe sur ${rel.relatedSymbols.join(', ') || sym} publiée par ${n.publisher || 'Yahoo Finance'}.`,
            source: n.publisher || 'Yahoo Finance',
            url: n.link,
            publishedAt,
            domain: cls.domain,
            category: cls.category,
            impact: cls.impact,
            impactExplanation: cls.impactExplanation,
            relatedSymbols: rel.relatedSymbols,
            relatedTeams: rel.relatedTeams,
            language: 'en',
          });
        }
        return items;
      } catch {
        return [];
      }
    })
  );
  return results.flat();
}

async function fetchEspnSportNews(
  endpoints: Array<{ sport: SportKey; path: string; leagueLabel: string }>,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[]
): Promise<NewsItem[]> {
  const results = await Promise.all(
    endpoints.map(async (ep) => {
      try {
        const url = `https://site.api.espn.com/apis/site/v2/sports/${ep.path}/news?limit=7`;
        const res = await fetchWithTimeout(url, 5500);
        if (!res.ok) return [];
        const data: any = await res.json();
        const items: NewsItem[] = [];
        for (const art of data?.articles || []) {
          const title = art?.headline || '';
          const desc = art?.description || '';
          const link = art?.links?.web?.href || art?.links?.mobile?.href || 'https://www.espn.com';
          if (!title) continue;
          const pubMs = Date.parse(art?.published || art?.lastModified || '') || Date.now();
          const cls = classifyNews(title, desc, 'SPORT', ep.sport);
          const rel = matchRelatedEntities(`${title} ${desc}`, markets, sports);
          items.push({
            id: `espn-${ep.sport}-${art.id || Math.random().toString(36).slice(2, 8)}`,
            title,
            summary: (desc || `Actualité officielle ${ep.leagueLabel}.`).slice(0, 260),
            source: `ESPN ${ep.leagueLabel}`,
            url: link,
            publishedAt: pubMs,
            domain: 'SPORT',
            sport: ep.sport,
            category: cls.category,
            impact: cls.impact,
            impactExplanation: cls.impactExplanation,
            relatedSymbols: [],
            relatedTeams: rel.relatedTeams,
            language: 'en',
          });
        }
        return items;
      } catch {
        return [];
      }
    })
  );
  return results.flat();
}

function mapInjuryStatus(raw: string): { status: PlayerInjuryItem['status']; labelFr: string } {
  const s = (raw || '').toLowerCase();
  if (s.includes('out') || s.includes('ir') || s.includes('injured reserve') || s.includes('suspension')) {
    return { status: 'OUT', labelFr: 'Forfait (Absent)' };
  }
  if (s.includes('doubt')) {
    return { status: 'DOUBTFUL', labelFr: 'Très incertain' };
  }
  if (s.includes('question')) {
    return { status: 'QUESTIONABLE', labelFr: 'Incertain' };
  }
  if (s.includes('day')) {
    return { status: 'DAY_TO_DAY', labelFr: 'Au jour le jour' };
  }
  return { status: 'PROBABLE', labelFr: 'Probable' };
}

async function fetchEspnInjuries(sports: SportFixtureAnalysis[]): Promise<PlayerInjuryItem[]> {
  const activeTeamsNorm = new Set<string>();
  for (const fx of sports) {
    activeTeamsNorm.add(normalizeStr(fx.homeTeam));
    activeTeamsNorm.add(normalizeStr(fx.awayTeam));
  }

  const feeds: Array<{ sport: SportKey; league: string; path: string }> = [
    { sport: 'BASKET', league: 'NBA', path: 'basketball/nba' },
    { sport: 'NHL', league: 'NHL', path: 'hockey/nhl' },
    { sport: 'NFL', league: 'NFL', path: 'football/nfl' },
  ];

  const all: PlayerInjuryItem[] = [];

  await Promise.all(
    feeds.map(async (f) => {
      try {
        const res = await fetchWithTimeout(
          `https://site.api.espn.com/apis/site/v2/sports/${f.path}/injuries`,
          7500
        );
        if (!res.ok) return;
        const data: any = await res.json();
        const teamBlocks = Array.isArray(data?.injuries) ? data.injuries : [];

        for (const block of teamBlocks) {
          const teamName: string = block?.displayName || block?.team?.displayName || 'Équipe';
          const nt = normalizeStr(teamName);
          const isPlayingSoon = Array.from(activeTeamsNorm).some(
            (at) => at === nt || at.includes(nt) || nt.includes(at)
          );
          const list = Array.isArray(block?.injuries) ? block.injuries : [];
          // Keep top 4 most recent per team to keep payload crisp
          for (const inj of list.slice(0, 4)) {
            const athlete = inj?.athlete;
            const playerName: string = athlete?.displayName || athlete?.shortName || '';
            if (!playerName) continue;
            const mapped = mapInjuryStatus(inj?.status || '');
            const updatedAt = Date.parse(inj?.date || '') || Date.now();
            const detail =
              inj?.shortComment ||
              inj?.longComment ||
              inj?.details?.detail ||
              `Statut officiel : ${inj?.status || 'Incertain'}`;

            all.push({
              id: `inj-${f.sport}-${inj.id || playerName}-${teamName}`.replace(/\s+/g, '-'),
              sport: f.sport,
              league: f.league,
              team: teamName,
              playerName,
              position: athlete?.position?.abbreviation || undefined,
              status: mapped.status,
              statusLabelFr: mapped.labelFr,
              detail: String(detail).slice(0, 220),
              updatedAt,
              isPlayingSoon,
            });
          }
        }
      } catch {
        // Silent per-feed failure
      }
    })
  );

  // Prioritize: teams playing soon -> OUT/DOUBTFUL -> freshest timestamp
  const statusWeight: Record<PlayerInjuryItem['status'], number> = {
    OUT: 5,
    DOUBTFUL: 4,
    QUESTIONABLE: 3,
    DAY_TO_DAY: 2,
    PROBABLE: 1,
  };

  return all
    .sort((a, b) => {
      if (a.isPlayingSoon !== b.isPlayingSoon) return a.isPlayingSoon ? -1 : 1;
      if (b.updatedAt !== a.updatedAt) {
        const diffDays = (b.updatedAt - a.updatedAt) / (1000 * 3600 * 24);
        if (Math.abs(diffDays) > 2) return b.updatedAt - a.updatedAt;
      }
      return statusWeight[b.status] - statusWeight[a.status];
    })
    .slice(0, 90);
}

export async function fetchLiveNewsAndInjuries(
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  customSymbols: string[] = []
): Promise<NewsFeedSnapshot> {
  const tickerList = Array.from(
    new Set(['NVDA', 'AAPL', 'TSLA', 'MC.PA', 'BTC-USD', ...customSymbols.slice(0, 3)])
  );

  const [
    gnBourseCrash,
    gnBourseTech,
    gnSportInjuries,
    gnSportFootRugby,
    yahooItems,
    espnItems,
    injuries,
  ] = await Promise.all([
    fetchGoogleNewsRss(
      '(bourse OR action OR CAC 40 OR Wall Street) (chute OR plonge OR CEO OR PDG OR DG OR alerte OR résultats)',
      'BOURSE',
      markets,
      sports,
      16
    ),
    fetchGoogleNewsRss(
      '(Nvidia OR Apple OR Tesla OR LVMH OR Bitcoin OR Ethereum OR Airbus) (bourse OR hausse OR chute OR résultats)',
      'BOURSE',
      markets,
      sports,
      14
    ),
    fetchGoogleNewsRss(
      '(blessure OR forfait OR absent OR incertain OR compo OR composition probable) (Ligue 1 OR PSG OR OM OR Premier League OR Real Madrid OR NBA)',
      'SPORT',
      markets,
      sports,
      18
    ),
    fetchGoogleNewsRss(
      '(transfert OR mercato OR entraîneur OR compo OR blessé) (Top 14 OR rugby OR tennis OR NHL OR NFL OR foot)',
      'SPORT',
      markets,
      sports,
      12
    ),
    fetchYahooTickerNews(tickerList, markets, sports),
    fetchEspnSportNews(
      [
        { sport: 'FOOT', path: 'soccer/fra.1', leagueLabel: 'Ligue 1' },
        { sport: 'FOOT', path: 'soccer/eng.1', leagueLabel: 'Premier League' },
        { sport: 'BASKET', path: 'basketball/nba', leagueLabel: 'NBA' },
        { sport: 'NHL', path: 'hockey/nhl', leagueLabel: 'NHL' },
        { sport: 'NFL', path: 'football/nfl', leagueLabel: 'NFL' },
        { sport: 'TENNIS', path: 'tennis/atp', leagueLabel: 'ATP' },
      ],
      markets,
      sports
    ),
    fetchEspnInjuries(sports),
  ]);

  // Deduplicate by normalized title prefix
  const seen = new Set<string>();
  const combined: NewsItem[] = [];
  for (const item of [
    ...gnBourseCrash,
    ...gnSportInjuries,
    ...gnBourseTech,
    ...gnSportFootRugby,
    ...espnItems,
    ...yahooItems,
  ]) {
    const key = normalizeStr(item.title).slice(0, 52);
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }

  // Sort: French breaking/high-impact recent news first, strictly by recency with slight priority for FR + alerts
  combined.sort((a, b) => {
    const ageHoursA = (Date.now() - a.publishedAt) / 3_600_000;
    const ageHoursB = (Date.now() - b.publishedAt) / 3_600_000;
    const bonusA = (a.language === 'fr' ? 6 : 0) + (a.category === 'INJURY' || a.category === 'CRASH_CEO' ? 4 : 0);
    const bonusB = (b.language === 'fr' ? 6 : 0) + (b.category === 'INJURY' || b.category === 'CRASH_CEO' ? 4 : 0);
    return (bonusB - ageHoursB * 0.5) - (bonusA - ageHoursA * 0.5);
  });

  const sourcesActive: string[] = [];
  if (gnBourseCrash.length + gnBourseTech.length + gnSportInjuries.length > 0) sourcesActive.push('Google News FR');
  if (yahooItems.length > 0) sourcesActive.push('Yahoo Finance');
  if (espnItems.length > 0) sourcesActive.push('ESPN Live');
  if (injuries.length > 0) sourcesActive.push('ESPN Infirmerie Officielle');

  return {
    items: combined.slice(0, 95),
    injuries,
    lastUpdated: Date.now(),
    sourcesActive,
  };
}
