import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import {
  AppSnapshot,
  AutoPilotConfig,
  BrokerTestResult,
  GoalPlanInput,
  MarketPackageProposal,
  MarketRecommendation,
  NewsFeedSnapshot,
  SmartParlayProposal,
  SportFixtureAnalysis,
  UpdateStatusInfo,
  VaultCredentialsInput,
} from '../shared/types';
import { fetchAllMarketAssets, fetchEurUsdRate } from '../engine/marketData';
import { analyzeMarketAsset } from '../engine/marketQuant';
import { generateMarketPackages } from '../engine/marketPackages';
import { fetchAllSportsFixtures, RawSportFixture } from '../engine/sportsData';
import { analyzeSportFixture, evaluateCustomParlay, generateSmartParlays } from '../engine/sportsQuant';
import { fetchLiveNewsAndInjuries } from '../engine/newsData';
import { getBookmakerProfile } from '../engine/bookmakers';
import { buildGoalPlan } from '../engine/goalOptimizer';
import {
  computeMarketEquity,
  DecryptedVaultSecrets,
  evaluateAutoPilotCycle,
  submitAlpacaOrder,
  submitBinanceOrder,
  testAlpacaConnection,
  testBinanceConnection,
  testFinnhubConnection,
  testIbkrConnection,
  testOddsApiConnection,
} from '../engine/brokerEngine';
import {
  buildVaultStatus,
  loadPersistedState,
  loadVaultSecrets,
  PersistedAppState,
  savePersistedState,
  saveVaultSecrets,
} from './store';

let mainWindow: BrowserWindow | null = null;
let state: PersistedAppState;
let secrets: DecryptedVaultSecrets;
let latestEurUsdRate = 1.08;
let latestMarkets: MarketRecommendation[] = [];
let latestMarketPackages: MarketPackageProposal[] = [];
let latestRawSports: RawSportFixture[] = [];
let latestSports: SportFixtureAnalysis[] = [];
let latestParlays: SmartParlayProposal[] = [];
let latestNews: NewsFeedSnapshot = {
  items: [],
  injuries: [],
  lastUpdated: 0,
  sourcesActive: [],
};
let isScanning = false;
let isNewsRefreshing = false;
let lastScanAt: number | null = null;
let lastMarketFullScanAt = 0;
let lastNewsScanAt = 0;
let nextScanAt: number | null = null;
let scanTimer: NodeJS.Timeout | null = null;
let updateStatus: UpdateStatusInfo = {
  state: 'IDLE',
  currentVersion: app.getVersion() || '1.0.0',
  message: 'À jour',
};

function appendLog(
  category: PersistedAppState['logs'][0]['category'],
  severity: PersistedAppState['logs'][0]['severity'],
  message: string
) {
  state.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    category,
    severity,
    message,
  });
  if (state.logs.length > 250) state.logs.length = 250;
}

function recordEquityPoint() {
  const mktEq = computeMarketEquity(state.paperCashEur, state.positions);
  const spPending = state.sportsBets
    .filter((b) => b.status === 'PENDING')
    .reduce((acc, b) => acc + b.stakeEur, 0);
  const spEq = Number((state.sportsCashEur + spPending).toFixed(2));
  const now = Date.now();
  state.equityHistory.push({
    timestamp: now,
    label: new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    marketEquityEur: mktEq,
    sportsBankrollEur: spEq,
    totalEquityEur: Number((mktEq + spEq).toFixed(2)),
  });
  if (state.equityHistory.length > 180) {
    state.equityHistory = state.equityHistory.slice(-180);
  }
}

function getSnapshot(): AppSnapshot {
  return {
    appVersion: app.getVersion() || '1.0.0',
    eurUsdRate: latestEurUsdRate,
    markets: latestMarkets,
    marketPackages: latestMarketPackages,
    sports: latestSports,
    parlayProposals: latestParlays,
    news: latestNews,
    updateStatus,
    watchlistCustomSymbols: state.watchlistCustomSymbols,
    config: state.config,
    paperCashEur: state.paperCashEur,
    positions: state.positions,
    closedTrades: state.closedTrades,
    sportsCashEur: state.sportsCashEur,
    sportsBets: state.sportsBets,
    equityHistory: state.equityHistory,
    logs: state.logs,
    vaultStatus: buildVaultStatus(secrets),
    isScanning,
    lastScanAt,
    nextScanAt,
    dailyStartEquityEur: state.dailyStartEquityEur,
    targetReachedBanner: state.targetReachedBanner,
  };
}

function broadcastSnapshot() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('oracle:snapshot', getSnapshot());
  }
}

function scheduleNextScan() {
  if (scanTimer) clearTimeout(scanTimer);
  const intervalMs = Math.max(10, Math.min(60, state.config.scanIntervalSeconds || 15)) * 1000;
  nextScanAt = Date.now() + intervalMs;
  scanTimer = setTimeout(() => {
    void runFullScan(false);
  }, intervalMs);
}

function recomputeMarketPackages() {
  const effectiveBudget = Math.max(100, state.config.budgetEur || state.paperCashEur || 1000);
  latestMarketPackages = generateMarketPackages(latestMarkets, effectiveBudget);
}

