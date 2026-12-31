import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  BarChart3,
  Bot,
  Download,
  Home,
  Maximize2,
  Minimize2,
  Minus,
  Newspaper,
  RefreshCw,
  Search,
  TrendingUp,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { AppSnapshot, MarketRecommendation, SportFixtureAnalysis } from '../shared/types';
import { OverviewView } from './views/OverviewView';
import { MarketsView } from './views/MarketsView';
import { SportsView } from './views/SportsView';
import { NewsView } from './views/NewsView';
import { MaximizerView } from './views/MaximizerView';
import { AutoPilotVaultView } from './views/AutoPilotVaultView';
import { AnalyticsView } from './views/AnalyticsView';
import { CapitalSetupModal } from './components/CapitalSetupModal';
import { QuickSearchModal } from './components/QuickSearchModal';
import { SplashOverlay } from './components/SplashOverlay';
import { AnimatedValue } from './components/AnimatedValue';
import { formatEur } from './components/Badges';
import oracleLogo from './assets/oracle-o-orange.png';

type TabKey = 'overview' | 'markets' | 'sports' | 'news' | 'analytics' | 'tools' | 'autopilot';

const PRIMARY_NAV: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Accueil', icon: Home },
  { key: 'markets', label: 'Bourse', icon: TrendingUp },
  { key: 'sports', label: 'Paris Sportifs', icon: Trophy },
  { key: 'news', label: 'News', icon: Newspaper },
];

const SECONDARY_NAV: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'analytics', label: 'Statistiques', icon: BarChart3 },
  { key: 'tools', label: 'Outils', icon: Wrench },
  { key: 'autopilot', label: 'AutoPilot', icon: Bot },
];

