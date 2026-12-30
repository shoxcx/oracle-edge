import { contextBridge, ipcRenderer } from 'electron';
import { OracleDesktopAPI } from '../shared/electronApi';
import { AppSnapshot, AutoPilotConfig, GoalPlanInput, VaultCredentialsInput } from '../shared/types';

const api: OracleDesktopAPI = {
  getSnapshot: () => ipcRenderer.invoke('oracle:getSnapshot'),
  scanNow: () => ipcRenderer.invoke('oracle:scanNow'),
  computeGoalPlan: (input: GoalPlanInput) => ipcRenderer.invoke('oracle:computeGoalPlan', input),
  applyGoalPlan: (input: GoalPlanInput, deployPaperNow: boolean) =>
    ipcRenderer.invoke('oracle:applyGoalPlan', input, deployPaperNow),
  updateConfig: (patch: Partial<AutoPilotConfig>) => ipcRenderer.invoke('oracle:updateConfig', patch),
  triggerKillSwitch: (liquidateAll: boolean) => ipcRenderer.invoke('oracle:triggerKillSwitch', liquidateAll),
  resetKillSwitch: () => ipcRenderer.invoke('oracle:resetKillSwitch'),
  executeManualTrade: (symbol: string, amountEur: number) =>
    ipcRenderer.invoke('oracle:executeManualTrade', symbol, amountEur),
  closePosition: (positionId: string) => ipcRenderer.invoke('oracle:closePosition', positionId),
  placeSportsBet: (fixtureId: string, pickId: string, stakeEur: number) =>
    ipcRenderer.invoke('oracle:placeSportsBet', fixtureId, pickId, stakeEur),
  placeParlayBet: (parlayId: string, stakeEur: number) =>
    ipcRenderer.invoke('oracle:placeParlayBet', parlayId, stakeEur),
  placeCustomParlayBet: (legs: Array<{ fixtureId: string; pickId: string }>, stakeEur: number, bookmakerId: string) =>
    ipcRenderer.invoke('oracle:placeCustomParlayBet', legs, stakeEur, bookmakerId),
  toggleFavorite: (kind: 'MARKET' | 'SPORT', id: string) =>
    ipcRenderer.invoke('oracle:toggleFavorite', kind, id),
  deployMarketPackage: (packageId: string, budgetEur: number) =>
    ipcRenderer.invoke('oracle:deployMarketPackage', packageId, budgetEur),
  checkForUpdates: () => ipcRenderer.invoke('oracle:checkForUpdates'),
  installUpdateNow: () => ipcRenderer.invoke('oracle:installUpdateNow'),
  completeOnboarding: (payload) => ipcRenderer.invoke('oracle:completeOnboarding', payload),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  settleSportsBet: (betId: string, outcome: 'WON' | 'LOST' | 'VOID') =>
    ipcRenderer.invoke('oracle:settleSportsBet', betId, outcome),
  resetPaperPortfolio: (marketBudgetEur: number, sportsBankrollEur: number) =>
    ipcRenderer.invoke('oracle:resetPaperPortfolio', marketBudgetEur, sportsBankrollEur),
  addCustomSymbol: (symbol: string) => ipcRenderer.invoke('oracle:addCustomSymbol', symbol),
  removeCustomSymbol: (symbol: string) => ipcRenderer.invoke('oracle:removeCustomSymbol', symbol),
  saveVaultCredentials: (patch: VaultCredentialsInput) => ipcRenderer.invoke('oracle:saveVaultCredentials', patch),
  testBrokerConnection: (target) => ipcRenderer.invoke('oracle:testBrokerConnection', target),
  exportReport: () => ipcRenderer.invoke('oracle:exportReport'),
  refreshNews: () => ipcRenderer.invoke('oracle:refreshNews'),
  openExternalUrl: (url: string) => ipcRenderer.invoke('oracle:openExternalUrl', url),
  onSnapshotUpdate: (callback: (snapshot: AppSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: AppSnapshot) => callback(snapshot);
    ipcRenderer.on('oracle:snapshot', listener);
    return () => ipcRenderer.removeListener('oracle:snapshot', listener);
  },
};

contextBridge.exposeInMainWorld('oracleApi', api);
