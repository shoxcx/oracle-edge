import {
  AppSnapshot,
  AutoPilotConfig,
  BrokerTestResult,
  GoalPlanInput,
  GoalPlanResult,
  SportFixtureAnalysis,
  VaultCredentialsInput,
} from './types';

export interface OracleDesktopAPI {
  getSnapshot: () => Promise<AppSnapshot>;
  scanNow: () => Promise<AppSnapshot>;
  computeGoalPlan: (input: GoalPlanInput) => Promise<GoalPlanResult>;
  applyGoalPlan: (input: GoalPlanInput, deployPaperNow: boolean) => Promise<AppSnapshot>;
  updateConfig: (patch: Partial<AutoPilotConfig>) => Promise<AppSnapshot>;
  triggerKillSwitch: (liquidateAll: boolean) => Promise<AppSnapshot>;
  resetKillSwitch: () => Promise<AppSnapshot>;
  executeManualTrade: (symbol: string, amountEur: number) => Promise<{ ok: boolean; message: string; snapshot: AppSnapshot }>;
  closePosition: (positionId: string) => Promise<AppSnapshot>;
  placeSportsBet: (
    fixtureId: string,
    pickId: string,
    stakeEur: number
  ) => Promise<{ ok: boolean; message: string; snapshot: AppSnapshot }>;
  placeParlayBet: (
    parlayId: string,
    stakeEur: number
  ) => Promise<{ ok: boolean; message: string; snapshot: AppSnapshot }>;
  placeCustomParlayBet: (
    legs: Array<{ fixtureId: string; pickId: string }>,
    stakeEur: number,
    bookmakerId: string
  ) => Promise<{ ok: boolean; message: string; snapshot: AppSnapshot }>;
  toggleFavorite: (kind: 'MARKET' | 'SPORT', id: string) => Promise<AppSnapshot>;
  deployMarketPackage: (packageId: string, budgetEur: number) => Promise<{ ok: boolean; message: string; snapshot: AppSnapshot }>;
  checkForUpdates: () => Promise<import('./types').UpdateStatusInfo>;
  installUpdateNow: () => Promise<void>;
  completeOnboarding: (payload: {
    marketBudgetEur: number;
    marketTargetEur: number;
    sportsBankrollEur: number;
    sportsTargetEur: number;
    horizonDays: number;
    riskProfile: 'PRUDENT' | 'EQUILIBRE' | 'DYNAMIQUE' | 'AGRESSIF';
  }) => Promise<AppSnapshot>;
  minimizeWindow: () => Promise<void>;
  maximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  settleSportsBet: (betId: string, outcome: 'WON' | 'LOST' | 'VOID') => Promise<AppSnapshot>;
  resetPaperPortfolio: (marketBudgetEur: number, sportsBankrollEur: number) => Promise<AppSnapshot>;
  addCustomSymbol: (symbol: string) => Promise<AppSnapshot>;
  removeCustomSymbol: (symbol: string) => Promise<AppSnapshot>;
  saveVaultCredentials: (patch: VaultCredentialsInput) => Promise<AppSnapshot>;
  testBrokerConnection: (
    target: 'ALPACA_PAPER' | 'ALPACA_LIVE' | 'BINANCE_TESTNET' | 'BINANCE_LIVE' | 'IBKR' | 'ODDS_API' | 'FINNHUB'
  ) => Promise<BrokerTestResult>;
  exportReport: () => Promise<{ ok: boolean; path?: string; message: string }>;
  refreshNews: () => Promise<AppSnapshot>;
  openExternalUrl: (url: string) => Promise<boolean>;
  onSnapshotUpdate: (callback: (snapshot: AppSnapshot) => void) => () => void;
}

declare global {
  interface Window {
    oracleApi: OracleDesktopAPI;
  }
}