export default function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [selectedMarket, setSelectedMarket] = useState<MarketRecommendation | null>(null);
  const [selectedSport, setSelectedSport] = useState<SportFixtureAnalysis | null>(null);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [showCapitalModal, setShowCapitalModal] = useState<boolean>(false);
  const [showSearchModal, setShowSearchModal] = useState<boolean>(false);
  const [isMaximized, setIsMaximized] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    window.oracleApi.getSnapshot().then((snap) => {
      if (mounted) {
        setSnapshot(snap);
        if (!snap.config.hasCompletedOnboarding) {
          setShowCapitalModal(true);
        }
      }
    });
    const unsub = window.oracleApi.onSnapshotUpdate((snap) => {
      if (mounted) setSnapshot(snap);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (snapshot?.nextScanAt) {
        setCountdownSec(Math.max(0, Math.round((snapshot.nextScanAt - Date.now()) / 1000)));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [snapshot?.nextScanAt]);

  // Global Ctrl+K quick search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearchModal((v) => !v);
      } else if (e.key === 'Escape') {
        setShowSearchModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleScanNow() {
    const updated = await window.oracleApi.scanNow();
    setSnapshot(updated);
  }

  async function handleQuickKillSwitch() {
    const updated = await window.oracleApi.triggerKillSwitch(false);
    setSnapshot(updated);
  }

  async function handleToggleMaximize() {
    const max = await window.oracleApi.maximizeWindow();
    setIsMaximized(max);
  }

  function handleNavigate(tab: string) {
    if (tab === 'planner' || tab === 'maximizer') {
      setActiveTab('tools');
    } else {
      setActiveTab(tab as TabKey);
    }
  }

  if (!snapshot) {
    return <SplashOverlay version="1.3.3" />;
  }

  const positionsVal = snapshot.positions.reduce((s, p) => s + p.quantity * p.currentPrice, 0);
  const marketEquity = snapshot.paperCashEur + positionsVal;
  const totalCapital = marketEquity + snapshot.sportsCashEur;
  const newsAlertCount = (snapshot.news?.items || []).filter(
    (n) => n.category === 'CRASH_CEO' || n.category === 'INJURY'
  ).length;

  const renderNavButton = (item: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }) => {
    const active = activeTab === item.key;
    const Icon = item.icon;
    return (
      <button
        key={item.key}
        onClick={() => setActiveTab(item.key)}
        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 shrink-0 ${
          active
            ? 'bg-white/[0.13] text-white shadow-sm'
            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
        }`}
      >
        <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF6B1A]' : 'text-zinc-400'}`} />
        <span>{item.label}</span>
        {item.key === 'news' && newsAlertCount > 0 && (
          <span className="px-1.5 py-0.2 rounded-full bg-[#FF6B1A] text-white text-[10px] font-extrabold leading-tight">
            {newsAlertCount > 99 ? '99+' : newsAlertCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden text-zinc-100 select-none">
      {/* Startup Splash Animation */}
      <SplashOverlay version={snapshot.appVersion || '1.2.0'} />

      {/* REDSUN-STYLE FRAMELESS TOP NAVIGATION BAR WITH LIVE SCAN SHIMMER */}
      <header className="relative h-16 shrink-0 bg-[#0A0A0E]/92 backdrop-blur-xl border-b border-white/[0.07] px-4 flex items-center justify-between gap-3 app-drag">
        {snapshot.isScanning && (
          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-orange-500/10">
            <div className="h-full w-1/3 bg-gradient-to-r from-transparent via-[#FF6B1A] to-amber-300 animate-scan-shimmer" />
          </div>
        )}
        {/* Left: Glossy Orange 3D O + ORACLE EDGE• Wordmark */}
        <button
          onClick={() => setActiveTab('overview')}
          className="flex items-center gap-2 app-no-drag group shrink-0"
        >
          <img
            src={oracleLogo}
            alt="Oracle Edge"
            className="w-8 h-8 object-contain drop-shadow-[0_0_12px_rgba(255,107,26,0.55)] group-hover:scale-105 transition"
          />
          <div className="flex items-center">
            <span className="text-[16px] font-extrabold tracking-[0.14em] text-white">ORA</span>
            <span className="text-[16px] font-light tracking-[0.14em] text-zinc-300">CLE</span>
            <span className="text-[16px] font-extrabold tracking-[0.14em] text-[#FF8A3D] ml-1.5">EDGE</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B1A] shadow-[0_0_8px_#FF6B1A] ml-0.5 -mt-2.5" />
            <span className="ml-2 px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.08] text-[10px] font-mono text-zinc-400">
              v{snapshot.appVersion}
            </span>
          </div>
        </button>

        {/* Center: Cleanly Grouped Horizontal Navigation */}
        <nav className="flex items-center gap-1 app-no-drag bg-white/[0.03] border border-white/[0.06] rounded-full p-1">
          {PRIMARY_NAV.map(renderNavButton)}
          <div className="w-px h-4 bg-white/[0.12] mx-1 shrink-0" />
          {SECONDARY_NAV.map(renderNavButton)}
        </nav>

        {/* Right: Quick Search, Scan, Budget Pill & Custom Window Controls */}
        <div className="flex items-center gap-2 app-no-drag shrink-0">
          <button
            onClick={() => setShowSearchModal(true)}
            title="Recherche rapide (Ctrl+K)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-400 hover:text-white transition"
          >
            <Search className="w-3.5 h-3.5 text-orange-400" />
            <kbd className="hidden 2xl:inline text-[10px] px-1.5 py-0.5 rounded bg-black/50 text-zinc-500 font-mono">
              Ctrl+K
            </kbd>
          </button>

          <button
            onClick={handleScanNow}
            disabled={snapshot.isScanning}
            title={`Prochain scan automatique dans ${countdownSec}s`}
            className="px-2.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300 font-medium flex items-center gap-1.5 disabled:opacity-60 transition tabular-nums"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-orange-400 ${snapshot.isScanning ? 'animate-spin' : ''}`} />
            <span className="hidden xl:inline">{snapshot.isScanning ? 'Scan...' : `${countdownSec}s`}</span>
          </button>

          {snapshot.config.enabled && (
            <button
              onClick={handleQuickKillSwitch}
              title="Arrêt d'urgence immédiat d'AutoPilot"
              className="px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 transition"
            >
              <AlertOctagon className="w-3.5 h-3.5" /> STOP
            </button>
          )}

          {(snapshot.updateStatus?.state === 'AVAILABLE' || snapshot.updateStatus?.state === 'DOWNLOADING') && (
            <div
              title={snapshot.updateStatus.message}
              className="px-3 py-1.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-200 text-xs font-bold flex items-center gap-1.5 tabular-nums"
            >
              <Download className="w-3.5 h-3.5 animate-bounce text-orange-400" />
              <span>
                MAJ v{snapshot.updateStatus.availableVersion}{' '}
                {snapshot.updateStatus.downloadPercent !== undefined ? `${snapshot.updateStatus.downloadPercent}%` : '...'}
              </span>
            </div>
          )}

          {snapshot.updateStatus?.state === 'READY' && (
            <button
              onClick={() => window.oracleApi.installUpdateNow()}
              className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-extrabold flex items-center gap-1.5 animate-pulse transition"
            >
              <Download className="w-3.5 h-3.5" /> MAJ v{snapshot.updateStatus.availableVersion}
            </button>
          )}

          <button
            onClick={() => setShowCapitalModal(true)}
            title="Modifier mon budget disponible et mes objectifs"
            className="btn-solar px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 tabular-nums"
          >
            <AnimatedValue value={totalCapital} format={formatEur} showDelta={false} />
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {/* Minimal Custom Frameless Window Controls */}
          <div className="flex items-center ml-0.5 pl-1.5 border-l border-white/[0.08]">
            <button
              onClick={() => window.oracleApi.minimizeWindow()}
              title="Réduire"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleToggleMaximize}
              title={isMaximized ? 'Restaurer' : 'Agrandir'}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition"
            >
              {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
            <button
              onClick={() => window.oracleApi.closeWindow()}
              title="Fermer Oracle Edge"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-rose-600 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Width Breathable Viewport with Smooth Tab Transitions */}
      <main className="flex-1 overflow-y-auto px-8 py-7 select-text">
        <div key={activeTab} className="animate-view-enter h-full">
        {activeTab === 'overview' && (
          <OverviewView
            snapshot={snapshot}
            onNavigate={handleNavigate}
            onSelectMarket={(m) => {
              setSelectedMarket(m);
              setActiveTab('markets');
            }}
            onSelectSport={(s) => {
              setSelectedSport(s);
              setActiveTab('sports');
            }}
            onOpenCapitalModal={() => setShowCapitalModal(true)}
          />
        )}
        {activeTab === 'markets' && (
          <MarketsView
            snapshot={snapshot}
            selected={selectedMarket}
            onSelect={setSelectedMarket}
            onSnapshotChange={setSnapshot}
          />
        )}
        {activeTab === 'sports' && (
          <SportsView
            snapshot={snapshot}
            selected={selectedSport}
            onSelect={setSelectedSport}
            onSnapshotChange={setSnapshot}
            onOpenCapitalModal={() => setShowCapitalModal(true)}
          />
        )}
        {activeTab === 'news' && (
          <NewsView
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
            onSelectMarket={(m) => {
              setSelectedMarket(m);
              setActiveTab('markets');
            }}
            onSelectSport={(s) => {
              setSelectedSport(s);
              setActiveTab('sports');
            }}
          />
        )}
        {activeTab === 'analytics' && <AnalyticsView snapshot={snapshot} />}
        {activeTab === 'tools' && (
          <MaximizerView
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
            onNavigate={handleNavigate}
          />
        )}
        {activeTab === 'autopilot' && (
          <AutoPilotVaultView snapshot={snapshot} onSnapshotChange={setSnapshot} />
        )}
        </div>
      </main>

      {/* Modals */}
      {showCapitalModal && (
        <CapitalSetupModal
          snapshot={snapshot}
          canClose={snapshot.config.hasCompletedOnboarding}
          onClose={() => setShowCapitalModal(false)}
          onCompleted={(updated) => {
            setSnapshot(updated);
            setShowCapitalModal(false);
          }}
        />
      )}

      {showSearchModal && (
        <QuickSearchModal
          snapshot={snapshot}
          onClose={() => setShowSearchModal(false)}
          onSelectMarket={(m) => {
            setSelectedMarket(m);
            setActiveTab('markets');
          }}
          onSelectSport={(s) => {
            setSelectedSport(s);
            setActiveTab('sports');
          }}
          onOpenCombines={() => setActiveTab('sports')}
        />
      )}
    </div>
  );
}
