import {
  ColorType,
  type ChartOptions,
  type DeepPartial,
  type HistogramData,
  type IChartApi,
  type LineData,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts';

/* =========================================================
   TYPES
   ========================================================= */

export type Tab = 'marches' | 'graphique' | 'portefeuille' | 'ordres';
export type Period = '5min' | '15min' | '1h' | '1day' | '1week' | '1month';
export type Side = 'ACHAT' | 'VENTE';
export type OrderType = 'MARCHÉ' | 'LIMITE' | 'STOP' | 'STOP-LIMITE';
export type OrderStatus = 'EN ATTENTE' | 'EXÉCUTÉ' | 'REJETÉ' | 'ANNULÉ';
export type LevelType = 'SUPPORT' | 'RÉSISTANCE';
export type SortKey = 'symbol' | 'name' | 'price' | 'change' | 'volume';

export type Asset = { symbol: string; name: string; sector: string };

export type Candle = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type ApiCandle = {
  time?: string | number;
  timestamp?: string | number;
  t?: string | number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  o?: number;
  h?: number;
  l?: number;
  c?: number;
  v?: number;
};

export type QuoteSnapshot = {
  last: number;
  changePct: number | null;
  open: number;
  high: number;
  low: number;
  previousClose: number | null;
  volume: number;
  updatedAt: string;
  fetchedAt: number;
};

/** quantity > 0 : position longue, quantity < 0 : position vendeuse (short). */
export type Position = {
  symbol: string;
  name: string;
  quantity: number;
  averagePriceUSD: number;
  averagePriceEUR: number;
  lastPriceUSD: number;
  marginEUR: number;
  leverage: number;
  openedAt: number;
  financedAt: number;
  stopLoss?: number;
  takeProfit?: number;
  /** Stop suiveur, en % : le stop suit le plus haut (long) ou le plus bas (short). */
  trailingPct?: number;
  extremePrice?: number;
};

export type Order = {
  id: number;
  symbol: string;
  name: string;
  side: Side;
  type: OrderType;
  quantity: number;
  leverage: number;
  triggerPrice?: number;
  limitPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  trailingPct?: number;
  stopTriggered: boolean;
  executionPrice?: number;
  feeEUR?: number;
  status: OrderStatus;
  note?: string;
  createdAt: string;
};

export type ClosedTrade = {
  id: number;
  symbol: string;
  name: string;
  direction: 'LONG' | 'SHORT';
  quantity: number;
  entryUSD: number;
  exitUSD: number;
  pnlEUR: number;
  feesEUR: number;
  openedAt: number;
  closedAt: number;
  reason: string;
};

export type Portfolio = {
  cashEUR: number;
  realizedPnL: number;
  feesPaidEUR: number;
  positions: Position[];
  orders: Order[];
  trades: ClosedTrade[];
};

export type PriceLevel = { id: number; type: LevelType; price: number };
export type EquityPoint = { t: number; v: number };
export type Settings = { afterHours: boolean };

export type Notice = { kind: 'info' | 'success' | 'error'; text: string };
export type Toast = Notice & { id: number };
export type ServerNotice = Notice & { id: number; t: number };

export type Session = { pseudo: string; pin: string };

export type AccountState = {
  pseudo: string;
  createdAt: number;
  pinProtected: boolean;
  portfolio: Portfolio;
  favorites: string[];
  levels: Record<string, PriceLevel[]>;
  usdEur: string;
  settings: Settings;
  equity: EquityPoint[];
  notices: ServerNotice[];
  serverTime: number;
  market: { open: boolean; label: string };
  mode: 'delayed' | 'iex' | 'realtime';
  delayMinutes: number;
};

export type LinePoint = LineData<Time> | WhitespaceData<Time>;
export type HistPoint = HistogramData<Time> | WhitespaceData<Time>;

/* =========================================================
   INSTRUMENTS
   ========================================================= */

const RAW_ASSETS: [string, string, string][] = [
  ['AAPL', 'Apple', 'Technologie'],
  ['MSFT', 'Microsoft', 'Technologie'],
  ['NVDA', 'NVIDIA', 'Semi-conducteurs'],
  ['AMZN', 'Amazon', 'Distribution'],
  ['GOOGL', 'Alphabet', 'Technologie'],
  ['META', 'Meta Platforms', 'Technologie'],
  ['TSLA', 'Tesla', 'Automobile'],
  ['AVGO', 'Broadcom', 'Semi-conducteurs'],
  ['AMD', 'AMD', 'Semi-conducteurs'],
  ['NFLX', 'Netflix', 'Médias'],
  ['ORCL', 'Oracle', 'Technologie'],
  ['CRM', 'Salesforce', 'Technologie'],
  ['ADBE', 'Adobe', 'Technologie'],
  ['INTC', 'Intel', 'Semi-conducteurs'],
  ['QCOM', 'Qualcomm', 'Semi-conducteurs'],
  ['CSCO', 'Cisco', 'Technologie'],
  ['IBM', 'IBM', 'Technologie'],
  ['NOW', 'ServiceNow', 'Technologie'],
  ['PLTR', 'Palantir', 'Technologie'],
  ['PANW', 'Palo Alto Networks', 'Technologie'],
  ['CRWD', 'CrowdStrike', 'Technologie'],
  ['UBER', 'Uber', 'Mobilité'],
  ['ABNB', 'Airbnb', 'Voyages'],
  ['BKNG', 'Booking Holdings', 'Voyages'],
  ['DIS', 'Disney', 'Médias'],
  ['KO', 'Coca-Cola', 'Consommation'],
  ['PEP', 'PepsiCo', 'Consommation'],
  ['MCD', "McDonald's", 'Consommation'],
  ['WMT', 'Walmart', 'Distribution'],
  ['COST', 'Costco', 'Distribution'],
  ['NKE', 'Nike', 'Consommation'],
  ['PG', 'Procter & Gamble', 'Consommation'],
  ['SBUX', 'Starbucks', 'Consommation'],
  ['JPM', 'JPMorgan Chase', 'Finance'],
  ['BAC', 'Bank of America', 'Finance'],
  ['GS', 'Goldman Sachs', 'Finance'],
  ['MS', 'Morgan Stanley', 'Finance'],
  ['V', 'Visa', 'Finance'],
  ['MA', 'Mastercard', 'Finance'],
  ['AXP', 'American Express', 'Finance'],
  ['BLK', 'BlackRock', 'Finance'],
  ['SCHW', 'Charles Schwab', 'Finance'],
  ['XOM', 'Exxon Mobil', 'Énergie'],
  ['CVX', 'Chevron', 'Énergie'],
  ['COP', 'ConocoPhillips', 'Énergie'],
  ['SLB', 'SLB', 'Énergie'],
  ['LLY', 'Eli Lilly', 'Santé'],
  ['JNJ', 'Johnson & Johnson', 'Santé'],
  ['ABBV', 'AbbVie', 'Santé'],
  ['MRK', 'Merck', 'Santé'],
  ['PFE', 'Pfizer', 'Santé'],
  ['UNH', 'UnitedHealth', 'Santé'],
  ['AMGN', 'Amgen', 'Santé'],
  ['ISRG', 'Intuitive Surgical', 'Santé'],
  ['CAT', 'Caterpillar', 'Industrie'],
  ['DE', 'Deere', 'Industrie'],
  ['BA', 'Boeing', 'Industrie'],
  ['GE', 'GE Aerospace', 'Industrie'],
  ['HON', 'Honeywell', 'Industrie'],
  ['UPS', 'UPS', 'Industrie'],
  ['RTX', 'RTX Corporation', 'Industrie'],
  ['LMT', 'Lockheed Martin', 'Industrie'],
  ['F', 'Ford', 'Automobile'],
  ['GM', 'General Motors', 'Automobile'],
  ['T', 'AT&T', 'Télécommunications'],
  ['VZ', 'Verizon', 'Télécommunications'],
  ['CMCSA', 'Comcast', 'Médias'],
  ['SPOT', 'Spotify', 'Médias'],
  ['SPY', 'ETF S&P 500 (SPY)', 'Indices / ETF'],
  ['QQQ', 'ETF Nasdaq 100 (QQQ)', 'Indices / ETF'],
  ['DIA', 'ETF Dow Jones (DIA)', 'Indices / ETF'],
  ['IWM', 'ETF Russell 2000 (IWM)', 'Indices / ETF'],
  ['VTI', 'ETF marché américain', 'Indices / ETF'],
  ['GLD', 'ETF Or', 'Matières premières'],
  ['TLT', 'ETF obligations', 'Obligations'],
  ['XLF', 'ETF Finance', 'Indices / ETF'],
  ['XLK', 'ETF Technologie', 'Indices / ETF'],
  ['XLE', 'ETF Énergie', 'Indices / ETF'],
  ['XLV', 'ETF Santé', 'Indices / ETF'],
  ['SMH', 'ETF Semi-conducteurs', 'Indices / ETF'],
  ['SOXX', 'ETF Semi-conducteurs', 'Indices / ETF'],
  ['ARKK', 'ETF Innovation', 'Indices / ETF'],
  ['VNQ', 'ETF immobilier', 'Indices / ETF'],
  ['USO', 'ETF pétrole', 'Matières premières'],
  ['EEM', 'ETF marchés émergents', 'Indices / ETF'],
  ['EFA', 'ETF marchés développés', 'Indices / ETF'],
];

export const ASSETS: Asset[] = RAW_ASSETS.map(([symbol, name, sector]) => ({
  symbol,
  name,
  sector,
}));

export const ASSET_SYMBOLS = new Set(ASSETS.map((asset) => asset.symbol));
export const ALL_SYMBOLS = ASSETS.map((asset) => asset.symbol);
export const INDEX_SYMBOLS = ['SPY', 'QQQ', 'DIA', 'IWM'];

/* =========================================================
   CONSTANTES
   ========================================================= */

export const PERIODS: { value: Period; label: string }[] = [
  { value: '5min', label: '5 min' },
  { value: '15min', label: '15 min' },
  { value: '1h', label: '1 h' },
  { value: '1day', label: 'Jour' },
  { value: '1week', label: 'Semaine' },
  { value: '1month', label: 'Mois' },
];

export const INTRADAY: Period[] = ['5min', '15min', '1h'];

export const INITIAL_VISIBLE: Record<Period, number> = {
  '5min': 78,
  '15min': 100,
  '1h': 120,
  '1day': 130,
  '1week': 104,
  '1month': 60,
};

export const STARTING_CASH = 100000;
export const DEFAULT_USD_EUR = '0.92';
export const DEFAULT_FAVORITES = ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY', 'QQQ'];

export const LEVERAGES = [1, 2, 5, 10, 20, 50, 100, 200, 300, 500];
export const MAX_SAFETY = 0.995;

export const HISTORY_TTL_MS = 45 * 1000;

export const SPREAD_RATE = 0.0004;
export const HALF_SPREAD = SPREAD_RATE / 2;
export const FEE_RATE = 0.0005;
export const MIN_FEE_EUR = 1;
export const LIQ_RATIO = 0.2;
export const MARGIN_WARNING_RATIO = 0.45;

export const EPS = 1e-9;
export const EMPTY_BARS: Candle[] = [];

export const THEME = {
  background: '#10151c',
  text: '#98a5b6',
  grid: 'rgba(148,163,184,0.07)',
  border: '#27313f',
  up: '#2ebd85',
  down: '#f6465d',
  upSoft: 'rgba(46,189,133,0.32)',
  downSoft: 'rgba(246,70,93,0.32)',
  accent: '#7aa2ff',
};

export function emptyPortfolio(): Portfolio {
  return {
    cashEUR: STARTING_CASH,
    realizedPnL: 0,
    feesPaidEUR: 0,
    positions: [],
    orders: [],
    trades: [],
  };
}

/* =========================================================
   FORMATAGE
   ========================================================= */

const eurFormat = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 2,
});
const usdFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
const numFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const compactFormat = new Intl.NumberFormat('fr-FR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const moneyEUR = (value: number) => eurFormat.format(value);
export const numberFormat = (value: number) => numFormat.format(value);
export const compactNumber = (value: number) => compactFormat.format(value);

export function moneyUSD(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '—';
  return usdFormat.format(value);
}

export function percentFormat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)} %`;
}

/** Variation avec flèche : ▲ en hausse, ▼ en baisse. */
export function arrowPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const arrow = Math.abs(value) < 0.005 ? '' : value > 0 ? '▲ ' : '▼ ';
  return `${arrow}${value >= 0 ? '+' : ''}${value.toFixed(2)} %`;
}

export function signClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (Math.abs(value) < 0.005) return '';
  return value > 0 ? 'pos' : 'neg';
}

/** Lit un prix saisi avec virgule ou point. Renvoie NaN si vide ou invalide. */
export function parseDecimal(text: string): number {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  return cleaned === '' ? Number.NaN : Number(cleaned);
}

/** Valeur numérique positive ou undefined (champ vide / invalide). */
export function positiveOrUndefined(text: string): number | undefined {
  const value = parseDecimal(text);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export const cleanDecimal = (text: string) => text.replace(/[^0-9.,]/g, '');

export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} j`;
}

