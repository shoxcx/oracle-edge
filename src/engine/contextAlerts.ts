import {
  MarketRecommendation,
  NewsFeedSnapshot,
  NewsItem,
  PlayerInjuryItem,
  SportFixtureAnalysis,
} from '../shared/types';

export interface MarketContextAlert {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'POSITIVE' | 'INFO';
  badge: string;
  detail: string;
  newsUrl?: string;
  source?: string;
}

export interface MatchContextAlerts {
  homeInjuries: PlayerInjuryItem[];
  awayInjuries: PlayerInjuryItem[];
  allInjuries: PlayerInjuryItem[];
  outCount: number;
  uncertainCount: number;
  relatedNews: NewsItem[];
  hasRiskAlert: boolean;
  shortBadge: string | null; // e.g. "🩹 2 forfaits" or "📋 Info Compo"
  tooltipSummary: string;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const GENERIC_TEAM_TOKENS = new Set([
  'city', 'united', 'club', 'saint', 'real', 'stade', 'olympique', 'athletic',
  'sporting', 'racing', 'fc', 'as', 'sc', 'new', 'los', 'san', 'red', 'blue', 'inter',
]);

function teamMatchesText(teamName: string, textNorm: string): boolean {
  const nt = norm(teamName);
  if (nt.length < 3) return false;
  if (textNorm.includes(nt)) return true;
  const parts = nt.split(/\s+/).filter((p) => p.length >= 4 && !GENERIC_TEAM_TOKENS.has(p));
  return parts.some((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(textNorm));
}

function injuryMatchesTeam(injTeam: string, fixtureTeam: string): boolean {
  const a = norm(injTeam);
  const b = norm(fixtureTeam);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const lastA = a.split(/\s+/).pop() || '';
  const lastB = b.split(/\s+/).pop() || '';
  return lastA.length >= 4 && lastA === lastB && !GENERIC_TEAM_TOKENS.has(lastA);
}

/**
 * Computes live contextual alerts (sudden price drop, unfavorable signal, CEO/negative news, positive catalysts)
 * for any stock, ETF or crypto directly from live prices + live News feed.
 */
export function getMarketContextAlerts(
  market: MarketRecommendation,
  newsFeed?: NewsFeedSnapshot
): MarketContextAlert[] {
  const alerts: MarketContextAlert[] = [];

  // 1. Live price shock detection
  if (market.changePct24h <= -5) {
    alerts.push({
      id: `drop-crit-${market.symbol}`,
      severity: 'CRITICAL',
      badge: `🚨 Forte chute ${market.changePct24h.toFixed(1)}%`,
      detail: `Chute brutale sur les dernières 24h (${market.changePct24h.toFixed(2)}%). Vérifie l'actualité avant d'acheter un couteau qui tombe.`,
    });
  } else if (market.changePct24h <= -2.5) {
    alerts.push({
      id: `drop-warn-${market.symbol}`,
      severity: 'WARNING',
      badge: `📉 Chute ${market.changePct24h.toFixed(1)}%`,
      detail: `Repli marqué aujourd'hui (${market.changePct24h.toFixed(2)}%) — pression vendeuse active sur le titre.`,
    });
  } else if (market.changePct24h >= 3.5) {
    alerts.push({
      id: `surge-${market.symbol}`,
      severity: 'POSITIVE',
      badge: `🚀 Forte hausse +${market.changePct24h.toFixed(1)}%`,
      detail: `Forte poussée acheteuse sur les dernières 24h (+${market.changePct24h.toFixed(2)}%).`,
    });
  }

  // 2. Unfavorable technical trend / action
  if (market.action === 'STRONG_SELL' || market.action === 'SELL') {
    alerts.push({
      id: `sell-${market.symbol}`,
      severity: 'WARNING',
      badge: '⚠️ Action défavorable',
      detail: `Tendance technique dégradée (Score ${market.compositeScore}/100, RSI ${market.indicators.rsi14}). Évite d'acheter tant que la tendance ne se retourne pas.`,
    });
  }

  // 3. Cross-match live News items linked to this asset
  const items = newsFeed?.items || [];
  const symUpper = market.symbol.toUpperCase();
  const matchedNews = items.filter((n) => {
    if (n.relatedSymbols.some((s) => s.toUpperCase() === symUpper)) return true;
    const baseName = norm(market.name.split(' ')[0]);
    if (baseName.length >= 5 && norm(n.title).includes(baseName)) return true;
    return false;
  });

  for (const n of matchedNews.slice(0, 3)) {
    if (n.category === 'CRASH_CEO' || n.impact === 'NEGATIVE') {
      alerts.push({
        id: `news-${n.id}`,
        severity: 'CRITICAL',
        badge: '⚠️ Actu défavorable / CEO',
        detail: `${n.title} (${n.source})`,
        newsUrl: n.url,
        source: n.source,
      });
    } else if (n.category === 'EARNINGS_UP' || n.impact === 'POSITIVE') {
      alerts.push({
        id: `news-${n.id}`,
        severity: 'POSITIVE',
        badge: '📰 Actu positive',
        detail: `${n.title} (${n.source})`,
        newsUrl: n.url,
        source: n.source,
      });
    } else {
      alerts.push({
        id: `news-${n.id}`,
        severity: 'INFO',
        badge: '📰 Actu en cours',
        detail: `${n.title} (${n.source})`,
        newsUrl: n.url,
        source: n.source,
      });
    }
  }

  return alerts;
}

/**
 * Computes live injury, suspension & lineup alerts for any sports match (or combiné leg)
 * from official ESPN injury reports + live Sports news.
 */
export function getMatchContextAlerts(
  fixture: Pick<SportFixtureAnalysis, 'homeTeam' | 'awayTeam' | 'sport'>,
  newsFeed?: NewsFeedSnapshot
): MatchContextAlerts {
  const injuries = (newsFeed?.injuries || []).filter((i) => i.sport === fixture.sport);
  const homeInjuries = injuries.filter((i) => injuryMatchesTeam(i.team, fixture.homeTeam));
  const awayInjuries = injuries.filter((i) => injuryMatchesTeam(i.team, fixture.awayTeam));
  const allInjuries = [...homeInjuries, ...awayInjuries];

  const outCount = allInjuries.filter((i) => i.status === 'OUT').length;
  const uncertainCount = allInjuries.filter((i) => i.status !== 'OUT').length;

  const newsItems = (newsFeed?.items || []).filter((n) => n.domain === 'SPORT');
  const relatedNews = newsItems
    .filter((n) => {
      const hay = norm(`${n.title} ${n.summary} ${n.relatedTeams.join(' ')}`);
      return teamMatchesText(fixture.homeTeam, hay) || teamMatchesText(fixture.awayTeam, hay);
    })
    .slice(0, 4);

  const urgentNews = relatedNews.filter((n) => n.category === 'INJURY' || n.category === 'LINEUP');

  let shortBadge: string | null = null;
  if (outCount > 0) {
    shortBadge = `🩹 ${outCount} forfait${outCount > 1 ? 's' : ''}`;
  } else if (uncertainCount > 0) {
    shortBadge = `🩹 ${uncertainCount} incertain${uncertainCount > 1 ? 's' : ''}`;
  } else if (urgentNews.some((n) => n.category === 'INJURY')) {
    shortBadge = '🩹 Alerte blessure';
  } else if (urgentNews.some((n) => n.category === 'LINEUP')) {
    shortBadge = '📋 Info Compo';
  }

  const tooltipParts: string[] = [];
  if (homeInjuries.length > 0) {
    tooltipParts.push(
      `${fixture.homeTeam} : ${homeInjuries.map((i) => `${i.playerName} (${i.statusLabelFr})`).join(', ')}`
    );
  }
  if (awayInjuries.length > 0) {
    tooltipParts.push(
      `${fixture.awayTeam} : ${awayInjuries.map((i) => `${i.playerName} (${i.statusLabelFr})`).join(', ')}`
    );
  }
  if (urgentNews.length > 0) {
    tooltipParts.push(urgentNews.map((n) => n.title).join(' | '));
  }

  return {
    homeInjuries,
    awayInjuries,
    allInjuries,
    outCount,
    uncertainCount,
    relatedNews,
    hasRiskAlert: outCount > 0 || uncertainCount > 0 || urgentNews.length > 0,
    shortBadge,
    tooltipSummary: tooltipParts.join(' — '),
  };
}

/**
 * Lightweight match-label alert lookup for combiné legs ("Home vs Away").
 */
export function getParlayLegContextAlerts(
  matchLabel: string,
  sport: SportFixtureAnalysis['sport'],
  newsFeed?: NewsFeedSnapshot
): MatchContextAlerts {
  const parts = matchLabel.split(/\s+vs\s+/i);
  const homeTeam = (parts[0] || matchLabel).trim();
  const awayTeam = (parts[1] || '').trim();
  return getMatchContextAlerts({ homeTeam, awayTeam, sport }, newsFeed);
}
