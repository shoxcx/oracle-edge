import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bandage,
  Bot,
  Layers,
  Newspaper,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { AppSnapshot, MarketRecommendation, SportFixtureAnalysis } from '../../shared/types';
import { AnimatedValue } from '../components/AnimatedValue';
import {
  ActionBadge,
  formatEur,
  ReliabilityBadge,
  SPORT_META,
  SportBadge,
} from '../components/Badges';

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
  onOpenCapitalModal,
}) => {
  const positionsVal = snapshot.positions.reduce((s, p) => s + p.quantity * p.currentPrice, 0);
  const marketEquity = snapshot.paperCashEur + positionsVal;
  const pendingStake = snapshot.sportsBets
    .filter((b) => b.status === 'PENDING')
    .reduce((s, b) => s + b.stakeEur, 0);
  const sportsEquity = snapshot.sportsCashEur + pendingStake;
  const totalCapital = marketEquity + sportsEquity;

  const progressPct =
    snapshot.config.targetEur > snapshot.config.budgetEur && snapshot.config.budgetEur > 0
      ? Math.max(
          0,
          Math.min(
            100,
            ((marketEquity - snapshot.config.budgetEur) /
              (snapshot.config.targetEur - snapshot.config.budgetEur)) *
              100
          )
        )
      : 0;

  const topMarkets = snapshot.markets
    .filter((m) => m.action === 'STRONG_BUY' || m.action === 'BUY')
    .slice(0, 5);
  const topSports = snapshot.sports.slice(0, 5);
  const featuredParlays = snapshot.parlayProposals.slice(0, 3);
  const valueBetsCount = snapshot.sports.filter((s) => s.bestPick.isValueBet).length;

  return (
    <div className="space-y-7 max-w-[1540px] mx-auto pb-8">
      {/* REDSUN-INSPIRED SOLAR HORIZON HERO BANNER */}
      <section className="solar-arc-banner px-8 py-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] border border-white/[0.09] px-3 py-1 text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-[#FF6B1A] text-white font-bold text-[10px]">
              100% LIVE
            </span>
            <span className="text-zinc-300 font-medium">
              {snapshot.markets.length} actifs réels • {snapshot.sports.length} matchs officiels • 1 € = {snapshot.eurUsdRate} $
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
            Décisions Quantitatives <br />
            <span className="bg-gradient-to-r from-white via-orange-200 to-[#FF6B1A] bg-clip-text text-transparent">
              Propulsées par l&apos;IA.
            </span>
          </h1>

          <p className="text-sm text-zinc-400 leading-relaxed max-w-xl">
            Analyse continue Bourse &amp; Paris Sportifs sur flux temps réel uniquement. Probabilités calibrées, détection Value Bets, avantages bookmakers et contrôle strict du risque.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={() => onNavigate('sports')}
              className="btn-solar px-5 py-2.5 rounded-full text-xs font-bold flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              Explorer les {snapshot.parlayProposals.length} Combinés IA
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('news')}
              className="px-5 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-xs font-semibold text-white transition flex items-center gap-1.5"
            >
              <Newspaper className="w-3.5 h-3.5 text-orange-400" />
              News &amp; Blessures Live ({snapshot.news?.items?.length || 0}) →
            </button>
            <button
              onClick={() => onNavigate('analytics')}
              className="px-4 py-2.5 rounded-full bg-transparent hover:bg-white/[0.06] border border-white/12 text-xs font-medium text-zinc-200 transition"
            >
              Statistiques Marchés
            </button>
          </div>
        </div>

        {/* Hero Right KPI Glass Cluster */}
        <div className="grid grid-cols-2 gap-3.5 shrink-0 lg:w-[400px] tabular-nums">
          <div className="rounded-2xl bg-black/45 backdrop-blur-md border border-white/10 p-4">
            <div className="text-[11px] text-zinc-400">Capital Total Dispo</div>
            <div className="text-2xl font-extrabold text-white mt-1">{formatEur(totalCapital)}</div>
            <div className="text-[11px] text-zinc-500 mt-1.5">
              Bourse {formatEur(marketEquity)} • Sport {formatEur(sportsEquity)}
            </div>
          </div>

          <div className="rounded-2xl bg-black/45 backdrop-blur-md border border-orange-500/30 p-4">
            <div className="text-[11px] text-zinc-400">Objectif Bourse</div>
            <div className="text-2xl font-extrabold text-orange-300 mt-1">
              {formatEur(snapshot.config.targetEur)}
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FF6B1A] to-amber-300"
                style={{ width: `${Math.max(4, progressPct)}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl bg-black/45 backdrop-blur-md border border-white/10 p-4">
            <div className="text-[11px] text-zinc-400">Combinés IA Prêts</div>
            <div className="text-2xl font-extrabold text-white mt-1">{snapshot.parlayProposals.length}</div>
            <div className="text-[11px] text-emerald-400 mt-1 font-medium">
              {valueBetsCount} Value Bets (+EV) live
            </div>
          </div>

          <div className="rounded-2xl bg-black/45 backdrop-blur-md border border-white/10 p-4">
            <div className="text-[11px] text-zinc-400">Statut AutoPilot</div>
            <div className="text-lg font-extrabold text-white mt-1.5 flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  snapshot.config.enabled ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                }`}
              />
              {snapshot.config.enabled ? 'ACTIF' : 'EN PAUSE'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-1 font-mono">{snapshot.config.broker}</div>
          </div>
        </div>
      </section>

      {snapshot.targetReachedBanner && (
        <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Target className="w-5 h-5 text-emerald-300" />
            <div>
              <div className="text-sm font-bold text-emerald-200">
                Objectif atteint ({formatEur(snapshot.config.targetEur)}) !
              </div>
              <div className="text-xs text-emerald-300/80">
                AutoPilot a sécurisé vos gains et s&apos;est désarmé automatiquement.
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('planner')}
            className="px-4 py-2 rounded-full bg-emerald-500 text-black text-xs font-bold"
          >
            Nouvel objectif
          </button>
        </div>
      )}

      {/* Featured AI Combinés Row */}
      {featuredParlays.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#FF6B1A]" />
                Sélection Combinés IA du Moment
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Cote combinée, chances réelles de gain vs perte, et gains calculés sur votre bankroll ({formatEur(snapshot.sportsCashEur)})
              </p>
            </div>
            <button
              onClick={() => onNavigate('sports')}
              className="px-4 py-2 rounded-full bg-white/[0.05] hover:bg-orange-500/20 border border-white/10 hover:border-orange-500/40 text-xs font-semibold text-orange-200 flex items-center gap-1.5 transition"
            >
              Voir les {snapshot.parlayProposals.length} combinés <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {featuredParlays.map((p) => (
              <div
                key={p.id}
                onClick={() => onNavigate('sports')}
                className="panel-card panel-card-interactive animate-card-in p-5 cursor-pointer transition flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <ReliabilityBadge grade={p.reliabilityGrade} score={p.reliabilityScore} compact />
                      <h3 className="text-sm font-bold text-white mt-2">{p.title}</h3>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-xl font-extrabold font-mono text-[#FF8A3D]">
                        <AnimatedValue value={p.combinedOdds} prefix="@" decimals={2} />
                      </div>
                      <div className="text-[11px] font-bold text-emerald-400">
                        Gain <AnimatedValue value={p.effectiveWinProbWithPerksPct} suffix="%" decimals={1} showDelta={false} />
                      </div>
                    </div>
                  </div>

                  {/* Mini Gain / Loss visual bar */}
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-rose-500/25 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 bar-smooth"
                        style={{ width: `${Math.min(100, p.effectiveWinProbWithPerksPct)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] tabular-nums">
                      <span className="text-emerald-400 font-semibold">Win {p.effectiveWinProbWithPerksPct}%</span>
                      <span className="text-rose-400/90">Perte {p.combinedLossProbPct}%</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {p.legs.map((leg) => (
                      <div
                        key={leg.pickId}
                        className="flex items-center justify-between gap-2 text-xs rounded-xl bg-black/40 border border-white/[0.05] px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span>{SPORT_META[leg.sport].emoji}</span>
                          <span className="text-zinc-200 font-medium truncate">{leg.selection}</span>
                        </div>
                        <span className="font-mono text-orange-300 font-bold shrink-0">
                          @{leg.odds.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs tabular-nums">
                  <span className="text-zinc-400">
                    Mise : <strong className="text-white">{formatEur(p.recommendedStakeEur)}</strong>
                  </span>
                  <span className="text-emerald-400 font-bold">
                    +{formatEur(p.potentialProfitEur)} net
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Two-column Split: Top Bourse + Top Sports */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="panel-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#FF6B1A]" />
                Meilleurs Placements Bourse (Temps Réel)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Cours convertis en € • 5 facteurs quantitatifs + Backtest 1 an
              </p>
            </div>
            <button
              onClick={() => onNavigate('markets')}
              className="text-xs text-orange-400 hover:text-orange-300 font-semibold flex items-center gap-1"
            >
              Tout voir <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {topMarkets.map((m) => (
              <button
                key={m.symbol}
                onClick={() => onSelectMarket(m)}
                className="w-full text-left rounded-2xl bg-black/35 hover:bg-white/[0.04] border border-white/[0.06] hover:border-orange-500/35 p-4 flex items-center justify-between gap-3 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-sm text-white">{m.symbol}</span>
                    <ActionBadge action={m.action} />
                    <ReliabilityBadge grade={m.reliabilityGrade} compact />
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-1">
                    {m.name} • Backtest 1A <strong className="text-zinc-200">{m.backtest.winRate}%</strong> (PF {m.backtest.profitFactor}x)
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-base font-bold text-white">
                    <AnimatedValue value={m.priceEur} format={formatEur} />
                  </div>
                  <div className="text-xs font-semibold text-emerald-400 mt-0.5">
                    Prob. <AnimatedValue value={m.winProbability} suffix="%" decimals={1} showDelta={false} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#FF6B1A]" />
                Meilleurs Matchs Simples (6 Sports)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Rencontres officielles en direct + avantages bookmakers
              </p>
            </div>
            <button
              onClick={() => onNavigate('sports')}
              className="text-xs text-orange-400 hover:text-orange-300 font-semibold flex items-center gap-1"
            >
              Tous les matchs <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {topSports.map((s) => (
              <button
                key={s.id}
                onClick={() => onSelectSport(s)}
                className="w-full text-left rounded-2xl bg-black/35 hover:bg-white/[0.04] border border-white/[0.06] hover:border-orange-500/35 p-4 flex items-center justify-between gap-3 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <SportBadge sport={s.sport} />
                    <ReliabilityBadge grade={s.bestPick.reliabilityGrade} compact />
                    {s.bestPick.activePerks.slice(0, 1).map((pk) => (
                      <span
                        key={pk.id}
                        className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/35 text-orange-300 text-[10px] font-bold"
                      >
                        {pk.badge}
                      </span>
                    ))}
                  </div>
                  <div className="text-sm font-bold text-white truncate mt-1.5">
                    {s.homeTeam} <span className="text-zinc-500 font-normal">vs</span> {s.awayTeam}
                  </div>
                  <div className="text-xs text-orange-300 truncate mt-0.5">{s.bestPick.selection}</div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-base font-extrabold font-mono text-white">
                    <AnimatedValue value={s.bestPick.bookmakerOdds} prefix="@" decimals={2} />
                  </div>
                  <div className="text-xs font-semibold text-emerald-400 mt-0.5">
                    Win <AnimatedValue value={s.bestPick.modelProbability} suffix="%" decimals={1} showDelta={false} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Flash News & Injuries + AutoPilot Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="panel-card p-6 xl:col-span-2 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-[#FF6B1A]" />
                Flash News Live — Actions, CEO &amp; Blessures Sport
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Infos en direct susceptibles d&apos;impacter vos actions et vos paris aujourd&apos;hui.
              </p>
            </div>
            <button
              onClick={() => onNavigate('news')}
              className="text-xs text-orange-400 hover:text-orange-300 font-semibold flex items-center gap-1 shrink-0"
            >
              Toutes les News <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {(snapshot.news?.items || []).length === 0 ? (
            <div className="rounded-2xl bg-black/30 border border-white/[0.06] p-5 text-xs text-zinc-400">
              Chargement des dernières actualités Bourse et infirmerie sportive en direct...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(snapshot.news?.items || []).slice(0, 4).map((item) => {
                const isRisk = item.category === 'CRASH_CEO' || item.category === 'INJURY';
                return (
                  <button
                    key={item.id}
                    onClick={() => onNavigate('news')}
                    className="text-left rounded-2xl bg-black/35 hover:bg-white/[0.04] border border-white/[0.06] hover:border-orange-500/35 p-3.5 space-y-1.5 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                          item.category === 'CRASH_CEO'
                            ? 'bg-rose-500/20 text-rose-300'
                            : item.category === 'INJURY'
                              ? 'bg-orange-500/20 text-orange-200'
                              : item.category === 'EARNINGS_UP'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {item.category === 'CRASH_CEO' && <TrendingDown className="w-3 h-3" />}
                        {item.category === 'INJURY' && <Bandage className="w-3 h-3" />}
                        {item.domain === 'SPORT'
                          ? item.sport
                            ? `${SPORT_META[item.sport].emoji} ${SPORT_META[item.sport].label}`
                            : 'Sport'
                          : item.domain === 'CRYPTO'
                            ? '₿ Crypto'
                            : '📈 Bourse'}
                      </span>
                      <span className="text-[10px] text-zinc-500 truncate">{item.source}</span>
                    </div>
                    <div className={`text-xs font-bold leading-snug line-clamp-2 ${isRisk ? 'text-white' : 'text-zinc-100'}`}>
                      {item.title}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel-card p-6 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#FF6B1A]" />
              Garde-fous AutoPilot
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-white/[0.06]">
                <span className="text-zinc-400">Courtier connecté</span>
                <span className="font-mono font-bold text-orange-300">{snapshot.config.broker}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/[0.06]">
                <span className="text-zinc-400">Seuil fiabilité IA</span>
                <span className="font-semibold text-white">Grade {snapshot.config.minReliabilityGrade} (≥ {snapshot.config.minWinProbability}%)</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-zinc-400">Perte max / jour</span>
                <span className="font-semibold text-rose-400">-{snapshot.config.maxDailyLossPct}%</span>
              </div>
            </div>
          </div>

          <button
            onClick={() => onNavigate('autopilot')}
            className="mt-4 w-full py-2.5 rounded-full bg-white/[0.06] hover:bg-orange-500/20 border border-white/10 hover:border-orange-500/40 text-xs font-bold text-white flex items-center justify-center gap-2 transition"
          >
            <ShieldCheck className="w-4 h-4 text-orange-400" /> Configurer IA &amp; Courtiers
          </button>
        </div>
      </div>
    </div>
  );
};