async function runFullScan(manualTrigger = false): Promise<AppSnapshot> {
  if (isScanning) return getSnapshot();
  isScanning = true;
  broadcastSnapshot();

  // Roll daily start equity at midnight
  const today = new Date().toISOString().slice(0, 10);
  if (state.dailyStartDate !== today) {
    state.dailyStartDate = today;
    state.dailyStartEquityEur = computeMarketEquity(state.paperCashEur, state.positions);
  }

  try {
    // Fast 15s live sports odds & FX poll; refresh full 1Y market candles on boot, manual scan, or every 45s
    const shouldRefreshMarkets = manualTrigger || latestMarkets.length === 0 || Date.now() - lastMarketFullScanAt >= 45_000;

    const [fxRate, rawSports, rawMarkets] = await Promise.all([
      fetchEurUsdRate(),
      fetchAllSportsFixtures({ oddsApiKey: secrets.oddsApiKey }),
      shouldRefreshMarkets
        ? fetchAllMarketAssets(state.watchlistCustomSymbols, { finnhubApiKey: secrets.finnhubApiKey })
        : Promise.resolve(null),
    ]);

    latestEurUsdRate = fxRate;

    if (rawMarkets) {
      latestMarkets = rawMarkets
        .map((r) => analyzeMarketAsset(r, latestEurUsdRate))
        .sort((a, b) => b.compositeScore * 0.65 + b.reliabilityScore * 0.35 - (a.compositeScore * 0.65 + a.reliabilityScore * 0.35));
      lastMarketFullScanAt = Date.now();
      recomputeMarketPackages();
    }

    latestRawSports = rawSports;
    recomputeSportsFromRaw();

    // Refresh live news & injuries asynchronously on boot, manual scan, or every 3 minutes
    if (manualTrigger || latestNews.items.length === 0 || Date.now() - lastNewsScanAt >= 180_000) {
      void refreshNewsFeed();
    }

    const liveMktCount = latestMarkets.filter((m) => m.dataSource !== 'SIMULATED_FALLBACK').length;
    const liveSpCount = latestSports.filter((s) => s.dataSource !== 'SIMULATED_FALLBACK').length;

    const { notifications } = await evaluateAutoPilotCycle(state, latestMarkets, latestSports, secrets);

    for (const n of notifications) {
      if (Notification.isSupported()) {
        new Notification({ title: n.title, body: n.body }).show();
      }
    }

    lastScanAt = Date.now();
    recordEquityPoint();
    if (manualTrigger || state.logs.length <= 2) {
      appendLog(
        'SCAN',
        'INFO',
        `Scan quantitatif terminé : ${latestMarkets.length} actifs boursiers (${liveMktCount} temps réel) & ${latestSports.length} matchs sur 6 sports (${liveSpCount} temps réel).`
      );
    }
    savePersistedState(state);
  } catch (err: any) {
    appendLog('SCAN', 'ERROR', `Erreur pendant le scan continu : ${err?.message || 'Inconnue'}`);
  } finally {
    isScanning = false;
    scheduleNextScan();
    broadcastSnapshot();
  }

  return getSnapshot();
}

function recomputeSportsFromRaw() {
  const effectiveSportBankroll = Math.max(20, state.sportsCashEur || state.config.sportsBankrollEur || 200);
  const prefBm = state.config.preferredBookmaker || 'ALL';
  latestSports = latestRawSports
    .map((f) => analyzeSportFixture(f, effectiveSportBankroll, prefBm))
    .sort((a, b) => {
      const sa =
        (a.bestPick.isValueBet ? 50 + a.bestPick.expectedValuePct * 3 : 0) +
        a.reliabilityScore +
        a.bestPick.modelProbability * 0.3;
      const sb =
        (b.bestPick.isValueBet ? 50 + b.bestPick.expectedValuePct * 3 : 0) +
        b.reliabilityScore +
        b.bestPick.modelProbability * 0.3;
      return sb - sa;
    });
  latestParlays = generateSmartParlays(latestSports, effectiveSportBankroll, prefBm);
}

