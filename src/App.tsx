import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type CandlestickData,
  type ChartOptions,
  type DeepPartial,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type LogicalRange,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts';
import {
  INDICATOR_MAP,
  loadIndicatorPrefs,
  saveIndicatorPrefs,
  searchIndicators,
  type IndicatorDef,
  type IndicatorPrefs,
} from './indicators';
import './App.css';

/* =========================================================
   TYPES
   ========================================================= */

type Tab = 'marches' | 'graphique' | 'portefeuille' | 'ordres';
type Period = '5min' | '15min' | '1h' | '1day' | '1week' | '1month';
type Side = 'ACHAT' | 'VENTE';
type OrderType = 'MARCHÉ' | 'LIMITE' | 'STOP' | 'STOP-LIMITE';
type OrderStatus = 'EN ATTENTE' | 'EXÉCUTÉ' | 'REJETÉ' | 'ANNULÉ';
type LevelType = 'SUPPORT' | 'RÉSISTANCE';
type SortKey = 'symbol' | 'name' | 'price' | 'change' | 'volume';

type Asset = { symbol: string; name: string; sector: string };

type Candle = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type ApiCandle = {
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

type QuoteSnapshot = {
  last: number;
  changePct: number | null;
  open: number;
  high: number;
  low: number;
  previousClose: number | null;
  volume: number;
  updatedAt: string;
  fetchedAt: number;
  intraday: boolean;
  /** Prix issu du flux direct (rafraîchi chaque seconde). */
  live?: boolean;
};

/** quantity > 0 : position longue, quantity < 0 : position vendeuse (short). */
type Position = {
  symbol: string;
  name: string;
  quantity: number;
  averagePriceUSD: number;
  averagePriceEUR: number; // prix de revient en EUR au taux du jour d'ouverture
  lastPriceUSD: number;
  marginEUR: number;
  leverage: number;
  openedAt: number;
  financedAt: number;
  stopLoss?: number;
  takeProfit?: number;
};

type Order = {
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
  stopTriggered: boolean;
  executionPrice?: number;
  feeEUR?: number;
  status: OrderStatus;
  note?: string;
  createdAt: string;
};

type ClosedTrade = {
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

type Portfolio = {
  cashEUR: number;
  realizedPnL: number;
  feesPaidEUR: number;
  positions: Position[];
  orders: Order[];
  trades: ClosedTrade[];
};

type PriceLevel = { id: number; type: LevelType; price: number };
type EquityPoint = { t: number; v: number };
type Settings = { afterHours: boolean };

type Notice = { kind: 'info' | 'success' | 'error'; text: string };
type Toast = Notice & { id: number };

type PriceLineHandle = ReturnType<ISeriesApi<'Candlestick'>['createPriceLine']>;
type LinePoint = LineData<Time> | WhitespaceData<Time>;
type HistPoint = HistogramData<Time> | WhitespaceData<Time>;

type QuotesProgress = { running: boolean; done: number; total: number; failed: number };

type StoredState = {
  version: 4;
  portfolio: Portfolio;
  favorites: string[];
  levels: Record<string, PriceLevel[]>;
  usdEur: string;
  settings: Settings;
  equity: EquityPoint[];
};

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
  ['SPY', 'ETF S&P 500', 'Indices / ETF'],
  ['QQQ', 'ETF Nasdaq 100', 'Indices / ETF'],
  ['DIA', 'ETF Dow Jones', 'Indices / ETF'],
  ['IWM', 'ETF Russell 2000', 'Indices / ETF'],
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

const ASSETS: Asset[] = RAW_ASSETS.map(([symbol, name, sector]) => ({
  symbol,
  name,
  sector,
}));

const ASSET_SYMBOLS = new Set(ASSETS.map((asset) => asset.symbol));
const INDEX_SYMBOLS = ['SPY', 'QQQ', 'DIA', 'IWM'];

/* =========================================================
   CONSTANTES
   ========================================================= */

const PERIODS: { value: Period; label: string }[] = [
  { value: '5min', label: '5 min' },
  { value: '15min', label: '15 min' },
  { value: '1h', label: '1 h' },
  { value: '1day', label: 'Jour' },
  { value: '1week', label: 'Semaine' },
  { value: '1month', label: 'Mois' },
];

const INTRADAY: Period[] = ['5min', '15min', '1h'];

const INITIAL_VISIBLE: Record<Period, number> = {
  '5min': 78,
  '15min': 100,
  '1h': 120,
  '1day': 130,
  '1week': 104,
  '1month': 60,
};

const STORAGE_KEY = 'trading-station-v4';
const LEGACY_STORAGE_KEY = 'trading-station-advanced-portfolio-v3';
const QUOTES_STORAGE_KEY = 'trading-station-quotes-v1';

const STARTING_CASH = 100000;
const DEFAULT_USD_EUR = '0.92';

// Leviers proposés
const LEVERAGES = [1, 2, 5, 10, 20, 50, 100, 200, 300, 500];
const MAX_SAFETY = 0.995; // marge pour que le cours bouge un peu avant l'exécution

// Cadence des cours
const QUOTE_TTL_MS = 5 * 60 * 1000; // instruments non suivis
const PRIORITY_TTL_OPEN_MS = 60 * 1000; // suivis, marché ouvert
const QUOTE_TICK_MS = 30 * 1000;
const QUOTE_CONCURRENCY = 4;
const HISTORY_TTL_MS = 45 * 1000;

// Flux direct : dernier prix, une requête pour tous les symboles suivis
const LIVE_INTERVAL_OPEN_MS = 1000; // séance ouverte : chaque seconde
const LIVE_INTERVAL_CLOSED_MS = 5000; // hors séance
const LIVE_MAX_BACKOFF_MS = 15000;
const LIVE_FRESH_MS = 20000; // au-delà, le chargeur lent reprend la main
const LIVE_MAX_SYMBOLS = 60;

// Frais et conditions d'exécution
const SPREAD_RATE = 0.0004; // écart achat/vente total : 0,04 %
const HALF_SPREAD = SPREAD_RATE / 2;
const FEE_RATE = 0.0005; // commission 0,05 %
const MIN_FEE_EUR = 1; // minimum par exécution
const FINANCING_RATE = 0.06; // 6 % / an sur la part empruntée
const FINANCING_STEP_MS = 60 * 1000;
const YEAR_MS = 365 * 24 * 3600 * 1000;
const LIQ_RATIO = 0.2; // liquidation si la marge restante < 20 % de la marge
const MARGIN_WARNING_RATIO = 0.45;

const MAX_TRADES = 500;
const MAX_ORDERS = 400;
const MAX_EQUITY_POINTS = 3000;
const EPS = 1e-9;

const EMPTY_BARS: Candle[] = [];

const THEME = {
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
const numFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const compactFormat = new Intl.NumberFormat('fr-FR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const moneyEUR = (value: number) => eurFormat.format(value);
const numberFormat = (value: number) => numFormat.format(value);
const compactNumber = (value: number) => compactFormat.format(value);

function moneyUSD(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return '—';
  }
  return usdFormat.format(value);
}

function percentFormat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)} %`;
}

/** Variation avec flèche : ▲ en hausse, ▼ en baisse. */
function arrowPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const arrow = Math.abs(value) < 0.005 ? '' : value > 0 ? '▲ ' : '▼ ';
  return `${arrow}${value >= 0 ? '+' : ''}${value.toFixed(2)} %`;
}

function signClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (Math.abs(value) < 0.005) return '';
  return value > 0 ? 'pos' : 'neg';
}

/** Lit un prix saisi avec virgule ou point. Renvoie NaN si vide ou invalide. */
function parseDecimal(text: string): number {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  return cleaned === '' ? Number.NaN : Number(cleaned);
}

/** Ne garde que les chiffres, le point et la virgule. */
const cleanDecimal = (text: string) => text.replace(/[^0-9.,]/g, '');

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} j`;
}

const nyIntraday = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
});
const nyDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  day: '2-digit',
  month: 'short',
});
const nyFull = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const utcDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: '2-digit',
});
const sessionDayKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
});

/* =========================================================
   MARCHÉ AMÉRICAIN
   Séance régulière : lun-ven, 9h30-16h00 (heure de New York).
   Les jours fériés ne sont pas gérés.
   ========================================================= */

const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false,
});

function getMarketStatus(now: number): { open: boolean; label: string } {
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
   STOCKAGE
   ========================================================= */

let idSequence = 0;
function newId(): number {
  idSequence = (idSequence + 1) % 1000;
  return Date.now() * 1000 + idSequence;
}

function emptyPortfolio(): Portfolio {
  return {
    cashEUR: STARTING_CASH,
    realizedPnL: 0,
    feesPaidEUR: 0,
    positions: [],
    orders: [],
    trades: [],
  };
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function sanitizePortfolio(raw: unknown, fallbackFx: number): Portfolio | null {
  if (!raw || typeof raw !== 'object') return null;

  const source = raw as Record<string, unknown>;

  if (
    typeof source.cashEUR !== 'number' ||
    !Array.isArray(source.positions) ||
    !Array.isArray(source.orders)
  ) {
    return null;
  }

  const now = Date.now();
  const positions: Position[] = [];

  for (const item of source.positions as Record<string, unknown>[]) {
    if (
      !item ||
      typeof item.symbol !== 'string' ||
      typeof item.quantity !== 'number' ||
      typeof item.averagePriceUSD !== 'number' ||
      typeof item.lastPriceUSD !== 'number'
    ) {
      continue;
    }

    positions.push({
      symbol: item.symbol,
      name: typeof item.name === 'string' ? item.name : item.symbol,
      quantity: item.quantity,
      averagePriceUSD: item.averagePriceUSD,
      averagePriceEUR:
        typeof item.averagePriceEUR === 'number'
          ? item.averagePriceEUR
          : item.averagePriceUSD * fallbackFx,
      lastPriceUSD: item.lastPriceUSD,
      marginEUR: Number(item.marginEUR) || 0,
      leverage: Number(item.leverage) || 1,
      openedAt: typeof item.openedAt === 'number' ? item.openedAt : now,
      financedAt: typeof item.financedAt === 'number' ? item.financedAt : now,
      stopLoss: optionalNumber(item.stopLoss),
      takeProfit: optionalNumber(item.takeProfit),
    });
  }

  const orders = (source.orders as Order[])
    .filter(
      (order) =>
        order &&
        typeof order.id === 'number' &&
        typeof order.symbol === 'string' &&
        typeof order.quantity === 'number',
    )
    .map((order) => ({ ...order, stopTriggered: Boolean(order.stopTriggered) }));

  const trades = Array.isArray(source.trades)
    ? (source.trades as ClosedTrade[]).filter(
        (trade) =>
          trade && typeof trade.id === 'number' && typeof trade.pnlEUR === 'number',
      )
    : [];

  return {
    cashEUR: source.cashEUR,
    realizedPnL: typeof source.realizedPnL === 'number' ? source.realizedPnL : 0,
    feesPaidEUR: typeof source.feesPaidEUR === 'number' ? source.feesPaidEUR : 0,
    positions,
    orders,
    trades,
  };
}

function loadState(): StoredState {
  const fresh: StoredState = {
    version: 4,
    portfolio: emptyPortfolio(),
    favorites: ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY', 'QQQ'],
    levels: {},
    usdEur: DEFAULT_USD_EUR,
    settings: { afterHours: false },
    equity: [],
  };

  if (typeof window === 'undefined') return fresh;

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);

    if (saved) {
      const parsed = JSON.parse(saved) as Partial<StoredState>;
      const fx = Number(parsed.usdEur);
      const portfolio = sanitizePortfolio(
        parsed.portfolio,
        Number.isFinite(fx) && fx > 0 ? fx : Number(DEFAULT_USD_EUR),
      );

      if (portfolio) {
        return {
          version: 4,
          portfolio,
          favorites: Array.isArray(parsed.favorites)
            ? parsed.favorites.filter((s) => ASSET_SYMBOLS.has(s))
            : fresh.favorites,
          levels:
            parsed.levels && typeof parsed.levels === 'object'
              ? parsed.levels
              : {},
          usdEur:
            typeof parsed.usdEur === 'string' ? parsed.usdEur : DEFAULT_USD_EUR,
          settings: { afterHours: Boolean(parsed.settings?.afterHours) },
          equity: Array.isArray(parsed.equity)
            ? parsed.equity.filter(
                (point) =>
                  point &&
                  typeof point.t === 'number' &&
                  typeof point.v === 'number',
              )
            : [],
        };
      }
    }

    // Migration depuis l'ancienne version (positions longues uniquement).
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);

    if (legacy) {
      const portfolio = sanitizePortfolio(
        JSON.parse(legacy),
        Number(DEFAULT_USD_EUR),
      );
      if (portfolio) return { ...fresh, portfolio };
    }
  } catch {
    // Données illisibles : on repart d'un état propre.
  }

  return fresh;
}

function loadStoredQuotes(): Record<string, QuoteSnapshot> {
  if (typeof window === 'undefined') return {};

  try {
    const saved = window.localStorage.getItem(QUOTES_STORAGE_KEY);
    if (!saved) return {};

    const parsed = JSON.parse(saved) as Record<string, QuoteSnapshot>;
    if (!parsed || typeof parsed !== 'object') return {};

    const clean: Record<string, QuoteSnapshot> = {};

    for (const [symbol, quote] of Object.entries(parsed)) {
      if (
        quote &&
        typeof quote.last === 'number' &&
        Number.isFinite(quote.last) &&
        typeof quote.fetchedAt === 'number'
      ) {
        clean[symbol] = { ...quote, intraday: Boolean(quote.intraday), live: false };
      }
    }

    return clean;
  } catch {
    return {};
  }
}

/* =========================================================
   API : HISTORIQUE, COURS, RETRY ET CACHE
   ========================================================= */

class ApiError extends Error {
  retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
  }
}

function toTimestamp(value: string | number | undefined): UTCTimestamp | null {
  if (value === undefined || value === null) return null;

  let seconds: number;

  if (typeof value === 'number') {
    seconds = value > 1_000_000_000_000 ? Math.floor(value / 1000) : Math.floor(value);
  } else {
    const numeric = Number(value);

    if (value.trim() !== '' && Number.isFinite(numeric)) {
      seconds =
        numeric > 1_000_000_000_000 ? Math.floor(numeric / 1000) : Math.floor(numeric);
    } else {
      const parsed = Date.parse(value);
      if (!Number.isFinite(parsed)) return null;
      seconds = Math.floor(parsed / 1000);
    }
  }

  if (!Number.isFinite(seconds) || seconds <= 0) return null;

  return seconds as UTCTimestamp;
}

