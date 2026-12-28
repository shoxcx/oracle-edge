import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  Flame,
  KeyRound,
  Layers,
  Plus,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  AppSnapshot,
  BettingMarketPick,
  BookmakerId,
  SmartParlayProposal,
  SportFixtureAnalysis,
  SportKey,
  SportMarketCategory,
} from '../../shared/types';
import { BOOKMAKER_CATALOG, getBookmakerProfile } from '../../engine/bookmakers';
import { evaluateCustomParlay } from '../../engine/sportsQuant';
import {
  DataSourceBadge,
  formatEur,
  formatMatchDateTime,
  ReliabilityBadge,
  SPORT_META,
  SportBadge,
} from '../components/Badges';

interface SportsViewProps {
  snapshot: AppSnapshot;
  selected: SportFixtureAnalysis | null;
  onSelect: (s: SportFixtureAnalysis) => void;
  onSnapshotChange: (s: AppSnapshot) => void;
  onOpenCapitalModal: () => void;
}

const ALL_SPORTS: SportKey[] = ['FOOT', 'BASKET', 'NHL', 'NFL', 'TENNIS', 'RUGBY'];
type SportsModeTab = 'COMBINES' | 'CUSTOM_BUILDER' | 'COMPARATOR' | 'MATCHS';
type ParlayCategoryFilter = 'ALL' | 'SAFE' | 'BALANCED' | 'VALUE' | 'FOOT_ONLY' | 'US_SPORTS' | 'RUGBY_ONLY' | 'BOOSTER_BOLD';
type ScheduleFilter = 'ALL' | 'LIVE_NOW' | 'TODAY' | 'UPCOMING';

const MARKET_CAT_OPTIONS: Array<{ key: 'ALL' | SportMarketCategory; label: string }> = [
  { key: 'ALL', label: 'Tous types de paris' },
  { key: 'VICTORY', label: '🏆 Choix de Victoire' },
  { key: 'DOUBLE_CHANCE', label: '🛡️ Double Chance (1X/X2)' },
  { key: 'GOALS_TOTAL', label: '⚽ Plus / Moins Buts & Pts' },
  { key: 'BTTS', label: '🎯 Les 2 marquent' },
  { key: 'HANDICAP', label: '📊 Handicap / Spread' },
];

const PLUS_VALUE_STEPS = [0, 15, 30, 50, 100, 150, 250];

interface CustomLegItem {
  fixtureId: string;
  pickId: string;
}

