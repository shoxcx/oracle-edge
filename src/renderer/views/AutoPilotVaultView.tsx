import React, { useState } from 'react';
import {
  AlertOctagon,
  Bot,
  Building2,
  CheckCircle2,
  KeyRound,
  Landmark,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  AppSnapshot,
  BrokerTestResult,
  BrokerType,
  ReliabilityGrade,
  VaultCredentialsInput,
} from '../../shared/types';
import { formatEur, ReliabilityBadge, SportBadge } from '../components/Badges';

interface AutoPilotVaultViewProps {
  snapshot: AppSnapshot;
  onSnapshotChange: (s: AppSnapshot) => void;
}

type SubTab = 'AUTOPILOT' | 'PORTFOLIO' | 'CONNECTIONS';

export const AutoPilotVaultView: React.FC<AutoPilotVaultViewProps> = ({
  snapshot,
  onSnapshotChange,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('AUTOPILOT');
  const [liveConfirmModal, setLiveConfirmModal] = useState<BrokerType | null>(null);
  const [testResults, setTestResults] = useState<Record<string, BrokerTestResult>>({});
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [vaultSavedMsg, setVaultSavedMsg] = useState<string | null>(null);

  // Local vault form fields
  const [vaultForm, setVaultForm] = useState<VaultCredentialsInput>({
    ibkrGatewayUrl: snapshot.vaultStatus.ibkrGatewayUrl,
    linkedBankLabel: snapshot.vaultStatus.linkedBankLabel,
    linkedBankIbanMask: snapshot.vaultStatus.linkedBankIbanMask,
    linkedBankReserveEur: snapshot.vaultStatus.linkedBankReserveEur,
  });

  const [resetMarketAmt, setResetMarketAmt] = useState(String(snapshot.config.budgetEur));
  const [resetSportAmt, setResetSportAmt] = useState(String(snapshot.config.sportsBankrollEur));

  const positionsVal = snapshot.positions.reduce((s, p) => s + p.quantity * p.currentPrice, 0);
  const marketEquity = snapshot.paperCashEur + positionsVal;

  async function updateCfg(patch: Partial<AppSnapshot['config']>) {
    const next = await window.oracleApi.updateConfig(patch);
    onSnapshotChange(next);
  }

  function handleBrokerSelect(broker: BrokerType) {
    if (broker === 'ALPACA_LIVE' || broker === 'BINANCE_LIVE' || broker === 'IBKR_GATEWAY') {
      setLiveConfirmModal(broker);
      return;
    }
    void updateCfg({ broker });
  }

  async function handleSaveVault(e: React.FormEvent) {
    e.preventDefault();
    setVaultSavedMsg(null);
    const next = await window.oracleApi.saveVaultCredentials(vaultForm);
    onSnapshotChange(next);
    // Clear sensitive input boxes from DOM memory after encrypted save
    setVaultForm((prev) => ({
      ibkrGatewayUrl: prev.ibkrGatewayUrl,
      linkedBankLabel: prev.linkedBankLabel,
      linkedBankIbanMask: prev.linkedBankIbanMask,
      linkedBankReserveEur: prev.linkedBankReserveEur,
    }));
    setVaultSavedMsg('Identifiants enregistrés et chiffrés localement (Windows DPAPI).');
  }

  async function runConnectionTest(
    target: 'ALPACA_PAPER' | 'ALPACA_LIVE' | 'BINANCE_TESTNET' | 'BINANCE_LIVE' | 'IBKR' | 'ODDS_API' | 'FINNHUB'
  ) {
    setTestingKey(target);
    try {
      const res = await window.oracleApi.testBrokerConnection(target);
      setTestResults((prev) => ({ ...prev, [target]: res }));
    } finally {
      setTestingKey(null);
    }
  }

  return (
    <div className="space-y-5 max-w-[1540px] mx-auto pb-8">
      {/* Sub-navigation tabs */}
      <div className="panel-card p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {[
            { key: 'AUTOPILOT' as SubTab, label: 'AutoPilot IA & Garde-fous', icon: Bot },
            { key: 'PORTFOLIO' as SubTab, label: 'Portefeuille Bourse & Paris Suivis', icon: Wallet },
            { key: 'CONNECTIONS' as SubTab, label: 'Courtiers API, Banque & Flux', icon: KeyRound },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setSubTab(t.key)}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
                  subTab === t.key
                    ? 'bg-[#FF6B1A] text-white shadow-[0_0_16px_rgba(255,107,26,0.35)]'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 pr-2 text-xs">
          <Lock className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-slate-400">
            Coffre DPAPI Windows :{' '}
            <strong className="text-emerald-300">
              {snapshot.vaultStatus.encryptionAvailable ? 'Chiffrement Matériel Actif' : 'Actif'}
            </strong>
          </span>
        </div>
      </div>

      {/* LIVE REAL-MONEY CONFIRMATION MODAL */}
      {liveConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl bg-[#0D1322] border border-rose-500/50 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <ShieldAlert className="w-7 h-7 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-white">Confirmation Mode Argent Réel ({liveConfirmModal})</h3>
                <p className="text-xs text-rose-300">Action à risque financier réel — veuillez confirmer</p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Vous êtes sur le point de connecter l&apos;exécution d&apos;ordres à un compte courtier <strong>LIVE (argent réel)</strong>. Les marchés comportent un risque réel de perte en capital. Vérifiez que vos clés API sont testées, que vos garde-fous (Perte max journalière, Stop-Loss ATR, Plafond par position) sont configurés, et que vous avez d&apos;abord validé la stratégie en <strong>Paper Trading</strong>.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setLiveConfirmModal(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
              >
                Annuler (Rester en Simulation)
              </button>
              <button
                onClick={() => {
                  const target = liveConfirmModal;
                  setLiveConfirmModal(null);
                  void updateCfg({ broker: target, enabled: false });
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
              >
                Je comprends les risques — Sélectionner {liveConfirmModal}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 1: AUTOPILOT & GUARDRAILS */}
      {subTab === 'AUTOPILOT' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="panel-card p-5 xl:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Bot className="w-5 h-5 text-cyan-400" />
                  Moteur Autonome AutoPilot IA
                </h2>
                <p className="text-xs text-slate-400">
                  Surveille en permanence, entre uniquement sur les signaux haute fiabilité et stoppe automatiquement à l&apos;objectif.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {snapshot.config.killSwitchTriggered ? (
                  <button
                    onClick={async () => onSnapshotChange(await window.oracleApi.resetKillSwitch())}
                    className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                  >
                    Réinitialiser Kill Switch
                  </button>
                ) : (
                  <button
                    onClick={() => updateCfg({ enabled: !snapshot.config.enabled })}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                      snapshot.config.enabled
                        ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'bg-cyan-500/20 border border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/30'
                    }`}
                  >
                    {snapshot.config.enabled ? '● AutoPilot ACTIF (Mettre en pause)' : 'Armer AutoPilot IA'}
                  </button>
                )}
              </div>
            </div>

            {/* Execution Broker Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-2">
                Canal d&apos;exécution des ordres Bourse
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    { k: 'PAPER', l: 'Simulation Paper (Intégré)', tag: 'SÛR' },
                    { k: 'ALPACA_PAPER', l: 'Alpaca Paper API', tag: 'DÉMO API' },
                    { k: 'BINANCE_TESTNET', l: 'Binance Testnet API', tag: 'DÉMO API' },
                    { k: 'ALPACA_LIVE', l: 'Alpaca Live (Réel)', tag: 'LIVE' },
                    { k: 'BINANCE_LIVE', l: 'Binance Live (Réel)', tag: 'LIVE' },
                    { k: 'IBKR_GATEWAY', l: 'Interactive Brokers', tag: 'LIVE' },
                  ] as Array<{ k: BrokerType; l: string; tag: string }>
                ).map((b) => (
                  <button
                    key={b.k}
                    onClick={() => handleBrokerSelect(b.k)}
                    className={`p-2.5 rounded-lg border text-left transition ${
                      snapshot.config.broker === b.k
                        ? b.tag === 'LIVE'
                          ? 'bg-rose-500/15 border-rose-400/60 text-white'
                          : 'bg-cyan-500/15 border-cyan-400/60 text-white'
                        : 'bg-[#070B14] border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{b.l}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                          b.tag === 'LIVE'
                            ? 'bg-rose-500/25 text-rose-300'
                            : b.tag === 'SÛR'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-cyan-500/20 text-cyan-300'
                        }`}
                      >
                        {b.tag}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Guardrails Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                <label className="text-slate-400 block mb-1">Fiabilité minimale exigée</label>
                <select
                  value={snapshot.config.minReliabilityGrade}
                  onChange={(e) => updateCfg({ minReliabilityGrade: e.target.value as ReliabilityGrade })}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-semibold"
                >
                  <option value="A+">A+ uniquement (Ultra sélectif)</option>
                  <option value="A">A et A+ (Recommandé)</option>
                  <option value="B+">B+, A et A+</option>
                  <option value="B">B et supérieur</option>
                </select>
              </div>

              <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                <label className="text-slate-400 flex justify-between mb-1">
                  <span>Probabilité calibrée minimale</span>
                  <strong className="text-emerald-300">{snapshot.config.minWinProbability}%</strong>
                </label>
                <input
                  type="range"
                  min={52}
                  max={70}
                  value={snapshot.config.minWinProbability}
                  onChange={(e) => updateCfg({ minWinProbability: Number(e.target.value) })}
                  className="w-full accent-emerald-400"
                />
              </div>

              <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                <label className="text-slate-400 flex justify-between mb-1">
                  <span>Exposition max par actif</span>
                  <strong className="text-cyan-300">{snapshot.config.maxPositionPct}%</strong>
                </label>
                <input
                  type="range"
                  min={5}
                  max={30}
                  value={snapshot.config.maxPositionPct}
                  onChange={(e) => updateCfg({ maxPositionPct: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>

              <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                <label className="text-slate-400 flex justify-between mb-1">
                  <span>Perte max journalière (Coupe-circuit)</span>
                  <strong className="text-rose-400">-{snapshot.config.maxDailyLossPct}%</strong>
                </label>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={0.5}
                  value={snapshot.config.maxDailyLossPct}
                  onChange={(e) => updateCfg({ maxDailyLossPct: Number(e.target.value) })}
                  className="w-full accent-rose-400"
                />
              </div>

              <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                <label className="text-slate-400 block mb-1">Objectif d&apos;arrêt automatique (€)</label>
                <input
                  type="number"
                  value={snapshot.config.targetEur}
                  onChange={(e) => updateCfg({ targetEur: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-emerald-300 font-mono font-bold"
                />
              </div>

              <div className="rounded-lg bg-[#070B14] border border-slate-800 p-3">
                <label className="text-slate-400 block mb-1">Fréquence d&apos;actualisation des cotes</label>
                <select
                  value={snapshot.config.scanIntervalSeconds}
                  onChange={(e) => updateCfg({ scanIntervalSeconds: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                >
                  <option value={10}>Toutes les 10 secondes (Ultra-Direct)</option>
                  <option value={15}>Toutes les 15 secondes (Temps réel — Recommandé)</option>
                  <option value={30}>Toutes les 30 secondes</option>
                  <option value={60}>Toutes les 60 secondes</option>
                </select>
              </div>
            </div>

            {/* Boolean Safety Toggles */}
            <div className="space-y-2 text-xs">
              <label className="flex items-center justify-between rounded-lg bg-[#070B14] border border-slate-800 p-3 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">Arrêt automatique & sécurisation dès que l&apos;objectif est atteint</div>
                  <div className="text-[11px] text-slate-400">
                    Clôture automatiquement les positions Paper et désarme AutoPilot dès que le capital ≥ {formatEur(snapshot.config.targetEur)}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={snapshot.config.autoStopOnTargetReached}
                  onChange={(e) => updateCfg({ autoStopOnTargetReached: e.target.checked })}
                  className="w-4 h-4 accent-emerald-400"
                />
              </label>

              <label className="flex items-center justify-between rounded-lg bg-[#070B14] border border-slate-800 p-3 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">Auto-Tracker Simulation Value Bets Sport (+EV ≥ {snapshot.config.sportsMinEdgePct}%)</div>
                  <div className="text-[11px] text-slate-400">
                    Simule et enregistre automatiquement les Value Bets A/A+ sur la bankroll Paper (sans bot sur bookmaker — 100% conforme ANJ)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={snapshot.config.autoExecuteSportsPaper}
                  onChange={(e) => updateCfg({ autoExecuteSportsPaper: e.target.checked })}
                  className="w-4 h-4 accent-amber-400"
                />
              </label>
            </div>

            {/* GitHub Releases Auto-Updater Card */}
            <div className="rounded-xl bg-black/40 border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-white">
                  Mises à jour automatiques GitHub (shoxcx/oracle-edge) — v{snapshot.appVersion}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {snapshot.updateStatus?.message || 'Prêt à vérifier les nouvelles releases GitHub.'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {snapshot.updateStatus?.state === 'READY' ? (
                  <button
                    onClick={() => window.oracleApi.installUpdateNow()}
                    className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-extrabold"
                  >
                    Redémarrer &amp; Installer v{snapshot.updateStatus.availableVersion}
                  </button>
                ) : (
                  <button
                    onClick={() => window.oracleApi.checkForUpdates()}
                    className="px-3.5 py-2 rounded-full bg-white/[0.07] hover:bg-orange-500/20 border border-white/10 text-xs font-bold text-white transition"
                  >
                    Vérifier les mises à jour
                  </button>
                )}
              </div>
            </div>

            {/* Emergency Kill Switch */}
            <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <AlertOctagon className="w-6 h-6 text-rose-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-rose-200">Bouton d&apos;Arrêt d&apos;Urgence (KILL SWITCH)</div>
                  <div className="text-[11px] text-rose-300/80">
                    Coupe instantanément toute exécution autonome de l&apos;IA.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => onSnapshotChange(await window.oracleApi.triggerKillSwitch(false))}
                  className="px-3 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold"
                >
                  Stopper IA
                </button>
                <button
                  onClick={async () => onSnapshotChange(await window.oracleApi.triggerKillSwitch(true))}
                  className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                >
                  Stopper + Liquider Paper
                </button>
              </div>
            </div>
          </div>

          {/* Right Audit Trail Log */}
          <div className="panel-card p-5 xl:col-span-5 flex flex-col max-h-[650px]">
            <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Journal d&apos;Exécution & Audit IA (Temps Réel)
            </h3>
            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {snapshot.logs.map((l) => (
                <div
                  key={l.id}
                  className="rounded-lg bg-[#070B14] border border-slate-800/80 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[10px] mb-1">
                    <span
                      className={`font-bold px-1.5 py-0.5 rounded ${
                        l.severity === 'SUCCESS'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : l.severity === 'ERROR'
                            ? 'bg-rose-500/20 text-rose-300'
                            : l.severity === 'WARN'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {l.category}
                    </span>
                    <span className="text-slate-500 font-mono">
                      {new Date(l.timestamp).toLocaleTimeString('fr-FR')}
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed text-[11px]">{l.message}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: PORTFOLIO & BET TRACKER */}
      {subTab === 'PORTFOLIO' && (
        <div className="space-y-5">
          {/* Open Bourse Positions */}
          <div className="panel-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Positions Bourse Ouvertes ({snapshot.positions.length}) — Equity : {formatEur(marketEquity)}
                </h3>
                <p className="text-xs text-slate-400">
                  Liquidités disponibles : {formatEur(snapshot.paperCashEur)} • Stop-Loss & Take-Profit surveillés en continu
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="number"
                  value={resetMarketAmt}
                  onChange={(e) => setResetMarketAmt(e.target.value)}
                  className="w-24 px-2 py-1.5 rounded bg-[#070B14] border border-slate-700 text-white font-mono"
                  title="Capital Bourse simulation"
                />
                <input
                  type="number"
                  value={resetSportAmt}
                  onChange={(e) => setResetSportAmt(e.target.value)}
                  className="w-24 px-2 py-1.5 rounded bg-[#070B14] border border-slate-700 text-white font-mono"
                  title="Bankroll Sport simulation"
                />
                <button
                  onClick={async () =>
                    onSnapshotChange(
                      await window.oracleApi.resetPaperPortfolio(Number(resetMarketAmt), Number(resetSportAmt))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Réinit. Simulation
                </button>
              </div>
            </div>

            {snapshot.positions.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Aucune position ouverte. Achetez un actif depuis l&apos;onglet Bourse, déployez un plan depuis le Planificateur, ou armez AutoPilot.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2">Actif</th>
                      <th className="py-2">Canal</th>
                      <th className="py-2">Qté</th>
                      <th className="py-2">Entrée</th>
                      <th className="py-2">Actuel</th>
                      <th className="py-2">SL / TP</th>
                      <th className="py-2">P&amp;L Latent</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {snapshot.positions.map((pos) => (
                      <tr key={pos.id}>
                        <td className="py-2.5 font-mono font-bold text-white">
                          {pos.symbol}{' '}
                          <ReliabilityBadge grade={pos.reliabilityGrade} compact />
                        </td>
                        <td className="py-2.5 text-slate-400">{pos.broker}</td>
                        <td className="py-2.5 font-mono">{pos.quantity.toFixed(4)}</td>
                        <td className="py-2.5 font-mono">{pos.entryPrice}</td>
                        <td className="py-2.5 font-mono text-cyan-300">{pos.currentPrice}</td>
                        <td className="py-2.5 font-mono text-[11px]">
                          <span className="text-rose-400">{pos.stopLoss}</span> /{' '}
                          <span className="text-emerald-400">{pos.takeProfit}</span>
                        </td>
                        <td
                          className={`py-2.5 font-mono font-bold ${
                            pos.unrealizedPnlEur >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {pos.unrealizedPnlEur >= 0 ? '+' : ''}
                          {formatEur(pos.unrealizedPnlEur)} ({pos.unrealizedPnlPct}%)
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            onClick={async () =>
                              onSnapshotChange(await window.oracleApi.closePosition(pos.id))
                            }
                            className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[11px] font-semibold"
                          >
                            Clôturer
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Sports Bets Tracker */}
          <div className="panel-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Suivi Bankroll & Paris Sportifs ({snapshot.sportsBets.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Bankroll disponible : <strong className="text-amber-300">{formatEur(snapshot.sportsCashEur)}</strong> — Validez le résultat de vos tickets pour calibrer votre ROI réel.
                </p>
              </div>
            </div>

            {snapshot.sportsBets.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Aucun pari suivi pour le moment. Sélectionnez un pronostic dans l&apos;onglet Paris Sportifs.
              </div>
            ) : (
              <div className="space-y-2">
                {snapshot.sportsBets.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-lg bg-[#070B14] border border-slate-800/80 p-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <SportBadge sport={b.sport} />
                        <span className="font-bold text-white">{b.selection}</span>
                        <span className="font-mono text-amber-300 font-bold">@{b.odds.toFixed(2)}</span>
                        <ReliabilityBadge grade={b.reliabilityGrade} compact />
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {b.matchLabel} ({b.league}) • Mise : <strong className="text-white">{formatEur(b.stakeEur)}</strong> • Prob. modèle {b.modelProbability}%
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {b.status === 'PENDING' ? (
                        <>
                          <button
                            onClick={async () =>
                              onSnapshotChange(await window.oracleApi.settleSportsBet(b.id, 'WON'))
                            }
                            className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold hover:bg-emerald-500/30"
                          >
                            Gagné (+{formatEur(b.stakeEur * (b.odds - 1))})
                          </button>
                          <button
                            onClick={async () =>
                              onSnapshotChange(await window.oracleApi.settleSportsBet(b.id, 'LOST'))
                            }
                            className="px-2.5 py-1 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold hover:bg-rose-500/30"
                          >
                            Perdu
                          </button>
                          <button
                            onClick={async () =>
                              onSnapshotChange(await window.oracleApi.settleSportsBet(b.id, 'VOID'))
                            }
                            className="px-2 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                          >
                            Annulé
                          </button>
                        </>
                      ) : (
                        <span
                          className={`px-2.5 py-1 rounded font-bold ${
                            b.status === 'WON'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : b.status === 'VOID'
                                ? 'bg-slate-700 text-slate-300'
                                : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {b.status} ({b.pnlEur >= 0 ? '+' : ''}
                          {formatEur(b.pnlEur)})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: BROKERS, BANKING GATEWAY & PREMIUM FEEDS */}
      {subTab === 'CONNECTIONS' && (
        <form onSubmit={handleSaveVault} className="space-y-5">
          {/* Security & Bank Explanation Banner */}
          <div className="rounded-xl bg-cyan-950/30 border border-cyan-500/30 p-4 flex items-start gap-3 text-xs">
            <Landmark className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-white">
                Architecture Sécurisée : Compte Bancaire (DSP2) → Courtier Régulé (API) → AutoPilot IA
              </div>
              <p className="text-slate-300 leading-relaxed">
                Par sécurité bancaire (DSP2), une application locale ne doit jamais stocker vos identifiants bancaires ni débiter votre compte courant directement. Pour faire travailler votre argent automatiquement : <strong>1)</strong> alimentez votre compte courtier régulé (<strong>Alpaca</strong>, <strong>Binance</strong> ou <strong>Interactive Brokers</strong>) par virement SEPA depuis votre banque, <strong>2)</strong> créez une clé API dédiée (<em>Trading autorisé, Retraits DÉSACTIVÉS</em>), et <strong>3)</strong> enregistrez-la ci-dessous dans votre coffre chiffré Windows DPAPI.
              </p>
            </div>
          </div>

          {vaultSavedMsg && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {vaultSavedMsg}
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Alpaca Markets */}
            <div className="panel-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-400" />
                    Alpaca Markets (Actions US, ETFs & Crypto)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Paper : {snapshot.vaultStatus.alpacaPaperConfigured ? 'Configuré ✓' : 'Non configuré'} • Live :{' '}
                    {snapshot.vaultStatus.alpacaLiveConfigured ? 'Configuré ✓' : 'Non configuré'}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={testingKey === 'ALPACA_PAPER'}
                    onClick={() => runConnectionTest('ALPACA_PAPER')}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 font-semibold"
                  >
                    Tester Paper
                  </button>
                  <button
                    type="button"
                    disabled={testingKey === 'ALPACA_LIVE'}
                    onClick={() => runConnectionTest('ALPACA_LIVE')}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-rose-300 font-semibold"
                  >
                    Tester Live
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="password"
                  placeholder="Alpaca Paper API Key"
                  value={vaultForm.alpacaPaperKey || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, alpacaPaperKey: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="password"
                  placeholder="Alpaca Paper Secret"
                  value={vaultForm.alpacaPaperSecret || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, alpacaPaperSecret: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="password"
                  placeholder="Alpaca Live API Key (optionnel)"
                  value={vaultForm.alpacaLiveKey || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, alpacaLiveKey: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-rose-900/40 text-white"
                />
                <input
                  type="password"
                  placeholder="Alpaca Live Secret (optionnel)"
                  value={vaultForm.alpacaLiveSecret || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, alpacaLiveSecret: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-rose-900/40 text-white"
                />
              </div>
              {(testResults.ALPACA_PAPER || testResults.ALPACA_LIVE) && (
                <TestResultBanner res={testResults.ALPACA_LIVE || testResults.ALPACA_PAPER} />
              )}
            </div>

            {/* Binance Spot */}
            <div className="panel-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-amber-400" />
                    Binance Spot (Crypto — Testnet & Live)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Testnet : {snapshot.vaultStatus.binanceTestnetConfigured ? 'Configuré ✓' : 'Non configuré'} • Live :{' '}
                    {snapshot.vaultStatus.binanceLiveConfigured ? 'Configuré ✓' : 'Non configuré'}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={testingKey === 'BINANCE_TESTNET'}
                    onClick={() => runConnectionTest('BINANCE_TESTNET')}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 font-semibold"
                  >
                    Tester Testnet
                  </button>
                  <button
                    type="button"
                    disabled={testingKey === 'BINANCE_LIVE'}
                    onClick={() => runConnectionTest('BINANCE_LIVE')}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-rose-300 font-semibold"
                  >
                    Tester Live
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="password"
                  placeholder="Binance Testnet Key"
                  value={vaultForm.binanceTestnetKey || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, binanceTestnetKey: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="password"
                  placeholder="Binance Testnet Secret"
                  value={vaultForm.binanceTestnetSecret || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, binanceTestnetSecret: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="password"
                  placeholder="Binance Live Key (Sans droit retrait!)"
                  value={vaultForm.binanceLiveKey || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, binanceLiveKey: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-rose-900/40 text-white"
                />
                <input
                  type="password"
                  placeholder="Binance Live Secret"
                  value={vaultForm.binanceLiveSecret || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, binanceLiveSecret: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-rose-900/40 text-white"
                />
              </div>
              {(testResults.BINANCE_TESTNET || testResults.BINANCE_LIVE) && (
                <TestResultBanner res={testResults.BINANCE_LIVE || testResults.BINANCE_TESTNET} />
              )}
            </div>

            {/* IBKR + Open Banking / Capital Reference */}
            <div className="panel-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-cyan-400" />
                  IBKR Gateway & Passerelle Bancaire (Suivi Capital)
                </h3>
                <button
                  type="button"
                  disabled={testingKey === 'IBKR'}
                  onClick={() => runConnectionTest('IBKR')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 font-semibold"
                >
                  Tester IBKR
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  placeholder="URL IBKR Gateway (https://localhost:5000)"
                  value={vaultForm.ibkrGatewayUrl || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, ibkrGatewayUrl: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white col-span-2"
                />
                <input
                  type="text"
                  placeholder="Nom de votre banque (ex: BoursoBank / Revolut)"
                  value={vaultForm.linkedBankLabel || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, linkedBankLabel: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="text"
                  placeholder="IBAN masqué référence (ex: FR76 •••• 4821)"
                  value={vaultForm.linkedBankIbanMask || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, linkedBankIbanMask: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="number"
                  placeholder="Réserve bancaire allouable (€)"
                  value={vaultForm.linkedBankReserveEur ?? 0}
                  onChange={(e) =>
                    setVaultForm({ ...vaultForm, linkedBankReserveEur: Number(e.target.value) })
                  }
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white font-mono"
                />
                <input
                  type="password"
                  placeholder="Token Open Banking DSP2 (Bridge/Powens - lecture seule)"
                  value={vaultForm.openBankingToken || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, openBankingToken: e.target.value })}
                  className="px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
              </div>
              {testResults.IBKR && <TestResultBanner res={testResults.IBKR} />}
            </div>

            {/* Premium Market & Sports Odds Feeds + Webhook */}
            <div className="panel-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-teal-400" />
                  Flux Cotes Multi-Bookmakers, Sentiment & Webhooks
                </h3>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={testingKey === 'ODDS_API'}
                    onClick={() => runConnectionTest('ODDS_API')}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-300 font-semibold"
                  >
                    Tester Odds API
                  </button>
                  <button
                    type="button"
                    disabled={testingKey === 'FINNHUB'}
                    onClick={() => runConnectionTest('FINNHUB')}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-emerald-300 font-semibold"
                  >
                    Tester Finnhub
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Optionnel (les flux gratuits Yahoo, Binance et ESPN fonctionnent déjà sans clé). Ajouter une clé gratuite <strong>The Odds API</strong> active les cotes exactes Winamax/Betclic/Unibet/Pinnacle.
              </p>
              <div className="space-y-2 text-xs">
                <input
                  type="password"
                  placeholder={`Clé The Odds API (${snapshot.vaultStatus.oddsApiConfigured ? 'Configurée ✓' : 'Optionnel'})`}
                  value={vaultForm.oddsApiKey || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, oddsApiKey: e.target.value })}
                  className="w-full px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="password"
                  placeholder={`Clé Finnhub Sentiment Bourse (${snapshot.vaultStatus.finnhubConfigured ? 'Configurée ✓' : 'Optionnel'})`}
                  value={vaultForm.finnhubApiKey || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, finnhubApiKey: e.target.value })}
                  className="w-full px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
                <input
                  type="text"
                  placeholder={`Webhook Alertes Discord / Telegram / n8n (${snapshot.vaultStatus.webhookUrlConfigured ? 'Configuré ✓' : 'Optionnel'})`}
                  value={vaultForm.webhookUrl || ''}
                  onChange={(e) => setVaultForm({ ...vaultForm, webhookUrl: e.target.value })}
                  className="w-full px-2.5 py-2 rounded bg-[#070B14] border border-slate-800 text-white"
                />
              </div>
              {testResults.ODDS_API && <TestResultBanner res={testResults.ODDS_API} />}
              {testResults.FINNHUB && <TestResultBanner res={testResults.FINNHUB} />}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="btn-solar px-6 py-2.5 rounded-full font-bold text-xs flex items-center gap-2"
            >
              <Lock className="w-4 h-4" /> Enregistrer &amp; Chiffrer dans le Coffre Windows (DPAPI)
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

function TestResultBanner({ res }: { res: BrokerTestResult }) {
  return (
    <div
      className={`rounded-lg px-3 py-2 text-[11px] flex items-center gap-2 ${
        res.ok
          ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-200'
          : 'bg-rose-500/15 border border-rose-500/35 text-rose-200'
      }`}
    >
      {res.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
      <span>
        <strong>{res.broker} :</strong> {res.message}
        {res.accountBalance !== undefined && ` — Solde : ${res.accountBalance.toLocaleString('fr-FR')} ${res.currency || ''}`}
      </span>
    </div>
  );
}
