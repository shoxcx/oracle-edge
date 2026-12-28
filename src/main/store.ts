import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import {
  AutoPilotConfig,
  ClosedTrade,
  EquityPoint,
  ExecutionLogEntry,
  PaperPosition,
  TrackedSportsBet,
  VaultCredentialsInput,
  VaultStatus,
} from '../shared/types';
import { DecryptedVaultSecrets, EMPTY_VAULT_SECRETS } from '../engine/brokerEngine';

export interface PersistedAppState {
  watchlistCustomSymbols: string[];
  config: AutoPilotConfig;
  paperCashEur: number;
  positions: PaperPosition[];
  closedTrades: ClosedTrade[];
  sportsCashEur: number;
  sportsBets: TrackedSportsBet[];
  equityHistory: EquityPoint[];
  logs: ExecutionLogEntry[];
  dailyStartEquityEur: number;
  dailyStartDate: string;
  targetReachedBanner: boolean;
}

export const DEFAULT_CONFIG: AutoPilotConfig = {
  hasCompletedOnboarding: false,
  preferredBookmaker: 'ALL',
  favoriteSymbols: [],
  favoriteFixtureIds: [],
  enabled: false,
  killSwitchTriggered: false,
  broker: 'PAPER',
  budgetEur: 0,
  targetEur: 0,
  horizonDays: 180,
  riskProfile: 'EQUILIBRE',
  minReliabilityGrade: 'A',
  minWinProbability: 58,
  maxPositionPct: 16,
  maxOpenPositions: 6,
  maxDailyLossPct: 3.0,
  autoStopOnTargetReached: true,
  autoExecuteSportsPaper: false,
  sportsBankrollEur: 0,
  sportsTargetEur: 0,
  sportsMinEdgePct: 2.5,
  sportsMaxStakePct: 3.5,
  scanIntervalSeconds: 15,
};

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createInitialState(): PersistedAppState {
  const now = Date.now();
  return {
    watchlistCustomSymbols: [],
    config: { ...DEFAULT_CONFIG },
    paperCashEur: DEFAULT_CONFIG.budgetEur,
    positions: [],
    closedTrades: [],
    sportsCashEur: DEFAULT_CONFIG.sportsBankrollEur,
    sportsBets: [],
    equityHistory: [
      {
        timestamp: now,
        label: new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        marketEquityEur: DEFAULT_CONFIG.budgetEur,
        sportsBankrollEur: DEFAULT_CONFIG.sportsBankrollEur,
        totalEquityEur: DEFAULT_CONFIG.budgetEur + DEFAULT_CONFIG.sportsBankrollEur,
      },
    ],
    logs: [
      {
        id: 'boot-0',
        timestamp: now,
        category: 'SYSTEM',
        severity: 'INFO',
        message: 'Oracle Edge initialisé — Flux temps réel 15s & Mode Simulation (Paper Trading) actifs par défaut.',
      },
    ],
    dailyStartEquityEur: DEFAULT_CONFIG.budgetEur,
    dailyStartDate: todayKey(),
    targetReachedBanner: false,
  };
}

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), 'oracle-state.json');
}

function getVaultFilePath(): string {
  return path.join(app.getPath('userData'), 'oracle-vault.dat');
}

export function loadPersistedState(): PersistedAppState {
  try {
    const fp = getStateFilePath();
    if (!fs.existsSync(fp)) return createInitialState();
    const raw = JSON.parse(fs.readFileSync(fp, 'utf-8'));
    const base = createInitialState();
    return {
      ...base,
      ...raw,
      config: { ...DEFAULT_CONFIG, ...(raw.config || {}) },
    };
  } catch {
    return createInitialState();
  }
}

export function savePersistedState(state: PersistedAppState): void {
  try {
    const fp = getStateFilePath();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    const tmp = `${fp}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmp, fp);
  } catch (err) {
    console.error('[OracleStore] Failed saving state:', err);
  }
}

export function loadVaultSecrets(): DecryptedVaultSecrets {
  try {
    const fp = getVaultFilePath();
    if (!fs.existsSync(fp)) return { ...EMPTY_VAULT_SECRETS };
    const buf = fs.readFileSync(fp);
    let jsonStr = '';
    if (safeStorage.isEncryptionAvailable()) {
      jsonStr = safeStorage.decryptString(buf);
    } else {
      jsonStr = buf.toString('utf-8');
    }
    const parsed = JSON.parse(jsonStr);
    return { ...EMPTY_VAULT_SECRETS, ...parsed };
  } catch {
    return { ...EMPTY_VAULT_SECRETS };
  }
}

export function saveVaultSecrets(current: DecryptedVaultSecrets, patch: VaultCredentialsInput): DecryptedVaultSecrets {
  const merged: DecryptedVaultSecrets = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    // Allow clearing if explicitly sent as '__CLEAR__', ignore empty string for secret fields so existing keys stay intact
    if (v === '__CLEAR__') {
      (merged as any)[k] = typeof (EMPTY_VAULT_SECRETS as any)[k] === 'number' ? 0 : '';
    } else if (typeof v === 'string' && v.trim() === '' && k.toLowerCase().includes('key') || (typeof v === 'string' && v.trim() === '' && k.toLowerCase().includes('secret'))) {
      continue;
    } else {
      (merged as any)[k] = v;
    }
  }

  try {
    const fp = getVaultFilePath();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    const payload = JSON.stringify(merged);
    if (safeStorage.isEncryptionAvailable()) {
      const enc = safeStorage.encryptString(payload);
      fs.writeFileSync(fp, enc);
    } else {
      fs.writeFileSync(fp, payload, 'utf-8');
    }
  } catch (err) {
    console.error('[OracleVault] Failed saving vault:', err);
  }
  return merged;
}

export function buildVaultStatus(secrets: DecryptedVaultSecrets): VaultStatus {
  return {
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    alpacaPaperConfigured: Boolean(secrets.alpacaPaperKey && secrets.alpacaPaperSecret),
    alpacaLiveConfigured: Boolean(secrets.alpacaLiveKey && secrets.alpacaLiveSecret),
    binanceTestnetConfigured: Boolean(secrets.binanceTestnetKey && secrets.binanceTestnetSecret),
    binanceLiveConfigured: Boolean(secrets.binanceLiveKey && secrets.binanceLiveSecret),
    ibkrGatewayUrl: secrets.ibkrGatewayUrl || 'https://localhost:5000',
    oddsApiConfigured: Boolean(secrets.oddsApiKey),
    finnhubConfigured: Boolean(secrets.finnhubApiKey),
    openBankingConfigured: Boolean(secrets.openBankingToken),
    linkedBankLabel: secrets.linkedBankLabel || 'Compte Principal (Non relié)',
    linkedBankIbanMask: secrets.linkedBankIbanMask || 'FR76 •••• •••• ••••',
    linkedBankReserveEur: Number(secrets.linkedBankReserveEur || 0),
    betfairConfigured: Boolean(secrets.betfairAppKey && secrets.betfairSessionToken),
    webhookUrlConfigured: Boolean(secrets.webhookUrl),
  };
}