function normalizeCandle(raw: ApiCandle): Candle | null {
  const time = toTimestamp(raw.time ?? raw.timestamp ?? raw.t);

  const open = Number(raw.open ?? raw.o);
  const high = Number(raw.high ?? raw.h);
  const low = Number(raw.low ?? raw.l);
  const close = Number(raw.close ?? raw.c);
  const volume = Number(raw.volume ?? raw.v ?? 0);

  if (
    time === null ||
    ![open, high, low, close].every(Number.isFinite) ||
    open <= 0 ||
    high <= 0 ||
    low <= 0 ||
    close <= 0 ||
    high < low
  ) {
    return null;
  }

  return { time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = window.setTimeout(resolve, ms);

    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

async function fetchHistoryOnce(
  symbol: string,
  interval: Period,
  signal: AbortSignal,
): Promise<Candle[]> {
  const url =
    `/api/history?symbol=${encodeURIComponent(symbol)}` +
    `&interval=${encodeURIComponent(interval)}`;

  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });

  const text = await response.text();

  let payload: { candles?: ApiCandle[]; error?: string };

  try {
    payload = JSON.parse(text) as { candles?: ApiCandle[]; error?: string };
  } catch {
    throw new ApiError(
      'Le serveur API ne renvoie pas de JSON. Vérifie le serveur Node.',
      response.status >= 500,
    );
  }

  if (!response.ok || payload.error) {
    throw new ApiError(
      payload.error || `Erreur API : ${response.status}`,
      response.status === 429 || response.status >= 500,
    );
  }

  if (!Array.isArray(payload.candles)) {
    throw new ApiError('La réponse API ne contient pas de tableau de bougies.', false);
  }

  const candles = payload.candles
    .map(normalizeCandle)
    .filter((item): item is Candle => item !== null)
    .sort((a, b) => Number(a.time) - Number(b.time));

  if (!candles.length) {
    throw new ApiError(`Aucune bougie disponible pour ${symbol}.`, false);
  }

  return candles;
}

/** Nouvelle tentative avec attente croissante (429, 5xx, coupure réseau). */
async function fetchHistory(
  symbol: string,
  interval: Period,
  signal: AbortSignal,
): Promise<Candle[]> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetchHistoryOnce(symbol, interval, signal);
    } catch (error) {
      if (signal.aborted) throw error;

      const retryable =
        error instanceof ApiError ? error.retryable : error instanceof TypeError;

      if (!retryable) throw error;

      lastError = error;
      await sleep(700 * 2 ** attempt, signal);
    }
  }

  throw lastError;
}

const historyCache = new Map<string, { at: number; candles: Candle[] }>();

async function fetchHistoryCached(
  symbol: string,
  interval: Period,
  signal: AbortSignal,
  maxAgeMs: number,
): Promise<Candle[]> {
  const key = `${symbol}|${interval}`;
  const cached = historyCache.get(key);

  if (cached && Date.now() - cached.at < maxAgeMs) return cached.candles;

  const candles = await fetchHistory(symbol, interval, signal);
  historyCache.set(key, { at: Date.now(), candles });

  return candles;
}

/**
 * Cours = dernière bougie journalière. Pour les instruments suivis
 * (position, ordre, favori, sélection), on affine avec la dernière bougie
 * 5 minutes afin d'obtenir un prix quasi courant.
 */
async function fetchQuote(
  symbol: string,
  signal: AbortSignal,
  withIntraday: boolean,
): Promise<QuoteSnapshot> {
  const daily = await fetchHistoryCached(symbol, '1day', signal, 30_000);

  const latest = daily[daily.length - 1];
  let previous = daily.length > 1 ? daily[daily.length - 2] : undefined;

  let last = latest.close;
  let intraday = false;

  if (withIntraday) {
    try {
      const fine = await fetchHistoryCached(symbol, '5min', signal, 30_000);
      const tick = fine[fine.length - 1];

      if (Number(tick.time) >= Number(latest.time)) {
        last = tick.close;
        intraday = true;

        // Si la bougie journalière ne correspond pas à la séance du dernier
        // tick, la référence de variation est la dernière clôture connue.
        const tickDay = sessionDayKey.format(new Date(Number(tick.time) * 1000));
        const dailyDay = sessionDayKey.format(new Date(Number(latest.time) * 1000));
        if (tickDay !== dailyDay) previous = latest;
      }
    } catch (error) {
      if (signal.aborted) throw error;
      // Repli silencieux sur la bougie journalière.
    }
  }

  const changePct =
    previous && previous.close !== 0
      ? ((last - previous.close) / previous.close) * 100
      : null;

  return {
    last,
    changePct,
    open: latest.open,
    high: Math.max(latest.high, last),
    low: Math.min(latest.low, last),
    previousClose: previous?.close ?? null,
    volume: latest.volume,
    updatedAt: new Date().toLocaleString('fr-FR'),
    fetchedAt: Date.now(),
    intraday,
  };
}

function synthQuote(bar: Candle): QuoteSnapshot {
  return {
    last: bar.close,
    changePct: null,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    previousClose: null,
    volume: bar.volume,
    updatedAt: new Date().toLocaleString('fr-FR'),
    fetchedAt: Date.now(),
    intraday: false,
  };
}

type ApiSnapshot = {
  price: number;
  time?: string | null;
  prevClose?: number | null;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
};

/** Derniers prix de plusieurs symboles en une seule requête. */
async function fetchSnapshots(
  symbols: string[],
  signal: AbortSignal,
): Promise<Record<string, ApiSnapshot>> {
  const response = await fetch(`/api/snapshots?symbols=${encodeURIComponent(symbols.join(','))}`, {
    signal,
    headers: { Accept: 'application/json' },
  });

  const payload = (await response.json()) as {
    snapshots?: Record<string, ApiSnapshot>;
    error?: string;
  };

  if (!response.ok || payload.error || !payload.snapshots) {
    throw new ApiError(payload.error || `Erreur API : ${response.status}`, true);
  }

  return payload.snapshots;
}

/* =========================================================
   INDICATEURS TECHNIQUES (affichage de base : MM, EMA, Bollinger, RSI, MACD)
   Le catalogue étendu se trouve dans indicators.ts.
   ========================================================= */

