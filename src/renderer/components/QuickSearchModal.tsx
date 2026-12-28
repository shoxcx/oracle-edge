import React, { useMemo, useState } from 'react';
import { Search, Sparkles, TrendingUp, Trophy, X } from 'lucide-react';
import { AppSnapshot, MarketRecommendation, SportFixtureAnalysis } from '../../shared/types';
import { formatEur, ReliabilityBadge, SPORT_META } from './Badges';

interface QuickSearchModalProps {
  snapshot: AppSnapshot;
  onClose: () => void;
  onSelectMarket: (m: MarketRecommendation) => void;
  onSelectSport: (s: SportFixtureAnalysis) => void;
  onOpenCombines: () => void;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  snapshot,
  onClose,
  onSelectMarket,
  onSelectSport,
  onOpenCombines,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const markets = snapshot.markets
      .filter((m) => !q || m.symbol.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
      .slice(0, 5);
    const sports = snapshot.sports
      .filter(
        (s) =>
          !q ||
          s.homeTeam.toLowerCase().includes(q) ||
          s.awayTeam.toLowerCase().includes(q) ||
          s.league.toLowerCase().includes(q)
      )
      .slice(0, 6);
    const parlays = snapshot.parlayProposals
      .filter((p) => !q || p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q))
      .slice(0, 4);
    return { markets, sports, parlays };
  }, [query, snapshot]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-24 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#111116] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-orange-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une action (AAPL, LVMH, BTC), une équipe (Marseille, NBA) ou un combiné..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button onClick={onClose} className="text-zinc-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[440px] overflow-y-auto p-3 space-y-4">
          {results.markets.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <TrendingUp className="w-3 h-3 text-orange-400" /> Bourse &amp; Crypto (Temps Réel)
              </div>
              <div className="space-y-1">
                {results.markets.map((m) => (
                  <button
                    key={m.symbol}
                    onClick={() => {
                      onSelectMarket(m);
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/[0.05] flex items-center justify-between transition"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-xs text-white">{m.symbol}</span>
                      <span className="text-xs text-zinc-400">{m.name}</span>
                      <ReliabilityBadge grade={m.reliabilityGrade} compact />
                    </div>
                    <span className="text-xs font-mono font-bold text-orange-300">{formatEur(m.priceEur)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.sports.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <Trophy className="w-3 h-3 text-orange-400" /> Matchs Live (6 Sports)
              </div>
              <div className="space-y-1">
                {results.sports.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      onSelectSport(s);
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/[0.05] flex items-center justify-between transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span>{SPORT_META[s.sport].emoji}</span>
                      <span className="text-xs font-semibold text-white truncate">
                        {s.homeTeam} vs {s.awayTeam}
                      </span>
                      <span className="text-[11px] text-zinc-500">{s.league}</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-orange-300 shrink-0">
                      @{s.bestPick.bookmakerOdds.toFixed(2)} • {s.bestPick.modelProbability}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.parlays.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-orange-400" /> Combinés IA Proposés
              </div>
              <div className="space-y-1">
                {results.parlays.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      onOpenCombines();
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/[0.05] flex items-center justify-between transition"
                  >
                    <span className="text-xs font-semibold text-white">{p.title}</span>
                    <span className="text-xs font-mono font-bold text-orange-300">
                      @{p.combinedOdds.toFixed(2)} • Win {p.combinedWinProbPct}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
