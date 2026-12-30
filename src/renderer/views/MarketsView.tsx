import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Package,
  Play,
  Plus,
  Search,
  ShoppingCart,
  Star,
  TrendingDown,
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
import { AppSnapshot, MarketAssetClass, MarketRecommendation } from '../../shared/types';
import { generateMarketPackages } from '../../engine/marketPackages';
import { getMarketContextAlerts } from '../../engine/contextAlerts';
import { AnimatedValue } from '../components/AnimatedValue';
import { ActionBadge, DataSourceBadge, formatEur, ReliabilityBadge } from '../components/Badges';

interface MarketsViewProps {
  snapshot: AppSnapshot;
  selected: MarketRecommendation | null;
  onSelect: (m: MarketRecommendation) => void;
  onSnapshotChange: (s: AppSnapshot) => void;
}

const CLASS_TABS: Array<{ key: 'ALL' | MarketAssetClass; label: string }> = [
  { key: 'ALL', label: 'Tous' },
  { key: 'ETF', label: 'ETFs' },
  { key: 'US_STOCK', label: 'Actions US' },
  { key: 'EU_STOCK', label: 'CAC 40 / Europe' },
  { key: 'CRYPTO', label: 'Crypto' },
];

type MarketsSubMode = 'PACKAGES' | 'SCANNER';