function calculateSMA(data: Candle[], period: number): LineData<Time>[] {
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

function calculateEMA(data: Candle[], period: number): LineData<Time>[] {
  const emaValues = calculateEMAValues(
    data.map((item) => item.close),
    period,
  );

  return data
    .map((item, index) => ({ time: item.time, value: emaValues[index] }))
    .filter((item) => Number.isFinite(item.value));
}

/** Bandes de Bollinger en fenêtre glissante : O(n). */
function calculateBollinger(data: Candle[], period = 20) {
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

function calculateRSI(data: Candle[], period = 14): LineData<Time>[] {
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

function calculateMACD(data: Candle[]) {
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

/** ATR avec lissage de Wilder. */
function calculateATR(data: Candle[], period = 14): number | null {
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

function calculateStochastic(data: Candle[], period = 14) {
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

/**
 * Complète une série d'indicateur avec des points « vides » pour les bougies
 * du début : les index logiques restent identiques à ceux du graphique
 * principal, ce qui permet de synchroniser le zoom.
 */
function alignLine(bars: Candle[], points: LineData<Time>[]): LinePoint[] {
  const map = new Map<number, number>();
  points.forEach((point) => map.set(Number(point.time), point.value));

  return bars.map((bar) => {
    const value = map.get(Number(bar.time));
    return value === undefined ? { time: bar.time } : { time: bar.time, value };
  });
}

function alignHistogram(bars: Candle[], points: HistogramData<Time>[]): HistPoint[] {
  const map = new Map<number, HistogramData<Time>>();
  points.forEach((point) => map.set(Number(point.time), point));

  return bars.map((bar) => map.get(Number(bar.time)) ?? { time: bar.time });
}

/** Convertit un tableau de valeurs (NaN = vide) en série alignée sur les bougies. */
function toLineData(bars: Candle[], values: number[] | undefined): LinePoint[] {
  return bars.map((bar, i) => {
    const v = values?.[i];
    return v !== undefined && Number.isFinite(v)
      ? { time: bar.time, value: v }
      : { time: bar.time };
  });
}

function toHistData(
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
   MOTEUR DU PORTEFEUILLE
   ========================================================= */

const askOf = (price: number) => price * (1 + HALF_SPREAD);
const bidOf = (price: number) => price * (1 - HALF_SPREAD);
const feeFor = (notionalEUR: number) => Math.max(MIN_FEE_EUR, notionalEUR * FEE_RATE);

function positionPnL(position: Position, fx: number): number {
  return (position.lastPriceUSD * fx - position.averagePriceEUR) * position.quantity;
}

function positionNotional(position: Position, fx: number): number {
  return Math.abs(position.quantity) * position.lastPriceUSD * fx;
}

type FillResult = { portfolio: Portfolio; ok: boolean; message: string };

/**
 * Exécute un ordre au prix donné. Gère l'ouverture, le renforcement,
 * la réduction, la clôture et le retournement (long ↔ short).
 * Les frais sont prélevés sur les liquidités. Les pertes ne sont pas
 * plafonnées : seule la liquidation automatique protège la marge.
 */
function applyFill(
  portfolio: Portfolio,
  orderId: number,
  fillUSD: number,
  fx: number,
  now: number,
  reason?: string,
): FillResult {
  const order = portfolio.orders.find((item) => item.id === orderId);

  if (!order) return { portfolio, ok: false, message: 'Ordre introuvable.' };

  const patchOrder = (patch: Partial<Order>) =>
    portfolio.orders.map((item) => (item.id === orderId ? { ...item, ...patch } : item));

  const reject = (message: string): FillResult => ({
    portfolio: { ...portfolio, orders: patchOrder({ status: 'REJETÉ', note: message }) },
    ok: false,
    message: `Ordre rejeté : ${message}`,
  });

  if (!(fillUSD > 0) || !(fx > 0)) return reject('prix ou taux de conversion invalide.');

  const quantity = order.quantity;
  const direction = order.side === 'ACHAT' ? 1 : -1;
  const existing = portfolio.positions.find((item) => item.symbol === order.symbol);

  const closesExisting = !!existing && Math.sign(existing.quantity) !== direction;
  const closingQty = closesExisting ? Math.min(quantity, Math.abs(existing.quantity)) : 0;
  const openingQty = quantity - closingQty;

  const fillEUR = fillUSD * fx;
  const fee = feeFor(quantity * fillEUR);

  let cash = portfolio.cashEUR - fee;
  let realized = portfolio.realizedPnL;
  let trades = portfolio.trades;
  let current: Position | null = existing ?? null;

  if (existing && closingQty > 0) {
    const absQty = Math.abs(existing.quantity);
    const fraction = closingQty / absQty;
    const releasedMargin = existing.marginEUR * fraction;
    const pnl =
      (fillEUR - existing.averagePriceEUR) * closingQty * Math.sign(existing.quantity);

    cash += releasedMargin + pnl;
    realized += pnl;

    trades = [
      {
        id: newId(),
        symbol: existing.symbol,
        name: existing.name,
        direction: (existing.quantity > 0 ? 'LONG' : 'SHORT') as ClosedTrade['direction'],
        quantity: closingQty,
        entryUSD: existing.averagePriceUSD,
        exitUSD: fillUSD,
        pnlEUR: pnl,
        feesEUR: fee * (closingQty / quantity),
        openedAt: existing.openedAt,
        closedAt: now,
        reason: reason ?? order.type,
      },
      ...trades,
    ].slice(0, MAX_TRADES);

    const left = absQty - closingQty;

    current =
      left > EPS
        ? {
            ...existing,
            quantity: Math.sign(existing.quantity) * left,
            marginEUR: existing.marginEUR - releasedMargin,
            lastPriceUSD: fillUSD,
          }
        : null;
  }

  if (openingQty > EPS) {
    const requiredMargin = (openingQty * fillEUR) / order.leverage;

    if (requiredMargin > cash) return reject('liquidités insuffisantes (marge + frais).');

    cash -= requiredMargin;

    if (current && Math.sign(current.quantity) === direction) {
      const oldQty = Math.abs(current.quantity);
      const newQty = oldQty + openingQty;

      current = {
        ...current,
        quantity: direction * newQty,
        averagePriceUSD: (current.averagePriceUSD * oldQty + fillUSD * openingQty) / newQty,
        averagePriceEUR: (current.averagePriceEUR * oldQty + fillEUR * openingQty) / newQty,
        lastPriceUSD: fillUSD,
        marginEUR: current.marginEUR + requiredMargin,
        leverage: (current.leverage * oldQty + order.leverage * openingQty) / newQty,
        stopLoss: order.stopLoss ?? current.stopLoss,
        takeProfit: order.takeProfit ?? current.takeProfit,
      };
    } else {
      current = {
        symbol: order.symbol,
        name: order.name,
        quantity: direction * openingQty,
        averagePriceUSD: fillUSD,
        averagePriceEUR: fillEUR,
        lastPriceUSD: fillUSD,
        marginEUR: requiredMargin,
        leverage: order.leverage,
        openedAt: now,
        financedAt: now,
        stopLoss: order.stopLoss,
        takeProfit: order.takeProfit,
      };
    }
  }

  const positions = portfolio.positions.filter((item) => item.symbol !== order.symbol);
  if (current) positions.push(current);

  const verb = direction === 1 ? 'Achat' : 'Vente';

  return {
    portfolio: {
      ...portfolio,
      cashEUR: cash,
      realizedPnL: realized,
      feesPaidEUR: portfolio.feesPaidEUR + fee,
      positions,
      trades,
      orders: patchOrder({
        status: 'EXÉCUTÉ',
        executionPrice: fillUSD,
        feeEUR: fee,
        ...(reason ? { note: reason } : {}),
      }),
    },
    ok: true,
    message: `${verb} de ${numberFormat(quantity)} ${order.symbol} exécuté à ${moneyUSD(fillUSD)} (frais ${moneyEUR(fee)}).`,
  };
}

/** Clôture complète d'une position au prix de marché (bid/ask appliqué). */
function closePosition(
  portfolio: Portfolio,
  position: Position,
  midPrice: number,
  fx: number,
  now: number,
  reason: string,
): FillResult {
  const closingLong = position.quantity > 0;

  const order: Order = {
    id: newId(),
    symbol: position.symbol,
    name: position.name,
    side: closingLong ? 'VENTE' : 'ACHAT',
    type: 'MARCHÉ',
    quantity: Math.abs(position.quantity),
    leverage: position.leverage,
    stopTriggered: false,
    status: 'EN ATTENTE',
    note: reason,
    createdAt: new Date(now).toLocaleString('fr-FR'),
  };

  const withOrder: Portfolio = {
    ...portfolio,
    orders: [order, ...portfolio.orders].slice(0, MAX_ORDERS),
  };

  const fill = closingLong ? bidOf(midPrice) : askOf(midPrice);

  return applyFill(withOrder, order.id, fill, fx, now, reason);
}

/**
 * Moteur d'exécution, appelé à chaque nouveau cours :
 *  1. réévalue les positions et prélève le coût de financement ;
 *  2. exécute les ordres en attente dont la condition est remplie ;
 *  3. déclenche stop-loss, take-profit et liquidations.
 */
function processPortfolio(
  input: Portfolio,
  quotes: Record<string, QuoteSnapshot>,
  fx: number,
  canTrade: boolean,
  now: number,
): { portfolio: Portfolio; notices: Notice[] } {
  let portfolio = input;
  const notices: Notice[] = [];

  // 1. Valorisation et financement
  let cash = portfolio.cashEUR;
  let fees = portfolio.feesPaidEUR;
  let touched = false;

  const marked = portfolio.positions.map((position) => {
    let next = position;
    const quote = quotes[position.symbol];

    if (quote && quote.last !== position.lastPriceUSD) {
      next = { ...next, lastPriceUSD: quote.last };
    }

    const elapsed = now - position.financedAt;

    if (elapsed >= FINANCING_STEP_MS) {
      const borrowed =
        Math.abs(next.quantity) * next.lastPriceUSD * fx * (1 - 1 / next.leverage);
      const cost = borrowed * FINANCING_RATE * (elapsed / YEAR_MS);

      next = { ...next, financedAt: now };

      if (cost > 0) {
        cash -= cost;
        fees += cost;
      }
    }

    if (next !== position) touched = true;

    return next;
  });

  if (touched) {
    portfolio = { ...portfolio, cashEUR: cash, feesPaidEUR: fees, positions: marked };
  }

  if (!canTrade) return { portfolio, notices };

  // 2. Ordres en attente
  const pending = portfolio.orders
    .filter((order) => order.status === 'EN ATTENTE')
    .sort((a, b) => a.id - b.id);

  for (const original of pending) {
    const quote = quotes[original.symbol];
    if (!quote) continue;

    const order = portfolio.orders.find((item) => item.id === original.id);
    if (!order || order.status !== 'EN ATTENTE') continue;

    const mid = quote.last;
    const buying = order.side === 'ACHAT';
    const executable = buying ? askOf(mid) : bidOf(mid);

    const limitOk = () =>
      buying ? executable <= (order.limitPrice ?? 0) : executable >= (order.limitPrice ?? Infinity);

    const stopHit = () =>
      buying ? mid >= (order.triggerPrice ?? Infinity) : mid <= (order.triggerPrice ?? 0);

    let ready = false;

    if (order.type === 'MARCHÉ') ready = true;
    else if (order.type === 'LIMITE') ready = limitOk();
    else if (order.type === 'STOP') ready = stopHit();
    else if (order.type === 'STOP-LIMITE') {
      const triggered = order.stopTriggered || stopHit();

      if (triggered && !order.stopTriggered) {
        portfolio = {
          ...portfolio,
          orders: portfolio.orders.map((item) =>
            item.id === order.id ? { ...item, stopTriggered: true } : item,
          ),
        };
        notices.push({
          kind: 'info',
          text: `${order.symbol} : stop touché, l’ordre limite est maintenant actif.`,
        });
      }

      ready = triggered && limitOk();
    }

    if (!ready) continue;

    const result = applyFill(portfolio, order.id, executable, fx, now);

    portfolio = result.portfolio;
    notices.push({ kind: result.ok ? 'success' : 'error', text: result.message });
  }

  // 3. Stop-loss, take-profit, liquidation
  for (const snapshot of [...portfolio.positions]) {
    const position = portfolio.positions.find((item) => item.symbol === snapshot.symbol);
    const quote = quotes[snapshot.symbol];

    if (!position || !quote) continue;

    const mid = quote.last;
    const long = position.quantity > 0;
    let reason: string | null = null;

    if (
      position.stopLoss !== undefined &&
      (long ? mid <= position.stopLoss : mid >= position.stopLoss)
    ) {
      reason = 'Stop-loss déclenché';
    } else if (
      position.takeProfit !== undefined &&
      (long ? mid >= position.takeProfit : mid <= position.takeProfit)
    ) {
      reason = 'Take-profit atteint';
    } else {
      const pnl = positionPnL({ ...position, lastPriceUSD: mid }, fx);

      if (position.marginEUR + pnl <= position.marginEUR * LIQ_RATIO) {
        reason = 'Liquidation : marge insuffisante';
      }
    }

    if (!reason) continue;

    const result = closePosition(portfolio, position, mid, fx, now, reason);

    portfolio = result.portfolio;
    notices.push({
      kind: reason.startsWith('Take') ? 'success' : 'error',
      text: `${position.symbol} · ${reason}. ${result.message}`,
    });
  }

  return { portfolio, notices };
}

/* =========================================================
   GRAPHIQUES : OUTILS
   ========================================================= */

function chartOptions(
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

function watchSize(element: HTMLElement, chart: IChartApi, minHeight: number) {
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

/* =========================================================
   PETITS COMPOSANTS
   ========================================================= */

function PriceEdit({
  value,
  placeholder,
  label,
  onCommit,
}: {
  value?: number;
  placeholder: string;
  label: string;
  onCommit: (value: number | undefined) => void;
}) {
  const asText = value !== undefined ? String(value) : '';
  const [text, setText] = useState(asText);

  useEffect(() => setText(asText), [asText]);

  const commit = () => {
    if (text.trim() === '') {
      if (value !== undefined) onCommit(undefined);
      return;
    }

    const parsed = parseDecimal(text);

    if (Number.isFinite(parsed) && parsed > 0) {
      if (parsed !== value) onCommit(parsed);
    } else {
      setText(asText);
    }
  };

  return (
    <input
      className="input input-compact"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      placeholder={placeholder}
      aria-label={label}
      onChange={(event) => setText(cleanDecimal(event.target.value))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

function Stat({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone?: string;
  hint?: string;
}) {
  return (
    <div className="stat" title={hint}>
      <span className="stat-label">{label}</span>
      <strong className={`stat-value ${tone ?? ''}`}>{value}</strong>
    </div>
  );
}

/** Prix qui clignote en vert (hausse) ou en rouge (baisse) à chaque changement. */
function LivePrice({ value }: { value: number | undefined }) {
  const previous = useRef<number | undefined>(undefined);
  const [flash, setFlash] = useState<{ dir: 'up' | 'down' | ''; n: number }>({ dir: '', n: 0 });

  useEffect(() => {
    const before = previous.current;
    previous.current = value;

    if (value !== undefined && before !== undefined && value !== before) {
      setFlash((current) => ({ dir: value > before ? 'up' : 'down', n: current.n + 1 }));
    }
  }, [value]);

  return (
    <strong key={flash.n} className={flash.dir ? `flash-${flash.dir}` : ''}>
      {moneyUSD(value)}
    </strong>
  );
}

/**
 * Sous-graphique d'un indicateur : son zoom suit celui du graphique principal.
 */
function IndicatorPane({
  def,
  data,
  bars,
  mainChart,
  mainVersion,
  onRemove,
}: {
  def: IndicatorDef;
  data: Record<string, number[]>;
  bars: Candle[];
  mainChart: IChartApi | null;
  mainVersion: number;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const chart = createChart(
      element,
      chartOptions(element, 150, {
        rightPriceScale: {
          borderColor: THEME.border,
          minimumWidth: 70,
          scaleMargins: { top: 0.1, bottom: 0.1 },
        },
        timeScale: { visible: false, rightOffset: 4 },
        handleScroll: false,
        handleScale: false,
      }),
    );

    const range = def.range;
    let anchor: ISeriesApi<'Line'> | ISeriesApi<'Histogram'> | null = null;

    for (const spec of def.series) {
      if (spec.kind === 'histogram') {
        const series = chart.addSeries(HistogramSeries, {
          priceLineVisible: false,
          lastValueVisible: false,
          base: 0,
        });
        series.setData(toHistData(bars, data[spec.key], spec.color, spec.negColor ?? spec.color));
        if (anchor === null) anchor = series;
      } else {
        const series = chart.addSeries(LineSeries, {
          color: spec.color,
          lineWidth: spec.width ?? 1,
          lineStyle: spec.dashed ? LineStyle.Dashed : LineStyle.Solid,
          title: spec.label,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
          ...(range
            ? {
                autoscaleInfoProvider: () => ({
                  priceRange: { minValue: range[0], maxValue: range[1] },
                }),
              }
            : {}),
        });
        series.setData(toLineData(bars, data[spec.key]));
        if (anchor === null) anchor = series;
      }
    }

    if (anchor !== null) {
      for (const price of def.levels ?? []) {
        anchor.createPriceLine({
          price,
          color: THEME.border,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: false,
          title: '',
        });
      }
    }

    let unsubscribe = () => {};

    if (mainChart) {
      const sync = (logical: LogicalRange | null) => {
        if (logical) chart.timeScale().setVisibleLogicalRange(logical);
      };

      mainChart.timeScale().subscribeVisibleLogicalRangeChange(sync);
      sync(mainChart.timeScale().getVisibleLogicalRange());

      unsubscribe = () => {
        try {
          mainChart.timeScale().unsubscribeVisibleLogicalRangeChange(sync);
        } catch {
          // Graphique principal déjà détruit.
        }
      };
    }

    const stopWatching = watchSize(element, chart, 120);

    return () => {
      unsubscribe();
      stopWatching();
      chart.remove();
    };
  }, [def, data, bars, mainChart, mainVersion]);

  return (
    <div className="sub-section">
      <div className="section-title">
        <h2>{def.name}</h2>
        <button type="button" className="btn btn-sm" onClick={onRemove}>
          Retirer
        </button>
      </div>
      <div className="sub-chart" ref={ref} style={{ height: 150 }} />
    </div>
  );
}

/* =========================================================
   APPLICATION
   ========================================================= */

function App() {
  const [initial] = useState(loadState);

  const [activeTab, setActiveTab] = useState<Tab>('marches');
  const [selectedAsset, setSelectedAsset] = useState<Asset>(ASSETS[0]);
  const [period, setPeriod] = useState<Period>('1day');

  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('Tous');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'symbol',
    dir: 'asc',
  });

  const [favorites, setFavorites] = useState<string[]>(initial.favorites);
  const [levels, setLevels] = useState<Record<string, PriceLevel[]>>(initial.levels);
  const [settings, setSettings] = useState<Settings>(initial.settings);

  const [quoteCache, setQuoteCache] = useState<Record<string, QuoteSnapshot>>(loadStoredQuotes);
  const [quotesProgress, setQuotesProgress] = useState<QuotesProgress>({
    running: false,
    done: 0,
    total: 0,
    failed: 0,
  });
  const [quotesTick, setQuotesTick] = useState(0);
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'error'>('connecting');

  const [chartData, setChartData] = useState<{ key: string; bars: Candle[] }>({
    key: '',
    bars: EMPTY_BARS,
  });
  const [chartError, setChartError] = useState<{ key: string; message: string } | null>(null);
  const [chartTick, setChartTick] = useState(0);

  const [portfolio, setPortfolio] = useState<Portfolio>(initial.portfolio);
  const [equity, setEquity] = useState<EquityPoint[]>(initial.equity);
  const [usdEurText, setUsdEurText] = useState(initial.usdEur);

  const [side, setSide] = useState<Side>('ACHAT');
  const [orderType, setOrderType] = useState<OrderType>('MARCHÉ');
  const [quantity, setQuantity] = useState('1');
  const [leverage, setLeverage] = useState('1');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [stopLossText, setStopLossText] = useState('');
  const [takeProfitText, setTakeProfitText] = useState('');
  const [confirmKey, setConfirmKey] = useState('');

  const [showMM20, setShowMM20] = useState(true);
  const [showMM50, setShowMM50] = useState(true);
  const [showMM100, setShowMM100] = useState(false);
  const [showMM200, setShowMM200] = useState(false);
  const [showEMA20, setShowEMA20] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRSI, setShowRSI] = useState(true);
  const [showMACD, setShowMACD] = useState(true);

  // Catalogue d'indicateurs : favoris et indicateurs actifs (sauvegardés)
  const [indPrefs, setIndPrefs] = useState<IndicatorPrefs>(loadIndicatorPrefs);
  const [indQuery, setIndQuery] = useState('');
  const [indOpen, setIndOpen] = useState(false);

  const [levelPrice, setLevelPrice] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [clock, setClock] = useState(() => Date.now());

  // Versions : chaque (re)création d'un graphique relance son effet de données.
  const [mainVersion, setMainVersion] = useState(0);
  const [rsiVersion, setRsiVersion] = useState(0);
  const [macdVersion, setMacdVersion] = useState(0);
  const [equityVersion, setEquityVersion] = useState(0);

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const macdContainerRef = useRef<HTMLDivElement>(null);
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const macdChartRef = useRef<IChartApi | null>(null);
  const equityChartRef = useRef<IChartApi | null>(null);

  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const sma20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const sma50Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const sma100Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const sma200Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const bollUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bollMiddleRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bollLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSignalRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdHistogramRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const equitySeriesRef = useRef<ISeriesApi<'Area'> | null>(null);

  const priceLinesRef = useRef<Map<number, PriceLineHandle>>(new Map());
  const fitKeyRef = useRef('');
  const periodRef = useRef<Period>(period);
  const barsRef = useRef<Candle[]>(EMPTY_BARS);

  const quoteCacheRef = useRef(quoteCache);
  const favoritesRef = useRef(favorites);
  const selectedRef = useRef(selectedAsset.symbol);
  const portfolioRef = useRef(portfolio);
  const chartDataRef = useRef(chartData);
  const forceQuotesRef = useRef(false);
  const marketOpenRef = useRef(false);
  const quoteBufferRef = useRef<Record<string, QuoteSnapshot>>({});
  const flushTimerRef = useRef<number | null>(null);
  const equityNowRef = useRef(STARTING_CASH);
  const liveSeenRef = useRef<Record<string, number>>({});
  const activeTabRef = useRef<Tab>('marches');

  /* ---------- valeurs dérivées ---------- */

  const usdEur = Number(usdEurText);
  const fx = Number.isFinite(usdEur) && usdEur > 0 ? usdEur : 0;

  const market = useMemo(() => getMarketStatus(clock), [clock]);
  const canTrade = market.open || settings.afterHours;

  const chartKey = `${selectedAsset.symbol}|${period}`;
  const bars = chartData.key === chartKey ? chartData.bars : EMPTY_BARS;
  const apiError = chartError?.key === chartKey ? chartError.message : '';
  const loading = chartData.key !== chartKey && !apiError;
  const lastBar = bars.length ? bars[bars.length - 1] : undefined;

  const selectedQuote = quoteCache[selectedAsset.symbol];
  const currentLevels = levels[selectedAsset.symbol] ?? [];

  const sectors = useMemo(
    () => ['Tous', ...Array.from(new Set(ASSETS.map((asset) => asset.sector))).sort()],
    [],
  );

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase();

    const list = ASSETS.filter((asset) => {
      if (sector !== 'Tous' && asset.sector !== sector) return false;
      if (favoritesOnly && !favorites.includes(asset.symbol)) return false;

      return (
        !query ||
        asset.symbol.toLowerCase().includes(query) ||
        asset.name.toLowerCase().includes(query)
      );
    });

    const direction = sort.dir === 'asc' ? 1 : -1;

    const valueOf = (asset: Asset): number | string | null => {
      const quote = quoteCache[asset.symbol];

      switch (sort.key) {
        case 'symbol':
          return asset.symbol;
        case 'name':
          return asset.name;
        case 'price':
          return quote?.last ?? null;
        case 'change':
          return quote?.changePct ?? null;
        default:
          return quote?.volume ?? null;
      }
    };

    return list.sort((a, b) => {
      const va = valueOf(a);
      const vb = valueOf(b);

      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;

      if (typeof va === 'string' && typeof vb === 'string') {
        return va.localeCompare(vb, 'fr') * direction;
      }

      return ((va as number) - (vb as number)) * direction;
    });
  }, [search, sector, favoritesOnly, favorites, sort, quoteCache]);

  const loadedQuotesCount = ASSETS.filter((asset) => quoteCache[asset.symbol]).length;

  // Indicateurs de base calculés une seule fois par jeu de bougies.
  const indicators = useMemo(() => {
    const sma20 = calculateSMA(bars, 20);
    const sma50 = calculateSMA(bars, 50);
    const sma100 = calculateSMA(bars, 100);
    const sma200 = calculateSMA(bars, 200);
    const ema20 = calculateEMA(bars, 20);
    const bollinger = calculateBollinger(bars);
    const rsi = calculateRSI(bars);
    const macd = calculateMACD(bars);
    const stochastic = calculateStochastic(bars);

    const lastOf = (list: { value: number }[]) =>
      list.length ? list[list.length - 1].value : null;

    return {
      sma20,
      sma50,
      sma100,
      sma200,
      ema20,
      bollinger,
      rsiAligned: alignLine(bars, rsi),
      macdAligned: alignLine(bars, macd.macd),
      signalAligned: alignLine(bars, macd.signal),
      histogramAligned: alignHistogram(bars, macd.histogram),
      volume: bars.map((bar) => ({
        time: bar.time,
        value: bar.volume,
        color: bar.close >= bar.open ? THEME.upSoft : THEME.downSoft,
      })),
      last: {
        rsi: lastOf(rsi),
        macd: lastOf(macd.macd),
        signal: lastOf(macd.signal),
        histogram: lastOf(macd.histogram),
        atr: calculateATR(bars),
        stochK: stochastic.k,
        stochD: stochastic.d,
        sma20: lastOf(sma20),
        sma50: lastOf(sma50),
        sma200: lastOf(sma200),
      },
    };
  }, [bars]);

  // Catalogue d'indicateurs : calcul des indicateurs actifs.
  const computedInd = useMemo(
    () =>
      indPrefs.active
        .map((id) => INDICATOR_MAP.get(id))
        .filter((def): def is IndicatorDef => def !== undefined)
        .map((def) => ({ def, data: def.compute(bars) })),
    [indPrefs.active, bars],
  );
  const overlayInd = useMemo(
    () => computedInd.filter((item) => item.def.placement === 'overlay'),
    [computedInd],
  );
  const paneInd = useMemo(
    () => computedInd.filter((item) => item.def.placement === 'pane'),
    [computedInd],
  );
  const searchResults = useMemo(() => searchIndicators(indQuery), [indQuery]);
  const indChipIds = [
    ...indPrefs.favorites,
    ...indPrefs.active.filter((id) => !indPrefs.favorites.includes(id)),
  ];

  const metrics = useMemo(() => {
    const usedMargin = portfolio.positions.reduce((sum, p) => sum + p.marginEUR, 0);
    const unrealized = portfolio.positions.reduce((sum, p) => sum + positionPnL(p, fx), 0);
    const exposure = portfolio.positions.reduce((sum, p) => sum + positionNotional(p, fx), 0);
    const totalEquity = portfolio.cashEUR + usedMargin + unrealized;

    const atRisk = portfolio.positions.filter((p) => {
      const left = p.marginEUR + positionPnL(p, fx);
      return left <= p.marginEUR * MARGIN_WARNING_RATIO;
    });

    return { usedMargin, unrealized, exposure, totalEquity, atRisk };
  }, [portfolio, fx]);

  const stats = useMemo(() => {
    const trades = portfolio.trades;
    const wins = trades.filter((trade) => trade.pnlEUR > 0);
    const losses = trades.filter((trade) => trade.pnlEUR < 0);

    const grossWin = wins.reduce((sum, trade) => sum + trade.pnlEUR, 0);
    const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.pnlEUR, 0));

    let peak = -Infinity;
    let maxDrawdown = 0;

    for (const point of equity) {
      peak = Math.max(peak, point.v);
      if (peak > 0) maxDrawdown = Math.max(maxDrawdown, (peak - point.v) / peak);
    }

    return {
      count: trades.length,
      winRate: trades.length ? (wins.length / trades.length) * 100 : null,
      avgWin: wins.length ? grossWin / wins.length : null,
      avgLoss: losses.length ? -grossLoss / losses.length : null,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
      best: trades.length ? Math.max(...trades.map((t) => t.pnlEUR)) : null,
      worst: trades.length ? Math.min(...trades.map((t) => t.pnlEUR)) : null,
      maxDrawdown: equity.length > 1 ? maxDrawdown * 100 : null,
    };
  }, [portfolio.trades, equity]);

  const pendingOrders = portfolio.orders.filter((order) => order.status === 'EN ATTENTE');
  const historyOrders = portfolio.orders.filter((order) => order.status !== 'EN ATTENTE');
  const totalPnL = metrics.totalEquity - STARTING_CASH;

  // Références synchronisées à chaque rendu.
  quoteCacheRef.current = quoteCache;
  favoritesRef.current = favorites;
  selectedRef.current = selectedAsset.symbol;
  portfolioRef.current = portfolio;
  chartDataRef.current = chartData;
  marketOpenRef.current = market.open;
  equityNowRef.current = metrics.totalEquity;
  periodRef.current = period;
  barsRef.current = bars;
  activeTabRef.current = activeTab;

  /* ---------- notifications ---------- */

  const notify = useCallback((text: string, kind: Notice['kind'] = 'info') => {
    const id = newId();

    setToasts((current) => [...current.slice(-3), { id, kind, text }]);

    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 6500);
  }, []);

  const pushNotices = useCallback(
    (list: Notice[]) => list.forEach((item) => notify(item.text, item.kind)),
    [notify],
  );

  /* =======================================================
     HORLOGE
     ======================================================= */

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  /* =======================================================
     PERSISTANCE (différée)
     ======================================================= */

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const state: StoredState = {
          version: 4,
          portfolio,
          favorites,
          levels,
          usdEur: usdEurText,
          settings,
          equity,
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        notify('Le navigateur n’a pas pu sauvegarder le portefeuille.', 'error');
      }
    }, 500);

    return () => window.clearTimeout(id);
  }, [portfolio, favorites, levels, usdEurText, settings, equity, notify]);

  useEffect(() => {
    const id = window.setInterval(() => {
      try {
        window.localStorage.setItem(QUOTES_STORAGE_KEY, JSON.stringify(quoteCacheRef.current));
      } catch {
        // Sauvegarde facultative.
      }
    }, 10_000);

    return () => window.clearInterval(id);
  }, []);

  // Favoris et indicateurs actifs
  useEffect(() => {
    saveIndicatorPrefs(indPrefs);
  }, [indPrefs]);

  /* =======================================================
     COURS : CHARGEMENT AUTOMATIQUE
     - instruments suivis (sélection, favoris, positions, ordres) :
       toutes les minutes pendant la séance, avec prix intraday
     - autres instruments : toutes les 5 minutes
     - mises à jour regroupées pour limiter les rendus
     ======================================================= */

  useEffect(() => {
    const id = window.setInterval(() => setQuotesTick((value) => value + 1), QUOTE_TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const force = forceQuotesRef.current;
    forceQuotesRef.current = false;

    const now = Date.now();
    const open = marketOpenRef.current;
    const current = portfolioRef.current;

    const held = new Set(current.positions.map((p) => p.symbol));
    current.orders.forEach((order) => {
      if (order.status === 'EN ATTENTE') held.add(order.symbol);
    });

    const watched = new Set<string>([
      selectedRef.current,
      ...favoritesRef.current,
      ...held,
    ]);

    const score = (symbol: string) =>
      (symbol === selectedRef.current ? 4 : 0) +
      (held.has(symbol) ? 2 : 0) +
      (favoritesRef.current.includes(symbol) ? 1 : 0);

    const ttl = (symbol: string) =>
      watched.has(symbol) && open ? PRIORITY_TTL_OPEN_MS : QUOTE_TTL_MS;

    const symbols = ASSETS.map((asset) => asset.symbol)
      .filter((symbol) => {
        if (now - (liveSeenRef.current[symbol] ?? 0) < LIVE_FRESH_MS) return false;
        if (force) return true;
        const cached = quoteCacheRef.current[symbol];
        return !cached || now - cached.fetchedAt > ttl(symbol) - 5000;
      })
      .sort((a, b) => score(b) - score(a));

    if (symbols.length === 0) return;

    const queue = [...symbols];
    let done = 0;
    let failed = 0;

    setQuotesProgress({ running: true, done: 0, total: symbols.length, failed: 0 });

    const flush = () => {
      flushTimerRef.current = null;
      const batch = quoteBufferRef.current;
      quoteBufferRef.current = {};

      const fresh = Date.now();
      for (const symbol of Object.keys(batch)) {
        if (fresh - (liveSeenRef.current[symbol] ?? 0) < LIVE_FRESH_MS) delete batch[symbol];
      }

      if (Object.keys(batch).length > 0) {
        setQuoteCache((cache) => ({ ...cache, ...batch }));
      }
    };

    async function worker() {
      while (queue.length > 0 && !controller.signal.aborted) {
        const symbol = queue.shift();
        if (!symbol) return;

        try {
          const quote = await fetchQuote(symbol, controller.signal, watched.has(symbol));
          if (controller.signal.aborted) return;

          quoteBufferRef.current[symbol] = quote;

          if (flushTimerRef.current === null) {
            flushTimerRef.current = window.setTimeout(flush, 400);
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          failed += 1;
          console.warn(`Cours indisponible pour ${symbol} :`, error);
        }

        done += 1;
        setQuotesProgress({ running: true, done, total: symbols.length, failed });
      }
    }

    void Promise.all(
      Array.from({ length: Math.min(QUOTE_CONCURRENCY, symbols.length) }, () => worker()),
    ).then(() => {
      if (controller.signal.aborted) return;
      setQuotesProgress({ running: false, done, total: symbols.length, failed });
    });

    return () => controller.abort();
  }, [quotesTick]);

  function refreshAllQuotes() {
    forceQuotesRef.current = true;
    setQuotesTick((value) => value + 1);
  }

  /* =======================================================
     FLUX DIRECT : dernier prix chaque seconde (séance ouverte)
     - une seule requête pour tous les symboles suivis
     - onglet Marchés : tous les instruments
     - recul progressif en cas d'erreur (429, serveur coupé)
     ======================================================= */

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let backoff = 0;

    const symbolsToPoll = () => {
      if (activeTabRef.current === 'marches') return ASSETS.map((asset) => asset.symbol);

      const wanted = new Set<string>([selectedRef.current]);
      portfolioRef.current.positions.forEach((p) => wanted.add(p.symbol));
      portfolioRef.current.orders.forEach((o) => {
        if (o.status === 'EN ATTENTE') wanted.add(o.symbol);
      });
      favoritesRef.current.forEach((symbol) => wanted.add(symbol));

      return Array.from(wanted).slice(0, LIVE_MAX_SYMBOLS);
    };

    const tick = async () => {
      if (controller.signal.aborted) return;

      let wait = marketOpenRef.current ? LIVE_INTERVAL_OPEN_MS : LIVE_INTERVAL_CLOSED_MS;

      if (document.hidden) {
        timer = window.setTimeout(tick, 2000);
        return;
      }

      try {
        const snapshots = await fetchSnapshots(symbolsToPoll(), controller.signal);
        if (controller.signal.aborted) return;

        const now = Date.now();
        const cache = quoteCacheRef.current;
        const batch: Record<string, QuoteSnapshot> = {};

        for (const [symbol, snap] of Object.entries(snapshots)) {
          if (!Number.isFinite(snap.price) || snap.price <= 0) continue;

          liveSeenRef.current[symbol] = now;

          const before = cache[symbol];
          const previousClose = snap.prevClose ?? before?.previousClose ?? null;

          const next: QuoteSnapshot = {
            last: snap.price,
            changePct:
              previousClose && previousClose > 0
                ? ((snap.price - previousClose) / previousClose) * 100
                : (before?.changePct ?? null),
            open: snap.open ?? before?.open ?? snap.price,
            high: Math.max(snap.high ?? before?.high ?? snap.price, snap.price),
            low: Math.min(snap.low ?? before?.low ?? snap.price, snap.price),
            previousClose,
            volume: snap.volume ?? before?.volume ?? 0,
            updatedAt: new Date(now).toLocaleString('fr-FR'),
            fetchedAt: now,
            intraday: true,
            live: true,
          };

          if (
            before?.live &&
            before.last === next.last &&
            before.changePct === next.changePct &&
            before.high === next.high &&
            before.low === next.low &&
            before.volume === next.volume
          ) {
            continue;
          }

          batch[symbol] = next;
        }

        if (Object.keys(batch).length > 0) {
          setQuoteCache((current) => ({ ...current, ...batch }));
        }

        backoff = 0;
        setLiveStatus('live');
      } catch (error) {
        if (controller.signal.aborted) return;

        backoff = Math.min(backoff === 0 ? 2000 : backoff * 2, LIVE_MAX_BACKOFF_MS);
        wait = backoff;
        setLiveStatus('error');
        console.warn('Flux direct indisponible :', error);
      }

      timer = window.setTimeout(tick, wait);
    };

    void tick();

    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  /* =======================================================
     HISTORIQUE DU GRAPHIQUE (avec actualisation silencieuse)
     ======================================================= */

  useEffect(() => {
    if (activeTab !== 'graphique') return;

    const id = window.setInterval(
      () => setChartTick((value) => value + 1),
      market.open ? 30_000 : 5 * 60_000,
    );

    return () => window.clearInterval(id);
  }, [activeTab, market.open]);

  useEffect(() => {
    const controller = new AbortController();
    const symbol = selectedAsset.symbol;
    const key = `${symbol}|${period}`;
    const isRefresh = chartDataRef.current.key === key;

    fetchHistoryCached(symbol, period, controller.signal, isRefresh ? 0 : HISTORY_TTL_MS)
      .then((candles) => {
        if (controller.signal.aborted) return;
        setChartData({ key, bars: candles });
        setChartError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (chartDataRef.current.key === key) return; // on garde les données affichées

        setChartError({
          key,
          message: error instanceof Error ? error.message : 'Erreur inconnue de chargement.',
        });
      });

    return () => controller.abort();
  }, [selectedAsset.symbol, period, chartTick]);

  /* =======================================================
     MOTEUR D'EXÉCUTION : ordres, SL/TP, liquidation
     ======================================================= */

  useEffect(() => {
    if (fx <= 0) return;

    const current = portfolioRef.current;
    const result = processPortfolio(current, quoteCache, fx, canTrade, Date.now());

    if (result.portfolio !== current) {
      portfolioRef.current = result.portfolio;
      setPortfolio(result.portfolio);
    }

    if (result.notices.length) pushNotices(result.notices);
  }, [quoteCache, fx, canTrade, clock, pushNotices]);

  /* =======================================================
     COURBE D'ÉQUITÉ
     ======================================================= */

  useEffect(() => {
    const now = Date.now();

    setEquity((current) => {
      const last = current[current.length - 1];
      if (last && now - last.t < 60_000) return current;

      let next = [...current, { t: now, v: equityNowRef.current }];

      if (next.length > MAX_EQUITY_POINTS) {
        const half = Math.floor(next.length / 2);
        next = [...next.slice(0, half).filter((_, i) => i % 2 === 0), ...next.slice(half)];
      }

      return next;
    });
  }, [clock]);

  /* =======================================================
     GRAPHIQUE PRINCIPAL
     ======================================================= */

  useEffect(() => {
    if (activeTab !== 'graphique') return;

    const element = mainContainerRef.current;
    if (!element) return;

    const chart = createChart(
      element,
      chartOptions(element, Math.max(element.clientHeight, 360), {
        crosshair: { mode: CrosshairMode.Normal },
        rightPriceScale: {
          borderColor: THEME.border,
          minimumWidth: 70,
          scaleMargins: { top: 0.06, bottom: 0.22 },
        },
        localization: {
          timeFormatter: (time: Time) => {
            if (typeof time !== 'number') return '';
            const date = new Date(time * 1000);
            return INTRADAY.includes(periodRef.current)
              ? nyFull.format(date)
              : utcDay.format(date);
          },
        },
        timeScale: {
          borderColor: THEME.border,
          timeVisible: true,
          secondsVisible: false,
          rightOffset: 4,
          barSpacing: 7,
          minBarSpacing: 2,
          tickMarkFormatter: (time: Time, type: TickMarkType) => {
            if (typeof time !== 'number') return null;
            const date = new Date(time * 1000);
            const clockType =
              type === TickMarkType.Time || type === TickMarkType.TimeWithSeconds;

            if (INTRADAY.includes(periodRef.current)) {
              return clockType ? nyIntraday.format(date) : nyDay.format(date);
            }

            return clockType ? null : utcDay.format(date).replace(/ 2\d$/, '');
          },
        },
      }),
    );

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: THEME.up,
      downColor: THEME.down,
      borderUpColor: THEME.up,
      borderDownColor: THEME.down,
      wickUpColor: THEME.up,
      wickDownColor: THEME.down,
    });

    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

    const line = (color: string, title: string, width: 1 | 2 = 2) =>
      chart.addSeries(LineSeries, {
        color,
        lineWidth: width,
        title,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

    mainChartRef.current = chart;
    candleSeriesRef.current = candles;
    volumeSeriesRef.current = volume;

    sma20Ref.current = line('#f0c35a', 'MM20');
    sma50Ref.current = line('#5eb0f0', 'MM50');
    sma100Ref.current = line('#b79af7', 'MM100');
    sma200Ref.current = line('#f27fab', 'MM200');
    ema20Ref.current = line('#47d7be', 'EMA20');
    bollUpperRef.current = line('#8e95f0', '', 1);
    bollMiddleRef.current = line('#7c8db3', '', 1);
    bollLowerRef.current = line('#8e95f0', '', 1);

    fitKeyRef.current = '';

    const showLegend = (bar: Candle | CandlestickData<Time> | undefined) => {
      const legend = legendRef.current;
      if (!legend) return;

      if (!bar) {
        legend.textContent = '';
        return;
      }

      const close = bar.close;
      const change = bar.open ? ((close - bar.open) / bar.open) * 100 : 0;

      legend.textContent =
        `Ouv. ${bar.open.toFixed(2)}   Haut ${bar.high.toFixed(2)}   ` +
        `Bas ${bar.low.toFixed(2)}   Clôt. ${close.toFixed(2)}   ${percentFormat(change)}`;
    };

    chart.subscribeCrosshairMove((param) => {
      const hovered = param.seriesData.get(candles) as CandlestickData<Time> | undefined;
      showLegend(hovered ?? barsRef.current[barsRef.current.length - 1]);
    });

    const stopWatching = watchSize(element, chart, 320);

    setMainVersion((value) => value + 1);

    return () => {
      stopWatching();
      chart.remove();

      mainChartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      sma20Ref.current = null;
      sma50Ref.current = null;
      sma100Ref.current = null;
      sma200Ref.current = null;
      ema20Ref.current = null;
      bollUpperRef.current = null;
      bollMiddleRef.current = null;
      bollLowerRef.current = null;

      priceLinesRef.current.clear();
    };
  }, [activeTab]);

  /* ---------- RSI ---------- */

  useEffect(() => {
    if (activeTab !== 'graphique' || !showRSI) return;

    const element = rsiContainerRef.current;
    if (!element) return;

    const chart = createChart(
      element,
      chartOptions(element, 130, {
        rightPriceScale: {
          borderColor: THEME.border,
          minimumWidth: 70,
          scaleMargins: { top: 0.1, bottom: 0.1 },
        },
        timeScale: { visible: false, rightOffset: 4 },
        handleScroll: false,
        handleScale: false,
      }),
    );

    const series = chart.addSeries(LineSeries, {
      color: '#b59cff',
      lineWidth: 2,
      title: 'RSI',
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    series.createPriceLine({
      price: 70,
      color: THEME.down,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
    series.createPriceLine({
      price: 30,
      color: THEME.up,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });

    rsiChartRef.current = chart;
    rsiSeriesRef.current = series;

    const stopWatching = watchSize(element, chart, 100);

    setRsiVersion((value) => value + 1);

    return () => {
      stopWatching();
      chart.remove();
      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
    };
  }, [activeTab, showRSI]);

  /* ---------- MACD ---------- */

  useEffect(() => {
    if (activeTab !== 'graphique' || !showMACD) return;

    const element = macdContainerRef.current;
    if (!element) return;

    const chart = createChart(
      element,
      chartOptions(element, 140, {
        rightPriceScale: { borderColor: THEME.border, minimumWidth: 70 },
        timeScale: { visible: false, rightOffset: 4 },
        handleScroll: false,
        handleScale: false,
      }),
    );

    const histogram = chart.addSeries(HistogramSeries, {
      priceLineVisible: false,
      lastValueVisible: false,
      base: 0,
    });

    const macdLine = chart.addSeries(LineSeries, {
      color: '#5eb0f0',
      lineWidth: 2,
      title: 'MACD',
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    const signalLine = chart.addSeries(LineSeries, {
      color: '#f0c35a',
      lineWidth: 2,
      title: 'Signal',
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    macdChartRef.current = chart;
    macdHistogramRef.current = histogram;
    macdLineRef.current = macdLine;
    macdSignalRef.current = signalLine;

    const stopWatching = watchSize(element, chart, 100);

    setMacdVersion((value) => value + 1);

    return () => {
      stopWatching();
      chart.remove();
      macdChartRef.current = null;
      macdHistogramRef.current = null;
      macdLineRef.current = null;
      macdSignalRef.current = null;
    };
  }, [activeTab, showMACD]);

  /* ---------- Données du graphique principal ---------- */

  useEffect(() => {
    const candles = candleSeriesRef.current;
    const chart = mainChartRef.current;

    if (activeTab !== 'graphique' || !candles || !chart) return;

    if (!bars.length) {
      candles.setData([]);
      volumeSeriesRef.current?.setData([]);
      [
        sma20Ref,
        sma50Ref,
        sma100Ref,
        sma200Ref,
        ema20Ref,
        bollUpperRef,
        bollMiddleRef,
        bollLowerRef,
      ].forEach((ref) => ref.current?.setData([]));

      if (legendRef.current) legendRef.current.textContent = '';
      return;
    }

    candles.setData(
      bars.map((bar) => ({
        time: bar.time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })),
    );

    volumeSeriesRef.current?.setData(indicators.volume);
    sma20Ref.current?.setData(indicators.sma20);
    sma50Ref.current?.setData(indicators.sma50);
    sma100Ref.current?.setData(indicators.sma100);
    sma200Ref.current?.setData(indicators.sma200);
    ema20Ref.current?.setData(indicators.ema20);
    bollUpperRef.current?.setData(indicators.bollinger.upper);
    bollMiddleRef.current?.setData(indicators.bollinger.middle);
    bollLowerRef.current?.setData(indicators.bollinger.lower);

    const latest = bars[bars.length - 1];
    if (legendRef.current && !legendRef.current.textContent) {
      legendRef.current.textContent =
        `Ouv. ${latest.open.toFixed(2)}   Haut ${latest.high.toFixed(2)}   ` +
        `Bas ${latest.low.toFixed(2)}   Clôt. ${latest.close.toFixed(2)}`;
    }

    // Le zoom n'est réinitialisé que lorsqu'on change d'instrument ou de période,
    // pas à chaque actualisation ni quand on affiche/masque un indicateur.
    if (fitKeyRef.current !== chartKey) {
      fitKeyRef.current = chartKey;

      const visible = INITIAL_VISIBLE[period];

      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, bars.length - visible),
        to: bars.length + 3,
      });
    }
  }, [bars, indicators, activeTab, mainVersion, chartKey, period]);

  // La dernière bougie suit le prix direct (séance ouverte uniquement).
  useEffect(() => {
    const series = candleSeriesRef.current;
    const last = barsRef.current[barsRef.current.length - 1];
    const price = selectedQuote?.live ? selectedQuote.last : undefined;

    if (activeTab !== 'graphique' || !series || !last || price === undefined || !market.open) return;

    series.update({
      time: last.time,
      open: last.open,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
    });
  }, [selectedQuote?.last, selectedQuote?.live, bars, activeTab, market.open, mainVersion]);

  useEffect(() => {
    if (activeTab !== 'graphique') return;
    rsiSeriesRef.current?.setData(indicators.rsiAligned);
  }, [indicators, activeTab, rsiVersion]);

  useEffect(() => {
    if (activeTab !== 'graphique') return;
    macdLineRef.current?.setData(indicators.macdAligned);
    macdSignalRef.current?.setData(indicators.signalAligned);
    macdHistogramRef.current?.setData(indicators.histogramAligned);
  }, [indicators, activeTab, macdVersion]);

  /* ---------- Synchronisation du zoom RSI / MACD ---------- */

  useEffect(() => {
    const main = mainChartRef.current;
    if (activeTab !== 'graphique' || !main) return;

    const followers = [rsiChartRef.current, macdChartRef.current].filter(
      (chart): chart is IChartApi => chart !== null,
    );

    const sync = (range: LogicalRange | null) => {
      if (!range) return;
      followers.forEach((chart) => chart.timeScale().setVisibleLogicalRange(range));
    };

    main.timeScale().subscribeVisibleLogicalRangeChange(sync);
    sync(main.timeScale().getVisibleLogicalRange());

    return () => main.timeScale().unsubscribeVisibleLogicalRangeChange(sync);
  }, [activeTab, mainVersion, rsiVersion, macdVersion, showRSI, showMACD, bars]);

  /* ---------- Visibilité des surcouches ---------- */

  useEffect(() => {
    sma20Ref.current?.applyOptions({ visible: showMM20 });
    sma50Ref.current?.applyOptions({ visible: showMM50 });
    sma100Ref.current?.applyOptions({ visible: showMM100 });
    sma200Ref.current?.applyOptions({ visible: showMM200 });
    ema20Ref.current?.applyOptions({ visible: showEMA20 });
    bollUpperRef.current?.applyOptions({ visible: showBollinger });
    bollMiddleRef.current?.applyOptions({ visible: showBollinger });
    bollLowerRef.current?.applyOptions({ visible: showBollinger });
    volumeSeriesRef.current?.applyOptions({ visible: showVolume });
  }, [
    showMM20,
    showMM50,
    showMM100,
    showMM200,
    showEMA20,
    showBollinger,
    showVolume,
    activeTab,
    mainVersion,
  ]);

  /* ---------- Indicateurs du catalogue affichés sur le graphique principal ---------- */

  useEffect(() => {
    const chart = mainChartRef.current;
    if (activeTab !== 'graphique' || !chart) return;

    const created: ISeriesApi<'Line'>[] = [];

    for (const { def, data } of overlayInd) {
      for (const spec of def.series) {
        const series = chart.addSeries(LineSeries, {
          color: spec.color,
          lineWidth: spec.width ?? 1,
          lineStyle: spec.dashed ? LineStyle.Dashed : LineStyle.Solid,
          lineVisible: !spec.dots,
          pointMarkersVisible: Boolean(spec.dots),
          pointMarkersRadius: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });

        series.setData(toLineData(bars, data[spec.key]));
        created.push(series);
      }
    }

    return () => {
      created.forEach((series) => {
        try {
          chart.removeSeries(series);
        } catch {
          // Graphique déjà détruit.
        }
      });
    };
  }, [overlayInd, bars, activeTab, mainVersion]);

  /* ---------- Supports et résistances ---------- */

  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series || activeTab !== 'graphique') return;

    for (const handle of priceLinesRef.current.values()) {
      try {
        series.removePriceLine(handle);
      } catch {
        // Ligne déjà supprimée avec l'ancien graphique.
      }
    }

    const next = new Map<number, PriceLineHandle>();

    for (const level of currentLevels) {
      next.set(
        level.id,
        series.createPriceLine({
          price: level.price,
          color: level.type === 'SUPPORT' ? THEME.up : THEME.down,
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: level.type === 'SUPPORT' ? 'Support' : 'Résistance',
        }),
      );
    }

    priceLinesRef.current = next;
  }, [currentLevels, activeTab, mainVersion]);

  /* ---------- Courbe d'équité (onglet portefeuille) ---------- */

  useEffect(() => {
    if (activeTab !== 'portefeuille') return;

    const element = equityContainerRef.current;
    if (!element) return;

    const chart = createChart(
      element,
      chartOptions(element, Math.max(element.clientHeight, 200), {
        rightPriceScale: { borderColor: THEME.border, minimumWidth: 70 },
        timeScale: {
          borderColor: THEME.border,
          timeVisible: true,
          secondsVisible: false,
        },
        localization: {
          priceFormatter: (price: number) => moneyEUR(price),
        },
      }),
    );

    const series = chart.addSeries(AreaSeries, {
      lineColor: THEME.accent,
      topColor: 'rgba(122,162,255,0.25)',
      bottomColor: 'rgba(122,162,255,0)',
      lineWidth: 2,
      priceLineVisible: false,
    });

    equityChartRef.current = chart;
    equitySeriesRef.current = series;

    const stopWatching = watchSize(element, chart, 180);

    setEquityVersion((value) => value + 1);

    return () => {
      stopWatching();
      chart.remove();
      equityChartRef.current = null;
      equitySeriesRef.current = null;
    };
  }, [activeTab]);

  useEffect(() => {
    const series = equitySeriesRef.current;
    if (activeTab !== 'portefeuille' || !series) return;

    series.setData(
      equity.map((point) => ({
        time: Math.floor(point.t / 1000) as UTCTimestamp,
        value: point.v,
      })),
    );

    equityChartRef.current?.timeScale().fitContent();
  }, [equity, activeTab, equityVersion]);

  /* =======================================================
     ACTIONS
     ======================================================= */

  function selectAsset(asset: Asset) {
    setSelectedAsset(asset);
    setActiveTab('graphique');
  }

  function toggleFavorite(symbol: string) {
    setFavorites((current) =>
      current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol],
    );
  }

  function toggleIndicator(id: string) {
    setIndPrefs((current) => ({
      ...current,
      active: current.active.includes(id)
        ? current.active.filter((item) => item !== id)
        : [...current.active, id],
    }));
  }

  function toggleIndicatorFavorite(id: string) {
    setIndPrefs((current) => ({
      ...current,
      favorites: current.favorites.includes(id)
        ? current.favorites.filter((item) => item !== id)
        : [...current.favorites, id],
    }));
  }

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'symbol' || key === 'name' ? 'asc' : 'desc' },
    );
  }

  function addPriceLevel(type: LevelType) {
    const value = parseDecimal(levelPrice);

    if (!Number.isFinite(value) || value <= 0) {
      notify('Entre un prix valide pour le niveau.', 'error');
      return;
    }

    const symbol = selectedAsset.symbol;

    setLevels((current) => ({
      ...current,
      [symbol]: [...(current[symbol] ?? []), { id: newId(), type, price: value }],
    }));

    setLevelPrice('');
  }

  function removePriceLevel(id: number) {
    const symbol = selectedAsset.symbol;

    setLevels((current) => ({
      ...current,
      [symbol]: (current[symbol] ?? []).filter((item) => item.id !== id),
    }));
  }

  /* ---------- ordres ---------- */

  const quantityNumber = Number(quantity);
  const leverageNumber = Number(leverage);
  const limitNumber = parseDecimal(limitPrice);
  const stopNumber = parseDecimal(stopPrice);

  const draftKey = [
    selectedAsset.symbol,
    side,
    orderType,
    quantity,
    leverage,
    limitPrice,
    stopPrice,
    stopLossText,
    takeProfitText,
  ].join('|');

  const awaitingConfirmation = confirmKey === draftKey;

  const refPrice = selectedQuote?.last ?? lastBar?.close;
  const direction = side === 'ACHAT' ? 1 : -1;

  let estimatedPrice: number | undefined;

  if (refPrice) {
    if (orderType === 'MARCHÉ') estimatedPrice = direction === 1 ? askOf(refPrice) : bidOf(refPrice);
    else if (orderType === 'STOP') estimatedPrice = stopNumber > 0 ? stopNumber : undefined;
    else estimatedPrice = limitNumber > 0 ? limitNumber : undefined;
  }

  const existingPosition = portfolio.positions.find((p) => p.symbol === selectedAsset.symbol);

  const closingQty =
    existingPosition && Math.sign(existingPosition.quantity) !== direction && quantityNumber > 0
      ? Math.min(quantityNumber, Math.abs(existingPosition.quantity))
      : 0;

  const openingQty = quantityNumber > 0 ? quantityNumber - closingQty : 0;

  const previewNotional =
    estimatedPrice && quantityNumber > 0 && fx > 0 ? quantityNumber * estimatedPrice * fx : 0;

  const previewMargin =
    estimatedPrice && fx > 0 && leverageNumber > 0
      ? (openingQty * estimatedPrice * fx) / leverageNumber
      : 0;

  const previewFee = previewNotional > 0 ? feeFor(previewNotional) : 0;

  const rawLiquidation =
    estimatedPrice && openingQty > 0 && fx > 0
      ? estimatedPrice +
        direction * -1 * ((1 - LIQ_RATIO) * previewMargin) / (openingQty * fx)
      : undefined;

  const liquidationPrice = rawLiquidation !== undefined && rawLiquidation > 0 ? rawLiquidation : undefined;

  // Variation défavorable qui liquide la position (au-dessus de 20x).
  const liqMovePct = leverageNumber > 20 ? ((1 - LIQ_RATIO) / leverageNumber) * 100 : null;

  // Quantité maximale : marge + frais ≤ liquidités (minimum de frais inclus).
  const maxPriceUSD =
    estimatedPrice ?? (refPrice ? (direction === 1 ? askOf(refPrice) : bidOf(refPrice)) : undefined);

  let maxQuantity = 0;

  if (maxPriceUSD && fx > 0 && leverageNumber > 0) {
    const priceEUR = maxPriceUSD * fx;
    const closable =
      existingPosition && Math.sign(existingPosition.quantity) !== direction
        ? Math.abs(existingPosition.quantity)
        : 0;
    const freed =
      existingPosition && closable > 0
        ? existingPosition.marginEUR + positionPnL(existingPosition, fx)
        : 0;
    const available = portfolio.cashEUR + freed;

    const byMinFee = closable + ((available - MIN_FEE_EUR) * leverageNumber) / priceEUR;
    const byRateFee =
      (available + (closable * priceEUR) / leverageNumber) /
      (priceEUR * (FEE_RATE + 1 / leverageNumber));

    const opening = Math.max(0, Math.min(byMinFee, byRateFee) - closable) * MAX_SAFETY;
    maxQuantity = Math.floor((closable + opening) * 1000) / 1000;
  }

  function submitOrder() {
    const price = selectedQuote?.last ?? lastBar?.close;

    if (!price || !Number.isFinite(price)) {
      notify('Aucun cours disponible pour cet instrument.', 'error');
      return;
    }

    if (fx <= 0) {
      notify('Entre un taux USD/EUR valide.', 'error');
      return;
    }

    if (!Number.isFinite(quantityNumber) || quantityNumber <= 0) {
      notify('La quantité doit être supérieure à zéro.', 'error');
      return;
    }

    if (!LEVERAGES.includes(leverageNumber)) {
      notify('Levier invalide.', 'error');
      return;
    }

    const needsLimit = orderType === 'LIMITE' || orderType === 'STOP-LIMITE';
    const needsStop = orderType === 'STOP' || orderType === 'STOP-LIMITE';

    if (needsLimit && !(limitNumber > 0)) {
      notify('Renseigne un prix limite valide.', 'error');
      return;
    }

    if (needsStop) {
      if (!(stopNumber > 0)) {
        notify('Renseigne un prix de déclenchement valide.', 'error');
        return;
      }

      if (side === 'ACHAT' && stopNumber <= price) {
        notify('Un stop d’achat doit être au-dessus du cours actuel.', 'error');
        return;
      }

      if (side === 'VENTE' && stopNumber >= price) {
        notify('Un stop de vente doit être en dessous du cours actuel.', 'error');
        return;
      }
    }

    const stopLoss = stopLossText.trim() ? parseDecimal(stopLossText) : undefined;
    const takeProfit = takeProfitText.trim() ? parseDecimal(takeProfitText) : undefined;

    if (
      (stopLoss !== undefined && !(stopLoss > 0)) ||
      (takeProfit !== undefined && !(takeProfit > 0))
    ) {
      notify('Stop-loss ou take-profit invalide.', 'error');
      return;
    }

    const reference = estimatedPrice ?? price;

    if (side === 'ACHAT') {
      if (stopLoss !== undefined && stopLoss >= reference) {
        notify('Pour un achat, le stop-loss doit être sous le prix d’entrée.', 'error');
        return;
      }
      if (takeProfit !== undefined && takeProfit <= reference) {
        notify('Pour un achat, le take-profit doit être au-dessus du prix d’entrée.', 'error');
        return;
      }
    } else {
      if (stopLoss !== undefined && stopLoss <= reference) {
        notify('Pour une vente à découvert, le stop-loss doit être au-dessus du prix d’entrée.', 'error');
        return;
      }
      if (takeProfit !== undefined && takeProfit >= reference) {
        notify('Pour une vente à découvert, le take-profit doit être sous le prix d’entrée.', 'error');
        return;
      }
    }

    if (!awaitingConfirmation) {
      setConfirmKey(draftKey);
      return;
    }

    setConfirmKey('');

    const order: Order = {
      id: newId(),
      symbol: selectedAsset.symbol,
      name: selectedAsset.name,
      side,
      type: orderType,
      quantity: quantityNumber,
      leverage: leverageNumber,
      triggerPrice: needsStop ? stopNumber : undefined,
      limitPrice: needsLimit ? limitNumber : undefined,
      stopLoss,
      takeProfit,
      stopTriggered: false,
      status: 'EN ATTENTE',
      createdAt: new Date().toLocaleString('fr-FR'),
    };

    const withOrder: Portfolio = {
      ...portfolio,
      orders: [order, ...portfolio.orders].slice(0, MAX_ORDERS),
    };

    const quotes = quoteCache[order.symbol]
      ? quoteCache
      : lastBar
        ? { ...quoteCache, [order.symbol]: synthQuote(lastBar) }
        : quoteCache;

    const result = processPortfolio(withOrder, quotes, fx, canTrade, Date.now());

    setPortfolio(result.portfolio);
    portfolioRef.current = result.portfolio;

    const stillPending = result.portfolio.orders.find(
      (item) => item.id === order.id && item.status === 'EN ATTENTE',
    );

    if (result.notices.length) pushNotices(result.notices);

    if (stillPending) {
      notify(
        !canTrade
          ? 'Marché fermé : l’ordre part à l’ouverture de la séance.'
          : orderType === 'MARCHÉ'
            ? 'Ordre enregistré.'
            : 'Ordre enregistré : il sera exécuté dès que le seuil est atteint.',
        'info',
      );
    }
  }

  function cancelOrder(id: number) {
    setPortfolio((current) => ({
      ...current,
      orders: current.orders.map((order) =>
        order.id === id && order.status === 'EN ATTENTE'
          ? { ...order, status: 'ANNULÉ' as const }
          : order,
      ),
    }));
  }

  function closePositionManually(symbol: string) {
    const position = portfolio.positions.find((item) => item.symbol === symbol);
    if (!position) return;

    if (!canTrade) {
      notify('Marché fermé : la clôture n’est possible qu’en séance.', 'error');
      return;
    }

    if (fx <= 0) {
      notify('Entre un taux USD/EUR valide.', 'error');
      return;
    }

    const price = quoteCache[symbol]?.last ?? position.lastPriceUSD;
    const result = closePosition(portfolio, position, price, fx, Date.now(), 'Clôture manuelle');

    setPortfolio(result.portfolio);
    notify(result.message, result.ok ? 'success' : 'error');
  }

  function updatePositionLevel(
    symbol: string,
    field: 'stopLoss' | 'takeProfit',
    value: number | undefined,
  ) {
    const position = portfolio.positions.find((item) => item.symbol === symbol);
    if (!position) return;

    const price = position.lastPriceUSD;
    const long = position.quantity > 0;

    if (value !== undefined) {
      const wrongSide =
        field === 'stopLoss' ? (long ? value >= price : value <= price) : long ? value <= price : value >= price;

      if (wrongSide) {
        notify(
          field === 'stopLoss'
            ? `Le stop-loss doit être ${long ? 'sous' : 'au-dessus du'} cours actuel.`
            : `Le take-profit doit être ${long ? 'au-dessus du' : 'sous le'} cours actuel.`,
          'error',
        );
        return;
      }
    }

    setPortfolio((current) => ({
      ...current,
      positions: current.positions.map((item) =>
        item.symbol === symbol ? { ...item, [field]: value } : item,
      ),
    }));
  }

  function resetPortfolio() {
    const accepted = window.confirm(
      'Réinitialiser le portefeuille à 100 000 € et effacer positions, ordres, historique et courbe ?',
    );

    if (!accepted) return;

    const fresh = emptyPortfolio();
    portfolioRef.current = fresh;

    setPortfolio(fresh);
    setEquity([]);
    notify('Portefeuille réinitialisé.', 'success');
  }

  function exportData() {
    const state: StoredState = {
      version: 4,
      portfolio,
      favorites,
      levels,
      usdEur: usdEurText,
      settings,
      equity,
    };

    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `trading-station-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();

    URL.revokeObjectURL(url);
    notify('Sauvegarde exportée.', 'success');
  }

  function importData(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) return;

    file
      .text()
      .then((text) => {
        const parsed = JSON.parse(text) as Partial<StoredState>;
        const imported = sanitizePortfolio(parsed.portfolio, fx || Number(DEFAULT_USD_EUR));

        if (!imported) throw new Error('format invalide');

        if (!window.confirm('Remplacer le portefeuille actuel par cette sauvegarde ?')) return;

        portfolioRef.current = imported;
        setPortfolio(imported);

        if (Array.isArray(parsed.favorites)) {
          setFavorites(parsed.favorites.filter((s) => ASSET_SYMBOLS.has(s)));
        }
        if (parsed.levels && typeof parsed.levels === 'object') setLevels(parsed.levels);
        if (typeof parsed.usdEur === 'string') setUsdEurText(parsed.usdEur);
        if (Array.isArray(parsed.equity)) setEquity(parsed.equity);

        notify('Sauvegarde importée.', 'success');
      })
      .catch(() => notify('Fichier de sauvegarde illisible.', 'error'));
  }

  /* =======================================================
     VALEURS D'AFFICHAGE
     ======================================================= */

  const chartPrice = selectedQuote?.last ?? lastBar?.close;
  const dailyVariation = selectedQuote?.changePct ?? null;

  // Titre de l'onglet : symbole et prix courant
  useEffect(() => {
    const priceText = chartPrice !== undefined ? moneyUSD(chartPrice) : null;
    document.title = priceText
      ? `${selectedAsset.symbol} ${priceText} · Trading Station`
      : `${selectedAsset.symbol} · Trading Station`;
  }, [selectedAsset.symbol, chartPrice]);

  const quotesStatusText = quotesProgress.running
    ? `Actualisation… ${quotesProgress.done}/${quotesProgress.total}`
    : quotesProgress.failed > 0
      ? `${loadedQuotesCount}/${ASSETS.length} cours · ${quotesProgress.failed} indisponible(s)`
      : `${loadedQuotesCount}/${ASSETS.length} cours à jour`;

  const liveActive = liveStatus === 'live' && selectedQuote?.live;

  const quoteAgeText = liveActive
    ? market.open
      ? 'En direct · actualisé chaque seconde'
      : 'En direct · marché fermé, actualisé toutes les 5 s'
    : selectedQuote
      ? `${selectedQuote.intraday ? 'Prix 5 min' : 'Clôture journalière'}, mis à jour il y a ${formatDuration(clock - selectedQuote.fetchedAt)}`
      : quotesProgress.running
        ? 'Chargement du cours…'
        : 'Cours non chargé';

  const navItems: { id: Tab; label: string }[] = [
    { id: 'marches', label: 'Marchés' },
    { id: 'graphique', label: 'Graphique' },
    { id: 'portefeuille', label: 'Portefeuille' },
    { id: 'ordres', label: 'Ordres' },
  ];

  const overlayOptions = [
    { label: 'MM 20', active: showMM20, toggle: () => setShowMM20((v) => !v), color: '#f0c35a' },
    { label: 'MM 50', active: showMM50, toggle: () => setShowMM50((v) => !v), color: '#5eb0f0' },
    { label: 'MM 100', active: showMM100, toggle: () => setShowMM100((v) => !v), color: '#b79af7' },
    { label: 'MM 200', active: showMM200, toggle: () => setShowMM200((v) => !v), color: '#f27fab' },
    { label: 'EMA 20', active: showEMA20, toggle: () => setShowEMA20((v) => !v), color: '#47d7be' },
    { label: 'Bollinger', active: showBollinger, toggle: () => setShowBollinger((v) => !v), color: '#8e95f0' },
    { label: 'Volume', active: showVolume, toggle: () => setShowVolume((v) => !v), color: '#7c8db3' },
  ];

  const sortHeader = (key: SortKey, label: string, numeric = false) => (
    <th
      className={numeric ? 'num' : ''}
      aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" className="th-sort" onClick={() => toggleSort(key)}>
        {label}
        <span aria-hidden="true">{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
      </button>
    </th>
  );

  /* =======================================================
     RENDU
     ======================================================= */

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">T</div>
          <div>
            <div className="brand-name">Trading Station</div>
          </div>
        </div>

        <nav className="tabs" aria-label="Navigation principale">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`tab ${activeTab === item.id ? 'active' : ''}`}
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
            >
              {item.label}
              {item.id === 'ordres' && pendingOrders.length > 0 && (
                <span className="tab-count">{pendingOrders.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="header-meta">
          <span
            className={`live-pill ${liveStatus}`}
            title={
              liveStatus === 'live'
                ? 'Prix rafraîchis en continu'
                : liveStatus === 'error'
                  ? 'Flux direct interrompu : nouvelle tentative automatique'
                  : 'Connexion au flux direct…'
            }
          >
            <i aria-hidden="true" />
            {liveStatus === 'live' ? 'Direct' : liveStatus === 'error' ? 'Hors ligne' : 'Connexion…'}
          </span>
          <span className={`market-pill ${market.open ? 'open' : 'closed'}`}>
            <i aria-hidden="true" />
            {market.label}
          </span>
          <span className="equity-figure" title="Valeur nette estimée">
            {moneyEUR(metrics.totalEquity)}
          </span>
        </div>
      </header>

      <main className="page">
        {/* ===================== MARCHÉS ===================== */}
        {activeTab === 'marches' && (
          <section className="stack">
            <div className="page-head">
              <div>
                <h1>Marchés</h1>
              </div>

              <div className="head-actions">
                <span className="muted">{quotesStatusText}</span>
                <button
                  type="button"
                  className="btn"
                  onClick={refreshAllQuotes}
                  disabled={quotesProgress.running}
                >
                  {quotesProgress.running ? 'Actualisation…' : 'Actualiser'}
                </button>
              </div>
            </div>

            <div className="index-strip">
              {INDEX_SYMBOLS.map((symbol) => {
                const asset = ASSETS.find((item) => item.symbol === symbol);
                const quote = quoteCache[symbol];
                if (!asset) return null;

                return (
                  <button
                    type="button"
                    key={symbol}
                    className="index-tile"
                    onClick={() => selectAsset(asset)}
                  >
                    <span className="index-name">{asset.name}</span>
                    <LivePrice value={quote?.last} />
                    <span className={signClass(quote?.changePct)}>
                      {quote ? arrowPercent(quote.changePct) : '—'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="panel pad">
              <div className="toolbar">
                <input
                  className="input grow"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Rechercher une entreprise ou un symbole"
                  aria-label="Rechercher un instrument"
                />

                <select
                  className="select"
                  value={sector}
                  onChange={(event) => setSector(event.target.value)}
                  aria-label="Filtrer par secteur"
                >
                  {sectors.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className={`chip ${favoritesOnly ? 'on' : ''}`}
                  aria-pressed={favoritesOnly}
                  onClick={() => setFavoritesOnly((v) => !v)}
                >
                  ★ Favoris
                </button>

                <span className="muted">{filteredAssets.length} instruments</span>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      {sortHeader('symbol', 'Symbole')}
                      {sortHeader('name', 'Entreprise')}
                      <th>Secteur</th>
                      {sortHeader('price', 'Dernier cours', true)}
                      {sortHeader('change', 'Variation', true)}
                      {sortHeader('volume', 'Volume', true)}
                    </tr>
                  </thead>

                  <tbody>
                    {filteredAssets.map((asset) => {
                      const quote = quoteCache[asset.symbol];
                      const isFavorite = favorites.includes(asset.symbol);

                      return (
                        <tr
                          key={asset.symbol}
                          tabIndex={0}
                          className={selectedAsset.symbol === asset.symbol ? 'selected' : ''}
                          onClick={() => selectAsset(asset)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') selectAsset(asset);
                          }}
                        >
                          <td>
                            <div className="symbol-cell">
                              <button
                                type="button"
                                className={`star ${isFavorite ? 'on' : ''}`}
                                aria-label={
                                  isFavorite
                                    ? `Retirer ${asset.symbol} des favoris`
                                    : `Ajouter ${asset.symbol} aux favoris`
                                }
                                aria-pressed={isFavorite}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  toggleFavorite(asset.symbol);
                                }}
                              >
                                {isFavorite ? '★' : '☆'}
                              </button>
                              <strong>{asset.symbol}</strong>
                            </div>
                          </td>
                          <td>{asset.name}</td>
                          <td>
                            <span className="tag">{asset.sector}</span>
                          </td>
                          <td className="num">
                            <LivePrice value={quote?.last} />
                          </td>
                          <td className={`num ${signClass(quote?.changePct)}`}>
                            {quote ? arrowPercent(quote.changePct) : '—'}
                          </td>
                          <td className="num">{quote ? compactNumber(quote.volume) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {filteredAssets.length === 0 && (
                  <div className="empty">Aucun instrument ne correspond à ces filtres.</div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ===================== GRAPHIQUE ===================== */}
        {activeTab === 'graphique' && (
          <section className="stack">
            <div className="panel pad chart-head">
              <div>
                <h1>
                  {selectedAsset.name} <span className="symbol-badge">{selectedAsset.symbol}</span>
                </h1>
                <p className="page-sub">{selectedAsset.sector} · Marché américain · USD</p>
              </div>

              <div className="chart-price">
                <LivePrice key={selectedAsset.symbol} value={chartPrice} />
                <span className={signClass(dailyVariation)}>
                  {dailyVariation === null
                    ? 'Variation indisponible'
                    : `${arrowPercent(dailyVariation)} sur la séance`}
                </span>
                <small className="muted">{quoteAgeText}</small>
              </div>
            </div>

            <div className="panel pad">
              <div className="stat-grid">
                <Stat label="Dernier cours" value={moneyUSD(selectedQuote?.last)} />
                <Stat label="Ouverture" value={moneyUSD(selectedQuote?.open)} />
                <Stat label="Plus haut" value={moneyUSD(selectedQuote?.high)} />
                <Stat label="Plus bas" value={moneyUSD(selectedQuote?.low)} />
                <Stat label="Clôture précédente" value={moneyUSD(selectedQuote?.previousClose)} />
                <Stat
                  label="Volume"
                  value={selectedQuote ? compactNumber(selectedQuote.volume) : '—'}
                />
              </div>
            </div>

            <div className="workspace">
              <div className="panel pad chart-main">
                <div className="toolbar between">
                  <div className="segmented" role="group" aria-label="Période">
                    {PERIODS.map((item) => (
                      <button
                        type="button"
                        key={item.value}
                        className={period === item.value ? 'on' : ''}
                        aria-pressed={period === item.value}
                        onClick={() => setPeriod(item.value)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <span className="muted">{loading ? 'Chargement…' : `${bars.length} bougies`}</span>
                </div>

                <div className="chips">
                  {overlayOptions.map((item) => (
                    <button
                      type="button"
                      key={item.label}
                      className={`chip ${item.active ? 'on' : ''}`}
                      aria-pressed={item.active}
                      onClick={item.toggle}
                    >
                      <i style={{ background: item.color }} aria-hidden="true" />
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="ind-panel">
                  <div className="ind-fav-row">
                    <span className="muted">Indicateurs</span>
                    {indChipIds.map((id) => {
                      const def = INDICATOR_MAP.get(id);
                      if (!def) return null;

                      const on = indPrefs.active.includes(id);

                      return (
                        <button
                          type="button"
                          key={id}
                          className={`chip ${on ? 'on' : ''}`}
                          aria-pressed={on}
                          onClick={() => toggleIndicator(id)}
                        >
                          <i style={{ background: def.series[0].color }} aria-hidden="true" />
                          {indPrefs.favorites.includes(id) ? '★ ' : ''}
                          {def.name}
                        </button>
                      );
                    })}
                  </div>

                  <div className="ind-search">
                    <input
                      className="input"
                      value={indQuery}
                      onChange={(event) => setIndQuery(event.target.value)}
                      placeholder="Rechercher un indicateur (ex. supertrend, volume, momentum)"
                      aria-label="Rechercher un indicateur"
                    />
                    <button type="button" className="btn" onClick={() => setIndOpen((v) => !v)}>
                      {indOpen ? 'Masquer la liste' : 'Parcourir'}
                    </button>
                  </div>

                  {(indOpen || indQuery.trim() !== '') && (
                    <div className="ind-list">
                      {searchResults.map((def) => {
                        const on = indPrefs.active.includes(def.id);
                        const fav = indPrefs.favorites.includes(def.id);

                        return (
                          <div key={def.id} className={`ind-row ${on ? 'on' : ''}`}>
                            <button
                              type="button"
                              className={`star ${fav ? 'on' : ''}`}
                              aria-pressed={fav}
                              aria-label={
                                fav
                                  ? `Retirer ${def.name} des favoris`
                                  : `Ajouter ${def.name} aux favoris`
                              }
                              onClick={() => toggleIndicatorFavorite(def.id)}
                            >
                              {fav ? '★' : '☆'}
                            </button>
                            <button
                              type="button"
                              className="ind-main"
                              aria-pressed={on}
                              onClick={() => toggleIndicator(def.id)}
                            >
                              <span className="ind-name">
                                {on ? '✓ ' : ''}
                                {def.name}
                              </span>
                              <span className="ind-desc">{def.description}</span>
                              <span className="tag">
                                {def.placement === 'overlay' ? 'Graphique' : 'Sous-graphique'}
                              </span>
                            </button>
                          </div>
                        );
                      })}

                      {searchResults.length === 0 && (
                        <div className="empty">Aucun indicateur trouvé.</div>
                      )}
                    </div>
                  )}
                </div>

                {apiError && <div className="alert error">{apiError}</div>}

                <div className="legend" ref={legendRef} aria-live="off" />
                <div className="chart-box" ref={mainContainerRef} />

                <div className="sub-section">
                  <div className="section-title">
                    <h2>RSI 14</h2>
                    <button type="button" className="btn btn-sm" onClick={() => setShowRSI((v) => !v)}>
                      {showRSI ? 'Masquer' : 'Afficher'}
                    </button>
                  </div>
                  {showRSI && <div className="sub-chart rsi" ref={rsiContainerRef} />}
                </div>

                <div className="sub-section">
                  <div className="section-title">
                    <h2>MACD 12 / 26 / 9</h2>
                    <button type="button" className="btn btn-sm" onClick={() => setShowMACD((v) => !v)}>
                      {showMACD ? 'Masquer' : 'Afficher'}
                    </button>
                  </div>
                  {showMACD && <div className="sub-chart macd" ref={macdContainerRef} />}
                </div>

                {paneInd.map(({ def, data }) => (
                  <IndicatorPane
                    key={def.id}
                    def={def}
                    data={data}
                    bars={bars}
                    mainChart={mainChartRef.current}
                    mainVersion={mainVersion}
                    onRemove={() => toggleIndicator(def.id)}
                  />
                ))}

                <div className="level-editor">
                  <div className="level-copy">
                    <strong>Supports et résistances</strong>
                    <span>Tes niveaux sont sauvegardés pour {selectedAsset.symbol}.</span>
                  </div>

                  <input
                    className="input level-input"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={levelPrice}
                    onChange={(event) => setLevelPrice(cleanDecimal(event.target.value))}
                    placeholder="Prix du niveau"
                    aria-label="Prix du niveau"
                  />

                  <button type="button" className="btn btn-up" onClick={() => addPriceLevel('SUPPORT')}>
                    Ajouter un support
                  </button>
                  <button type="button" className="btn btn-down" onClick={() => addPriceLevel('RÉSISTANCE')}>
                    Ajouter une résistance
                  </button>
                </div>

                {currentLevels.length > 0 && (
                  <div className="chips">
                    {currentLevels.map((level) => (
                      <span key={level.id} className="level-pill">
                        <b className={level.type === 'SUPPORT' ? 'pos' : 'neg'}>
                          {level.type === 'SUPPORT' ? 'Support' : 'Résistance'}
                        </b>
                        {moneyUSD(level.price)}
                        <button
                          type="button"
                          onClick={() => removePriceLevel(level.id)}
                          aria-label="Supprimer ce niveau"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <aside className="chart-side">
                <div className="panel side-card">
                  <h3>Analyse technique</h3>
                  {[
                    ['RSI 14', indicators.last.rsi, 2],
                    ['MACD', indicators.last.macd, 3],
                    ['Signal MACD', indicators.last.signal, 3],
                    ['Histogramme', indicators.last.histogram, 3],
                    ['Stochastique %K', indicators.last.stochK, 2],
                    ['Stochastique %D', indicators.last.stochD, 2],
                  ].map(([label, value, digits]) => (
                    <div className="side-row" key={label as string}>
                      <span>{label as string}</span>
                      <strong>{value === null ? '—' : (value as number).toFixed(digits as number)}</strong>
                    </div>
                  ))}
                  <div className="side-row">
                    <span>ATR 14</span>
                    <strong>{moneyUSD(indicators.last.atr)}</strong>
                  </div>
                </div>

                <div className="panel side-card">
                  <h3>Moyennes mobiles</h3>
                  <div className="side-row">
                    <span>MM 20</span>
                    <strong>{moneyUSD(indicators.last.sma20)}</strong>
                  </div>
                  <div className="side-row">
                    <span>MM 50</span>
                    <strong>{moneyUSD(indicators.last.sma50)}</strong>
                  </div>
                  <div className="side-row">
                    <span>MM 200</span>
                    <strong>{moneyUSD(indicators.last.sma200)}</strong>
                  </div>
                </div>

                <div className="panel side-card">
                  <h3>Ma position</h3>

                  {existingPosition ? (
                    <div className="position-mini">
                      <strong>
                        {existingPosition.quantity > 0 ? 'Long' : 'Short'}{' '}
                        {numberFormat(Math.abs(existingPosition.quantity))} titres
                      </strong>
                      <span>Prix moyen : {moneyUSD(existingPosition.averagePriceUSD)}</span>
                      <span>Marge : {moneyEUR(existingPosition.marginEUR)}</span>
                      <span className={signClass(positionPnL(existingPosition, fx))}>
                        Résultat latent : {moneyEUR(positionPnL(existingPosition, fx))}
                      </span>
                    </div>
                  ) : (
                    <p className="muted">Aucune position sur cet instrument.</p>
                  )}

                  <button
                    className="btn btn-primary block"
                    type="button"
                    onClick={() => setActiveTab('ordres')}
                  >
                    Passer un ordre
                  </button>
                </div>
              </aside>
            </div>
          </section>
        )}

        {/* ===================== PORTEFEUILLE ===================== */}
        {activeTab === 'portefeuille' && (
          <section className="stack">
            <div className="page-head">
              <div>
                <h1>Mon portefeuille</h1>
                <p className="page-sub">Capital de départ : {moneyEUR(STARTING_CASH)}.</p>
              </div>

              <div className="head-actions">
                <button type="button" className="btn" onClick={exportData}>
                  Exporter
                </button>
                <button type="button" className="btn" onClick={() => importInputRef.current?.click()}>
                  Importer
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  hidden
                  onChange={importData}
                />
                <button type="button" className="btn btn-danger" onClick={resetPortfolio}>
                  Réinitialiser
                </button>
              </div>
            </div>

            {metrics.atRisk.length > 0 && (
              <div className="alert warn" role="alert">
                <strong>Marge sous tension :</strong>{' '}
                {metrics.atRisk.map((p) => p.symbol).join(', ')}. Une position est liquidée
                automatiquement quand sa marge restante tombe sous {Math.round(LIQ_RATIO * 100)} %.
              </div>
            )}

            <div className="summary-grid">
              <div className="summary-card highlight">
                <span>Valeur nette</span>
                <strong>{moneyEUR(metrics.totalEquity)}</strong>
                <small className={signClass(totalPnL)}>
                  {moneyEUR(totalPnL)} depuis le départ
                </small>
              </div>

              <div className="summary-card">
                <span>Liquidités disponibles</span>
                <strong>{moneyEUR(portfolio.cashEUR)}</strong>
                <small>Capital non immobilisé</small>
              </div>

              <div className="summary-card">
                <span>Marge immobilisée</span>
                <strong>{moneyEUR(metrics.usedMargin)}</strong>
                <small>Exposition : {moneyEUR(metrics.exposure)}</small>
              </div>

              <div className="summary-card">
                <span>Résultat latent</span>
                <strong className={signClass(metrics.unrealized)}>{moneyEUR(metrics.unrealized)}</strong>
                <small>
                  Réalisé : {moneyEUR(portfolio.realizedPnL)} · Frais : {moneyEUR(portfolio.feesPaidEUR)}
                </small>
              </div>
            </div>

            <div className="panel pad">
              <div className="section-title">
                <h2>Évolution de la valeur nette</h2>
                <span className="muted">Un point par minute d’utilisation</span>
              </div>

              {equity.length <= 1 && (
                <div className="empty">La courbe apparaît après quelques minutes d’utilisation.</div>
              )}
              <div
                className={`chart-box equity ${equity.length <= 1 ? 'hidden-chart' : ''}`}
                ref={equityContainerRef}
              />
            </div>

            <div className="panel pad">
              <div className="section-title">
                <h2>Statistiques de performance</h2>
                <span className="muted">{stats.count} trade(s) clôturé(s)</span>
              </div>

              <div className="stat-grid">
                <Stat
                  label="Taux de réussite"
                  value={stats.winRate === null ? '—' : `${stats.winRate.toFixed(0)} %`}
                />
                <Stat
                  label="Gain moyen"
                  value={stats.avgWin === null ? '—' : moneyEUR(stats.avgWin)}
                  tone="pos"
                />
                <Stat
                  label="Perte moyenne"
                  value={stats.avgLoss === null ? '—' : moneyEUR(stats.avgLoss)}
                  tone="neg"
                />
                <Stat
                  label="Facteur de profit"
                  value={
                    stats.profitFactor === null
                      ? '—'
                      : stats.profitFactor === Infinity
                        ? '∞'
                        : stats.profitFactor.toFixed(2)
                  }
                  hint="Gains cumulés divisés par pertes cumulées"
                />
                <Stat
                  label="Meilleur / pire trade"
                  value={
                    stats.best === null
                      ? '—'
                      : `${moneyEUR(stats.best)} / ${moneyEUR(stats.worst ?? 0)}`
                  }
                />
                <Stat
                  label="Drawdown maximal"
                  value={stats.maxDrawdown === null ? '—' : `${stats.maxDrawdown.toFixed(2)} %`}
                  tone={stats.maxDrawdown ? 'neg' : ''}
                />
              </div>
            </div>

            <div className="panel pad fx-panel">
              <div>
                <strong>Taux de change USD → EUR</strong>
              </div>

              <label className="fx-field">
                <span>1 USD =</span>
                <input
                  className="input fx-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={usdEurText}
                  onChange={(event) => setUsdEurText(event.target.value)}
                />
                <span>EUR</span>
              </label>
            </div>

            <div className="panel pad">
              <div className="section-title">
                <h2>Positions ouvertes</h2>
                <span className="muted">{portfolio.positions.length} position(s)</span>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Instrument</th>
                      <th className="num">Quantité</th>
                      <th className="num">Prix moyen</th>
                      <th className="num">Cours</th>
                      <th className="num">Levier</th>
                      <th className="num">Marge</th>
                      <th className="num">Résultat latent</th>
                      <th>Stop-loss</th>
                      <th>Take-profit</th>
                      <th className="num">Liquidation</th>
                      <th />
                    </tr>
                  </thead>

                  <tbody>
                    {portfolio.positions.map((position) => {
                      const pnl = positionPnL(position, fx);
                      const absQty = Math.abs(position.quantity);
                      const liquidation =
                        fx > 0
                          ? position.averagePriceEUR / fx -
                            Math.sign(position.quantity) *
                              ((1 - LIQ_RATIO) * position.marginEUR) / (absQty * fx)
                          : undefined;

                      return (
                        <tr key={position.symbol}>
                          <td>
                            <strong>{position.symbol}</strong>
                            <span className={`dir-tag ${position.quantity > 0 ? 'long' : 'short'}`}>
                              {position.quantity > 0 ? 'Long' : 'Short'}
                            </span>
                            <small className="cell-sub">
                              {position.name} · depuis {formatDuration(clock - position.openedAt)}
                            </small>
                          </td>
                          <td className="num">{numberFormat(absQty)}</td>
                          <td className="num">{moneyUSD(position.averagePriceUSD)}</td>
                          <td className="num">{moneyUSD(position.lastPriceUSD)}</td>
                          <td className="num">{position.leverage.toFixed(1)}x</td>
                          <td className="num">{moneyEUR(position.marginEUR)}</td>
                          <td className={`num ${signClass(pnl)}`}>
                            {moneyEUR(pnl)}
                            <small className="cell-sub">
                              {percentFormat((pnl / position.marginEUR) * 100)} de la marge
                            </small>
                          </td>
                          <td>
                            <PriceEdit
                              value={position.stopLoss}
                              placeholder="Aucun"
                              label={`Stop-loss ${position.symbol}`}
                              onCommit={(value) => updatePositionLevel(position.symbol, 'stopLoss', value)}
                            />
                          </td>
                          <td>
                            <PriceEdit
                              value={position.takeProfit}
                              placeholder="Aucun"
                              label={`Take-profit ${position.symbol}`}
                              onCommit={(value) => updatePositionLevel(position.symbol, 'takeProfit', value)}
                            />
                          </td>
                          <td className="num">
                            {liquidation !== undefined && liquidation > 0 ? moneyUSD(liquidation) : '—'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => closePositionManually(position.symbol)}
                            >
                              Clôturer
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {portfolio.positions.length === 0 && (
                  <div className="empty">
                    Ton portefeuille est vide.
                    <button type="button" className="btn btn-primary" onClick={() => setActiveTab('marches')}>
                      Explorer les marchés
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="panel pad">
              <div className="section-title">
                <h2>Trades clôturés</h2>
                <span className="muted">{portfolio.trades.length} au total</span>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Clôture</th>
                      <th>Instrument</th>
                      <th>Sens</th>
                      <th className="num">Quantité</th>
                      <th className="num">Entrée</th>
                      <th className="num">Sortie</th>
                      <th className="num">Résultat</th>
                      <th className="num">Frais</th>
                      <th>Motif</th>
                    </tr>
                  </thead>

                  <tbody>
                    {portfolio.trades.slice(0, 50).map((trade) => (
                      <tr key={trade.id}>
                        <td>{new Date(trade.closedAt).toLocaleString('fr-FR')}</td>
                        <td>
                          <strong>{trade.symbol}</strong>
                        </td>
                        <td>{trade.direction === 'LONG' ? 'Long' : 'Short'}</td>
                        <td className="num">{numberFormat(trade.quantity)}</td>
                        <td className="num">{moneyUSD(trade.entryUSD)}</td>
                        <td className="num">{moneyUSD(trade.exitUSD)}</td>
                        <td className={`num ${signClass(trade.pnlEUR)}`}>{moneyEUR(trade.pnlEUR)}</td>
                        <td className="num">{moneyEUR(trade.feesEUR)}</td>
                        <td>{trade.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {portfolio.trades.length === 0 && (
                  <div className="empty">Aucun trade clôturé pour le moment.</div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ===================== ORDRES ===================== */}
        {activeTab === 'ordres' && (
          <section className="stack">
            <div className="page-head">
              <div>
                <h1>Ordres et exécutions</h1>
              </div>

              <span className={`market-pill ${market.open ? 'open' : 'closed'}`}>
                <i aria-hidden="true" />
                {market.label}
              </span>
            </div>

            <div className="order-layout">
              <div className="panel pad order-form">
                <h2>Nouvel ordre</h2>

                <label className="field-label" htmlFor="order-asset">
                  Instrument
                </label>
                <select
                  id="order-asset"
                  className="select"
                  value={selectedAsset.symbol}
                  onChange={(event) => {
                    const asset = ASSETS.find((item) => item.symbol === event.target.value);
                    if (asset) setSelectedAsset(asset);
                  }}
                >
                  {ASSETS.map((asset) => (
                    <option key={asset.symbol} value={asset.symbol}>
                      {asset.symbol} — {asset.name}
                    </option>
                  ))}
                </select>

                <div className="side-toggle" role="group" aria-label="Sens de l’ordre">
                  <button
                    type="button"
                    className={side === 'ACHAT' ? 'buy on' : 'buy'}
                    aria-pressed={side === 'ACHAT'}
                    onClick={() => setSide('ACHAT')}
                  >
                    Acheter
                  </button>
                  <button
                    type="button"
                    className={side === 'VENTE' ? 'sell on' : 'sell'}
                    aria-pressed={side === 'VENTE'}
                    onClick={() => setSide('VENTE')}
                  >
                    Vendre
                  </button>
                </div>

                <label className="field-label" htmlFor="order-type">
                  Type d’ordre
                </label>
                <select
                  id="order-type"
                  className="select"
                  value={orderType}
                  onChange={(event) => setOrderType(event.target.value as OrderType)}
                >
                  <option value="MARCHÉ">Au marché : immédiat</option>
                  <option value="LIMITE">Limite : prix maximum / minimum</option>
                  <option value="STOP">Stop : se déclenche au seuil</option>
                  <option value="STOP-LIMITE">Stop-limite : seuil puis limite</option>
                </select>

                <div className="form-grid">
                  <div>
                    <div className="label-row">
                      <label className="field-label" htmlFor="order-quantity">
                        Quantité
                      </label>
                      <button
                        type="button"
                        className="link-btn"
                        disabled={maxQuantity <= 0}
                        title={
                          maxQuantity > 0
                            ? `Maximum : ${numberFormat(maxQuantity)} (selon liquidités, levier et frais)`
                            : 'Liquidités insuffisantes'
                        }
                        onClick={() => setQuantity(String(maxQuantity))}
                      >
                        Max
                      </button>
                    </div>
                    <input
                      id="order-quantity"
                      className="input"
                      type="number"
                      min="0.001"
                      step="1"
                      value={quantity}
                      onChange={(event) => setQuantity(event.target.value)}
                    />
                  </div>

                  <div>
                    <label className="field-label" htmlFor="order-leverage">
                      Levier
                    </label>
                    <select
                      id="order-leverage"
                      className="select"
                      value={leverage}
                      onChange={(event) => setLeverage(event.target.value)}
                    >
                      {LEVERAGES.map((item) => (
                        <option key={item} value={item}>
                          {item}x
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {liqMovePct !== null && (
                  <div className="alert warn" role="alert">
                    <strong>Levier {leverageNumber}x :</strong> une variation de{' '}
                    <strong>{numberFormat(liqMovePct)} %</strong> contre ta position suffit à la
                    liquider (marge restante &lt; {Math.round(LIQ_RATIO * 100)} %). L’écart
                    achat/vente ({(SPREAD_RATE * 100).toFixed(2)} %) et les frais rapprochent encore
                    ce seuil.
                  </div>
                )}

                {(orderType === 'LIMITE' || orderType === 'STOP-LIMITE') && (
                  <>
                    <label className="field-label" htmlFor="order-limit">
                      Prix limite (USD)
                    </label>
                    <input
                      id="order-limit"
                      className="input"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={limitPrice}
                      onChange={(event) => setLimitPrice(cleanDecimal(event.target.value))}
                    />
                  </>
                )}

                {(orderType === 'STOP' || orderType === 'STOP-LIMITE') && (
                  <>
                    <label className="field-label" htmlFor="order-stop">
                      Prix de déclenchement (USD)
                    </label>
                    <input
                      id="order-stop"
                      className="input"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={stopPrice}
                      onChange={(event) => setStopPrice(cleanDecimal(event.target.value))}
                    />
                  </>
                )}

                <div className="form-grid">
                  <div>
                    <label className="field-label" htmlFor="order-sl">
                      Stop-loss (option)
                    </label>
                    <input
                      id="order-sl"
                      className="input"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={stopLossText}
                      onChange={(event) => setStopLossText(cleanDecimal(event.target.value))}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="order-tp">
                      Take-profit (option)
                    </label>
                    <input
                      id="order-tp"
                      className="input"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={takeProfitText}
                      onChange={(event) => setTakeProfitText(cleanDecimal(event.target.value))}
                    />
                  </div>
                </div>

                <div className="preview">
                  <div>
                    <span>Cours de référence</span>
                    <strong>{moneyUSD(refPrice)}</strong>
                  </div>
                  <div>
                    <span>Prix d’exécution estimé</span>
                    <strong>{moneyUSD(estimatedPrice)}</strong>
                  </div>
                  <div>
                    <span>Montant de l’ordre</span>
                    <strong>{previewNotional > 0 ? moneyEUR(previewNotional) : '—'}</strong>
                  </div>
                  <div>
                    <span>Marge requise</span>
                    <strong>{previewMargin > 0 ? moneyEUR(previewMargin) : '—'}</strong>
                  </div>
                  <div>
                    <span>Frais estimés</span>
                    <strong>{previewFee > 0 ? moneyEUR(previewFee) : '—'}</strong>
                  </div>
                  <div>
                    <span>Liquidation estimée</span>
                    <strong>{moneyUSD(liquidationPrice)}</strong>
                  </div>
                  <div>
                    <span>Liquidités disponibles</span>
                    <strong>{moneyEUR(portfolio.cashEUR)}</strong>
                  </div>
                </div>

                {existingPosition && closingQty > 0 && (
                  <p className="hint">
                    Cet ordre {openingQty > EPS ? 'clôture puis inverse' : 'réduit ou clôture'} ta position{' '}
                    {existingPosition.quantity > 0 ? 'longue' : 'vendeuse'} de{' '}
                    {numberFormat(Math.abs(existingPosition.quantity))} titres.
                  </p>
                )}

                <label className="check">
                  <input
                    type="checkbox"
                    checked={settings.afterHours}
                    onChange={(event) => setSettings({ afterHours: event.target.checked })}
                  />
                  <span>Autoriser l’exécution hors séance</span>
                </label>

                <button
                  type="button"
                  className={`btn-submit ${side === 'VENTE' ? 'sell' : ''} ${awaitingConfirmation ? 'confirm' : ''}`}
                  onClick={submitOrder}
                >
                  {awaitingConfirmation
                    ? `Confirmer ${side === 'ACHAT' ? 'l’achat' : 'la vente'}`
                    : `Vérifier ${side === 'ACHAT' ? 'l’achat' : 'la vente'}`}
                </button>
              </div>

              <div className="stack">
                <div className="panel pad">
                  <div className="section-title">
                    <h2>Carnet d’ordres</h2>
                    <span className="muted">{pendingOrders.length} en attente</span>
                  </div>

                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Instrument</th>
                          <th>Sens</th>
                          <th>Type</th>
                          <th className="num">Quantité</th>
                          <th className="num">Seuil / limite</th>
                          <th>Statut</th>
                          <th />
                        </tr>
                      </thead>

                      <tbody>
                        {pendingOrders.map((order) => (
                          <tr key={order.id}>
                            <td>
                              <strong>{order.symbol}</strong>
                            </td>
                            <td className={order.side === 'ACHAT' ? 'pos' : 'neg'}>{order.side}</td>
                            <td>{order.type}</td>
                            <td className="num">{numberFormat(order.quantity)}</td>
                            <td className="num">
                              {order.type === 'STOP-LIMITE'
                                ? `${moneyUSD(order.triggerPrice)} → ${moneyUSD(order.limitPrice)}`
                                : order.type === 'MARCHÉ'
                                  ? '—'
                                  : moneyUSD(order.limitPrice ?? order.triggerPrice)}
                            </td>
                            <td>
                              <span className="badge pending">
                                {order.stopTriggered ? 'Stop déclenché' : 'En attente'}
                              </span>
                            </td>
                            <td>
                              <button type="button" className="btn btn-sm" onClick={() => cancelOrder(order.id)}>
                                Annuler
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {pendingOrders.length === 0 && <div className="empty">Aucun ordre en attente.</div>}
                  </div>
                </div>

                <div className="panel pad">
                  <div className="section-title">
                    <h2>Historique des ordres</h2>
                    <span className="muted">{historyOrders.length} ordre(s)</span>
                  </div>

                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Instrument</th>
                          <th>Sens</th>
                          <th>Type</th>
                          <th className="num">Quantité</th>
                          <th className="num">Prix</th>
                          <th className="num">Frais</th>
                          <th>Statut</th>
                        </tr>
                      </thead>

                      <tbody>
                        {historyOrders.slice(0, 60).map((order) => (
                          <tr key={order.id}>
                            <td>{order.createdAt}</td>
                            <td>
                              <strong>{order.symbol}</strong>
                              {order.note && <small className="cell-sub">{order.note}</small>}
                            </td>
                            <td className={order.side === 'ACHAT' ? 'pos' : 'neg'}>{order.side}</td>
                            <td>{order.type}</td>
                            <td className="num">{numberFormat(order.quantity)}</td>
                            <td className="num">{moneyUSD(order.executionPrice)}</td>
                            <td className="num">
                              {order.feeEUR !== undefined ? moneyEUR(order.feeEUR) : '—'}
                            </td>
                            <td>
                              <span
                                className={`badge ${
                                  order.status === 'EXÉCUTÉ' ? 'done' : order.status === 'REJETÉ' ? 'rejected' : ''
                                }`}
                              >
                                {order.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {historyOrders.length === 0 && <div className="empty">Aucun ordre enregistré.</div>}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.kind}`}>
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
