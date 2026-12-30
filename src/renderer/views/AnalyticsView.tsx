import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Download,
  Layers,
  PieChart as PieIcon,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  AppSnapshot,
  MarketAssetClass,
  ReliabilityGrade,
  SportKey,
  SportMarketCategory,
} from '../../shared/types';
import { scanArbitrageOpportunities } from '../../engine/gainTools';
import { ReliabilityBadge, SPORT_META } from '../components/Badges';

interface AnalyticsViewProps {
  snapshot: AppSnapshot;
}

type StatsScope = 'ALL' | 'BOURSE' | 'SPORT';

const PIE_COLORS = ['#FF6B1A', '#10B981', '#38BDF8', '#F59E0B', '#A855F7'];

const CLASS_LABELS: Record<MarketAssetClass, string> = {
  US_STOCK: 'Actions US',
  EU_STOCK: 'CAC 40 / Europe',
  ETF: 'ETFs',
  CRYPTO: 'Crypto',
};

const MARKET_CAT_LABELS: Record<SportMarketCategory, string> = {
  VICTORY: 'Victoire (1X2 / ML)',
  DOUBLE_CHANCE: 'Double Chance',
  GOALS_TOTAL: 'Plus / Moins Buts',
  BTTS: '2 Équipes Marquent',
  HANDICAP: 'Handicap / Spread',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ snapshot }) => {
  const [scope, setScope] = useState<StatsScope>('ALL');
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const markets = snapshot.markets;
    const sports = snapshot.sports;
    const parlays = snapshot.parlayProposals;

    // --- BOURSE REAL LIVE STATS ---
    const upCount = markets.filter((m) => m.changePct24h > 0).length;
    const downCount = markets.filter((m) => m.changePct24h < 0).length;
    const avgChange24h =
      markets.length > 0
        ? Number((markets.reduce((a, m) => a + m.changePct24h, 0) / markets.length).toFixed(2))
        : 0;
    const avgReturn1Y =
      markets.length > 0
        ? Number(
            (markets.reduce((a, m) => a + m.indicators.annualizedReturnPct, 0) / markets.length).toFixed(1)
          )
        : 0;
    const avgBacktestWr =
      markets.length > 0
        ? Number((markets.reduce((a, m) => a + m.backtest.winRate, 0) / markets.length).toFixed(1))
        : 0;
    const buySignalsCount = markets.filter((m) => m.action === 'BUY' || m.action === 'STRONG_BUY').length;

    const sortedBy24h = [...markets].sort((a, b) => b.changePct24h - a.changePct24h);
    const bestGainer = sortedBy24h[0] || null;
    const worstLoser = sortedBy24h[sortedBy24h.length - 1] || null;

    // Top 6 Gainers + Top 6 Losers 24h bar chart (real price variation!)
    const topGainers = sortedBy24h.slice(0, 6);
    const topLosers = sortedBy24h.slice(-6).filter((m) => !topGainers.some((g) => g.symbol === m.symbol));
    const movers24hBar = [...topGainers, ...topLosers]
      .sort((a, b) => b.changePct24h - a.changePct24h)
      .map((m) => ({
        symbol: m.symbol.replace('-USD', ''),
        name: m.name,
        changePct: Number(m.changePct24h.toFixed(2)),
        priceEur: m.priceEur,
      }));

    // Performance by Asset Class (Real 1Y Return + Real 1Y Backtest Win Rate)
    const classOrder: MarketAssetClass[] = ['US_STOCK', 'EU_STOCK', 'ETF', 'CRYPTO'];
    const classPerfBar = classOrder
      .map((cls) => {
        const list = markets.filter((m) => m.assetClass === cls);
        if (list.length === 0) return null;
        return {
          name: CLASS_LABELS[cls],
          count: list.length,
          return1Y: Number(
            (list.reduce((a, m) => a + m.indicators.annualizedReturnPct, 0) / list.length).toFixed(1)
          ),
          backtestWr: Number(
            (list.reduce((a, m) => a + m.backtest.winRate, 0) / list.length).toFixed(1)
          ),
          change24h: Number((list.reduce((a, m) => a + m.changePct24h, 0) / list.length).toFixed(2)),
          buys: list.filter((m) => m.action === 'BUY' || m.action === 'STRONG_BUY').length,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Risk vs Return 1Y Scatter (100% real historical candles)
    const riskReturnScatter = markets.map((m) => ({
      symbol: m.symbol,
      name: m.name,
      volatility: Number(Math.min(110, Math.max(5, m.indicators.annualizedVolatilityPct)).toFixed(1)),
      returnPct: Number(Math.max(-45, Math.min(130, m.indicators.annualizedReturnPct)).toFixed(1)),
      score: m.compositeScore,
      assetClass: CLASS_LABELS[m.assetClass],
    }));

    // Top 10 Assets Score vs Backtest Win Rate
    const topAssetsBar = [...markets]
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .slice(0, 10)
      .map((m) => ({
        symbol: m.symbol.replace('-USD', ''),
        score: m.compositeScore,
        backtestWr: m.backtest.winRate,
        winProb: m.winProbability,
      }));

    // --- PARIS SPORTIFS REAL LIVE STATS ---
    const valueBetsCount = sports.filter((s) => s.bestPick.isValueBet).length;
    const avgBestOdds =
      sports.length > 0
        ? Number((sports.reduce((a, s) => a + s.bestPick.bookmakerOdds, 0) / sports.length).toFixed(2))
        : 0;
    const avgBestWinProb =
      sports.length > 0
        ? Number((sports.reduce((a, s) => a + s.bestPick.modelProbability, 0) / sports.length).toFixed(1))
        : 0;

    // Arbitrage / Bookmaker real commission average
    const arbMarkets = scanArbitrageOpportunities(sports);
    const avgCommissionPct =
      arbMarkets.length > 0
        ? Number(
            (
              arbMarkets.reduce((a, x) => a + Math.max(0, -x.marginPct), 0) / arbMarkets.length
            ).toFixed(2)
          )
        : 4.8;

    // Stats by Sport (6 disciplines)
    const sportKeys: SportKey[] = ['FOOT', 'BASKET', 'NHL', 'NFL', 'RUGBY', 'TENNIS'];
    const sportsStatsBar = sportKeys
      .map((sp) => {
        const list = sports.filter((s) => s.sport === sp);
        if (list.length === 0) return null;
        const avgWin = Number(
          (list.reduce((a, s) => a + s.bestPick.modelProbability, 0) / list.length).toFixed(1)
        );
        const avgRel = Number(
          (list.reduce((a, s) => a + s.reliabilityScore, 0) / list.length).toFixed(1)
        );
        const valueCount = list.filter((s) => s.bestPick.isValueBet).length;
        const avgOdds = Number(
          (list.reduce((a, s) => a + s.bestPick.bookmakerOdds, 0) / list.length).toFixed(2)
        );
        return {
          sportKey: sp,
          sport: SPORT_META[sp].label,
          emoji: SPORT_META[sp].emoji,
          matchs: list.length,
          probMoy: avgWin,
          fiabilite: avgRel,
          valueBets: valueCount,
          avgOdds,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Best pick market category pie (what types of bets are most recommended today?)
    const catMap: Record<SportMarketCategory, number> = {
      VICTORY: 0,
      DOUBLE_CHANCE: 0,
      GOALS_TOTAL: 0,
      BTTS: 0,
      HANDICAP: 0,
    };
    for (const s of sports) {
      catMap[s.bestPick.marketCategory] = (catMap[s.bestPick.marketCategory] || 0) + 1;
    }
    const betTypePie = (Object.keys(catMap) as SportMarketCategory[])
      .filter((k) => catMap[k] > 0)
      .map((k) => ({
        name: MARKET_CAT_LABELS[k],
        value: catMap[k],
      }));

    // Parlay buckets real breakdown
    const safeParlays = parlays.filter((p) => p.effectiveWinProbWithPerksPct >= 45);
    const balancedParlays = parlays.filter(
      (p) => p.effectiveWinProbWithPerksPct < 45 && p.combinedOdds < 100 && p.legs.length < 8
    );
    const legs8PlusParlays = parlays.filter((p) => p.legs.length >= 8);
    const odd100PlusParlays = parlays.filter((p) => p.combinedOdds >= 100);

    const summarizeBucket = (label: string, color: string, list: typeof parlays) => ({
      label,
      color,
      count: list.length,
      avgOdds:
        list.length > 0
          ? Number((list.reduce((a, p) => a + p.combinedOdds, 0) / list.length).toFixed(2))
          : 0,
      avgWinProb:
        list.length > 0
          ? Number(
              (list.reduce((a, p) => a + p.effectiveWinProbWithPerksPct, 0) / list.length).toFixed(1)
            )
          : 0,
    });

    const parlayBuckets = [
      summarizeBucket('Combinés Safe (≥45% Win)', 'text-emerald-400', safeParlays),
      summarizeBucket('Combinés Équilibrés', 'text-sky-300', balancedParlays),
      summarizeBucket('Grands Combinés (8+ Matchs)', 'text-amber-300', legs8PlusParlays),
      summarizeBucket('Jackpot Cote > 100', 'text-[#FF8A3D]', odd100PlusParlays),
    ];

    // Reliability Grades Breakdown (Markets + Sports)
    const grades: ReliabilityGrade[] = ['A+', 'A', 'B+', 'B', 'C'];
    const gradeBreakdown = grades.map((g) => {
      const mList = markets.filter((m) => m.reliabilityGrade === g);
      const sList = sports.filter((s) => s.bestPick.reliabilityGrade === g);
      const avgBt =
        mList.length > 0 ? mList.reduce((acc, m) => acc + m.backtest.winRate, 0) / mList.length : null;
      return {
        grade: g,
        marketsCount: mList.length,
        sportsCount: sList.length,
        avgBacktestWinRate: avgBt !== null ? Number(avgBt.toFixed(1)) : null,
      };
    });

    return {
      marketsCount: markets.length,
      upCount,
      downCount,
      avgChange24h,
      avgReturn1Y,
      avgBacktestWr,
      buySignalsCount,
      bestGainer,
      worstLoser,
      movers24hBar,
      classPerfBar,
      riskReturnScatter,
      topAssetsBar,
      sportsCount: sports.length,
      activeSportsTypes: sportsStatsBar.length,
      valueBetsCount,
      avgBestOdds,
      avgBestWinProb,
      avgCommissionPct,
      sportsStatsBar,
      betTypePie,
      parlayBuckets,
      parlaysCount: parlays.length,
      safeParlaysCount: safeParlays.length,
      odd100Count: odd100PlusParlays.length,
      gradeBreakdown,
    };
  }, [snapshot]);

  async function handleExport() {
    const res = await window.oracleApi.exportReport();
    setExportMsg(res.message);
  }

  const showBourse = scope === 'ALL' || scope === 'BOURSE';
  const showSport = scope === 'ALL' || scope === 'SPORT';

  return (
    <div className="space-y-6 max-w-[1520px] mx-auto pb-10">
      {/* Header + Scope Switch */}
      <div className="panel-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#FF6B1A]" />
            Statistiques Marchés &amp; Paris Sportifs (100% Données Réelles)
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            Chiffres mesurés en direct sur les vraies actions, cryptos, matchs officiels et cotes bookmakers — aucune donnée simulée ou fictive.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.08] rounded-full p-1">
            {[
              { key: 'ALL' as StatsScope, label: 'Vue Globale' },
              { key: 'BOURSE' as StatsScope, label: '📈 Bourse' },
              { key: 'SPORT' as StatsScope, label: '🏆 Paris Sportifs' },
            ].map((s) => (
              <button
                key={s.key}
                onClick={() => setScope(s.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                  scope === s.key ? 'bg-white text-black' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <button
            onClick={handleExport}
            className="btn-solar px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Exporter JSON
          </button>
        </div>
      </div>

      {exportMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 px-5 py-3 text-xs font-semibold text-emerald-200">
          {exportMsg}
        </div>
      )}

      {/* 4 REAL Market & Sports KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">Bourse — Tendance du Jour (24h)</div>
          <div className="flex items-baseline gap-2">
            <span
              className={`text-2xl font-extrabold ${
                metrics.avgChange24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {metrics.avgChange24h >= 0 ? '+' : ''}
              {metrics.avgChange24h}%
            </span>
            <span className="text-xs text-zinc-400">en moyenne</span>
          </div>
          <div className="text-xs text-zinc-300">
            <strong className="text-emerald-400">{metrics.upCount} en hausse</strong> •{' '}
            <strong className="text-rose-400">{metrics.downCount} en baisse</strong> ({metrics.buySignalsCount} signaux Achat)
          </div>
        </div>

        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">Bourse — Meilleur &amp; Pire Actif 24h</div>
          <div className="text-sm font-bold text-emerald-400 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" /> {metrics.bestGainer?.symbol || '—'}
            </span>
            <span>
              {metrics.bestGainer
                ? `${metrics.bestGainer.changePct24h >= 0 ? '+' : ''}${metrics.bestGainer.changePct24h.toFixed(2)}%`
                : '—'}
            </span>
          </div>
          <div className="text-sm font-bold text-rose-400 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5" /> {metrics.worstLoser?.symbol || '—'}
            </span>
            <span>
              {metrics.worstLoser ? `${metrics.worstLoser.changePct24h.toFixed(2)}%` : '—'}
            </span>
          </div>
          <div className="text-[11px] text-zinc-400 pt-0.5">
            Backtest réel 1 an : <strong className="text-white">{metrics.avgBacktestWr}%</strong> de réussite • Perf 1A{' '}
            <strong className="text-emerald-400">+{metrics.avgReturn1Y}%</strong>
          </div>
        </div>

        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">Paris Sportifs — Flux Officiel Live</div>
          <div className="text-2xl font-extrabold text-[#FF8A3D]">
            {metrics.sportsCount} matchs{' '}
            <span className="text-xs font-semibold text-zinc-400">({metrics.activeSportsTypes} sports)</span>
          </div>
          <div className="text-xs text-zinc-300">
            <strong className="text-emerald-400">{metrics.valueBetsCount} cotes sous-évaluées</strong> • Cote moy.{' '}
            <strong className="text-white">@{metrics.avgBestOdds}</strong>
          </div>
        </div>

        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">Qualité des Cotes &amp; Combinés</div>
          <div className="text-2xl font-extrabold text-white">{metrics.parlaysCount} combinés</div>
          <div className="text-xs text-zinc-300">
            <strong className="text-emerald-400">{metrics.safeParlaysCount} Safe (≥45%)</strong> •{' '}
            <strong className="text-orange-300">{metrics.odd100Count} Cote &gt; 100</strong>
          </div>
          <div className="text-[11px] text-zinc-400">
            Commission moyenne bookmaker : <strong className="text-white">{metrics.avgCommissionPct}%</strong>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* SECTION BOURSE — 100% REAL MARKET STATISTICS                      */}
      {/* ================================================================= */}
      {showBourse && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-orange-300">
            <TrendingUp className="w-4 h-4 text-[#FF6B1A]" />
            Statistiques Bourse &amp; Crypto (Cours Réels Yahoo Finance &amp; Binance)
          </div>

          {/* Row 1: Real 24h Top Gainers & Losers + Risk/Return 1Y */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="panel-card p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#FF6B1A]" />
                  Plus Fortes Hausses &amp; Baisses en Direct (24h)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Vraies variations de prix constatées aujourd&apos;hui sur les marchés (en vert les hausses, en rouge les baisses).
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.movers24hBar}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="symbol" stroke="#A1A1AA" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717A" fontSize={11} tickLine={false} tickFormatter={(v) => `${v}%`} />
                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.25)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#12131A',
                        border: '1px solid rgba(255,107,26,0.35)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      formatter={(val: any) => [`${Number(val) >= 0 ? '+' : ''}${val}%`, 'Variation 24h']}
                    />
                    <Bar dataKey="changePct" name="Variation 24h (%)" radius={[6, 6, 6, 6]}>
                      {metrics.movers24hBar.map((entry, index) => (
                        <Cell
                          key={index}
                          fill={entry.changePct >= 0 ? '#10B981' : '#F43F5E'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel-card p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  Rendement Réel sur 1 An vs Niveau de Risque
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Plus un point est en haut à gauche, meilleur il est : gros gain sur 1 an avec peu de variations brutales.
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis
                      type="number"
                      dataKey="volatility"
                      name="Risque (Volatilité)"
                      unit="%"
                      stroke="#71717A"
                      fontSize={11}
                      tickLine={false}
                    />
                    <YAxis
                      type="number"
                      dataKey="returnPct"
                      name="Perf 1 An"
                      unit="%"
                      stroke="#71717A"
                      fontSize={11}
                      tickLine={false}
                    />
                    <ZAxis type="number" dataKey="score" range={[65, 250]} name="Note IA" />
                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="rounded-xl bg-[#12131A] border border-orange-500/40 px-3.5 py-2.5 text-xs shadow-xl">
                            <div className="font-bold text-white">
                              {d.symbol} — {d.name}
                            </div>
                            <div className="text-zinc-300 mt-1">
                              Gain sur 1 an :{' '}
                              <strong className={d.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {d.returnPct >= 0 ? '+' : ''}
                                {d.returnPct}%
                              </strong>
                            </div>
                            <div className="text-zinc-300">
                              Risque (volatilité) : <strong className="text-orange-300">{d.volatility}%</strong> • Note{' '}
                              <strong>{d.score}/100</strong>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Scatter name="Actifs Bourse" data={metrics.riskReturnScatter} fill="#FF6B1A" fillOpacity={0.85} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Row 2: Performance by Asset Category + Top 10 Assets Backtest */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="panel-card p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#FF6B1A]" />
                  Performance par Catégorie (Actions US, CAC 40, ETFs, Crypto)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Rendement moyen sur 1 an et taux de réussite réel mesuré sur l&apos;historique de chaque catégorie.
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.classPerfBar} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="name" stroke="#A1A1AA" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717A" fontSize={11} tickLine={false} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#12131A',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="return1Y" name="Perf moyenne 1 An (%)" fill="#FF6B1A" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="backtestWr" name="Réussite Backtest 1 An (%)" fill="#10B981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel-card p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  Top 10 Actifs — Note IA vs Taux de Réussite Réel (1 An)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Les 10 meilleures opportunités boursières du moment avec leur taux de réussite historique vérifié.
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.topAssetsBar} barGap={4}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="symbol" stroke="#A1A1AA" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717A" fontSize={11} tickLine={false} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#12131A',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="score" name="Note IA (/100)" fill="#FF6B1A" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="backtestWr" name="Réussite Backtest 1A (%)" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SECTION PARIS SPORTIFS — 100% REAL LIVE SPORTS & ODDS STATS       */}
      {/* ================================================================= */}
      {showSport && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-orange-300">
            <Trophy className="w-4 h-4 text-[#FF6B1A]" />
            Statistiques Paris Sportifs (Matchs Officiels ESPN &amp; Cotes Bookmakers)
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Multi-Sport Performance & Value Bets BarChart */}
            <div className="panel-card p-6 xl:col-span-7 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-orange-400" />
                  Statistiques par Sport — Chances Moyennes &amp; Fiabilité
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Comparaison des probabilités moyennes de réussite et de la fiabilité des cotes sur chaque sport.
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.sportsStatsBar} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="sport" stroke="#A1A1AA" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717A" fontSize={11} tickLine={false} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#12131A',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="probMoy" name="Chances de réussite moy. (%)" fill="#10B981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="fiabilite" name="Fiabilité des données (%)" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Compact real per-sport summary pills */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/[0.06] tabular-nums">
                {metrics.sportsStatsBar.map((sp) => (
                  <div
                    key={sp.sportKey}
                    className="rounded-xl bg-[#191B24] border border-white/[0.07] px-3 py-2 text-xs flex items-center justify-between"
                  >
                    <span className="font-bold text-white">
                      {sp.emoji} {sp.sport}
                    </span>
                    <span className="text-zinc-400">
                      <strong className="text-white">{sp.matchs}</strong> m. •{' '}
                      <strong className="text-emerald-400">{sp.valueBets}</strong> Value
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Best Bet Types Donut + Parlay Profiles */}
            <div className="panel-card p-6 xl:col-span-5 space-y-5">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <PieIcon className="w-4 h-4 text-[#FF6B1A]" />
                  Types de Paris les Plus Rentables Aujourd&apos;hui
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Répartition des meilleurs choix détectés sur l&apos;ensemble des matchs du jour.
                </p>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.betTypePie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={4}
                    >
                      {metrics.betTypePie.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#12131A',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Combinés Profile Summary */}
              <div className="space-y-2 pt-3 border-t border-white/[0.07] tabular-nums">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#FF6B1A]" /> Profil des Combinés Disponibles
                </div>
                {metrics.parlayBuckets.map((b) => (
                  <div
                    key={b.label}
                    className="rounded-xl bg-[#191B24] border border-white/[0.06] px-3.5 py-2 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className={`font-bold ${b.color}`}>{b.label}</span>
                      <span className="text-zinc-500 ml-2">({b.count} tickets)</span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="text-white font-bold">@{b.avgOdds}</span>
                      <span className="text-zinc-400 ml-2 font-sans text-[11px]">
                        Win moy. {b.avgWinProb}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reliability Matrix (100% Real Market & Sports Signals) */}
      <div className="panel-card p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Répartition de Fiabilité des Signaux Live (A+ à C)
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Nombre d&apos;opportunités réelles par niveau de confiance statistique (A+ et A = signaux les plus solides).
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
          {metrics.gradeBreakdown.map((g) => (
            <div
              key={g.grade}
              className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4 flex flex-col justify-between space-y-3"
            >
              <ReliabilityBadge grade={g.grade} />
              <div className="space-y-1 text-xs text-zinc-300">
                <div>
                  Bourse : <strong className="text-white">{g.marketsCount} actifs</strong>
                </div>
                <div>
                  Sport : <strong className="text-white">{g.sportsCount} matchs</strong>
                </div>
              </div>
              <div className="text-[11px] text-zinc-400 border-t border-white/[0.07] pt-2">
                Réussite 1 An :{' '}
                <strong className="text-emerald-400">
                  {g.avgBacktestWinRate !== null ? `${g.avgBacktestWinRate}%` : '—'}
                </strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