export function formatAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return seconds < 60 ? `${seconds} s` : formatDuration(ms);
}

export const nyIntraday = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
});
export const nyDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  day: '2-digit',
  month: 'short',
});
export const nyFull = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const utcDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: '2-digit',
});

/* =========================================================
   MARCHÉ AMÉRICAIN (lun-ven, 9h30-16h00 heure de New York)
   ========================================================= */

const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false,
});

export function getMarketStatus(now: number): { open: boolean; label: string } {
  const parts = nyClock.formatToParts(new Date(now));
  const get = (type: string) => parts.find((part) => part.type === type)?.value;

  const weekday = get('weekday');
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minutes = hour * 60 + Number(get('minute'));

  if (weekday === 'Sat' || weekday === 'Sun') {
    return { open: false, label: 'Marché US fermé (week-end)' };
  }
  if (minutes < 570) return { open: false, label: 'Marché US : avant l’ouverture' };
  if (minutes >= 960) return { open: false, label: 'Marché US fermé' };
  return { open: true, label: 'Marché US ouvert' };
}

/* =========================================================
   CALCULS DE PORTEFEUILLE (affichage ; l'exécution est côté serveur)
   ========================================================= */

export const askOf = (price: number) => price * (1 + HALF_SPREAD);
export const bidOf = (price: number) => price * (1 - HALF_SPREAD);
export const feeFor = (notionalEUR: number) => Math.max(MIN_FEE_EUR, notionalEUR * FEE_RATE);

