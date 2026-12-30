export type ReliabilityGrade = 'A+' | 'A' | 'B+' | 'B' | 'C';

export type MarketAssetClass = 'US_STOCK' | 'EU_STOCK' | 'ETF' | 'CRYPTO';

export type MarketAction = 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL';

export type DataSourceTag =
  | 'LIVE_YAHOO'
  | 'LIVE_BINANCE'
  | 'LIVE_ALPACA'
  | 'LIVE_ESPN'
  | 'LIVE_ODDS_API'
  | 'CACHED'
  | 'SIMULATED_FALLBACK';

export interface Candle {
  time: number; // unix ms
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketSubModelScore {
  name: string;
  score: number; // 0..100
  signal: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
  detail: string;
}

export interface BacktestMetrics {
  trades: number;
  winRate: number; // 0..100
  profitFactor: number;
  totalReturnPct: number;
  expectancyPct: number;
  maxDrawdownPct: number;
}

export interface MarketIndicators {
  ema9: number;
  ema21: number;
  ema50: number;
  ema200: number;
  rsi14: number;
  macd: number;
  macdSignal: number;
  macdHist: number;
  bbUpper: number;
  bbMiddle: number;
  bbLower: number;
  bbPercentB: number;
  atr14: number;
  atrPct: number;
  adx14: number;
  zScore20: number;
  rvol: number;
  obvTrend: 'UP' | 'FLAT' | 'DOWN';
  hurstExponent: number;
  annualizedReturnPct: number;
  annualizedVolatilityPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  var95DailyPct: number;
  maxDrawdown1YPct: number;
  supportLevel: number;
  resistanceLevel: number;
  percentile52W: number;
}

export interface MarketRecommendation {
  symbol: string;
  name: string;
  assetClass: MarketAssetClass;
  currency: string;
  price: number;
  priceEur: number;
  changePct24h: number;
  volume24h: number;
  action: MarketAction;
  compositeScore: number; // 0..100
  winProbability: number; // Calibrated 0..100
  reliabilityScore: number; // 0..100
  reliabilityGrade: ReliabilityGrade;
  reliabilityReasons: string[];
  expectedReturn30dPct: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  riskRewardRatio: number;
  recommendedWeightPct: number;
  indicators: MarketIndicators;
  subModels: MarketSubModelScore[];
  backtest: BacktestMetrics;
  rationale: string[];
  riskWarnings: string[];
  candles: Candle[]; // recent 120 candles for charting
  dataSource: DataSourceTag;
  lastUpdated: number;
}

export interface MarketPackageAllocation {
  symbol: string;
  name: string;
  assetClass: MarketAssetClass;
  priceEur: number;
  weightPct: number;
  amountEur: number;
  winProbability: number;
  reliabilityGrade: ReliabilityGrade;
  stopLossPct: number;
  takeProfitPct: number;
}

export interface HorizonForecast {
  conservativeEur: number;
  medianEur: number;
  optimisticEur: number;
  medianGainPct: number;
}

export interface MarketPackageProposal {
  id: string;
  tier: 'DEFENSIF' | 'EQUILIBRE' | 'EUROPE_PEA' | 'TECH_IA' | 'DYNAMIQUE_CRYPTO' | 'OFFENSIF';
  title: string;
  subtitle: string;
  riskLabel: 'FAIBLE' | 'MODERE' | 'DYNAMIQUE' | 'ELEVE';
  budgetEur: number;
  cashReservePct: number;
  cashReserveEur: number;
  reliabilityGrade: ReliabilityGrade;
  reliabilityScore: number;
  profitProb1yPct: number;
  expectedAnnualReturnPct: number;
  expectedMaxDrawdownPct: number;
  est30d: HorizonForecast;
  est90d: HorizonForecast;
  est1y: HorizonForecast;
  allocations: MarketPackageAllocation[];
  strategySummary: string;
}

export interface UpdateStatusInfo {
  state: 'IDLE' | 'CHECKING' | 'AVAILABLE' | 'DOWNLOADING' | 'READY' | 'UP_TO_DATE' | 'ERROR';
  currentVersion: string;
  availableVersion?: string;
  downloadPercent?: number;
  message: string;
}

export type SportMarketCategory = 'VICTORY' | 'DOUBLE_CHANCE' | 'GOALS_TOTAL' | 'BTTS' | 'HANDICAP';

export type SportKey = 'FOOT' | 'BASKET' | 'NHL' | 'NFL' | 'TENNIS' | 'RUGBY';

export type BookmakerId =
  | 'ALL'
  | 'winamax_fr'
  | 'betclic_fr'
  | 'unibet_fr'
  | 'parionssport_fr'
  | 'pinnacle'
  | 'draftkings';

export interface BookmakerPerk {
  id: string;
  bookmakerId: BookmakerId;
  title: string;
  description: string;
  sports: SportKey[];
  markets: string[];
  minLegs?: number;
  earlyPayoutProbBoostPct?: number; // real probability uplift from early payout (e.g. +3.1% for Winamax 2-goal lead)
  comboBoostPct?: number;
  badge: string;
}

export interface BookmakerQuote {
  bookmakerId: BookmakerId;
  bookmakerName: string;
  odds: number;
  isLiveOdds: boolean;
  expectedValuePct: number;
  edgePct: number;
  perks: BookmakerPerk[];
  effectiveWinProbPct: number; // modelProb + earlyPayoutBoost
}

export interface BettingMarketPick {
  id: string;
  marketType: string; // e.g. '1X2', 'Double Chance', 'Moneyline', 'Over/Under 2.5', 'Handicap', 'BTTS'
  marketCategory: SportMarketCategory;
  selection: string; // e.g. 'Victoire PSG', 'Plus de 2.5 buts'
  bookmaker: string;
  bookmakerId: BookmakerId;
  bookmakerOdds: number;
  isLiveOdds: boolean;
  fairOdds: number;
  modelProbability: number; // 0..100
  impliedProbability: number; // devigged 0..100
  edgePct: number; // modelProb - impliedProb
  expectedValuePct: number; // (modelProb/100 * odds - 1) * 100
  isValueBet: boolean;
  reliabilityScore: number; // 0..100
  reliabilityGrade: ReliabilityGrade;
  kellyFractionPct: number; // recommended % of bankroll (fractional Kelly capped)
  recommendedStakeEur: number;
  rationale: string;
  bookmakerQuotes: BookmakerQuote[]; // Real odds per platform when available
  activePerks: BookmakerPerk[];
  earlyPayoutBoostPct: number;
}

export interface ScoreMatrixCell {
  homeGoals: number;
  awayGoals: number;
  probability: number; // 0..100
}

export interface SmartParlayLeg {
  fixtureId: string;
  pickId: string;
  sport: SportKey;
  league: string;
  matchLabel: string;
  startTime: string;
  status: 'UPCOMING' | 'LIVE' | 'FINISHED';
  marketType: string;
  marketCategory: SportMarketCategory;
  selection: string;
  bookmakerName: string;
  odds: number;
  modelProbability: number; // 0..100
  effectiveWinProbPct: number; // with early payout perk if applicable
  expectedValuePct: number;
  reliabilityGrade: ReliabilityGrade;
  isLiveOdds: boolean;
  rationale: string;
  perks: BookmakerPerk[];
}

export interface SmartParlayProposal {
  id: string;
  tier: 'SAFE' | 'BALANCED' | 'VALUE' | 'BOLD' | 'FOOT_ONLY' | 'US_SPORTS' | 'RUGBY_ONLY' | 'BOOSTER';
  title: string;
  subtitle: string;
  bookmakerFocus: BookmakerId;
  legs: SmartParlayLeg[];
  marketCategories: SportMarketCategory[];
  combinedOdds: number;
  plusValuePct: number; // e.g. @1.35 -> +35%, @2.20 -> +120%
  combinedWinProbPct: number;
  combinedLossProbPct: number;
  effectiveWinProbWithPerksPct: number;
  combinedEvPct: number;
  reliabilityGrade: ReliabilityGrade;
  reliabilityScore: number;
  recommendedStakePct: number;
  recommendedStakeEur: number;
  potentialPayoutEur: number;
  potentialProfitEur: number;
  comboBoostPct: number;
  activePerks: BookmakerPerk[];
  aiAdvice: string;
  riskNote: string;
}

export interface CustomParlayEvaluation {
  legsCount: number;
  combinedOdds: number;
  winProbPct: number;
  lossProbPct: number;
  effectiveWinProbPct: number;
  combinedEvPct: number;
  expectedValueEur: number;
  reliabilityGrade: ReliabilityGrade;
  reliabilityScore: number;
  verdict: 'EXCELLENT' | 'SOLIDE' | 'RISQUE' | 'DECONSEILLE';
  verdictLabel: string;
  aiSummary: string;
  reasonsFor: string[];
  reasonsAgainst: string[];
  weakestLeg?: { matchLabel: string; selection: string; modelProbability: number; odds: number; fixtureId: string };
  strongestLeg?: { matchLabel: string; selection: string; modelProbability: number; odds: number };
  dropWeakestImpact?: {
    newWinProbPct: number;
    gainWinProbPts: number;
    newCombinedOdds: number;
    fixtureIdToRemove: string;
  };
  recommendedStakePct: number;
  recommendedStakeEur: number;
  potentialPayoutEur: number;
  potentialProfitEur: number;
  maxLossEur: number;
  comboBoostPct: number;
  boostedPayoutEur: number;
  activePerks: BookmakerPerk[];
}

export interface SportFixtureAnalysis {
  id: string;
  sport: SportKey;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeRecord: string;
  awayRecord: string;
  homeElo: number;
  awayElo: number;
  startTime: string; // ISO
  status: 'UPCOMING' | 'LIVE' | 'FINISHED';
  statusDetail?: string;
  scoreDisplay?: string;
  venue?: string;
  surface?: string; // Tennis
  modelSummary: string;
  expectedHomeScore: number;
  expectedAwayScore: number;
  winProbHome: number; // 0..100
  drawProb?: number; // 0..100 for Foot / Rugby / NHL reg
  winProbAway: number; // 0..100
  bestPick: BettingMarketPick;
  allPicks: BettingMarketPick[];
  scoreMatrix?: ScoreMatrixCell[]; // Foot / NHL Poisson exact score matrix
  reliabilityScore: number;
  reliabilityGrade: ReliabilityGrade;
  reliabilityFactors: string[];
  riskWarnings: string[];
  dataSource: DataSourceTag;
  lastUpdated: number;
}

export type RiskProfile = 'PRUDENT' | 'EQUILIBRE' | 'DYNAMIQUE' | 'AGRESSIF';
export type GoalMode = 'BOURSE' | 'SPORT' | 'HYBRIDE';
export type FeasibilityVerdict = 'ATTEIGNABLE' | 'AMBITIEUX' | 'TRES_RISQUE' | 'IRREALISTE';

export interface GoalPlanInput {
  budgetEur: number;
  targetEur: number;
  horizonDays: number;
  riskProfile: RiskProfile;
  mode: GoalMode;
}

export interface PlannedAllocation {
  id: string;
  category: 'BOURSE' | 'SPORT' | 'CASH';
  label: string;
  symbolOrSport: string;
  weightPct: number;
  amountEur: number;
  estimatedWinProb: number;
  reliabilityGrade: ReliabilityGrade;
  stopLossPct?: number;
  takeProfitPct?: number;
  expectedReturnHorizonPct: number;
  rationale: string;
}

export interface MonteCarloStep {
  day: number;
  label: string;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  target: number;
}

export interface GoalPlanResult {
  input: GoalPlanInput;
  requiredGainPct: number;
  requiredAnnualizedCagrPct: number;
  probabilityToReachTarget: number; // 0..100
  probabilityOfLoss: number; // 0..100
  expectedMedianEndValue: number;
  expectedP90EndValue: number;
  expectedP10EndValue: number;
  expectedMaxDrawdownPct: number;
  verdict: FeasibilityVerdict;
  verdictTitle: string;
  verdictExplanation: string;
  recommendedHorizonDays: number;
  allocations: PlannedAllocation[];
  simulationCurve: MonteCarloStep[];
  actionSteps: string[];
  warnings: string[];
}

export type BrokerType = 'PAPER' | 'ALPACA_PAPER' | 'ALPACA_LIVE' | 'BINANCE_TESTNET' | 'BINANCE_LIVE' | 'IBKR_GATEWAY';

export interface AutoPilotConfig {
  hasCompletedOnboarding: boolean;
  preferredBookmaker: BookmakerId;
  favoriteSymbols: string[];
  favoriteFixtureIds: string[];
  enabled: boolean;
  killSwitchTriggered: boolean;
  broker: BrokerType;
  budgetEur: number;
  targetEur: number;
  horizonDays: number;
  riskProfile: RiskProfile;
  minReliabilityGrade: ReliabilityGrade;
  minWinProbability: number; // e.g. 58
  maxPositionPct: number; // e.g. 15
  maxOpenPositions: number; // e.g. 6
  maxDailyLossPct: number; // e.g. 3
  autoStopOnTargetReached: boolean;
  autoExecuteSportsPaper: boolean;
  sportsBankrollEur: number;
  sportsTargetEur: number;
  sportsMinEdgePct: number; // e.g. 3.5%
  sportsMaxStakePct: number; // e.g. 4%
  scanIntervalSeconds: number;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  name: string;
  assetClass: MarketAssetClass;
  broker: BrokerType;
  side: 'LONG';
  quantity: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit: number;
  openedAt: number;
  reliabilityGrade: ReliabilityGrade;
  winProbabilityAtEntry: number;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
}

export interface ClosedTrade {
  id: string;
  symbol: string;
  broker: BrokerType;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  pnlEur: number;
  pnlPct: number;
  reason: 'TAKE_PROFIT' | 'STOP_LOSS' | 'TARGET_REACHED' | 'MANUAL_CLOSE' | 'KILL_SWITCH' | 'SIGNAL_EXIT';
  openedAt: number;
  closedAt: number;
  reliabilityGrade: ReliabilityGrade;
  predictedWinProb: number;
}

export interface TrackedSportsBet {
  id: string;
  fixtureId: string;
  sport: SportKey;
  league: string;
  matchLabel: string;
  marketType: string;
  selection: string;
  bookmaker: string;
  odds: number;
  stakeEur: number;
  modelProbability: number;
  expectedValuePct: number;
  reliabilityGrade: ReliabilityGrade;
  status: 'PENDING' | 'WON' | 'LOST' | 'VOID';
  pnlEur: number;
  placedAt: number;
  settledAt?: number;
  autoPlaced: boolean;
}

export interface ExecutionLogEntry {
  id: string;
  timestamp: number;
  category: 'AUTOPILOT' | 'TRADE' | 'SPORT_BET' | 'GUARDRAIL' | 'SCAN' | 'BROKER' | 'SYSTEM';
  severity: 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR';
  message: string;
}

export interface EquityPoint {
  timestamp: number;
  label: string;
  marketEquityEur: number;
  sportsBankrollEur: number;
  totalEquityEur: number;
}

export interface VaultStatus {
  encryptionAvailable: boolean;
  alpacaPaperConfigured: boolean;
  alpacaLiveConfigured: boolean;
  binanceTestnetConfigured: boolean;
  binanceLiveConfigured: boolean;
  ibkrGatewayUrl: string;
  oddsApiConfigured: boolean;
  finnhubConfigured: boolean;
  openBankingConfigured: boolean;
  linkedBankLabel: string;
  linkedBankIbanMask: string;
  linkedBankReserveEur: number;
  betfairConfigured: boolean;
  webhookUrlConfigured: boolean;
}

export interface VaultCredentialsInput {
  alpacaPaperKey?: string;
  alpacaPaperSecret?: string;
  alpacaLiveKey?: string;
  alpacaLiveSecret?: string;
  binanceTestnetKey?: string;
  binanceTestnetSecret?: string;
  binanceLiveKey?: string;
  binanceLiveSecret?: string;
  ibkrGatewayUrl?: string;
  oddsApiKey?: string;
  finnhubApiKey?: string;
  openBankingProvider?: string;
  openBankingToken?: string;
  linkedBankLabel?: string;
  linkedBankIbanMask?: string;
  linkedBankReserveEur?: number;
  betfairAppKey?: string;
  betfairSessionToken?: string;
  webhookUrl?: string;
}

export interface BrokerTestResult {
  ok: boolean;
  broker: string;
  message: string;
  accountBalance?: number;
  currency?: string;
}

export type NewsDomain = 'BOURSE' | 'CRYPTO' | 'SPORT';

export type NewsCategory =
  | 'INJURY'
  | 'LINEUP'
  | 'CRASH_CEO'
  | 'EARNINGS_UP'
  | 'MACRO_MARKET'
  | 'SPORT_NEWS';

export type NewsImpact = 'POSITIVE' | 'NEGATIVE' | 'ALERT' | 'NEUTRAL';

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  imageUrl?: string;
  publishedAt: number;
  domain: NewsDomain;
  sport?: SportKey;
  category: NewsCategory;
  impact: NewsImpact;
  impactExplanation: string;
  relatedSymbols: string[];
  relatedTeams: string[];
  language: 'fr' | 'en';
}

