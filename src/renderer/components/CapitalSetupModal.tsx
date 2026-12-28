import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Target, Trophy, Wallet, X } from 'lucide-react';
import { AppSnapshot, RiskProfile } from '../../shared/types';
import oracleLogo from '../assets/oracle-o-orange.png';

interface CapitalSetupModalProps {
  snapshot: AppSnapshot;
  canClose: boolean;
  onClose: () => void;
  onCompleted: (updated: AppSnapshot) => void;
}

const RISK_OPTIONS: Array<{ key: RiskProfile; label: string; desc: string }> = [
  { key: 'PRUDENT', label: 'Prudent', desc: 'ETFs + réserve cash, 0% crypto' },
  { key: 'EQUILIBRE', label: 'Équilibré', desc: 'ETFs, Actions A/A+ & faible crypto' },
  { key: 'DYNAMIQUE', label: 'Dynamique', desc: 'Momentum actions & crypto encadrée' },
  { key: 'AGRESSIF', label: 'Agressif', desc: 'Forte croissance, Stop-Loss strict' },
];

export const CapitalSetupModal: React.FC<CapitalSetupModalProps> = ({
  snapshot,
  canClose,
  onClose,
  onCompleted,
}) => {
  const [marketBudget, setMarketBudget] = useState<string>(
    snapshot.config.budgetEur > 0 ? String(snapshot.config.budgetEur) : '1000'
  );
  const [marketTarget, setMarketTarget] = useState<string>(
    snapshot.config.targetEur > 0 ? String(snapshot.config.targetEur) : '1350'
  );
  const [sportsBankroll, setSportsBankroll] = useState<string>(
    snapshot.config.sportsBankrollEur > 0 ? String(snapshot.config.sportsBankrollEur) : '200'
  );
  const [sportsTarget, setSportsTarget] = useState<string>(
    snapshot.config.sportsTargetEur > 0 ? String(snapshot.config.sportsTargetEur) : '350'
  );
  const [horizonDays, setHorizonDays] = useState<number>(snapshot.config.horizonDays || 180);
  const [riskProfile, setRiskProfile] = useState<RiskProfile>(snapshot.config.riskProfile || 'EQUILIBRE');
  const [saving, setSaving] = useState(false);

  const mktNum = Math.max(0, Number(marketBudget) || 0);
  const spNum = Math.max(0, Number(sportsBankroll) || 0);
  const totalAvail = mktNum + spNum;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await window.oracleApi.completeOnboarding({
        marketBudgetEur: mktNum,
        marketTargetEur: Math.max(mktNum, Number(marketTarget) || mktNum),
        sportsBankrollEur: spNum,
        sportsTargetEur: Math.max(spNum, Number(sportsTarget) || spNum),
        horizonDays,
        riskProfile,
      });
      onCompleted(updated);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-3xl bg-[#0D0D11] border border-white/10 shadow-2xl overflow-hidden"
      >
        {/* REDSUN-inspired Solar Header */}
        <div className="relative px-7 pt-6 pb-5 border-b border-white/[0.07] flex items-center justify-between gap-4 bg-gradient-to-b from-orange-500/12 to-transparent">
          <div className="flex items-center gap-4">
            <img
              src={oracleLogo}
              alt="Oracle"
              className="w-12 h-12 object-contain drop-shadow-[0_0_16px_rgba(255,107,26,0.55)]"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold tracking-[0.2em] text-white">ORA</span>
                <span className="text-xs font-light tracking-[0.2em] text-zinc-400 -ml-1.5">CLE</span>
                <span className="text-xs font-extrabold tracking-[0.18em] text-[#FF8A3D]">EDGE</span>
                <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shadow-[0_0_8px_#FF6B1A] -mt-2" />
              </div>
              <h2 className="text-xl font-bold text-white mt-0.5">
                Définissez votre capital réel disponible
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Toutes les allocations Bourse, mises Kelly et gains des Combinés s&apos;ajustent à vos vrais montants.
              </p>
            </div>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 transition"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Bourse */}
            <div className="rounded-2xl bg-[#131318] border border-white/[0.07] p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-orange-400 uppercase tracking-wider">
                <Wallet className="w-4 h-4" /> Capital Bourse
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1.5">Budget disponible (€)</label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  required
                  value={marketBudget}
                  onChange={(e) => {
                    setMarketBudget(e.target.value);
                    const n = Number(e.target.value) || 0;
                    if (Number(marketTarget) <= n && n > 0) setMarketTarget(String(Math.round(n * 1.25)));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090C] border border-white/10 focus:border-orange-500 text-lg font-bold font-mono text-white focus:outline-none tabular-nums"
                />
                <div className="flex gap-1.5 mt-2">
                  {[200, 500, 1000, 3000, 10000].map((v) => (
                    <button
                      type="button"
                      key={v}
                      onClick={() => {
                        setMarketBudget(String(v));
                        setMarketTarget(String(Math.round(v * 1.3)));
                      }}
                      className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-orange-500/20 hover:text-orange-200 text-[11px] text-zinc-300 transition"
                    >
                      {v >= 1000 ? `${v / 1000}k€` : `${v}€`}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1.5">Objectif Bourse (€)</label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={marketTarget}
                  onChange={(e) => setMarketTarget(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090C] border border-emerald-500/30 focus:border-emerald-400 text-base font-bold font-mono text-emerald-300 focus:outline-none tabular-nums"
                />
              </div>
            </div>

            {/* Sports */}
            <div className="rounded-2xl bg-[#131318] border border-white/[0.07] p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-orange-400 uppercase tracking-wider">
                <Trophy className="w-4 h-4" /> Bankroll Paris Sportifs
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1.5">Budget disponible (€)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  required
                  value={sportsBankroll}
                  onChange={(e) => {
                    setSportsBankroll(e.target.value);
                    const n = Number(e.target.value) || 0;
                    if (Number(sportsTarget) <= n && n > 0) setSportsTarget(String(Math.round(n * 1.5)));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090C] border border-white/10 focus:border-orange-500 text-lg font-bold font-mono text-white focus:outline-none tabular-nums"
                />
                <div className="flex gap-1.5 mt-2">
                  {[50, 100, 250, 500, 1000].map((v) => (
                    <button
                      type="button"
                      key={v}
                      onClick={() => {
                        setSportsBankroll(String(v));
                        setSportsTarget(String(Math.round(v * 1.5)));
                      }}
                      className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-orange-500/20 hover:text-orange-200 text-[11px] text-zinc-300 transition"
                    >
                      {v}€
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1.5">Objectif Bankroll Sport (€)</label>
                <input
                  type="number"
                  min={0}
                  step={20}
                  value={sportsTarget}
                  onChange={(e) => setSportsTarget(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090C] border border-orange-500/30 focus:border-orange-400 text-base font-bold font-mono text-orange-300 focus:outline-none tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Risk & Horizon */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-300 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-orange-400" /> Profil de risque &amp; Horizon
              </span>
              <div className="flex items-center gap-1.5">
                {[
                  { d: 60, l: '2 mois' },
                  { d: 180, l: '6 mois' },
                  { d: 365, l: '1 an' },
                  { d: 730, l: '2 ans' },
                ].map((h) => (
                  <button
                    type="button"
                    key={h.d}
                    onClick={() => setHorizonDays(h.d)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                      horizonDays === h.d
                        ? 'bg-orange-500/25 text-orange-200 border border-orange-500/45'
                        : 'bg-white/[0.04] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {h.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {RISK_OPTIONS.map((r) => (
                <button
                  type="button"
                  key={r.key}
                  onClick={() => setRiskProfile(r.key)}
                  className={`p-3 rounded-xl border text-left transition ${
                    riskProfile === r.key
                      ? 'bg-orange-500/15 border-orange-500/55 text-white'
                      : 'bg-[#131318] border-white/[0.06] text-zinc-400 hover:border-white/15'
                  }`}
                >
                  <div className="text-xs font-bold">{r.label}</div>
                  <div className="text-[10px] opacity-75 mt-0.5 leading-snug">{r.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Total engagé : <strong className="text-white font-mono">{totalAvail.toLocaleString('fr-FR')} €</strong>
              </span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="btn-solar px-6 py-2.5 rounded-full font-bold text-xs flex items-center gap-2"
            >
              {saving ? 'Enregistrement...' : 'Valider & Lancer Oracle Edge'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
