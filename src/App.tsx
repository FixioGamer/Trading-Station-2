import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  INDICATOR_MAP,
  loadIndicatorPrefs,
  saveIndicatorPrefs,
  searchIndicators,
  type IndicatorDef,
  type IndicatorPrefs,
} from './indicators';
import { INITIAL_VISIBLE, INTRADAY, MORE_PERIODS, PERIODS, type Period } from './intervals';
import { computeAutoLevels, type AutoLevel, type LevelTf } from './autoLevels';

const TF_STYLE: Record<LevelTf, { label: string; short: string; support: string; resistance: string; width: 1 | 2 | 3; dash: 'solid' | 'dashed' | 'dotted' }> = {
  month: { label: 'Mensuels', short: 'Mois', support: 'rgba(167,139,250,0.95)', resistance: 'rgba(167,139,250,0.95)', width: 3, dash: 'solid' },
  week: { label: 'Hebdomadaires', short: 'Sem.', support: 'rgba(96,165,250,0.9)', resistance: 'rgba(96,165,250,0.9)', width: 2, dash: 'dashed' },
  day: { label: 'Journaliers', short: 'Jour', support: 'rgba(245,184,74,0.85)', resistance: 'rgba(245,184,74,0.85)', width: 1, dash: 'dashed' },
  now: { label: 'Court terme (intervalle affiché)', short: 'CT', support: 'rgba(46,189,133,0.75)', resistance: 'rgba(246,70,93,0.75)', width: 1, dash: 'dotted' },
};
import {
  ALL_SYMBOLS,
  ASSETS,
  DEFAULT_FAVORITES,
  DEFAULT_USD_EUR,
  EMPTY_BARS,
  EPS,
  FEE_RATE,
  HISTORY_TTL_MS,
  LEVERAGES,
  LIQ_RATIO,
  MARGIN_WARNING_RATIO,
  MAX_SAFETY,
  MIN_FEE_EUR,
  SPREAD_RATE,
  STARTING_CASH,
  THEME,
  alignHistogram,
  alignLine,
  arrowPercent,
  askOf,
  bidOf,
  calculateATR,
  calculateBollinger,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  calculateStochastic,
  chartOptions,
  cleanDecimal,
  compactNumber,
  emptyPortfolio,
  feeFor,
  formatDuration,
  getMarketStatus,
  moneyEUR,
  moneyUSD,
  numberFormat,
  nyFull,
  nyDay,
  nyIntraday,
  parseDecimal,
  percentFormat,
  positionNotional,
  positionPnL,
  positiveOrUndefined,
  signClass,
  toHistData,
  toLineData,
  utcDay,
  watchSize,
  type AccountState,
  type Asset,
  type Candle,
  type EquityPoint,
  type LevelType,
  type OrderType,
  type Portfolio,
  type PriceLevel,
  type QuoteSnapshot,
  type ServerNotice,
  type Session,
  type Settings,
  type Side,
  type SortKey,
  type Tab,
  type Toast,
  type Notice,
} from './shared';
import { ApiError, apiRequest, fetchHistoryCached, fetchSnapshots } from './api';
import { useIndices, formatLevel, type IndexQuote } from './useIndices';
import RefChart from './refcharts';
import { AlertsPage, AnalysisPage, BidAskStrip, GuidedTour, StatusPage, WarrenThinkPage, useAlerts, useIsAdmin } from './Extras';
import { Logo } from './logo';
import WarrenChat from './WarrenChat';
import { useLists, ListBar, AddToList } from './Lists';
import Diagnostic, { installDiagnostics } from './Diagnostic';
import Palette from './Palette';
import Drawings from './Drawings';

installDiagnostics();
const Lab3D = lazy(() => import('./Lab3D'));
const Academy = lazy(() => import('./Academy'));
const StrategyLab = lazy(() => import('./StrategyLab'));
const Briefing = lazy(() => import('./Briefing'));
const ClassMode = lazy(() => import('./Classmode'));
const Screener = lazy(() => import('./Screener'));
const Heatmap = lazy(() => import('./Heatmap'));
const Compare = lazy(() => import('./Compare'));
const Fiche = lazy(() => import('./Fiche'));
const Journal = lazy(() => import('./Journal'));
const Dashboard = lazy(() => import('./Dashboard'));
import './App.css';

type PriceLineHandle = ReturnType<ISeriesApi<'Candlestick'>['createPriceLine']>;
type AppTab = Tab | 'classement' | 'analyse' | 'alertes' | 'warren' | 'lab3d' | 'academie' | 'strategies' | 'briefing' | 'classe' | 'etat' | 'screener' | 'heatmap' | 'comparer' | 'fiche' | 'journal' | 'accueil';
type AppSettings = Settings & { showInRanking?: boolean };

type LbEntry = {
  rank: number;
  pseudo: string;
  equity: number;
  gainAll: number;
  gainMonth: number;
  gainMonthPct: number;
  trades: number;
};
type LbResult = {
  period: 'month' | 'all';
  month: string;
  total: number;
  entries: LbEntry[];
  me: (LbEntry & { rank: number | null; hidden?: boolean; tainted?: boolean }) | null;
};

const SESSION_KEY = 'trading-station-session';
const SEEN_KEY = 'trading-station-last-seen';

/** Indices de la page Marchés : niveau estimé = cours de l'ETF × facteur. */
const INDEX_TILES: { symbol: string; label: string; factor: number }[] = [
  { symbol: 'SPY', label: 'S&P 500', factor: 10 },
  { symbol: 'DIA', label: 'Dow Jones', factor: 100 },
  { symbol: 'IWM', label: 'Russell 2000', factor: 10 },
  { symbol: 'QQQ', label: 'Nasdaq 100', factor: 41 },
];

type IndexFactor = { factor: number; exact: boolean; day: string | null };

const pointsFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const indexPoints = (value: number | undefined | null) =>
  value === undefined || value === null || !Number.isFinite(value)
    ? '—'
    : pointsFormat.format(value);

function loadSession(): Session | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<Session>;

    return typeof parsed.pseudo === 'string' && parsed.pseudo
      ? { pseudo: parsed.pseudo, pin: typeof parsed.pin === 'string' ? parsed.pin : '' }
      : null;
  } catch {
    return null;
  }
}

const loginWrapStyle = {
  minHeight: '100vh',
  display: 'grid',
  placeItems: 'center',
  padding: 20,
} as const;
const loginCardStyle = {
  width: 'min(420px, 100%)',
  padding: 28,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
} as const;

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
  const asText = value !== undefined ? String(Number(value.toFixed(4))) : '';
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
function LivePrice({
  value,
  format = moneyUSD,
}: {
  value: number | undefined;
  format?: (value: number | undefined | null) => string;
}) {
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
      {format(value)}
    </strong>
  );
}

/** Sous-graphique d'un indicateur : son zoom suit celui du graphique principal. */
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