export function positionPnL(position: Position, fx: number): number {
  return (position.lastPriceUSD * fx - position.averagePriceEUR) * position.quantity;
}

export function positionNotional(position: Position, fx: number): number {
  return Math.abs(position.quantity) * position.lastPriceUSD * fx;
}

/* =========================================================
   INDICATEURS DE BASE (MM, EMA, Bollinger, RSI, MACD, ATR, stochastique)
   ========================================================= */

export function calculateSMA(data: Candle[], period: number): LineData<Time>[] {
  const result: LineData<Time>[] = [];
  if (data.length < period) return result;

  let sum = 0;

  for (let i = 0; i < data.length; i++) {
    sum += data[i].close;
    if (i >= period) sum -= data[i - period].close;
    if (i >= period - 1) result.push({ time: data[i].time, value: sum / period });
  }

  return result;
}

function calculateEMAValues(values: number[], period: number): number[] {
  const result = new Array<number>(values.length).fill(Number.NaN);
  if (values.length < period) return result;

  const multiplier = 2 / (period + 1);
  let average = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;

  result[period - 1] = average;

  for (let i = period; i < values.length; i++) {
    average = values[i] * multiplier + average * (1 - multiplier);
    result[i] = average;
  }

  return result;
}

export function calculateEMA(data: Candle[], period: number): LineData<Time>[] {
  const emaValues = calculateEMAValues(
    data.map((item) => item.close),
    period,
  );

  return data
    .map((item, index) => ({ time: item.time, value: emaValues[index] }))
    .filter((item) => Number.isFinite(item.value));
}

