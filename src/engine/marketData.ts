import { Candle, DataSourceTag, MarketAssetClass } from '../shared/types';

export interface AssetSpec {
  symbol: string;
  name: string;
  assetClass: MarketAssetClass;
  currency: string;
  binanceSymbol?: string;
}

export const DEFAULT_MARKET_UNIVERSE: AssetSpec[] = [
  // Core ETFs
  { symbol: 'SPY', name: 'S&P 500 ETF Trust', assetClass: 'ETF', currency: 'USD' },
  { symbol: 'QQQ', name: 'Nasdaq-100 ETF (Invesco)', assetClass: 'ETF', currency: 'USD' },
  { symbol: 'CW8.PA', name: 'Amundi MSCI World UCITS (PEA)', assetClass: 'ETF', currency: 'EUR' },
  { symbol: 'GLD', name: 'SPDR Gold Shares (Or)', assetClass: 'ETF', currency: 'USD' },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond', assetClass: 'ETF', currency: 'USD' },
  // US Mega-Cap & Tech
  { symbol: 'NVDA', name: 'NVIDIA Corporation', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'META', name: 'Meta Platforms Inc.', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'AMD', name: 'Advanced Micro Devices', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'AVGO', name: 'Broadcom Inc.', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'TSLA', name: 'Tesla Inc.', assetClass: 'US_STOCK', currency: 'USD' },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', assetClass: 'US_STOCK', currency: 'USD' },
  // CAC 40 / Europe
  { symbol: 'MC.PA', name: 'LVMH Moët Hennessy', assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'AI.PA', name: 'Air Liquide', assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'SU.PA', name: 'Schneider Electric', assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'AIR.PA', name: 'Airbus SE', assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'TTE.PA', name: 'TotalEnergies SE', assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'OR.PA', name: "L'Oréal S.A.", assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'SAN.PA', name: 'Sanofi', assetClass: 'EU_STOCK', currency: 'EUR' },
  { symbol: 'BNP.PA', name: 'BNP Paribas', assetClass: 'EU_STOCK', currency: 'EUR' },
  // Crypto (Binance live primary, Yahoo fallback)
  { symbol: 'BTC-USD', name: 'Bitcoin', assetClass: 'CRYPTO', currency: 'USD', binanceSymbol: 'BTCUSDT' },
  { symbol: 'ETH-USD', name: 'Ethereum', assetClass: 'CRYPTO', currency: 'USD', binanceSymbol: 'ETHUSDT' },
  { symbol: 'SOL-USD', name: 'Solana', assetClass: 'CRYPTO', currency: 'USD', binanceSymbol: 'SOLUSDT' },
  { symbol: 'BNB-USD', name: 'BNB', assetClass: 'CRYPTO', currency: 'USD', binanceSymbol: 'BNBUSDT' },
  { symbol: 'XRP-USD', name: 'XRP', assetClass: 'CRYPTO', currency: 'USD', binanceSymbol: 'XRPUSDT' },
];

export interface RawMarketAsset {
  spec: AssetSpec;
  price: number;
  changePct24h: number;
  volume24h: number;
  candles: Candle[];
  dataSource: DataSourceTag;
  finnhubSentimentScore?: number; // optional -1..1
  lastUpdated: number;
}

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
};

async function fetchJsonWithTimeout(url: string, timeoutMs = 6500): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromBinance(spec: AssetSpec): Promise<RawMarketAsset | null> {
  if (!spec.binanceSymbol) return null;
  try {
    const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(
      spec.binanceSymbol
    )}&interval=1d&limit=260`;
    const rows = await fetchJsonWithTimeout(url, 6000);
    if (!Array.isArray(rows) || rows.length < 30) return null;

    const candles: Candle[] = rows
      .map((r: any) => {
        const t = Number(r[0]);
        const open = Number(r[1]);
        const high = Number(r[2]);
        const low = Number(r[3]);
        const close = Number(r[4]);
        const volume = Number(r[5]);
        if (!Number.isFinite(close) || close <= 0) return null;
        return {
          time: t,
          date: new Date(t).toISOString().slice(0, 10),
          open,
          high,
          low,
          close,
          volume,
        };
      })
      .filter((c: Candle | null): c is Candle => c !== null);

    if (candles.length < 30) return null;
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    const changePct24h = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;

    return {
      spec,
      price: last.close,
      changePct24h,
      volume24h: last.volume * last.close,
      candles,
      dataSource: 'LIVE_BINANCE',
      lastUpdated: Date.now(),
    };
  } catch {
    return null;
  }
}

async function fetchFromYahoo(spec: AssetSpec): Promise<RawMarketAsset | null> {
  const endpoints = [
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(spec.symbol)}?range=1y&interval=1d`,
    `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(spec.symbol)}?range=1y&interval=1d`,
  ];

  for (const url of endpoints) {
    try {
      const data = await fetchJsonWithTimeout(url, 6500);
      const result = data?.chart?.result?.[0];
      if (!result) continue;

      const timestamps: number[] = result.timestamp || [];
      const quote = result.indicators?.quote?.[0];
      if (!quote || timestamps.length < 25) continue;

      const candles: Candle[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = quote.close?.[i];
        const open = quote.open?.[i] ?? close;
        const high = quote.high?.[i] ?? close;
        const low = quote.low?.[i] ?? close;
        const volume = quote.volume?.[i] ?? 0;
        if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) continue;
        const timeMs = timestamps[i] * 1000;
        candles.push({
          time: timeMs,
          date: new Date(timeMs).toISOString().slice(0, 10),
          open: typeof open === 'number' && Number.isFinite(open) ? open : close,
          high: typeof high === 'number' && Number.isFinite(high) ? high : close,
          low: typeof low === 'number' && Number.isFinite(low) ? low : close,
          close,
          volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : 0,
        });
      }

      if (candles.length < 25) continue;

      const meta = result.meta || {};
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2];
      const livePrice =
        typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
          ? meta.regularMarketPrice
          : last.close;
      const prevClose =
        typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0 && candles.length < 2
          ? meta.chartPreviousClose
          : prev.close;
      const changePct24h = prevClose > 0 ? ((livePrice - prevClose) / prevClose) * 100 : 0;

      // Update final bar close with live quote if market is open
      if (Math.abs(livePrice - last.close) / last.close < 0.25) {
        last.close = livePrice;
        last.high = Math.max(last.high, livePrice);
        last.low = Math.min(last.low, livePrice);
      }

      const resolvedSpec: AssetSpec = {
        ...spec,
        name: spec.name === spec.symbol && meta.shortName ? meta.shortName : spec.name,
        currency: meta.currency || spec.currency,
      };

      return {
        spec: resolvedSpec,
        price: livePrice,
        changePct24h,
        volume24h: last.volume,
        candles,
        dataSource: 'LIVE_YAHOO',
        lastUpdated: Date.now(),
      };
    } catch {
      // Try next mirror
    }
  }
  return null;
}

