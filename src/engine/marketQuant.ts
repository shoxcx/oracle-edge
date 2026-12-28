import {
  BacktestMetrics,
  Candle,
  MarketAction,
  MarketIndicators,
  MarketRecommendation,
  MarketSubModelScore,
  ReliabilityGrade,
} from '../shared/types';
import { RawMarketAsset } from './marketData';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  let v = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - m;
    v += d * d;
  }
  return Math.sqrt(v / (arr.length - 1));
}

function computeEMAArray(values: number[], period: number): number[] {
  const out: number[] = new Array(values.length);
  if (values.length === 0) return out;
  const k = 2 / (period + 1);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

function computeRSIArray(closes: number[], period = 14): number[] {
  const out = new Array<number>(closes.length).fill(50);
  if (closes.length <= period) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function computeATRArray(candles: Candle[], period = 14): number[] {
  const n = candles.length;
  const tr = new Array<number>(n).fill(0);
  const atr = new Array<number>(n).fill(0);
  if (n === 0) return atr;
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < n; i++) {
    const h = candles[i].high;
    const l = candles[i].low;
    const pc = candles[i - 1].close;
    tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
  }
  if (n <= period) {
    const avg = mean(tr);
    return atr.fill(avg);
  }
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  atr[period - 1] = sum / period;
  for (let i = 0; i < period - 1; i++) atr[i] = atr[period - 1];
  for (let i = period; i < n; i++) {
    atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
  }
  return atr;
}

function computeADX(candles: Candle[], period = 14): number {
  const n = candles.length;
  if (n < period * 2 + 2) return 20;

  const plusDM: number[] = [0];
  const minusDM: number[] = [0];
  const tr: number[] = [candles[0].high - candles[0].low];

  for (let i = 1; i < n; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plusDM.push(up > down && up > 0 ? up : 0);
    minusDM.push(down > up && down > 0 ? down : 0);
    tr.push(
      Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close)
      )
    );
  }

  let smTR = 0;
  let smPlus = 0;
  let smMinus = 0;
  for (let i = 1; i <= period; i++) {
    smTR += tr[i];
    smPlus += plusDM[i];
    smMinus += minusDM[i];
  }

  const dxList: number[] = [];
  for (let i = period + 1; i < n; i++) {
    smTR = smTR - smTR / period + tr[i];
    smPlus = smPlus - smPlus / period + plusDM[i];
    smMinus = smMinus - smMinus / period + minusDM[i];
    const pdi = smTR > 0 ? (100 * smPlus) / smTR : 0;
    const mdi = smTR > 0 ? (100 * smMinus) / smTR : 0;
    const denom = pdi + mdi;
    dxList.push(denom > 0 ? (100 * Math.abs(pdi - mdi)) / denom : 0);
  }

  if (dxList.length < period) return mean(dxList);
  let adx = mean(dxList.slice(0, period));
  for (let i = period; i < dxList.length; i++) {
    adx = (adx * (period - 1) + dxList[i]) / period;
  }
  return clamp(adx, 0, 100);
}

// Rescaled Range (R/S) Hurst Exponent estimator on log-returns
function computeHurstExponent(logReturns: number[]): number {
  if (logReturns.length < 48) return 0.5;
  const lags = [8, 16, 32, 64].filter((l) => l <= Math.floor(logReturns.length / 2));
  if (lags.length < 2) return 0.5;

  const logN: number[] = [];
  const logRS: number[] = [];

  for (const lag of lags) {
    const chunks = Math.floor(logReturns.length / lag);
    let rsSum = 0;
    let validChunks = 0;
    for (let c = 0; c < chunks; c++) {
      const slice = logReturns.slice(c * lag, (c + 1) * lag);
      const m = mean(slice);
      const s = stdDev(slice);
      if (s <= 1e-9) continue;
      let cum = 0;
      let minC = 0;
      let maxC = 0;
      for (const r of slice) {
        cum += r - m;
        if (cum < minC) minC = cum;
        if (cum > maxC) maxC = cum;
      }
      const rs = (maxC - minC) / s;
      if (rs > 0) {
        rsSum += rs;
        validChunks++;
      }
    }
    if (validChunks > 0) {
      logN.push(Math.log(lag));
      logRS.push(Math.log(rsSum / validChunks));
    }
  }

  if (logN.length < 2) return 0.5;
  const mx = mean(logN);
  const my = mean(logRS);
  let num = 0;
  let den = 0;
  for (let i = 0; i < logN.length; i++) {
    num += (logN[i] - mx) * (logRS[i] - my);
    den += (logN[i] - mx) ** 2;
  }
  if (den <= 1e-9) return 0.5;
  return clamp(num / den, 0.2, 0.85);
}

