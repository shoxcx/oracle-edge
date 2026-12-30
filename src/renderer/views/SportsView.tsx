import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Layers,
  Moon,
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
import { evaluateCustomParlay, generateSmartParlays, isMatchTonight } from '../../engine/sportsQuant';
import { getMatchContextAlerts, getParlayLegContextAlerts } from '../../engine/contextAlerts';
import { AnimatedValue } from '../components/AnimatedValue';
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

const ALL_SPORTS: SportKey[] = ['FOOT', 'BASKET', 'NHL', 'NFL', 'RUGBY', 'TENNIS'];
type SportsModeTab = 'COMBINES' | 'CUSTOM_BUILDER' | 'COMPARATOR' | 'MATCHS';
type ScheduleFilter = 'ALL' | 'TONIGHT' | 'LIVE_NOW' | 'UPCOMING';

type MarketOrComboFilter = 'ALL' | SportMarketCategory | 'BIG_ODDS_5PCT' | 'ODD_OVER_100' | 'LEGS_8_PLUS';

const MARKET_CAT_OPTIONS: Array<{ key: MarketOrComboFilter; label: string }> = [
  { key: 'ALL', label: 'Tous types de paris' },
  { key: 'VICTORY', label: 'Victoire (1X2 / ML)' },
  { key: 'DOUBLE_CHANCE', label: 'Double Chance (1X / X2)' },
  { key: 'GOALS_TOTAL', label: 'Plus / Moins Buts & Pts' },
  { key: 'BTTS', label: 'Les 2 équipes marquent' },
  { key: 'HANDICAP', label: 'Handicap / Spread' },
  { key: 'BIG_ODDS_5PCT', label: '💎 Grosses Cotes (Mini 5% Win)' },
  { key: 'ODD_OVER_100', label: '🔥 Combinés Cote > 100 (@100+)' },
  { key: 'LEGS_8_PLUS', label: '🎯 Combinés 8+ Matchs' },
];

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

  // Combinés dynamic filters: multi-select sports + tonight-only + min plus-value + safe >=45% + market type
  const [selectedComboSports, setSelectedComboSports] = useState<SportKey[]>([]); // empty = all sports
  const [tonightOnly, setTonightOnly] = useState<boolean>(false);
  const [minPlusValuePct, setMinPlusValuePct] = useState<number>(15);
  const [onlySafe45, setOnlySafe45] = useState<boolean>(false);
  const [marketCatFilter, setMarketCatFilter] = useState<MarketOrComboFilter>('ALL');
  const [sportSearch, setSportSearch] = useState('');

  function handleMarketCatChange(nextVal: MarketOrComboFilter) {
    setMarketCatFilter(nextVal);
    if (nextVal === 'BIG_ODDS_5PCT' || nextVal === 'ODD_OVER_100' || nextVal === 'LEGS_8_PLUS') {
      // Auto-clear Safe 45% so user sees all matching high-odds / 8+ leg combos immediately!
      setOnlySafe45(false);
    }
  }

  // Match tab filters
  const [sportFilter, setSportFilter] = useState<'ALL' | SportKey>('ALL');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('ALL');
  const [onlyValueBets, setOnlyValueBets] = useState(false);

  // Builder & Stakes
  const [builderSearch, setBuilderSearch] = useState('');
  const [builderSport, setBuilderSport] = useState<'ALL' | SportKey>('ALL');
  const [customStake, setCustomStake] = useState('');
  const [parlayStakes, setParlayStakes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [customLegs, setCustomLegs] = useState<CustomLegItem[]>([]);
  const [customParlayStake, setCustomParlayStake] = useState('20');

  // Compact collapsible Odds API box
  const [showOddsKeyBox, setShowOddsKeyBox] = useState(false);
  const [quickOddsKey, setQuickOddsKey] = useState('');
  const [savingOddsKey, setSavingOddsKey] = useState(false);

  const activeBookmakerId: BookmakerId = snapshot.config.preferredBookmaker || 'ALL';
  const activeBookmaker = getBookmakerProfile(activeBookmakerId);
  const favFixtures = snapshot.config.favoriteFixtureIds || [];

  function toggleComboSport(sp: SportKey) {
    setSelectedComboSports((prev) =>
      prev.includes(sp) ? prev.filter((x) => x !== sp) : [...prev, sp]
    );
  }

  async function handleSelectBookmaker(bmId: BookmakerId) {
    const updated = await window.oracleApi.updateConfig({ preferredBookmaker: bmId });
    onSnapshotChange(updated);
    setFeedback({
      ok: true,
      msg: `Plateforme : ${getBookmakerProfile(bmId).name} — cotes et avantages actualisés.`,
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
      setShowOddsKeyBox(false);
      setFeedback({
        ok: true,
        msg: 'Clé The Odds API activée : cotes réelles Winamax / Betclic / Unibet / ParionsSport / Pinnacle chargées !',
      });
    } finally {
      setSavingOddsKey(false);
    }
  }

  const countsBySport = useMemo(() => {
    const map: Record<SportKey, number> = { FOOT: 0, BASKET: 0, NHL: 0, NFL: 0, TENNIS: 0, RUGBY: 0 };
    for (const s of snapshot.sports) {
      if (tonightOnly && !isMatchTonight(s.startTime, s.status)) continue;
      map[s.sport]++;
    }
    return map;
  }, [snapshot.sports, tonightOnly]);

  const tonightMatchCount = useMemo(
    () => snapshot.sports.filter((s) => isMatchTonight(s.startTime, s.status)).length,
    [snapshot.sports]
  );

  const liveNowCount = useMemo(
    () => snapshot.sports.filter((s) => formatMatchDateTime(s.startTime, s.status, s.statusDetail).isLive).length,
    [snapshot.sports]
  );

  // DYNAMIC AI COMBINÉS GENERATION — regenerates bespoke combinés strictly from selectedComboSports & tonightOnly!
  const dynamicParlays = useMemo(() => {
    const effectiveBankroll = Math.max(20, snapshot.sportsCashEur || snapshot.config.sportsBankrollEur || 200);
    return generateSmartParlays(snapshot.sports, effectiveBankroll, activeBookmakerId, {
      allowedSports: selectedComboSports.length > 0 ? selectedComboSports : undefined,
      tonightOnly,
    });
  }, [snapshot.sports, snapshot.sportsCashEur, snapshot.config.sportsBankrollEur, activeBookmakerId, selectedComboSports, tonightOnly]);

  const filteredParlays = useMemo(() => {
    const q = sportSearch.trim().toLowerCase();
    const list = dynamicParlays.filter((p) => {
      if (p.plusValuePct < minPlusValuePct) return false;
      if (onlySafe45 && p.effectiveWinProbWithPerksPct < 45) return false;
      if (marketCatFilter === 'BIG_ODDS_5PCT') {
        if (p.combinedOdds < 10 || p.effectiveWinProbWithPerksPct < 5) return false;
      } else if (marketCatFilter === 'ODD_OVER_100') {
        if (p.combinedOdds < 100) return false;
      } else if (marketCatFilter === 'LEGS_8_PLUS') {
        if (p.legs.length < 8) return false;
      } else if (marketCatFilter !== 'ALL') {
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
    if (marketCatFilter === 'BIG_ODDS_5PCT') {
      return [...list].sort((a, b) => b.combinedOdds - a.combinedOdds);
    }
    if (marketCatFilter === 'ODD_OVER_100') {
      return [...list].sort((a, b) => b.effectiveWinProbWithPerksPct - a.effectiveWinProbWithPerksPct);
    }
    return list;
  }, [dynamicParlays, minPlusValuePct, onlySafe45, marketCatFilter, sportSearch]);

  const singleMarketCat: 'ALL' | SportMarketCategory =
    marketCatFilter === 'BIG_ODDS_5PCT' ||
    marketCatFilter === 'ODD_OVER_100' ||
    marketCatFilter === 'LEGS_8_PLUS'
      ? 'ALL'
      : marketCatFilter;

  function getDisplayedPick(fx: SportFixtureAnalysis): BettingMarketPick {
    if (singleMarketCat === 'ALL') return fx.bestPick;
    return fx.allPicks.find((p) => p.marketCategory === singleMarketCat) || fx.bestPick;
  }

  const filteredMatches = useMemo(() => {
    const q = sportSearch.trim().toLowerCase();
    return snapshot.sports
      .filter((fx) => {
        if (sportFilter !== 'ALL' && fx.sport !== sportFilter) return false;
        const dtInfo = formatMatchDateTime(fx.startTime, fx.status, fx.statusDetail);
        if (scheduleFilter === 'LIVE_NOW' && !dtInfo.isLive) return false;
        if (scheduleFilter === 'TONIGHT' && !dtInfo.isTonight) return false;
        if (scheduleFilter === 'UPCOMING' && dtInfo.isLive) return false;
        if (singleMarketCat !== 'ALL' && !fx.allPicks.some((p) => p.marketCategory === singleMarketCat)) {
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
      if (tonightOnly && !isMatchTonight(fx.startTime, fx.status)) return false;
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
  }, [snapshot.sports, builderSport, builderSearch, tonightOnly]);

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

  // Always submit dynamically generated parlays via placeCustomParlayBet so ANY sport/tonight filter works!
  async function handlePlaceDynamicParlay(parlay: SmartParlayProposal) {
    const raw = parlayStakes[parlay.id];
    const stake = raw !== undefined && Number(raw) > 0 ? Number(raw) : parlay.recommendedStakeEur;
    const res = await window.oracleApi.placeCustomParlayBet(
      parlay.legs.map((l) => ({ fixtureId: l.fixtureId, pickId: l.pickId })),
      Math.max(1, stake),
      activeBookmakerId
    );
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
      .filter((fx) => {
        if (tonightOnly && !isMatchTonight(fx.startTime, fx.status)) return false;
        if (q && !fx.homeTeam.toLowerCase().includes(q) && !fx.awayTeam.toLowerCase().includes(q) && !fx.league.toLowerCase().includes(q)) return false;
        return true;
      })
      .map((fx) => {
        const pick = getDisplayedPick(fx);
        const quotes = pick.bookmakerQuotes || [];
        const bestQ = quotes[0];
        const bestOdds = bestQ ? bestQ.odds : pick.bookmakerOdds;
        let recommendedPlatform = bestQ ? bestQ.bookmakerName : 'DraftKings / Marché';
        let highlightPerk = pick.activePerks[0]?.title;
        if (fx.sport === 'FOOT' && pick.marketCategory === 'VICTORY' && !pick.selection.includes('Nul')) {
          recommendedPlatform = 'Winamax / Betclic (2 buts = Win)';
          highlightPerk = '2 Buts d’avance = Pari Gagné (+3.1% win)';
        } else if (fx.sport === 'BASKET' && pick.marketCategory === 'VICTORY') {
          highlightPerk = 'Winamax +20 pts d’avance = Win (+1.9%)';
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
  }, [snapshot.sports, sportSearch, marketCatFilter, tonightOnly]);

  return (
    <div className="h-full flex flex-col gap-5 max-w-[1520px] mx-auto">
      {/* CLEAN UNIFIED TOP BAR — Zero visual clutter! */}
      <div className="panel-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        {/* Mode Switcher */}
        <div className="flex items-center gap-1.5 bg-[#0C0D12] p-1 rounded-full border border-white/[0.08]">
          {[
            { key: 'COMBINES' as SportsModeTab, label: `Combinés IA (${filteredParlays.length})`, icon: Sparkles },
            { key: 'CUSTOM_BUILDER' as SportsModeTab, label: `Sur-Mesure (${resolvedCustomLegs.length})`, icon: Layers },
            { key: 'COMPARATOR' as SportsModeTab, label: 'Comparateur', icon: Scale },
            { key: 'MATCHS' as SportsModeTab, label: `Matchs (${snapshot.sports.length})`, icon: Trophy },
          ].map((t) => {
            const Icon = t.icon;
            const act = modeTab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setModeTab(t.key)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
                  act ? 'bg-white text-black shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${act ? 'text-[#FF6B1A]' : 'text-zinc-400'}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Right Controls: Search + Bookmaker Dropdown + Bankroll */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={sportSearch}
              onChange={(e) => setSportSearch(e.target.value)}
              placeholder="Chercher match, équipe..."
              className="pl-9 pr-3.5 py-2 rounded-full bg-[#191B24] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 w-52"
            />
          </div>

          <select
            value={activeBookmakerId}
            onChange={(e) => handleSelectBookmaker(e.target.value as BookmakerId)}
            className="px-3.5 py-2 rounded-full bg-[#191B24] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-orange-500"
            title="Choisissez votre site de paris sportifs"
          >
            {BOOKMAKER_CATALOG.map((bm) => (
              <option key={bm.id} value={bm.id}>
                {bm.id === 'ALL' ? 'Tous les bookmakers' : bm.name}
              </option>
            ))}
          </select>

          {!snapshot.vaultStatus.oddsApiConfigured && (
            <button
              onClick={() => setShowOddsKeyBox((v) => !v)}
              title="Connecter votre clé gratuite The Odds API pour cotes exactes FR"
              className="px-3 py-2 rounded-full bg-[#191B24] hover:bg-orange-500/20 border border-white/10 text-xs font-semibold text-orange-300 flex items-center gap-1.5 transition"
            >
              <KeyRound className="w-3.5 h-3.5" /> Cotes FR
            </button>
          )}

          <button
            onClick={onOpenCapitalModal}
            className="px-3.5 py-2 rounded-full bg-[#191B24] hover:bg-white/[0.08] border border-orange-500/35 text-xs flex items-center gap-2 tabular-nums transition"
          >
            <Wallet className="w-3.5 h-3.5 text-orange-400" />
            <strong className="text-white font-mono">{formatEur(snapshot.sportsCashEur)}</strong>
          </button>
        </div>
      </div>

      {/* Optional compact Odds API bar (only visible when user clicks "Cotes FR") */}
      {showOddsKeyBox && (
        <form
          onSubmit={handleSaveQuickOddsKey}
          className="rounded-2xl bg-orange-500/10 border border-orange-500/35 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <span className="text-orange-200">
            Collez une clé gratuite <strong>the-odds-api.com</strong> pour afficher les cotes live exactes Winamax, Betclic, Unibet, ParionsSport et Pinnacle :
          </span>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={quickOddsKey}
              onChange={(e) => setQuickOddsKey(e.target.value)}
              placeholder="Clé The Odds API..."
              className="px-3.5 py-1.5 rounded-full bg-black/60 border border-white/15 text-xs text-white w-52 focus:outline-none focus:border-orange-400"
            />
            <button type="submit" disabled={savingOddsKey} className="btn-solar px-4 py-1.5 rounded-full text-xs font-bold">
              {savingOddsKey ? 'Sync...' : 'Activer'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`rounded-2xl px-5 py-2.5 text-xs font-semibold flex items-center justify-between border ${
            feedback.ok
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100 text-base">×</button>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: COMBINÉS IA — MULTI-SPORT PICKER + TONIGHT FILTER + SAFE 45% */}
      {/* =================================================================== */}
      {modeTab === 'COMBINES' && (
        <div className="flex-1 overflow-y-auto space-y-5 pr-1 pb-8">
          {/* SINGLE BREATHABLE FILTER PANEL */}
          <div className="panel-card p-5 space-y-4">
            {/* Row A: Multi-Select Sports to include in Combinés */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-zinc-300 mr-1">Sports dans mes combinés :</span>
                <button
                  onClick={() => setSelectedComboSports([])}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                    selectedComboSports.length === 0
                      ? 'bg-white text-black border-white'
                      : 'bg-[#191B24] text-zinc-400 border-white/10 hover:text-white'
                  }`}
                >
                  Tous les sports
                </button>
                {ALL_SPORTS.map((sp) => {
                  const active = selectedComboSports.includes(sp);
                  const cnt = countsBySport[sp];
                  return (
                    <button
                      key={sp}
                      onClick={() => toggleComboSport(sp)}
                      disabled={cnt === 0}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition flex items-center gap-1.5 disabled:opacity-35 ${
                        active
                          ? 'bg-[#FF6B1A] text-white border-[#FF6B1A] shadow-[0_0_14px_rgba(255,107,26,0.35)]'
                          : 'bg-[#191B24] text-zinc-300 border-white/10 hover:border-orange-500/40'
                      }`}
                    >
                      <span>{SPORT_META[sp].emoji}</span>
                      <span>{SPORT_META[sp].label}</span>
                      <span className="opacity-70 text-[11px]">({cnt})</span>
                    </button>
                  );
                })}
              </div>

              {/* Active platform perk hint */}
              {activeBookmaker.perks[0] && (
                <span className="text-xs font-semibold text-orange-300 bg-orange-500/12 border border-orange-500/30 px-3 py-1 rounded-full flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#FF6B1A]" />
                  {activeBookmaker.shortName} : {activeBookmaker.perks[0].badge}
                </span>
              )}
            </div>

            {/* Row B: Tonight Only + Safe >=45% + Plus-Value Select + Market Type Select */}
            <div className="pt-3.5 border-t border-white/[0.08] flex flex-wrap items-center gap-3">
              <button
                onClick={() => setTonightOnly((v) => !v)}
                className={`px-4 py-2 rounded-full text-xs font-extrabold border flex items-center gap-2 transition ${
                  tonightOnly
                    ? 'bg-[#FF6B1A] text-white border-[#FF6B1A] shadow-[0_0_16px_rgba(255,107,26,0.4)]'
                    : 'bg-[#191B24] text-zinc-200 border-white/12 hover:border-orange-500/50'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Matchs ce soir uniquement ({tonightMatchCount})
              </button>

              <button
                onClick={() => setOnlySafe45((v) => !v)}
                className={`px-4 py-2 rounded-full text-xs font-extrabold border flex items-center gap-2 transition ${
                  onlySafe45
                    ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.4)]'
                    : 'bg-[#191B24] text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/15'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Safe uniquement (≥ 45% Win)
              </button>

              <div className="flex items-center gap-2 bg-[#191B24] border border-white/10 rounded-full px-3.5 py-1.5">
                <span className="text-xs text-zinc-400">Plus-value min :</span>
                <select
                  value={minPlusValuePct}
                  onChange={(e) => setMinPlusValuePct(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-[#FF8A3D] focus:outline-none"
                >
                  <option className="bg-[#12131A]" value={0}>Toutes</option>
                  <option className="bg-[#12131A]" value={15}>+15% et plus</option>
                  <option className="bg-[#12131A]" value={30}>+30% et plus</option>
                  <option className="bg-[#12131A]" value={50}>+50% et plus</option>
                  <option className="bg-[#12131A]" value={100}>+100% (x2.00+)</option>
                  <option className="bg-[#12131A]" value={150}>+150% (x2.50+)</option>
                  <option className="bg-[#12131A]" value={250}>+250% (x3.50+)</option>
                </select>
              </div>

              <div className="flex items-center gap-2 bg-[#191B24] border border-white/10 rounded-full px-3.5 py-1.5">
                <span className="text-xs text-zinc-400">Type de pari :</span>
                <select
                  value={marketCatFilter}
                  onChange={(e) => handleMarketCatChange(e.target.value as MarketOrComboFilter)}
                  className="bg-transparent text-xs font-bold text-white focus:outline-none"
                >
                  {MARKET_CAT_OPTIONS.map((o) => (
                    <option key={o.key} className="bg-[#12131A]" value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {filteredParlays.length === 0 ? (
            <div className="panel-card p-12 text-center space-y-3">
              <p className="text-base font-bold text-white">
                Aucun combiné ne correspond exactement à ces filtres.
              </p>
              <p className="text-xs text-zinc-400 max-w-lg mx-auto">
                {tonightOnly
                  ? `Il y a ${tonightMatchCount} matchs programmés ce soir sur les sports sélectionnés. Essayez d'inclure plus de sports, de baisser la plus-value minimum ou de désactiver « Ce soir uniquement ».`
                  : 'Essayez de sélectionner davantage de sports ou de baisser le seuil de plus-value minimum.'}
              </p>
              <button
                onClick={() => {
                  setSelectedComboSports([]);
                  setTonightOnly(false);
                  setMinPlusValuePct(15);
                  setOnlySafe45(false);
                  setMarketCatFilter('ALL');
                  setSportSearch('');
                }}
                className="btn-solar px-5 py-2 rounded-full text-xs font-bold"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {filteredParlays.map((parlay) => {
                const stakeVal =
                  parlayStakes[parlay.id] !== undefined
                    ? parlayStakes[parlay.id]
                    : String(parlay.recommendedStakeEur);
                const numericStake = Math.max(1, Number(stakeVal) || parlay.recommendedStakeEur);
                const dynPayout = numericStake * parlay.combinedOdds;
                const dynProfit = dynPayout - numericStake;
                const isSafeZone = parlay.effectiveWinProbWithPerksPct >= 45;

                return (
                  <div
                    key={parlay.id}
                    className={`panel-card panel-card-interactive animate-card-in overflow-hidden flex flex-col justify-between transition ${
                      isSafeZone ? 'border-emerald-500/35' : ''
                    }`}
                  >
                    {/* AIRY, HIGH-CONTRAST HEADER */}
                    <div className="p-6 border-b border-white/[0.08] space-y-5 bg-gradient-to-b from-white/[0.03] to-transparent">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] text-zinc-200 text-[11px] font-bold">
                              {parlay.legs.length} matchs
                            </span>
                            {parlay.combinedOdds >= 100 && (
                              <span className="px-2.5 py-0.5 rounded-full bg-orange-500/25 border border-orange-400/45 text-orange-200 text-[11px] font-extrabold">
                                🔥 COTE 100+
                              </span>
                            )}
                            {parlay.combinedOdds >= 10 && parlay.effectiveWinProbWithPerksPct >= 5 && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-extrabold">
                                💎 GROSSE COTE ≥ 5% WIN
                              </span>
                            )}
                            {isSafeZone && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                                ✓ SAFE ≥ 45%
                              </span>
                            )}
                            <ReliabilityBadge grade={parlay.reliabilityGrade} compact />
                            {parlay.activePerks.slice(0, 1).map((pk) => (
                              <span
                                key={pk.id}
                                className="px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-300 text-[11px] font-bold"
                              >
                                ⚡ {pk.badge}
                              </span>
                            ))}
                          </div>
                          <h3 className="text-lg font-extrabold text-white leading-snug">{parlay.title}</h3>
                          <p className="text-xs text-zinc-400">{parlay.subtitle}</p>
                        </div>
                      </div>

                      {/* 3 BIG SPACIOUS LIVE-ANIMATED STATS */}
                      <div className="grid grid-cols-3 gap-3 tabular-nums">
                        <div className="rounded-2xl bg-[#191B24] border border-orange-500/30 p-3.5 text-center">
                          <div className="text-[11px] text-zinc-400 font-medium">Cote • Plus-Value</div>
                          <div className="text-2xl font-black font-mono text-[#FF8A3D] mt-1">
                            <AnimatedValue value={parlay.combinedOdds} prefix="@" decimals={2} />
                          </div>
                          <div className="text-xs font-bold text-emerald-400 mt-0.5">
                            <AnimatedValue value={parlay.plusValuePct} prefix="+" suffix="%" decimals={0} showDelta={false} />
                          </div>
                        </div>

                        <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-3.5 text-center">
                          <div className="text-[11px] text-zinc-400 font-medium">Chances de Gain</div>
                          <div
                            className={`text-2xl font-black mt-1 ${
                              parlay.effectiveWinProbWithPerksPct >= 45
                                ? 'text-emerald-400'
                                : parlay.effectiveWinProbWithPerksPct >= 5
                                  ? 'text-orange-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            <AnimatedValue value={parlay.effectiveWinProbWithPerksPct} suffix="%" decimals={1} />
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            Perte{' '}
                            <AnimatedValue
                              value={Number((100 - parlay.effectiveWinProbWithPerksPct).toFixed(1))}
                              suffix="%"
                              decimals={1}
                              goodWhenUp={false}
                              showDelta={false}
                            />
                          </div>
                        </div>

                        <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-3.5 text-center">
                          <div className="text-[11px] text-zinc-400 font-medium">Gain Net Estimé</div>
                          <div className="text-2xl font-black text-white mt-1">
                            <AnimatedValue value={dynProfit} prefix="+" suffix=" €" decimals={0} />
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            Total <AnimatedValue value={dynPayout} suffix=" €" decimals={0} showDelta={false} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* CLEAN LEG LIST WITH CLEAR DATE, TIME & LIVE INJURY/LINEUP ALERTS */}
                    <div className="p-6 space-y-4 flex-1 flex flex-col justify-between">
                      <div className="space-y-2.5">
                        {parlay.legs.map((leg) => {
                          const dtInfo = formatMatchDateTime(leg.startTime, leg.status);
                          const legAlert = getParlayLegContextAlerts(leg.matchLabel, leg.sport, snapshot.news);
                          return (
                            <div
                              key={leg.pickId}
                              className={`rounded-2xl bg-[#191B24] border px-4 py-3 space-y-1.5 ${
                                legAlert.hasRiskAlert ? 'border-rose-500/35' : 'border-white/[0.07]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-4">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span>{SPORT_META[leg.sport].emoji}</span>
                                    <span className="text-sm font-bold text-white truncate">{leg.selection}</span>
                                    {legAlert.shortBadge && (
                                      <span
                                        title={legAlert.tooltipSummary}
                                        className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-bold shrink-0"
                                      >
                                        {legAlert.shortBadge}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-zinc-400 flex items-center gap-2 flex-wrap">
                                    <span className="truncate">{leg.matchLabel}</span>
                                    <span className="text-zinc-600">•</span>
                                    <span className={`font-semibold ${dtInfo.isLive ? 'text-rose-400' : 'text-orange-300'}`}>
                                      {dtInfo.label}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <div className="text-base font-extrabold font-mono text-[#FF8A3D]">
                                    <AnimatedValue value={leg.odds} prefix="@" decimals={2} />
                                  </div>
                                  <div className="text-xs font-semibold text-emerald-400">
                                    <AnimatedValue value={leg.effectiveWinProbPct} suffix="%" decimals={1} showDelta={false} />
                                  </div>
                                </div>
                              </div>
                              {legAlert.hasRiskAlert && legAlert.tooltipSummary && (
                                <div className="text-[11px] text-rose-200/90 bg-rose-500/10 rounded-lg px-2.5 py-1 line-clamp-2">
                                  ⚠️ {legAlert.tooltipSummary}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* CLEAN FOOTER */}
                      <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 tabular-nums">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xs text-zinc-400">Mise (€) :</span>
                          <input
                            type="number"
                            min={1}
                            step={5}
                            value={stakeVal}
                            onChange={(e) =>
                              setParlayStakes((prev) => ({ ...prev, [parlay.id]: e.target.value }))
                            }
                            className="w-24 px-3 py-2 rounded-xl bg-[#0D0E14] border border-white/15 text-sm font-bold font-mono text-white"
                          />
                        </div>
                        <button
                          onClick={() => handlePlaceDynamicParlay(parlay)}
                          className="btn-solar px-5 py-2.5 rounded-full text-xs font-bold"
                        >
                          Suivre ce combiné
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
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 flex-1 min-h-0">
          <div className="panel-card xl:col-span-5 flex flex-col overflow-hidden">
            <div className="p-5 border-b border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">1. Ajoutez vos matchs ({builderFixtures.length})</h3>
                <button
                  onClick={() => setTonightOnly((v) => !v)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 border ${
                    tonightOnly ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]' : 'bg-[#191B24] text-zinc-300 border-white/10'
                  }`}
                >
                  <Moon className="w-3 h-3" /> Ce soir
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={builderSearch}
                  onChange={(e) => setBuilderSearch(e.target.value)}
                  placeholder="Rechercher équipe ou ligue..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#191B24] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setBuilderSport('ALL')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    builderSport === 'ALL' ? 'bg-white text-black' : 'bg-[#191B24] text-zinc-400'
                  }`}
                >
                  Tous
                </button>
                {ALL_SPORTS.filter((sp) => countsBySport[sp] > 0).map((sp) => (
                  <button
                    key={sp}
                    onClick={() => setBuilderSport(sp)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      builderSport === sp ? 'bg-[#FF6B1A] text-white' : 'bg-[#191B24] text-zinc-400'
                    }`}
                  >
                    {SPORT_META[sp].emoji} {SPORT_META[sp].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-white/[0.06] p-4 space-y-3">
              {builderFixtures.map((fx) => {
                const selectedLeg = customLegs.find((l) => l.fixtureId === fx.id);
                const dtInfo = formatMatchDateTime(fx.startTime, fx.status, fx.statusDetail);
                const fxAlert = getMatchContextAlerts(fx, snapshot.news);
                return (
                  <div key={fx.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-white truncate">
                          {SPORT_META[fx.sport].emoji} {fx.homeTeam} vs {fx.awayTeam}
                        </span>
                        {fxAlert.shortBadge && (
                          <span
                            title={fxAlert.tooltipSummary}
                            className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-bold shrink-0"
                          >
                            {fxAlert.shortBadge}
                          </span>
                        )}
                      </div>
                      <span className={`text-[11px] font-semibold shrink-0 ${dtInfo.isLive ? 'text-rose-400' : 'text-orange-300'}`}>
                        {dtInfo.label}
                      </span>
                    </div>
                    {fxAlert.hasRiskAlert && fxAlert.tooltipSummary && (
                      <div className="text-[10px] text-rose-200/90 bg-rose-500/10 rounded-lg px-2.5 py-1 truncate">
                        ⚠️ {fxAlert.tooltipSummary}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {fx.allPicks.slice(0, 4).map((pk) => {
                        const isPicked = selectedLeg?.pickId === pk.id;
                        return (
                          <button
                            key={pk.id}
                            onClick={() => addCustomLeg(fx, pk)}
                            className={`text-left px-3 py-2 rounded-xl border text-xs transition flex items-center justify-between gap-2 ${
                              isPicked
                                ? 'bg-orange-500/20 border-orange-500 text-white'
                                : 'bg-[#191B24] border-white/[0.07] text-zinc-300 hover:border-orange-500/40'
                            }`}
                          >
                            <span className="truncate font-medium">{pk.selection}</span>
                            <span className="font-mono font-bold text-[#FF8A3D] shrink-0">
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
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#FF6B1A]" />
                  2. Diagnostic IA de votre Combiné Sur-Mesure
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Probabilités de gain &amp; perte, maillon faible et conseil d&apos;optimisation en 1 clic.
                </p>
              </div>
              {resolvedCustomLegs.length > 0 && (
                <button
                  onClick={() => setCustomLegs([])}
                  className="px-3.5 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Vider
                </button>
              )}
            </div>

            {!customEval ? (
              <div className="py-16 text-center space-y-3">
                <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
                <p className="text-sm font-semibold text-zinc-300">
                  Sélectionnez des matchs dans la colonne de gauche pour construire votre ticket.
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

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 tabular-nums">
                  <div className="rounded-2xl bg-[#191B24] border border-emerald-500/30 p-4 text-center">
                    <div className="text-xs text-emerald-300 font-semibold">Proba. GAIN</div>
                    <div className="text-2xl font-black text-emerald-400 mt-1">
                      <AnimatedValue value={customEval.effectiveWinProbPct} suffix="%" decimals={1} />
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-rose-500/30 p-4 text-center">
                    <div className="text-xs text-rose-300 font-semibold">Proba. PERTE</div>
                    <div className="text-2xl font-black text-rose-400 mt-1">
                      <AnimatedValue
                        value={Number((100 - customEval.effectiveWinProbPct).toFixed(1))}
                        suffix="%"
                        decimals={1}
                        goodWhenUp={false}
                      />
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-orange-500/30 p-4 text-center">
                    <div className="text-xs text-zinc-400">Cote Combinée</div>
                    <div className="text-2xl font-black font-mono text-[#FF8A3D] mt-1">
                      <AnimatedValue value={customEval.combinedOdds} prefix="@" decimals={2} />
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-white/10 p-4 text-center">
                    <div className="text-xs text-zinc-400">Mise IA Kelly</div>
                    <div className="text-2xl font-black text-white mt-1">
                      <AnimatedValue value={customEval.recommendedStakeEur} format={formatEur} showDelta={false} />
                    </div>
                  </div>
                </div>

                <div className="h-3 w-full rounded-full bg-rose-500/35 overflow-hidden flex">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300 bar-smooth"
                    style={{ width: `${Math.min(100, customEval.effectiveWinProbPct)}%` }}
                  />
                </div>

                {customEval.dropWeakestImpact && customEval.weakestLeg && (
                  <div className="rounded-2xl bg-orange-500/12 border border-orange-500/35 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-zinc-200 max-w-lg">
                      <div className="font-bold text-orange-300 flex items-center gap-1.5">
                        <Zap className="w-4 h-4" /> Conseil IA : Maillon faible détecté
                      </div>
                      <p className="mt-1 text-zinc-300">
                        Retirer <strong>« {customEval.weakestLeg.selection} »</strong> fait passer vos chances de gain à{' '}
                        <strong className="text-emerald-400">{customEval.dropWeakestImpact.newWinProbPct}%</strong> (+
                        {customEval.dropWeakestImpact.gainWinProbPts} pts) pour une cote{' '}
                        <strong className="font-mono text-orange-300">@{customEval.dropWeakestImpact.newCombinedOdds}</strong>.
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        setCustomLegs((prev) =>
                          prev.filter((l) => l.fixtureId !== customEval.dropWeakestImpact!.fixtureIdToRemove)
                        )
                      }
                      className="btn-solar px-4 py-2 rounded-full text-xs font-bold shrink-0"
                    >
                      Optimiser en 1 clic
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-2xl bg-[#191B24] border border-emerald-500/20 p-4 space-y-2">
                    <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Pourquoi jouer
                    </div>
                    {customEval.reasonsFor.map((r, i) => (
                      <p key={i} className="text-zinc-300 leading-relaxed">• {r}</p>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-[#191B24] border border-rose-500/25 p-4 space-y-2">
                    <div className="font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" /> Risques &amp; Points faibles
                    </div>
                    {customEval.reasonsAgainst.map((r, i) => (
                      <p key={i} className="text-zinc-300 leading-relaxed">⚠ {r}</p>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#191B24] border border-orange-500/35 p-4 flex flex-wrap items-center justify-between gap-4 tabular-nums">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs text-zinc-400">Mise (€) :</span>
                    <input
                      type="number"
                      min={1}
                      value={customParlayStake}
                      onChange={(e) => setCustomParlayStake(e.target.value)}
                      className="w-24 px-3 py-2 rounded-xl bg-[#0D0E14] border border-white/15 text-base font-bold font-mono text-white"
                    />
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-zinc-400">
                      Gain total : <strong className="text-white text-sm">{formatEur(customEval.potentialPayoutEur)}</strong>
                    </div>
                    <div className="text-sm font-extrabold text-emerald-400">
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
        <div className="flex-1 overflow-y-auto space-y-6 pr-1 pb-8">
          <div className="panel-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#FF6B1A]" />
                  Avantages Clés par Site (Paiement Anticipé, Boosters, Marges)
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Choisissez la plateforme la plus rentable selon les règles spéciales de chaque opérateur.
                </p>
              </div>
              <button
                onClick={() => setTonightOnly((v) => !v)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 ${
                  tonightOnly ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]' : 'bg-[#191B24] text-zinc-300 border-white/10'
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> Matchs ce soir ({tonightMatchCount})
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {BOOKMAKER_CATALOG.filter((b) => b.id !== 'ALL').map((bm) => (
                <div key={bm.id} className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-white">{bm.name}</div>
                      <div className="text-xs text-zinc-400">{bm.tagline}</div>
                    </div>
                    <button
                      onClick={() => handleSelectBookmaker(bm.id)}
                      className={`px-3 py-1 rounded-full text-xs font-bold ${
                        activeBookmakerId === bm.id ? 'bg-[#FF6B1A] text-white' : 'bg-white/[0.08] text-zinc-200'
                      }`}
                    >
                      {activeBookmakerId === bm.id ? 'Actif' : 'Choisir'}
                    </button>
                  </div>
                  <div className="space-y-2">
                    {bm.perks.slice(0, 2).map((pk) => (
                      <div key={pk.id} className="rounded-xl bg-[#12131A] border border-white/[0.06] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-orange-300">{pk.title}</span>
                          {pk.earlyPayoutProbBoostPct && (
                            <span className="text-[11px] font-bold text-emerald-400 shrink-0">
                              +{pk.earlyPayoutProbBoostPct}% Win
                            </span>
                          )}
                        </div>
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
              Meilleures Cotes Réelles par Match
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/[0.08] text-zinc-400">
                    <th className="py-3 pr-3">Match, Date &amp; Sélection</th>
                    <th className="py-3 px-3">Win %</th>
                    <th className="py-3 px-3">Meilleure Cote</th>
                    <th className="py-3 px-3">Avantage Clé</th>
                    <th className="py-3 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {comparatorRows.slice(0, 20).map((row) => {
                    const dtInfo = formatMatchDateTime(row.fx.startTime, row.fx.status, row.fx.statusDetail);
                    return (
                      <tr key={row.fx.id} className="hover:bg-white/[0.02]">
                        <td className="py-4 pr-3">
                          <div className="flex items-center gap-2">
                            <span>{SPORT_META[row.fx.sport].emoji}</span>
                            <span className="font-bold text-sm text-white">{row.pick.selection}</span>
                          </div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {row.fx.homeTeam} vs {row.fx.awayTeam} • <span className="text-orange-300">{dtInfo.label}</span>
                          </div>
                        </td>
                        <td className="py-4 px-3 font-bold text-sm text-emerald-400">{row.pick.modelProbability}%</td>
                        <td className="py-4 px-3">
                          <div className="text-base font-extrabold font-mono text-[#FF8A3D]">@{row.bestOdds.toFixed(2)}</div>
                          <div className="text-[11px] text-zinc-400">{row.bestQuoteName}</div>
                        </td>
                        <td className="py-4 px-3">
                          <div className="font-semibold text-white">{row.recommendedPlatform}</div>
                          {row.highlightPerk && <div className="text-xs text-orange-300 mt-0.5">⚡ {row.highlightPerk}</div>}
                        </td>
                        <td className="py-4 pl-3 text-right">
                          <button
                            onClick={() => {
                              addCustomLeg(row.fx, row.pick);
                              setModeTab('CUSTOM_BUILDER');
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[#191B24] hover:bg-[#FF6B1A] text-white text-xs font-bold transition"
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
      {/* TAB 4: ALL MATCHES — CLEAN SCHEDULE & SPORT FILTERS                 */}
      {/* =================================================================== */}
      {modeTab === 'MATCHS' && (
        <div className="flex-1 flex flex-col gap-4 min-h-0">
          <div className="panel-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setSportFilter('ALL')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${
                  sportFilter === 'ALL' ? 'bg-white text-black border-white' : 'bg-[#191B24] text-zinc-400 border-white/10'
                }`}
              >
                Tous ({snapshot.sports.length})
              </button>
              {ALL_SPORTS.map((sp) => (
                <button
                  key={sp}
                  onClick={() => setSportFilter(sp)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${
                    sportFilter === sp ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]' : 'bg-[#191B24] text-zinc-300 border-white/10'
                  }`}
                >
                  <span>{SPORT_META[sp].emoji}</span>
                  <span>{SPORT_META[sp].label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { k: 'ALL', l: 'Toutes dates' },
                  { k: 'TONIGHT', l: `🌙 Ce soir (${tonightMatchCount})` },
                  { k: 'LIVE_NOW', l: `🔴 Direct (${liveNowCount})` },
                ] as Array<{ k: ScheduleFilter; l: string }>
              ).map((sf) => (
                <button
                  key={sf.k}
                  onClick={() => setScheduleFilter(sf.k)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${
                    scheduleFilter === sf.k
                      ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                      : 'bg-[#191B24] text-zinc-300 border-white/10'
                  }`}
                >
                  {sf.l}
                </button>
              ))}
              <select
                value={singleMarketCat}
                onChange={(e) => handleMarketCatChange(e.target.value as MarketOrComboFilter)}
                className="px-3 py-1.5 rounded-full bg-[#191B24] border border-white/10 text-xs font-bold text-white"
              >
                {MARKET_CAT_OPTIONS.filter(
                  (o) => o.key !== 'BIG_ODDS_5PCT' && o.key !== 'ODD_OVER_100' && o.key !== 'LEGS_8_PLUS'
                ).map((o) => (
                  <option key={o.key} className="bg-[#12131A]" value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 flex-1 min-h-0">
            <div className="panel-card xl:col-span-5 flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between text-xs text-zinc-400">
                <span>{filteredMatches.length} matchs officiels (triés par heure)</span>
                <span>★ favori</span>
              </div>
              <div className="overflow-y-auto flex-1 divide-y divide-white/[0.07]">
                {filteredMatches.length === 0 ? (
                  <div className="p-10 text-center text-sm text-zinc-400">
                    Aucun match pour ce filtre.
                  </div>
                ) : (
                  filteredMatches.map((fx) => {
                    const isSel = activeMatch?.id === fx.id;
                    const isFav = favFixtures.includes(fx.id);
                    const bp = getDisplayedPick(fx);
                    const dtInfo = formatMatchDateTime(fx.startTime, fx.status, fx.statusDetail);
                    const fxAlert = getMatchContextAlerts(fx, snapshot.news);
                    return (
                      <div
                        key={fx.id}
                        onClick={() => {
                          onSelect(fx);
                          setCustomStake(String(bp.recommendedStakeEur));
                        }}
                        className={`cursor-pointer px-5 py-4 transition space-y-2 ${
                          isSel ? 'bg-orange-500/12 border-l-2 border-l-[#FF6B1A]' : 'hover:bg-white/[0.03]'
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
                            <span className="text-xs font-semibold text-zinc-300">
                              {SPORT_META[fx.sport].emoji} {fx.league}
                            </span>
                            {fxAlert.shortBadge && (
                              <span
                                title={fxAlert.tooltipSummary}
                                className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-bold"
                              >
                                {fxAlert.shortBadge}
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-xs font-bold flex items-center gap-1 shrink-0 ${
                              dtInfo.isLive ? 'text-rose-400' : 'text-orange-300'
                            }`}
                          >
                            <Calendar className="w-3 h-3" /> {dtInfo.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="text-sm font-bold text-white truncate">
                            {fx.homeTeam} <span className="text-zinc-500 font-normal">vs</span> {fx.awayTeam}
                          </div>
                          <span className="text-base font-extrabold font-mono text-[#FF8A3D] shrink-0">
                            <AnimatedValue value={bp.bookmakerOdds} prefix="@" decimals={2} />
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-300 truncate">{bp.selection}</span>
                          <span className="text-emerald-400 font-bold shrink-0">
                            Win <AnimatedValue value={bp.modelProbability} suffix="%" decimals={1} showDelta={false} />
                          </span>
                        </div>

                        {fxAlert.hasRiskAlert && fxAlert.tooltipSummary && (
                          <div className="text-[11px] text-rose-200/90 bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-1 truncate">
                            ⚠️ {fxAlert.tooltipSummary}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="panel-card xl:col-span-7 p-6 overflow-y-auto space-y-6">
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
                    singleMarketCat === 'ALL'
                      ? activeMatch.allPicks
                      : activeMatch.allPicks.filter((p) => p.marketCategory === singleMarketCat);
                  const activeAlerts = getMatchContextAlerts(activeMatch, snapshot.news);

                  return (
                    <>
                      <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <SportBadge sport={activeMatch.sport} />
                            <span className="text-xs text-zinc-400">{activeMatch.league}</span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                dtInfo.isLive ? 'bg-rose-500/20 text-rose-300' : 'bg-orange-500/15 text-orange-300'
                              }`}
                            >
                              {dtInfo.label}
                            </span>
                            {activeAlerts.shortBadge && (
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/45 text-rose-200 text-xs font-bold">
                                {activeAlerts.shortBadge}
                              </span>
                            )}
                          </div>
                          <h2 className="text-2xl font-extrabold text-white">
                            {activeMatch.homeTeam} <span className="text-zinc-500 font-normal">vs</span>{' '}
                            {activeMatch.awayTeam}
                          </h2>
                          <div className="text-xs text-zinc-400 flex gap-4">
                            <span>Bilan : <strong className="text-white">{activeMatch.homeRecord}</strong> vs <strong className="text-white">{activeMatch.awayRecord}</strong></span>
                            <span>Elo : <strong className="text-orange-300">{activeMatch.homeElo}</strong> vs <strong className="text-orange-300">{activeMatch.awayElo}</strong></span>
                          </div>
                        </div>
                        <ReliabilityBadge grade={activeMatch.reliabilityGrade} score={activeMatch.reliabilityScore} />
                      </div>

                      {/* LIVE INJURY, LINEUP & TEAM NEWS ALERT BOX */}
                      {(activeAlerts.allInjuries.length > 0 || activeAlerts.relatedNews.length > 0) && (
                        <div
                          className={`rounded-2xl p-4 border space-y-3 ${
                            activeAlerts.hasRiskAlert
                              ? 'bg-rose-500/10 border-rose-500/35'
                              : 'bg-orange-500/10 border-orange-500/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-extrabold text-rose-200 flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 text-rose-400" />
                              Alertes Blessures, Compos &amp; Infos sur ce Match
                            </div>
                            <span className="text-[11px] text-zinc-300">
                              {activeAlerts.outCount > 0 && `${activeAlerts.outCount} forfait(s) `}
                              {activeAlerts.uncertainCount > 0 && `${activeAlerts.uncertainCount} incertain(s)`}
                            </span>
                          </div>

                          {activeAlerts.allInjuries.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {activeAlerts.allInjuries.slice(0, 6).map((inj) => (
                                <div
                                  key={inj.id}
                                  className="rounded-xl bg-black/40 border border-white/[0.07] px-3 py-2 flex items-start justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-white truncate">
                                      {inj.playerName}{' '}
                                      <span className="text-orange-300 font-normal">({inj.team})</span>
                                    </div>
                                    <div className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">{inj.detail}</div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                      inj.status === 'OUT'
                                        ? 'bg-rose-500/25 text-rose-200'
                                        : 'bg-amber-500/20 text-amber-200'
                                    }`}
                                  >
                                    {inj.statusLabelFr}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {activeAlerts.relatedNews.length > 0 && (
                            <div className="space-y-1.5">
                              {activeAlerts.relatedNews.slice(0, 3).map((n) => (
                                <div
                                  key={n.id}
                                  className="rounded-xl bg-black/35 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="text-orange-300 font-bold mr-1.5">
                                      {n.category === 'INJURY'
                                        ? '🩹 Blessure :'
                                        : n.category === 'LINEUP'
                                          ? '📋 Compo :'
                                          : '📰 Actu :'}
                                    </span>
                                    <span className="text-zinc-200">{n.title}</span>
                                    <span className="text-zinc-500 ml-1.5">({n.source})</span>
                                  </div>
                                  <button
                                    onClick={() => void window.oracleApi.openExternalUrl(n.url)}
                                    className="text-[11px] font-bold text-orange-300 hover:text-orange-200 flex items-center gap-1 shrink-0"
                                  >
                                    Lire <ExternalLink className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-4 text-center tabular-nums">
                        <div className="rounded-2xl bg-[#191B24] border border-emerald-500/30 p-4">
                          <div className="text-xs text-zinc-400 truncate">{activeMatch.homeTeam}</div>
                          <div className="text-2xl font-black text-emerald-400 mt-1">
                            <AnimatedValue value={activeMatch.winProbHome} suffix="%" decimals={1} />
                          </div>
                        </div>
                        <div className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4">
                          <div className="text-xs text-zinc-400">
                            {activeMatch.drawProb !== undefined ? 'Match Nul / OT' : 'Score Projeté'}
                          </div>
                          <div className="text-2xl font-black text-white mt-1 font-mono">
                            {activeMatch.drawProb !== undefined ? (
                              <AnimatedValue value={activeMatch.drawProb} suffix="%" decimals={1} />
                            ) : (
                              `${activeMatch.expectedHomeScore} - ${activeMatch.expectedAwayScore}`
                            )}
                          </div>
                        </div>
                        <div className="rounded-2xl bg-[#191B24] border border-orange-500/30 p-4">
                          <div className="text-xs text-zinc-400 truncate">{activeMatch.awayTeam}</div>
                          <div className="text-2xl font-black text-orange-300 mt-1">{activeMatch.winProbAway}%</div>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                            Pronostics disponibles ({visiblePicks.length})
                          </h3>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-zinc-400">Mise (€) :</span>
                            <input
                              type="number"
                              min={1}
                              value={customStake}
                              onChange={(e) => setCustomStake(e.target.value)}
                              placeholder="Kelly"
                              className="w-20 px-2.5 py-1 rounded-xl bg-[#191B24] border border-white/15 text-xs text-white font-mono"
                            />
                          </div>
                        </div>

                        {visiblePicks.map((pick) => (
                          <div
                            key={pick.id}
                            className="rounded-2xl bg-[#191B24] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-4"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-white">{pick.selection}</span>
                                <span className="text-xs text-zinc-400">({pick.marketType})</span>
                                {pick.activePerks.slice(0, 1).map((pk) => (
                                  <span key={pk.id} className="text-[11px] px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 font-bold">
                                    ⚡ {pk.badge}
                                  </span>
                                ))}
                              </div>
                              <p className="text-xs text-zinc-400">{pick.rationale}</p>
                            </div>

                            <div className="flex items-center gap-3 shrink-0 tabular-nums">
                              <div className="text-right">
                                <div className="text-base font-extrabold font-mono text-[#FF8A3D]">
                                  @{pick.bookmakerOdds.toFixed(2)}
                                </div>
                                <div className="text-xs font-bold text-emerald-400">Win {pick.modelProbability}%</div>
                              </div>
                              <button
                                onClick={() => addCustomLeg(activeMatch, pick)}
                                title="Ajouter au combiné sur-mesure"
                                className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white"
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
                        <div className="space-y-2.5">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                            Scores Exacts Probables (Poisson)
                          </h3>
                          <div className="grid grid-cols-3 sm:grid-cols-9 gap-2 text-center tabular-nums">
                            {activeMatch.scoreMatrix.map((c, idx) => (
                              <div key={idx} className="rounded-xl bg-[#191B24] border border-white/[0.08] py-2">
                                <div className="text-xs font-bold font-mono text-white">
                                  {c.homeGoals}-{c.awayGoals}
                                </div>
                                <div className="text-xs text-orange-300 font-semibold mt-0.5">{c.probability}%</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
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
