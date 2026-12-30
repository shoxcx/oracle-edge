import React from 'react';
import {
  DataSourceTag,
  FeasibilityVerdict,
  MarketAction,
  ReliabilityGrade,
  SportKey,
} from '../../shared/types';

export function ReliabilityBadge({
  grade,
  score,
  compact = false,
}: {
  grade: ReliabilityGrade;
  score?: number;
  compact?: boolean;
}) {
  const styles: Record<ReliabilityGrade, string> = {
    'A+': 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
    A: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30',
    'B+': 'bg-orange-500/15 text-orange-300 border-orange-400/35',
    B: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    C: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold tabular-nums ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      } ${styles[grade]}`}
      title="Indice de fiabilité basé sur les données réelles, le consensus inter-modèles et la robustesse statistique"
    >
      <span>Fiab. {grade}</span>
      {score !== undefined && <span className="opacity-75">{score}%</span>}
    </span>
  );
}

export function ActionBadge({ action }: { action: MarketAction }) {
  const map: Record<MarketAction, { label: string; cls: string }> = {
    STRONG_BUY: { label: 'ACHAT FORT', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45' },
    BUY: { label: 'ACHAT', cls: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30' },
    HOLD: { label: 'NEUTRE', cls: 'bg-zinc-700/35 text-zinc-300 border-zinc-600/40' },
    SELL: { label: 'VENDRE', cls: 'bg-orange-500/20 text-orange-300 border-orange-400/40' },
    STRONG_SELL: { label: 'VENTE FORTE', cls: 'bg-rose-500/20 text-rose-300 border-rose-400/45' },
  };
  const item = map[action];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function DataSourceBadge({ source }: { source: DataSourceTag }) {
  const labels: Record<DataSourceTag, string> = {
    LIVE_YAHOO: 'YAHOO TEMPS RÉEL',
    LIVE_BINANCE: 'BINANCE TEMPS RÉEL',
    LIVE_ALPACA: 'ALPACA TEMPS RÉEL',
    LIVE_ESPN: 'FLUX OFFICIEL ESPN',
    LIVE_ODDS_API: 'COTES MULTI-SITES',
    CACHED: 'CACHE',
    SIMULATED_FALLBACK: 'HORS-LIGNE',
  };
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wider bg-emerald-500/10 text-emerald-300 border-emerald-500/25">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      {labels[source]}
    </span>
  );
}

export function formatMatchDateTime(
  startTimeIso: string,
  status?: 'UPCOMING' | 'LIVE' | 'FINISHED',
  statusDetail?: string
): { label: string; isToday: boolean; isTonight: boolean; isTomorrow: boolean; isLive: boolean } {
  const dt = new Date(startTimeIso);
  const now = new Date();
  const isActuallyLive = status === 'LIVE' && dt.getTime() <= now.getTime() + 15 * 60_000;

  // Cutoff for "Ce soir / Cette nuit" = tomorrow 06:30 local (includes late-night NBA/NHL/NFL!)
  const tonightCutoff = new Date(now);
  tonightCutoff.setDate(tonightCutoff.getDate() + 1);
  tonightCutoff.setHours(6, 30, 0, 0);
  const isTonight =
    isActuallyLive || (dt.getTime() >= now.getTime() - 3 * 3600_000 && dt.getTime() <= tonightCutoff.getTime());

  if (isActuallyLive) {
    return {
      label: statusDetail ? `EN DIRECT • ${statusDetail}` : 'EN DIRECT',
      isToday: true,
      isTonight: true,
      isTomorrow: false,
      isLive: true,
    };
  }

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);

  const timeStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (sameDay(dt, now)) {
    return { label: `Ce soir • ${timeStr}`, isToday: true, isTonight: true, isTomorrow: false, isLive: false };
  }
  if (sameDay(dt, tomorrow) && dt.getHours() < 7) {
    return { label: `Cette nuit • ${timeStr}`, isToday: false, isTonight: true, isTomorrow: true, isLive: false };
  }
  if (sameDay(dt, tomorrow)) {
    return { label: `Demain • ${timeStr}`, isToday: false, isTonight: false, isTomorrow: true, isLive: false };
  }
  const dayStr = dt.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
  return {
    label: `${dayStr.charAt(0).toUpperCase() + dayStr.slice(1)} • ${timeStr}`,
    isToday: false,
    isTonight: false,
    isTomorrow: false,
    isLive: false,
  };
}

export const SPORT_META: Record<SportKey, { label: string; emoji: string; badgeCls: string }> = {
  FOOT: { label: 'Football', emoji: '⚽', badgeCls: 'bg-white/[0.06] text-zinc-100 border-white/10' },
  BASKET: { label: 'NBA / Basket', emoji: '🏀', badgeCls: 'bg-orange-500/15 text-orange-200 border-orange-500/30' },
  NHL: { label: 'NHL', emoji: '🏒', badgeCls: 'bg-sky-500/12 text-sky-200 border-sky-500/25' },
  NFL: { label: 'NFL', emoji: '🏈', badgeCls: 'bg-amber-500/12 text-amber-200 border-amber-500/25' },
  TENNIS: { label: 'Tennis', emoji: '🎾', badgeCls: 'bg-lime-500/12 text-lime-200 border-lime-500/25' },
  RUGBY: { label: 'Rugby', emoji: '🏉', badgeCls: 'bg-rose-500/12 text-rose-200 border-rose-500/25' },
};

export function SportBadge({ sport }: { sport: SportKey }) {
  const m = SPORT_META[sport];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${m.badgeCls}`}>
      <span>{m.emoji}</span>
      <span>{m.label}</span>
    </span>
  );
}

export function VerdictBadge({ verdict }: { verdict: FeasibilityVerdict }) {
  const map: Record<FeasibilityVerdict, { label: string; cls: string }> = {
    ATTEIGNABLE: { label: 'ATTEIGNABLE', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
    AMBITIEUX: { label: 'AMBITIEUX', cls: 'bg-orange-500/20 text-orange-300 border-orange-400/40' },
    TRES_RISQUE: { label: 'TRÈS RISQUÉ', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
    IRREALISTE: { label: 'IRRÉALISTE', cls: 'bg-rose-500/25 text-rose-300 border-rose-400/50' },
  };
  const v = map[verdict];
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold tracking-wider ${v.cls}`}>
      {v.label}
    </span>
  );
}

export function formatEur(val: number): string {
  return `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}