// Causal single-bar multi-factor score (used both for live scoring AND walk-forward backtest)
interface BarSignalSnapshot {
  trendScore: number;
  momentumScore: number;
  reversionScore: number;
  volumeScore: number;
  compositeRaw: number;
}

function scoreBarAt(
  i: number,
  candles: Candle[],
  ema9: number[],
  ema21: number[],
  ema50: number[],
  ema200: number[],
  rsi: number[],
  macdHist: number[],
  closes: number[]
): BarSignalSnapshot {
  const price = closes[i];

  // 1. Trend sub-model (EMA stack + slope)
  let trendScore = 50;
  if (price > ema200[i]) trendScore += 14;
  else trendScore -= 14;
  if (ema50[i] > ema200[i]) trendScore += 12;
  else trendScore -= 12;
  if (ema21[i] > ema50[i]) trendScore += 10;
  else trendScore -= 10;
  if (ema9[i] > ema21[i]) trendScore += 8;
  else trendScore -= 8;
  if (i >= 5 && ema21[i] > ema21[i - 5]) trendScore += 6;
  else if (i >= 5) trendScore -= 6;
  trendScore = clamp(trendScore, 5, 95);

  // 2. Momentum sub-model (MACD histogram + RSI sweet-spot)
  let momentumScore = 50;
  const hist = macdHist[i];
  const prevHist = i > 0 ? macdHist[i - 1] : 0;
  if (hist > 0) momentumScore += 14;
  else momentumScore -= 14;
  if (hist > prevHist) momentumScore += 11;
  else momentumScore -= 11;

  const r = rsi[i];
  if (r >= 48 && r <= 68) momentumScore += 14; // Healthy bullish momentum zone
  else if (r >= 32 && r < 48) momentumScore += 2;
  else if (r < 32) momentumScore += 10; // Oversold rebound setup
  else if (r > 76) momentumScore -= 14; // Overextended
  else if (r > 68) momentumScore += 4;
  momentumScore = clamp(momentumScore, 5, 95);

  // 3. Mean Reversion & Bollinger Z-score sub-model
  const win = Math.min(20, i + 1);
  const windowCloses = closes.slice(i - win + 1, i + 1);
  const sma20 = mean(windowCloses);
  const sd20 = stdDev(windowCloses) || price * 0.01;
  const z = (price - sma20) / sd20;

  let reversionScore = 50;
  if (z < -1.8) reversionScore = 82; // Deeply oversold relative to 20d mean
  else if (z < -0.9) reversionScore = 68;
  else if (z <= 0.8) reversionScore = 58; // Fair value pullback
  else if (z <= 1.8) reversionScore = 44;
  else reversionScore = 24; // Statistically overbought

  // Blend trend alignment into reversion so we don't catch falling knives blindly
  if (price < ema200[i] && z < -1.5) reversionScore -= 12;
  reversionScore = clamp(reversionScore, 5, 95);

  // 4. Volume & Institutional Flow sub-model
  let volumeScore = 50;
  const volWin = Math.min(20, i + 1);
  let volSum = 0;
  for (let k = i - volWin + 1; k <= i; k++) volSum += candles[k].volume;
  const avgVol = volSum / volWin;
  const rvol = avgVol > 0 ? candles[i].volume / avgVol : 1;
  const dayUp = i > 0 ? closes[i] >= closes[i - 1] : true;

  if (dayUp && rvol > 1.25) volumeScore += 22;
  else if (dayUp && rvol > 0.9) volumeScore += 8;
  else if (!dayUp && rvol > 1.35) volumeScore -= 22;
  else if (!dayUp) volumeScore -= 6;

  // Short-term OBV 10-day directional pressure
  if (i >= 10) {
    let obvDelta = 0;
    for (let k = i - 9; k <= i; k++) {
      obvDelta += closes[k] >= closes[k - 1] ? candles[k].volume : -candles[k].volume;
    }
    if (obvDelta > 0) volumeScore += 12;
    else if (obvDelta < 0) volumeScore -= 12;
  }
  volumeScore = clamp(volumeScore, 5, 95);

  const compositeRaw =
    trendScore * 0.34 + momentumScore * 0.28 + reversionScore * 0.18 + volumeScore * 0.2;

  return { trendScore, momentumScore, reversionScore, volumeScore, compositeRaw };
}