async function refreshNewsFeed(): Promise<AppSnapshot> {
  if (isNewsRefreshing) return getSnapshot();
  isNewsRefreshing = true;
  try {
    latestNews = await fetchLiveNewsAndInjuries(
      latestMarkets,
      latestSports,
      state.watchlistCustomSymbols
    );
    lastNewsScanAt = Date.now();
    broadcastSnapshot();
  } catch {
    // Non-fatal
  } finally {
    isNewsRefreshing = false;
  }
  return getSnapshot();
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  const winOpts: Electron.BrowserWindowConstructorOptions = {
    width: 1480,
    height: 930,
    minWidth: 1180,
    minHeight: 740,
    frame: false,
    backgroundColor: '#070709',
    title: 'Oracle Edge — Intelligence Quantitative Bourse & Sport',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  };
  if (fs.existsSync(iconPath)) {
    winOpts.icon = iconPath;
  }
  mainWindow = new BrowserWindow(winOpts);

  Menu.setApplicationMenu(null);

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  // Custom frameless window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle(
    'oracle:completeOnboarding',
    (
      _ev,
      payload: {
        marketBudgetEur: number;
        marketTargetEur: number;
        sportsBankrollEur: number;
        sportsTargetEur: number;
        horizonDays: number;
        riskProfile: 'PRUDENT' | 'EQUILIBRE' | 'DYNAMIQUE' | 'AGRESSIF';
      }
    ) => {
      const mktBudget = Math.max(0, Number(payload.marketBudgetEur) || 0);
      const mktTarget = Math.max(mktBudget, Number(payload.marketTargetEur) || mktBudget);
      const spBankroll = Math.max(0, Number(payload.sportsBankrollEur) || 0);
      const spTarget = Math.max(spBankroll, Number(payload.sportsTargetEur) || spBankroll);

      state.config.hasCompletedOnboarding = true;
      state.config.budgetEur = mktBudget;
      state.config.targetEur = mktTarget;
      state.config.sportsBankrollEur = spBankroll;
      state.config.sportsTargetEur = spTarget;
      state.config.horizonDays = Math.max(15, Number(payload.horizonDays) || 180);
      state.config.riskProfile = payload.riskProfile || 'EQUILIBRE';
      state.targetReachedBanner = false;

      // Update available paper capital cleanly if no active trades/bets yet, or sync cash delta
      if (state.positions.length === 0) {
        state.paperCashEur = mktBudget;
        state.dailyStartEquityEur = mktBudget;
      }
      if (state.sportsBets.filter((b) => b.status === 'PENDING').length === 0) {
        state.sportsCashEur = spBankroll;
      }

      // Recompute sports stakes, Smart Combinés & Bourse Packages for the user's real capital!
      recomputeSportsFromRaw();
      recomputeMarketPackages();

      state.equityHistory = [];
      recordEquityPoint();
      appendLog(
        'SYSTEM',
        'SUCCESS',
        `Capital configuré : ${mktBudget.toLocaleString('fr-FR')} € Bourse (objectif ${mktTarget.toLocaleString('fr-FR')} €) & ${spBankroll.toLocaleString('fr-FR')} € Bankroll Sport (objectif ${spTarget.toLocaleString('fr-FR')} €).`
      );
      savePersistedState(state);
      broadcastSnapshot();
      return getSnapshot();
    }
  );

  ipcMain.handle('oracle:getSnapshot', () => getSnapshot());

  ipcMain.handle('oracle:scanNow', async () => runFullScan(true));

  ipcMain.handle('oracle:computeGoalPlan', (_ev, input: GoalPlanInput) => {
    return buildGoalPlan(input, latestMarkets, latestSports);
  });

  ipcMain.handle('oracle:applyGoalPlan', async (_ev, input: GoalPlanInput, deployPaperNow: boolean) => {
    const plan = buildGoalPlan(input, latestMarkets, latestSports);
    state.config.budgetEur = plan.input.budgetEur;
    state.config.targetEur = plan.input.targetEur;
    state.config.horizonDays = plan.input.horizonDays;
    state.config.riskProfile = plan.input.riskProfile;
    state.targetReachedBanner = false;

    const sportAlloc = plan.allocations.find((a) => a.category === 'SPORT');
    if (sportAlloc) {
      state.config.sportsBankrollEur = sportAlloc.amountEur;
      state.sportsCashEur = sportAlloc.amountEur;
    }

    if (deployPaperNow && state.config.broker === 'PAPER') {
      // Reset paper cash to planned market+cash sleeve and deploy suggested market allocations cleanly
      const marketBudget = plan.input.budgetEur - (sportAlloc ? sportAlloc.amountEur : 0);
      state.positions = [];
      state.paperCashEur = Number(marketBudget.toFixed(2));
      state.dailyStartEquityEur = state.paperCashEur;

      for (const alloc of plan.allocations.filter((a) => a.category === 'BOURSE')) {
        const mkt = latestMarkets.find((m) => m.symbol === alloc.symbolOrSport);
        if (!mkt || alloc.amountEur < 10 || alloc.amountEur > state.paperCashEur) continue;
        const fxRatio = mkt.price > 0 ? mkt.priceEur / mkt.price : 1;
        const entry = Number((mkt.priceEur * 1.0005).toFixed(mkt.priceEur > 50 ? 2 : 4));
        const qty = Number((alloc.amountEur / entry).toFixed(6));
        state.paperCashEur = Number((state.paperCashEur - alloc.amountEur).toFixed(2));
        state.positions.push({
          id: `pos-plan-${Date.now()}-${mkt.symbol}`,
          symbol: mkt.symbol,
          name: mkt.name,
          assetClass: mkt.assetClass,
          broker: 'PAPER',
          side: 'LONG',
          quantity: qty,
          entryPrice: entry,
          currentPrice: mkt.priceEur,
          stopLoss: Number((mkt.stopLoss * fxRatio).toFixed(mkt.priceEur > 50 ? 2 : 4)),
          takeProfit: Number((mkt.takeProfit2 * fxRatio).toFixed(mkt.priceEur > 50 ? 2 : 4)),
          openedAt: Date.now(),
          reliabilityGrade: mkt.reliabilityGrade,
          winProbabilityAtEntry: mkt.winProbability,
          unrealizedPnlEur: 0,
          unrealizedPnlPct: 0,
        });
      }
      appendLog(
        'AUTOPILOT',
        'SUCCESS',
        `Plan Objectif (${plan.input.budgetEur} € → ${plan.input.targetEur} €) déployé en Paper Trading (${state.positions.length} positions avec Stop-Loss ATR).`
      );
    } else {
      appendLog(
        'SYSTEM',
        'INFO',
        `Objectif mis à jour : ${plan.input.budgetEur} € → ${plan.input.targetEur} € sur ${plan.input.horizonDays}j (Profil ${plan.input.riskProfile}).`
      );
    }

    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:updateConfig', (_ev, patch: Partial<AutoPilotConfig>) => {
    const prevInterval = state.config.scanIntervalSeconds;
    const prevBm = state.config.preferredBookmaker;
    state.config = { ...state.config, ...patch };
    if (patch.preferredBookmaker && patch.preferredBookmaker !== prevBm) {
      recomputeSportsFromRaw();
      appendLog(
        'SYSTEM',
        'INFO',
        `Plateforme paris sélectionnée : ${getBookmakerProfile(patch.preferredBookmaker).name}. Cotes & avantages recalculés.`
      );
    }
    if (patch.enabled === true && state.config.killSwitchTriggered) {
      state.config.enabled = false;
      appendLog('GUARDRAIL', 'WARN', 'Impossible d’activer AutoPilot tant que le Kill Switch n’est pas réarmé.');
    } else if (patch.enabled !== undefined) {
      appendLog(
        'AUTOPILOT',
        patch.enabled ? 'SUCCESS' : 'INFO',
        patch.enabled
          ? `AutoPilot ARMÉ [${state.config.broker}] — Fiabilité min ${state.config.minReliabilityGrade}, Stop-Loss obligatoire, Cible ${state.config.targetEur} €.`
          : 'AutoPilot mis en PAUSE par l’utilisateur.'
      );
    }
    if (patch.scanIntervalSeconds && patch.scanIntervalSeconds !== prevInterval) {
      scheduleNextScan();
    }
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:triggerKillSwitch', (_ev, liquidateAll: boolean) => {
    state.config.enabled = false;
    state.config.killSwitchTriggered = true;
    if (liquidateAll && state.positions.length > 0) {
      for (const pos of state.positions) {
        const proceeds = pos.quantity * pos.currentPrice * 0.9995;
        const cost = pos.quantity * pos.entryPrice;
        const pnl = Number((proceeds - cost).toFixed(2));
        state.paperCashEur = Number((state.paperCashEur + proceeds).toFixed(2));
        state.closedTrades.unshift({
          id: `ks-${Date.now()}-${pos.symbol}`,
          symbol: pos.symbol,
          broker: pos.broker,
          entryPrice: pos.entryPrice,
          exitPrice: pos.currentPrice,
          quantity: pos.quantity,
          pnlEur: pnl,
          pnlPct: cost > 0 ? Number(((pnl / cost) * 100).toFixed(2)) : 0,
          reason: 'KILL_SWITCH',
          openedAt: pos.openedAt,
          closedAt: Date.now(),
          reliabilityGrade: pos.reliabilityGrade,
          predictedWinProb: pos.winProbabilityAtEntry,
        });
      }
      state.positions = [];
    }
    appendLog(
      'GUARDRAIL',
      'ERROR',
      `KILL SWITCH ACTIVÉ — Exécution autonome bloquée immédiatement${liquidateAll ? ' et toutes les positions Paper liquidées' : ''}.`
    );
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:resetKillSwitch', () => {
    state.config.killSwitchTriggered = false;
    state.targetReachedBanner = false;
    appendLog('GUARDRAIL', 'INFO', 'Kill Switch réinitialisé. AutoPilot reste en pause jusqu’à votre activation.');
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:executeManualTrade', async (_ev, symbol: string, amountEur: number) => {
    const mkt = latestMarkets.find((m) => m.symbol === symbol);
    if (!mkt) return { ok: false, message: `Actif ${symbol} introuvable.`, snapshot: getSnapshot() };
    const amt = Number(amountEur);
    if (!Number.isFinite(amt) || amt < 10) {
      return { ok: false, message: 'Montant minimum : 10 €.', snapshot: getSnapshot() };
    }
    if (state.config.broker === 'PAPER' && amt > state.paperCashEur) {
      return { ok: false, message: `Liquidités insuffisantes (${state.paperCashEur.toFixed(2)} € disponibles).`, snapshot: getSnapshot() };
    }

    const broker = state.config.broker;
    if (broker === 'ALPACA_PAPER' || broker === 'ALPACA_LIVE') {
      const isLive = broker === 'ALPACA_LIVE';
      const key = isLive ? secrets.alpacaLiveKey : secrets.alpacaPaperKey;
      const sec = isLive ? secrets.alpacaLiveSecret : secrets.alpacaPaperSecret;
      const r = await submitAlpacaOrder(key, sec, isLive, mkt.symbol, amt, mkt.stopLoss, mkt.takeProfit2);
      if (!r.ok) return { ok: false, message: r.message, snapshot: getSnapshot() };
    } else if (broker === 'BINANCE_TESTNET' || broker === 'BINANCE_LIVE') {
      const isLive = broker === 'BINANCE_LIVE';
      const key = isLive ? secrets.binanceLiveKey : secrets.binanceTestnetKey;
      const sec = isLive ? secrets.binanceLiveSecret : secrets.binanceTestnetSecret;
      const r = await submitBinanceOrder(key, sec, isLive, mkt.symbol, amt);
      if (!r.ok) return { ok: false, message: r.message, snapshot: getSnapshot() };
    }

    const fxRatio = mkt.price > 0 ? mkt.priceEur / mkt.price : 1;
    const entry = Number((mkt.priceEur * 1.0005).toFixed(mkt.priceEur > 50 ? 2 : 4));
    const qty = Number((amt / entry).toFixed(6));
    if (broker === 'PAPER') {
      state.paperCashEur = Number((state.paperCashEur - amt).toFixed(2));
    }
    state.positions.push({
      id: `pos-man-${Date.now()}-${mkt.symbol}`,
      symbol: mkt.symbol,
      name: mkt.name,
      assetClass: mkt.assetClass,
      broker,
      side: 'LONG',
      quantity: qty,
      entryPrice: entry,
      currentPrice: mkt.priceEur,
      stopLoss: Number((mkt.stopLoss * fxRatio).toFixed(mkt.priceEur > 50 ? 2 : 4)),
      takeProfit: Number((mkt.takeProfit2 * fxRatio).toFixed(mkt.priceEur > 50 ? 2 : 4)),
      openedAt: Date.now(),
      reliabilityGrade: mkt.reliabilityGrade,
      winProbabilityAtEntry: mkt.winProbability,
      unrealizedPnlEur: 0,
      unrealizedPnlPct: 0,
    });
    appendLog(
      'TRADE',
      'SUCCESS',
      `Ordre manuel [${broker}] : Achat ${mkt.symbol} pour ${amt.toFixed(2)} € @ ${entry} (SL ${mkt.stopLoss} / TP ${mkt.takeProfit2}).`
    );
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return { ok: true, message: `Position ouverte sur ${mkt.symbol} (${amt.toFixed(0)} €).`, snapshot: getSnapshot() };
  });

  ipcMain.handle('oracle:closePosition', (_ev, positionId: string) => {
    const idx = state.positions.findIndex((p) => p.id === positionId);
    if (idx === -1) return getSnapshot();
    const pos = state.positions[idx];
    const proceeds = pos.quantity * pos.currentPrice * 0.9995;
    const cost = pos.quantity * pos.entryPrice;
    const pnl = Number((proceeds - cost).toFixed(2));
    state.positions.splice(idx, 1);
    if (pos.broker === 'PAPER') {
      state.paperCashEur = Number((state.paperCashEur + proceeds).toFixed(2));
    }
    state.closedTrades.unshift({
      id: `cl-${Date.now()}-${pos.symbol}`,
      symbol: pos.symbol,
      broker: pos.broker,
      entryPrice: pos.entryPrice,
      exitPrice: pos.currentPrice,
      quantity: pos.quantity,
      pnlEur: pnl,
      pnlPct: cost > 0 ? Number(((pnl / cost) * 100).toFixed(2)) : 0,
      reason: 'MANUAL_CLOSE',
      openedAt: pos.openedAt,
      closedAt: Date.now(),
      reliabilityGrade: pos.reliabilityGrade,
      predictedWinProb: pos.winProbabilityAtEntry,
    });
    appendLog('TRADE', pnl >= 0 ? 'SUCCESS' : 'WARN', `Clôture manuelle ${pos.symbol} : ${pnl >= 0 ? '+' : ''}${pnl} €.`);
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:placeSportsBet', (_ev, fixtureId: string, pickId: string, stakeEur: number) => {
    const fx = latestSports.find((s) => s.id === fixtureId);
    const pick = fx?.allPicks.find((p) => p.id === pickId) || fx?.bestPick;
    if (!fx || !pick) return { ok: false, message: 'Pronostic introuvable.', snapshot: getSnapshot() };
    const stake = Number(stakeEur);
    if (!Number.isFinite(stake) || stake < 1) {
      return { ok: false, message: 'Mise invalide (min 1 €).', snapshot: getSnapshot() };
    }
    if (stake > state.sportsCashEur) {
      return { ok: false, message: `Bankroll disponible insuffisante (${state.sportsCashEur.toFixed(2)} €).`, snapshot: getSnapshot() };
    }
    state.sportsCashEur = Number((state.sportsCashEur - stake).toFixed(2));
    state.sportsBets.unshift({
      id: `bet-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      fixtureId: fx.id,
      sport: fx.sport,
      league: fx.league,
      matchLabel: `${fx.homeTeam} vs ${fx.awayTeam}`,
      marketType: pick.marketType,
      selection: pick.selection,
      bookmaker: pick.bookmaker,
      odds: pick.bookmakerOdds,
      stakeEur: stake,
      modelProbability: pick.modelProbability,
      expectedValuePct: pick.expectedValuePct,
      reliabilityGrade: pick.reliabilityGrade,
      status: 'PENDING',
      pnlEur: 0,
      placedAt: Date.now(),
      autoPlaced: false,
    });
    appendLog(
      'SPORT_BET',
      'INFO',
      `Pari suivi [${fx.sport}] : ${pick.selection} @ ${pick.bookmakerOdds} — Mise ${stake.toFixed(2)} € (Prob. ${pick.modelProbability}%, Fiab. ${pick.reliabilityGrade}).`
    );
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return { ok: true, message: `Pari enregistré sur votre bankroll (${stake.toFixed(2)} € @ ${pick.bookmakerOdds}).`, snapshot: getSnapshot() };
  });

  ipcMain.handle('oracle:placeParlayBet', (_ev, parlayId: string, stakeEur: number) => {
    const parlay = latestParlays.find((p) => p.id === parlayId);
    if (!parlay) return { ok: false, message: 'Combiné introuvable.', snapshot: getSnapshot() };
    const stake = Number(stakeEur);
    if (!Number.isFinite(stake) || stake < 1) {
      return { ok: false, message: 'Mise invalide (min 1 €).', snapshot: getSnapshot() };
    }
    if (stake > state.sportsCashEur) {
      return {
        ok: false,
        message: `Bankroll disponible insuffisante (${state.sportsCashEur.toFixed(2)} €). Configurez votre budget en haut à droite.`,
        snapshot: getSnapshot(),
      };
    }
    state.sportsCashEur = Number((state.sportsCashEur - stake).toFixed(2));
    state.sportsBets.unshift({
      id: `parlay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      fixtureId: parlay.id,
      sport: parlay.legs[0]?.sport || 'FOOT',
      league: `Combiné ${parlay.legs.length} matchs`,
      matchLabel: parlay.title,
      marketType: `Combiné (${parlay.legs.length} sélections)`,
      selection: parlay.legs.map((l) => `${l.selection} (@${l.odds.toFixed(2)})`).join(' + '),
      bookmaker: 'Ticket Combiné IA',
      odds: parlay.combinedOdds,
      stakeEur: stake,
      modelProbability: parlay.combinedWinProbPct,
      expectedValuePct: parlay.combinedEvPct,
      reliabilityGrade: parlay.reliabilityGrade,
      status: 'PENDING',
      pnlEur: 0,
      placedAt: Date.now(),
      autoPlaced: false,
    });
    appendLog(
      'SPORT_BET',
      'SUCCESS',
      `Combiné suivi : ${parlay.title} — Cote @${parlay.combinedOdds} | Mise ${stake.toFixed(2)} € | Gain potentiel ${(stake * parlay.combinedOdds).toFixed(2)} € (Prob. ${parlay.combinedWinProbPct}%).`
    );
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return {
      ok: true,
      message: `Combiné enregistré (${stake.toFixed(2)} € @${parlay.combinedOdds} → gain potentiel ${(stake * parlay.combinedOdds).toFixed(2)} €).`,
      snapshot: getSnapshot(),
    };
  });

  ipcMain.handle(
    'oracle:placeCustomParlayBet',
    (_ev, legRefs: Array<{ fixtureId: string; pickId: string }>, stakeEur: number, bookmakerId: string) => {
      const resolved = legRefs
        .map((r) => {
          const fx = latestSports.find((s) => s.id === r.fixtureId);
          const pick = fx?.allPicks.find((p) => p.id === r.pickId) || fx?.bestPick;
          return fx && pick ? { fx, pick } : null;
        })
        .filter((x): x is { fx: SportFixtureAnalysis; pick: SportFixtureAnalysis['bestPick'] } => x !== null);

      if (resolved.length === 0) {
        return { ok: false, message: 'Aucune sélection valide.', snapshot: getSnapshot() };
      }
      const stake = Number(stakeEur);
      if (!Number.isFinite(stake) || stake < 1) {
        return { ok: false, message: 'Mise invalide (min 1 €).', snapshot: getSnapshot() };
      }
      if (stake > state.sportsCashEur) {
        return {
          ok: false,
          message: `Bankroll disponible insuffisante (${state.sportsCashEur.toFixed(2)} €).`,
          snapshot: getSnapshot(),
        };
      }
      const ev = evaluateCustomParlay(
        resolved,
        stake,
        Math.max(20, state.sportsCashEur),
        (bookmakerId as any) || state.config.preferredBookmaker || 'ALL'
      );
      if (!ev) return { ok: false, message: 'Évaluation impossible.', snapshot: getSnapshot() };

      state.sportsCashEur = Number((state.sportsCashEur - stake).toFixed(2));
      state.sportsBets.unshift({
        id: `cparlay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        fixtureId: resolved.map((r) => r.fx.id).join('+'),
        sport: resolved[0].fx.sport,
        league: `Combiné Sur-Mesure (${resolved.length})`,
        matchLabel: `Ticket Sur-Mesure • ${resolved.length} sélections`,
        marketType: `Combiné (${resolved.length} matchs)`,
        selection: resolved.map((r) => `${r.pick.selection} (@${r.pick.bookmakerOdds.toFixed(2)})`).join(' + '),
        bookmaker: getBookmakerProfile((bookmakerId as any) || 'ALL').shortName,
        odds: ev.combinedOdds,
        stakeEur: stake,
        modelProbability: ev.effectiveWinProbPct,
        expectedValuePct: ev.combinedEvPct,
        reliabilityGrade: ev.reliabilityGrade,
        status: 'PENDING',
        pnlEur: 0,
        placedAt: Date.now(),
        autoPlaced: false,
      });
      appendLog(
        'SPORT_BET',
        'SUCCESS',
        `Combiné Sur-Mesure suivi (${resolved.length} matchs) @${ev.combinedOdds} — Mise ${stake.toFixed(2)} € → Gain potentiel ${ev.potentialPayoutEur} € (Win ${ev.effectiveWinProbPct}%).`
      );
      recordEquityPoint();
      savePersistedState(state);
      broadcastSnapshot();
      return {
        ok: true,
        message: `Combiné sur-mesure enregistré (${stake.toFixed(2)} € @${ev.combinedOdds} → ${ev.potentialPayoutEur} €).`,
        snapshot: getSnapshot(),
      };
    }
  );

  ipcMain.handle('oracle:deployMarketPackage', (_ev, packageId: string, budgetEur: number) => {
    const budget = Math.max(50, Number(budgetEur) || state.paperCashEur || 1000);
    const packs = generateMarketPackages(latestMarkets, budget);
    const pack = packs.find((p) => p.id === packageId);
    if (!pack) {
      return { ok: false, message: 'Package bourse introuvable.', snapshot: getSnapshot() };
    }
    if (state.config.broker !== 'PAPER') {
      return {
        ok: false,
        message: 'Le déploiement 1-clic de package s’exécute en mode Paper Trading par sécurité.',
        snapshot: getSnapshot(),
      };
    }
    const investCost = pack.allocations.reduce((s, a) => s + a.amountEur, 0);
    if (investCost > state.paperCashEur) {
      return {
        ok: false,
        message: `Liquidités Paper insuffisantes (${state.paperCashEur.toFixed(0)} € dispo pour ${investCost.toFixed(0)} € requis). Ajustez le montant ou votre budget.`,
        snapshot: getSnapshot(),
      };
    }

    let openedCount = 0;
    for (const alloc of pack.allocations) {
      const mkt = latestMarkets.find((m) => m.symbol === alloc.symbol);
      if (!mkt || alloc.amountEur < 10) continue;
      const fxRatio = mkt.price > 0 ? mkt.priceEur / mkt.price : 1;
      const entry = Number((mkt.priceEur * 1.0005).toFixed(mkt.priceEur > 50 ? 2 : 4));
      const qty = Number((alloc.amountEur / entry).toFixed(6));
      state.paperCashEur = Number((state.paperCashEur - alloc.amountEur).toFixed(2));
      state.positions.push({
        id: `pos-pkg-${Date.now()}-${mkt.symbol}`,
        symbol: mkt.symbol,
        name: mkt.name,
        assetClass: mkt.assetClass,
        broker: 'PAPER',
        side: 'LONG',
        quantity: qty,
        entryPrice: entry,
        currentPrice: mkt.priceEur,
        stopLoss: Number((mkt.stopLoss * fxRatio).toFixed(mkt.priceEur > 50 ? 2 : 4)),
        takeProfit: Number((mkt.takeProfit2 * fxRatio).toFixed(mkt.priceEur > 50 ? 2 : 4)),
        openedAt: Date.now(),
        reliabilityGrade: mkt.reliabilityGrade,
        winProbabilityAtEntry: mkt.winProbability,
        unrealizedPnlEur: 0,
        unrealizedPnlPct: 0,
      });
      openedCount++;
    }

    appendLog(
      'TRADE',
      'SUCCESS',
      `Package « ${pack.title} » déployé (${openedCount} positions, ${investCost.toFixed(0)} € investis avec Stop-Loss ATR).`
    );
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return {
      ok: true,
      message: `${pack.title} déployé : ${openedCount} positions ouvertes (${investCost.toFixed(0)} €).`,
      snapshot: getSnapshot(),
    };
  });

  ipcMain.handle('oracle:checkForUpdates', async () => {
    updateStatus = {
      state: 'CHECKING',
      currentVersion: app.getVersion() || '1.0.0',
      message: 'Recherche de mise à jour sur GitHub (shoxcx/oracle-edge)...',
    };
    broadcastSnapshot();
    if (!app.isPackaged) {
      updateStatus = {
        state: 'UP_TO_DATE',
        currentVersion: app.getVersion() || '1.0.0',
        message: 'Mode développement — Auto-Update actif dans la version .exe packagée.',
      };
      broadcastSnapshot();
      return updateStatus;
    }
    try {
      const res = await autoUpdater.checkForUpdates();
      if (!res || !res.updateInfo || res.updateInfo.version === app.getVersion()) {
        updateStatus = {
          state: 'UP_TO_DATE',
          currentVersion: app.getVersion() || '1.0.0',
          message: `Vous utilisez déjà la dernière version (v${app.getVersion()}).`,
        };
        broadcastSnapshot();
      }
      return updateStatus;
    } catch (err: any) {
      updateStatus = {
        state: 'ERROR',
        currentVersion: app.getVersion() || '1.0.0',
        message: `Aucune release publiée ou erreur réseau : ${err?.message || 'inconnue'}`,
      };
      broadcastSnapshot();
      return updateStatus;
    }
  });

  ipcMain.handle('oracle:installUpdateNow', () => {
    if (app.isPackaged) {
      autoUpdater.quitAndInstall(false, true);
    }
  });

  ipcMain.handle('oracle:toggleFavorite', (_ev, kind: 'MARKET' | 'SPORT', id: string) => {
    if (kind === 'MARKET') {
      const list = state.config.favoriteSymbols || [];
      state.config.favoriteSymbols = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    } else {
      const list = state.config.favoriteFixtureIds || [];
      state.config.favoriteFixtureIds = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    }
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:settleSportsBet', (_ev, betId: string, outcome: 'WON' | 'LOST' | 'VOID') => {
    const bet = state.sportsBets.find((b) => b.id === betId);
    if (!bet || bet.status !== 'PENDING') return getSnapshot();
    bet.status = outcome;
    bet.settledAt = Date.now();
    if (outcome === 'WON') {
      const payout = Number((bet.stakeEur * bet.odds).toFixed(2));
      bet.pnlEur = Number((payout - bet.stakeEur).toFixed(2));
      state.sportsCashEur = Number((state.sportsCashEur + payout).toFixed(2));
    } else if (outcome === 'VOID') {
      bet.pnlEur = 0;
      state.sportsCashEur = Number((state.sportsCashEur + bet.stakeEur).toFixed(2));
    } else {
      bet.pnlEur = -bet.stakeEur;
    }
    appendLog(
      'SPORT_BET',
      outcome === 'WON' ? 'SUCCESS' : outcome === 'VOID' ? 'INFO' : 'WARN',
      `Résultat pari [${bet.sport}] ${bet.selection} → ${outcome} (${bet.pnlEur >= 0 ? '+' : ''}${bet.pnlEur.toFixed(2)} €).`
    );
    recordEquityPoint();
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:resetPaperPortfolio', (_ev, marketBudgetEur: number, sportsBankrollEur: number) => {
    const mkt = Math.max(100, Number(marketBudgetEur) || 5000);
    const sp = Math.max(50, Number(sportsBankrollEur) || 1000);
    state.config.budgetEur = mkt;
    state.config.sportsBankrollEur = sp;
    state.paperCashEur = mkt;
    state.positions = [];
    state.closedTrades = [];
    state.sportsCashEur = sp;
    state.sportsBets = [];
    state.dailyStartEquityEur = mkt;
    state.targetReachedBanner = false;
    state.equityHistory = [];
    recordEquityPoint();
    appendLog('SYSTEM', 'INFO', `Portefeuille Simulation réinitialisé : ${mkt} € Bourse & ${sp} € Bankroll Sport.`);
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:addCustomSymbol', async (_ev, symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (clean && !state.watchlistCustomSymbols.includes(clean)) {
      state.watchlistCustomSymbols.push(clean);
      appendLog('SYSTEM', 'INFO', `Actif personnalisé ajouté à la surveillance continue : ${clean}`);
      savePersistedState(state);
      return runFullScan(true);
    }
    return getSnapshot();
  });

  ipcMain.handle('oracle:removeCustomSymbol', async (_ev, symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    state.watchlistCustomSymbols = state.watchlistCustomSymbols.filter((s) => s !== clean);
    latestMarkets = latestMarkets.filter((m) => m.symbol !== clean);
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:saveVaultCredentials', (_ev, patch: VaultCredentialsInput) => {
    secrets = saveVaultSecrets(secrets, patch);
    appendLog('BROKER', 'SUCCESS', 'Coffre-fort chiffré (Windows DPAPI) mis à jour avec succès.');
    savePersistedState(state);
    broadcastSnapshot();
    return getSnapshot();
  });

  ipcMain.handle('oracle:testBrokerConnection', async (_ev, target: string): Promise<BrokerTestResult> => {
    switch (target) {
      case 'ALPACA_PAPER':
        return testAlpacaConnection(secrets.alpacaPaperKey, secrets.alpacaPaperSecret, false);
      case 'ALPACA_LIVE':
        return testAlpacaConnection(secrets.alpacaLiveKey, secrets.alpacaLiveSecret, true);
      case 'BINANCE_TESTNET':
        return testBinanceConnection(secrets.binanceTestnetKey, secrets.binanceTestnetSecret, false);
      case 'BINANCE_LIVE':
        return testBinanceConnection(secrets.binanceLiveKey, secrets.binanceLiveSecret, true);
      case 'IBKR':
        return testIbkrConnection(secrets.ibkrGatewayUrl);
      case 'ODDS_API':
        return testOddsApiConnection(secrets.oddsApiKey);
      case 'FINNHUB':
        return testFinnhubConnection(secrets.finnhubApiKey);
      default:
        return { ok: false, broker: target, message: 'Connecteur inconnu.' };
    }
  });

  ipcMain.handle('oracle:exportReport', async () => {
    if (!mainWindow) return { ok: false, message: 'Fenêtre non disponible.' };
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Exporter le rapport OracleAnalyser',
      defaultPath: `OracleAnalyser-Rapport-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'Rapport JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, message: 'Export annulé.' };
    const payload = {
      exportedAt: new Date().toISOString(),
      config: state.config,
      marketEquityEur: computeMarketEquity(state.paperCashEur, state.positions),
      sportsCashEur: state.sportsCashEur,
      openPositions: state.positions,
      closedTrades: state.closedTrades,
      sportsBets: state.sportsBets,
      topMarketRecommendations: latestMarkets.slice(0, 12).map((m) => ({
        symbol: m.symbol,
        action: m.action,
        price: m.price,
        compositeScore: m.compositeScore,
        winProbability: m.winProbability,
        reliabilityGrade: m.reliabilityGrade,
        stopLoss: m.stopLoss,
        takeProfit2: m.takeProfit2,
        backtest: m.backtest,
        dataSource: m.dataSource,
      })),
      topSportsPicks: latestSports.slice(0, 15).map((s) => ({
        sport: s.sport,
        league: s.league,
        match: `${s.homeTeam} vs ${s.awayTeam}`,
        bestPick: s.bestPick,
        dataSource: s.dataSource,
      })),
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
    return { ok: true, path: filePath, message: `Rapport exporté vers ${filePath}` };
  });

  ipcMain.handle('oracle:refreshNews', async () => {
    return refreshNewsFeed();
  });

  ipcMain.handle('oracle:openExternalUrl', async (_e, url: string) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
      return false;
    }
    await shell.openExternal(url.trim());
    return true;
  });
}

function setupGitHubAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    updateStatus = {
      state: 'CHECKING',
      currentVersion: app.getVersion() || '1.0.0',
      message: 'Vérification des mises à jour GitHub...',
    };
    broadcastSnapshot();
  });

  autoUpdater.on('update-available', (info) => {
    updateStatus = {
      state: 'AVAILABLE',
      currentVersion: app.getVersion() || '1.0.0',
      availableVersion: info.version,
      message: `Nouvelle version v${info.version} détectée — téléchargement en cours...`,
    };
    appendLog('SYSTEM', 'INFO', `Mise à jour GitHub v${info.version} disponible — téléchargement automatique.`);
    broadcastSnapshot();
  });

  autoUpdater.on('download-progress', (prog) => {
    updateStatus = {
      state: 'DOWNLOADING',
      currentVersion: app.getVersion() || '1.0.0',
      availableVersion: updateStatus.availableVersion,
      downloadPercent: Math.round(prog.percent || 0),
      message: `Téléchargement v${updateStatus.availableVersion || ''} : ${Math.round(prog.percent || 0)}%`,
    };
    broadcastSnapshot();
  });

  autoUpdater.on('update-downloaded', (info) => {
    updateStatus = {
      state: 'READY',
      currentVersion: app.getVersion() || '1.0.0',
      availableVersion: info.version,
      downloadPercent: 100,
      message: `Mise à jour v${info.version} prête — cliquez pour redémarrer et installer.`,
    };
    appendLog('SYSTEM', 'SUCCESS', `Mise à jour Oracle Edge v${info.version} téléchargée et prête à installer.`);
    broadcastSnapshot();
  });

  autoUpdater.on('update-not-available', () => {
    updateStatus = {
      state: 'UP_TO_DATE',
      currentVersion: app.getVersion() || '1.0.0',
      message: `Oracle Edge v${app.getVersion()} est à jour.`,
    };
    broadcastSnapshot();
  });

  autoUpdater.on('error', (err) => {
    updateStatus = {
      state: 'ERROR',
      currentVersion: app.getVersion() || '1.0.0',
      message: `Vérification MAJ indisponible (${err?.message?.slice(0, 60) || 'réseau'})`,
    };
    broadcastSnapshot();
  });

  if (app.isPackaged) {
    // Check 4.5s after boot and periodically every 2 hours for new GitHub Releases
    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    }, 4500);
    setInterval(() => {
      autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    }, 2 * 60 * 60 * 1000);
  }
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.floresstudio.oracleedge');
  state = loadPersistedState();
  // Ensure existing installs upgrade smoothly from legacy 90s scan to fast 15s live odds polling
  if (state.config.scanIntervalSeconds >= 60) {
    state.config.scanIntervalSeconds = 15;
  }
  secrets = loadVaultSecrets();
  registerIpcHandlers();
  setupGitHubAutoUpdater();
  createWindow();
  void runFullScan(true);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (scanTimer) clearTimeout(scanTimer);
  if (process.platform !== 'darwin') app.quit();
});
