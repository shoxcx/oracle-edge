import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Compass,
  HelpCircle,
  Moon,
  Percent,
  Scale,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppSnapshot } from '../../shared/types';
import {
  buildEveningBettingPlan,
  computeCompoundProjection,
  computeHedgePlan,
  computeScalingPlan,
  scanArbitrageOpportunities,
} from '../../engine/gainTools';
import { GoalPlannerView } from './GoalPlannerView';
import { formatEur, SPORT_META } from '../components/Badges';

interface MaximizerViewProps {
  snapshot: AppSnapshot;
  onSnapshotChange: (s: AppSnapshot) => void;
  onNavigate: (tab: string) => void;
}

type MaxTab = 'EVENING_HEDGE' | 'COMPOUND_SCALING' | 'MONTE_CARLO';

export const MaximizerView: React.FC<MaximizerViewProps> = ({
  snapshot,
  onSnapshotChange,
  onNavigate,
}) => {
  const [tab, setTab] = useState<MaxTab>('EVENING_HEDGE');

  // Evening Plan state
  const [sessionBudget, setSessionBudget] = useState(
    Math.max(20, Math.min(200, Math.round((snapshot.sportsCashEur || 100) * 0.25)))
  );
  const [eveningRisk, setEveningRisk] = useState<'PRUDENT' | 'EQUILIBRE' | 'OFFENSIF'>('EQUILIBRE');
  const [tonightOnly, setTonightOnly] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Secure-last-match Calculator state
  const [origStake, setOrigStake] = useState('25');
  const [origOdds, setOrigOdds] = useState('5.50');
  const [counterOdds, setCounterOdds] = useState('2.25');
  const [hedgeMode, setHedgeMode] = useState<'EQUAL_PROFIT' | 'RISK_FREE'>('EQUAL_PROFIT');

  // Savings / Compound state
  const [dcaInitial, setDcaInitial] = useState(Math.max(100, snapshot.config.budgetEur || 1000));
  const [dcaMonthly, setDcaMonthly] = useState(150);
  const [dcaYears, setDcaYears] = useState(3);

  // Bourse 3-Step Profit Plan state
  const topBuyMarkets = useMemo(
    () =>
      snapshot.markets
        .filter((m) => m.action === 'STRONG_BUY' || m.action === 'BUY')
        .concat(snapshot.markets.slice(0, 5))
        .filter((m, idx, arr) => arr.findIndex((x) => x.symbol === m.symbol) === idx)
        .slice(0, 10),
    [snapshot.markets]
  );
  const [scalingSymbol, setScalingSymbol] = useState(topBuyMarkets[0]?.symbol || '');
  const [scalingInvest, setScalingInvest] = useState(500);

  const eveningPlan = useMemo(
    () =>
      buildEveningBettingPlan(
        sessionBudget,
        eveningRisk,
        snapshot.sports,
        snapshot.parlayProposals,
        tonightOnly
      ),
    [sessionBudget, eveningRisk, snapshot.sports, snapshot.parlayProposals, tonightOnly]
  );

  const hedgeResult = useMemo(
    () => computeHedgePlan(Number(origStake), Number(origOdds), Number(counterOdds), hedgeMode),
    [origStake, origOdds, counterOdds, hedgeMode]
  );

  const arbList = useMemo(() => scanArbitrageOpportunities(snapshot.sports), [snapshot.sports]);

  const compoundData = useMemo(
    () => computeCompoundProjection(dcaInitial, dcaMonthly, dcaYears),
    [dcaInitial, dcaMonthly, dcaYears]
  );

  const selectedScaleAsset = useMemo(
    () => topBuyMarkets.find((m) => m.symbol === scalingSymbol) || topBuyMarkets[0] || null,
    [topBuyMarkets, scalingSymbol]
  );

  const scalingPlan = useMemo(
    () => (selectedScaleAsset ? computeScalingPlan(selectedScaleAsset, scalingInvest) : null),
    [selectedScaleAsset, scalingInvest]
  );

  async function handleFollowEveningItem(item: (typeof eveningPlan.items)[0]) {
    if (item.kind === 'COMBINE' && item.parlayId) {
      const res = await window.oracleApi.placeParlayBet(item.parlayId, item.stakeEur);
      onSnapshotChange(res.snapshot);
      setFeedback({ ok: res.ok, msg: res.message });
    } else if (item.kind === 'SINGLE' && item.fixtureId && item.pickId) {
      const res = await window.oracleApi.placeSportsBet(item.fixtureId, item.pickId, item.stakeEur);
      onSnapshotChange(res.snapshot);
      setFeedback({ ok: res.ok, msg: res.message });
    }
  }

  return (
    <div className="space-y-6 max-w-[1520px] mx-auto pb-10">
      {/* Clean Top Pill Navigation */}
      <div className="panel-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { key: 'EVENING_HEDGE' as MaxTab, label: 'Outils Paris Sportifs (Plan du soir & Sécurisation)', icon: ShieldCheck },
            { key: 'COMPOUND_SCALING' as MaxTab, label: 'Outils Bourse (Simulation & Vente en 3 étapes)', icon: TrendingUp },
            { key: 'MONTE_CARLO' as MaxTab, label: 'Simulateur d’Objectif (€)', icon: Compass },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 border transition ${
                  active
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:border-orange-500/40'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#FF6B1A]' : 'text-orange-400'}`} />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl px-5 py-3 text-xs font-semibold flex items-center justify-between border ${
            feedback.ok
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="text-base opacity-70 hover:opacity-100">×</button>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: SPORTS TOOLS — PLAIN FRENCH, ZERO CONFUSING JARGON           */}
      {/* =================================================================== */}
      {tab === 'EVENING_HEDGE' && (
        <div className="space-y-6">
          {/* Tool 1: Automatic Tonight Betting Plan */}
          <div className="panel-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#FF6B1A]" />
                  Répartir son Budget Paris du Soir (Sans tout jouer sur un seul ticket)
                </h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Entre la somme que tu veux jouer ce soir : l&apos;IA la découpe automatiquement en 1 combiné prudent + 2 paris simples solides, et garde une petite réserve.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => setTonightOnly((v) => !v)}
                  className={`px-3.5 py-2 rounded-full text-xs font-bold border flex items-center gap-1.5 transition ${
                    tonightOnly
                      ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                      : 'bg-white/[0.04] text-zinc-300 border-white/10'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" /> Matchs de ce soir
                </button>
                <div className="flex items-center gap-2 bg-[#191B24] border border-white/10 rounded-full px-3.5 py-1.5">
                  <span className="text-xs text-zinc-400">Budget ce soir :</span>
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={sessionBudget}
                    onChange={(e) => setSessionBudget(Math.max(10, Number(e.target.value) || 20))}
                    className="w-16 bg-transparent text-sm font-extrabold font-mono text-white focus:outline-none text-right"
                  />
                  <span className="text-xs font-bold text-orange-300">€</span>
                </div>
                <select
                  value={eveningRisk}
                  onChange={(e) => setEveningRisk(e.target.value as any)}
                  className="px-3.5 py-2 rounded-full bg-[#191B24] border border-white/10 text-xs font-bold text-white"
                >
                  <option value="PRUDENT">Prudent</option>
                  <option value="EQUILIBRE">Équilibré</option>
                  <option value="OFFENSIF">Offensif</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
              <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4">
                <div className="text-xs text-zinc-400">Total Misé</div>
                <div className="text-xl font-extrabold text-white mt-1">
                  {formatEur(eveningPlan.allocatedEur)}
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">Mis de côté : {formatEur(eveningPlan.reserveEur)}</div>
              </div>
              <div className="rounded-2xl bg-[#191B24] border border-emerald-500/30 p-4">
                <div className="text-xs text-zinc-400">Chance de gagner au moins 1 ticket</div>
                <div className="text-xl font-extrabold text-emerald-400 mt-1">{eveningPlan.probAnyWinPct}%</div>
                <div className="text-xs text-zinc-400 mt-0.5">Sur {eveningPlan.items.length} tickets séparés</div>
              </div>
              <div className="rounded-2xl bg-[#191B24] border border-orange-500/30 p-4">
                <div className="text-xs text-zinc-400">Si tous les tickets passent</div>
                <div className="text-xl font-extrabold text-[#FF8A3D] mt-1">
                  {formatEur(eveningPlan.maxPotentialPayoutEur)}
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">Gain total brut</div>
              </div>
              <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4">
                <div className="text-xs text-zinc-400">Retour Moyen Estimé</div>
                <div className="text-xl font-extrabold text-white mt-1">
                  {formatEur(eveningPlan.expectedReturnEur)}
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">Moyenne statistique</div>
              </div>
            </div>

            {eveningPlan.items.length === 0 ? (
              <div className="rounded-2xl bg-[#191B24] p-6 text-center text-sm text-zinc-400">
                Pas assez de matchs programmés ce soir. Clique sur « Matchs de ce soir » pour inclure les matchs de demain.
              </div>
            ) : (
              <div className="space-y-3">
                {eveningPlan.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            item.kind === 'COMBINE'
                              ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                              : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                          }`}
                        >
                          {item.kind === 'COMBINE' ? 'COMBINÉ SAFE' : 'PARI SIMPLE'}
                        </span>
                        {item.sport && <span>{SPORT_META[item.sport].emoji}</span>}
                        <span className="text-sm font-bold text-white">{item.title}</span>
                      </div>
                      <div className="text-xs text-zinc-400">{item.subtitle}</div>
                      <div className="text-xs text-zinc-300">{item.rationale}</div>
                    </div>

                    <div className="flex items-center gap-5 shrink-0 tabular-nums">
                      <div className="text-right">
                        <div className="text-xs text-zinc-400">Cote / Chances</div>
                        <div className="text-base font-extrabold font-mono text-[#FF8A3D]">
                          @{item.odds.toFixed(2)}{' '}
                          <span className="text-emerald-400 text-xs font-sans">({item.winProbPct}%)</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-zinc-400">Mise → Gain</div>
                        <div className="text-sm font-extrabold text-white">
                          {formatEur(item.stakeEur)} →{' '}
                          <span className="text-emerald-400">{formatEur(item.potentialPayoutEur)}</span>
                        </div>
                      </div>
                      <button
                        onClick={() => handleFollowEveningItem(item)}
                        className="btn-solar px-4 py-2 rounded-full text-xs font-bold"
                      >
                        Noter ce pari
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tool 2 & Tool 3 Side-by-Side — COMPLETELY CLARIFIED IN PLAIN FRENCH */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Tool 2: Secure a live combiné when only 1 match remains */}
            <div className="panel-card p-6 space-y-5">
              <div className="space-y-2">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  Sécuriser un Combiné (Gagner à coup sûr sur le dernier match)
                </h3>
                <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 text-xs text-zinc-300 leading-relaxed flex gap-2">
                  <HelpCircle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Exemple concret :</strong> tu as joué 25 € sur un combiné à cote 5.50 (gain prévu 137,50 €). Tous tes matchs sont passés sauf le dernier ! Au lieu d&apos;accepter un Cashout trop bas, parie sur l&apos;équipe d&apos;en face pour <strong className="text-emerald-300">encaisser un bénéfice garanti</strong>, quel que soit le gagnant.
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#191B24] border border-white/[0.08] p-3">
                  <label className="text-[11px] text-zinc-400 block mb-1">Ta mise de départ (€)</label>
                  <input
                    type="number"
                    min={1}
                    value={origStake}
                    onChange={(e) => setOrigStake(e.target.value)}
                    className="w-full bg-transparent text-base font-bold font-mono text-white focus:outline-none"
                  />
                </div>
                <div className="rounded-xl bg-[#191B24] border border-white/[0.08] p-3">
                  <label className="text-[11px] text-zinc-400 block mb-1">Cote de ton ticket</label>
                  <input
                    type="number"
                    step={0.1}
                    min={1.1}
                    value={origOdds}
                    onChange={(e) => setOrigOdds(e.target.value)}
                    className="w-full bg-transparent text-base font-bold font-mono text-[#FF8A3D] focus:outline-none"
                  />
                  <div className="text-[10px] text-zinc-500 mt-0.5">
                    Gain prévu : {formatEur(hedgeResult.potentialGrossWinEur)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#191B24] border border-white/[0.08] p-3">
                  <label className="text-[11px] text-zinc-400 block mb-1">Cote de l&apos;adversaire</label>
                  <input
                    type="number"
                    step={0.05}
                    min={1.05}
                    value={counterOdds}
                    onChange={(e) => setCounterOdds(e.target.value)}
                    className="w-full bg-transparent text-base font-bold font-mono text-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setHedgeMode('EQUAL_PROFIT')}
                  className={`flex-1 py-2.5 px-3 rounded-full text-xs font-bold border transition ${
                    hedgeMode === 'EQUAL_PROFIT'
                      ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                      : 'bg-[#191B24] text-zinc-300 border-white/10'
                  }`}
                >
                  Gagner pareil dans les 2 cas
                </button>
                <button
                  onClick={() => setHedgeMode('RISK_FREE')}
                  className={`flex-1 py-2.5 px-3 rounded-full text-xs font-bold border transition ${
                    hedgeMode === 'RISK_FREE'
                      ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                      : 'bg-[#191B24] text-zinc-300 border-white/10'
                  }`}
                >
                  0 € perdu si ça rate (Remboursé)
                </button>
              </div>

              <div
                className={`rounded-2xl p-4 border space-y-3 tabular-nums ${
                  hedgeResult.isProfitable || hedgeMode === 'RISK_FREE'
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-rose-500/10 border-rose-500/35'
                }`}
              >
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div>
                    <div className="text-[11px] text-zinc-400">1. À miser en face</div>
                    <div className="text-lg font-extrabold text-white">{formatEur(hedgeResult.hedgeStakeEur)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400">2. Si ton ticket gagne</div>
                    <div className="text-lg font-extrabold text-emerald-400">
                      {hedgeResult.profitIfOriginalWinsEur >= 0 ? '+' : ''}
                      {formatEur(hedgeResult.profitIfOriginalWinsEur)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400">3. Si l&apos;adversaire gagne</div>
                    <div className="text-lg font-extrabold text-emerald-400">
                      {hedgeResult.profitIfCounterWinsEur >= 0 ? '+' : ''}
                      {formatEur(hedgeResult.profitIfCounterWinsEur)}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-zinc-200 leading-relaxed pt-2 border-t border-white/10">
                  {hedgeResult.summary}
                </p>
              </div>
            </div>

            {/* Tool 3: Lowest Bookmaker Commission / Best Payout Matches */}
            <div className="panel-card p-6 space-y-4">
              <div className="space-y-2">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Scale className="w-5 h-5 text-[#FF6B1A]" />
                  Matchs les Moins Taxés par les Bookmakers
                </h3>
                <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 text-xs text-zinc-300 leading-relaxed flex gap-2">
                  <HelpCircle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Pourquoi regarder ça ?</strong> Sur chaque match, les sites de paris prennent une commission cachée (souvent 5% à 10%). Voici les matchs du jour où leur commission est <strong className="text-emerald-300">la plus basse possible</strong> (= les cotes qui paient le mieux). Si ça tombe à 0%, c&apos;est un gain garanti !
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {arbList.map((a) => {
                  const commissionPct = Math.max(0, Number((-a.marginPct).toFixed(2)));
                  const isVeryFair = commissionPct <= 4.5;
                  return (
                    <div
                      key={a.id}
                      className={`rounded-2xl p-3.5 border text-xs tabular-nums ${
                        a.isSurebet
                          ? 'bg-emerald-500/15 border-emerald-400/50'
                          : 'bg-[#191B24] border-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">
                          {SPORT_META[a.sport].emoji} {a.matchLabel}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                            a.isSurebet
                              ? 'bg-emerald-500 text-black'
                              : isVeryFair
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                                : 'bg-white/[0.07] text-zinc-300'
                          }`}
                        >
                          {a.isSurebet
                            ? `💰 GAIN GARANTI +${a.marginPct}%`
                            : `Commission site : ${commissionPct}% ${isVeryFair ? '(Très faible)' : ''}`}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl bg-black/40 px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-zinc-300 truncate">{a.outcomeA.label}</span>
                          <strong className="font-mono text-[#FF8A3D] shrink-0">@{a.outcomeA.odds.toFixed(2)}</strong>
                        </div>
                        <div className="rounded-xl bg-black/40 px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-zinc-300 truncate">{a.outcomeB.label}</span>
                          <strong className="font-mono text-[#FF8A3D] shrink-0">@{a.outcomeB.odds.toFixed(2)}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: BOURSE TOOLS — SAVINGS SIMULATOR + 3-STEP PROFIT PLAN        */}
      {/* =================================================================== */}
      {tab === 'COMPOUND_SCALING' && (
        <div className="space-y-6">
          {/* Compound Interest + Monthly Savings Simulator */}
          <div className="panel-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Percent className="w-5 h-5 text-[#FF6B1A]" />
                  Simulateur d&apos;Épargne Bourse (Effet Boule de Neige)
                </h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Combien peux-tu accumuler si tu pars d&apos;une somme de départ et que tu rajoutes un peu chaque mois en réinvestissant tes gains ?
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-xl bg-[#191B24] border border-white/10 px-3.5 py-2 flex items-center gap-2">
                  <span className="text-xs text-zinc-400">Au départ :</span>
                  <input
                    type="number"
                    step={100}
                    value={dcaInitial}
                    onChange={(e) => setDcaInitial(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 bg-transparent text-sm font-bold font-mono text-white text-right focus:outline-none"
                  />
                  <span className="text-xs text-orange-300">€</span>
                </div>
                <div className="rounded-xl bg-[#191B24] border border-white/10 px-3.5 py-2 flex items-center gap-2">
                  <span className="text-xs text-zinc-400">+ Chaque mois :</span>
                  <input
                    type="number"
                    step={25}
                    value={dcaMonthly}
                    onChange={(e) => setDcaMonthly(Math.max(0, Number(e.target.value) || 0))}
                    className="w-16 bg-transparent text-sm font-bold font-mono text-emerald-300 text-right focus:outline-none"
                  />
                  <span className="text-xs text-emerald-300">€</span>
                </div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 5].map((y) => (
                    <button
                      key={y}
                      onClick={() => setDcaYears(y)}
                      className={`px-3 py-2 rounded-full text-xs font-bold ${
                        dcaYears === y ? 'bg-[#FF6B1A] text-white' : 'bg-[#191B24] text-zinc-300'
                      }`}
                    >
                      {y} an{y > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {compoundData.length > 0 && (() => {
              const last = compoundData[compoundData.length - 1];
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
                  <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4">
                    <div className="text-xs text-zinc-400">Argent mis de ta poche</div>
                    <div className="text-xl font-extrabold text-zinc-200 mt-1">{formatEur(last.investedEur)}</div>
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4">
                    <div className="text-xs text-zinc-400">Prudent (+7%/an, ETFs)</div>
                    <div className="text-xl font-extrabold text-sky-300 mt-1">{formatEur(last.prudentEur)}</div>
                    <div className="text-xs text-emerald-400">+{formatEur(last.prudentEur - last.investedEur)} de gains</div>
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-orange-500/35 p-4">
                    <div className="text-xs text-zinc-400">Équilibré (+12%/an, Actions)</div>
                    <div className="text-xl font-extrabold text-[#FF8A3D] mt-1">{formatEur(last.balancedEur)}</div>
                    <div className="text-xs text-emerald-400">+{formatEur(last.balancedEur - last.investedEur)} de gains</div>
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-emerald-500/35 p-4">
                    <div className="text-xs text-zinc-400">Dynamique (+18%/an, Tech/Crypto)</div>
                    <div className="text-xl font-extrabold text-emerald-400 mt-1">{formatEur(last.dynamicEur)}</div>
                    <div className="text-xs text-emerald-400">+{formatEur(last.dynamicEur - last.investedEur)} de gains</div>
                  </div>
                </div>
              );
            })()}

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={compoundData}>
                  <defs>
                    <linearGradient id="dynG" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="balG" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF6B1A" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#FF6B1A" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" stroke="#71717A" fontSize={11} tickLine={false} />
                  <YAxis stroke="#71717A" fontSize={11} tickLine={false} tickFormatter={(v) => `${v}€`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#12131A',
                      border: '1px solid rgba(255,107,26,0.35)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area type="monotone" dataKey="dynamicEur" name="Dynamique (+18%/an)" stroke="#10B981" strokeWidth={2.5} fill="url(#dynG)" />
                  <Area type="monotone" dataKey="balancedEur" name="Équilibré (+12%/an)" stroke="#FF6B1A" strokeWidth={2.5} fill="url(#balG)" />
                  <Area type="monotone" dataKey="prudentEur" name="Prudent (+7%/an)" stroke="#38BDF8" strokeWidth={1.8} fill="none" />
                  <Area type="monotone" dataKey="investedEur" name="Total mis de ta poche" stroke="#71717A" strokeDasharray="4 4" strokeWidth={1.5} fill="none" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Bourse 3-Step Profit Plan */}
          {scalingPlan && (
            <div className="panel-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Calculator className="w-5 h-5 text-emerald-400" />
                    Quand Vendre une Action ? (Plan en 3 Étapes)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Au lieu de vendre trop tôt ou trop tard, ce plan te dit exactement à quels prix encaisser tes gains en 3 fois tout en protégeant ta mise.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <select
                    value={selectedScaleAsset?.symbol || ''}
                    onChange={(e) => setScalingSymbol(e.target.value)}
                    className="px-4 py-2 rounded-full bg-[#191B24] border border-white/10 text-xs font-bold text-white"
                  >
                    {topBuyMarkets.map((m) => (
                      <option key={m.symbol} value={m.symbol}>
                        {m.symbol} — {m.name} ({formatEur(m.priceEur)})
                      </option>
                    ))}
                  </select>
                  <div className="rounded-full bg-[#191B24] border border-white/10 px-3.5 py-1.5 flex items-center gap-1.5">
                    <input
                      type="number"
                      step={50}
                      min={50}
                      value={scalingInvest}
                      onChange={(e) => setScalingInvest(Math.max(50, Number(e.target.value) || 50))}
                      className="w-20 bg-transparent text-xs font-bold font-mono text-white text-right focus:outline-none"
                    />
                    <span className="text-xs text-orange-300">€</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
                {scalingPlan.tranches.map((tr) => (
                  <div key={tr.step} className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-orange-300">{tr.step}</span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-xs font-bold text-white">
                        Vendre {tr.sharePct}%
                      </span>
                    </div>
                    <div className="text-lg font-extrabold text-white">
                      Au prix de {formatEur(tr.targetPriceEur)}{' '}
                      <span className="text-emerald-400 text-sm">(+{tr.gainPct}%)</span>
                    </div>
                    <div className="text-xs font-bold text-emerald-400">
                      Gain encaissé : +{formatEur(tr.netProfitEur)}
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed pt-1 border-t border-white/[0.06]">
                      {tr.rule}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                <span>
                  Perte maximum (si l&apos;action chute à {formatEur(scalingPlan.stopLossEur)}) :{' '}
                  <strong className="text-rose-400">-{formatEur(scalingPlan.maxRiskEur)}</strong>
                </span>
                <span>
                  Gain total visé (si les 3 étapes passent) :{' '}
                  <strong className="text-emerald-400">+{formatEur(scalingPlan.totalTargetProfitEur)}</strong>
                </span>
                <span>
                  Rapport Gain / Risque :{' '}
                  <strong className="text-white">{scalingPlan.riskRewardFinal}x</strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: GOAL PLANNER                                                 */}
      {/* =================================================================== */}
      {tab === 'MONTE_CARLO' && (
        <GoalPlannerView
          snapshot={snapshot}
          onSnapshotChange={onSnapshotChange}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