export function calculateBollinger(data: Candle[], period = 20) {
  const upper: LineData<Time>[] = [];
  const middle: LineData<Time>[] = [];
  const lower: LineData<Time>[] = [];

  let sum = 0;
  let sumSquares = 0;

  for (let i = 0; i < data.length; i++) {
    const close = data[i].close;
    sum += close;
    sumSquares += close * close;

    if (i >= period) {
      const old = data[i - period].close;
      sum -= old;
      sumSquares -= old * old;
    }

    if (i >= period - 1) {
      const average = sum / period;
      const variance = Math.max(sumSquares / period - average * average, 0);
      const deviation = Math.sqrt(variance);

      upper.push({ time: data[i].time, value: average + 2 * deviation });
      middle.push({ time: data[i].time, value: average });
      lower.push({ time: data[i].time, value: average - 2 * deviation });
    }
  }

  return { upper, middle, lower };
}

export function calculateRSI(data: Candle[], period = 14): LineData<Time>[] {
  if (data.length <= period) return [];

  const result: LineData<Time>[] = [];
  let averageGain = 0;
  let averageLoss = 0;

  for (let i = 1; i <= period; i++) {
    const difference = data[i].close - data[i - 1].close;
    if (difference > 0) averageGain += difference;
    else averageLoss += Math.abs(difference);
  }

  averageGain /= period;
  averageLoss /= period;

  const getRSI = () => {
    if (averageGain === 0 && averageLoss === 0) return 50;
    if (averageLoss === 0) return 100;
    if (averageGain === 0) return 0;
    return 100 - 100 / (1 + averageGain / averageLoss);
  };

  result.push({ time: data[period].time, value: getRSI() });

  for (let i = period + 1; i < data.length; i++) {
    const difference = data[i].close - data[i - 1].close;

    averageGain = (averageGain * (period - 1) + Math.max(difference, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-difference, 0)) / period;

    result.push({ time: data[i].time, value: getRSI() });
  }

  return result;
}

