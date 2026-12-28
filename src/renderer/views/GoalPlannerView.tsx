import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Play,
  Sliders,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppSnapshot,
  GoalMode,
  GoalPlanInput,
  GoalPlanResult,
  RiskProfile,
} from '../../shared/types';
import { formatEur, ReliabilityBadge, VerdictBadge } from '../components/Badges';

interface GoalPlannerViewProps {
  snapshot: AppSnapshot;
  onSnapshotChange: (s: AppSnapshot) => void;
  onNavigate: (tab: string) => void;
}

const PROFILES: Array<{ key: RiskProfile; label: string; desc: string }> = [
  { key: 'PRUDENT', label: 'Prudent', desc: 'ETFs majeurs + Cash, 0% Crypto' },
  { key: 'EQUILIBRE', label: 'Équilibré', desc: 'ETFs + Actions A/A+ + faible Crypto' },
  { key: 'DYNAMIQUE', label: 'Dynamique', desc: 'Actions Momentum + Crypto plafonnée' },
  { key: 'AGRESSIF', label: 'Agressif', desc: 'Forte volatilité + Stop-Loss strict' },
];

const MODES: Array<{ key: GoalMode; label: string }> = [
  { key: 'BOURSE', label: 'Bourse uniquement' },
  { key: 'HYBRIDE', label: 'Hybride (Bourse + Sport)' },
  { key: 'SPORT', label: 'Bankroll Paris Sportifs' },
];

