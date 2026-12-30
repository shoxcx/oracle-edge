import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  Download,
  Maximize2,
  Minimize2,
  Minus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { AppSnapshot, MarketRecommendation, SportFixtureAnalysis } from '../shared/types';
import { OverviewView } from './views/OverviewView';
import { MarketsView } from './views/MarketsView';
import { SportsView } from './views/SportsView';
import { MaximizerView } from './views/MaximizerView';
import { AutoPilotVaultView } from './views/AutoPilotVaultView';
import { AnalyticsView } from './views/AnalyticsView';
import { CapitalSetupModal } from './components/CapitalSetupModal';
import { QuickSearchModal } from './components/QuickSearchModal';
import { SplashOverlay } from './components/SplashOverlay';
import { formatEur } from './components/Badges';
import oracleLogo from './assets/oracle-o-orange.png';

type TabKey = 'overview' | 'markets' | 'sports' | 'maximizer' | 'analytics' | 'autopilot';

const NAV_ITEMS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: 'Accueil' },
  { key: 'markets', label: 'Bourse' },
  { key: 'sports', label: 'Paris Sportifs' },
  { key: 'maximizer', label: 'Maximiser' },
  { key: 'analytics', label: 'Statistiques' },
  { key: 'autopilot', label: 'AutoPilot' },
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

  if (!snapshot) {
    return <SplashOverlay version="1.0.0" />;
  }

  const positionsVal = snapshot.positions.reduce((s, p) => s + p.quantity * p.currentPrice, 0);
  const marketEquity = snapshot.paperCashEur + positionsVal;
  const totalCapital = marketEquity + snapshot.sportsCashEur;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden text-zinc-100 select-none">
      {/* Startup Splash Animation (matching reference oracle-app) */}
      <SplashOverlay version={snapshot.appVersion || '1.0.0'} />

      {/* REDSUN-STYLE FRAMELESS TOP NAVIGATION BAR */}
      <header className="h-16 shrink-0 bg-[#0A0A0E]/92 backdrop-blur-xl border-b border-white/[0.07] px-5 flex items-center justify-between gap-4 app-drag">
        {/* Left: Glossy Orange 3D O + ORACLE EDGE• Wordmark */}
        <button
          onClick={() => setActiveTab('overview')}
          className="flex items-center gap-2.5 app-no-drag group shrink-0"
        >
          <img
            src={oracleLogo}
            alt="Oracle Edge"
            className="w-8 h-8 object-contain drop-shadow-[0_0_12px_rgba(255,107,26,0.55)] group-hover:scale-105 transition"
          />
          <div className="flex items-center">
            <span className="text-[17px] font-extrabold tracking-[0.15em] text-white">ORA</span>
            <span className="text-[17px] font-light tracking-[0.15em] text-zinc-300">CLE</span>
            <span className="text-[17px] font-extrabold tracking-[0.15em] text-[#FF8A3D] ml-1.5">EDGE</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B1A] shadow-[0_0_8px_#FF6B1A] ml-0.5 -mt-2.5" />
          </div>
        </button>

        {/* Center: Clean Horizontal Navigation Links */}
        <nav className="flex items-center gap-1 app-no-drag bg-white/[0.03] border border-white/[0.06] rounded-full p-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setActiveTab(item.key)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                  active
                    ? 'bg-white/[0.11] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Quick Search, Solar Orange Capital Pill CTA, Scan & Custom Window Controls */}
        <div className="flex items-center gap-2 app-no-drag shrink-0">
          <button
            onClick={() => setShowSearchModal(true)}
            title="Recherche rapide (Ctrl+K)"
            className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-400 hover:text-white transition"
          >
            <Search className="w-3.5 h-3.5 text-orange-400" />
            <span>Rechercher</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-black/50 text-zinc-500 font-mono">Ctrl+K</kbd>
          </button>

          <button
            onClick={handleScanNow}
            disabled={snapshot.isScanning}
            title={`Prochain scan automatique dans ${countdownSec}s`}
            className="px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300 font-medium flex items-center gap-1.5 disabled:opacity-60 transition tabular-nums"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-orange-400 ${snapshot.isScanning ? 'animate-spin' : ''}`} />
            <span className="hidden lg:inline">{snapshot.isScanning ? 'Scan...' : `${countdownSec}s`}</span>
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
            className="btn-solar px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 tabular-nums"
          >
            <span>{formatEur(totalCapital)}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {/* Minimal Custom Frameless Window Controls */}
          <div className="flex items-center ml-1 pl-2 border-l border-white/[0.08]">
            <button
              onClick={() => window.oracleApi.minimizeWindow()}
              title="Réduire"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleToggleMaximize}
              title={isMaximized ? 'Restaurer' : 'Agrandir'}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition"
            >
              {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
            <button
              onClick={() => window.oracleApi.closeWindow()}
              title="Fermer Oracle"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-rose-600 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Width Breathable Viewport */}
      <main className="flex-1 overflow-y-auto px-8 py-7 select-text">
        {activeTab === 'overview' && (
          <OverviewView
            snapshot={snapshot}
            onNavigate={(tab) => setActiveTab((tab === 'planner' ? 'maximizer' : tab) as TabKey)}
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
        {activeTab === 'maximizer' && (
          <MaximizerView
            snapshot={snapshot}
            onSnapshotChange={setSnapshot}
            onNavigate={(tab) => setActiveTab(tab as TabKey)}
          />
        )}
        {activeTab === 'analytics' && <AnalyticsView snapshot={snapshot} />}
        {activeTab === 'autopilot' && (
          <AutoPilotVaultView snapshot={snapshot} onSnapshotChange={setSnapshot} />
        )}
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