export function calculateMACD(data: Candle[]) {
  const macd: LineData<Time>[] = [];
  const signal: LineData<Time>[] = [];
  const histogram: HistogramData<Time>[] = [];

  if (data.length < 35) return { macd, signal, histogram };

  const closes = data.map((item) => item.close);
  const fast = calculateEMAValues(closes, 12);
  const slow = calculateEMAValues(closes, 26);

  const valid: { index: number; value: number }[] = [];

  for (let i = 0; i < data.length; i++) {
    if (Number.isFinite(fast[i]) && Number.isFinite(slow[i])) {
      valid.push({ index: i, value: fast[i] - slow[i] });
    }
  }

  const signalValues = calculateEMAValues(
    valid.map((item) => item.value),
    9,
  );

  valid.forEach((item, index) => {
    const time = data[item.index].time;
    macd.push({ time, value: item.value });

    const signalValue = signalValues[index];

    if (Number.isFinite(signalValue)) {
      signal.push({ time, value: signalValue });

      const difference = item.value - signalValue;

      histogram.push({
        time,
        value: difference,
        color: difference >= 0 ? THEME.upSoft : THEME.downSoft,
      });
    }
  });

  return { macd, signal, histogram };
}

export function calculateATR(data: Candle[], period = 14): number | null {
  if (data.length <= period) return null;

  const ranges: number[] = [];

  for (let i = 1; i < data.length; i++) {
    const previousClose = data[i - 1].close;

    ranges.push(
      Math.max(
        data[i].high - data[i].low,
        Math.abs(data[i].high - previousClose),
        Math.abs(data[i].low - previousClose),
      ),
    );
  }

  let atr = ranges.slice(0, period).reduce((sum, value) => sum + value, 0) / period;

  for (let i = period; i < ranges.length; i++) {
    atr = (atr * (period - 1) + ranges[i]) / period;
  }

  return atr;
}