// Strict causal Walk-Forward Backtest (zero look-ahead)
function runWalkForwardBacktest(
  candles: Candle[],
  ema9: number[],
  ema21: number[],
  ema50: number[],
  ema200: number[],
  rsi: number[],
  macdHist: number[],
  atr: number[],
  closes: number[]
): BacktestMetrics {
  const n = candles.length;
  if (n < 70) {
    return {
      trades: 0,
      winRate: 50,
      profitFactor: 1.0,
      totalReturnPct: 0,
      expectancyPct: 0,
      maxDrawdownPct: 0,
    };
  }

  let inPosition = false;
  let entryPrice = 0;
  let stopLoss = 0;
  let takeProfit = 0;
  let barsHeld = 0;

  let wins = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let equity = 1.0;
  let peakEquity = 1.0;
  let maxDD = 0;
  const tradeReturns: number[] = [];

  for (let i = 55; i < n - 1; i++) {
    const bar = candles[i];

    if (inPosition) {
      barsHeld++;
      let exitPrice: number | null = null;
      if (bar.low <= stopLoss) {
        exitPrice = stopLoss;
      } else if (bar.high >= takeProfit) {
        exitPrice = takeProfit;
      } else if (barsHeld >= 22) {
        exitPrice = bar.close;
      } else {
        const snap = scoreBarAt(i, candles, ema9, ema21, ema50, ema200, rsi, macdHist, closes);
        if (snap.compositeRaw < 40) {
          exitPrice = bar.close;
        }
      }

      if (exitPrice !== null) {
        // Model realistic 0.10% round-trip slippage + fees
        const ret = (exitPrice - entryPrice) / entryPrice - 0.001;
        tradeReturns.push(ret);
        if (ret > 0) {
          wins++;
          grossProfit += ret;
        } else {
          grossLoss += Math.abs(ret);
        }
        equity *= 1 + ret;
        if (equity > peakEquity) peakEquity = equity;
        const dd = (peakEquity - equity) / peakEquity;
        if (dd > maxDD) maxDD = dd;
        inPosition = false;
      }
    } else {
      const snap = scoreBarAt(i, candles, ema9, ema21, ema50, ema200, rsi, macdHist, closes);
      if (snap.compositeRaw >= 62 && atr[i] > 0) {
        // Enter on next bar open (strict causal execution)
        entryPrice = candles[i + 1].open;
        const risk = Math.max(atr[i] * 1.6, entryPrice * 0.015);
        stopLoss = entryPrice - risk;
        takeProfit = entryPrice + risk * 2.1;
        barsHeld = 0;
        inPosition = true;
      }
    }
  }

  const trades = tradeReturns.length;
  if (trades === 0) {
    return {
      trades: 0,
      winRate: 50,
      profitFactor: 1.0,
      totalReturnPct: 0,
      expectancyPct: 0,
      maxDrawdownPct: 0,
    };
  }

  const winRate = (wins / trades) * 100;
  const profitFactor = grossLoss > 1e-6 ? Math.min(5, grossProfit / grossLoss) : grossProfit > 0 ? 3.5 : 1.0;
  const totalReturnPct = (equity - 1) * 100;
  const expectancyPct = mean(tradeReturns) * 100;

  return {
    trades,
    winRate: Number(winRate.toFixed(1)),
    profitFactor: Number(profitFactor.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(1)),
    expectancyPct: Number(expectancyPct.toFixed(2)),
    maxDrawdownPct: Number((maxDD * 100).toFixed(1)),
  };
}

