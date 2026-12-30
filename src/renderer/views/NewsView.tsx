import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bandage,
  Building2,
  ClipboardList,
  Clock,
  ExternalLink,
  Flame,
  Globe,
  Newspaper,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  AppSnapshot,
  MarketRecommendation,
  NewsCategory,
  NewsDomain,
  NewsItem,
  PlayerInjuryItem,
  SportFixtureAnalysis,
  SportKey,
} from '../../shared/types';
import { SPORT_META } from '../components/Badges';

interface NewsViewProps {
  snapshot: AppSnapshot;
  onSnapshotChange: (s: AppSnapshot) => void;
  onSelectMarket: (m: MarketRecommendation) => void;
  onSelectSport: (s: SportFixtureAnalysis) => void;
}

type NewsTab = 'FEED' | 'INJURIES';

const CATEGORY_META: Record<
  NewsCategory,
  { label: string; short: string; colorClass: string; gradClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  CRASH_CEO: {
    label: 'Alerte Chute / CEO / Crise',
    short: 'Chute / CEO',
    colorClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    gradClass: 'from-rose-950/80 via-[#15131B] to-[#111219]',
    icon: TrendingDown,
  },
  EARNINGS_UP: {
    label: 'Résultats / Hausse / Contrat',
    short: 'Résultats / Hausse',
    colorClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    gradClass: 'from-emerald-950/75 via-[#131819] to-[#111219]',
    icon: TrendingUp,
  },
  INJURY: {
    label: 'Blessure / Forfait / Absent',
    short: 'Blessure / Forfait',
    colorClass: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
    gradClass: 'from-rose-950/75 via-[#191318] to-[#111219]',
    icon: Bandage,
  },
  LINEUP: {
    label: 'Compo / Effectif / Transfert',
    short: 'Compo / Mercato',
    colorClass: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
    gradClass: 'from-amber-950/70 via-[#181614] to-[#111219]',
    icon: ClipboardList,
  },
  MACRO_MARKET: {
    label: 'Marché & Économie',
    short: 'Marché / Macro',
    colorClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    gradClass: 'from-sky-950/70 via-[#12161E] to-[#111219]',
    icon: Globe,
  },
  SPORT_NEWS: {
    label: 'Actu Équipe & Match',
    short: 'Actu Sport',
    colorClass: 'bg-white/[0.08] text-zinc-200 border-white/15',
    gradClass: 'from-orange-950/60 via-[#17151A] to-[#111219]',
    icon: Trophy,
  },
};