export function calculateStochastic(data: Candle[], period = 14) {
  if (data.length < period) return { k: null as number | null, d: null as number | null };

  const kValues: number[] = [];

  for (let i = period - 1; i < data.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;

    for (let j = i - period + 1; j <= i; j++) {
      if (data[j].high > highest) highest = data[j].high;
      if (data[j].low < lowest) lowest = data[j].low;
    }

    const range = highest - lowest;
    kValues.push(range === 0 ? 50 : ((data[i].close - lowest) / range) * 100);
  }

  const recent = kValues.slice(-3);

  return {
    k: kValues[kValues.length - 1],
    d: recent.length === 3 ? recent.reduce((sum, v) => sum + v, 0) / 3 : null,
  };
}

/** Complète une série avec des points vides : les index logiques restent alignés sur le graphique principal. */
export function alignLine(bars: Candle[], points: LineData<Time>[]): LinePoint[] {
  const map = new Map<number, number>();
  points.forEach((point) => map.set(Number(point.time), point.value));

  return bars.map((bar) => {
    const value = map.get(Number(bar.time));
    return value === undefined ? { time: bar.time } : { time: bar.time, value };
  });
}

export function alignHistogram(bars: Candle[], points: HistogramData<Time>[]): HistPoint[] {
  const map = new Map<number, HistogramData<Time>>();
  points.forEach((point) => map.set(Number(point.time), point));

  return bars.map((bar) => map.get(Number(bar.time)) ?? { time: bar.time });
}

/** Tableau de valeurs (NaN = vide) → série alignée sur les bougies. */
export function toLineData(bars: Candle[], values: number[] | undefined): LinePoint[] {
  return bars.map((bar, i) => {
    const v = values?.[i];
    return v !== undefined && Number.isFinite(v)
      ? { time: bar.time, value: v }
      : { time: bar.time };
  });
}

export function toHistData(
  bars: Candle[],
  values: number[] | undefined,
  positive: string,
  negative: string,
): HistPoint[] {
  return bars.map((bar, i) => {
    const v = values?.[i];
    return v !== undefined && Number.isFinite(v)
      ? { time: bar.time, value: v, color: v >= 0 ? positive : negative }
      : { time: bar.time };
  });
}

/* =========================================================
   GRAPHIQUES : OUTILS
   ========================================================= */

export function chartOptions(
  element: HTMLElement,
  height: number,
  extra: DeepPartial<ChartOptions> = {},
): DeepPartial<ChartOptions> {
  return {
    width: Math.max(element.clientWidth, 280),
    height,
    layout: {
      background: { type: ColorType.Solid, color: THEME.background },
      textColor: THEME.text,
      fontFamily: '"IBM Plex Sans", Inter, system-ui, sans-serif',
      fontSize: 11,
      attributionLogo: true,
    },
    grid: {
      vertLines: { color: THEME.grid },
      horzLines: { color: THEME.grid },
    },
    ...extra,
  };
}

export function watchSize(element: HTMLElement, chart: IChartApi, minHeight: number) {
  const observer = new ResizeObserver(() => {
    if (element.clientWidth > 0) {
      chart.applyOptions({
        width: element.clientWidth,
        height: Math.max(element.clientHeight, minHeight),
      });
    }
  });

  observer.observe(element);

  return () => observer.disconnect();
}
