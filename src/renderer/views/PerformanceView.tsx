import React, { useMemo, useState } from 'react';
import { BarChart3, Download, ShieldCheck } from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppSnapshot, ReliabilityGrade } from '../../shared/types';
import { formatEur, ReliabilityBadge } from '../components/Badges';

interface PerformanceViewProps {
  snapshot: AppSnapshot;
}

export const PerformanceView: React.FC<PerformanceViewProps> = ({ snapshot }) => {
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const stats = useMemo(() => {
    const trades = snapshot.closedTrades;
    const wins = trades.filter((t) => t.pnlEur > 0).length;
    const realizedMktPnl = trades.reduce((acc, t) => acc + t.pnlEur, 0);
    const mktWinRate = trades.length > 0 ? (wins / trades.length) * 100 : null;
    const avgPredMkt =
      trades.length > 0 ? trades.reduce((acc, t) => acc + t.predictedWinProb, 0) / trades.length : null;

    const settledBets = snapshot.sportsBets.filter((b) => b.status === 'WON' || b.status === 'LOST');
    const wonBets = settledBets.filter((b) => b.status === 'WON').length;
    const staked = settledBets.reduce((acc, b) => acc + b.stakeEur, 0);
    const sportsPnl = settledBets.reduce((acc, b) => acc + b.pnlEur, 0);
    const sportsRoi = staked > 0 ? (sportsPnl / staked) * 100 : null;
    const sportsWinRate = settledBets.length > 0 ? (wonBets / settledBets.length) * 100 : null;

    // Reliability distribution across current live recommendations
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
        avgBacktestWinRate: avgBt !== null ? Number(avgBt.toFixed(1)) : null,
      };
    });

    return {
      tradesCount: trades.length,
      realizedMktPnl,
      mktWinRate,
      avgPredMkt,
      settledBetsCount: settledBets.length,
      sportsPnl,
      sportsRoi,
      sportsWinRate,
      gradeBreakdown,
    };
  }, [snapshot]);

  async function handleExport() {
    const res = await window.oracleApi.exportReport();
    setExportMsg(res.message);
  }

  return (
    <div className="space-y-6 max-w-[1540px] mx-auto pb-8">
      <div className="panel-card p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#FF6B1A]" />
            Performance Réelle, Calibration &amp; Transparence des Modèles
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Suivi auditable des résultats réalisés face aux probabilités prédites par Oracle.
          </p>
        </div>
        <button
          onClick={handleExport}
          className="btn-solar px-5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> Exporter Rapport Complet (JSON)
        </button>
      </div>

      {exportMsg && (
        <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-4 py-2.5 text-xs text-emerald-200">
          {exportMsg}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
        <div className="panel-card p-4">
          <div className="text-xs text-slate-400">P&amp;L Bourse Réalisé ({stats.tradesCount} trades)</div>
          <div
            className={`text-xl font-bold mt-1.5 ${
              stats.realizedMktPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {stats.realizedMktPnl >= 0 ? '+' : ''}
            {formatEur(stats.realizedMktPnl)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Win Rate réalisé : {stats.mktWinRate !== null ? `${stats.mktWinRate.toFixed(1)}%` : 'En attente de clôtures'}
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="text-xs text-slate-400">Calibration Prob. Bourse</div>
          <div className="text-xl font-bold text-cyan-300 mt-1.5">
            {stats.avgPredMkt !== null ? `${stats.avgPredMkt.toFixed(1)}% prédit` : 'Calibré Bayésien'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Shrinkage Beta-Binomial actif contre le sur-apprentissage
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="text-xs text-slate-400">P&amp;L Paris Sportifs ({stats.settledBetsCount} réglés)</div>
          <div
            className={`text-xl font-bold mt-1.5 ${
              stats.sportsPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {stats.sportsPnl >= 0 ? '+' : ''}
            {formatEur(stats.sportsPnl)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            ROI Sport : {stats.sportsRoi !== null ? `${stats.sportsRoi.toFixed(1)}%` : 'Aucun ticket réglé'}
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="text-xs text-slate-400">Taux de réussite Sport Réalisé</div>
          <div className="text-xl font-bold text-amber-300 mt-1.5">
            {stats.sportsWinRate !== null ? `${stats.sportsWinRate.toFixed(1)}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Mises calculées au Quart-de-Kelly plafonné
          </div>
        </div>
      </div>

      {/* Equity History Chart */}
      <div className="panel-card p-5">
        <h3 className="text-sm font-bold text-white mb-3">Courbe d&apos;Équité Cumulée (Bourse + Bankroll Sport)</h3>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={snapshot.equityHistory}>
              <defs>
                <linearGradient id="totG" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis dataKey="label" stroke="#475569" fontSize={10} tickLine={false} />
              <YAxis stroke="#475569" fontSize={10} tickLine={false} domain={['auto', 'auto']} tickFormatter={(v) => `${v}€`} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B101B',
                  border: '1px solid rgba(16,185,129,0.35)',
                  borderRadius: '8px',
                  fontSize: '11px',
                }}
              />
              <Area type="monotone" dataKey="totalEquityEur" name="Capital Total" stroke="#FF6B1A" strokeWidth={2.5} fill="url(#totG)" />
              <Area type="monotone" dataKey="marketEquityEur" name="Capital Bourse" stroke="#10B981" strokeWidth={1.5} fill="none" />
              <Area type="monotone" dataKey="sportsBankrollEur" name="Bankroll Sport" stroke="#F59E0B" strokeWidth={1.5} fill="none" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Reliability Grade Transparency Table */}
      <div className="panel-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Répartition des Signaux Actuels par Niveau de Fiabilité (A+ à C)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 tabular-nums">
          {stats.gradeBreakdown.map((g) => (
            <div key={g.grade} className="rounded-xl bg-[#070B14] border border-slate-800 p-3.5 space-y-2">
              <ReliabilityBadge grade={g.grade} />
              <div className="text-xs text-slate-300">
                Bourse : <strong className="text-white">{g.marketsCount}</strong> actifs
              </div>
              <div className="text-xs text-slate-300">
                Sport : <strong className="text-white">{g.sportsCount}</strong> matchs
              </div>
              <div className="text-[11px] text-slate-400 border-t border-slate-800 pt-1.5">
                Backtest 1A moy. :{' '}
                <strong className="text-emerald-300">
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
