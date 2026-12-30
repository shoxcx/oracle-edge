import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Download,
  PieChart as PieIcon,
  ShieldCheck,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { AppSnapshot, MarketAssetClass, ReliabilityGrade, SportKey } from '../../shared/types';
import { formatEur, ReliabilityBadge, SPORT_META } from '../components/Badges';

interface AnalyticsViewProps {
  snapshot: AppSnapshot;
}

const PIE_COLORS = ['#FF6B1A', '#10B981', '#38BDF8', '#F59E0B', '#A855F7'];

const CLASS_LABELS: Record<MarketAssetClass, string> = {
  ETF: 'ETFs',
  US_STOCK: 'Actions US',
  EU_STOCK: 'Europe / CAC 40',
  CRYPTO: 'Crypto',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ snapshot }) => {
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const trades = snapshot.closedTrades;
    const wins = trades.filter((t) => t.pnlEur > 0).length;
    const realizedMktPnl = trades.reduce((acc, t) => acc + t.pnlEur, 0);
    const mktWinRate = trades.length > 0 ? (wins / trades.length) * 100 : null;

    const settledBets = snapshot.sportsBets.filter((b) => b.status === 'WON' || b.status === 'LOST');
    const wonBets = settledBets.filter((b) => b.status === 'WON').length;
    const staked = settledBets.reduce((acc, b) => acc + b.stakeEur, 0);
    const sportsPnl = settledBets.reduce((acc, b) => acc + b.pnlEur, 0);
    const sportsRoi = staked > 0 ? (sportsPnl / staked) * 100 : null;
    const sportsWinRate = settledBets.length > 0 ? (wonBets / settledBets.length) * 100 : null;

    const avgBacktestWr =
      snapshot.markets.length > 0
        ? Number(
            (
              snapshot.markets.reduce((a, m) => a + m.backtest.winRate, 0) / snapshot.markets.length
            ).toFixed(1)
          )
        : 0;

    const avgSharpe =
      snapshot.markets.length > 0
        ? Number(
            (
              snapshot.markets.reduce((a, m) => a + m.indicators.sharpeRatio, 0) /
              snapshot.markets.length
            ).toFixed(2)
          )
        : 0;

    // 1. Top 10 Assets by Quantitative Score & Backtest Win Rate
    const topAssetsBar = [...snapshot.markets]
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .slice(0, 10)
      .map((m) => ({
        symbol: m.symbol.replace('-USD', ''),
        score: m.compositeScore,
        winProb: m.winProbability,
        backtestWr: m.backtest.winRate,
        profitFactor: m.backtest.profitFactor,
      }));

    // 2. Risk vs Return Scatter Data (Volatility % vs Annualized Return %)
    const riskReturnScatter = snapshot.markets.map((m) => ({
      symbol: m.symbol,
      name: m.name,
      volatility: Number(Math.min(110, Math.max(5, m.indicators.annualizedVolatilityPct)).toFixed(1)),
      returnPct: Number(Math.max(-40, Math.min(120, m.indicators.annualizedReturnPct)).toFixed(1)),
      score: m.compositeScore,
      assetClass: CLASS_LABELS[m.assetClass],
    }));

    // 3. Asset Class Distribution & Avg Score
    const classCounts: Record<MarketAssetClass, { count: number; buyCount: number; scoreSum: number }> = {
      ETF: { count: 0, buyCount: 0, scoreSum: 0 },
      US_STOCK: { count: 0, buyCount: 0, scoreSum: 0 },
      EU_STOCK: { count: 0, buyCount: 0, scoreSum: 0 },
      CRYPTO: { count: 0, buyCount: 0, scoreSum: 0 },
    };
    for (const m of snapshot.markets) {
      classCounts[m.assetClass].count++;
      classCounts[m.assetClass].scoreSum += m.compositeScore;
      if (m.action === 'BUY' || m.action === 'STRONG_BUY') classCounts[m.assetClass].buyCount++;
    }
    const assetClassPie = (Object.keys(classCounts) as MarketAssetClass[])
      .filter((k) => classCounts[k].count > 0)
      .map((k) => ({
        name: CLASS_LABELS[k],
        value: classCounts[k].count,
        buys: classCounts[k].buyCount,
        avgScore: Math.round(classCounts[k].scoreSum / Math.max(1, classCounts[k].count)),
      }));

    // 4. Multi-Sports Analytics (6 Sports)
    const sportKeys: SportKey[] = ['FOOT', 'BASKET', 'NHL', 'NFL', 'RUGBY', 'TENNIS'];
    const sportsStatsBar = sportKeys
      .map((sp) => {
        const list = snapshot.sports.filter((s) => s.sport === sp);
        if (list.length === 0) return null;
        const avgWin = Number(
          (list.reduce((a, s) => a + s.bestPick.modelProbability, 0) / list.length).toFixed(1)
        );
        const avgRel = Number(
          (list.reduce((a, s) => a + s.reliabilityScore, 0) / list.length).toFixed(1)
        );
        const valueCount = list.filter((s) => s.bestPick.isValueBet).length;
        return {
          sport: SPORT_META[sp].label,
          matchs: list.length,
          probMoy: avgWin,
          fiabilite: avgRel,
          valueBets: valueCount,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // 5. Reliability Grade Breakdown
    const grades: ReliabilityGrade[] = ['A+', 'A', 'B+', 'B', 'C'];
    const gradeBreakdown = grades.map((g) => {
      const mList = snapshot.markets.filter((m) => m.reliabilityGrade === g);
      const sList = snapshot.sports.filter((s) => s.bestPick.reliabilityGrade === g);
      const avgBt =
        mList.length > 0 ? mList.reduce((acc, m) => acc + m.backtest.winRate, 0) / mList.length : null;
      return {
        grade: g,
        marketsCount: mList.length,
        sportsCount: sList.length,
        total: mList.length + sList.length,
        avgBacktestWinRate: avgBt !== null ? Number(avgBt.toFixed(1)) : null,
      };
    });

    const safeParlaysCount = snapshot.parlayProposals.filter(
      (p) => p.effectiveWinProbWithPerksPct >= 45
    ).length;

    return {
      tradesCount: trades.length,
      realizedMktPnl,
      mktWinRate,
      settledBetsCount: settledBets.length,
      sportsPnl,
      sportsRoi,
      sportsWinRate,
      avgBacktestWr,
      avgSharpe,
      safeParlaysCount,
      topAssetsBar,
      riskReturnScatter,
      assetClassPie,
      sportsStatsBar,
      gradeBreakdown,
    };
  }, [snapshot]);

  async function handleExport() {
    const res = await window.oracleApi.exportReport();
    setExportMsg(res.message);
  }

  return (
    <div className="space-y-7 max-w-[1520px] mx-auto pb-10">
      {/* Spacious Header */}
      <div className="panel-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#FF6B1A]" />
            Statistiques, Graphiques &amp; Calibration Temps Réel
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            Vue analytique complète de vos actifs boursiers, matchs multi-sports et performances réalisées.
          </p>
        </div>
        <button
          onClick={handleExport}
          className="btn-solar px-5 py-2.5 rounded-full text-xs font-bold flex items-center gap-2"
        >
          <Download className="w-4 h-4" /> Exporter le rapport (JSON)
        </button>
      </div>

      {exportMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 px-5 py-3 text-xs font-semibold text-emerald-200">
          {exportMsg}
        </div>
      )}

      {/* 4 Crisp Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 tabular-nums">
        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">P&amp;L Bourse Réalisé ({metrics.tradesCount} trades)</div>
          <div
            className={`text-2xl font-extrabold ${
              metrics.realizedMktPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {metrics.realizedMktPnl >= 0 ? '+' : ''}
            {formatEur(metrics.realizedMktPnl)}
          </div>
          <div className="text-xs text-zinc-400">
            Sharpe moyen marché : <strong className="text-white">{metrics.avgSharpe}</strong>
          </div>
        </div>

        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">P&amp;L Paris Sportifs ({metrics.settledBetsCount} réglés)</div>
          <div
            className={`text-2xl font-extrabold ${
              metrics.sportsPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {metrics.sportsPnl >= 0 ? '+' : ''}
            {formatEur(metrics.sportsPnl)}
          </div>
          <div className="text-xs text-zinc-400">
            ROI réalisé :{' '}
            <strong className="text-orange-300">
              {metrics.sportsRoi !== null ? `${metrics.sportsRoi.toFixed(1)}%` : 'Aucun ticket clôturé'}
            </strong>
          </div>
        </div>

        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">Win Rate Backtest 1 An (Bourse)</div>
          <div className="text-2xl font-extrabold text-white">{metrics.avgBacktestWr}%</div>
          <div className="text-xs text-zinc-400">
            Calculé sur <strong className="text-emerald-400">{snapshot.markets.length} actifs live</strong> sans biais futur
          </div>
        </div>

        <div className="panel-card p-5 space-y-2">
          <div className="text-xs font-medium text-zinc-400">Couverture Sport Temps Réel</div>
          <div className="text-2xl font-extrabold text-[#FF8A3D]">{snapshot.sports.length} matchs</div>
          <div className="text-xs text-zinc-400">
            Dont <strong className="text-emerald-400">{metrics.safeParlaysCount} combinés Safe ≥ 45%</strong>
          </div>
        </div>
      </div>

      {/* ROW 1: Capital Curve + Risk/Return Scatter */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="panel-card p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#FF6B1A]" />
              Évolution du Capital (Total / Bourse / Sport)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Suivi continu de votre capital au fil des scans et prises de positions.
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={snapshot.equityHistory}>
                <defs>
                  <linearGradient id="eqTotalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF6B1A" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#FF6B1A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" stroke="#71717A" fontSize={11} tickLine={false} />
                <YAxis stroke="#71717A" fontSize={11} tickLine={false} domain={['auto', 'auto']} tickFormatter={(v) => `${v}€`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#12131A',
                    border: '1px solid rgba(255,107,26,0.35)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="totalEquityEur" name="Capital Total" stroke="#FF6B1A" strokeWidth={2.5} fill="url(#eqTotalGrad)" />
                <Area type="monotone" dataKey="marketEquityEur" name="Bourse" stroke="#10B981" strokeWidth={1.8} fill="none" />
                <Area type="monotone" dataKey="sportsBankrollEur" name="Sport" stroke="#38BDF8" strokeWidth={1.8} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel-card p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              Carte Risque vs Rendement (Actifs Bourse)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              En haut à gauche = rendement élevé pour une volatilité maîtrisée (zone idéale).
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number"
                  dataKey="volatility"
                  name="Volatilité"
                  unit="%"
                  stroke="#71717A"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  type="number"
                  dataKey="returnPct"
                  name="Rendement 1A"
                  unit="%"
                  stroke="#71717A"
                  fontSize={11}
                  tickLine={false}
                />
                <ZAxis type="number" dataKey="score" range={[60, 260]} name="Score IA" />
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
                          Rendement 1A : <strong className="text-emerald-400">{d.returnPct}%</strong>
                        </div>
                        <div className="text-zinc-300">
                          Volatilité : <strong className="text-orange-300">{d.volatility}%</strong> • Score{' '}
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

      {/* ROW 2: Top 10 Bourse Scores BarChart + Multi-Sports Probabilities & Reliability BarChart */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="panel-card p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#FF6B1A]" />
              Top 10 Actifs Bourse — Score IA vs Probabilité de Succès
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Comparaison directe des meilleurs signaux temps réel du jour.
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
                <Bar dataKey="score" name="Score IA (/100)" fill="#FF6B1A" radius={[6, 6, 0, 0]} />
                <Bar dataKey="winProb" name="Probabilité (%)" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel-card p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-orange-400" />
              Performance &amp; Fiabilité par Sport (Flux Officiels)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Probabilité moyenne des meilleurs picks et indice de fiabilité par discipline.
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.sportsStatsBar} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="sport" stroke="#A1A1AA" fontSize={11} tickLine={false} />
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
                <Bar dataKey="probMoy" name="Probabilité Moy. (%)" fill="#10B981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="fiabilite" name="Fiabilité Moy. (%)" fill="#38BDF8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ROW 3: Asset Class Pie + Reliability Grades Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="panel-card p-6 xl:col-span-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-[#FF6B1A]" />
              Répartition Univers Bourse Suivi
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">Nombre d&apos;actifs et signaux d&apos;achat par classe.</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={metrics.assetClassPie}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={84}
                  paddingAngle={4}
                >
                  {metrics.assetClassPie.map((_, idx) => (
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
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel-card p-6 xl:col-span-7 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Distribution de Fiabilité (A+ à C) — Transparence des Signaux
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Qualité statistique actuelle sur l&apos;ensemble des marchés Bourse &amp; Sport.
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
                    Bourse : <strong className="text-white">{g.marketsCount}</strong>
                  </div>
                  <div>
                    Sport : <strong className="text-white">{g.sportsCount}</strong>
                  </div>
                </div>
                <div className="text-[11px] text-zinc-400 border-t border-white/[0.07] pt-2">
                  Backtest 1A :{' '}
                  <strong className="text-emerald-400">
                    {g.avgBacktestWinRate !== null ? `${g.avgBacktestWinRate}%` : '—'}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