async function fetchFinnhubRecommendation(symbol: string, apiKey: string): Promise<number | undefined> {
  if (!apiKey || symbol.includes('.PA') || symbol.includes('-USD')) return undefined;
  try {
    const url = `https://finnhub.io/api/v1/stock/recommendation?symbol=${encodeURIComponent(
      symbol
    )}&token=${encodeURIComponent(apiKey)}`;
    const rows = await fetchJsonWithTimeout(url, 3500);
    if (!Array.isArray(rows) || rows.length === 0) return undefined;
    const r = rows[0];
    const total = (r.strongBuy || 0) + (r.buy || 0) + (r.hold || 0) + (r.sell || 0) + (r.strongSell || 0);
    if (total <= 0) return undefined;
    const weighted =
      ((r.strongBuy || 0) * 1 + (r.buy || 0) * 0.5 - (r.sell || 0) * 0.5 - (r.strongSell || 0) * 1) / total;
    return Math.max(-1, Math.min(1, weighted));
  } catch {
    return undefined;
  }
}

// Strict 100% Real Live Market Data — zero synthetic/demo candles ever generated!

export function buildAssetUniverse(customSymbols: string[]): AssetSpec[] {
  const map = new Map<string, AssetSpec>();
  for (const spec of DEFAULT_MARKET_UNIVERSE) {
    map.set(spec.symbol.toUpperCase(), spec);
  }
  for (const raw of customSymbols) {
    const sym = raw.trim().toUpperCase();
    if (!sym || map.has(sym)) continue;
    const isCrypto = sym.endsWith('-USD') || sym.endsWith('USDT');
    const isEu = sym.endsWith('.PA') || sym.endsWith('.DE') || sym.endsWith('.AS') || sym.endsWith('.MI');
    map.set(sym, {
      symbol: sym,
      name: sym,
      assetClass: isCrypto ? 'CRYPTO' : isEu ? 'EU_STOCK' : 'US_STOCK',
      currency: isEu ? 'EUR' : 'USD',
      binanceSymbol: sym.endsWith('USDT') ? sym : sym.endsWith('-USD') ? sym.replace('-USD', 'USDT') : undefined,
    });
  }
  return Array.from(map.values());
}

export async function fetchEurUsdRate(): Promise<number> {
  try {
    const data = await fetchJsonWithTimeout(
      'https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?range=5d&interval=1d',
      5000
    );
    const rate = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (typeof rate === 'number' && rate > 0.7 && rate < 1.6) {
      return Number(rate.toFixed(4));
    }
  } catch {
    // fallback below
  }
  return 1.08;
}

export async function fetchAllMarketAssets(
  customSymbols: string[],
  options?: { finnhubApiKey?: string; concurrency?: number }
): Promise<RawMarketAsset[]> {
  const universe = buildAssetUniverse(customSymbols);
  const concurrency = options?.concurrency ?? 6;
  const results: Array<RawMarketAsset | null> = new Array(universe.length).fill(null);
  let cursor = 0;

  async function worker() {
    while (cursor < universe.length) {
      const idx = cursor++;
      const spec = universe[idx];
      let asset: RawMarketAsset | null = null;

      if (spec.assetClass === 'CRYPTO' && spec.binanceSymbol) {
        asset = await fetchFromBinance(spec);
      }
      if (!asset) {
        asset = await fetchFromYahoo(spec);
      }
      if (!asset) {
        results[idx] = null;
        continue;
      }

      if (options?.finnhubApiKey) {
        asset.finnhubSentimentScore = await fetchFinnhubRecommendation(spec.symbol, options.finnhubApiKey);
      }

      results[idx] = asset;
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, universe.length) }, () => worker());
  await Promise.all(workers);
  return results.filter((a): a is RawMarketAsset => a !== null);
}