export const MarketsView: React.FC<MarketsViewProps> = ({
  snapshot,
  selected,
  onSelect,
  onSnapshotChange,
}) => {
  const [subMode, setSubMode] = useState<MarketsSubMode>('PACKAGES');
  const [packageBudget, setPackageBudget] = useState<number>(
    Math.max(100, snapshot.config.budgetEur || snapshot.paperCashEur || 1000)
  );
  const [deployFeedback, setDeployFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [deployingId, setDeployingId] = useState<string | null>(null);

  const [assetFilter, setAssetFilter] = useState<'ALL' | MarketAssetClass>('ALL');
  const [onlyBuy, setOnlyBuy] = useState(false);
  const [search, setSearch] = useState('');
  const [customTicker, setCustomTicker] = useState('');
  const [addingTicker, setAddingTicker] = useState(false);
  const [tradeAmount, setTradeAmount] = useState(
    String(Math.max(25, Math.min(500, Math.round((snapshot.paperCashEur || 250) * 0.15))))
  );
  const [tradeFeedback, setTradeFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const favSymbols = snapshot.config.favoriteSymbols || [];

  // Recompute 6 Bourse packages reactively for any budget the user enters!
  const packages = useMemo(() => {
    return generateMarketPackages(snapshot.markets, Math.max(50, packageBudget || 500));
  }, [snapshot.markets, packageBudget]);

  const filtered = useMemo(() => {
    return snapshot.markets
      .filter((m) => {
        if (assetFilter !== 'ALL' && m.assetClass !== assetFilter) return false;
        if (onlyBuy && m.action !== 'STRONG_BUY' && m.action !== 'BUY') return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          if (!m.symbol.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const fa = favSymbols.includes(a.symbol) ? 1 : 0;
        const fb = favSymbols.includes(b.symbol) ? 1 : 0;
        return fb - fa;
      });
  }, [snapshot.markets, assetFilter, onlyBuy, search, favSymbols]);

  const active = useMemo(() => {
    if (selected) {
      const fresh = snapshot.markets.find((m) => m.symbol === selected.symbol);
      if (fresh) return fresh;
    }
    return filtered[0] || snapshot.markets[0] || null;
  }, [selected, snapshot.markets, filtered]);

  async function handleAddTicker(e: React.FormEvent) {
    e.preventDefault();
    if (!customTicker.trim()) return;
    setAddingTicker(true);
    try {
      const next = await window.oracleApi.addCustomSymbol(customTicker.trim());
      onSnapshotChange(next);
      setCustomTicker('');
    } finally {
      setAddingTicker(false);
    }
  }

  async function handleExecuteTrade() {
    if (!active) return;
    setTradeFeedback(null);
    const amt = Number(tradeAmount);
    const res = await window.oracleApi.executeManualTrade(active.symbol, amt);
    onSnapshotChange(res.snapshot);
    setTradeFeedback({ ok: res.ok, msg: res.message });
  }

  async function handleDeployPackage(pkgId: string) {
    setDeployingId(pkgId);
    setDeployFeedback(null);
    try {
      const res = await window.oracleApi.deployMarketPackage(pkgId, packageBudget);
      onSnapshotChange(res.snapshot);
      setDeployFeedback({ ok: res.ok, msg: res.message });
    } finally {
      setDeployingId(null);
    }
  }

  return (
    <div className="h-full flex flex-col gap-5 max-w-[1560px] mx-auto">
      {/* Top Mode Switcher: Packages vs Live Scanner */}
      <div className="panel-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSubMode('PACKAGES')}
            className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 border transition ${
              subMode === 'PACKAGES'
                ? 'bg-white text-black border-white'
                : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:border-orange-500/40'
            }`}
          >
            <Package className={`w-4 h-4 ${subMode === 'PACKAGES' ? 'text-[#FF6B1A]' : 'text-orange-400'}`} />
            Packages Bourse &amp; Estimations ({packages.length})
          </button>

          <button
            onClick={() => setSubMode('SCANNER')}
            className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 border transition ${
              subMode === 'SCANNER'
                ? 'bg-white text-black border-white'
                : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:border-orange-500/40'
            }`}
          >
            <TrendingUp className={`w-4 h-4 ${subMode === 'SCANNER' ? 'text-[#FF6B1A]' : 'text-orange-400'}`} />
            Scanner Actions, ETF &amp; Crypto ({snapshot.markets.length} live)
          </button>
        </div>

        {/* Dedicated Quick Stock Search accessible from anywhere in Bourse */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-orange-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (e.target.value.trim() && subMode !== 'SCANNER') setSubMode('SCANNER');
              }}
              placeholder="Rechercher une action, ETF, crypto..."
              className="pl-9 pr-3.5 py-2 rounded-full bg-black/55 border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 w-64"
            />
          </div>
          <form onSubmit={handleAddTicker} className="flex items-center gap-1.5">
            <input
              value={customTicker}
              onChange={(e) => setCustomTicker(e.target.value)}
              placeholder="+ Ticker (ex: RNO.PA, PLTR)"
              className="px-3 py-2 rounded-full bg-black/55 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 w-44"
            />
            <button
              type="submit"
              disabled={addingTicker}
              className="btn-solar px-3.5 py-2 rounded-full text-xs font-bold disabled:opacity-50 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Suivre
            </button>
          </form>
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODE 1: BOURSE PACKAGES BY BUDGET WITH GAIN ESTIMATIONS             */}
      {/* =================================================================== */}
      {subMode === 'PACKAGES' && (
        <div className="flex-1 overflow-y-auto space-y-5 pr-1 pb-6">
          {/* Interactive Budget Bar */}
          <div className="panel-card-highlight p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Packages d&apos;Investissement Bourse clés en main — Estimations réelles de gains
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Ajustez votre budget ci-contre : Oracle Edge calcule automatiquement la répartition exacte en € et vos projections de gains à 1 mois, 3 mois et 1 an sur les volatilités réelles des actifs.
              </p>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-semibold text-zinc-300">Budget du package :</span>
              <input
                type="number"
                min={50}
                step={100}
                value={packageBudget}
                onChange={(e) => setPackageBudget(Math.max(50, Number(e.target.value) || 50))}
                className="w-28 px-3 py-2 rounded-xl bg-black/60 border border-orange-500/45 text-base font-extrabold font-mono text-white tabular-nums"
              />
              <span className="text-sm font-bold text-orange-300">€</span>
              <div className="flex gap-1.5">
                {[200, 500, 1000, 5000, 10000].map((v) => (
                  <button
                    key={v}
                    onClick={() => setPackageBudget(v)}
                    className={`px-2.5 py-1.5 rounded-full text-xs font-bold transition ${
                      packageBudget === v
                        ? 'bg-[#FF6B1A] text-white'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                    }`}
                  >
                    {v >= 1000 ? `${v / 1000}k€` : `${v}€`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {deployFeedback && (
            <div
              className={`rounded-2xl px-4 py-3 text-xs font-semibold border ${
                deployFeedback.ok
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              {deployFeedback.msg}
            </div>
          )}

          {/* 6 Packages Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {packages.map((pkg) => {
              const gain1yMedian = pkg.est1y.medianEur - pkg.budgetEur;
              const gain1yOpt = pkg.est1y.optimisticEur - pkg.budgetEur;
              const riskCls =
                pkg.riskLabel === 'FAIBLE'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : pkg.riskLabel === 'MODERE'
                    ? 'bg-orange-500/15 text-orange-300 border-orange-500/35'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/35';

              return (
                <div key={pkg.id} className="panel-card panel-card-interactive animate-card-in p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    {/* Prominent Top KPI Header */}
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase ${riskCls}`}>
                            Risque {pkg.riskLabel}
                          </span>
                          <ReliabilityBadge grade={pkg.reliabilityGrade} score={pkg.reliabilityScore} compact />
                        </div>
                        <h3 className="text-lg font-extrabold text-white mt-2">{pkg.title}</h3>
                        <p className="text-xs text-zinc-400 mt-0.5">{pkg.subtitle}</p>
                      </div>
                      <div className="rounded-2xl bg-black/50 border border-emerald-500/30 px-4 py-2.5 text-right shrink-0 tabular-nums">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">Gain Médian 1 An</div>
                        <div className="text-xl font-extrabold text-emerald-400">
                          +{gain1yMedian.toLocaleString('fr-FR')} €
                        </div>
                        <div className="text-[11px] font-bold text-orange-300">
                          Jusqu&apos;à +{gain1yOpt.toLocaleString('fr-FR')} € (P75)
                        </div>
                      </div>
                    </div>

                    {/* 3-Horizon Estimation Table (1m / 3m / 1an) */}
                    <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                      {[
                        { label: 'Horizon 1 mois', data: pkg.est30d },
                        { label: 'Horizon 3 mois', data: pkg.est90d },
                        { label: 'Horizon 1 an', data: pkg.est1y },
                      ].map((h) => (
                        <div key={h.label} className="rounded-2xl bg-black/40 border border-white/[0.07] p-3">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500">{h.label}</div>
                          <div className="text-base font-extrabold text-white mt-1">
                            {h.data.medianEur.toLocaleString('fr-FR')} €
                          </div>
                          <div className="text-[11px] font-bold text-emerald-400">
                            {h.data.medianGainPct >= 0 ? '+' : ''}
                            {h.data.medianGainPct}% médian
                          </div>
                          <div className="text-[10px] text-zinc-500 mt-1">
                            Fourchette : {h.data.conservativeEur.toLocaleString('fr-FR')}€ –{' '}
                            <span className="text-orange-300">{h.data.optimisticEur.toLocaleString('fr-FR')}€</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Profit Probability & Drawdown Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/[0.06] px-4 py-2.5 text-xs tabular-nums">
                      <span>
                        Chances de finir en profit (1 an) :{' '}
                        <strong className="text-emerald-400">{pkg.profitProb1yPct}%</strong>
                      </span>
                      <span>
                        Drawdown max estimé :{' '}
                        <strong className="text-rose-400">-{pkg.expectedMaxDrawdownPct}%</strong>
                      </span>
                      {pkg.cashReservePct > 0 && (
                        <span>
                          Réserve Cash : <strong className="text-zinc-200">{pkg.cashReservePct}% ({formatEur(pkg.cashReserveEur)})</strong>
                        </span>
                      )}
                    </div>

                    {/* Exact Composition */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                        Composition exacte pour {pkg.budgetEur.toLocaleString('fr-FR')} €
                      </div>
                      {pkg.allocations.map((a) => {
                        const liveMkt = snapshot.markets.find((m) => m.symbol === a.symbol);
                        const pkgAlerts = liveMkt ? getMarketContextAlerts(liveMkt, snapshot.news) : [];
                        const riskAlert = pkgAlerts.find((al) => al.severity === 'CRITICAL' || al.severity === 'WARNING');
                        return (
                          <div
                            key={a.symbol}
                            className="rounded-xl bg-black/35 border border-white/[0.06] px-3.5 py-2 flex items-center justify-between gap-3 text-xs tabular-nums"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                              <span className="font-mono font-extrabold text-white">{a.symbol}</span>
                              <span className="text-zinc-400 truncate">{a.name}</span>
                              <ReliabilityBadge grade={a.reliabilityGrade} compact />
                              {riskAlert && (
                                <span
                                  title={riskAlert.detail}
                                  className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-bold"
                                >
                                  {riskAlert.badge}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-zinc-400">{a.weightPct}%</span>
                              <span className="font-mono font-bold text-orange-300">{formatEur(a.amountEur)}</span>
                              <span className="text-[10px] text-zinc-500 hidden sm:inline">
                                SL -{a.stopLossPct}% / TP +{a.takeProfitPct}%
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer CTA */}
                  <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-zinc-400 max-w-md">{pkg.strategySummary}</p>
                    <button
                      disabled={deployingId === pkg.id}
                      onClick={() => handleDeployPackage(pkg.id)}
                      className="btn-solar px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {deployingId === pkg.id ? 'Déploiement...' : 'Déployer (Paper Trading)'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 2: FULL LIVE MARKET SCANNER & DEEP QUANT INSPECTOR             */}
      {/* =================================================================== */}
      {subMode === 'SCANNER' && (
        <div className="flex-1 flex flex-col gap-4 min-h-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {CLASS_TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setAssetFilter(t.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                  assetFilter === t.key
                    ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                    : 'bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              onClick={() => setOnlyBuy((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                onlyBuy
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white'
              }`}
            >
              Achats uniquement
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 flex-1 min-h-0">
            <div className="panel-card xl:col-span-5 flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between text-xs text-zinc-400">
                <span>{filtered.length} actifs 100% temps réel</span>
                <span>★ pour épingler</span>
              </div>
              <div className="overflow-y-auto flex-1 divide-y divide-white/[0.06]">
                {filtered.map((m) => {
                  const isSel = active?.symbol === m.symbol;
                  const isFav = favSymbols.includes(m.symbol);
                  const rowAlerts = getMarketContextAlerts(m, snapshot.news);
                  const topBadgeAlert =
                    rowAlerts.find((a) => a.severity === 'CRITICAL') ||
                    rowAlerts.find((a) => a.severity === 'WARNING') ||
                    rowAlerts.find((a) => a.severity === 'POSITIVE');
                  return (
                    <div
                      key={m.symbol}
                      onClick={() => {
                        onSelect(m);
                        setTradeFeedback(null);
                      }}
                      className={`cursor-pointer w-full text-left px-4 py-3.5 transition flex items-center justify-between gap-3 ${
                        isSel ? 'bg-orange-500/10 border-l-2 border-l-[#FF6B1A]' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              onSnapshotChange(await window.oracleApi.toggleFavorite('MARKET', m.symbol));
                            }}
                            className={isFav ? 'text-[#FF6B1A]' : 'text-zinc-600 hover:text-zinc-300'}
                          >
                            <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                          <span className="font-mono font-bold text-sm text-white">{m.symbol}</span>
                          <ActionBadge action={m.action} />
                          <ReliabilityBadge grade={m.reliabilityGrade} score={m.reliabilityScore} compact />
                          {topBadgeAlert && (
                            <span
                              title={topBadgeAlert.detail}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                topBadgeAlert.severity === 'CRITICAL'
                                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                                  : topBadgeAlert.severity === 'WARNING'
                                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              }`}
                            >
                              {topBadgeAlert.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 truncate mt-0.5">{m.name}</div>
                        <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-400 tabular-nums">
                          <span>Score <strong className="text-white">{m.compositeScore}/100</strong></span>
                          <span>Prob. <strong className="text-emerald-400">{m.winProbability}%</strong></span>
                          <span>Backtest 1A: <strong className="text-orange-300">{m.backtest.winRate}%</strong></span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-extrabold text-white">
                          <AnimatedValue value={m.priceEur} format={formatEur} />
                        </div>
                        {m.currency !== 'EUR' && (
                          <div className="text-[10px] text-zinc-500">
                            {m.price} {m.currency}
                          </div>
                        )}
                        <div
                          className={`text-xs font-semibold flex items-center justify-end gap-0.5 ${
                            m.changePct24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {m.changePct24h >= 0 ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : (
                            <TrendingDown className="w-3 h-3" />
                          )}
                          <AnimatedValue
                            value={m.changePct24h}
                            format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`}
                            showDelta={false}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="panel-card xl:col-span-7 p-6 overflow-y-auto space-y-5">
              {!active ? (
                <div className="h-full flex items-center justify-center text-sm text-zinc-500">
                  Sélectionnez un actif pour afficher son rapport quantitatif complet.
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-xl font-extrabold text-white font-mono">{active.symbol}</h2>
                        <ActionBadge action={active.action} />
                        <ReliabilityBadge grade={active.reliabilityGrade} score={active.reliabilityScore} />
                        <DataSourceBadge source={active.dataSource} />
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">{active.name}</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-2xl font-extrabold text-white">
                        <AnimatedValue value={active.priceEur} format={formatEur} />
                      </div>
                      {active.currency !== 'EUR' && (
                        <div className="text-[11px] text-zinc-400">
                          Cours natif : {active.price} {active.currency} (1€ = {snapshot.eurUsdRate}$)
                        </div>
                      )}
                      <div className="text-xs text-emerald-400 font-bold mt-0.5">
                        Probabilité calibrée :{' '}
                        <AnimatedValue value={active.winProbability} suffix="%" decimals={1} />
                      </div>
                    </div>
                  </div>

                  {/* LIVE SUDDEN DROP, UNFAVORABLE SIGNAL & CEO NEWS ALERTS */}
                  {(() => {
                    const activeAlerts = getMarketContextAlerts(active, snapshot.news);
                    if (activeAlerts.length === 0) return null;
                    const hasDanger = activeAlerts.some(
                      (a) => a.severity === 'CRITICAL' || a.severity === 'WARNING'
                    );
                    return (
                      <div
                        className={`rounded-2xl p-4 border space-y-2.5 ${
                          hasDanger
                            ? 'bg-rose-500/10 border-rose-500/35'
                            : 'bg-emerald-500/10 border-emerald-500/30'
                        }`}
                      >
                        <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                          <AlertTriangle
                            className={`w-4 h-4 ${hasDanger ? 'text-rose-400' : 'text-emerald-400'}`}
                          />
                          Alertes &amp; Actualités en Direct sur {active.symbol}
                        </div>
                        <div className="space-y-2">
                          {activeAlerts.map((al) => (
                            <div
                              key={al.id}
                              className="rounded-xl bg-black/40 border border-white/[0.07] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mb-1 ${
                                    al.severity === 'CRITICAL'
                                      ? 'bg-rose-500/25 text-rose-200'
                                      : al.severity === 'WARNING'
                                        ? 'bg-amber-500/20 text-amber-200'
                                        : al.severity === 'POSITIVE'
                                          ? 'bg-emerald-500/20 text-emerald-200'
                                          : 'bg-sky-500/20 text-sky-200'
                                  }`}
                                >
                                  {al.badge}
                                </span>
                                <div className="text-zinc-200 leading-relaxed">{al.detail}</div>
                              </div>
                              {al.newsUrl && (
                                <button
                                  onClick={() => void window.oracleApi.openExternalUrl(al.newsUrl!)}
                                  className="text-[11px] font-bold text-orange-300 hover:text-orange-200 flex items-center gap-1 shrink-0 mt-1"
                                >
                                  Lire <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="rounded-2xl bg-black/45 border border-white/[0.07] p-4">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-2">
                      <span>Historique 110 séances + Stop-Loss ATR &amp; Cible TP2</span>
                      <span className="tabular-nums">
                        SL <strong className="text-rose-400">{active.stopLoss}</strong> • TP1{' '}
                        <strong className="text-orange-300">{active.takeProfit1}</strong> • TP2{' '}
                        <strong className="text-emerald-400">{active.takeProfit2}</strong> (R/R {active.riskRewardRatio})
                      </span>
                    </div>
                    <div className="h-44 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={active.candles}>
                          <defs>
                            <linearGradient id="pxGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#FF6B1A" stopOpacity={0.32} />
                              <stop offset="95%" stopColor="#FF6B1A" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="date" stroke="#52525B" fontSize={10} minTickGap={25} tickLine={false} />
                          <YAxis stroke="#52525B" fontSize={10} domain={['auto', 'auto']} tickLine={false} width={54} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#111116',
                              border: '1px solid rgba(255,107,26,0.35)',
                              borderRadius: '10px',
                              fontSize: '11px',
                            }}
                          />
                          <ReferenceLine y={active.stopLoss} stroke="#F43F5E" strokeDasharray="4 4" />
                          <ReferenceLine y={active.takeProfit2} stroke="#10B981" strokeDasharray="4 4" />
                          <Area type="monotone" dataKey="close" name="Clôture" stroke="#FF6B1A" strokeWidth={2} fill="url(#pxGrad)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Décomposition 5 Facteurs Quantitatifs (Score : {active.compositeScore}/100)
                    </h3>
                    {active.subModels.map((sm) => (
                      <div key={sm.name} className="rounded-xl bg-black/35 border border-white/[0.06] p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-200">{sm.name}</span>
                          <span
                            className={`font-mono font-bold ${
                              sm.score >= 60 ? 'text-emerald-400' : sm.score <= 40 ? 'text-rose-400' : 'text-orange-300'
                            }`}
                          >
                            {sm.score}/100
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full bar-smooth ${
                              sm.score >= 60 ? 'bg-emerald-400' : sm.score <= 40 ? 'bg-rose-400' : 'bg-[#FF6B1A]'
                            }`}
                            style={{ width: `${sm.score}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1">{sm.detail}</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                    <div className="rounded-xl bg-black/40 border border-white/[0.07] p-3">
                      <div className="text-[10px] text-zinc-400">Win Rate Backtest 1A</div>
                      <div className="text-sm font-bold text-emerald-300 mt-0.5">{active.backtest.winRate}%</div>
                      <div className="text-[10px] text-zinc-500">{active.backtest.trades} signaux</div>
                    </div>
                    <div className="rounded-xl bg-black/40 border border-white/[0.07] p-3">
                      <div className="text-[10px] text-zinc-400">Profit Factor</div>
                      <div className="text-sm font-bold text-orange-300 mt-0.5">{active.backtest.profitFactor}x</div>
                      <div className="text-[10px] text-zinc-500">Espérance {active.backtest.expectancyPct}%</div>
                    </div>
                    <div className="rounded-xl bg-black/40 border border-white/[0.07] p-3">
                      <div className="text-[10px] text-zinc-400">Sharpe / Sortino</div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {active.indicators.sharpeRatio} / {active.indicators.sortinoRatio}
                      </div>
                      <div className="text-[10px] text-zinc-500">Hurst {active.indicators.hurstExponent}</div>
                    </div>
                    <div className="rounded-xl bg-black/40 border border-white/[0.07] p-3">
                      <div className="text-[10px] text-zinc-400">Volatilité / Max DD</div>
                      <div className="text-sm font-bold text-amber-300 mt-0.5">
                        {active.indicators.annualizedVolatilityPct}% / -{active.indicators.maxDrawdown1YPct}%
                      </div>
                      <div className="text-[10px] text-zinc-500">VaR 95%/j : -{active.indicators.var95DailyPct}%</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-black/35 border border-white/[0.07] p-3.5 space-y-1.5">
                      <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Arguments Quantitatifs
                      </div>
                      {active.rationale.map((r, i) => (
                        <p key={i} className="text-zinc-300 text-[11px] leading-relaxed">• {r}</p>
                      ))}
                    </div>
                    <div className="rounded-xl bg-black/35 border border-white/[0.07] p-3.5 space-y-1.5">
                      <div className="font-bold text-orange-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" /> Fiabilité ({active.reliabilityGrade}) &amp; Risques
                      </div>
                      {active.reliabilityReasons.map((r, i) => (
                        <p key={i} className="text-zinc-300 text-[11px] leading-relaxed">• {r}</p>
                      ))}
                      {active.riskWarnings.map((w, i) => (
                        <p key={`w-${i}`} className="text-amber-300/90 text-[11px] leading-relaxed">⚠ {w}</p>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-gradient-to-r from-orange-500/12 to-black/40 border border-orange-500/35 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-white">
                          Exécuter une position sur {active.symbol} ({snapshot.config.broker})
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Cash disponible : {formatEur(snapshot.paperCashEur)} • Stop-Loss @ {active.stopLoss} • TP @ {active.takeProfit2}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={10}
                          step={50}
                          value={tradeAmount}
                          onChange={(e) => setTradeAmount(e.target.value)}
                          className="w-28 px-3 py-1.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white font-mono tabular-nums"
                        />
                        <span className="text-xs text-zinc-400">€</span>
                        <button
                          onClick={handleExecuteTrade}
                          className="btn-solar px-4 py-1.5 rounded-full font-bold text-xs flex items-center gap-1.5"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" /> Acheter
                        </button>
                      </div>
                    </div>
                    {tradeFeedback && (
                      <div className={`mt-2 text-xs font-medium ${tradeFeedback.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {tradeFeedback.msg}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