export const SportsView: React.FC<SportsViewProps> = ({
  snapshot,
  selected,
  onSelect,
  onSnapshotChange,
  onOpenCapitalModal,
}) => {
  const [modeTab, setModeTab] = useState<SportsModeTab>('COMBINES');
  const [parlayCat, setParlayCat] = useState<ParlayCategoryFilter>('ALL');
  const [minPlusValuePct, setMinPlusValuePct] = useState<number>(15);
  const [onlySafe45, setOnlySafe45] = useState<boolean>(false);
  const [marketCatFilter, setMarketCatFilter] = useState<'ALL' | SportMarketCategory>('ALL');
  const [sportSearch, setSportSearch] = useState('');

  const [sportFilter, setSportFilter] = useState<'ALL' | SportKey>('ALL');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('ALL');
  const [onlyValueBets, setOnlyValueBets] = useState(false);

  const [builderSearch, setBuilderSearch] = useState('');
  const [builderSport, setBuilderSport] = useState<'ALL' | SportKey>('ALL');
  const [customStake, setCustomStake] = useState('');
  const [parlayStakes, setParlayStakes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [customLegs, setCustomLegs] = useState<CustomLegItem[]>([]);
  const [customParlayStake, setCustomParlayStake] = useState('20');
  const [quickOddsKey, setQuickOddsKey] = useState('');
  const [savingOddsKey, setSavingOddsKey] = useState(false);

  const activeBookmakerId: BookmakerId = snapshot.config.preferredBookmaker || 'ALL';
  const activeBookmaker = getBookmakerProfile(activeBookmakerId);
  const favFixtures = snapshot.config.favoriteFixtureIds || [];

  async function handleSelectBookmaker(bmId: BookmakerId) {
    const updated = await window.oracleApi.updateConfig({ preferredBookmaker: bmId });
    onSnapshotChange(updated);
    setFeedback({
      ok: true,
      msg: `Plateforme active : ${getBookmakerProfile(bmId).name} — cotes, avantages et combinés recalculés.`,
    });
  }

  async function handleSaveQuickOddsKey(e: React.FormEvent) {
    e.preventDefault();
    if (!quickOddsKey.trim()) return;
    setSavingOddsKey(true);
    try {
      await window.oracleApi.saveVaultCredentials({ oddsApiKey: quickOddsKey.trim() });
      const refreshed = await window.oracleApi.scanNow();
      onSnapshotChange(refreshed);
      setQuickOddsKey('');
      setFeedback({
        ok: true,
        msg: 'Clé The Odds API chiffrée et synchronisée : cotes réelles Winamax / Betclic / Unibet / ParionsSport / Pinnacle actives !',
      });
    } finally {
      setSavingOddsKey(false);
    }
  }

  const countsBySport = useMemo(() => {
    const map: Record<SportKey, number> = { FOOT: 0, BASKET: 0, NHL: 0, NFL: 0, TENNIS: 0, RUGBY: 0 };
    for (const s of snapshot.sports) map[s.sport]++;
    return map;
  }, [snapshot.sports]);

  const liveNowCount = useMemo(() => {
    return snapshot.sports.filter((s) => formatMatchDateTime(s.startTime, s.status, s.statusDetail).isLive).length;
  }, [snapshot.sports]);

  // Smart Combinés filtering: Plus-Value %, Safe >= 45%, Market Category, Category, Search!
  const filteredParlays = useMemo(() => {
    const q = sportSearch.trim().toLowerCase();
    return snapshot.parlayProposals.filter((p) => {
      if (parlayCat !== 'ALL') {
        if (parlayCat === 'BOOSTER_BOLD') {
          if (p.tier !== 'BOOSTER' && p.tier !== 'BOLD') return false;
        } else if (p.tier !== parlayCat) {
          return false;
        }
      }
      if (p.plusValuePct < minPlusValuePct) return false;
      if (onlySafe45 && p.effectiveWinProbWithPerksPct < 45) return false;
      if (marketCatFilter !== 'ALL') {
        // Keep parlays where EVERY leg (or at least majority for mixed) matches the requested market type
        const allMatch = p.legs.every((l) => l.marketCategory === marketCatFilter);
        if (!allMatch) return false;
      }
      if (q) {
        const hitTitle = p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q);
        const hitLeg = p.legs.some(
          (l) =>
            l.matchLabel.toLowerCase().includes(q) ||
            l.selection.toLowerCase().includes(q) ||
            l.league.toLowerCase().includes(q)
        );
        if (!hitTitle && !hitLeg) return false;
      }
      return true;
    });
  }, [snapshot.parlayProposals, parlayCat, minPlusValuePct, onlySafe45, marketCatFilter, sportSearch]);

  // Helper to get the best matching pick for a fixture under the active marketCatFilter
  function getDisplayedPick(fx: SportFixtureAnalysis): BettingMarketPick {
    if (marketCatFilter === 'ALL') return fx.bestPick;
    const match = fx.allPicks.find((p) => p.marketCategory === marketCatFilter);
    return match || fx.bestPick;
  }

  const filteredMatches = useMemo(() => {
    const q = sportSearch.trim().toLowerCase();
    return snapshot.sports
      .filter((fx) => {
        if (sportFilter !== 'ALL' && fx.sport !== sportFilter) return false;
        const dtInfo = formatMatchDateTime(fx.startTime, fx.status, fx.statusDetail);
        if (scheduleFilter === 'LIVE_NOW' && !dtInfo.isLive) return false;
        if (scheduleFilter === 'TODAY' && !dtInfo.isToday) return false;
        if (scheduleFilter === 'UPCOMING' && dtInfo.isLive) return false;
        if (marketCatFilter !== 'ALL' && !fx.allPicks.some((p) => p.marketCategory === marketCatFilter)) {
          return false;
        }
        if (onlyValueBets && !getDisplayedPick(fx).isValueBet) return false;
        if (q) {
          if (
            !fx.homeTeam.toLowerCase().includes(q) &&
            !fx.awayTeam.toLowerCase().includes(q) &&
            !fx.league.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const fa = favFixtures.includes(a.id) ? 1 : 0;
        const fb = favFixtures.includes(b.id) ? 1 : 0;
        if (fb !== fa) return fb - fa;
        return Date.parse(a.startTime) - Date.parse(b.startTime);
      });
  }, [snapshot.sports, sportFilter, scheduleFilter, marketCatFilter, onlyValueBets, sportSearch, favFixtures]);

  const activeMatch = useMemo(() => {
    if (selected) {
      const fresh = snapshot.sports.find((s) => s.id === selected.id);
      if (fresh) return fresh;
    }
    return filteredMatches[0] || snapshot.sports[0] || null;
  }, [selected, snapshot.sports, filteredMatches]);

  const resolvedCustomLegs = useMemo(() => {
    return customLegs
      .map((item) => {
        const fx = snapshot.sports.find((s) => s.id === item.fixtureId);
        const pick = fx?.allPicks.find((p) => p.id === item.pickId) || fx?.bestPick;
        return fx && pick ? { fx, pick } : null;
      })
      .filter((x): x is { fx: SportFixtureAnalysis; pick: BettingMarketPick } => x !== null);
  }, [customLegs, snapshot.sports]);

  const customEval = useMemo(() => {
    return evaluateCustomParlay(
      resolvedCustomLegs,
      Math.max(1, Number(customParlayStake) || 10),
      Math.max(20, snapshot.sportsCashEur || snapshot.config.sportsBankrollEur || 200),
      activeBookmakerId
    );
  }, [resolvedCustomLegs, customParlayStake, snapshot.sportsCashEur, snapshot.config.sportsBankrollEur, activeBookmakerId]);

  const builderFixtures = useMemo(() => {
    const q = builderSearch.trim().toLowerCase();
    return snapshot.sports.filter((fx) => {
      if (builderSport !== 'ALL' && fx.sport !== builderSport) return false;
      if (
        q &&
        !fx.homeTeam.toLowerCase().includes(q) &&
        !fx.awayTeam.toLowerCase().includes(q) &&
        !fx.league.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [snapshot.sports, builderSport, builderSearch]);

  function addCustomLeg(fx: SportFixtureAnalysis, pick: BettingMarketPick) {
    setCustomLegs((prev) => {
      const cleaned = prev.filter((l) => l.fixtureId !== fx.id);
      return [...cleaned, { fixtureId: fx.id, pickId: pick.id }];
    });
    setFeedback({
      ok: true,
      msg: `Ajouté au combiné sur-mesure : ${pick.selection} (@${pick.bookmakerOdds.toFixed(2)})`,
    });
  }

  async function handlePlaceSingle(fx: SportFixtureAnalysis, pick: BettingMarketPick) {
    const stake = Number(customStake) > 0 ? Number(customStake) : pick.recommendedStakeEur;
    const res = await window.oracleApi.placeSportsBet(fx.id, pick.id, Math.max(1, stake));
    onSnapshotChange(res.snapshot);
    setFeedback({ ok: res.ok, msg: res.message });
  }

  async function handlePlaceSmartParlay(parlay: SmartParlayProposal) {
    const raw = parlayStakes[parlay.id];
    const stake = raw !== undefined && Number(raw) > 0 ? Number(raw) : parlay.recommendedStakeEur;
    const res = await window.oracleApi.placeParlayBet(parlay.id, Math.max(1, stake));
    onSnapshotChange(res.snapshot);
    setFeedback({ ok: res.ok, msg: res.message });
  }

  async function handlePlaceCustomParlay() {
    if (resolvedCustomLegs.length === 0) return;
    const res = await window.oracleApi.placeCustomParlayBet(
      resolvedCustomLegs.map((l) => ({ fixtureId: l.fx.id, pickId: l.pick.id })),
      Math.max(1, Number(customParlayStake) || 10),
      activeBookmakerId
    );
    onSnapshotChange(res.snapshot);
    setFeedback({ ok: res.ok, msg: res.message });
  }

  const comparatorRows = useMemo(() => {
    const q = sportSearch.trim().toLowerCase();
    return snapshot.sports
      .filter((fx) => !q || fx.homeTeam.toLowerCase().includes(q) || fx.awayTeam.toLowerCase().includes(q) || fx.league.toLowerCase().includes(q))
      .map((fx) => {
        const pick = getDisplayedPick(fx);
        const quotes = pick.bookmakerQuotes || [];
        const bestQ = quotes[0];
        const bestOdds = bestQ ? bestQ.odds : pick.bookmakerOdds;
        let recommendedPlatform = bestQ ? bestQ.bookmakerName : 'DraftKings / Marché';
        let highlightPerk = pick.activePerks[0]?.title;
        if (fx.sport === 'FOOT' && pick.marketCategory === 'VICTORY' && !pick.selection.includes('Nul')) {
          recommendedPlatform = 'Winamax / Betclic (2 buts = Win)';
          highlightPerk = '2 Buts d’avance = Pari Gagné (+3.1% prob. réelle)';
        } else if (fx.sport === 'BASKET' && pick.marketCategory === 'VICTORY') {
          highlightPerk = 'Winamax +20 pts d’avance = Pari Gagné (+1.9% prob.)';
        }
        return {
          fx,
          pick,
          bestQuoteName: bestQ ? bestQ.bookmakerName : pick.bookmaker,
          bestOdds,
          recommendedPlatform,
          highlightPerk,
        };
      });
  }, [snapshot.sports, sportSearch, marketCatFilter]);

  return (
    <div className="h-full flex flex-col gap-5 max-w-[1560px] mx-auto">
      {/* PLATFORM / BOOKMAKER SELECTOR BAR + LIVE REFRESH BADGE */}
      <div className="panel-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-zinc-400 mr-1">Plateforme :</span>
            {BOOKMAKER_CATALOG.map((bm) => {
              const isSelected = activeBookmakerId === bm.id;
              const hasLiveKey = !bm.requiresOddsApiKey || snapshot.vaultStatus.oddsApiConfigured;
              return (
                <button
                  key={bm.id}
                  onClick={() => handleSelectBookmaker(bm.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#FF6B1A] text-white border-[#FF6B1A] shadow-[0_0_16px_rgba(255,107,26,0.4)]'
                      : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:border-orange-500/40 hover:text-white'
                  }`}
                >
                  <span>{bm.shortName}</span>
                  {bm.id !== 'ALL' && (
                    <span className={`w-1.5 h-1.5 rounded-full ${hasLiveKey ? 'bg-emerald-300' : 'bg-zinc-500'}`} />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-semibold text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Cotes temps réel ({snapshot.config.scanIntervalSeconds}s)
            </span>
            <button
              onClick={onOpenCapitalModal}
              className="px-3.5 py-1.5 rounded-full bg-black/45 hover:bg-white/[0.07] border border-orange-500/35 text-xs flex items-center gap-2 tabular-nums transition"
            >
              <Wallet className="w-3.5 h-3.5 text-orange-400" />
              <strong className="text-white font-mono">{formatEur(snapshot.sportsCashEur)}</strong>
            </button>
          </div>
        </div>

        {/* Highlighted Bookmaker Perks Strip */}
        {activeBookmaker.perks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
            <span className="text-[11px] font-bold text-orange-300 flex items-center gap-1">
              <Award className="w-3.5 h-3.5" /> Avantages {activeBookmaker.shortName} :
            </span>
            {activeBookmaker.perks.map((pk) => (
              <span
                key={pk.id}
                title={pk.description}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-500/15 border border-orange-500/35 text-[11px] text-orange-200 font-semibold"
              >
                <Zap className="w-3 h-3 text-[#FF6B1A]" />
                {pk.title}
                {pk.earlyPayoutProbBoostPct && (
                  <span className="text-emerald-300 font-bold">(+{pk.earlyPayoutProbBoostPct}% win)</span>
                )}
              </span>
            ))}
          </div>
        )}

        {activeBookmaker.requiresOddsApiKey && !snapshot.vaultStatus.oddsApiConfigured && (
          <form
            onSubmit={handleSaveQuickOddsKey}
            className="rounded-xl bg-orange-500/10 border border-orange-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 text-orange-200">
              <KeyRound className="w-4 h-4 text-[#FF6B1A] shrink-0" />
              <span>
                <strong>Cotes 100% Réelles :</strong> pour charger les cotes exactes de{' '}
                <strong>{activeBookmaker.name}</strong> (en plus de DraftKings/ESPN gratuit), collez votre clé gratuite{' '}
                <span className="underline">the-odds-api.com</span> :
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={quickOddsKey}
                onChange={(e) => setQuickOddsKey(e.target.value)}
                placeholder="Clé The Odds API..."
                className="px-3 py-1.5 rounded-full bg-black/60 border border-white/15 text-xs text-white w-48 focus:outline-none focus:border-orange-400"
              />
              <button type="submit" disabled={savingOddsKey} className="btn-solar px-3.5 py-1.5 rounded-full text-xs font-bold">
                {savingOddsKey ? 'Sync...' : 'Activer'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Sub-Tabs + Global Match Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { key: 'COMBINES' as SportsModeTab, label: `Combinés IA (${filteredParlays.length}/${snapshot.parlayProposals.length})`, icon: Sparkles },
            { key: 'CUSTOM_BUILDER' as SportsModeTab, label: `Combiné Sur-Mesure (${resolvedCustomLegs.length})`, icon: Layers },
            { key: 'COMPARATOR' as SportsModeTab, label: 'Comparateur Multi-Sites', icon: Scale },
            { key: 'MATCHS' as SportsModeTab, label: `Matchs à venir & Direct (${snapshot.sports.length})`, icon: Trophy },
          ].map((t) => {
            const Icon = t.icon;
            const act = modeTab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setModeTab(t.key)}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 border transition ${
                  act
                    ? 'bg-white text-black border-white shadow-sm'
                    : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-orange-500/40 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${act ? 'text-[#FF6B1A]' : 'text-orange-400'}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Always-accessible Match / Team Search Bar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-orange-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={sportSearch}
            onChange={(e) => setSportSearch(e.target.value)}
            placeholder="Rechercher un match, équipe ou ligue..."
            className="pl-9 pr-4 py-2 rounded-full bg-[#111116] border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 w-72"
          />
        </div>
      </div>

      {/* Market Type Filter Bar (Victoire / Double Chance / Buts / BTTS / Handicap) */}
      {(modeTab === 'COMBINES' || modeTab === 'MATCHS' || modeTab === 'COMPARATOR') && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider mr-1">Type de pari :</span>
          {MARKET_CAT_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              onClick={() => setMarketCatFilter(opt.key)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                marketCatFilter === opt.key
                  ? 'bg-orange-500/20 text-orange-200 border-orange-500/50'
                  : 'bg-[#111116] text-zinc-400 border-white/[0.07] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between border ${
            feedback.ok
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100 text-base">
            ×
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: COMBINÉS IA WITH PLUS-VALUE FILTER, >=45% SAFE & BOLD HEADER */}
      {/* =================================================================== */}
      {modeTab === 'COMBINES' && (
        <div className="flex-1 overflow-y-auto space-y-5 pr-1 pb-6">
          {/* Plus-Value Filter + Safe >= 45% Win Toggle + Category Pills */}
          <div className="panel-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-zinc-300 mr-1">Plus-value minimum :</span>
                {PLUS_VALUE_STEPS.map((step) => (
                  <button
                    key={step}
                    onClick={() => setMinPlusValuePct(step)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition tabular-nums ${
                      minPlusValuePct === step
                        ? 'bg-[#FF6B1A] text-white border-[#FF6B1A] shadow-[0_0_12px_rgba(255,107,26,0.35)]'
                        : 'bg-black/40 text-zinc-300 border-white/[0.08] hover:border-orange-500/40'
                    }`}
                  >
                    {step === 0 ? 'Toutes' : `+${step}%`}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setOnlySafe45((v) => !v)}
                className={`px-4 py-1.5 rounded-full text-xs font-extrabold border transition flex items-center gap-1.5 ${
                  onlySafe45
                    ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.4)]'
                    : 'bg-emerald-500/12 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/20'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Safe uniquement (≥ 45% de chances de gagner)
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-white/[0.06]">
              {(
                [
                  { k: 'ALL', l: 'Toutes catégories' },
                  { k: 'SAFE', l: '🛡️ Sécurisés & Double Chance' },
                  { k: 'BALANCED', l: '⚖️ Équilibrés & Buts' },
                  { k: 'VALUE', l: '💎 Value +EV' },
                  { k: 'FOOT_ONLY', l: '⚽ Spécial Foot' },
                  { k: 'US_SPORTS', l: '🏀🏒🏈 Sports US' },
                  { k: 'RUGBY_ONLY', l: '🏉 Rugby' },
                  { k: 'BOOSTER_BOLD', l: '🔥 Boosters & Grosses Cotes' },
                ] as Array<{ k: ParlayCategoryFilter; l: string }>
              ).map((c) => (
                <button
                  key={c.k}
                  onClick={() => setParlayCat(c.k)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition ${
                    parlayCat === c.k
                      ? 'bg-white/15 text-white border-white/25'
                      : 'bg-transparent text-zinc-400 border-white/[0.06] hover:text-white'
                  }`}
                >
                  {c.l}
                </button>
              ))}
            </div>
          </div>

          {filteredParlays.length === 0 ? (
            <div className="panel-card p-12 text-center space-y-3">
              <p className="text-sm font-bold text-white">
                Aucun combiné ne cumule à la fois +{minPlusValuePct}% de plus-value, ≥ 45% de gain et vos filtres actuels.
              </p>
              <p className="text-xs text-zinc-400">
                Astuce : baissez légèrement la plus-value minimum (ex. +30% ou +50%) ou passez sur « Tous types de paris » pour voir les combinés Double Chance haute sécurité.
              </p>
              <button
                onClick={() => {
                  setMinPlusValuePct(15);
                  setMarketCatFilter('ALL');
                  setParlayCat('ALL');
                  setSportSearch('');
                }}
                className="btn-solar px-4 py-2 rounded-full text-xs font-bold"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {filteredParlays.map((parlay) => {
                const stakeVal =
                  parlayStakes[parlay.id] !== undefined
                    ? parlayStakes[parlay.id]
                    : String(parlay.recommendedStakeEur);
                const numericStake = Math.max(1, Number(stakeVal) || parlay.recommendedStakeEur);
                const dynPayout = numericStake * parlay.combinedOdds;
                const dynProfit = dynPayout - numericStake;
                const boostedPayout = numericStake + dynProfit * (1 + parlay.comboBoostPct / 100);
                const isSafeZone = parlay.effectiveWinProbWithPerksPct >= 45;

                return (
                  <div
                    key={parlay.id}
                    className={`panel-card overflow-hidden flex flex-col justify-between transition ${
                      isSafeZone ? 'border-emerald-500/30 hover:border-emerald-400/55' : 'hover:border-orange-500/40'
                    }`}
                  >
                    {/* HIGH-VISIBILITY HERO HEADER STRIP — Instant 0.5s scan! */}
                    <div className="bg-gradient-to-r from-[#17171F] via-[#13131A] to-[#1A1412] border-b border-white/[0.08] p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {isSafeZone && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold uppercase">
                                ✓ SAFE ≥ 45%
                              </span>
                            )}
                            <ReliabilityBadge grade={parlay.reliabilityGrade} score={parlay.reliabilityScore} compact />
                            {parlay.activePerks.slice(0, 2).map((pk) => (
                              <span
                                key={pk.id}
                                className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-200 text-[10px] font-bold"
                              >
                                ⚡ {pk.badge}
                              </span>
                            ))}
                          </div>
                          <h3 className="text-lg font-extrabold text-white mt-2 leading-snug">{parlay.title}</h3>
                          <p className="text-xs text-zinc-400 mt-0.5">{parlay.subtitle}</p>
                        </div>
                      </div>

                      {/* 4 GIANT HIGH-CONTRAST METRIC BLOCKS */}
                      <div className="grid grid-cols-4 gap-2.5 tabular-nums">
                        <div className="rounded-2xl bg-black/55 border border-orange-500/35 px-3 py-2.5 text-center">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Cote</div>
                          <div className="text-xl font-black font-mono text-[#FF8A3D] mt-0.5">
                            @{parlay.combinedOdds.toFixed(2)}
                          </div>
                        </div>

                        <div className="rounded-2xl bg-black/55 border border-emerald-500/35 px-3 py-2.5 text-center">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Plus-Value</div>
                          <div className="text-xl font-black text-emerald-400 mt-0.5">+{parlay.plusValuePct}%</div>
                        </div>

                        <div className="rounded-2xl bg-black/55 border border-white/10 px-3 py-2.5 text-center">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Chances Win</div>
                          <div
                            className={`text-xl font-black mt-0.5 ${
                              parlay.effectiveWinProbWithPerksPct >= 45
                                ? 'text-emerald-400'
                                : parlay.effectiveWinProbWithPerksPct >= 25
                                  ? 'text-orange-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {parlay.effectiveWinProbWithPerksPct}%
                          </div>
                        </div>

                        <div className="rounded-2xl bg-black/55 border border-white/10 px-3 py-2.5 text-center">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Gain Net</div>
                          <div className="text-lg font-black text-white mt-0.5">
                            +{dynProfit.toFixed(0)} €
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card Body: Legs with Exact French Date & Time */}
                    <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                      <div className="space-y-2.5">
                        {parlay.legs.map((leg, i) => {
                          const dtInfo = formatMatchDateTime(leg.startTime, leg.status);
                          return (
                            <div
                              key={leg.pickId}
                              className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[10px] font-mono text-zinc-500">#{i + 1}</span>
                                  <span>{SPORT_META[leg.sport].emoji}</span>
                                  <span className="text-xs font-bold text-white truncate">{leg.selection}</span>
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.07] text-zinc-300">
                                    {leg.marketType}
                                  </span>
                                </div>
                                <div className="text-[11px] text-zinc-400 mt-1 flex items-center gap-2 flex-wrap">
                                  <span className="truncate">{leg.matchLabel}</span>
                                  <span className="text-zinc-600">•</span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
                                      dtInfo.isLive ? 'text-rose-400' : 'text-orange-300'
                                    }`}
                                  >
                                    <Calendar className="w-3 h-3" />
                                    {dtInfo.label}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <div className="text-sm font-extrabold font-mono text-[#FF8A3D]">
                                  @{leg.odds.toFixed(2)}
                                </div>
                                <div className="text-[11px] font-bold text-emerald-400">
                                  Win {leg.effectiveWinProbPct}%
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        <div className="rounded-xl bg-orange-500/[0.07] border border-orange-500/20 px-3.5 py-2.5 text-[11px] text-zinc-300">
                          <strong className="text-orange-300">Conseil IA :</strong> {parlay.aiAdvice}
                        </div>
                      </div>

                      {/* Bottom Interactive Stake + Follow */}
                      <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3 tabular-nums">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-400">Mise (€) :</span>
                          <input
                            type="number"
                            min={1}
                            step={5}
                            value={stakeVal}
                            onChange={(e) =>
                              setParlayStakes((prev) => ({ ...prev, [parlay.id]: e.target.value }))
                            }
                            className="w-24 px-3 py-1.5 rounded-xl bg-black/60 border border-white/15 text-sm font-bold font-mono text-white"
                          />
                        </div>
                        <div className="text-right">
                          <div className="text-xs text-zinc-400">
                            Total : <strong className="text-white">{formatEur(dynPayout)}</strong>
                            {parlay.comboBoostPct > 0 && (
                              <span className="text-orange-300 ml-1">(Boosté {formatEur(boostedPayout)})</span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            Perte prob. {(100 - parlay.effectiveWinProbWithPerksPct).toFixed(1)}% • EV{' '}
                            {parlay.combinedEvPct >= 0 ? '+' : ''}
                            {parlay.combinedEvPct}%
                          </div>
                        </div>
                        <button
                          onClick={() => handlePlaceSmartParlay(parlay)}
                          className="btn-solar px-4 py-2 rounded-full text-xs font-bold"
                        >
                          Suivre
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: COMBINÉ SUR-MESURE WITH FULL AI ANALYSIS                     */}
      {/* =================================================================== */}
      {modeTab === 'CUSTOM_BUILDER' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 flex-1 min-h-0">
          <div className="panel-card xl:col-span-5 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">1. Sélectionnez vos matchs réels</h3>
                <span className="text-[11px] text-zinc-500">{builderFixtures.length} matchs</span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={builderSearch}
                  onChange={(e) => setBuilderSearch(e.target.value)}
                  placeholder="Rechercher équipe ou ligue..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setBuilderSport('ALL')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    builderSport === 'ALL' ? 'bg-[#FF6B1A] text-white' : 'bg-white/[0.05] text-zinc-400'
                  }`}
                >
                  Tous
                </button>
                {ALL_SPORTS.filter((sp) => countsBySport[sp] > 0).map((sp) => (
                  <button
                    key={sp}
                    onClick={() => setBuilderSport(sp)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      builderSport === sp ? 'bg-[#FF6B1A] text-white' : 'bg-white/[0.05] text-zinc-400'
                    }`}
                  >
                    {SPORT_META[sp].emoji} {SPORT_META[sp].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-white/[0.06] p-3 space-y-2.5">
              {builderFixtures.map((fx) => {
                const selectedLeg = customLegs.find((l) => l.fixtureId === fx.id);
                const dtInfo = formatMatchDateTime(fx.startTime, fx.status, fx.statusDetail);
                return (
                  <div key={fx.id} className="pt-2.5 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-white truncate">
                        {SPORT_META[fx.sport].emoji} {fx.homeTeam} vs {fx.awayTeam}
                      </span>
                      <span className={`text-[10px] font-semibold shrink-0 ${dtInfo.isLive ? 'text-rose-400' : 'text-orange-300'}`}>
                        {dtInfo.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {fx.allPicks.slice(0, 4).map((pk) => {
                        const isPicked = selectedLeg?.pickId === pk.id;
                        return (
                          <button
                            key={pk.id}
                            onClick={() => addCustomLeg(fx, pk)}
                            className={`text-left px-2.5 py-2 rounded-xl border text-[11px] transition flex items-center justify-between gap-1.5 ${
                              isPicked
                                ? 'bg-orange-500/20 border-orange-500 text-white'
                                : 'bg-black/40 border-white/[0.06] text-zinc-300 hover:border-orange-500/40'
                            }`}
                          >
                            <span className="truncate font-medium">{pk.selection}</span>
                            <span className="font-mono font-bold text-orange-300 shrink-0">
                              @{pk.bookmakerOdds.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel-card xl:col-span-7 p-6 overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#FF6B1A]" />
                  2. Analyse IA Complète de votre Combiné Sur-Mesure
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Probabilités de gain &amp; perte, maillon faible, avantages bookmaker et optimisation IA en 1 clic.
                </p>
              </div>
              {resolvedCustomLegs.length > 0 && (
                <button
                  onClick={() => setCustomLegs([])}
                  className="px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Vider
                </button>
              )}
            </div>

            {!customEval ? (
              <div className="py-16 text-center space-y-3">
                <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
                <p className="text-sm font-semibold text-zinc-300">
                  Cliquez sur des matchs à gauche pour analyser votre ticket personnalisé.
                </p>
              </div>
            ) : (
              <>
                <div
                  className={`rounded-2xl p-4 border space-y-1.5 ${
                    customEval.verdict === 'EXCELLENT'
                      ? 'bg-emerald-500/12 border-emerald-500/40'
                      : customEval.verdict === 'SOLIDE'
                        ? 'bg-orange-500/12 border-orange-500/40'
                        : customEval.verdict === 'RISQUE'
                          ? 'bg-amber-500/12 border-amber-500/40'
                          : 'bg-rose-500/15 border-rose-500/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-sm font-extrabold text-white">{customEval.verdictLabel}</div>
                    <ReliabilityBadge grade={customEval.reliabilityGrade} score={customEval.reliabilityScore} />
                  </div>
                  <p className="text-xs text-zinc-200 leading-relaxed">{customEval.aiSummary}</p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4">
                    <div className="text-[11px] text-emerald-300 font-semibold">Proba. de GAIN</div>
                    <div className="text-2xl font-extrabold text-emerald-400 mt-1">{customEval.effectiveWinProbPct}%</div>
                  </div>
                  <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4">
                    <div className="text-[11px] text-rose-300 font-semibold">Proba. de PERTE</div>
                    <div className="text-2xl font-extrabold text-rose-400 mt-1">
                      {(100 - customEval.effectiveWinProbPct).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/45 border border-orange-500/30 p-4">
                    <div className="text-[11px] text-zinc-400">Cote / Plus-Value</div>
                    <div className="text-2xl font-extrabold font-mono text-[#FF8A3D] mt-1">
                      @{customEval.combinedOdds}
                    </div>
                    <div className="text-[10px] text-emerald-400 font-bold">
                      +{Math.round((customEval.combinedOdds - 1) * 100)}% plus-value
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/45 border border-white/10 p-4">
                    <div className="text-[11px] text-zinc-400">Mise IA Conseillée</div>
                    <div className="text-2xl font-extrabold text-white mt-1">
                      {formatEur(customEval.recommendedStakeEur)}
                    </div>
                  </div>
                </div>

                <div className="h-3 w-full rounded-full bg-rose-500/35 overflow-hidden flex">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-300"
                    style={{ width: `${Math.min(100, customEval.effectiveWinProbPct)}%` }}
                  />
                </div>

                {customEval.dropWeakestImpact && customEval.weakestLeg && (
                  <div className="rounded-2xl bg-orange-500/10 border border-orange-500/35 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-zinc-200">
                      <div className="font-bold text-orange-300 flex items-center gap-1.5">
                        <Zap className="w-4 h-4" /> Optimisation IA (Maillon faible)
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-300">
                        Retirer <strong>« {customEval.weakestLeg.selection} »</strong> ({customEval.weakestLeg.modelProbability}%) augmente vos chances de gain de{' '}
                        <strong className="text-emerald-400">+{customEval.dropWeakestImpact.gainWinProbPts} pts</strong> (→{' '}
                        <strong>{customEval.dropWeakestImpact.newWinProbPct}%</strong>) à{' '}
                        <strong className="font-mono text-orange-300">@{customEval.dropWeakestImpact.newCombinedOdds}</strong>.
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        setCustomLegs((prev) =>
                          prev.filter((l) => l.fixtureId !== customEval.dropWeakestImpact!.fixtureIdToRemove)
                        )
                      }
                      className="px-3.5 py-2 rounded-full bg-[#FF6B1A] hover:bg-[#FF7E33] text-white text-xs font-bold shrink-0"
                    >
                      Appliquer le conseil IA
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-2xl bg-black/35 border border-emerald-500/20 p-4 space-y-2">
                    <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Pourquoi jouer (Points forts)
                    </div>
                    {customEval.reasonsFor.map((r, i) => (
                      <p key={i} className="text-zinc-300 text-[11px] leading-relaxed">• {r}</p>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-black/35 border border-rose-500/25 p-4 space-y-2">
                    <div className="font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" /> Risques &amp; Pertes
                    </div>
                    {customEval.reasonsAgainst.map((r, i) => (
                      <p key={i} className="text-zinc-300 text-[11px] leading-relaxed">⚠ {r}</p>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-black/50 border border-orange-500/30 p-4 flex flex-wrap items-center justify-between gap-4 tabular-nums">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs text-zinc-400">Ma mise (€) :</span>
                    <input
                      type="number"
                      min={1}
                      value={customParlayStake}
                      onChange={(e) => setCustomParlayStake(e.target.value)}
                      className="w-24 px-3 py-2 rounded-xl bg-[#111116] border border-white/15 text-base font-bold font-mono text-white"
                    />
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-zinc-400">
                      Gain total : <strong className="text-white text-sm">{formatEur(customEval.potentialPayoutEur)}</strong>
                    </div>
                    <div className="text-xs font-extrabold text-emerald-400">
                      Net : +{formatEur(customEval.potentialProfitEur)}
                    </div>
                  </div>
                  <button onClick={handlePlaceCustomParlay} className="btn-solar px-5 py-2.5 rounded-full text-xs font-bold">
                    Suivre ce combiné
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: MULTI-SITE ODDS COMPARATOR                                   */}
      {/* =================================================================== */}
      {modeTab === 'COMPARATOR' && (
        <div className="flex-1 overflow-y-auto space-y-6 pr-1 pb-6">
          <div className="panel-card p-6 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-[#FF6B1A]" />
              Avantages &amp; Paiements Anticipés par Plateforme
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {BOOKMAKER_CATALOG.filter((b) => b.id !== 'ALL').map((bm) => (
                <div key={bm.id} className="rounded-2xl bg-black/40 border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-white">{bm.name}</div>
                      <div className="text-[11px] text-zinc-400">{bm.tagline}</div>
                    </div>
                    <button
                      onClick={() => handleSelectBookmaker(bm.id)}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                        activeBookmakerId === bm.id ? 'bg-[#FF6B1A] text-white' : 'bg-white/[0.06] text-zinc-300'
                      }`}
                    >
                      {activeBookmakerId === bm.id ? 'Actif' : 'Choisir'}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {bm.perks.map((pk) => (
                      <div key={pk.id} className="rounded-xl bg-white/[0.03] border border-white/[0.05] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-orange-300">{pk.title}</span>
                          {pk.earlyPayoutProbBoostPct && (
                            <span className="text-[10px] font-bold text-emerald-400 shrink-0">
                              +{pk.earlyPayoutProbBoostPct}% Win
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">{pk.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-card p-6 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#FF6B1A]" />
              Meilleures Cotes Réelles par Match &amp; Site Recommandé
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/[0.08] text-zinc-400">
                    <th className="py-3 pr-3">Match, Date &amp; Sélection</th>
                    <th className="py-3 px-3">Win %</th>
                    <th className="py-3 px-3">Meilleure Cote</th>
                    <th className="py-3 px-3">Plateformes</th>
                    <th className="py-3 px-3">Avantage Clé</th>
                    <th className="py-3 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {comparatorRows.slice(0, 24).map((row) => {
                    const dtInfo = formatMatchDateTime(row.fx.startTime, row.fx.status, row.fx.statusDetail);
                    return (
                      <tr key={row.fx.id} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 pr-3">
                          <div className="flex items-center gap-2">
                            <span>{SPORT_META[row.fx.sport].emoji}</span>
                            <span className="font-bold text-white">{row.pick.selection}</span>
                            <ReliabilityBadge grade={row.pick.reliabilityGrade} compact />
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            {row.fx.homeTeam} vs {row.fx.awayTeam} • <span className="text-orange-300">{dtInfo.label}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-bold text-emerald-400">{row.pick.modelProbability}%</td>
                        <td className="py-3.5 px-3">
                          <div className="text-sm font-extrabold font-mono text-[#FF8A3D]">@{row.bestOdds.toFixed(2)}</div>
                          <div className="text-[10px] text-zinc-400">{row.bestQuoteName}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {row.pick.bookmakerQuotes.length > 0 ? (
                              row.pick.bookmakerQuotes.map((q, idx) => (
                                <span
                                  key={q.bookmakerId}
                                  className={`px-2 py-0.5 rounded-md font-mono text-[11px] border ${
                                    idx === 0
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-bold'
                                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300'
                                  }`}
                                >
                                  {q.bookmakerName} @{q.odds.toFixed(2)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-zinc-500">Référence modèle</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-semibold text-white">{row.recommendedPlatform}</div>
                          {row.highlightPerk && <div className="text-[10px] text-orange-300">⚡ {row.highlightPerk}</div>}
                        </td>
                        <td className="py-3.5 pl-3 text-right">
                          <button
                            onClick={() => {
                              addCustomLeg(row.fx, row.pick);
                              setModeTab('CUSTOM_BUILDER');
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-[#FF6B1A] text-white text-[11px] font-bold transition"
                          >
                            + Combiné
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: ALL MATCHES WITH ACCURATE DATE/TIME & SCHEDULE FILTER        */}
      {/* =================================================================== */}
      {modeTab === 'MATCHS' && (
        <div className="flex-1 flex flex-col gap-4 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setSportFilter('ALL')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                  sportFilter === 'ALL'
                    ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                    : 'bg-[#121217] text-zinc-400 border-white/[0.08] hover:text-white'
                }`}
              >
                Tous ({snapshot.sports.length})
              </button>
              {ALL_SPORTS.map((sp) => (
                <button
                  key={sp}
                  onClick={() => setSportFilter(sp)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition flex items-center gap-1.5 ${
                    sportFilter === sp
                      ? 'bg-orange-500/20 text-orange-200 border-orange-500/50'
                      : 'bg-[#121217] text-zinc-400 border-white/[0.08] hover:text-white'
                  }`}
                >
                  <span>{SPORT_META[sp].emoji}</span>
                  <span>{SPORT_META[sp].label}</span>
                  <span className="opacity-65 text-[11px]">({countsBySport[sp]})</span>
                </button>
              ))}
            </div>

            {/* Schedule Status Filter (No false LIVE matches!) */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { k: 'ALL', l: 'Toutes dates' },
                  { k: 'LIVE_NOW', l: `🔴 En Direct (${liveNowCount})` },
                  { k: 'TODAY', l: "📅 Aujourd'hui" },
                  { k: 'UPCOMING', l: '🗓️ À venir' },
                ] as Array<{ k: ScheduleFilter; l: string }>
              ).map((sf) => (
                <button
                  key={sf.k}
                  onClick={() => setScheduleFilter(sf.k)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    scheduleFilter === sf.k
                      ? 'bg-white text-black border-white'
                      : 'bg-[#121217] text-zinc-400 border-white/[0.08] hover:text-white'
                  }`}
                >
                  {sf.l}
                </button>
              ))}
              <button
                onClick={() => setOnlyValueBets((v) => !v)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                  onlyValueBets
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45'
                    : 'bg-[#121217] text-zinc-400 border-white/[0.08]'
                }`}
              >
                +EV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 flex-1 min-h-0">
            <div className="panel-card xl:col-span-5 flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between text-xs text-zinc-400">
                <span>{filteredMatches.length} matchs officiels (triés par date/heure)</span>
                <span>★ épingler</span>
              </div>
              <div className="overflow-y-auto flex-1 divide-y divide-white/[0.06]">
                {filteredMatches.length === 0 ? (
                  <div className="p-10 text-center text-xs text-zinc-500">
                    Aucun match officiel pour ce filtre à cet instant.
                  </div>
                ) : (
                  filteredMatches.map((fx) => {
                    const isSel = activeMatch?.id === fx.id;
                    const isFav = favFixtures.includes(fx.id);
                    const bp = getDisplayedPick(fx);
                    const dtInfo = formatMatchDateTime(fx.startTime, fx.status, fx.statusDetail);
                    return (
                      <div
                        key={fx.id}
                        onClick={() => {
                          onSelect(fx);
                          setCustomStake(String(bp.recommendedStakeEur));
                        }}
                        className={`cursor-pointer px-4 py-3.5 transition ${
                          isSel ? 'bg-orange-500/10 border-l-2 border-l-[#FF6B1A]' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                onSnapshotChange(await window.oracleApi.toggleFavorite('SPORT', fx.id));
                              }}
                              className={isFav ? 'text-[#FF6B1A]' : 'text-zinc-600 hover:text-zinc-300'}
                            >
                              <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                            </button>
                            <SportBadge sport={fx.sport} />
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                                dtInfo.isLive
                                  ? 'bg-rose-500/20 text-rose-300 animate-pulse'
                                  : 'bg-white/[0.06] text-orange-300'
                              }`}
                            >
                              <Calendar className="w-3 h-3" />
                              {dtInfo.label}
                              {dtInfo.isLive && fx.scoreDisplay ? ` (${fx.scoreDisplay})` : ''}
                            </span>
                          </div>
                          <ReliabilityBadge grade={bp.reliabilityGrade} compact />
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="text-sm font-bold text-white truncate">
                            {fx.homeTeam} <span className="text-zinc-500 font-normal">vs</span> {fx.awayTeam}
                          </div>
                          <span className="text-sm font-extrabold font-mono text-[#FF8A3D]">
                            @{bp.bookmakerOdds.toFixed(2)}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center justify-between text-xs">
                          <span className="text-zinc-300 truncate">
                            {bp.selection} <span className="text-zinc-500">({bp.marketType})</span>
                          </span>
                          <span className="text-emerald-400 font-semibold tabular-nums shrink-0">
                            Win {bp.modelProbability}%
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="panel-card xl:col-span-7 p-6 overflow-y-auto space-y-5">
              {!activeMatch ? (
                <div className="h-full flex items-center justify-center text-sm text-zinc-500">
                  Sélectionnez une rencontre à gauche.
                </div>
              ) : (
                (() => {
                  const dtInfo = formatMatchDateTime(
                    activeMatch.startTime,
                    activeMatch.status,
                    activeMatch.statusDetail
                  );
                  const visiblePicks =
                    marketCatFilter === 'ALL'
                      ? activeMatch.allPicks
                      : activeMatch.allPicks.filter((p) => p.marketCategory === marketCatFilter);

                  return (
                    <>
                      <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <SportBadge sport={activeMatch.sport} />
                            <span className="text-xs text-zinc-400">{activeMatch.league}</span>
                            <DataSourceBadge source={activeMatch.dataSource} />
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                                dtInfo.isLive
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-orange-500/15 text-orange-200 border border-orange-500/35'
                              }`}
                            >
                              <Calendar className="w-3 h-3" /> {dtInfo.label}
                            </span>
                          </div>
                          <h2 className="text-xl font-bold text-white mt-2">
                            {activeMatch.homeTeam} <span className="text-zinc-500 font-normal">vs</span>{' '}
                            {activeMatch.awayTeam}
                          </h2>
                          <div className="text-xs text-zinc-400 mt-1 flex flex-wrap gap-4">
                            <span>
                              Bilan : <strong className="text-zinc-200">{activeMatch.homeRecord}</strong> /{' '}
                              <strong className="text-zinc-200">{activeMatch.awayRecord}</strong>
                            </span>
                            <span>
                              Elo : <strong className="text-orange-300">{activeMatch.homeElo}</strong> vs{' '}
                              <strong className="text-orange-300">{activeMatch.awayElo}</strong>
                            </span>
                          </div>
                        </div>
                        <ReliabilityBadge grade={activeMatch.reliabilityGrade} score={activeMatch.reliabilityScore} />
                      </div>

                      <div className="grid grid-cols-3 gap-3 text-center tabular-nums">
                        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3.5">
                          <div className="text-xs text-zinc-400 truncate">{activeMatch.homeTeam}</div>
                          <div className="text-xl font-extrabold text-emerald-300 mt-0.5">
                            {activeMatch.winProbHome}%
                          </div>
                        </div>
                        <div className="rounded-2xl bg-black/45 border border-white/[0.08] p-3.5">
                          <div className="text-xs text-zinc-400">
                            {activeMatch.drawProb !== undefined ? 'Match Nul / OT' : 'Score Projeté'}
                          </div>
                          <div className="text-xl font-extrabold text-white mt-0.5 font-mono">
                            {activeMatch.drawProb !== undefined
                              ? `${activeMatch.drawProb}%`
                              : `${activeMatch.expectedHomeScore} - ${activeMatch.expectedAwayScore}`}
                          </div>
                        </div>
                        <div className="rounded-2xl bg-orange-500/10 border border-orange-500/25 p-3.5">
                          <div className="text-xs text-zinc-400 truncate">{activeMatch.awayTeam}</div>
                          <div className="text-xl font-extrabold text-orange-300 mt-0.5">
                            {activeMatch.winProbAway}%
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                            Marchés filtrés ({visiblePicks.length}) — {activeBookmaker.shortName}
                          </h3>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-zinc-400">Mise (€) :</span>
                            <input
                              type="number"
                              min={1}
                              value={customStake}
                              onChange={(e) => setCustomStake(e.target.value)}
                              placeholder="Kelly"
                              className="w-20 px-2.5 py-1 rounded-xl bg-black/60 border border-white/15 text-xs text-white font-mono"
                            />
                          </div>
                        </div>

                        {visiblePicks.map((pick) => (
                          <div
                            key={pick.id}
                            className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                              pick.isValueBet
                                ? 'bg-emerald-500/[0.07] border-emerald-500/35'
                                : 'bg-black/35 border-white/[0.07]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-white">{pick.selection}</span>
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.07] text-zinc-300">
                                  {pick.marketType}
                                </span>
                                <ReliabilityBadge grade={pick.reliabilityGrade} compact />
                                {pick.activePerks.map((pk) => (
                                  <span
                                    key={pk.id}
                                    className="text-[10px] px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-200 font-bold"
                                  >
                                    ⚡ {pk.badge}
                                  </span>
                                ))}
                              </div>
                              <p className="text-xs text-zinc-400 mt-1">{pick.rationale}</p>
                              <div className="text-[11px] text-zinc-500 mt-1 flex flex-wrap gap-3 tabular-nums">
                                <span>{pick.bookmaker}</span>
                                <span>Cote juste : @{pick.fairOdds.toFixed(2)}</span>
                                <span>Mise Kelly : {pick.recommendedStakeEur} €</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              <div className="text-right mr-1">
                                <div className="text-base font-extrabold font-mono text-[#FF8A3D]">
                                  @{pick.bookmakerOdds.toFixed(2)}
                                </div>
                                <div className="text-xs font-bold text-emerald-400">
                                  Win {pick.modelProbability}%
                                </div>
                              </div>
                              <button
                                onClick={() => addCustomLeg(activeMatch, pick)}
                                title="Ajouter au combiné sur-mesure"
                                className="p-2 rounded-full bg-white/[0.07] hover:bg-white/[0.15] text-white transition"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handlePlaceSingle(activeMatch, pick)}
                                className="btn-solar px-4 py-2 rounded-full text-xs font-bold"
                              >
                                Suivre
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {activeMatch.scoreMatrix && activeMatch.scoreMatrix.length > 0 && (
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                            Scores Exacts Probables (Poisson Dixon-Coles)
                          </h3>
                          <div className="grid grid-cols-3 sm:grid-cols-9 gap-2 text-center tabular-nums">
                            {activeMatch.scoreMatrix.map((c, idx) => (
                              <div key={idx} className="rounded-xl bg-black/45 border border-white/[0.07] py-2">
                                <div className="text-xs font-bold font-mono text-white">
                                  {c.homeGoals}-{c.awayGoals}
                                </div>
                                <div className="text-[11px] text-orange-300 font-semibold mt-0.5">
                                  {c.probability}%
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5 space-y-1">
                          <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" /> Fiabilité ({activeMatch.reliabilityGrade})
                          </div>
                          {activeMatch.reliabilityFactors.map((f, i) => (
                            <p key={i} className="text-zinc-300 text-[11px]">• {f}</p>
                          ))}
                        </div>
                        <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5 space-y-1">
                          <div className="font-bold text-orange-300 flex items-center gap-1.5">
                            <ShieldAlert className="w-4 h-4" /> Points de vigilance
                          </div>
                          {activeMatch.riskWarnings.length === 0 ? (
                            <p className="text-zinc-400 text-[11px]">Flux officiel vérifié.</p>
                          ) : (
                            activeMatch.riskWarnings.map((w, i) => (
                              <p key={i} className="text-orange-200/90 text-[11px]">⚠ {w}</p>
                            ))
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