export function gradeFromScore(score: number): ReliabilityGrade {
  if (score >= 86) return 'A+';
  if (score >= 76) return 'A';
  if (score >= 66) return 'B+';
  if (score >= 55) return 'B';
  return 'C';
}

export function analyzeMarketAsset(raw: RawMarketAsset, eurUsdRate = 1.08): MarketRecommendation {
  const { candles, spec } = raw;
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  const price = raw.price;

  const ema9Arr = computeEMAArray(closes, 9);
  const ema21Arr = computeEMAArray(closes, 21);
  const ema50Arr = computeEMAArray(closes, 50);
  const ema200Arr = computeEMAArray(closes, Math.min(200, Math.max(50, n - 5)));

  const ema12Arr = computeEMAArray(closes, 12);
  const ema26Arr = computeEMAArray(closes, 26);
  const macdLine = ema12Arr.map((v, idx) => v - ema26Arr[idx]);
  const macdSignalArr = computeEMAArray(macdLine, 9);
  const macdHistArr = macdLine.map((v, idx) => v - macdSignalArr[idx]);

  const rsiArr = computeRSIArray(closes, 14);
  const atrArr = computeATRArray(candles, 14);
  const adx14 = computeADX(candles, 14);

  const lastIdx = n - 1;
  const ema9 = ema9Arr[lastIdx];
  const ema21 = ema21Arr[lastIdx];
  const ema50 = ema50Arr[lastIdx];
  const ema200 = ema200Arr[lastIdx];
  const rsi14 = rsiArr[lastIdx];
  const macd = macdLine[lastIdx];
  const macdSignal = macdSignalArr[lastIdx];
  const macdHist = macdHistArr[lastIdx];
  const atr14 = atrArr[lastIdx] || price * 0.02;
  const atrPct = (atr14 / price) * 100;

  // Bollinger Bands (20, 2)
  const bbSlice = closes.slice(Math.max(0, n - 20));
  const bbMiddle = mean(bbSlice);
  const bbSd = stdDev(bbSlice) || price * 0.01;
  const bbUpper = bbMiddle + 2 * bbSd;
  const bbLower = bbMiddle - 2 * bbSd;
  const bbPercentB = bbUpper > bbLower ? (price - bbLower) / (bbUpper - bbLower) : 0.5;
  const zScore20 = (price - bbMiddle) / bbSd;

  // Volume & OBV
  const vol20 = mean(candles.slice(Math.max(0, n - 20)).map((c) => c.volume));
  const rvol = vol20 > 0 ? candles[lastIdx].volume / vol20 : 1;
  let obvDelta15 = 0;
  for (let i = Math.max(1, n - 15); i < n; i++) {
    obvDelta15 += closes[i] >= closes[i - 1] ? candles[i].volume : -candles[i].volume;
  }
  const obvTrend: 'UP' | 'FLAT' | 'DOWN' =
    obvDelta15 > vol20 * 0.8 ? 'UP' : obvDelta15 < -vol20 * 0.8 ? 'DOWN' : 'FLAT';

  // Daily log returns & statistical risk metrics
  const logReturns: number[] = [];
  for (let i = 1; i < n; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) {
      logReturns.push(Math.log(closes[i] / closes[i - 1]));
    }
  }
  const tradingDaysPerYear = spec.assetClass === 'CRYPTO' ? 365 : 252;
  const meanDaily = mean(logReturns);
  const volDaily = stdDev(logReturns) || 0.015;
  const annualizedReturnPct = (Math.exp(meanDaily * tradingDaysPerYear) - 1) * 100;
  const annualizedVolatilityPct = volDaily * Math.sqrt(tradingDaysPerYear) * 100;

  const rfAnnual = 0.035;
  const sharpeRatio =
    annualizedVolatilityPct > 0.1
      ? (annualizedReturnPct / 100 - rfAnnual) / (annualizedVolatilityPct / 100)
      : 0;

  const downsideRets = logReturns.filter((r) => r < 0);
  const downsideDev = (stdDev(downsideRets) || volDaily) * Math.sqrt(tradingDaysPerYear);
  const sortinoRatio = downsideDev > 0.01 ? (annualizedReturnPct / 100 - rfAnnual) / downsideDev : 0;

  // Historical Max Drawdown 1Y & 95% daily VaR
  let peak = closes[0];
  let maxDrawdown = 0;
  for (const c of closes) {
    if (c > peak) peak = c;
    const dd = (peak - c) / peak;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }
  const sortedRets = [...logReturns].sort((a, b) => a - b);
  const varIdx = Math.max(0, Math.floor(sortedRets.length * 0.05));
  const var95DailyPct = Math.abs((sortedRets[varIdx] ?? -volDaily * 1.65) * 100);
  const hurstExponent = computeHurstExponent(logReturns);

  // Support / Resistance & 52w Percentile
  const recent60 = candles.slice(Math.max(0, n - 60));
  const supportLevel = Math.min(...recent60.map((c) => c.low));
  const resistanceLevel = Math.max(...recent60.map((c) => c.high));
  const min52 = Math.min(...candles.map((c) => c.low));
  const max52 = Math.max(...candles.map((c) => c.high));
  const percentile52W = max52 > min52 ? ((price - min52) / (max52 - min52)) * 100 : 50;

  // Walk-forward backtest
  const backtest = runWalkForwardBacktest(
    candles,
    ema9Arr,
    ema21Arr,
    ema50Arr,
    ema200Arr,
    rsiArr,
    macdHistArr,
    atrArr,
    closes
  );

  // Compute current bar's 4 technical sub-models + 5th Quality/Backtest sub-model
  const barSnap = scoreBarAt(
    lastIdx,
    candles,
    ema9Arr,
    ema21Arr,
    ema50Arr,
    ema200Arr,
    rsiArr,
    macdHistArr,
    closes
  );

  let qualityScore = 50;
  qualityScore += clamp(sharpeRatio * 14, -18, 22);
  qualityScore += clamp((backtest.profitFactor - 1) * 18, -15, 22);
  if (backtest.trades >= 4 && backtest.winRate >= 55) qualityScore += 8;
  if (maxDrawdown > 0.35) qualityScore -= 10;
  if (raw.finnhubSentimentScore !== undefined) {
    qualityScore += raw.finnhubSentimentScore * 12;
  }
  qualityScore = clamp(qualityScore, 10, 95);

  // Adjust trend score using ADX & Hurst persistence
  let adjustedTrendScore = barSnap.trendScore;
  if (adx14 >= 24 && hurstExponent >= 0.53) {
    adjustedTrendScore =
      adjustedTrendScore >= 50
        ? clamp(adjustedTrendScore + 7, 5, 96)
        : clamp(adjustedTrendScore - 7, 4, 95);
  }

  const subModels: MarketSubModelScore[] = [
    {
      name: 'Tendance & Régime (EMA/ADX/Hurst)',
      score: Math.round(adjustedTrendScore),
      signal: adjustedTrendScore >= 60 ? 'BULLISH' : adjustedTrendScore <= 40 ? 'BEARISH' : 'NEUTRAL',
      detail: `Prix ${price > ema200 ? '>' : '<'} EMA200, ADX ${adx14.toFixed(1)}, Hurst ${hurstExponent.toFixed(2)}`,
    },
    {
      name: 'Momentum (MACD & RSI)',
      score: Math.round(barSnap.momentumScore),
      signal: barSnap.momentumScore >= 60 ? 'BULLISH' : barSnap.momentumScore <= 40 ? 'BEARISH' : 'NEUTRAL',
      detail: `RSI(14) ${rsi14.toFixed(1)}, MACD Hist ${macdHist >= 0 ? '+' : ''}${macdHist.toFixed(3)}`,
    },
    {
      name: 'Mean Reversion & Structure',
      score: Math.round(barSnap.reversionScore),
      signal: barSnap.reversionScore >= 60 ? 'BULLISH' : barSnap.reversionScore <= 40 ? 'BEARISH' : 'NEUTRAL',
      detail: `Z-Score ${zScore20.toFixed(2)}σ, Bollinger %B ${(bbPercentB * 100).toFixed(0)}%`,
    },
    {
      name: 'Flux Institutionnels & Volume',
      score: Math.round(barSnap.volumeScore),
      signal: barSnap.volumeScore >= 60 ? 'BULLISH' : barSnap.volumeScore <= 40 ? 'BEARISH' : 'NEUTRAL',
      detail: `RVOL ${rvol.toFixed(2)}x, OBV ${obvTrend === 'UP' ? 'Accumulation' : obvTrend === 'DOWN' ? 'Distribution' : 'Neutre'}`,
    },
    {
      name: 'Qualité Risque & Backtest 1A',
      score: Math.round(qualityScore),
      signal: qualityScore >= 60 ? 'BULLISH' : qualityScore <= 40 ? 'BEARISH' : 'NEUTRAL',
      detail: `Sharpe ${sharpeRatio.toFixed(2)}, PF ${backtest.profitFactor.toFixed(2)} (${backtest.trades} trades)`,
    },
  ];

  const compositeScore = Math.round(
    adjustedTrendScore * 0.28 +
      barSnap.momentumScore * 0.22 +
      barSnap.reversionScore * 0.14 +
      barSnap.volumeScore * 0.14 +
      qualityScore * 0.22
  );

  let action: MarketAction = 'HOLD';
  if (compositeScore >= 74) action = 'STRONG_BUY';
  else if (compositeScore >= 61) action = 'BUY';
  else if (compositeScore <= 28) action = 'STRONG_SELL';
  else if (compositeScore <= 40) action = 'SELL';

  // Bayesian-shrunk calibrated success probability (honest financial realism: 38%..76%)
  const priorTrades = 12;
  const priorRate = 0.5;
  const shrunkBacktestProb =
    backtest.trades > 0
      ? (backtest.winRate / 100 * backtest.trades + priorRate * priorTrades) / (backtest.trades + priorTrades)
      : priorRate;

  const directionalStrength = Math.abs(compositeScore - 50) / 50; // 0..1
  const signalProb = 0.5 + directionalStrength * 0.22; // up to 72% from signal alone
  const blendedProb =
    action === 'BUY' || action === 'STRONG_BUY'
      ? signalProb * 0.62 + shrunkBacktestProb * 0.38
      : action === 'SELL' || action === 'STRONG_SELL'
        ? signalProb * 0.72 + 0.5 * 0.28
        : 0.5;

  const winProbability = Number(clamp(blendedProb * 100, 38, 76).toFixed(1));

  // Reliability Score (measures confidence in the analysis itself, NOT raw bullishness)
  const subScores = subModels.map((m) => m.score);
  const modelSpread = stdDev(subScores);
  const consensusPts = clamp(25 - modelSpread * 0.65, 5, 25);
  const dataPts = raw.dataSource === 'SIMULATED_FALLBACK' ? 4 : 25;
  const depthPts = n >= 200 ? 15 : n >= 120 ? 11 : 6;
  const backtestPts =
    backtest.trades >= 6 && backtest.profitFactor >= 1.35
      ? 20
      : backtest.trades >= 3 && backtest.profitFactor >= 1.05
        ? 14
        : 8;
  const regimePts =
    adx14 >= 22 && annualizedVolatilityPct < 65
      ? 15
      : adx14 >= 16 && annualizedVolatilityPct < 85
        ? 11
        : 6;

  let reliabilityScore = Math.round(clamp(dataPts + depthPts + consensusPts + backtestPts + regimePts, 20, 96));
  if (raw.dataSource === 'SIMULATED_FALLBACK') {
    reliabilityScore = Math.min(reliabilityScore, 48);
  }
  const reliabilityGrade = gradeFromScore(reliabilityScore);

  const reliabilityReasons: string[] = [
    raw.dataSource === 'SIMULATED_FALLBACK'
      ? 'Flux hors-ligne (données simulées — fiabilité plafonnée à C)'
      : `Flux temps réel vérifié (${raw.dataSource === 'LIVE_BINANCE' ? 'Binance API' : 'Yahoo Finance'}) sur ${n} séances`,
    `Consensus inter-modèles : écart-type ${modelSpread.toFixed(1)} pts (${modelSpread < 12 ? 'fort accord' : modelSpread < 19 ? 'accord modéré' : 'signaux divergents'})`,
    `Backtest Walk-Forward 1 an : ${backtest.trades} signaux, Profit Factor ${backtest.profitFactor.toFixed(2)}, Win Rate ${backtest.winRate.toFixed(1)}%`,
    `Régime de marché : ADX ${adx14.toFixed(1)} (${adx14 >= 22 ? 'tendance structurée' : 'marché latéral'}), Volatilité annuelle ${annualizedVolatilityPct.toFixed(1)}%`,
  ];

  // ATR-based Risk Management (Entry, SL, TP1, TP2)
  const stopDist = Math.max(atr14 * 1.8, price * 0.02);
  const isBearish = action === 'SELL' || action === 'STRONG_SELL';
  const stopLoss = Number((isBearish ? price + stopDist : Math.max(0.01, price - stopDist)).toFixed(price > 50 ? 2 : 4));
  const takeProfit1 = Number((isBearish ? Math.max(0.01, price - stopDist * 1.6) : price + stopDist * 1.6).toFixed(price > 50 ? 2 : 4));
  const takeProfit2 = Number((isBearish ? Math.max(0.01, price - stopDist * 2.8) : price + stopDist * 2.8).toFixed(price > 50 ? 2 : 4));
  const riskRewardRatio = Number(((Math.abs(takeProfit2 - price)) / Math.max(1e-6, Math.abs(price - stopLoss))).toFixed(2));

  // Volatility-adjusted recommended weight (inverse vol scaled by score & reliability)
  const volPenalty = clamp(25 / Math.max(12, annualizedVolatilityPct), 0.35, 1.4);
  const rawWeight =
    action === 'STRONG_BUY'
      ? 14 * volPenalty
      : action === 'BUY'
        ? 9 * volPenalty
        : action === 'HOLD'
          ? 3 * volPenalty
          : 0;
  const recommendedWeightPct = Number(clamp(rawWeight * (reliabilityScore / 80), 0, 20).toFixed(1));

  // Expected 30-day return (conservatively shrunk)
  const monthlyHistDrift = (annualizedReturnPct / 12) * 0.35;
  const signalDrift = ((compositeScore - 50) / 50) * (annualizedVolatilityPct / Math.sqrt(12)) * 0.45;
  const expectedReturn30dPct = Number(clamp(monthlyHistDrift + signalDrift, -18, 18).toFixed(2));

  // Detailed French Rationale
  const rationale: string[] = [];
  if (price > ema200 && ema50 > ema200) {
    rationale.push(`Structure haussière de fond : cours au-dessus de l'EMA200 (${ema200.toFixed(2)}) avec Golden Cross EMA50/200.`);
  } else if (price < ema200) {
    rationale.push(`Cours sous sa moyenne long terme EMA200 (${ema200.toFixed(2)}) : prudence sur la tendance primaire.`);
  }
  if (macdHist > 0 && rsi14 >= 48 && rsi14 <= 68) {
    rationale.push(`Momentum sain confirmé : MACD positif et RSI(14) à ${rsi14.toFixed(1)} (sans surachat extrême).`);
  } else if (rsi14 < 34) {
    rationale.push(`Zone de survente statistique : RSI(14) à ${rsi14.toFixed(1)} et Z-Score ${zScore20.toFixed(2)}σ.`);
  } else if (rsi14 > 73) {
    rationale.push(`Tension court terme : RSI(14) élevé à ${rsi14.toFixed(1)}, risque de respiration technique.`);
  }
  if (obvTrend === 'UP' && rvol >= 1.1) {
    rationale.push(`Volumes acheteurs en soutien : OBV en accumulation et volume relatif ${rvol.toFixed(2)}x la moyenne 20j.`);
  }
  if (backtest.trades >= 3) {
    rationale.push(
      `Validation historique (1 an sans biais futur) : ${backtest.winRate.toFixed(1)}% de trades gagnants, Profit Factor ${backtest.profitFactor.toFixed(2)}, rendement stratégie ${backtest.totalReturnPct >= 0 ? '+' : ''}${backtest.totalReturnPct.toFixed(1)}%.`
    );
  }
  if (raw.finnhubSentimentScore !== undefined) {
    rationale.push(
      `Consensus analystes Finnhub intégré : score ${(raw.finnhubSentimentScore * 100).toFixed(0)}/100.`
    );
  }

  const riskWarnings: string[] = [];
  if (annualizedVolatilityPct > 55) {
    riskWarnings.push(`Volatilité élevée (${annualizedVolatilityPct.toFixed(1)}%/an) : taille de position réduite automatiquement.`);
  }
  if (maxDrawdown > 0.3) {
    riskWarnings.push(`Drawdown maximal 12 mois important (-${(maxDrawdown * 100).toFixed(1)}%) : Stop-Loss ATR obligatoire.`);
  }
  if (adx14 < 17) {
    riskWarnings.push(`Marché sans tendance claire (ADX ${adx14.toFixed(1)}) : risque de faux signaux plus élevé.`);
  }
  if (raw.dataSource === 'SIMULATED_FALLBACK') {
    riskWarnings.push(`Mode hors-ligne actif : vérifiez votre connexion Internet pour récupérer les cotations réelles.`);
  }

  const indicators: MarketIndicators = {
    ema9: Number(ema9.toFixed(2)),
    ema21: Number(ema21.toFixed(2)),
    ema50: Number(ema50.toFixed(2)),
    ema200: Number(ema200.toFixed(2)),
    rsi14: Number(rsi14.toFixed(1)),
    macd: Number(macd.toFixed(4)),
    macdSignal: Number(macdSignal.toFixed(4)),
    macdHist: Number(macdHist.toFixed(4)),
    bbUpper: Number(bbUpper.toFixed(2)),
    bbMiddle: Number(bbMiddle.toFixed(2)),
    bbLower: Number(bbLower.toFixed(2)),
    bbPercentB: Number(bbPercentB.toFixed(2)),
    atr14: Number(atr14.toFixed(3)),
    atrPct: Number(atrPct.toFixed(2)),
    adx14: Number(adx14.toFixed(1)),
    zScore20: Number(zScore20.toFixed(2)),
    rvol: Number(rvol.toFixed(2)),
    obvTrend,
    hurstExponent: Number(hurstExponent.toFixed(2)),
    annualizedReturnPct: Number(annualizedReturnPct.toFixed(1)),
    annualizedVolatilityPct: Number(annualizedVolatilityPct.toFixed(1)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
    sortinoRatio: Number(sortinoRatio.toFixed(2)),
    var95DailyPct: Number(var95DailyPct.toFixed(2)),
    maxDrawdown1YPct: Number((maxDrawdown * 100).toFixed(1)),
    supportLevel: Number(supportLevel.toFixed(2)),
    resistanceLevel: Number(resistanceLevel.toFixed(2)),
    percentile52W: Number(percentile52W.toFixed(1)),
  };

  const nativePrice = Number(price.toFixed(price > 50 ? 2 : 4));
  const priceEur =
    spec.currency === 'EUR'
      ? nativePrice
      : Number((nativePrice / Math.max(0.5, eurUsdRate)).toFixed(nativePrice > 50 ? 2 : 4));

  return {
    symbol: spec.symbol,
    name: spec.name,
    assetClass: spec.assetClass,
    currency: spec.currency,
    price: nativePrice,
    priceEur,
    changePct24h: Number(raw.changePct24h.toFixed(2)),
    volume24h: Math.round(raw.volume24h),
    action,
    compositeScore,
    winProbability,
    reliabilityScore,
    reliabilityGrade,
    reliabilityReasons,
    expectedReturn30dPct,
    entryPrice: Number(price.toFixed(price > 50 ? 2 : 4)),
    stopLoss,
    takeProfit1,
    takeProfit2,
    riskRewardRatio,
    recommendedWeightPct,
    indicators,
    subModels,
    backtest,
    rationale,
    riskWarnings,
    candles: candles.slice(-110),
    dataSource: raw.dataSource,
    lastUpdated: raw.lastUpdated,
  };
}
