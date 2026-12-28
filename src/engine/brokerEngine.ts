import crypto from 'node:crypto';
import {
  AutoPilotConfig,
  BrokerTestResult,
  BrokerType,
  ClosedTrade,
  ExecutionLogEntry,
  MarketRecommendation,
  PaperPosition,
  ReliabilityGrade,
  SportFixtureAnalysis,
  TrackedSportsBet,
} from '../shared/types';

export interface DecryptedVaultSecrets {
  alpacaPaperKey: string;
  alpacaPaperSecret: string;
  alpacaLiveKey: string;
  alpacaLiveSecret: string;
  binanceTestnetKey: string;
  binanceTestnetSecret: string;
  binanceLiveKey: string;
  binanceLiveSecret: string;
  ibkrGatewayUrl: string;
  oddsApiKey: string;
  finnhubApiKey: string;
  openBankingProvider: string;
  openBankingToken: string;
  linkedBankLabel: string;
  linkedBankIbanMask: string;
  linkedBankReserveEur: number;
  betfairAppKey: string;
  betfairSessionToken: string;
  webhookUrl: string;
}

export const EMPTY_VAULT_SECRETS: DecryptedVaultSecrets = {
  alpacaPaperKey: '',
  alpacaPaperSecret: '',
  alpacaLiveKey: '',
  alpacaLiveSecret: '',
  binanceTestnetKey: '',
  binanceTestnetSecret: '',
  binanceLiveKey: '',
  binanceLiveSecret: '',
  ibkrGatewayUrl: 'https://localhost:5000',
  oddsApiKey: '',
  finnhubApiKey: '',
  openBankingProvider: 'Manuel / Plafond Local',
  openBankingToken: '',
  linkedBankLabel: 'Compte Principal (Non relié)',
  linkedBankIbanMask: 'FR76 •••• •••• ••••',
  linkedBankReserveEur: 0,
  betfairAppKey: '',
  betfairSessionToken: '',
  webhookUrl: '',
};

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6500): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function testAlpacaConnection(
  key: string,
  secret: string,
  isLive: boolean
): Promise<BrokerTestResult> {
  const label = isLive ? 'Alpaca Live' : 'Alpaca Paper';
  if (!key || !secret) {
    return { ok: false, broker: label, message: 'Clé API et Secret requis.' };
  }
  const baseUrl = isLive ? 'https://api.alpaca.markets' : 'https://paper-api.alpaca.markets';
  try {
    const res = await fetchWithTimeout(`${baseUrl}/v2/account`, {
      headers: {
        'APCA-API-KEY-ID': key,
        'APCA-API-SECRET-KEY': secret,
      },
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, broker: label, message: `Échec HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    const acct: any = await res.json();
    return {
      ok: true,
      broker: label,
      message: `Connecté (${acct.status || 'ACTIVE'}) — Compte ${acct.account_number || ''}`,
      accountBalance: Number(acct.equity || acct.cash || 0),
      currency: acct.currency || 'USD',
    };
  } catch (err: any) {
    return { ok: false, broker: label, message: `Erreur réseau: ${err?.message || 'Inconnue'}` };
  }
}

export async function submitAlpacaOrder(
  key: string,
  secret: string,
  isLive: boolean,
  symbol: string,
  notionalUsd: number,
  stopLossPrice: number,
  takeProfitPrice: number
): Promise<{ ok: boolean; orderId?: string; message: string }> {
  const baseUrl = isLive ? 'https://api.alpaca.markets' : 'https://paper-api.alpaca.markets';
  // Alpaca accepts US equities / ETFs directly (skip .PA Euronext symbols)
  if (symbol.includes('.PA')) {
    return { ok: false, message: `Alpaca ne supporte pas Euronext (${symbol}). Utilisez IBKR ou Paper.` };
  }
  const cleanSym = symbol.replace('-USD', '/USD');
  try {
    const payload: any = {
      symbol: cleanSym,
      notional: Number(Math.max(10, notionalUsd).toFixed(2)),
      side: 'buy',
      type: 'market',
      time_in_force: symbol.includes('-USD') ? 'gtc' : 'day',
    };

    // Bracket SL/TP supported for whole-share equity orders; fallback to notional market order cleanly
    if (!symbol.includes('-USD') && notionalUsd >= stopLossPrice * 1.1) {
      const qty = Math.floor(notionalUsd / Math.max(1, (stopLossPrice + takeProfitPrice) / 2));
      if (qty >= 1) {
        delete payload.notional;
        payload.qty = String(qty);
        payload.order_class = 'bracket';
        payload.stop_loss = { stop_price: Number(stopLossPrice.toFixed(2)) };
        payload.take_profit = { limit_price: Number(takeProfitPrice.toFixed(2)) };
      }
    }

    const res = await fetchWithTimeout(`${baseUrl}/v2/orders`, {
      method: 'POST',
      headers: {
        'APCA-API-KEY-ID': key,
        'APCA-API-SECRET-KEY': secret,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data.message || `Erreur Alpaca HTTP ${res.status}` };
    }
    return { ok: true, orderId: data.id, message: `Ordre Alpaca transmis (#${data.id})` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Erreur soumission Alpaca' };
  }
}

export async function testBinanceConnection(
  key: string,
  secret: string,
  isLive: boolean
): Promise<BrokerTestResult> {
  const label = isLive ? 'Binance Live' : 'Binance Testnet';
  if (!key || !secret) {
    return { ok: false, broker: label, message: 'Clé API et Secret Binance requis.' };
  }
  const baseUrl = isLive ? 'https://api.binance.com' : 'https://testnet.binance.vision';
  try {
    const ts = Date.now();
    const qs = `timestamp=${ts}&recvWindow=5000`;
    const sig = crypto.createHmac('sha256', secret).update(qs).digest('hex');
    const res = await fetchWithTimeout(`${baseUrl}/api/v3/account?${qs}&signature=${sig}`, {
      headers: { 'X-MBX-APIKEY': key },
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, broker: label, message: `Échec HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    const data: any = await res.json();
    const usdt = (data.balances || []).find((b: any) => b.asset === 'USDT' || b.asset === 'EUR');
    return {
      ok: true,
      broker: label,
      message: `Connecté (${data.canTrade ? 'Trading autorisé' : 'Lecture seule'})`,
      accountBalance: usdt ? Number(usdt.free) : 0,
      currency: usdt?.asset || 'USDT',
    };
  } catch (err: any) {
    return { ok: false, broker: label, message: `Erreur réseau Binance: ${err?.message || 'Inconnue'}` };
  }
}

export async function submitBinanceOrder(
  key: string,
  secret: string,
  isLive: boolean,
  symbol: string,
  quoteOrderQty: number
): Promise<{ ok: boolean; orderId?: string; message: string }> {
  const baseUrl = isLive ? 'https://api.binance.com' : 'https://testnet.binance.vision';
  const pair = symbol.endsWith('USDT') ? symbol : symbol.endsWith('-USD') ? symbol.replace('-USD', 'USDT') : null;
  if (!pair) {
    return { ok: false, message: `Symbole ${symbol} non éligible au Spot Crypto Binance.` };
  }
  try {
    const ts = Date.now();
    const qty = Math.max(12, Number(quoteOrderQty.toFixed(2)));
    const qs = `symbol=${pair}&side=BUY&type=MARKET&quoteOrderQty=${qty}&timestamp=${ts}&recvWindow=5000`;
    const sig = crypto.createHmac('sha256', secret).update(qs).digest('hex');
    const res = await fetchWithTimeout(`${baseUrl}/api/v3/order?${qs}&signature=${sig}`, {
      method: 'POST',
      headers: { 'X-MBX-APIKEY': key },
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data.msg || `Erreur Binance HTTP ${res.status}` };
    }
    return { ok: true, orderId: String(data.orderId), message: `Ordre Binance exécuté (#${data.orderId})` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Erreur soumission Binance' };
  }
}

export async function testIbkrConnection(gatewayUrl: string): Promise<BrokerTestResult> {
  const url = (gatewayUrl || 'https://localhost:5000').replace(/\/$/, '');
  try {
    const res = await fetchWithTimeout(`${url}/v1/api/iserver/auth/status`, { method: 'POST' }, 3500);
    if (!res.ok) {
      return { ok: false, broker: 'IBKR Gateway', message: `Gateway joignable mais HTTP ${res.status}` };
    }
    const data: any = await res.json();
    return {
      ok: Boolean(data.authenticated),
      broker: 'IBKR Gateway',
      message: data.authenticated
        ? 'Client Portal Gateway authentifié et prêt.'
        : 'Gateway détecté mais non authentifié — connectez-vous via votre navigateur local.',
    };
  } catch {
    return {
      ok: false,
      broker: 'IBKR Gateway',
      message: `Client Portal Gateway non détecté sur ${url}. Lancez IBKR Client Portal localement d'abord.`,
    };
  }
}

export async function testOddsApiConnection(apiKey: string): Promise<BrokerTestResult> {
  if (!apiKey) return { ok: false, broker: 'The Odds API', message: 'Clé API manquante.' };
  try {
    const res = await fetchWithTimeout(
      `https://api.the-odds-api.com/v4/sports/?apiKey=${encodeURIComponent(apiKey)}`,
      {},
      5000
    );
    if (!res.ok) {
      return { ok: false, broker: 'The Odds API', message: `Clé refusée (HTTP ${res.status})` };
    }
    const remaining = res.headers.get('x-requests-remaining') || '?';
    return {
      ok: true,
      broker: 'The Odds API',
      message: `Clé valide — Cotes multi-bookmakers actives (crédits restants : ${remaining})`,
    };
  } catch (err: any) {
    return { ok: false, broker: 'The Odds API', message: `Erreur réseau: ${err?.message || 'Inconnue'}` };
  }
}

export async function testFinnhubConnection(apiKey: string): Promise<BrokerTestResult> {
  if (!apiKey) return { ok: false, broker: 'Finnhub', message: 'Clé API manquante.' };
  try {
    const res = await fetchWithTimeout(
      `https://finnhub.io/api/v1/quote?symbol=AAPL&token=${encodeURIComponent(apiKey)}`,
      {},
      5000
    );
    if (!res.ok) {
      return { ok: false, broker: 'Finnhub', message: `Clé refusée (HTTP ${res.status})` };
    }
    const data: any = await res.json();
    if (!data || typeof data.c !== 'number') {
      return { ok: false, broker: 'Finnhub', message: 'Réponse invalide de Finnhub.' };
    }
    return { ok: true, broker: 'Finnhub', message: `Connecté (cotation test AAPL: $${data.c})` };
  } catch (err: any) {
    return { ok: false, broker: 'Finnhub', message: `Erreur réseau: ${err?.message || 'Inconnue'}` };
  }
}

export async function dispatchWebhookAlert(webhookUrl: string, payload: Record<string, any>): Promise<void> {
  if (!webhookUrl || !webhookUrl.startsWith('http')) return;
  try {
    await fetchWithTimeout(
      webhookUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'OracleAnalyser', timestamp: new Date().toISOString(), ...payload }),
      },
      3500
    );
  } catch {
    // Non-blocking alert hook
  }
}

function gradeRank(g: ReliabilityGrade): number {
  switch (g) {
    case 'A+':
      return 5;
    case 'A':
      return 4;
    case 'B+':
      return 3;
    case 'B':
      return 2;
    default:
      return 1;
  }
}

export interface AutoPilotStateMut {
  config: AutoPilotConfig;
  paperCashEur: number;
  positions: PaperPosition[];
  closedTrades: ClosedTrade[];
  sportsCashEur: number;
  sportsBets: TrackedSportsBet[];
  dailyStartEquityEur: number;
  targetReachedBanner: boolean;
  logs: ExecutionLogEntry[];
}

function pushLog(
  state: AutoPilotStateMut,
  category: ExecutionLogEntry['category'],
  severity: ExecutionLogEntry['severity'],
  message: string
) {
  state.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    category,
    severity,
    message,
  });
  if (state.logs.length > 250) state.logs.length = 250;
}

export function computeMarketEquity(paperCashEur: number, positions: PaperPosition[]): number {
  const posVal = positions.reduce((sum, p) => sum + p.quantity * p.currentPrice, 0);
  return Number((paperCashEur + posVal).toFixed(2));
}

export async function evaluateAutoPilotCycle(
  state: AutoPilotStateMut,
  markets: MarketRecommendation[],
  sports: SportFixtureAnalysis[],
  secrets: DecryptedVaultSecrets
): Promise<{ notifications: Array<{ title: string; body: string }> }> {
  const notifications: Array<{ title: string; body: string }> = [];
  const marketBySym = new Map(markets.map((m) => [m.symbol, m]));

  // 1. Always mark-to-market existing positions in real FX-converted EUR and enforce Stop-Loss / Take-Profit
  const remainingPositions: PaperPosition[] = [];
  for (const pos of state.positions) {
    const mkt = marketBySym.get(pos.symbol);
    if (mkt) {
      pos.currentPrice = mkt.priceEur;
    }
    const cost = pos.quantity * pos.entryPrice;
    const val = pos.quantity * pos.currentPrice;
    pos.unrealizedPnlEur = Number((val - cost).toFixed(2));
    pos.unrealizedPnlPct = cost > 0 ? Number((((val - cost) / cost) * 100).toFixed(2)) : 0;

    let closeReason: ClosedTrade['reason'] | null = null;
    if (pos.currentPrice <= pos.stopLoss) closeReason = 'STOP_LOSS';
    else if (pos.currentPrice >= pos.takeProfit) closeReason = 'TAKE_PROFIT';
    else if (mkt && mkt.action === 'STRONG_SELL' && state.config.enabled) closeReason = 'SIGNAL_EXIT';

    if (closeReason) {
      const proceeds = pos.quantity * pos.currentPrice * 0.9995; // 0.05% slippage
      const pnlEur = Number((proceeds - cost).toFixed(2));
      const pnlPct = cost > 0 ? Number(((pnlEur / cost) * 100).toFixed(2)) : 0;
      state.paperCashEur = Number((state.paperCashEur + proceeds).toFixed(2));
      state.closedTrades.unshift({
        id: `tr-${Date.now()}-${pos.symbol}`,
        symbol: pos.symbol,
        broker: pos.broker,
        entryPrice: pos.entryPrice,
        exitPrice: pos.currentPrice,
        quantity: pos.quantity,
        pnlEur,
        pnlPct,
        reason: closeReason,
        openedAt: pos.openedAt,
        closedAt: Date.now(),
        reliabilityGrade: pos.reliabilityGrade,
        predictedWinProb: pos.winProbabilityAtEntry,
      });
      pushLog(
        state,
        'TRADE',
        pnlEur >= 0 ? 'SUCCESS' : 'WARN',
        `Position ${pos.symbol} clôturée (${closeReason}) : ${pnlEur >= 0 ? '+' : ''}${pnlEur} € (${pnlPct >= 0 ? '+' : ''}${pnlPct}%)`
      );
      notifications.push({
        title: `OracleAnalyser — Clôture ${pos.symbol}`,
        body: `${closeReason}: ${pnlEur >= 0 ? '+' : ''}${pnlEur} € (${pnlPct}%)`,
      });
    } else {
      remainingPositions.push(pos);
    }
  }
  state.positions = remainingPositions;

  // 2. Check Auto-Stop on Target Reached
  const currentEquity = computeMarketEquity(state.paperCashEur, state.positions);
  if (
    state.config.enabled &&
    state.config.autoStopOnTargetReached &&
    currentEquity >= state.config.targetEur &&
    state.config.targetEur > state.config.budgetEur
  ) {
    // Liquidate open paper positions to lock profit & disarm AutoPilot
    for (const pos of state.positions) {
      const proceeds = pos.quantity * pos.currentPrice * 0.9995;
      const cost = pos.quantity * pos.entryPrice;
      const pnlEur = Number((proceeds - cost).toFixed(2));
      state.paperCashEur = Number((state.paperCashEur + proceeds).toFixed(2));
      state.closedTrades.unshift({
        id: `tr-tgt-${Date.now()}-${pos.symbol}`,
        symbol: pos.symbol,
        broker: pos.broker,
        entryPrice: pos.entryPrice,
        exitPrice: pos.currentPrice,
        quantity: pos.quantity,
        pnlEur,
        pnlPct: cost > 0 ? Number(((pnlEur / cost) * 100).toFixed(2)) : 0,
        reason: 'TARGET_REACHED',
        openedAt: pos.openedAt,
        closedAt: Date.now(),
        reliabilityGrade: pos.reliabilityGrade,
        predictedWinProb: pos.winProbabilityAtEntry,
      });
    }
    state.positions = [];
    state.config.enabled = false;
    state.targetReachedBanner = true;
    pushLog(
      state,
      'GUARDRAIL',
      'SUCCESS',
      `OBJECTIF ATTEINT (${currentEquity.toFixed(2)} € ≥ ${state.config.targetEur} €) ! AutoPilot désarmé et profits sécurisés.`
    );
    notifications.push({
      title: 'OracleAnalyser — Objectif Atteint !',
      body: `Votre capital a atteint ${currentEquity.toFixed(2)} €. L'AutoPilot a été mis en pause automatiquement.`,
    });
    return { notifications };
  }

  // Stop here if AutoPilot is disarmed or Kill Switch is active
  if (!state.config.enabled || state.config.killSwitchTriggered) {
    return { notifications };
  }

  // 3. Enforce Max Daily Loss Guardrail
  const dailyDrawdownPct =
    state.dailyStartEquityEur > 0
      ? ((state.dailyStartEquityEur - currentEquity) / state.dailyStartEquityEur) * 100
      : 0;
  if (dailyDrawdownPct >= state.config.maxDailyLossPct) {
    state.config.enabled = false;
    pushLog(
      state,
      'GUARDRAIL',
      'ERROR',
      `GARDE-FOU PERTE MAX JOURNALIÈRE DÉCLENCHÉ (-${dailyDrawdownPct.toFixed(2)}% ≥ -${state.config.maxDailyLossPct}%). AutoPilot suspendu par sécurité.`
    );
    notifications.push({
      title: 'OracleAnalyser — Garde-fou activé',
      body: `Perte journalière limite atteinte (-${dailyDrawdownPct.toFixed(1)}%). Trading suspendu.`,
    });
    return { notifications };
  }

  // 4. Scan for Eligible Bourse Entries
  const minGradeVal = gradeRank(state.config.minReliabilityGrade);
  const openSymbols = new Set(state.positions.map((p) => p.symbol));

  const candidates = markets
    .filter((m) => m.dataSource !== 'SIMULATED_FALLBACK') // Never auto-trade on offline fallback data
    .filter((m) => (m.action === 'STRONG_BUY' || m.action === 'BUY') && !openSymbols.has(m.symbol))
    .filter((m) => gradeRank(m.reliabilityGrade) >= minGradeVal && m.winProbability >= state.config.minWinProbability)
    .sort((a, b) => b.compositeScore * b.reliabilityScore - a.compositeScore * a.reliabilityScore);

  for (const cand of candidates) {
    if (state.positions.length >= state.config.maxOpenPositions) break;

    const maxAllocEur = (currentEquity * state.config.maxPositionPct) / 100;
    const allocEur = Math.min(maxAllocEur, state.paperCashEur * 0.95);
    if (allocEur < 25) break;

    const executedBroker: BrokerType = state.config.broker;
    let liveRoutingOk = true;

    // If user explicitly configured a real/testnet broker API, route real order first!
    if (executedBroker === 'ALPACA_PAPER' || executedBroker === 'ALPACA_LIVE') {
      const isLive = executedBroker === 'ALPACA_LIVE';
      const key = isLive ? secrets.alpacaLiveKey : secrets.alpacaPaperKey;
      const secret = isLive ? secrets.alpacaLiveSecret : secrets.alpacaPaperSecret;
      if (!key || !secret) {
        pushLog(state, 'BROKER', 'WARN', `Clés ${executedBroker} manquantes — ordre ${cand.symbol} ignoré.`);
        continue;
      }
      const res = await submitAlpacaOrder(key, secret, isLive, cand.symbol, allocEur, cand.stopLoss, cand.takeProfit2);
      if (!res.ok) {
        pushLog(state, 'BROKER', 'WARN', `Échec routage ${executedBroker} (${cand.symbol}) : ${res.message}`);
        liveRoutingOk = false;
      } else {
        pushLog(state, 'BROKER', 'SUCCESS', `${res.message} — ${cand.symbol} (${allocEur.toFixed(0)} €)`);
      }
    } else if (executedBroker === 'BINANCE_TESTNET' || executedBroker === 'BINANCE_LIVE') {
      const isLive = executedBroker === 'BINANCE_LIVE';
      const key = isLive ? secrets.binanceLiveKey : secrets.binanceTestnetKey;
      const secret = isLive ? secrets.binanceLiveSecret : secrets.binanceTestnetSecret;
      if (!key || !secret) {
        pushLog(state, 'BROKER', 'WARN', `Clés ${executedBroker} manquantes — ordre ${cand.symbol} ignoré.`);
        continue;
      }
      const res = await submitBinanceOrder(key, secret, isLive, cand.symbol, allocEur);
      if (!res.ok) {
        pushLog(state, 'BROKER', 'WARN', `Échec routage ${executedBroker} (${cand.symbol}) : ${res.message}`);
        liveRoutingOk = false;
      } else {
        pushLog(state, 'BROKER', 'SUCCESS', `${res.message} — ${cand.symbol} (${allocEur.toFixed(0)} €)`);
      }
    }

    if (!liveRoutingOk) continue;

    // Record local tracked position in EUR + debit paper balance (with 0.05% slippage)
    const fxRatio = cand.price > 0 ? cand.priceEur / cand.price : 1;
    const entryPrice = Number((cand.priceEur * 1.0005).toFixed(cand.priceEur > 50 ? 2 : 4));
    const slEur = Number((cand.stopLoss * fxRatio).toFixed(cand.priceEur > 50 ? 2 : 4));
    const tpEur = Number((cand.takeProfit2 * fxRatio).toFixed(cand.priceEur > 50 ? 2 : 4));
    const quantity = Number((allocEur / entryPrice).toFixed(6));
    state.paperCashEur = Number((state.paperCashEur - allocEur).toFixed(2));
    state.positions.push({
      id: `pos-${Date.now()}-${cand.symbol}`,
      symbol: cand.symbol,
      name: cand.name,
      assetClass: cand.assetClass,
      broker: executedBroker,
      side: 'LONG',
      quantity,
      entryPrice,
      currentPrice: cand.priceEur,
      stopLoss: slEur,
      takeProfit: tpEur,
      openedAt: Date.now(),
      reliabilityGrade: cand.reliabilityGrade,
      winProbabilityAtEntry: cand.winProbability,
      unrealizedPnlEur: 0,
      unrealizedPnlPct: 0,
    });
    openSymbols.add(cand.symbol);

    pushLog(
      state,
      'AUTOPILOT',
      'SUCCESS',
      `Entrée IA [${executedBroker}] sur ${cand.symbol} @ ${entryPrice} (${allocEur.toFixed(0)} €, Fiab. ${cand.reliabilityGrade}, Prob. ${cand.winProbability}%, SL ${cand.stopLoss}, TP ${cand.takeProfit2})`
    );
    notifications.push({
      title: `OracleAnalyser — Achat IA ${cand.symbol}`,
      body: `${allocEur.toFixed(0)} € @ ${entryPrice} (Fiabilité ${cand.reliabilityGrade}, Prob. ${cand.winProbability}%)`,
    });

    if (secrets.webhookUrl) {
      await dispatchWebhookAlert(secrets.webhookUrl, {
        event: 'MARKET_AUTO_ENTRY',
        symbol: cand.symbol,
        broker: executedBroker,
        amountEur: allocEur,
        entryPrice,
        stopLoss: cand.stopLoss,
        takeProfit: cand.takeProfit2,
        reliabilityGrade: cand.reliabilityGrade,
        winProbability: cand.winProbability,
      });
    }
  }

  // 5. Optional Paper Sports Value-Bet Auto-Tracker (strictly simulation / never violating bookmaker ToS)
  if (state.config.autoExecuteSportsPaper && state.sportsCashEur >= 10) {
    const existingFixtureIds = new Set(state.sportsBets.map((b) => b.fixtureId));
    const valueFixtures = sports
      .filter((f) => f.dataSource !== 'SIMULATED_FALLBACK' && f.status === 'UPCOMING')
      .filter((f) => !existingFixtureIds.has(f.id))
      .filter(
        (f) =>
          f.bestPick.isValueBet &&
          f.bestPick.edgePct >= state.config.sportsMinEdgePct &&
          gradeRank(f.bestPick.reliabilityGrade) >= minGradeVal
      )
      .slice(0, 3);

    for (const fx of valueFixtures) {
      const p = fx.bestPick;
      const stakePct = Math.min(p.kellyFractionPct, state.config.sportsMaxStakePct);
      const stakeEur = Number(Math.min(state.sportsCashEur * 0.2, (state.sportsCashEur * stakePct) / 100).toFixed(2));
      if (stakeEur < 5) continue;

      state.sportsCashEur = Number((state.sportsCashEur - stakeEur).toFixed(2));
      state.sportsBets.unshift({
        id: `bet-${Date.now()}-${fx.id}`,
        fixtureId: fx.id,
        sport: fx.sport,
        league: fx.league,
        matchLabel: `${fx.homeTeam} vs ${fx.awayTeam}`,
        marketType: p.marketType,
        selection: p.selection,
        bookmaker: p.bookmaker,
        odds: p.bookmakerOdds,
        stakeEur,
        modelProbability: p.modelProbability,
        expectedValuePct: p.expectedValuePct,
        reliabilityGrade: p.reliabilityGrade,
        status: 'PENDING',
        pnlEur: 0,
        placedAt: Date.now(),
        autoPlaced: true,
      });

      pushLog(
        state,
        'SPORT_BET',
        'INFO',
        `Ticket Simulation Sport [${fx.sport}] : ${p.selection} @ ${p.bookmakerOdds} — Mise ${stakeEur} € (EV +${p.expectedValuePct}%, Fiab. ${p.reliabilityGrade})`
      );
      if (secrets.webhookUrl) {
        await dispatchWebhookAlert(secrets.webhookUrl, {
          event: 'SPORT_VALUE_BET_ALERT',
          sport: fx.sport,
          match: `${fx.homeTeam} vs ${fx.awayTeam}`,
          selection: p.selection,
          odds: p.bookmakerOdds,
          stakeEur,
          expectedValuePct: p.expectedValuePct,
          reliabilityGrade: p.reliabilityGrade,
        });
      }
    }
  }

  return { notifications };
}
