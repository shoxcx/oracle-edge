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

/**
 * Properly unwraps CDATA, decodes XML/HTML entities FIRST (so &lt;a href=...&gt; becomes <a>),
 * THEN strips HTML tags & raw URLs so raw markup NEVER appears in cards.
 */
function cleanXmlText(input: string): string {
  if (!input) return '';
  let s = input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Decode double-encoded entities up to 2 passes
  for (let i = 0; i < 2; i++) {
    s = s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;|&#x27;/gi, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_, num) => {
        const code = Number(num);
        return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : ' ';
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : ' ';
      });
  }
  // Remove HTML tags (now that &lt;...&gt; are real tags!)
  s = s.replace(/<[^>]*>/g, ' ');
  // Remove any leftover raw http(s) URLs in descriptions
  s = s.replace(/https?:\/\/\S+/gi, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function cleanUrl(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .trim();
}

function extractImageFromRssItem(rawItem: string): string | undefined {
  // 1. <enclosure url="..." type="image/..." /> or any image enclosure
  const enclMatch = rawItem.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*>/i);
  if (enclMatch?.[1] && /^https?:\/\//i.test(enclMatch[1])) {
    return cleanUrl(enclMatch[1]);
  }
  // 2. <media:content url="..."> or <media:thumbnail url="...">
  const mediaMatch = rawItem.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["'][^>]*>/i);
  if (mediaMatch?.[1] && /^https?:\/\//i.test(mediaMatch[1])) {
    return cleanUrl(mediaMatch[1]);
  }
  // 3. Embedded <img src="..."> (either raw or entity-encoded)
  const decoded = rawItem.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  const imgMatch = decoded.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (imgMatch?.[1] && !/google\.com|gstatic|pixel|tracker/i.test(imgMatch[1])) {
    return cleanUrl(imgMatch[1]);
  }
  return undefined;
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
  { keywords: ['alphabet', 'googl', 'google cloud', 'google ai'], symbol: 'GOOGL' },
  { keywords: ['meta platforms', 'facebook', 'zuckerberg', 'instagram'], symbol: 'META' },
  { keywords: ['amd', 'advanced micro'], symbol: 'AMD' },
  { keywords: ['lvmh', 'bernard arnault', 'mc.pa'], symbol: 'MC.PA' },
  { keywords: ['totalenergies', 'total energies', 'tte.pa'], symbol: 'TTE.PA' },
  { keywords: ['airbus', 'air.pa'], symbol: 'AIR.PA' },
  { keywords: ['sanofi', 'san.pa'], symbol: 'SAN.PA' },
  { keywords: ['bnp paribas', 'bnp.pa'], symbol: 'BNP.PA' },
  { keywords: ['air liquide', 'ai.pa'], symbol: 'AI.PA' },
  { keywords: ['schneider electric', 'su.pa'], symbol: 'SU.PA' },
  { keywords: ["l'oreal", 'loreal', 'or.pa'], symbol: 'OR.PA' },
  { keywords: ['bitcoin', 'btc'], symbol: 'BTC-USD' },
  { keywords: ['ethereum', 'ether'], symbol: 'ETH-USD' },
  { keywords: ['solana'], symbol: 'SOL-USD' },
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

  let domain: NewsDomain = baseDomain;
  if (
    domain === 'BOURSE' &&
    /\b(bitcoin|btc|ethereum|eth|solana|crypto|cryptomonnaie|blockchain|binance|coinbase|stablecoin)\b/.test(txt)
  ) {
    domain = 'CRYPTO';
  }

  let sport: SportKey | undefined = sportHint;
  if (domain === 'SPORT' && !sport) {
    if (/\b(nba|basket|lakers|celtics|warriors|bucks|nuggets|wembanyama|spurs|knicks|thunder|sixers)\b/.test(txt)) {
      sport = 'BASKET';
    } else if (/\b(nhl|hockey|canadiens|oilers|bruins|rangers|maple leafs|avalanche)\b/.test(txt)) {
      sport = 'NHL';
    } else if (/\b(nfl|quarterback|touchdown|chiefs|eagles|49ers|bills|ravens|cowboys|super bowl)\b/.test(txt)) {
      sport = 'NFL';
    } else if (/\b(top 14|rugby|xv de france|stade toulousain|bayonnais|rochelle|six nations|champions cup)\b/.test(txt)) {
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
          'Info composition / effectif / mercato : un changement de titulaires ou de coach peut modifier la performance réelle du prochain match.',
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
    /\b(fed|bce|taux|inflation|pib|emploi|chomage|petrole|or|dollar|euro|tarif|douane|recession|banque centrale|interest rate|cpi|tariff|central bank|cac 40|wall street)\b/.test(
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
  cleanText: string,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  explicitSymbols: string[] = []
): { relatedSymbols: string[]; relatedTeams: string[] } {
  const norm = normalizeStr(cleanText);
  const symSet = new Set<string>(explicitSymbols.filter(Boolean));

  for (const alias of KNOWN_COMPANY_ALIASES) {
    if (alias.keywords.some((kw) => new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(norm))) {
      symSet.add(alias.symbol);
    }
  }
  // Exact check for standalone "google" (not google news!)
  if (/\bgoogle\b/.test(norm) && !/\bgoogle\s+(news|actualites)\b/.test(norm)) {
    symSet.add('GOOGL');
  }

  for (const m of markets) {
    const cleanName = normalizeStr(m.name.split(' ')[0]);
    const cleanSym = normalizeStr(m.symbol.replace('.PA', '').replace('-USD', ''));
    if (cleanName.length >= 5 && new RegExp(`\\b${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(norm)) {
      symSet.add(m.symbol);
    } else if (cleanSym.length >= 3 && !['air', 'san', 'or', 'su', 'ai'].includes(cleanSym) && new RegExp(`\\b${cleanSym}\\b`).test(norm)) {
      symSet.add(m.symbol);
    }
  }

  const teamSet = new Set<string>();
  const genericWords = new Set([
    'city', 'united', 'club', 'saint', 'real', 'stade', 'olympique', 'athletic', 'sporting',
    'racing', 'fc', 'as', 'sc', 'new', 'los', 'san', 'red', 'blue', 'royal', 'inter',
  ]);
  for (const fx of sports) {
    for (const team of [fx.homeTeam, fx.awayTeam]) {
      const nt = normalizeStr(team);
      const parts = nt.split(/\s+/).filter((p) => p.length >= 4 && !genericWords.has(p));
      if (nt.length >= 4 && norm.includes(nt)) {
        teamSet.add(team);
      } else if (parts.some((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(norm))) {
        teamSet.add(team);
      }
    }
  }

  return {
    relatedSymbols: Array.from(symSet).slice(0, 4),
    relatedTeams: Array.from(teamSet).slice(0, 4),
  };
}

/**
 * Fetches standard French press RSS feeds (BFM, L'Équipe, RMC Sport, Foot Mercato)
 * which include real HD cover photos via <enclosure> / <media:content>.
 */
async function fetchStandardRss(
  url: string,
  sourceLabel: string,
  baseDomain: NewsDomain,
  sportHint: SportKey | undefined,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  limit = 10
): Promise<NewsItem[]> {
  try {
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return [];
    const xml = await res.text();
    const rawItems = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const out: NewsItem[] = [];

    for (const raw of rawItems.slice(0, limit)) {
      const rawTitle = raw.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
      const rawLink = raw.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
      const rawPubDate = raw.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
      const rawDesc = raw.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '';

      const title = cleanXmlText(rawTitle);
      const link = cleanUrl(rawLink);
      if (!title || !link) continue;

      const parsedDate = Date.parse(rawPubDate);
      const publishedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now();
      let summary = cleanXmlText(rawDesc);
      if (!summary || summary.length < 18) {
        summary = `Article publié par ${sourceLabel}. Cliquez pour lire les détails complets.`;
      }
      const imageUrl = extractImageFromRssItem(raw);

      const cls = classifyNews(title, summary, baseDomain, sportHint);
      const rel = matchRelatedEntities(`${title} ${summary}`, markets, sports);

      out.push({
        id: `rss-${sourceLabel.replace(/\W+/g, '').slice(0, 8)}-${Buffer.from(title.slice(0, 40)).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}-${publishedAt}`,
        title,
        summary: summary.slice(0, 240),
        source: sourceLabel,
        url: link,
        imageUrl,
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

async function fetchGoogleNewsRss(
  query: string,
  baseDomain: NewsDomain,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  limit = 12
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

      let title = cleanXmlText(rawTitle);
      const source = cleanXmlText(rawSource) || 'Presse FR';
      if (source && title.endsWith(` - ${source}`)) {
        title = title.slice(0, -(` - ${source}`.length)).trim();
      }
      const link = cleanUrl(rawLink);
      if (!title || !link) continue;

      const parsedDate = Date.parse(rawPubDate);
      const publishedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now();
      let summary = cleanXmlText(rawDesc);
      // Google News description is usually just the title + source; replace with crisp clean French summary
      if (
        !summary ||
        summary.length < 20 ||
        normalizeStr(summary).startsWith(normalizeStr(title).slice(0, 24))
      ) {
        summary = `Dépêche relayée par ${source}. Cliquez sur « Lire l'article » pour accéder au contenu complet.`;
      }

      const cls = classifyNews(title, summary, baseDomain);
      // Match strictly on clean title (never raw Google News XML/URLs!)
      const rel = matchRelatedEntities(title, markets, sports);

      out.push({
        id: `gn-${Buffer.from(title.slice(0, 48)).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 18)}-${publishedAt}`,
        title,
        summary: summary.slice(0, 240),
        source,
        url: link,
        imageUrl: extractImageFromRssItem(raw),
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
          const resolutions = Array.isArray(n?.thumbnail?.resolutions) ? n.thumbnail.resolutions : [];
          const bestThumb =
            resolutions.find((r: any) => r.width >= 300 && r.width <= 900)?.url ||
            resolutions[0]?.url ||
            undefined;

          items.push({
            id: `yh-${n.uuid || Math.random().toString(36).slice(2, 10)}`,
            title: n.title,
            summary: `Actualité marché directe concernant ${rel.relatedSymbols.join(', ') || sym} (${n.publisher || 'Yahoo Finance'}).`,
            source: n.publisher || 'Yahoo Finance',
            url: n.link,
            imageUrl: bestThumb,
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
        const url = `https://site.api.espn.com/apis/site/v2/sports/${ep.path}/news?limit=6`;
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
          const imageUrl = art?.images?.[0]?.url || undefined;
          const cls = classifyNews(title, desc, 'SPORT', ep.sport);
          const rel = matchRelatedEntities(`${title} ${desc}`, markets, sports);
          items.push({
            id: `espn-${ep.sport}-${art.id || Math.random().toString(36).slice(2, 8)}`,
            title,
            summary: (desc || `Actualité officielle ${ep.leagueLabel}.`).slice(0, 240),
            source: `ESPN ${ep.leagueLabel}`,
            url: link,
            imageUrl,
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
              headshotUrl: athlete?.headshot?.href || undefined,
              status: mapped.status,
              statusLabelFr: mapped.labelFr,
              detail: String(detail).slice(0, 220),
              updatedAt,
              isPlayingSoon,
            });
          }
        }
      } catch {
        // Non-fatal
      }
    })
  );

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
    .slice(0, 95);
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
    bfmEnt,
    bfmEco,
    bfmCrypto,
    lequipe,
    rmcFoot,
    rmcBasket,
    rmcRugby,
    rmcTennis,
    footMercato,
    gnBourseCrash,
    gnSportInjuries,
    yahooItems,
    espnItems,
    injuries,
  ] = await Promise.all([
    fetchStandardRss('https://www.bfmtv.com/rss/economie/entreprises/', 'BFM Entreprises', 'BOURSE', undefined, markets, sports, 10),
    fetchStandardRss('https://www.bfmtv.com/rss/economie/', 'BFM Économie', 'BOURSE', undefined, markets, sports, 8),
    fetchStandardRss('https://www.bfmtv.com/rss/crypto/', 'BFM Crypto', 'CRYPTO', undefined, markets, sports, 8),
    fetchStandardRss('https://dwh.lequipe.fr/api/edito/rss?path=/', "L'Équipe", 'SPORT', undefined, markets, sports, 12),
    fetchStandardRss('https://rmcsport.bfmtv.com/rss/football/', 'RMC Sport Foot', 'SPORT', 'FOOT', markets, sports, 10),
    fetchStandardRss('https://rmcsport.bfmtv.com/rss/basket/', 'RMC Sport Basket', 'SPORT', 'BASKET', markets, sports, 8),
    fetchStandardRss('https://rmcsport.bfmtv.com/rss/rugby/', 'RMC Sport Rugby', 'SPORT', 'RUGBY', markets, sports, 6),
    fetchStandardRss('https://rmcsport.bfmtv.com/rss/tennis/', 'RMC Sport Tennis', 'SPORT', 'TENNIS', markets, sports, 6),
    fetchStandardRss('https://www.footmercato.net/flux-rss', 'Foot Mercato', 'SPORT', 'FOOT', markets, sports, 10),
    fetchGoogleNewsRss(
      '(bourse OR action OR CAC 40 OR Wall Street) (chute OR plonge OR CEO OR PDG OR DG OR alerte OR résultats)',
      'BOURSE',
      markets,
      sports,
      10
    ),
    fetchGoogleNewsRss(
      '(blessure OR forfait OR absent OR incertain OR compo OR composition probable) (Ligue 1 OR PSG OR OM OR Premier League OR Real Madrid OR NBA)',
      'SPORT',
      markets,
      sports,
      10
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

  const seen = new Set<string>();
  const combined: NewsItem[] = [];
  // Order photo-rich French sources first so deduplication preserves versions WITH real photos!
  for (const item of [
    ...bfmEnt,
    ...bfmCrypto,
    ...bfmEco,
    ...lequipe,
    ...rmcFoot,
    ...rmcBasket,
    ...rmcRugby,
    ...rmcTennis,
    ...footMercato,
    ...espnItems,
    ...yahooItems,
    ...gnBourseCrash,
    ...gnSportInjuries,
  ]) {
    const key = normalizeStr(item.title).slice(0, 50);
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }

  combined.sort((a, b) => {
    const ageHoursA = Math.max(0, (Date.now() - a.publishedAt) / 3_600_000);
    const ageHoursB = Math.max(0, (Date.now() - b.publishedAt) / 3_600_000);
    const bonusA =
      (a.imageUrl ? 5 : 0) +
      (a.language === 'fr' ? 5 : 0) +
      (a.category === 'INJURY' || a.category === 'CRASH_CEO' ? 4 : 0);
    const bonusB =
      (b.imageUrl ? 5 : 0) +
      (b.language === 'fr' ? 5 : 0) +
      (b.category === 'INJURY' || b.category === 'CRASH_CEO' ? 4 : 0);
    return (bonusB - ageHoursB * 0.45) - (bonusA - ageHoursA * 0.45);
  });

  const sourcesActive: string[] = [];
  if (bfmEnt.length + bfmEco.length + bfmCrypto.length > 0) sourcesActive.push('BFM Bourse & Crypto');
  if (lequipe.length + rmcFoot.length + footMercato.length > 0) sourcesActive.push("L'Équipe / RMC / Foot Mercato");
  if (yahooItems.length > 0) sourcesActive.push('Yahoo Finance');
  if (espnItems.length > 0) sourcesActive.push('ESPN Live');
  if (injuries.length > 0) sourcesActive.push('ESPN Infirmerie Officielle');

  return {
    items: combined.slice(0, 105),
    injuries,
    lastUpdated: Date.now(),
    sourcesActive,
  };
}
