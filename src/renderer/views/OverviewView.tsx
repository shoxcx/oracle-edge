import React, { useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bandage,
  Newspaper,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { AppSnapshot, MarketRecommendation, SportFixtureAnalysis } from '../../shared/types';
import { getMatchContextAlerts } from '../../engine/contextAlerts';
import { AnimatedValue } from '../components/AnimatedValue';
import { formatEur, formatMatchDateTime, SPORT_META } from '../components/Badges';

interface OverviewViewProps {
  snapshot: AppSnapshot;
  onNavigate: (tab: string) => void;
  onSelectMarket: (m: MarketRecommendation) => void;
  onSelectSport: (s: SportFixtureAnalysis) => void;
  onOpenCapitalModal: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  snapshot,
  onNavigate,
  onSelectMarket,
  onSelectSport,
}) => {
  const summary = useMemo(() => {
    const markets = snapshot.markets;
    const sports = snapshot.sports;
    const parlays = snapshot.parlayProposals;
    const newsItems = snapshot.news?.items || [];
    const injuries = snapshot.news?.injuries || [];

    const upCount = markets.filter((m) => m.changePct24h > 0).length;
    const avg24h =
      markets.length > 0
        ? Number((markets.reduce((a, m) => a + m.changePct24h, 0) / markets.length).toFixed(2))
        : 0;

    const safeParlaysCount = parlays.filter((p) => p.effectiveWinProbWithPerksPct >= 45).length;
    const bigOdds5Count = parlays.filter(
      (p) => p.combinedOdds >= 10 && p.effectiveWinProbWithPerksPct >= 5
    ).length;

    const topParlay =
      parlays.find((p) => p.effectiveWinProbWithPerksPct >= 45 && p.plusValuePct >= 20) ||
      parlays[0] ||
      null;

    const topMarkets = markets
      .filter((m) => m.action === 'STRONG_BUY' || m.action === 'BUY')
      .concat(markets)
      .filter((m, idx, arr) => arr.findIndex((x) => x.symbol === m.symbol) === idx)
      .slice(0, 3);

    const topSports = sports.slice(0, 3);

    const breakingNews =
      newsItems.find((n) => n.category === 'CRASH_CEO' || n.category === 'INJURY') ||
      newsItems[0] ||
      null;

    const upcomingInjuriesCount = injuries.filter((i) => i.isPlayingSoon).length;

    return {
      upCount,
      marketsCount: markets.length,
      avg24h,
      sportsCount: sports.length,
      parlaysCount: parlays.length,
      safeParlaysCount,
      bigOdds5Count,
      topParlay,
      topMarkets,
      topSports,
      breakingNews,
      newsCount: newsItems.length,
      upcomingInjuriesCount,
    };
  }, [snapshot]);

  return (
    <div className="max-w-[1220px] mx-auto space-y-10 pb-12 pt-2">
      {/* 1. CLEAN, SERENE SOLAR-HORIZON HERO */}
      <section className="solar-arc-banner px-10 py-11 text-center flex flex-col items-center space-y-5">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] border border-white/[0.09] px-3.5 py-1 text-xs text-zinc-300">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-live-breath" />
          <span>
            En direct — {summary.marketsCount} actifs Bourse &amp; {summary.sportsCount} matchs officiels
          </span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white max-w-2xl leading-[1.12]">
          L&apos;essentiel des marchés,{' '}
          <span className="bg-gradient-to-r from-white via-orange-200 to-[#FF6B1A] bg-clip-text text-transparent">
            clair et en direct.
          </span>
        </h1>

        <p className="text-sm sm:text-[15px] text-zinc-400 max-w-lg leading-relaxed">
          Combinés optimisés, opportunités boursières et alertes blessures ou CEO — sans bruit inutile.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => onNavigate('sports')}
            className="btn-solar px-6 py-2.5 rounded-full text-xs font-bold flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            Voir les Combinés IA
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onNavigate('markets')}
            className="px-6 py-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/12 text-xs font-semibold text-white transition"
          >
            Explorer la Bourse
          </button>
        </div>
      </section>

      {snapshot.targetReachedBanner && (
        <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/12 px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-emerald-200 font-semibold">
            <Target className="w-5 h-5 text-emerald-300 shrink-0" />
            Objectif atteint ({formatEur(snapshot.config.targetEur)}) — AutoPilot s&apos;est mis en sécurité.
          </div>
          <button
            onClick={() => onNavigate('tools')}
            className="px-4 py-1.5 rounded-full bg-emerald-500 text-black text-xs font-bold shrink-0"
          >
            Nouvel objectif
          </button>
        </div>
      )}

      {/* 2. THREE CLEAN LIVE PULSE NUMBERS (ZERO CLUTTER) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 tabular-nums">
        <button
          onClick={() => onNavigate('markets')}
          className="panel-card panel-card-interactive p-6 text-left flex items-center justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="text-xs text-zinc-400 font-medium">Bourse aujourd&apos;hui</div>
            <div
              className={`text-2xl font-extrabold ${
                summary.avg24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              <AnimatedValue
                value={summary.avg24h}
                format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`}
                showDelta={false}
              />
            </div>
            <div className="text-xs text-zinc-500">
              {summary.upCount} sur {summary.marketsCount} en hausse
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-white/[0.05] flex items-center justify-center text-orange-400 shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => onNavigate('sports')}
          className="panel-card panel-card-interactive p-6 text-left flex items-center justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="text-xs text-zinc-400 font-medium">Combinés IA prêts</div>
            <div className="text-2xl font-extrabold text-white">{summary.parlaysCount}</div>
            <div className="text-xs text-zinc-500">
              {summary.safeParlaysCount} Safe (≥45%) • {summary.bigOdds5Count} Grosses cotes ≥5%
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-white/[0.05] flex items-center justify-center text-orange-400 shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => onNavigate('news')}
          className="panel-card panel-card-interactive p-6 text-left flex items-center justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="text-xs text-zinc-400 font-medium">Actualités &amp; Infirmerie</div>
            <div className="text-2xl font-extrabold text-white">{summary.newsCount} actus</div>
            <div className="text-xs text-zinc-500">
              {summary.upcomingInjuriesCount} blessés sur matchs à venir
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-white/[0.05] flex items-center justify-center text-orange-400 shrink-0">
            <Newspaper className="w-5 h-5" />
          </div>
        </button>
      </section>

      {/* 3. SINGLE BEST SPOTLIGHT PER PILLAR (3 AIRY CARDS) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Best Combiné */}
        <div
          onClick={() => onNavigate('sports')}
          className="panel-card panel-card-interactive p-6 cursor-pointer flex flex-col justify-between space-y-5"
        >
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-orange-400">
              Meilleur Combiné
            </div>
            {summary.topParlay ? (
              <>
                <h2 className="text-base font-bold text-white leading-snug">
                  {summary.topParlay.title}
                </h2>
                <div className="flex items-baseline gap-4 pt-1 tabular-nums">
                  <span className="text-3xl font-black font-mono text-[#FF8A3D]">
                    <AnimatedValue value={summary.topParlay.combinedOdds} prefix="@" decimals={2} />
                  </span>
                  <span className="text-sm font-bold text-emerald-400">
                    <AnimatedValue
                      value={summary.topParlay.effectiveWinProbWithPerksPct}
                      suffix="% Win"
                      decimals={1}
                      showDelta={false}
                    />
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {summary.topParlay.legs.length} matchs sélectionnés • +{summary.topParlay.plusValuePct}% de plus-value
                </p>
              </>
            ) : (
              <p className="text-xs text-zinc-500">Analyse des matchs en cours...</p>
            )}
          </div>
          <div className="text-xs font-semibold text-zinc-300 flex items-center gap-1 pt-3 border-t border-white/[0.06]">
            Ouvrir les combinés <ArrowUpRight className="w-3.5 h-3.5 text-orange-400" />
          </div>
        </div>

        {/* Top Stock */}
        <div
          onClick={() =>
            summary.topMarkets[0] ? onSelectMarket(summary.topMarkets[0]) : onNavigate('markets')
          }
          className="panel-card panel-card-interactive p-6 cursor-pointer flex flex-col justify-between space-y-5"
        >
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400">
              Top Opportunité Bourse
            </div>
            {summary.topMarkets[0] ? (
              <>
                <h2 className="text-base font-bold text-white leading-snug">
                  {summary.topMarkets[0].name}{' '}
                  <span className="text-zinc-500 font-mono text-xs">{summary.topMarkets[0].symbol}</span>
                </h2>
                <div className="flex items-baseline gap-4 pt-1 tabular-nums">
                  <span className="text-3xl font-black text-white">
                    <AnimatedValue value={summary.topMarkets[0].priceEur} format={formatEur} />
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      summary.topMarkets[0].changePct24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {summary.topMarkets[0].changePct24h >= 0 ? '+' : ''}
                    {summary.topMarkets[0].changePct24h.toFixed(2)}%
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Note IA {summary.topMarkets[0].compositeScore}/100 • Réussite backtest 1 an :{' '}
                  {summary.topMarkets[0].backtest.winRate}%
                </p>
              </>
            ) : (
              <p className="text-xs text-zinc-500">Chargement des cours en direct...</p>
            )}
          </div>
          <div className="text-xs font-semibold text-zinc-300 flex items-center gap-1 pt-3 border-t border-white/[0.06]">
            Voir la fiche complète <ArrowUpRight className="w-3.5 h-3.5 text-orange-400" />
          </div>
        </div>

        {/* Breaking News / Injury Spotlight */}
        <div
          onClick={() => onNavigate('news')}
          className="panel-card panel-card-interactive p-6 cursor-pointer flex flex-col justify-between space-y-5"
        >
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-rose-400 flex items-center gap-1.5">
              {summary.breakingNews?.category === 'INJURY' ? (
                <Bandage className="w-3.5 h-3.5" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" />
              )}
              Alerte Live
            </div>
            {summary.breakingNews ? (
              <>
                <h2 className="text-base font-bold text-white leading-snug line-clamp-3">
                  {summary.breakingNews.title}
                </h2>
                <p className="text-xs text-zinc-400">{summary.breakingNews.source}</p>
              </>
            ) : (
              <p className="text-xs text-zinc-500">Chargement du fil d&apos;actualités...</p>
            )}
          </div>
          <div className="text-xs font-semibold text-zinc-300 flex items-center gap-1 pt-3 border-t border-white/[0.06]">
            Lire toutes les news <ArrowUpRight className="w-3.5 h-3.5 text-orange-400" />
          </div>
        </div>
      </section>

      {/* 4. MINIMAL 2-COLUMN QUICK LIST (MAX 3 CLEAN ROWS EACH — NO BADGE SOUP) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Actions à suivre</h3>
            <button
              onClick={() => onNavigate('markets')}
              className="text-xs text-zinc-400 hover:text-orange-300 transition"
            >
              Tout voir →
            </button>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {summary.topMarkets.map((m) => (
              <button
                key={m.symbol}
                onClick={() => onSelectMarket(m)}
                className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:px-1.5 rounded-lg transition-all"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{m.name}</div>
                  <div className="text-xs text-zinc-500 font-mono">{m.symbol}</div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-bold text-white">
                    <AnimatedValue value={m.priceEur} format={formatEur} showDelta={false} />
                  </div>
                  <div
                    className={`text-xs font-semibold ${
                      m.changePct24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {m.changePct24h >= 0 ? '+' : ''}
                    {m.changePct24h.toFixed(2)}%
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Prochains matchs</h3>
            <button
              onClick={() => onNavigate('sports')}
              className="text-xs text-zinc-400 hover:text-orange-300 transition"
            >
              Tout voir →
            </button>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {summary.topSports.map((s) => {
              const dt = formatMatchDateTime(s.startTime, s.status, s.statusDetail);
              const alert = getMatchContextAlerts(s, snapshot.news);
              return (
                <button
                  key={s.id}
                  onClick={() => onSelectSport(s)}
                  className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:px-1.5 rounded-lg transition-all"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate flex items-center gap-2">
                      <span>{SPORT_META[s.sport].emoji}</span>
                      <span className="truncate">
                        {s.homeTeam} vs {s.awayTeam}
                      </span>
                      {alert.shortBadge && (
                        <span className="text-[10px] font-bold text-rose-300 shrink-0">
                          {alert.shortBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 mt-0.5">
                      {dt.label} • {s.bestPick.selection}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-sm font-extrabold font-mono text-[#FF8A3D]">
                      <AnimatedValue value={s.bestPick.bookmakerOdds} prefix="@" decimals={2} showDelta={false} />
                    </div>
                    <div className="text-xs text-emerald-400 font-semibold">
                      {s.bestPick.modelProbability}%
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