function formatRelativeTime(ts: number): string {
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  if (diffD === 1) return 'Hier';
  if (diffD <= 7) return `Il y a ${diffD} j`;
  return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

export const NewsView: React.FC<NewsViewProps> = ({
  snapshot,
  onSnapshotChange,
  onSelectMarket,
  onSelectSport,
}) => {
  const [tab, setTab] = useState<NewsTab>('FEED');
  const [domainFilter, setDomainFilter] = useState<'ALL' | NewsDomain>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | NewsCategory>('ALL');
  const [sportFilter, setSportFilter] = useState<'ALL' | SportKey>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Injury tab filters
  const [injurySport, setInjurySport] = useState<'ALL' | SportKey>('ALL');
  const [injuryStatus, setInjuryStatus] = useState<'ALL' | 'OUT' | 'UNCERTAIN'>('ALL');
  const [onlyPlayingSoon, setOnlyPlayingSoon] = useState<boolean>(false);

  const news = snapshot.news || { items: [], injuries: [], lastUpdated: 0, sourcesActive: [] };

  const stats = useMemo(() => {
    const items = news.items || [];
    const injuries = news.injuries || [];
    return {
      total: items.length,
      bourseCount: items.filter((i) => i.domain === 'BOURSE' || i.domain === 'CRYPTO').length,
      sportCount: items.filter((i) => i.domain === 'SPORT').length,
      crashCeoCount: items.filter((i) => i.category === 'CRASH_CEO').length,
      injuryNewsCount: items.filter((i) => i.category === 'INJURY' || i.category === 'LINEUP').length,
      officialOutCount: injuries.filter((x) => x.status === 'OUT').length,
      playingSoonInjuries: injuries.filter((x) => x.isPlayingSoon).length,
    };
  }, [news]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (news.items || []).filter((item) => {
      if (domainFilter !== 'ALL' && item.domain !== domainFilter) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (sportFilter !== 'ALL' && item.sport !== sportFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.source} ${item.relatedSymbols.join(' ')} ${item.relatedTeams.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [news.items, domainFilter, categoryFilter, sportFilter, search]);

  const filteredInjuries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (news.injuries || []).filter((inj) => {
      if (onlyPlayingSoon && !inj.isPlayingSoon) return false;
      if (injurySport !== 'ALL' && inj.sport !== injurySport) return false;
      if (injuryStatus === 'OUT' && inj.status !== 'OUT') return false;
      if (injuryStatus === 'UNCERTAIN' && inj.status === 'OUT') return false;
      if (q) {
        const hay = `${inj.playerName} ${inj.team} ${inj.league} ${inj.detail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [news.injuries, onlyPlayingSoon, injurySport, injuryStatus, search]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const updated = await window.oracleApi.refreshNews();
      onSnapshotChange(updated);
    } finally {
      setRefreshing(false);
    }
  }

  function openLink(url: string) {
    void window.oracleApi.openExternalUrl(url);
  }

  function jumpToSymbol(sym: string) {
    const found = snapshot.markets.find((m) => m.symbol.toUpperCase() === sym.toUpperCase());
    if (found) onSelectMarket(found);
  }

  function jumpToTeam(teamName: string) {
    const low = teamName.toLowerCase();
    const found = snapshot.sports.find(
      (s) => s.homeTeam.toLowerCase().includes(low) || s.awayTeam.toLowerCase().includes(low)
    );
    if (found) onSelectSport(found);
  }

  function markImageFailed(id: string) {
    setFailedImages((prev) => ({ ...prev, [id]: true }));
  }

  return (
    <div className="space-y-6 max-w-[1520px] mx-auto pb-10">
      {/* Header Banner */}
      <div className="panel-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Newspaper className="w-5 h-5 text-[#FF6B1A]" />
            <h2 className="text-xl font-bold text-white">News Live — Bourse, CEO &amp; Infirmerie Sport</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold">
              100% Temps Réel
            </span>
          </div>
          <p className="text-sm text-zinc-400">
            Toutes les infos qui font bouger un match ou une action : joueur blessé ou forfait, compo d&apos;équipe, décision de CEO, chute boursière et résultats.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {news.sourcesActive.length > 0 && (
            <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-zinc-400">
              {news.sourcesActive.map((src) => (
                <span
                  key={src}
                  className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.07] text-zinc-300"
                >
                  {src}
                </span>
              ))}
            </div>
          )}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="btn-solar px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Actualisation...' : 'Actualiser les News'}
          </button>
        </div>
      </div>

      {/* 4 Clear Summary Counters */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
        <button
          onClick={() => {
            setTab('FEED');
            setDomainFilter('BOURSE');
            setCategoryFilter('CRASH_CEO');
          }}
          className="panel-card hover:border-rose-500/45 p-4 text-left transition"
        >
          <div className="text-xs text-zinc-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" /> Alertes Bourse &amp; CEO
          </div>
          <div className="text-2xl font-extrabold text-rose-300 mt-1">{stats.crashCeoCount}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Chutes, crises, annonces PDG</div>
        </button>

        <button
          onClick={() => {
            setTab('FEED');
            setDomainFilter('SPORT');
            setCategoryFilter('INJURY');
          }}
          className="panel-card hover:border-orange-500/45 p-4 text-left transition"
        >
          <div className="text-xs text-zinc-400 flex items-center gap-1.5">
            <Bandage className="w-3.5 h-3.5 text-[#FF8A3D]" /> Actus Blessures &amp; Compos
          </div>
          <div className="text-2xl font-extrabold text-[#FF8A3D] mt-1">{stats.injuryNewsCount}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Absents, forfaits, compos probables</div>
        </button>

        <button
          onClick={() => {
            setTab('INJURIES');
            setOnlyPlayingSoon(stats.playingSoonInjuries > 0);
          }}
          className="panel-card hover:border-rose-500/45 p-4 text-left transition"
        >
          <div className="text-xs text-zinc-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-rose-400" /> Infirmerie Officielle ESPN
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">
            {news.injuries.length}{' '}
            <span className="text-xs font-bold text-rose-400">({stats.officialOutCount} forfaits)</span>
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            Dont {stats.playingSoonInjuries} sur des matchs à venir
          </div>
        </button>

        <button
          onClick={() => {
            setTab('FEED');
            setDomainFilter('ALL');
            setCategoryFilter('ALL');
            setSportFilter('ALL');
          }}
          className="panel-card hover:border-emerald-500/45 p-4 text-left transition"
        >
          <div className="text-xs text-zinc-400 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-emerald-400" /> Total Flux Live
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">{stats.total} articles</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            {stats.bourseCount} Bourse/Crypto • {stats.sportCount} Sport
          </div>
        </button>
      </div>

      {/* Mode Switch + Search Bar */}
      <div className="panel-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('FEED')}
              className={`px-4 py-2 rounded-full text-xs font-bold border transition flex items-center gap-2 ${
                tab === 'FEED'
                  ? 'bg-white text-black border-white'
                  : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:border-orange-500/40'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5 text-[#FF6B1A]" />
              Fil d&apos;Actualités ({filteredItems.length})
            </button>
            <button
              onClick={() => setTab('INJURIES')}
              className={`px-4 py-2 rounded-full text-xs font-bold border transition flex items-center gap-2 ${
                tab === 'INJURIES'
                  ? 'bg-white text-black border-white'
                  : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:border-rose-500/40'
              }`}
            >
              <Bandage className="w-3.5 h-3.5 text-rose-500" />
              Infirmerie Live — Blessés &amp; Absents ({filteredInjuries.length})
            </button>
          </div>

          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'FEED'
                  ? 'Chercher une action, CEO, équipe, joueur, blessure...'
                  : 'Chercher un joueur blessé ou une équipe...'
              }
              className="w-full pl-10 pr-4 py-2 rounded-full bg-[#191B24] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/50"
            />
          </div>
        </div>

        {/* Sub-filters for FEED */}
        {tab === 'FEED' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
            {[
              { key: 'ALL' as const, label: 'Tout voir' },
              { key: 'BOURSE' as const, label: '📈 Bourse' },
              { key: 'CRYPTO' as const, label: '₿ Crypto' },
              { key: 'SPORT' as const, label: '🏆 Sport' },
            ].map((d) => (
              <button
                key={d.key}
                onClick={() => {
                  setDomainFilter(d.key);
                  if (d.key !== 'SPORT') setSportFilter('ALL');
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                  domainFilter === d.key
                    ? 'bg-[#FF6B1A] text-white'
                    : 'bg-[#191B24] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                {d.label}
              </button>
            ))}

            <span className="text-zinc-600 px-1">|</span>

            {[
              { key: 'ALL' as const, label: 'Tous sujets' },
              { key: 'CRASH_CEO' as const, label: '📉 Chute / CEO' },
              { key: 'EARNINGS_UP' as const, label: '🚀 Hausse / Résultats' },
              { key: 'INJURY' as const, label: '🩹 Blessures / Forfaits' },
              { key: 'LINEUP' as const, label: '📋 Compos / Mercato' },
              { key: 'MACRO_MARKET' as const, label: '🌍 Macro' },
            ].map((c) => (
              <button
                key={c.key}
                onClick={() => setCategoryFilter(c.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  categoryFilter === c.key
                    ? 'bg-white/15 border-orange-400/60 text-white'
                    : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}

            {domainFilter === 'SPORT' && (
              <>
                <span className="text-zinc-600 px-1">|</span>
                {(['ALL', 'FOOT', 'BASKET', 'NHL', 'NFL', 'RUGBY', 'TENNIS'] as const).map((sp) => (
                  <button
                    key={sp}
                    onClick={() => setSportFilter(sp)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                      sportFilter === sp
                        ? 'bg-emerald-500 text-black'
                        : 'bg-[#191B24] text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {sp === 'ALL' ? 'Tous sports' : `${SPORT_META[sp].emoji} ${SPORT_META[sp].label}`}
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {/* Sub-filters for INJURIES */}
        {tab === 'INJURIES' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
            <button
              onClick={() => setOnlyPlayingSoon((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                onlyPlayingSoon
                  ? 'bg-[#FF6B1A] text-white border-[#FF6B1A]'
                  : 'bg-[#191B24] text-zinc-300 border-white/10'
              }`}
            >
              ⏰ Matchs à venir uniquement ({stats.playingSoonInjuries})
            </button>
            {(['ALL', 'BASKET', 'NFL', 'NHL'] as const).map((sp) => (
              <button
                key={sp}
                onClick={() => setInjurySport(sp)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                  injurySport === sp ? 'bg-white text-black' : 'bg-[#191B24] text-zinc-300'
                }`}
              >
                {sp === 'ALL' ? 'Toutes ligues' : `${SPORT_META[sp].emoji} ${SPORT_META[sp].label}`}
              </button>
            ))}
            <span className="text-zinc-600 px-1">|</span>
            {[
              { key: 'ALL' as const, label: 'Tous statuts' },
              { key: 'OUT' as const, label: '🔴 Forfaits confirmés' },
              { key: 'UNCERTAIN' as const, label: '🟠 Incertains / Jour le jour' },
            ].map((st) => (
              <button
                key={st.key}
                onClick={() => setInjuryStatus(st.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  injuryStatus === st.key
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* CONTENT: NEWS FEED WITH REAL HD IMAGES */}
      {tab === 'FEED' && (
        <>
          {filteredItems.length === 0 ? (
            <div className="panel-card p-10 text-center space-y-3">
              <div className="text-sm font-bold text-white">
                {news.items.length === 0
                  ? 'Chargement des actualités en direct...'
                  : 'Aucune actualité ne correspond à ces filtres.'}
              </div>
              <p className="text-xs text-zinc-400">
                Clique sur « Actualiser les News » ou élargis les filtres ci-dessus.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredItems.map((item: NewsItem) => {
                const meta = CATEGORY_META[item.category];
                const CatIcon = meta.icon;
                const showPhoto = Boolean(item.imageUrl && !failedImages[item.id]);
                const impactBadge =
                  item.impact === 'POSITIVE'
                    ? { label: 'Impact Positif', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' }
                    : item.impact === 'NEGATIVE'
                      ? { label: 'Risque / Baisse', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' }
                      : item.impact === 'ALERT'
                        ? { label: 'À Surveiller', cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40' }
                        : { label: 'Info Marché', cls: 'bg-white/[0.08] text-zinc-300 border-white/15' };

                return (
                  <article
                    key={item.id}
                    className="panel-card panel-card-interactive animate-card-in overflow-hidden flex flex-col justify-between transition"
                  >
                    <div>
                      {/* Cover Image or Clean Themed Fallback Strip */}
                      {showPhoto ? (
                        <div className="relative h-44 w-full bg-[#0D0E14] overflow-hidden border-b border-white/[0.06]">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() => markImageFailed(item.id)}
                            className="w-full h-full object-cover object-center transition duration-500 hover:scale-[1.03]"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#111219] via-black/25 to-transparent" />
                          <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border backdrop-blur-md inline-flex items-center gap-1 ${meta.colorClass}`}
                            >
                              <CatIcon className="w-3 h-3" />
                              {meta.short}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border backdrop-blur-md ${impactBadge.cls}`}>
                              {impactBadge.label}
                            </span>
                          </div>
                          <div className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-[11px] text-zinc-200 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-orange-400" />
                            {formatRelativeTime(item.publishedAt)}
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`px-5 py-3 bg-gradient-to-r ${meta.gradClass} border-b border-white/[0.06] flex items-center justify-between gap-2 flex-wrap`}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${meta.colorClass}`}
                            >
                              <CatIcon className="w-3 h-3" />
                              {meta.short}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${impactBadge.cls}`}>
                              {impactBadge.label}
                            </span>
                          </div>
                          <span className="text-[11px] text-zinc-300 flex items-center gap-1 shrink-0">
                            <Clock className="w-3 h-3 text-orange-400" />
                            {formatRelativeTime(item.publishedAt)}
                          </span>
                        </div>
                      )}

                      {/* Card Body */}
                      <div className="p-5 space-y-2.5">
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                          <span className="font-semibold text-orange-300">{item.source}</span>
                          <span>•</span>
                          <span>
                            {item.sport
                              ? `${SPORT_META[item.sport].emoji} ${SPORT_META[item.sport].label}`
                              : item.domain === 'CRYPTO'
                                ? '₿ Crypto'
                                : '📈 Bourse'}
                          </span>
                        </div>

                        <h3 className="text-[15px] font-bold text-white leading-snug">{item.title}</h3>

                        <p className="text-xs text-zinc-300 leading-relaxed line-clamp-3">{item.summary}</p>

                        <div className="rounded-xl bg-black/35 border border-white/[0.06] px-3.5 py-2 text-[11px] text-zinc-300 leading-relaxed">
                          <strong className="text-orange-300">Pourquoi ça compte : </strong>
                          {item.impactExplanation}
                        </div>
                      </div>
                    </div>

                    {/* Footer: linked tickers / teams + open original source */}
                    <div className="px-5 pb-4 pt-2 flex items-center justify-between gap-2 flex-wrap border-t border-white/[0.06]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {item.relatedSymbols.map((sym) => {
                          const existsInApp = snapshot.markets.some(
                            (m) => m.symbol.toUpperCase() === sym.toUpperCase()
                          );
                          return (
                            <button
                              key={sym}
                              onClick={() => existsInApp && jumpToSymbol(sym)}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold transition ${
                                existsInApp
                                  ? 'bg-orange-500/20 text-orange-200 hover:bg-orange-500/35 cursor-pointer'
                                  : 'bg-white/[0.06] text-zinc-400 cursor-default'
                              }`}
                            >
                              {sym}
                              {existsInApp ? ' →' : ''}
                            </button>
                          );
                        })}
                        {item.relatedTeams.map((tm) => (
                          <button
                            key={tm}
                            onClick={() => jumpToTeam(tm)}
                            className="px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-semibold transition flex items-center gap-0.5"
                          >
                            {tm} <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ))}
                      </div>

                      <button
                        onClick={() => openLink(item.url)}
                        className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-orange-500/25 border border-white/10 hover:border-orange-500/40 text-[11px] font-bold text-white flex items-center gap-1.5 transition"
                      >
                        Lire l&apos;article <ExternalLink className="w-3 h-3 text-orange-400" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* CONTENT: OFFICIAL LIVE INJURIES WITH PLAYER HEADSHOTS */}
      {tab === 'INJURIES' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-orange-500/10 border border-orange-500/30 px-5 py-3.5 text-xs text-zinc-200 leading-relaxed">
            <strong className="text-orange-300">À quoi ça sert ?</strong> Avant de valider un pari NBA, NFL ou NHL, vérifie ici si un joueur clé de l&apos;équipe est <strong className="text-rose-300">Forfait (Absent)</strong> ou <strong className="text-amber-200">Incertain</strong>. Ces mêmes alertes apparaissent aussi directement sur chaque match dans <strong>Paris Sportifs</strong>.
          </div>

          {filteredInjuries.length === 0 ? (
            <div className="panel-card p-10 text-center text-sm text-zinc-400">
              Aucun joueur blessé ne correspond à ces filtres.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredInjuries.map((inj: PlayerInjuryItem) => {
                const stColor =
                  inj.status === 'OUT'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/45'
                    : inj.status === 'DOUBTFUL'
                      ? 'bg-orange-500/20 text-orange-300 border-orange-500/45'
                      : 'bg-amber-500/15 text-amber-200 border-amber-500/35';
                const showHeadshot = Boolean(inj.headshotUrl && !failedImages[inj.id]);
                const initials = inj.playerName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <div
                    key={inj.id}
                    className={`panel-card p-4 space-y-2.5 ${
                      inj.isPlayingSoon ? 'border-orange-500/35' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {showHeadshot ? (
                          <img
                            src={inj.headshotUrl}
                            alt={inj.playerName}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() => markImageFailed(inj.id)}
                            className="w-11 h-11 rounded-full object-cover bg-[#191B24] border border-white/15 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-[#191B24] border border-white/15 flex items-center justify-center text-xs font-extrabold text-orange-300 shrink-0">
                            {initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-bold text-zinc-300">
                              {SPORT_META[inj.sport].emoji} {inj.league}
                            </span>
                            {inj.isPlayingSoon && (
                              <span className="px-2 py-0.5 rounded-full bg-[#FF6B1A]/20 border border-[#FF6B1A]/45 text-orange-200 text-[10px] font-bold">
                                ⏰ Match bientôt
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-extrabold text-white truncate mt-0.5">
                            {inj.playerName}{' '}
                            {inj.position && (
                              <span className="text-xs font-mono font-semibold text-zinc-400">
                                ({inj.position})
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-orange-300 truncate">{inj.team}</div>
                        </div>
                      </div>

                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border shrink-0 ${stColor}`}>
                        {inj.statusLabelFr}
                      </span>
                    </div>

                    <p className="text-xs text-zinc-300 leading-relaxed">{inj.detail}</p>

                    <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1.5 border-t border-white/[0.06]">
                      <span>Mis à jour : {formatRelativeTime(inj.updatedAt)}</span>
                      {inj.isPlayingSoon && (
                        <button
                          onClick={() => jumpToTeam(inj.team)}
                          className="text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-0.5"
                        >
                          Voir le match <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