export const GoalPlannerView: React.FC<GoalPlannerViewProps> = ({
  snapshot,
  onSnapshotChange,
  onNavigate,
}) => {
  const [budgetEur, setBudgetEur] = useState(snapshot.config.budgetEur || 1000);
  const [targetEur, setTargetEur] = useState(snapshot.config.targetEur || 1350);
  const [horizonDays, setHorizonDays] = useState(snapshot.config.horizonDays || 180);
  const [riskProfile, setRiskProfile] = useState<RiskProfile>(snapshot.config.riskProfile || 'EQUILIBRE');
  const [mode, setMode] = useState<GoalMode>('HYBRIDE');

  useEffect(() => {
    if (snapshot.config.budgetEur > 0) setBudgetEur(snapshot.config.budgetEur);
    if (snapshot.config.targetEur > 0) setTargetEur(snapshot.config.targetEur);
    if (snapshot.config.horizonDays > 0) setHorizonDays(snapshot.config.horizonDays);
    if (snapshot.config.riskProfile) setRiskProfile(snapshot.config.riskProfile);
  }, [
    snapshot.config.budgetEur,
    snapshot.config.targetEur,
    snapshot.config.horizonDays,
    snapshot.config.riskProfile,
  ]);
  const [plan, setPlan] = useState<GoalPlanResult | null>(null);
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const input: GoalPlanInput = {
      budgetEur: Math.max(50, Number(budgetEur) || 500),
      targetEur: Math.max(60, Number(targetEur) || 650),
      horizonDays: Math.max(7, Number(horizonDays) || 90),
      riskProfile,
      mode,
    };
    window.oracleApi.computeGoalPlan(input).then((res) => {
      if (active) setPlan(res);
    });
    return () => {
      active = false;
    };
  }, [budgetEur, targetEur, horizonDays, riskProfile, mode, snapshot.markets.length, snapshot.sports.length]);

  async function handleApply(deployPaperNow: boolean) {
    if (!plan) return;
    setApplying(true);
    setFeedback(null);
    try {
      const updated = await window.oracleApi.applyGoalPlan(plan.input, deployPaperNow);
      onSnapshotChange(updated);
      setFeedback(
        deployPaperNow
          ? 'Plan déployé sur le portefeuille Simulation (Paper Trading) avec Stop-Loss ATR et objectif enregistré !'
          : 'Objectif & paramètres enregistrés dans AutoPilot.'
      );
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-6 max-w-[1540px] mx-auto pb-8">
      {/* Interactive Configuration Panel */}
      <div className="panel-card-highlight p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#FF6B1A]" />
              Planificateur Budget &amp; Objectif — Moteur Monte Carlo (2 000 Simulations)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Sélectionnez votre budget, votre objectif et votre délai : Oracle construit l&apos;allocation optimale et évalue la probabilité statistique d&apos;atteindre la cible.
            </p>
          </div>
          {plan && <VerdictBadge verdict={plan.verdict} />}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3.5">
            <label className="text-xs text-slate-400 block mb-1.5">Budget initial dédié (€)</label>
            <input
              type="number"
              min={50}
              step={100}
              value={budgetEur}
              onChange={(e) => setBudgetEur(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-700 text-lg font-bold font-mono text-white tabular-nums"
            />
            <div className="flex gap-1.5 mt-2">
              {[500, 1000, 5000, 10000, 25000].map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    setBudgetEur(v);
                    if (targetEur <= v) setTargetEur(Math.round(v * 1.25));
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-300"
                >
                  {v >= 1000 ? `${v / 1000}k€` : `${v}€`}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3.5">
            <label className="text-xs text-slate-400 block mb-1.5">Objectif à atteindre (€)</label>
            <input
              type="number"
              min={budgetEur + 10}
              step={100}
              value={targetEur}
              onChange={(e) => setTargetEur(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#0D1424] border border-emerald-500/40 text-lg font-bold font-mono text-emerald-300 tabular-nums"
            />
            <div className="flex gap-1.5 mt-2">
              {[1.15, 1.3, 1.5, 2.0].map((mult) => (
                <button
                  key={mult}
                  onClick={() => setTargetEur(Math.round(budgetEur * mult))}
                  className="px-2 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-emerald-300"
                >
                  +{Math.round((mult - 1) * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3.5">
            <label className="text-xs text-slate-400 flex items-center justify-between mb-1.5">
              <span>Horizon souhaité</span>
              <span className="font-mono font-bold text-cyan-300">
                {horizonDays} jours (~{(horizonDays / 30).toFixed(1)} mois)
              </span>
            </label>
            <input
              type="range"
              min={30}
              max={1095}
              step={15}
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
              className="w-full accent-cyan-400 mt-2"
            />
            <div className="flex gap-1.5 mt-2.5">
              {[
                { d: 30, l: '1m' },
                { d: 90, l: '3m' },
                { d: 180, l: '6m' },
                { d: 365, l: '1 an' },
                { d: 730, l: '2 ans' },
              ].map((h) => (
                <button
                  key={h.d}
                  onClick={() => setHorizonDays(h.d)}
                  className={`px-2 py-0.5 rounded text-[10px] ${
                    horizonDays === h.d
                      ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-500/40'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {h.l}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mode & Risk Profile Selectors */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <div className="text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-cyan-400" /> Profil de risque
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PROFILES.map((p) => (
                <button
                  key={p.key}
                  onClick={() => setRiskProfile(p.key)}
                  className={`p-2.5 rounded-lg border text-left transition ${
                    riskProfile === p.key
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-white'
                      : 'bg-[#070B14] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-bold">{p.label}</div>
                  <div className="text-[10px] opacity-75 mt-0.5 leading-snug">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-emerald-400" /> Stratégie d&apos;allocation
            </div>
            <div className="grid grid-cols-3 gap-2">
              {MODES.map((m) => (
                <button
                  key={m.key}
                  onClick={() => setMode(m.key)}
                  className={`p-3 rounded-lg border text-xs font-bold transition ${
                    mode === m.key
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-[#070B14] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Feasibility Analysis + Monte Carlo Chart */}
      {plan && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Left Feasibility Summary */}
            <div className="panel-card p-5 xl:col-span-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">{plan.verdictTitle}</h3>
                  <VerdictBadge verdict={plan.verdict} />
                </div>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">{plan.verdictExplanation}</p>

                <div className="grid grid-cols-2 gap-2.5 mt-4 tabular-nums">
                  <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Proba. d&apos;atteindre l&apos;objectif</div>
                    <div
                      className={`text-xl font-bold mt-0.5 ${
                        plan.probabilityToReachTarget >= 55
                          ? 'text-emerald-400'
                          : plan.probabilityToReachTarget >= 25
                            ? 'text-cyan-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {plan.probabilityToReachTarget}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Risque de perte en capital</div>
                    <div className="text-xl font-bold text-amber-300 mt-0.5">{plan.probabilityOfLoss}%</div>
                  </div>
                  <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Gain requis / CAGR</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      +{plan.requiredGainPct}% ({plan.requiredAnnualizedCagrPct}%/an)
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Drawdown médian / Horizon conseillé</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      -{plan.expectedMaxDrawdownPct}% • ~{Math.max(1, Math.round(plan.recommendedHorizonDays / 30))} mois
                    </div>
                  </div>
                </div>

                {plan.verdict !== 'ATTEIGNABLE' && (
                  <button
                    onClick={() => setHorizonDays(Math.min(1095, plan.recommendedHorizonDays))}
                    className="mt-3 w-full py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-xs font-semibold hover:bg-cyan-500/25 transition"
                  >
                    Ajuster automatiquement à l&apos;horizon réaliste (~{Math.round(plan.recommendedHorizonDays / 30)} mois)
                  </button>
                )}
              </div>

              <div className="space-y-1.5 text-[11px] text-amber-300/90 border-t border-slate-800 pt-3">
                {plan.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Monte Carlo Fan Chart */}
            <div className="panel-card p-5 xl:col-span-7 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Cône de Projection Monte Carlo (P10 Pessimiste / P50 Médian / P90 Optimiste)
                  </h3>
                  <p className="text-xs text-slate-400 tabular-nums">
                    Issue estimée à J{plan.input.horizonDays} : P10{' '}
                    <strong className="text-rose-300">{formatEur(plan.expectedP10EndValue)}</strong> • Médian{' '}
                    <strong className="text-cyan-300">{formatEur(plan.expectedMedianEndValue)}</strong> • P90{' '}
                    <strong className="text-emerald-300">{formatEur(plan.expectedP90EndValue)}</strong>
                  </p>
                </div>
              </div>

              <div className="h-64 w-full flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={plan.simulationCurve}>
                    <defs>
                      <linearGradient id="p90Grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="p50Grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#FF6B1A" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#FF6B1A" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" stroke="#475569" fontSize={10} tickLine={false} />
                    <YAxis
                      stroke="#475569"
                      fontSize={10}
                      tickLine={false}
                      tickFormatter={(v) => `${v}€`}
                      width={60}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B101B',
                        border: '1px solid rgba(56,189,248,0.3)',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <ReferenceLine
                      y={plan.input.targetEur}
                      stroke="#10B981"
                      strokeDasharray="5 5"
                      label={{ value: `Objectif ${plan.input.targetEur}€`, fill: '#34D399', fontSize: 11, position: 'insideTopRight' }}
                    />
                    <Area type="monotone" dataKey="p90" name="Optimiste (P90)" stroke="#10B981" strokeWidth={1.5} fill="url(#p90Grad)" />
                    <Area type="monotone" dataKey="p50" name="Médian (P50)" stroke="#FF6B1A" strokeWidth={2.5} fill="url(#p50Grad)" />
                    <Area type="monotone" dataKey="p10" name="Pessimiste (P10)" stroke="#F43F5E" strokeWidth={1.5} fill="none" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Optimal Allocation Table + Action Buttons */}
          <div className="panel-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  Plan d&apos;Investissement Recommandé ({formatEur(plan.input.budgetEur)} répartis)
                </h3>
                <p className="text-xs text-slate-400">
                  Pondération par parité de volatilité × Score quantitatif × Indice de fiabilité
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  disabled={applying}
                  onClick={() => handleApply(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition"
                >
                  Enregistrer l&apos;objectif seul
                </button>
                <button
                  disabled={applying}
                  onClick={() => handleApply(true)}
                  className="btn-solar px-5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" /> Appliquer &amp; Déployer en Paper Trading
                </button>
              </div>
            </div>

            {feedback && (
              <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> {feedback}
                </span>
                <button
                  onClick={() => onNavigate('autopilot')}
                  className="underline font-bold hover:text-white"
                >
                  Voir dans AutoPilot →
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Poche / Actif</th>
                    <th className="py-2 px-3">Poids</th>
                    <th className="py-2 px-3">Montant (€)</th>
                    <th className="py-2 px-3">Fiabilité</th>
                    <th className="py-2 px-3">Prob. Réussite</th>
                    <th className="py-2 px-3">SL / TP</th>
                    <th className="py-2 pl-3">Justification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 tabular-nums">
                  {plan.allocations.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-900/50">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-white">{a.label}</div>
                        <div className="text-[10px] text-slate-500">{a.category}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-cyan-300">{a.weightPct}%</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-white">{formatEur(a.amountEur)}</td>
                      <td className="py-2.5 px-3">
                        <ReliabilityBadge grade={a.reliabilityGrade} compact />
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-emerald-400">{a.estimatedWinProb}%</td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-300">
                        {a.stopLossPct ? `-${a.stopLossPct}%` : '—'} / {a.takeProfitPct ? `+${a.takeProfitPct}%` : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-[11px] text-slate-400 max-w-md">{a.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Actionable Checklist */}
            <div className="rounded-xl bg-[#070B14] border border-slate-800/80 p-3.5 space-y-1.5">
              <div className="text-xs font-bold text-cyan-300">Feuille de route recommandée :</div>
              {plan.actionSteps.map((st, i) => (
                <div key={i} className="text-xs text-slate-300">
                  {st}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