/** Écran d'accès : se connecter ou créer un compte. Le code PIN est obligatoire. */
function LoginScreen({
  busy,
  error,
  onSubmit,
}: {
  busy: boolean;
  error: string;
  onSubmit: (pseudo: string, pin: string, create: boolean) => void;
}) {
  const [mode, setMode] = useState<'choose' | 'login' | 'create'>('choose');
  const [pseudo, setPseudo] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [localError, setLocalError] = useState('');

  const creating = mode === 'create';

  function submit() {
    if (busy) return;
    if (!pseudo.trim()) return setLocalError('Entre ton pseudo.');
    if (!/^\d{4,12}$/.test(pin)) return setLocalError('Le code PIN est obligatoire : 4 à 12 chiffres.');
    if (creating && pin !== pin2) return setLocalError('Les deux codes PIN ne correspondent pas.');
    setLocalError('');
    onSubmit(pseudo, pin, creating);
  }

  const onEnter = (event: ReactKeyboardEvent) => {
    if (event.key === 'Enter') submit();
  };

  if (mode === 'choose') {
    return (
      <div className="login-wrap" style={loginWrapStyle}>
        <div className="login-card panel auth-choose" style={loginCardStyle}>
          <div className="brand">
            <Logo size={32} />
            <div className="brand-name">Meridian</div>
          </div>

          <h1 className="auth-title">Bienvenue</h1>
          <p className="muted">Simulateur de trading avec {moneyEUR(STARTING_CASH)} virtuels. Aucun argent réel.</p>

          <button type="button" className="auth-option primary" onClick={() => setMode('login')}>
            <strong>Se connecter</strong>
            <span>J’ai déjà un compte : pseudo et code PIN</span>
          </button>

          <div className="auth-or" aria-hidden="true">
            <i />
            <span>ou</span>
            <i />
          </div>

          <button type="button" className="auth-option" onClick={() => setMode('create')}>
            <strong>Créer un compte</strong>
            <span>Première visite : je choisis un pseudo et un code PIN</span>
          </button>

          <p className="muted login-note">Le code PIN est obligatoire pour protéger ton portefeuille.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap" style={loginWrapStyle}>
      <div className="login-card panel" style={loginCardStyle}>
        <div className="brand">
          <Logo size={32} />
          <div className="brand-name">Meridian</div>
        </div>

        <button
          type="button"
          className="auth-back"
          onClick={() => {
            setMode('choose');
            setLocalError('');
            setPin('');
            setPin2('');
          }}
        >
          ← Retour
        </button>

        <h1 className="auth-title">{creating ? 'Créer un compte' : 'Se connecter'}</h1>


        <p className="muted">
          {creating
            ? `Choisis un pseudo et un code PIN. Tu démarres avec ${moneyEUR(STARTING_CASH)} virtuels et ton portefeuille continue d’évoluer même quand tu fermes la page.`
            : 'Retrouve ton portefeuille, tes ordres et ton historique avec ton pseudo et ton code PIN.'}
        </p>

        <label className="field-label" htmlFor="login-pseudo">
          Pseudo
        </label>
        <input
          id="login-pseudo"
          className="input"
          value={pseudo}
          autoFocus
          autoComplete="username"
          maxLength={24}
          placeholder="ex. alex_92"
          onChange={(event) => setPseudo(event.target.value)}
          onKeyDown={onEnter}
        />

        <label className="field-label" htmlFor="login-pin">
          Code PIN (4 à 12 chiffres)
        </label>
        <input
          id="login-pin"
          className="input"
          type="password"
          inputMode="numeric"
          autoComplete={creating ? 'new-password' : 'current-password'}
          maxLength={12}
          value={pin}
          placeholder="••••"
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
          onKeyDown={onEnter}
        />

        {creating && (
          <>
            <label className="field-label" htmlFor="login-pin2">
              Confirme le code PIN
            </label>
            <input
              id="login-pin2"
              className="input"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={12}
              value={pin2}
              placeholder="••••"
              onChange={(event) => setPin2(event.target.value.replace(/\D/g, ''))}
              onKeyDown={onEnter}
            />
          </>
        )}

        {(localError || error) && <div className="alert error">{localError || error}</div>}

        <button type="button" className="btn btn-primary block" disabled={busy} onClick={submit}>
          {busy ? 'Patiente…' : creating ? 'Créer mon compte' : 'Me connecter'}
        </button>

        <p className="muted login-note">
          Note ton code PIN : il n’est pas récupérable. Simulation uniquement, aucun argent réel.
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   APPLICATION
   ========================================================= */

/** Symbole + nom de l'entreprise, cliquable : ouvre le graphique avec le prix d'achat. */
function SymbolLink({ symbol, name, onOpen }: { symbol: string; name?: string; onOpen: (symbol: string) => void }) {
  const full = name && name !== symbol ? name : ASSETS.find((item) => item.symbol === symbol)?.name ?? '';
  return (
    <button type="button" className="pos-link" title="Voir le graphique avec mon prix d'achat" onClick={() => onOpen(symbol)}>
      <strong>{symbol}</strong>
      {full && <span className="pos-name">{full}</span>}
    </button>
  );
}

const NAV_ICONS: Record<string, string> = {
  screener: 'M3 5h18l-7 8v6l-4 2v-8z',
  heatmap: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  comparer: 'M3 18l5-7 4 4 9-10M3 21h18',
  fiche: 'M12 3l8 5v8l-8 5-8-5V8zM12 8v8M8 10l4 2 4-2',
  journal: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  marches: 'M3 17l5-6 4 3 8-9M3 21h18',
  briefing: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  graphique: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  portefeuille: 'M3 7h18v13H3zM8 7V4h8v3',
  ordres: 'M5 4h14M5 10h14M5 16h9M17 16l2 2 3-4',
  analyse: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  alertes: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4',
  warren: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
  strategies: 'M4 6h6v6H4zM14 12h6v6h-6zM10 9h4v6',
  classement: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3',
  classe: 'M3 9l9-5 9 5-9 5zM7 12v5c0 1 2.5 3 5 3s5-2 5-3v-5',
  academie: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M9 8h6',
  lab3d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  etat: 'M4 13h4l2-6 4 12 2-6h4',
};

function sectorTagStyle(sector: string): React.CSSProperties {
  let h = 0;
  for (let i = 0; i < sector.length; i++) h = (h * 31 + sector.charCodeAt(i)) % 360;
  return { color: `hsl(${h} 80% 72%)`, background: `hsl(${h} 55% 30% / 0.28)` };
}

function App() {
  /* ---------- colonne d'ordres : suit la page, sans défilement séparé ---------- */

  const pinCleanup = useRef<(() => void) | null>(null);
  const pinRef = useCallback((el: HTMLDivElement | null) => {
    pinCleanup.current?.();
    pinCleanup.current = null;
    if (!el) return;

    const update = () => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;top:var(--sticky-top);visibility:hidden;pointer-events:none';
      document.body.appendChild(probe);
      const stickyTop = probe.getBoundingClientRect().top || 96;
      probe.remove();

      // Si la colonne est plus haute que l'écran, elle reste accrochée par le bas : on la voit en entier
      // en faisant défiler la page, comme le graphique, sans second défilement.
      const top = Math.min(stickyTop, window.innerHeight - el.offsetHeight - 12);
      el.style.top = `${Math.round(top)}px`;
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    pinCleanup.current = () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  /* ---------- compte ---------- */

  const [session, setSession] = useState<Session | null>(loadSession);
  const [accountReady, setAccountReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [bootError, setBootError] = useState('');
  const [bootTick, setBootTick] = useState(0);
  const [loggingIn, setLoggingIn] = useState(false);
  const [serverInfo, setServerInfo] = useState<{
    mode: AccountState['mode'];
    delayMinutes: number;
  }>({ mode: 'delayed', delayMinutes: 0 });

  /* ---------- navigation et filtres ---------- */

  const [activeTab, setActiveTab] = useState<AppTab>('accueil');
  const [selectedAsset, setSelectedAsset] = useState<Asset>(ASSETS[0]);
  const [period, setPeriod] = useState<Period>('1day');

  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('Tous');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const listsApi = useLists();
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const activeList = listsApi.lists.find((l) => l.id === activeListId) ?? null;
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'symbol',
    dir: 'asc',
  });

  /* ---------- données du compte (venant du serveur) ---------- */

  const [favorites, setFavorites] = useState<string[]>(DEFAULT_FAVORITES);
  const [levels, setLevels] = useState<Record<string, PriceLevel[]>>({});
  const [settings, setSettings] = useState<AppSettings>({ afterHours: false });
  const [usdEurText, setUsdEurText] = useState(DEFAULT_USD_EUR);
  const [portfolio, setPortfolio] = useState<Portfolio>(emptyPortfolio);
  const [equity, setEquity] = useState<EquityPoint[]>([]);

  /* ---------- classement ---------- */

  const [lbPeriod, setLbPeriod] = useState<'month' | 'all'>('month');
  const [lb, setLb] = useState<LbResult | null>(null);
  const [lbError, setLbError] = useState('');

  /* ---------- cours ---------- */

  const [quoteCache, setQuoteCache] = useState<Record<string, QuoteSnapshot>>({});
  const [indexFactors, setIndexFactors] = useState<Record<string, IndexFactor>>({});
  const liveIndices = useIndices();
  const [refQuote, setRefQuote] = useState<IndexQuote | null>(null);
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'error'>('connecting');

  const [chartData, setChartData] = useState<{ key: string; bars: Candle[] }>({
    key: '',
    bars: EMPTY_BARS,
  });
  const [chartError, setChartError] = useState<{ key: string; message: string } | null>(null);
  const [chartTick, setChartTick] = useState(0);

  /* ---------- formulaire d'ordre ---------- */

  const [side, setSide] = useState<Side>('ACHAT');
  const [orderType, setOrderType] = useState<OrderType>('MARCHÉ');
  const [quantity, setQuantity] = useState('1');
  const [sizeMode, setSizeMode] = useState<'amount' | 'qty'>('amount');
  const [amountText, setAmountText] = useState('1000');
  const [leverage, setLeverage] = useState('1');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [stopLossText, setStopLossText] = useState('');
  const [takeProfitText, setTakeProfitText] = useState('');
  const [trailingText, setTrailingText] = useState('');
  const [confirmKey, setConfirmKey] = useState('');

  /* ---------- indicateurs ---------- */

  const [showMM20, setShowMM20] = useState(true);
  const [showMM50, setShowMM50] = useState(true);
  const [showMM100, setShowMM100] = useState(false);
  const [showMM200, setShowMM200] = useState(false);
  const [showEMA20, setShowEMA20] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRSI, setShowRSI] = useState(true);
  const [showMACD, setShowMACD] = useState(true);
  const [showAutoSR, setShowAutoSR] = useState(true);
  const [srMulti, setSrMulti] = useState(false);

  const [indPrefs, setIndPrefs] = useState<IndicatorPrefs>(loadIndicatorPrefs);
  const [indQuery, setIndQuery] = useState('');
  const [indOpen, setIndOpen] = useState(false);

  const [levelPrice, setLevelPrice] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [clock, setClock] = useState(() => Date.now());

  const [mainVersion, setMainVersion] = useState(0);
  const [rsiVersion, setRsiVersion] = useState(0);
  const [macdVersion, setMacdVersion] = useState(0);
  const [equityVersion, setEquityVersion] = useState(0);

  /* ---------- références ---------- */

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const macdContainerRef = useRef<HTMLDivElement>(null);
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);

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
  const autoLinesRef = useRef<PriceLineHandle[]>([]);
  const fitKeyRef = useRef('');
  const periodRef = useRef<Period>(period);
  const barsRef = useRef<Candle[]>(EMPTY_BARS);
  const pollCountRef = useRef(0);

  const sessionRef = useRef<Session | null>(session);
  const quoteCacheRef = useRef(quoteCache);
  const chartDataRef = useRef(chartData);
  const marketOpenRef = useRef(false);
  const seenNoticesRef = useRef<Set<number>>(new Set());
  const savedPrefsRef = useRef('');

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

  // Barres mensuelles, hebdomadaires et journalières, pour des niveaux séparés par échelle de temps.
  const [tfBars, setTfBars] = useState<{ symbol: string; month: Candle[]; week: Candle[]; day: Candle[] }>({
    symbol: '',
    month: [],
    week: [],
    day: [],
  });

  useEffect(() => {
    if (!showAutoSR || !srMulti) return;
    const controller = new AbortController();
    const symbol = selectedAsset.symbol;

    Promise.allSettled(
      (['1month', '1week', '1day'] as const).map((p) => fetchHistoryCached(symbol, p as Period, controller.signal, 10 * 60_000)),
    ).then((r) => {
      if (controller.signal.aborted) return;
      const pick = (i: number): Candle[] => (r[i].status === 'fulfilled' ? (r[i] as PromiseFulfilledResult<Candle[]>).value : []);
      setTfBars({ symbol, month: pick(0), week: pick(1), day: pick(2) });
    });

    return () => controller.abort();
  }, [selectedAsset.symbol, showAutoSR, srMulti]);

  const autoLevels = useMemo(() => {
    if (!showAutoSR) return [] as AutoLevel[];
    const out: AutoLevel[] = [];
    const add = (tf: LevelTf, list: AutoLevel[]) => list.forEach((level) => out.push({ ...level, tf }));

    // Par défaut : uniquement les niveaux de l'unité de temps affichée (ils changent avec la période).
    if (!srMulti) {
      const own: LevelTf = period === '1month' ? 'month' : period === '1week' ? 'week' : period === '1day' ? 'day' : 'now';
      add(own, computeAutoLevels(bars, 3, period));
      return out;
    }

    if (tfBars.symbol === selectedAsset.symbol) {
      add('month', computeAutoLevels(tfBars.month, 2, '1month'));
      add('week', computeAutoLevels(tfBars.week, 2, '1week'));
      add('day', computeAutoLevels(tfBars.day, 3, '1day'));
    }
    if (!['1day', '1week', '1month'].includes(period)) add('now', computeAutoLevels(bars, 3, period));

    return out;
  }, [bars, showAutoSR, srMulti, period, tfBars, selectedAsset.symbol]);

  const livePositions = useMemo(
    () =>
      portfolio.positions.map((position) => {
        const quote = quoteCache[position.symbol];
        return quote ? { ...position, lastPriceUSD: quote.last } : position;
      }),
    [portfolio.positions, quoteCache],
  );

  const sectors = useMemo(
    () => ['Tous', ...Array.from(new Set(ASSETS.map((asset) => asset.sector))).sort()],
    [],
  );

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase();

    const list = ASSETS.filter((asset) => {
      if (sector !== 'Tous' && asset.sector !== sector) return false;
      if (favoritesOnly && !favorites.includes(asset.symbol)) return false;
      if (activeList && !activeList.symbols.includes(asset.symbol)) return false;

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
  }, [search, sector, favoritesOnly, favorites, activeList, sort, quoteCache]);

  const loadedQuotesCount = ASSETS.filter((asset) => quoteCache[asset.symbol]).length;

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
    const usedMargin = livePositions.reduce((sum, p) => sum + p.marginEUR, 0);
    const unrealized = livePositions.reduce((sum, p) => sum + positionPnL(p, fx), 0);
    const exposure = livePositions.reduce((sum, p) => sum + positionNotional(p, fx), 0);
    const totalEquity = portfolio.cashEUR + usedMargin + unrealized;

    const atRisk = livePositions.filter((p) => {
      const left = p.marginEUR + positionPnL(p, fx);
      return left <= p.marginEUR * MARGIN_WARNING_RATIO;
    });

    return { usedMargin, unrealized, exposure, totalEquity, atRisk };
  }, [livePositions, portfolio.cashEUR, fx]);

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
  sessionRef.current = session;
  quoteCacheRef.current = quoteCache;
  chartDataRef.current = chartData;
  marketOpenRef.current = market.open;
  periodRef.current = period;
  barsRef.current = bars;

  /* ---------- notifications ---------- */

  const notify = useCallback((text: string, kind: Notice['kind'] = 'info') => {
    const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);

    setToasts((current) => [...current.slice(-4), { id, kind, text }]);

    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 6500);
  }, []);

  const alertsApi = useAlerts(quoteCache, notify);
  const isAdmin = useIsAdmin(session?.pseudo);

  // Sur téléphone la barre d'onglets défile : l'onglet actif est ramené au centre.
  useEffect(() => {
    document.querySelector('.tabs .tab.active')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeTab, isAdmin]);

  const ingestNotices = useCallback(
    (list: ServerNotice[], initial: boolean, pseudo: string) => {
      const seen = seenNoticesRef.current;
      const fresh = list.filter((item) => !seen.has(item.id));
      list.forEach((item) => seen.add(item.id));

      const seenKey = `${SEEN_KEY}:${pseudo}`;

      if (initial) {
        const lastSeen = Number(window.localStorage.getItem(seenKey)) || 0;
        const missed = fresh.filter((item) => item.t > lastSeen);

        missed.slice(-3).forEach((item) => notify(item.text, item.kind));

        if (missed.length > 3) {
          notify(
            `Pendant ton absence : ${missed.length - 3} autre(s) évènement(s). Détails dans « Ordres » et « Portefeuille ».`,
            'info',
          );
        }
      } else {
        fresh.forEach((item) => notify(item.text, item.kind));
      }

      try {
        window.localStorage.setItem(seenKey, String(Date.now()));
      } catch {
        // Facultatif.
      }
    },
    [notify],
  );

  const applyState = useCallback(
    (state: AccountState, initial: boolean) => {
      if (state.portfolio) setPortfolio(state.portfolio);

      // Le serveur n'envoie la courbe que si on la demande (?equity=1).
      if (Array.isArray(state.equity)) setEquity(state.equity);

      setServerInfo((previous) =>
        previous.mode === state.mode && previous.delayMinutes === state.delayMinutes
          ? previous
          : { mode: state.mode, delayMinutes: state.delayMinutes },
      );

      if (initial) {
        savedPrefsRef.current = JSON.stringify({
          favorites: state.favorites,
          levels: state.levels,
          usdEur: state.usdEur,
          settings: state.settings,
        });

        setFavorites(state.favorites);
        setLevels(state.levels);
        setUsdEurText(state.usdEur);
        setSettings(state.settings as AppSettings);
      }

      ingestNotices(Array.isArray(state.notices) ? state.notices : [], initial, state.pseudo);
    },
    [ingestNotices],
  );

  const clearSession = useCallback((message = '') => {
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // Facultatif.
    }

    sessionRef.current = null;
    seenNoticesRef.current = new Set();
    savedPrefsRef.current = '';

    setSession(null);
    setAccountReady(false);
    setPortfolio(emptyPortfolio());
    setEquity([]);
    setFavorites(DEFAULT_FAVORITES);
    setLevels({});
    setSettings({ afterHours: false });
    setUsdEurText(DEFAULT_USD_EUR);
    setActiveTab('marches');
    setLb(null);
    setAuthError(message);
  }, []);

  const callApi = useCallback(
    async <T,>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> => {
      try {
        return await apiRequest<T>(method, path, sessionRef.current, body);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) clearSession(error.message);
        throw error;
      }
    },
    [clearSession],
  );

  async function handleLogin(pseudo: string, pin: string, create: boolean) {
    setLoggingIn(true);
    setAuthError('');

    try {
      const result = await apiRequest<{ created: boolean; state: AccountState }>(
        'POST',
        '/api/login',
        null,
        { pseudo, pin, create },
      );

      const next: Session = { pseudo: result.state.pseudo, pin: pin.trim() };

      try {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      } catch {
        // Facultatif.
      }

      seenNoticesRef.current = new Set();
      sessionRef.current = next;

      setSession(next);
      applyState(result.state, true);
      setAccountReady(true);

      if (result.created) {
        notify(`Compte « ${next.pseudo} » créé avec ${moneyEUR(STARTING_CASH)}.`, 'success');
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Connexion impossible.');
    } finally {
      setLoggingIn(false);
    }
  }

  /* =======================================================
     HORLOGE
     ======================================================= */

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);

  /* =======================================================
     COMPTE : chargement au démarrage puis synchronisation
     ======================================================= */

  useEffect(() => {
    if (!session || accountReady) return;

    const controller = new AbortController();
    let retry: number | undefined;

    // Démarrage rapide : on affiche d'abord le compte sans la courbe (la partie lente),
    // puis la courbe arrive en arrière-plan.
    apiRequest<AccountState>('GET', '/api/state', session, undefined, controller.signal)
      .then((state) => {
        if (controller.signal.aborted) return;
        applyState(state, true);
        setAccountReady(true);
        setBootError('');
        apiRequest<AccountState>('GET', '/api/state?equity=1', session, undefined, controller.signal)
          .then((full) => { if (!controller.signal.aborted && Array.isArray(full.equity)) setEquity(full.equity); })
          .catch(() => {});
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        if (error instanceof ApiError && error.status === 401) {
          clearSession(error.message);
          return;
        }

        setBootError('Serveur injoignable. Nouvelle tentative dans quelques secondes…');
        retry = window.setTimeout(() => setBootTick((value) => value + 1), 3000);
      });

    return () => {
      controller.abort();
      if (retry !== undefined) window.clearTimeout(retry);
    };
  }, [session, accountReady, bootTick, applyState, clearSession]);

  // Le serveur fait tourner le moteur d'ordres : on relit l'état toutes les 3 s
  // (avec la courbe d'équité environ toutes les 30 s).
  useEffect(() => {
    if (!session || !accountReady) return;

    let stopped = false;

    const id = window.setInterval(async () => {
      if (document.hidden || stopped) return;

      pollCountRef.current += 1;
      const withEquity = pollCountRef.current % 10 === 0;

      try {
        const state = await apiRequest<AccountState>(
          'GET',
          withEquity ? '/api/state?equity=1' : '/api/state',
          sessionRef.current,
        );
        if (!stopped) applyState(state, false);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) clearSession(error.message);
      }
    }, 3000);

    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [session, accountReady, applyState, clearSession]);

  // Préférences (favoris, niveaux, taux de change, options) → serveur.
  useEffect(() => {
    if (!accountReady) return;

    const key = JSON.stringify({ favorites, levels, usdEur: usdEurText, settings });
    if (savedPrefsRef.current === key) return;

    const id = window.setTimeout(() => {
      apiRequest('PUT', '/api/prefs', sessionRef.current, {
        favorites,
        levels,
        usdEur: usdEurText,
        settings,
      })
        .then(() => {
          savedPrefsRef.current = key;
        })
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 401) clearSession(error.message);
          else notify('Préférences non sauvegardées sur le serveur.', 'error');
        });
    }, 600);

    return () => window.clearTimeout(id);
  }, [accountReady, favorites, levels, usdEurText, settings, notify, clearSession]);

  useEffect(() => {
    saveIndicatorPrefs(indPrefs);
  }, [indPrefs]);

  /* =======================================================
     CLASSEMENT
     ======================================================= */

  useEffect(() => {
    if (activeTab !== 'classement') return;

    let stopped = false;

    const load = async () => {
      try {
        const result = await apiRequest<LbResult>(
          'GET',
          `/api/leaderboard?period=${lbPeriod}`,
          sessionRef.current,
        );
        if (!stopped) {
          setLb(result);
          setLbError('');
        }
      } catch (error) {
        if (!stopped) {
          setLbError(error instanceof Error ? error.message : 'Classement indisponible.');
        }
      }
    };

    void load();
    const id = window.setInterval(() => void load(), 10_000);

    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [activeTab, lbPeriod]);

  /* =======================================================
     COURS : lus depuis le cache du serveur
     ======================================================= */

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let backoff = 0;
    let failures = 0;

    const tick = async () => {
      if (controller.signal.aborted) return;

      if (document.hidden) {
        timer = window.setTimeout(tick, 2000);
        return;
      }

      let wait = 1000;

      try {
        const result = await fetchSnapshots(ALL_SYMBOLS, controller.signal);
        if (controller.signal.aborted) return;

        const extra = (result as unknown as { indexFactors?: Record<string, IndexFactor> })
          .indexFactors;

        if (extra) {
          setIndexFactors((current) =>
            JSON.stringify(current) === JSON.stringify(extra) ? current : extra,
          );
        }

        const now = Date.now();
        const cache = quoteCacheRef.current;
        const batch: Record<string, QuoteSnapshot> = {};

        for (const [symbol, snap] of Object.entries(result.snapshots)) {
          if (!Number.isFinite(snap.price) || snap.price <= 0) continue;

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
          };

          if (
            before &&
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
        failures = 0;
        setLiveStatus('live');
        wait = result.delayMinutes > 0 ? 3000 : marketOpenRef.current ? 1000 : 5000;
      } catch (error) {
        if (controller.signal.aborted) return;

        backoff = Math.min(backoff === 0 ? 2000 : backoff * 2, 15000);
        wait = backoff;
        failures += 1;
        if (failures >= 3) setLiveStatus('error');
        console.warn('Cours indisponibles :', error);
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
     HISTORIQUE DU GRAPHIQUE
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
        if (chartDataRef.current.key === key) return;

        setChartError({
          key,
          message: error instanceof Error ? error.message : 'Erreur inconnue de chargement.',
        });
      });

    return () => controller.abort();
  }, [selectedAsset.symbol, period, chartTick]);

  /* =======================================================
     GRAPHIQUE PRINCIPAL
     ======================================================= */

  useEffect(() => {
    if (activeTab !== 'graphique' || !accountReady) return;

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
      autoLinesRef.current = [];
    };
  }, [activeTab, accountReady]);

  /* ---------- RSI ---------- */

  useEffect(() => {
    if (activeTab !== 'graphique' || !accountReady || !showRSI) return;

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
      color: '#b79af7',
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
  }, [activeTab, accountReady, showRSI]);

  /* ---------- MACD ---------- */

  useEffect(() => {
    if (activeTab !== 'graphique' || !accountReady || !showMACD) return;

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
  }, [activeTab, accountReady, showMACD]);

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

    if (fitKeyRef.current !== chartKey) {
      fitKeyRef.current = chartKey;

      const visible = INITIAL_VISIBLE[period];

      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, bars.length - visible),
        to: bars.length + 3,
      });
    }
  }, [bars, indicators, activeTab, mainVersion, chartKey, period]);

  // La dernière bougie suit le prix reçu (séance ouverte uniquement).
  useEffect(() => {
    const series = candleSeriesRef.current;
    const last = barsRef.current[barsRef.current.length - 1];
    const price = selectedQuote?.last;

    if (activeTab !== 'graphique' || !series || !last || price === undefined || !market.open) return;

    series.update({
      time: last.time,
      open: last.open,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
    });
  }, [selectedQuote?.last, bars, activeTab, market.open, mainVersion]);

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

  /* ---------- Ma position sur le graphique : prix d'achat, gain en direct, stop et objectif (comme TradingView) ---------- */

  const posLinesRef = useRef<PriceLineHandle[]>([]);

  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series || activeTab !== 'graphique') return;

    for (const handle of posLinesRef.current) {
      try {
        series.removePriceLine(handle);
      } catch {
        // Ligne déjà supprimée avec l'ancien graphique.
      }
    }
    posLinesRef.current = [];

    const position = livePositions.find((p) => p.symbol === selectedAsset.symbol);
    if (!position) return;

    const pnl = fx > 0 ? positionPnL(position, fx) : 0;
    const long = position.quantity > 0;
    const color = pnl >= 0 ? THEME.up : THEME.down;
    const sign = pnl >= 0 ? '+' : '−';
    const lines: PriceLineHandle[] = [
      series.createPriceLine({
        price: position.averagePriceUSD,
        color,
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `${long ? 'Achat' : 'Vente'} ${numberFormat(Math.abs(position.quantity))} · ${sign}${moneyEUR(Math.abs(pnl))}`,
      }),
    ];
    if (position.stopLoss) {
      lines.push(series.createPriceLine({ price: position.stopLoss, color: THEME.down, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'Stop-loss' }));
    }
    if (position.takeProfit) {
      lines.push(series.createPriceLine({ price: position.takeProfit, color: THEME.up, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'Objectif' }));
    }
    posLinesRef.current = lines;
  }, [livePositions, selectedAsset.symbol, activeTab, mainVersion, fx]);

  /* ---------- Supports et résistances (manuels) ---------- */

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

  /* ---------- Supports et résistances (automatiques) ---------- */

  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series || activeTab !== 'graphique') return;

    for (const handle of autoLinesRef.current) {
      try {
        series.removePriceLine(handle);
      } catch {
        // Ligne déjà supprimée avec l'ancien graphique.
      }
    }

    autoLinesRef.current = autoLevels.map((level) => {
      const style = TF_STYLE[level.tf ?? 'now'];
      return series.createPriceLine({
        price: level.price,
        color: level.type === 'SUPPORT' ? style.support : style.resistance,
        lineWidth: style.width,
        lineStyle: style.dash === 'solid' ? LineStyle.Solid : style.dash === 'dashed' ? LineStyle.Dashed : LineStyle.Dotted,
        axisLabelVisible: true,
        title: `${level.type === 'SUPPORT' ? 'S' : 'R'} ${style.short}`,
      });
    });
  }, [autoLevels, activeTab, mainVersion]);

  /* ---------- Courbe d'équité (onglet portefeuille) ---------- */

  useEffect(() => {
    if (activeTab !== 'portefeuille' || !accountReady) return;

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
      topColor: 'rgba(139,157,255,0.22)',
      bottomColor: 'rgba(139,157,255,0)',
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
  }, [activeTab, accountReady]);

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

  function openChartOf(symbol: string) {
    const asset = ASSETS.find((item) => item.symbol === symbol);
    if (asset) selectAsset(asset);
  }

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
    const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);

    setLevels((current) => ({
      ...current,
      [symbol]: [...(current[symbol] ?? []), { id, type, price: value }],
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

  const leverageNumber = Number(leverage);
  const limitNumber = parseDecimal(limitPrice);
  const stopNumber = parseDecimal(stopPrice);

  const draftKey = [
    selectedAsset.symbol,
    side,
    orderType,
    quantity,
    sizeMode,
    amountText,
    leverage,
    limitPrice,
    stopPrice,
    stopLossText,
    takeProfitText,
    trailingText,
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

  const sizingPriceUSD =
    estimatedPrice ?? (refPrice ? (direction === 1 ? askOf(refPrice) : bidOf(refPrice)) : undefined);

  const amountNumber = parseDecimal(amountText);

  const quantityNumber =
    sizeMode === 'amount'
      ? sizingPriceUSD && fx > 0 && amountNumber > 0 && leverageNumber > 0
        ? Math.floor(((amountNumber * leverageNumber) / (sizingPriceUSD * fx)) * 1000) / 1000
        : 0
      : Number(quantity);

  const exposureEUR = sizingPriceUSD && fx > 0 ? quantityNumber * sizingPriceUSD * fx : 0;

  const maxAmount =
    leverageNumber > 0
      ? Math.max(
          0,
          Math.floor(
            Math.min(
              portfolio.cashEUR - MIN_FEE_EUR,
              portfolio.cashEUR / (1 + leverageNumber * FEE_RATE),
            ) *
              MAX_SAFETY *
              100,
          ) / 100,
        )
      : 0;

  const existingPosition = livePositions.find((p) => p.symbol === selectedAsset.symbol);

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
      ? estimatedPrice + direction * -1 * ((1 - LIQ_RATIO) * previewMargin) / (openingQty * fx)
      : undefined;

  const liquidationPrice =
    rawLiquidation !== undefined && rawLiquidation > 0 ? rawLiquidation : undefined;

  const liqMovePct = leverageNumber > 20 ? ((1 - LIQ_RATIO) / leverageNumber) * 100 : null;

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

  function applyQuickPct(pct: number) {
    if (sizeMode === 'amount') {
      setAmountText(String(Math.floor(maxAmount * pct * 100) / 100));
    } else {
      setQuantity(String(Math.floor(maxQuantity * pct * 1000) / 1000));
    }
  }

  async function submitOrder() {
    const price = selectedQuote?.last ?? lastBar?.close;

    if (!price || !Number.isFinite(price)) {
      notify('Aucun cours disponible pour cet instrument.', 'error');
      return;
    }

    if (fx <= 0) {
      notify('Taux USD/EUR indisponible.', 'error');
      return;
    }

    if (!Number.isFinite(quantityNumber) || quantityNumber <= 0) {
      notify(
        sizeMode === 'amount'
          ? 'Entre un montant valide : il doit permettre d’acheter au moins 0,001 titre.'
          : 'La quantité doit être supérieure à zéro.',
        'error',
      );
      return;
    }

    if (sizeMode === 'amount' && closingQty === 0 && amountNumber + previewFee > portfolio.cashEUR) {
      notify('Montant trop élevé : marge + frais dépassent tes liquidités. Utilise « Max ».', 'error');
      return;
    }

    if (!LEVERAGES.includes(leverageNumber)) {
      notify('Levier invalide.', 'error');
      return;
    }

    if (!awaitingConfirmation) {
      setConfirmKey(draftKey);
      return;
    }

    setConfirmKey('');

    const needsLimit = orderType === 'LIMITE' || orderType === 'STOP-LIMITE';
    const needsStop = orderType === 'STOP' || orderType === 'STOP-LIMITE';

    try {
      const result = await callApi<{ state: AccountState; pending: boolean }>(
        'POST',
        '/api/order',
        {
          symbol: selectedAsset.symbol,
          name: selectedAsset.name,
          side,
          type: orderType,
          quantity: quantityNumber,
          leverage: leverageNumber,
          limitPrice: needsLimit ? limitNumber : undefined,
          triggerPrice: needsStop ? stopNumber : undefined,
          stopLoss: positiveOrUndefined(stopLossText),
          takeProfit: positiveOrUndefined(takeProfitText),
          trailingPct: positiveOrUndefined(trailingText),
        },
      );

      applyState(result.state, false);

      if (result.pending) {
        notify(
          !canTrade
            ? 'Marché fermé : l’ordre part à l’ouverture de la séance.'
            : orderType === 'MARCHÉ'
              ? 'Ordre enregistré.'
              : 'Ordre enregistré : il sera exécuté dès que le seuil est atteint.',
          'info',
        );
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      notify(error instanceof Error ? error.message : 'Ordre refusé.', 'error');
    }
  }

  async function cancelOrder(id: number) {
    try {
      const result = await callApi<{ state: AccountState }>('POST', `/api/order/${id}/cancel`, {});
      applyState(result.state, false);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        notify('Annulation impossible.', 'error');
      }
    }
  }

  async function closePositionManually(symbol: string) {
    if (!canTrade) {
      notify('Marché fermé : la clôture n’est possible qu’en séance.', 'error');
      return;
    }

    try {
      const result = await callApi<{ state: AccountState }>(
        'POST',
        `/api/position/${encodeURIComponent(symbol)}/close`,
        {},
      );
      applyState(result.state, false);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        notify(error instanceof Error ? error.message : 'Clôture impossible.', 'error');
      }
    }
  }

  async function updatePositionLevel(
    symbol: string,
    field: 'stopLoss' | 'takeProfit' | 'trailingPct',
    value: number | undefined,
  ) {
    try {
      const result = await callApi<{ state: AccountState }>(
        'POST',
        `/api/position/${encodeURIComponent(symbol)}/levels`,
        { [field]: value ?? null },
      );
      applyState(result.state, false);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        notify(error instanceof Error ? error.message : 'Modification refusée.', 'error');
      }
    }
  }

  async function resetPortfolio() {
    const accepted = window.confirm(
      'Réinitialiser le portefeuille à 100 000 € et effacer positions, ordres, historique et courbe ?',
    );

    if (!accepted) return;

    try {
      const result = await callApi<{ state: AccountState }>('POST', '/api/reset', {});
      seenNoticesRef.current = new Set();
      applyState(result.state, false);
      notify('Portefeuille réinitialisé.', 'success');
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        notify('Réinitialisation impossible.', 'error');
      }
    }
  }

  function exportData() {
    const data = {
      pseudo: session?.pseudo,
      exportedAt: new Date().toISOString(),
      portfolio,
      favorites,
      levels,
      usdEur: usdEurText,
      settings,
      equity,
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `meridian-${session?.pseudo ?? 'compte'}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();

    URL.revokeObjectURL(url);
    notify('Sauvegarde exportée.', 'success');
  }

  /* =======================================================
     VALEURS D'AFFICHAGE
     ======================================================= */

  const chartPrice = selectedQuote?.last ?? lastBar?.close;
  const dailyVariation = selectedQuote?.changePct ?? null;

  useEffect(() => {
    const priceText = chartPrice !== undefined ? moneyUSD(chartPrice) : null;
    document.title = priceText
      ? `${selectedAsset.symbol} ${priceText} · Meridian`
      : `${selectedAsset.symbol} · Meridian`;
  }, [selectedAsset.symbol, chartPrice]);

  const delayed = serverInfo.delayMinutes > 0;
  const hybridMode = String(serverInfo.mode) === 'hybrid';

  const quotesStatusText =
    liveStatus === 'error'
      ? 'Cours indisponibles : nouvelle tentative…'
      : `${loadedQuotesCount}/${ASSETS.length} cours reçus`;

  const quoteAgeText = !selectedQuote
    ? 'Chargement du cours…'
    : liveStatus === 'error'
      ? 'Flux interrompu : dernier cours connu'
      : delayed
        ? `Données consolidées (SIP) différées de ${serverInfo.delayMinutes} min`
        : hybridMode
          ? market.open
            ? 'En direct (transactions IEX) · variation calculée sur la clôture officielle'
            : 'Marché fermé : clôture de la dernière séance'
          : serverInfo.mode === 'iex'
            ? 'En direct · échanges IEX uniquement'
            : 'En direct';

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'accueil', label: 'Vue d’ensemble' },
    { id: 'marches', label: 'Marchés' },
    { id: 'briefing', label: 'Briefing' },
    { id: 'graphique', label: 'Graphique' },
    { id: 'portefeuille', label: 'Portefeuille' },
    { id: 'ordres', label: 'Ordres' },
    { id: 'classement', label: 'Classement' },
    { id: 'analyse', label: 'Analyse' },
    { id: 'alertes', label: 'Alertes' },
    { id: 'warren', label: 'Warren' },
    { id: 'strategies', label: 'Stratégies' },
    { id: 'academie', label: 'Académie' },
    { id: 'classe', label: 'Classe' },
    { id: 'screener', label: 'Screener' },
    { id: 'heatmap', label: 'Heatmap' },
    { id: 'comparer', label: 'Comparer' },
    { id: 'fiche', label: 'Fiche entreprise' },
    { id: 'journal', label: 'Journal' },
    { id: 'lab3d', label: 'Lab 3D' },
    ...(isAdmin ? [{ id: 'etat' as AppTab, label: 'État' }] : []),
  ];

  const navGroups: { label: string; items: { id: AppTab; label: string }[] }[] = [
    { label: 'Aperçu', items: [{ id: 'accueil', label: 'Vue d’ensemble' }, { id: 'marches', label: 'Marchés' }] },
    { label: 'Trading', items: [{ id: 'graphique', label: 'Graphique' }, { id: 'portefeuille', label: 'Portefeuille' }, { id: 'ordres', label: 'Ordres' }, { id: 'journal', label: 'Journal' }] },
    { label: 'Analyse', items: [{ id: 'briefing', label: 'Briefing du jour' }, { id: 'analyse', label: 'Analyse' }, { id: 'alertes', label: 'Alertes' }] },
    { label: 'Outils', items: [{ id: 'screener', label: 'Screener' }, { id: 'heatmap', label: 'Heatmap' }, { id: 'comparer', label: 'Comparer' }, { id: 'fiche', label: 'Fiche entreprise' }] },
    { label: 'Warren', items: [{ id: 'warren', label: 'Warren (IA)' }, { id: 'strategies', label: 'Stratégies' }] },
    { label: 'Compétition', items: [{ id: 'classement', label: 'Classement' }, { id: 'classe', label: 'Classe' }] },
    { label: 'Apprendre', items: [{ id: 'academie', label: 'Académie' }, { id: 'lab3d', label: 'Lab 3D' }] },
    { label: 'État', items: [{ id: 'etat', label: 'État' }] },
  ];

  const overlayOptions = [
    { label: 'MM 20', active: showMM20, toggle: () => setShowMM20((v) => !v), color: '#f0c35a' },
    { label: 'MM 50', active: showMM50, toggle: () => setShowMM50((v) => !v), color: '#5eb0f0' },
    { label: 'MM 100', active: showMM100, toggle: () => setShowMM100((v) => !v), color: '#b79af7' },
    { label: 'MM 200', active: showMM200, toggle: () => setShowMM200((v) => !v), color: '#f27fab' },
    { label: 'EMA 20', active: showEMA20, toggle: () => setShowEMA20((v) => !v), color: '#47d7be' },
    { label: 'Bollinger', active: showBollinger, toggle: () => setShowBollinger((v) => !v), color: '#8e95f0' },
    { label: 'Volume', active: showVolume, toggle: () => setShowVolume((v) => !v), color: '#7c8db3' },
    { label: 'S/R auto', active: showAutoSR, toggle: () => setShowAutoSR((v) => !v), color: '#2ebd85' },
    { label: 'S/R multi-échelles', active: showAutoSR && srMulti, toggle: () => { setShowAutoSR(true); setSrMulti((v) => !v); }, color: '#b79af7' },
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

  const toastStack = (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`}>
          {toast.text}
        </div>
      ))}
    </div>
  );

  /* =======================================================
     ÉCRANS : connexion et chargement du compte
     ======================================================= */

  if (!session) {
    return (
      <div className="app">
        <LoginScreen busy={loggingIn} error={authError} onSubmit={handleLogin} />
        {toastStack}
      </div>
    );
  }

  if (!accountReady) {
    return (
      <div className="app">
        <div className="login-wrap" style={loginWrapStyle}>
          <div className="login-card panel" style={loginCardStyle}>
            <div className="brand">
              <Logo size={32} />
              <div className="brand-name">Meridian</div>
            </div>
            <h1>Connexion au compte « {session.pseudo} »…</h1>
            {bootError && <div className="alert warn">{bootError}</div>}
            <button type="button" className="btn block" onClick={() => clearSession()}>
              Changer de compte
            </button>
          </div>
        </div>
        {toastStack}
      </div>
    );
  }

  /* =======================================================
     FORMULAIRE D'ORDRE (utilisé dans « Ordres » et à côté du graphique)
     ======================================================= */

  const renderOrderForm = (compact: boolean) => (
    <div className={`panel pad order-form ${compact ? 'compact' : ''}`}>
      <h2>Nouvel ordre</h2>

      {!compact && (
        <>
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
        </>
      )}

      {compact && (
        <p className="muted">
          {selectedAsset.name} ({selectedAsset.symbol})
        </p>
      )}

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

      <label className="field-label" htmlFor={`order-type-${compact ? 'c' : 'f'}`}>
        Type d’ordre
      </label>
      <select
        id={`order-type-${compact ? 'c' : 'f'}`}
        className="select"
        value={orderType}
        onChange={(event) => setOrderType(event.target.value as OrderType)}
      >
        <option value="MARCHÉ">Au marché : immédiat</option>
        <option value="LIMITE">Limite : prix maximum / minimum</option>
        <option value="STOP">Stop : se déclenche au seuil</option>
        <option value="STOP-LIMITE">Stop-limite : seuil puis limite</option>
      </select>

      <div className="segmented" role="group" aria-label="Taille de l’ordre">
        <button
          type="button"
          className={sizeMode === 'amount' ? 'on' : ''}
          aria-pressed={sizeMode === 'amount'}
          onClick={() => setSizeMode('amount')}
        >
          Montant (€)
        </button>
        <button
          type="button"
          className={sizeMode === 'qty' ? 'on' : ''}
          aria-pressed={sizeMode === 'qty'}
          onClick={() => setSizeMode('qty')}
        >
          Quantité
        </button>
      </div>

      <div className="form-grid">
        <div>
          {sizeMode === 'amount' ? (
            <>
              <div className="label-row">
                <label className="field-label" htmlFor="order-amount">
                  Montant investi (marge)
                </label>
                <button
                  type="button"
                  className="link-btn"
                  disabled={maxAmount <= 0}
                  title="Maximum selon tes liquidités, le levier et les frais"
                  onClick={() => setAmountText(String(maxAmount))}
                >
                  Max
                </button>
              </div>
              <input
                id="order-amount"
                className="input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amountText}
                onChange={(event) => setAmountText(cleanDecimal(event.target.value))}
              />
            </>
          ) : (
            <>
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
            </>
          )}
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

      <div className="quick-pcts" role="group" aria-label="Part du maximum">
        {[0.25, 0.5, 0.75, 1].map((pct) => (
          <button
            type="button"
            key={pct}
            disabled={(sizeMode === 'amount' ? maxAmount : maxQuantity) <= 0}
            onClick={() => applyQuickPct(pct)}
          >
            {pct * 100} %
          </button>
        ))}
      </div>

      {sizeMode === 'amount' && (
        <p className="hint">
          Exposition : <strong>{moneyEUR(exposureEUR)}</strong> ({numberFormat(quantityNumber)}{' '}
          titres). Une variation de 1 % du cours change ton résultat de{' '}
          <strong>{moneyEUR(exposureEUR / 100)}</strong>.
        </p>
      )}

      {liqMovePct !== null && (
        <div className="alert warn" role="alert">
          <strong>Levier {leverageNumber}x :</strong> une variation de{' '}
          <strong>{numberFormat(liqMovePct)} %</strong> contre ta position suffit à la liquider
          (marge restante &lt; {Math.round(LIQ_RATIO * 100)} %). L’écart achat/vente (
          {(SPREAD_RATE * 100).toFixed(2)} %) et les frais rapprochent encore ce seuil.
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

      <label className="field-label" htmlFor="order-trail">
        Stop suiveur en % (option)
      </label>
      <input
        id="order-trail"
        className="input"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="ex. 5 : le stop reste 5 % sous le plus haut"
        value={trailingText}
        onChange={(event) => setTrailingText(cleanDecimal(event.target.value))}
      />
      {!compact && (
        <p className="muted">
          Le stop monte avec le cours (ou descend si tu es en vente à découvert) et ne recule
          jamais.
        </p>
      )}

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
          <span>Montant de l’ordre (exposition)</span>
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
          onChange={(event) =>
            setSettings((current) => ({ ...current, afterHours: event.target.checked }))
          }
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
  );

  /* =======================================================
     RENDU
     ======================================================= */

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <Logo size={32} />
          <div>
            <div className="brand-name">Meridian</div>
          </div>
        </div>

        <nav className="tabs" aria-label="Navigation principale">
          {navGroups.map((g) => {
            const items = g.items.filter((i) => navItems.some((n) => n.id === i.id));
            if (!items.length) return null;
            const single = items.length === 1;
            return (
              <div className="nav-sec" key={g.label} data-sec={g.label}>
                {!single && <div className="nav-title">{g.label}</div>}
                {items.map((i) => (
                  <button
                    type="button"
                    key={i.id}
                    className={`nav-item ${activeTab === i.id ? 'active' : ''}`}
                    aria-current={activeTab === i.id ? 'page' : undefined}
                    onClick={() => setActiveTab(i.id)}
                  >
                    <svg className="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><path d={NAV_ICONS[i.id] ?? NAV_ICONS.marches} /></svg>
                    <span>{i.label}</span>
                    {i.id === 'ordres' && pendingOrders.length > 0 && <span className="tab-count">{pendingOrders.length}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="header-meta">
          <span
            className={`live-pill ${liveStatus}`}
            title={
              liveStatus === 'live'
                ? delayed
                  ? `Cours consolidés, différés de ${serverInfo.delayMinutes} min (plan gratuit)`
                  : 'Prix rafraîchis en continu'
                : liveStatus === 'error'
                  ? 'Cours interrompus : nouvelle tentative automatique'
                  : 'Connexion aux cours…'
            }
          >
            <i aria-hidden="true" />
            {liveStatus === 'live'
              ? delayed
                ? `Différé ${serverInfo.delayMinutes} min`
                : 'Direct'
              : liveStatus === 'error'
                ? 'Hors ligne'
                : 'Connexion…'}
          </span>
          <span className={`market-pill ${market.open ? 'open' : 'closed'}`}>
            <i aria-hidden="true" />
            {market.label}
          </span>
          <span className="equity-figure" title="Valeur nette estimée">
            {moneyEUR(metrics.totalEquity)}
          </span>
          <button
            type="button"
            className="btn btn-sm user-btn"
            title="Se déconnecter (ton portefeuille continue d’évoluer sur le serveur)"
            onClick={() => clearSession()}
          >
            {session.pseudo} · Quitter
          </button>
        </div>
      </header>

      <Palette tabs={navGroups.flatMap((g) => g.items.map((i) => ({ id: i.id, label: i.label, group: g.label })))} onTab={(id) => setActiveTab(id as AppTab)} onAsset={openChartOf} />
      <main className="page">
        {/* ===================== MARCHÉS ===================== */}
        {activeTab === 'marches' && (
          <section className="stack">
            <div className="page-head">
              <div>
                <h1>Marchés</h1>
                <p className="page-sub">
                  Clique sur un indice, l’or, le Bitcoin… pour voir son graphique. Les instruments marqués « non négociables » sont en consultation seule.
                </p>
              </div>

              <div className="head-actions">
                <span className="muted">{quotesStatusText}</span>
              </div>
            </div>

            <div className="index-strip">
              {liveIndices.ok
                ? ['SPX', 'NDX', 'DJI', 'RUT', 'CAC', 'DAX', 'FTSE', 'N225', 'ES', 'VIX'].flatMap((k) => {
                    const q = liveIndices.bySymbol[k];
                    if (!q) return [];
                    const asset = q.etf ? ASSETS.find((item) => item.symbol === q.etf) : undefined;

                    return [
                      <button
                        type="button"
                        key={k}
                        className="index-tile"
                        title={`${q.name} · ${q.source}${q.delayed ? ' (différé)' : ''}${asset ? ` · cliquer pour trader ${q.etf}` : ' · indice de référence, non négociable : cliquer pour voir le graphique'}`}
                        onClick={() => (asset ? selectAsset(asset) : setRefQuote(q))}
                      >
                        <span className="index-name">{q.name}</span>
                        <LivePrice value={q.price} format={() => formatLevel(q)} />
                        <span className={signClass(q.changePct ?? undefined)}>
                          {q.changePct === null ? '—' : arrowPercent(q.changePct)}
                        </span>
                      </button>,
                    ];
                  })
                : INDEX_TILES.map((tile) => {
                    const asset = ASSETS.find((item) => item.symbol === tile.symbol);
                    const quote = quoteCache[tile.symbol];
                    if (!asset) return null;
                    const info = indexFactors[tile.symbol];
                    const factor = info?.factor ?? tile.factor;
                    return (
                      <button type="button" key={tile.symbol} className="index-tile" onClick={() => selectAsset(asset)}>
                        <span className="index-name">{tile.label}</span>
                        <LivePrice value={quote ? quote.last * factor : undefined} format={indexPoints} />
                        <span className={signClass(quote?.changePct)}>{quote ? arrowPercent(quote.changePct) : '—'}</span>
                      </button>
                    );
                  })}
            </div>

            {liveIndices.ok && (
              <>
                <h3 className="ref-title">Matières premières, crypto, devises et taux <small className="muted">· consultation seule, non négociables</small></h3>
                <div className="index-strip ref-strip">
                  {['GOLD', 'SILVER', 'WTI', 'BRENT', 'COPPER', 'NATGAS', 'BTC', 'ETH', 'SOL', 'EURUSD', 'DXY', 'US10Y', 'COMP', 'SX5E', 'HSI'].flatMap((k) => {
                    const q = liveIndices.bySymbol[k];
                    if (!q) return [];
                    return [
                      <button type="button" key={k} className="index-tile" title={`${q.name} · ${q.source}${q.delayed ? ' (différé)' : ''} · non négociable : cliquer pour voir le graphique`} onClick={() => setRefQuote(q)}>
                        <span className="index-name">{q.name}</span>
                        <LivePrice value={q.price} format={() => formatLevel(q)} />
                        <span className={signClass(q.changePct ?? undefined)}>{q.changePct === null ? '—' : arrowPercent(q.changePct)}</span>
                      </button>,
                    ];
                  })}
                </div>
              </>
            )}
            {refQuote && <RefChart quote={liveIndices.bySymbol[refQuote.symbol] ?? refQuote} onClose={() => setRefQuote(null)} />}

            <div className="panel pad">
              <ListBar api={listsApi} activeId={activeListId} onSelect={setActiveListId} />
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
                              <AddToList symbol={asset.symbol} api={listsApi} />
                              <strong>{asset.symbol}</strong>
                            </div>
                          </td>
                          <td>{asset.name}</td>
                          <td>
                            <span className="tag" style={sectorTagStyle(asset.sector)}>{asset.sector}</span>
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
            <BidAskStrip symbol={selectedAsset.symbol} />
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
                    <select
                      className={`period-more ${MORE_PERIODS.some((m) => m.value === period) ? 'on' : ''}`}
                      aria-label="Autres intervalles"
                      value={MORE_PERIODS.some((m) => m.value === period) ? period : ''}
                      onChange={(event) => event.target.value && setPeriod(event.target.value as Period)}
                    >
                      <option value="">Autres…</option>
                      {MORE_PERIODS.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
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
                <div className="dw-wrap">
                  <div className="chart-box" ref={mainContainerRef} />
                  <Drawings chart={mainChartRef.current} series={candleSeriesRef.current} getBars={() => barsRef.current} storageKey={chartKey} version={mainVersion} />
                </div>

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
                    <span>Tes niveaux sont sauvegardés sur ton compte pour {selectedAsset.symbol}.</span>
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
                <div className="side-pin" ref={pinRef}>
                {renderOrderForm(true)}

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
                      <span>Exposition : {moneyEUR(positionNotional(existingPosition, fx))}</span>
                      {existingPosition.stopLoss !== undefined && (
                        <span>
                          {existingPosition.trailingPct ? 'Stop suiveur' : 'Stop-loss'} :{' '}
                          {moneyUSD(existingPosition.stopLoss)}
                        </span>
                      )}
                      <span className={signClass(positionPnL(existingPosition, fx))}>
                        Résultat latent : {moneyEUR(positionPnL(existingPosition, fx))}
                      </span>
                    </div>
                  ) : (
                    <p className="muted">Aucune position sur cet instrument.</p>
                  )}

                  <button
                    className="btn order-jump block"
                    type="button"
                    onClick={() => setActiveTab('ordres')}
                  >
                    Ordres en plein écran
                  </button>
                </div>

                </div>
              </aside>
            </div>

            <div className="chart-extras">
                <div className="panel side-card">
                  <h3>Supports et résistances</h3>
                  {showAutoSR && autoLevels.length > 0 ? (
                    (['month', 'week', 'day', 'now'] as LevelTf[]).map((tf) => {
                      const list = autoLevels.filter((level) => level.tf === tf).sort((x, y) => y.price - x.price);
                      if (!list.length) return null;
                      return (
                        <div className="sr-group" key={tf}>
                          <h4 style={{ color: TF_STYLE[tf].resistance === TF_STYLE[tf].support ? TF_STYLE[tf].support : undefined }}>
                            <i className="sr-dot" style={{ background: TF_STYLE[tf].support }} /> {TF_STYLE[tf].label}
                          </h4>
                          {list.map((level) => (
                            <div className="level-auto-row" key={`${tf}-${level.type}-${level.price}`}>
                              <span className={level.type === 'SUPPORT' ? 'pos' : 'neg'}>
                                {level.type === 'SUPPORT' ? 'Support' : 'Résistance'}
                              </span>
                              <span>
                                {moneyUSD(level.price)} <small>({level.touches} touches)</small>
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })
                  ) : (
                    <p className="muted">
                      {showAutoSR ? 'Pas assez de données.' : 'Désactivés (puce « S/R auto »).'}
                    </p>
                  )}
                </div>

                <div className="panel side-card">
                  <h3>Analyse technique</h3>
                  {(
                    [
                      ['RSI 14', indicators.last.rsi, 2],
                      ['MACD', indicators.last.macd, 3],
                      ['Signal MACD', indicators.last.signal, 3],
                      ['Histogramme', indicators.last.histogram, 3],
                      ['Stochastique %K', indicators.last.stochK, 2],
                      ['Stochastique %D', indicators.last.stochD, 2],
                    ] as [string, number | null, number][]
                  ).map(([label, value, digits]) => (
                    <div className="side-row" key={label}>
                      <span>{label}</span>
                      <strong>{value === null ? '—' : value.toFixed(digits)}</strong>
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
            </div>
          </section>
        )}

        {/* ===================== PORTEFEUILLE ===================== */}
        {activeTab === 'portefeuille' && (
          <section className="stack">
            <div className="page-head">
              <div>
                <h1>Portefeuille de {session.pseudo}</h1>
                <p className="page-sub">
                  Capital de départ : {moneyEUR(STARTING_CASH)}. Les ordres, stops et liquidations
                  sont gérés par le serveur, même quand cette page est fermée.
                </p>
              </div>

              <div className="head-actions">
                <button type="button" className="btn" onClick={exportData}>
                  Exporter
                </button>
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
                <span className="muted">Un point par minute, même hors ligne</span>
              </div>

              {equity.length <= 1 && (
                <div className="empty">La courbe apparaît après quelques minutes.</div>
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
                <p className="muted">
                  Taux officiel de la BCE, mis à jour automatiquement : 1 USD = {usdEurText} EUR.
                </p>
              </div>

              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.showInRanking !== false}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, showInRanking: event.target.checked }))
                  }
                />
                <span>Apparaître dans le classement</span>
              </label>
            </div>

            <div className="panel pad">
              <div className="section-title">
                <h2>Positions ouvertes</h2>
                <span className="muted">{livePositions.length} position(s)</span>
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
                      <th>Suiveur (%)</th>
                      <th>Take-profit</th>
                      <th className="num">Liquidation</th>
                      <th />
                    </tr>
                  </thead>

                  <tbody>
                    {livePositions.map((position) => {
                      const pnl = positionPnL(position, fx);
                      const absQty = Math.abs(position.quantity);
                      const liquidation =
                        fx > 0
                          ? position.averagePriceEUR / fx -
                            (Math.sign(position.quantity) * ((1 - LIQ_RATIO) * position.marginEUR)) /
                              (absQty * fx)
                          : undefined;

                      return (
                        <tr key={position.symbol}>
                          <td>
                            <button
                              type="button"
                              className="pos-link"
                              title="Voir le graphique avec mon prix d'achat"
                              onClick={() => {
                                const asset = ASSETS.find((item) => item.symbol === position.symbol);
                                if (asset) selectAsset(asset);
                              }}
                            >
                              <strong>{position.symbol}</strong>
                              <span className="pos-name">{position.name || ASSETS.find((item) => item.symbol === position.symbol)?.name || ''}</span>
                            </button>
                            <span className={`dir-tag ${position.quantity > 0 ? 'long' : 'short'}`}>
                              {position.quantity > 0 ? 'Long' : 'Short'}
                            </span>
                            <small className="cell-sub">
                              depuis {formatDuration(clock - position.openedAt)}
                            </small>
                          </td>
                          <td className="num">
                            {numberFormat(absQty)}
                            <small className="cell-sub">
                              Exposition {moneyEUR(positionNotional(position, fx))}
                            </small>
                          </td>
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
                            {position.trailingPct ? (
                              <small className="cell-sub">suit le {position.quantity > 0 ? 'plus haut' : 'plus bas'}</small>
                            ) : null}
                          </td>
                          <td>
                            <PriceEdit
                              value={position.trailingPct}
                              placeholder="Aucun"
                              label={`Stop suiveur en pourcentage ${position.symbol}`}
                              onCommit={(value) => updatePositionLevel(position.symbol, 'trailingPct', value)}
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

                {livePositions.length === 0 && (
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
                {delayed && (
                  <p className="page-sub">
                    Les ordres s’exécutent sur des cours différés de {serverInfo.delayMinutes} min
                    (plan gratuit d’Alpaca).
                  </p>
                )}
              </div>

              <span className={`market-pill ${market.open ? 'open' : 'closed'}`}>
                <i aria-hidden="true" />
                {market.label}
              </span>
            </div>

            <div className="order-layout">
              {renderOrderForm(false)}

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
                              <SymbolLink symbol={order.symbol} name={order.name} onOpen={openChartOf} />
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
                              <SymbolLink symbol={order.symbol} name={order.name} onOpen={openChartOf} />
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

        {/* ===================== CLASSEMENT ===================== */}
        {activeTab === 'classement' && (
          <section className="stack">
            <div className="page-head">
              <div>
                <h1>Classement</h1>
                <p className="page-sub">
                  {lbPeriod === 'month'
                    ? 'Gains depuis le début du mois (heure de Paris).'
                    : 'Valeur nette totale, tous les temps.'}{' '}
                  Les comptes qui ont exécuté un ordre hors séance sont exclus.
                </p>
              </div>

              <div className="segmented" role="group" aria-label="Période du classement">
                <button
                  type="button"
                  className={lbPeriod === 'month' ? 'on' : ''}
                  aria-pressed={lbPeriod === 'month'}
                  onClick={() => setLbPeriod('month')}
                >
                  Ce mois-ci
                </button>
                <button
                  type="button"
                  className={lbPeriod === 'all' ? 'on' : ''}
                  aria-pressed={lbPeriod === 'all'}
                  onClick={() => setLbPeriod('all')}
                >
                  Tous les temps
                </button>
              </div>
            </div>

            {lbError && <div className="alert error">{lbError}</div>}

            {lb?.me && (
              <div className="alert warn">
                Ta place : {lb.me.rank ? `#${lb.me.rank}` : 'non classé'}
                {lb.me.hidden ? ' (profil masqué)' : ''}
                {lb.me.tainted ? ' (exclu : ordre exécuté hors séance — réinitialise ton portefeuille)' : ''}
                {' · '}
                {lbPeriod === 'month' ? moneyEUR(lb.me.gainMonth) : moneyEUR(lb.me.equity)}
              </div>
            )}

            <div className="panel pad">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Pseudo</th>
                      <th className="num">Valeur nette</th>
                      <th className="num">{lbPeriod === 'month' ? 'Gain du mois' : 'Gain total'}</th>
                      <th className="num">Trades</th>
                    </tr>
                  </thead>

                  <tbody>
                    {(lb?.entries ?? []).map((row) => {
                      const gain = lbPeriod === 'month' ? row.gainMonth : row.gainAll;

                      return (
                        <tr key={row.pseudo} className={row.pseudo === session.pseudo ? 'lb-me' : ''}>
                          <td>
                            <span className={`rank-badge ${row.rank <= 3 ? 'top' : ''}`}>{row.rank}</span>
                          </td>
                          <td>
                            <strong>{row.pseudo}</strong>
                          </td>
                          <td className="num">{moneyEUR(row.equity)}</td>
                          <td className={`num ${signClass(gain)}`}>
                            {moneyEUR(gain)}
                            {lbPeriod === 'month' && (
                              <small className="cell-sub">{percentFormat(row.gainMonthPct)}</small>
                            )}
                          </td>
                          <td className="num">{row.trades}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {lb && lb.entries.length === 0 && (
                  <div className="empty">Personne n’est encore classé.</div>
                )}
                {!lb && !lbError && <div className="empty">Chargement…</div>}
              </div>
            </div>
          </section>
        )}
        {activeTab === 'analyse' && (
          <AnalysisPage quotes={quoteCache} portfolio={portfolio} fx={fx} equity={equity} onOpen={openChartOf} />
        )}

        {activeTab === 'alertes' && <AlertsPage quotes={quoteCache} alertsApi={alertsApi} onOpen={openChartOf} />}

        {activeTab === 'warren' && (
          <>
            <WarrenChat quotes={quoteCache} />
            <WarrenThinkPage onOpen={openChartOf} />
          </>
        )}

        {activeTab === 'screener' && (<Suspense fallback={<div className="lab-fallback">Chargement…</div>}><Screener onOpen={openChartOf} /></Suspense>)}
        {activeTab === 'heatmap' && (<Suspense fallback={<div className="lab-fallback">Chargement…</div>}><Heatmap onOpen={openChartOf} /></Suspense>)}
        {activeTab === 'comparer' && (<Suspense fallback={<div className="lab-fallback">Chargement…</div>}><Compare initial={[selectedAsset.symbol, 'SPY', 'QQQ'].filter((x, i, a) => a.indexOf(x) === i)} /></Suspense>)}
        {activeTab === 'fiche' && (<Suspense fallback={<div className="lab-fallback">Chargement…</div>}><Fiche initial={selectedAsset?.symbol} /></Suspense>)}
        {activeTab === 'journal' && (<Suspense fallback={<div className="lab-fallback">Chargement…</div>}><Journal /></Suspense>)}

        {activeTab === 'classe' && (
          <Suspense fallback={<div className="lab-fallback">Chargement…</div>}>
            <ClassMode />
          </Suspense>
        )}

        {activeTab === 'accueil' && (
          <Suspense fallback={<div className="lab-fallback">Chargement…</div>}>
            <Dashboard
              pseudo={session?.pseudo ?? ''} equity={equity} totalEquity={metrics.totalEquity} cash={portfolio.cashEUR}
              exposure={metrics.exposure} unrealized={metrics.unrealized} positions={livePositions} fx={fx}
              quotes={quoteCache} updatedAt={Math.max(0, ...Object.values(quoteCache).map((q) => q.fetchedAt || 0)) || undefined} favorites={favorites} levels={levels} onOpen={openChartOf} goTo={(t) => setActiveTab(t as AppTab)}
            />
          </Suspense>
        )}

        {activeTab === 'briefing' && (
          <Suspense fallback={<div className="lab-fallback">Préparation du briefing…</div>}>
            <Briefing onOpen={openChartOf} />
          </Suspense>
        )}

        {activeTab === 'strategies' && (
          <Suspense fallback={<div className="lab-fallback">Chargement du constructeur…</div>}>
            <StrategyLab />
          </Suspense>
        )}

        {activeTab === 'academie' && (
          <Suspense fallback={<div className="lab-fallback">Chargement de l’Académie…</div>}>
            <Academy equity={equity} />
          </Suspense>
        )}

        {activeTab === 'lab3d' && (
          <Suspense fallback={<div className="lab-fallback">Chargement du Lab 3D…</div>}>
            <Lab3D quotes={quoteCache} equity={equity} onOpen={openChartOf} />
          </Suspense>
        )}

        {activeTab === 'etat' && isAdmin && <StatusPage />}
      </main>

      <GuidedTour />
      {isAdmin && <Diagnostic tab={activeTab} />}
      {toastStack}
    </div>
  );
}

export default App;