export interface PlayerInjuryItem {
  id: string;
  sport: SportKey;
  league: string;
  team: string;
  playerName: string;
  position?: string;
  headshotUrl?: string;
  status: 'OUT' | 'DOUBTFUL' | 'QUESTIONABLE' | 'DAY_TO_DAY' | 'PROBABLE';
  statusLabelFr: string;
  detail: string;
  updatedAt: number;
  isPlayingSoon: boolean;
}

export interface NewsFeedSnapshot {
  items: NewsItem[];
  injuries: PlayerInjuryItem[];
  lastUpdated: number;
  sourcesActive: string[];
}

export interface AppSnapshot {
  appVersion: string;
  eurUsdRate: number;
  markets: MarketRecommendation[];
  marketPackages: MarketPackageProposal[];
  sports: SportFixtureAnalysis[];
  parlayProposals: SmartParlayProposal[];
  news: NewsFeedSnapshot;
  updateStatus: UpdateStatusInfo;
  watchlistCustomSymbols: string[];
  config: AutoPilotConfig;
  paperCashEur: number;
  positions: PaperPosition[];
  closedTrades: ClosedTrade[];
  sportsCashEur: number;
  sportsBets: TrackedSportsBet[];
  equityHistory: EquityPoint[];
  logs: ExecutionLogEntry[];
  vaultStatus: VaultStatus;
  isScanning: boolean;
  lastScanAt: number | null;
  nextScanAt: number | null;
  dailyStartEquityEur: number;
  targetReachedBanner: boolean;
}
