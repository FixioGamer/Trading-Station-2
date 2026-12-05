import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiRequest, fetchHistoryCached, fetchSnapshots } from './api';
import { analyze, sizePosition, type Analysis } from './Analyst';
import {
  ASSETS,
  ASSET_SYMBOLS,
  compactNumber,
  moneyEUR,
  moneyUSD,
  numberFormat,
  type AccountState,
  type Candle,
  type Position,
  type Session,
} from './shared';

/* =========================================================
   STATION IA : bandeau de cours, fiche entreprise, analyste,
   robot de trading. Aucun changement requis dans App.tsx.
   ========================================================= */

import NewsModal from './NewsModal';
import CalendarModal from './CalendarModal';
import { AccountPanel, RestoreBanner, useBackup } from './Accountpanel';

const SESSION_KEY = 'trading-station-session';
const INDEX_LABEL: Record<string, string> = {
  SPY: 'S&P 500',
  QQQ: 'NASDAQ 100',
  DIA: 'DOW JONES',
  IWM: 'RUSSELL 2000',
};

const pointsFmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TICKER = ['SPY', 'QQQ', 'DIA', 'IWM', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'JPM', 'XOM', 'GLD'];

/* ---------- petits outils ---------- */

function readSession(): Session | null {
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

function useSession(): Session | null {
  const [session, setSession] = useState<Session | null>(readSession);

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = readSession();
      setSession((current) =>
        current?.pseudo === next?.pseudo && current?.pin === next?.pin ? current : next,
      );
    }, 2000);

    return () => window.clearInterval(id);
  }, []);

  return session;
}

const usdCompact = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : `$${compactNumber(value)}`;

const fixed = (value: number | null | undefined, digits = 2, suffix = '') =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : `${value.toFixed(digits)}${suffix}`;

const signed = (value: number | null | undefined, digits = 2) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : `${value >= 0 ? '+' : ''}${value.toFixed(digits)} %`;

const toneClass = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) || Math.abs(value) < 0.005
    ? ''
    : value > 0
      ? 'pos'
      : 'neg';

function equityOf(state: AccountState, fx: number): number {
  let margin = 0;
  let pnl = 0;

  for (const position of state.portfolio.positions) {
    margin += position.marginEUR;
    pnl += (position.lastPriceUSD * fx - position.averagePriceEUR) * position.quantity;
  }

  return state.portfolio.cashEUR + margin + pnl;
}

/* ---------- données ---------- */

function symbolFromTitle(): string | null {
  const word = document.title.split(' ')[0];
  return ASSET_SYMBOLS.has(word) ? word : null;
}

/** Suit l'instrument ouvert dans le graphique (lu dans le titre de la page). */
function useChartSymbol(): string | null {
  const [symbol, setSymbol] = useState<string | null>(symbolFromTitle);

  useEffect(() => {
    const element = document.querySelector('title');
    if (!element) return;

    const observer = new MutationObserver(() => setSymbol(symbolFromTitle()));
    observer.observe(element, { childList: true, characterData: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  return symbol;
}

function useBars(symbol: string) {
  const [state, setState] = useState<{ key: string; bars: Candle[]; error: string }>({
    key: '',
    bars: [],
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();

    fetchHistoryCached(symbol, '1day', controller.signal, 5 * 60_000)
      .then((bars) => {
        if (!controller.signal.aborted) setState({ key: symbol, bars, error: '' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          key: symbol,
          bars: [],
          error: error instanceof Error ? error.message : 'Historique indisponible.',
        });
      });

    return () => controller.abort();
  }, [symbol]);

  const ready = state.key === symbol;

  return { bars: ready ? state.bars : [], loading: !ready, error: ready ? state.error : '' };
}

function usePrice(symbol: string): number | null {
  const [price, setPrice] = useState<{ symbol: string; value: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    const tick = async () => {
      try {
        const result = await fetchSnapshots([symbol], controller.signal);
        const value = result.snapshots[symbol]?.price;
        if (value && value > 0) setPrice({ symbol, value });
      } catch {
        // Nouvel essai au prochain cycle.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(tick, 4000);
    };

    void tick();

    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [symbol]);

  return price?.symbol === symbol ? price.value : null;
}

type Account = {
  equity: number;
  cash: number;
  fx: number;
  favorites: string[];
  positions: Position[];
  marketOpen: boolean;
};

function useAccount(session: Session | null): Account | null {
  const [account, setAccount] = useState<Account | null>(null);

  useEffect(() => {
    if (!session) {
      setAccount(null);
      return;
    }

    let stopped = false;

    const load = async () => {
      try {
        const state = await apiRequest<AccountState>('GET', '/api/state', session);
        const fx = Number(state.usdEur);
        if (stopped || !(fx > 0)) return;

        setAccount({
          equity: equityOf(state, fx),
          cash: state.portfolio.cashEUR,
          fx,
          favorites: state.favorites,
          positions: state.portfolio.positions,
          marketOpen: state.market.open,
        });
      } catch {
        // Le reste de l'application gère déjà les erreurs de connexion.
      }
    };

    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 5000);

    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [session]);

  return account;
}

/* =========================================================
   BANDEAU DE COURS
   ========================================================= */

function TickerTape({
  onNews,
  onCalendar,
  onTools,
  botOn,
  loggedIn,
}: {
  onNews: () => void;
  onCalendar: () => void;
  onTools: () => void;
  botOn: boolean;
  loggedIn: boolean;
}) {
  const [rows, setRows] = useState<{ s: string; p: number; c: number | null; pts?: number }[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    const tick = async () => {
      try {
        const result = await fetchSnapshots(TICKER, controller.signal);
        const factors =
          (result as unknown as { indexFactors?: Record<string, { factor: number }> }).indexFactors ?? {};

        setRows(
          TICKER.flatMap((s) => {
            const q = result.snapshots[s];
            if (!q || !(q.price > 0)) return [];
            const c = q.prevClose && q.prevClose > 0 ? (q.price / q.prevClose - 1) * 100 : null;
            const f = INDEX_LABEL[s] ? factors[s]?.factor : undefined;
            return [{ s, p: q.price, c, pts: f ? q.price * f : undefined }];
          }),
        );
      } catch {
        // Bandeau simplement figé.
      }

      if (!controller.signal.aborted) timer = window.setTimeout(tick, document.hidden ? 15000 : 5000);
    };

    void tick();

    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  return (
    <div className="ts-ticker">
      <div className="ts-ticker-scroller" aria-hidden="true">
        {rows.length > 0 && (
          <div className="ts-ticker-track" style={{ animationDuration: `${rows.length * 5}s` }}>
            {[...rows, ...rows].map((row, index) => (
              <span className="ts-tick" key={`${row.s}-${index}`}>
                <b>{INDEX_LABEL[row.s] ?? row.s}</b>
                {row.pts !== undefined ? `${pointsFmt.format(row.pts)} pts` : moneyUSD(row.p)}
                <em className={toneClass(row.c)}>{row.c === null ? '' : signed(row.c)}</em>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="ts-bar-actions">
        <button type="button" onClick={onNews}>
          Actualités
        </button>
        <button type="button" onClick={onCalendar}>
          Calendrier
        </button>
        {loggedIn && (
          <button type="button" onClick={onTools}>
            Outils
            {botOn && <i className="ai-dot" title="Robot actif" />}
          </button>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   FICHE ENTREPRISE
   ========================================================= */

type Company = {
  symbol: string;
  available: boolean;
  message?: string;
  profile?: {
    name?: string | null;
    ceo?: string | null;
    sector?: string | null;
    industry?: string | null;
    country?: string | null;
    city?: string | null;
    employees?: number | null;
    website?: string | null;
    description?: string | null;
    exchange?: string | null;
    ipoDate?: string | null;
    isEtf?: boolean;
  };
  metrics?: {
    marketCap?: number | null;
    beta?: number | null;
    pe?: number | null;
    priceToSales?: number | null;
    priceToBook?: number | null;
    eps?: number | null;
    dividendYield?: number | null;
    grossMargin?: number | null;
    netMargin?: number | null;
    debtToEquity?: number | null;
    roe?: number | null;
    revenue?: number | null;
    netIncome?: number | null;
    fiscalYear?: string | null;
  };
};

function useCompany(symbol: string) {
  const [state, setState] = useState<{ symbol: string; data: Company | null; error: string }>({
    symbol: '',
    data: null,
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/company?symbol=${encodeURIComponent(symbol)}`, { signal: controller.signal })
      .then(async (response) => {
        const data = (await response.json()) as Company & { error?: string };
        if (!response.ok) throw new Error(data.error || `Erreur ${response.status}`);
        return data;
      })
      .then((data) => {
        if (!controller.signal.aborted) setState({ symbol, data, error: '' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          symbol,
          data: null,
          error:
            error instanceof Error && !(error instanceof SyntaxError)
              ? error.message
              : 'Le serveur ne propose pas encore les fiches entreprises (voir extras.mjs).',
        });
      });

    return () => controller.abort();
  }, [symbol]);

  const ready = state.symbol === symbol;

  return { data: ready ? state.data : null, error: ready ? state.error : '', loading: !ready };
}

function marketStats(bars: Candle[]) {
  const n = bars.length;
  if (n < 2) return null;

  const last = bars[n - 1].close;
  const back = (k: number) => (n > k ? (last / bars[n - 1 - k].close - 1) * 100 : null);

  const year = bars.slice(-252);
  const high = Math.max(...year.map((bar) => bar.high));
  const low = Math.min(...year.map((bar) => bar.low));

  const startOfYear = Date.UTC(new Date(bars[n - 1].time * 1000).getUTCFullYear(), 0, 1) / 1000;
  const ytdBar = bars.find((bar) => Number(bar.time) >= startOfYear);
  const ytd = ytdBar && ytdBar !== bars[n - 1] ? (last / ytdBar.open - 1) * 100 : null;

  const returns: number[] = [];
  for (let i = Math.max(1, n - 60); i < n; i++) {
    returns.push(Math.log(bars[i].close / bars[i - 1].close));
  }
  const mean = returns.reduce((a, b) => a + b, 0) / (returns.length || 1);
  const variance = returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length || 1);

  let peak = -Infinity;
  let drawdown = 0;
  for (const bar of year) {
    peak = Math.max(peak, bar.close);
    drawdown = Math.max(drawdown, (peak - bar.close) / peak);
  }

  const recentVolumes = bars.slice(-20).map((bar) => bar.volume);

  return {
    last,
    perf1m: back(21),
    perf3m: back(63),
    perf6m: back(126),
    perf1y: back(252),
    ytd,
    high,
    low,
    rangePos: high > low ? ((last - low) / (high - low)) * 100 : 50,
    volatility: Math.sqrt(variance) * Math.sqrt(252) * 100,
    drawdown: drawdown * 100,
    avgVolume: recentVolumes.reduce((a, b) => a + b, 0) / (recentVolumes.length || 1),
    spark: bars.slice(-90).map((bar) => bar.close),
  };
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = values
    .map((v, i) => `${((i / (values.length - 1)) * 300).toFixed(1)},${(46 - ((v - min) / (max - min || 1)) * 42).toFixed(1)}`)
    .join(' ');
  const up = values[values.length - 1] >= values[0];

  return (
    <svg className="ai-spark" viewBox="0 0 300 50" preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke={up ? 'var(--up)' : 'var(--down)'}
        strokeWidth="2"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function KV({ k, v, tone }: { k: string; v: string | null | undefined; tone?: string }) {
  return (
    <div className="ai-kv">
      <span>{k}</span>
      <strong className={tone}>{v && v !== '' ? v : '—'}</strong>
    </div>
  );
}

function CompanyPanel({ symbol, bars }: { symbol: string; bars: Candle[] }) {
  const { data, error, loading } = useCompany(symbol);
  const [more, setMore] = useState(false);
  const stats = useMemo(() => marketStats(bars), [bars]);
  const asset = ASSETS.find((item) => item.symbol === symbol);

  const profile = data?.profile;
  const metrics = data?.metrics;
  const description = profile?.description ?? '';

  return (
    <div className="ai-stack">
      <div className="ai-card">
        <div className="ai-title-row">
          <div>
            <h3 className="ai-h">{profile?.name ?? asset?.name ?? symbol}</h3>
            <span className="muted">
              {symbol} · {profile?.sector ?? asset?.sector ?? '—'}
              {profile?.industry ? ` · ${profile.industry}` : ''}
            </span>
          </div>
          {stats && <strong className="ai-big">{moneyUSD(stats.last)}</strong>}
        </div>

        {stats && <Spark values={stats.spark} />}
        {stats && <small className="muted">90 dernières séances</small>}
      </div>

      {stats && (
        <div className="ai-card">
          <h4 className="ai-sub">Performance et risque</h4>
          <div className="ai-grid">
            <KV k="1 mois" v={signed(stats.perf1m)} tone={toneClass(stats.perf1m)} />
            <KV k="3 mois" v={signed(stats.perf3m)} tone={toneClass(stats.perf3m)} />
            <KV k="6 mois" v={signed(stats.perf6m)} tone={toneClass(stats.perf6m)} />
            <KV k="1 an" v={signed(stats.perf1y)} tone={toneClass(stats.perf1y)} />
            <KV k="Depuis janvier" v={signed(stats.ytd)} tone={toneClass(stats.ytd)} />
            <KV k="Volatilité annualisée" v={fixed(stats.volatility, 1, ' %')} />
            <KV k="Baisse maximale 1 an" v={`-${stats.drawdown.toFixed(1)} %`} tone="neg" />
            <KV k="Volume moyen 20 j" v={compactNumber(stats.avgVolume)} />
          </div>

          <div className="ai-range">
            <span>{moneyUSD(stats.low)}</span>
            <div className="ai-range-bar">
              <i style={{ left: `${Math.max(0, Math.min(100, stats.rangePos))}%` }} />
            </div>
            <span>{moneyUSD(stats.high)}</span>
          </div>
          <small className="muted">Fourchette 52 semaines · le point indique le cours actuel</small>
        </div>
      )}

      {loading && <div className="ai-card muted">Chargement de la fiche…</div>}

      {!loading && (error || (data && !data.available)) && (
        <div className="alert warn">{error || data?.message || 'Fiche indisponible.'}</div>
      )}

      {data?.available && (
        <>
          <div className="ai-card">
            <h4 className="ai-sub">Identité</h4>
            <div className="ai-grid">
              <KV k="Dirigeant (PDG)" v={profile?.ceo} />
              <KV
                k="Siège"
                v={[profile?.city, profile?.country].filter(Boolean).join(', ') || null}
              />
              <KV
                k="Employés"
                v={profile?.employees ? numberFormat(profile.employees) : null}
              />
              <KV k="Place de cotation" v={profile?.exchange} />
              <KV k="Introduction en bourse" v={profile?.ipoDate} />
              <div className="ai-kv">
                <span>Site web</span>
                {profile?.website ? (
                  <a href={profile.website} target="_blank" rel="noopener noreferrer">
                    {profile.website.replace(/^https?:\/\/(www\.)?/, '')}
                  </a>
                ) : (
                  <strong>—</strong>
                )}
              </div>
            </div>
          </div>

          <div className="ai-card">
            <h4 className="ai-sub">
              Chiffres clés{metrics?.fiscalYear ? ` (exercice ${metrics.fiscalYear})` : ''}
            </h4>
            <div className="ai-grid">
              <KV k="Capitalisation" v={usdCompact(metrics?.marketCap)} />
              <KV k="Chiffre d’affaires" v={usdCompact(metrics?.revenue)} />
              <KV k="Résultat net" v={usdCompact(metrics?.netIncome)} tone={toneClass(metrics?.netIncome)} />
              <KV k="PER" v={fixed(metrics?.pe, 1)} />
              <KV k="BPA" v={metrics?.eps != null ? moneyUSD(metrics.eps) : null} />
              <KV k="Rendement du dividende" v={fixed(metrics?.dividendYield, 2, ' %')} />
              <KV k="Marge brute" v={fixed(metrics?.grossMargin, 1, ' %')} />
              <KV k="Marge nette" v={fixed(metrics?.netMargin, 1, ' %')} />
              <KV k="ROE" v={fixed(metrics?.roe, 1, ' %')} />
              <KV k="Dette / fonds propres" v={fixed(metrics?.debtToEquity, 2)} />
              <KV k="Cours / ventes" v={fixed(metrics?.priceToSales, 2)} />
              <KV k="Cours / valeur comptable" v={fixed(metrics?.priceToBook, 2)} />
              <KV k="Bêta" v={fixed(metrics?.beta, 2)} />
            </div>
          </div>

          {description && (
            <div className="ai-card">
              <h4 className="ai-sub">Activité</h4>
              <p className="ai-desc">{more || description.length < 360 ? description : `${description.slice(0, 360)}…`}</p>
              {description.length >= 360 && (
                <button type="button" className="link-btn" onClick={() => setMore((v) => !v)}>
                  {more ? 'Réduire' : 'Lire la suite'}
                </button>
              )}
              <small className="muted">Source : {data.symbol ? 'Financial Modeling Prep' : ''}</small>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* =========================================================
   ANALYSTE IA
   ========================================================= */

function Gauge({ score, tone }: { score: number; tone: Analysis['tone'] }) {
  return (
    <div className="ai-gauge">
      <div className="ai-gauge-bar">
        <i style={{ left: `${(score + 100) / 2}%` }} className={tone} />
      </div>
      <div className="ai-gauge-labels">
        <span>Vente forte</span>
        <span>Neutre</span>
        <span>Achat fort</span>
      </div>
    </div>
  );
}

function AnalystPanel({
  symbol,
  bars,
  loading,
  error,
  session,
  account,
}: {
  symbol: string;
  bars: Candle[];
  loading: boolean;
  error: string;
  session: Session | null;
  account: Account | null;
}) {
  const analysis = useMemo(() => analyze(bars), [bars]);
  const live = usePrice(symbol);
  const [riskPct, setRiskPct] = useState('1');
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  const price = live ?? analysis?.last ?? null;
  const direction = analysis ? (analysis.score >= 0 ? 1 : -1) : 1;

  const plan = useMemo(() => {
    if (!analysis?.atr || !price) return null;

    const stop = Math.round((price - direction * 2 * analysis.atr) * 100) / 100;
    const target = Math.round((price + direction * 3 * analysis.atr) * 100) / 100;
    const risk = Number(riskPct.replace(',', '.'));
    const quantity =
      account && stop > 0 && risk > 0
        ? sizePosition({
            equityEUR: account.equity,
            cashEUR: account.cash,
            riskPct: risk,
            maxAllocPct: 50,
            entryUSD: price,
            stopUSD: stop,
            fx: account.fx,
          })
        : 0;

    return { stop, target, quantity, risk };
  }, [analysis, price, direction, riskPct, account]);

  async function placeOrder() {
    if (!session || !plan || !analysis || plan.quantity <= 0) return;

    const asset = ASSETS.find((item) => item.symbol === symbol);
    const label = direction === 1 ? 'ACHETER' : 'VENDRE à découvert';

    const accepted = window.confirm(
      `${label} ${plan.quantity} ${symbol} au marché\nStop-loss : ${plan.stop} $\nTake-profit : ${plan.target} $\n\nSimulation : argent virtuel.`,
    );

    if (!accepted) return;

    setSending(true);
    setMessage(null);

    try {
      await apiRequest('POST', '/api/order', session, {
        symbol,
        name: asset?.name ?? symbol,
        side: direction === 1 ? 'ACHAT' : 'VENTE',
        type: 'MARCHÉ',
        quantity: plan.quantity,
        leverage: 1,
        stopLoss: plan.stop,
        takeProfit: plan.target,
      });
      setMessage({ kind: 'success', text: 'Ordre envoyé. Suis-le dans « Ordres » et « Portefeuille ».' });
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof ApiError || error instanceof Error ? error.message : 'Ordre refusé.',
      });
    } finally {
      setSending(false);
    }
  }

  if (loading) return <div className="ai-card muted">Analyse en cours…</div>;
  if (error) return <div className="alert error">{error}</div>;
  if (!analysis) return <div className="ai-card muted">Pas assez de données pour analyser {symbol}.</div>;

  const tint = analysis.tone === 'pos' ? 'var(--up)' : analysis.tone === 'neg' ? 'var(--down)' : 'var(--amber)';

  return (
    <div className="ai-stack">
      <div className="ai-card ai-verdict" style={{ borderColor: tint }}>
        <span className="muted">Verdict sur {symbol} (bougies journalières)</span>
        <strong style={{ color: tint }}>{analysis.verdict}</strong>
        <span>
          Score {analysis.score > 0 ? '+' : ''}
          {analysis.score} / 100 · tendance {analysis.trend.toLowerCase()}
        </span>
        <Gauge score={analysis.score} tone={analysis.tone} />
      </div>

      <div className="ai-card">
        <h4 className="ai-sub">Pourquoi ce verdict</h4>
        <ul className="ai-signals">
          {analysis.signals.map((signal: { name: string; points: number; text: string }) => (
            <li key={signal.name}>
              <b className={signal.points > 0 ? 'pos' : signal.points < 0 ? 'neg' : ''}>
                {signal.points > 0 ? '+' : ''}
                {signal.points}
              </b>
              <div>
                <strong>{signal.name}</strong>
                <span>{signal.text}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="ai-card">
        <h4 className="ai-sub">Niveaux à surveiller</h4>
        <div className="ai-grid">
          <KV k="Résistance proche" v={analysis.resistance ? moneyUSD(analysis.resistance.price) : null} tone="neg" />
          <KV k="Support proche" v={analysis.support ? moneyUSD(analysis.support.price) : null} tone="pos" />
          <KV k="ATR 14 (amplitude)" v={analysis.atr ? moneyUSD(analysis.atr) : null} />
          <KV k="RSI 14" v={fixed(analysis.rsi, 0)} />
        </div>
      </div>

      {plan && (
        <div className="ai-card">
          <h4 className="ai-sub">Plan de trade suggéré ({direction === 1 ? 'achat' : 'vente à découvert'})</h4>
          <div className="ai-grid">
            <KV k="Entrée (cours)" v={price ? moneyUSD(price) : null} />
            <KV k="Stop-loss (2 ATR)" v={moneyUSD(plan.stop)} tone="neg" />
            <KV k="Objectif (3 ATR)" v={moneyUSD(plan.target)} tone="pos" />
            <KV k="Ratio gain / risque" v="1,5" />
          </div>

          {account ? (
            <>
              <label className="field-label" htmlFor="ai-risk">
                Risque par trade (% de ton capital : {moneyEUR(account.equity)})
              </label>
              <input
                id="ai-risk"
                className="input"
                type="text"
                inputMode="decimal"
                value={riskPct}
                onChange={(event) => setRiskPct(event.target.value.replace(/[^0-9.,]/g, ''))}
              />
              <p className="hint">
                Quantité conseillée : <strong>{plan.quantity > 0 ? numberFormat(plan.quantity) : '—'}</strong> titres, soit
                une perte maximale d’environ <strong>{moneyEUR(account.equity * (plan.risk / 100))}</strong> si le stop est touché.
              </p>
              <button
                type="button"
                className={`btn block ${direction === 1 ? 'btn-up' : 'btn-down'}`}
                disabled={sending || plan.quantity <= 0 || !account.marketOpen}
                onClick={placeOrder}
              >
                {!account.marketOpen
                  ? 'Marché fermé'
                  : sending
                    ? 'Envoi…'
                    : `Exécuter le plan (${direction === 1 ? 'acheter' : 'vendre'} ${plan.quantity > 0 ? numberFormat(plan.quantity) : ''})`}
              </button>
            </>
          ) : (
            <p className="muted">Connecte-toi pour calculer la taille de position.</p>
          )}

          {message && <div className={`alert ${message.kind === 'error' ? 'error' : 'warn'}`}>{message.text}</div>}
        </div>
      )}

      <p className="disclaimer">
        Analyse automatique à base de règles (tendance, RSI, MACD, stochastique, Bollinger, volume). Elle ne
        prédit rien et ne constitue pas un conseil en investissement. Simulation uniquement.
      </p>
    </div>
  );
}

/* =========================================================
   ROBOT DE TRADING
   Tourne uniquement tant que la page est ouverte, pendant la
   séance. Une entrée maximum par minute, sans levier, avec
   stop-loss et take-profit.
   ========================================================= */

type BotConfig = {
  enabled: boolean;
  symbols: string[];
  riskPct: number;
  maxAllocPct: number;
  maxPositions: number;
  threshold: number;
  allowShort: boolean;
};

type BotLog = { id: number; t: number; kind: 'info' | 'buy' | 'sell' | 'error'; text: string };

const DEFAULT_BOT: BotConfig = {
  enabled: false,
  symbols: ['AAPL', 'MSFT', 'NVDA', 'SPY', 'QQQ'],
  riskPct: 1,
  maxAllocPct: 20,
  maxPositions: 3,
  threshold: 40,
  allowShort: false,
};

const botKey = (pseudo: string) => `ts-bot:${pseudo}`;

function readBot(pseudo: string): BotConfig {
  try {
    const raw = window.localStorage.getItem(botKey(pseudo));
    if (!raw) return DEFAULT_BOT;
    const parsed = JSON.parse(raw) as Partial<BotConfig>;
    const symbols = Array.isArray(parsed.symbols)
      ? parsed.symbols.filter((s): s is string => typeof s === 'string' && ASSET_SYMBOLS.has(s)).slice(0, 15)
      : DEFAULT_BOT.symbols;

    return { ...DEFAULT_BOT, ...parsed, symbols: symbols.length ? symbols : DEFAULT_BOT.symbols, enabled: false };
  } catch {
    return DEFAULT_BOT;
  }
}

function useBot(session: Session | null) {
  const [cfg, setCfg] = useState<BotConfig>(DEFAULT_BOT);
  const [log, setLog] = useState<BotLog[]>([]);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState(0);

  const cfgRef = useRef(cfg);
  const sessionRef = useRef(session);
  const busy = useRef(false);
  const cooldown = useRef(new Map<string, number>());
  const loadedFor = useRef('');

  cfgRef.current = cfg;
  sessionRef.current = session;

  const pseudo = session?.pseudo ?? '';

  useEffect(() => {
    if (!pseudo) {
      setCfg((current) => (current.enabled ? { ...current, enabled: false } : current));
      return;
    }
    loadedFor.current = pseudo;
    setCfg(readBot(pseudo));
  }, [pseudo]);

  useEffect(() => {
    if (!pseudo || loadedFor.current !== pseudo) return;
    try {
      window.localStorage.setItem(botKey(pseudo), JSON.stringify(cfg));
    } catch {
      // Facultatif.
    }
  }, [cfg, pseudo]);

  const pushLog = useCallback((kind: BotLog['kind'], text: string) => {
    setLog((current) =>
      current[0]?.text === text
        ? current
        : [{ id: Date.now() + Math.random(), t: Date.now(), kind, text }, ...current].slice(0, 60),
    );
  }, []);

  const run = useCallback(async () => {
    const s = sessionRef.current;
    const c = cfgRef.current;
    if (!s || busy.current) return;

    busy.current = true;
    setRunning(true);

    try {
      const state = await apiRequest<AccountState>('GET', '/api/state', s);
      setLastRun(Date.now());

      if (!state.market.open) {
        pushLog('info', 'Marché fermé : le robot attend l’ouverture de la séance.');
        return;
      }

      const fx = Number(state.usdEur);
      if (!(fx > 0)) {
        pushLog('error', 'Taux de change indisponible.');
        return;
      }

      const equity = equityOf(state, fx);
      const positions = state.portfolio.positions;
      const pending = new Set(
        state.portfolio.orders.filter((order) => order.status === 'EN ATTENTE').map((order) => order.symbol),
      );

      const controller = new AbortController();
      const snaps = await fetchSnapshots(c.symbols, controller.signal);

      let openCount = positions.length;
      let entries = 0;

      for (const symbol of c.symbols) {
        if (pending.has(symbol)) continue;

        let bars: Candle[];
        try {
          bars = await fetchHistoryCached(symbol, '1day', controller.signal, 10 * 60_000);
        } catch {
          pushLog('error', `${symbol} : historique indisponible.`);
          continue;
        }

        const analysis = analyze(bars);
        const price = snaps.snapshots[symbol]?.price;
        if (!analysis || !price) continue;

        const position = positions.find((item) => item.symbol === symbol);

        if (position) {
          const long = position.quantity > 0;
          const against = long ? analysis.score <= -20 : analysis.score >= 20;

          if (against) {
            try {
              await apiRequest('POST', `/api/position/${encodeURIComponent(symbol)}/close`, s, {});
              pushLog('sell', `${symbol} : position clôturée (score ${analysis.score}, signal retourné).`);
              openCount -= 1;
            } catch (error) {
              pushLog('error', `${symbol} : clôture impossible (${error instanceof Error ? error.message : 'erreur'}).`);
            }
          }
          continue;
        }

        if (entries >= 1 || openCount >= c.maxPositions) continue;
        if ((cooldown.current.get(symbol) ?? 0) > Date.now()) continue;

        const dir = analysis.score >= c.threshold ? 1 : c.allowShort && analysis.score <= -c.threshold ? -1 : 0;
        if (!dir || !analysis.atr) continue;

        const stop = Math.round((price - dir * 2 * analysis.atr) * 100) / 100;
        const target = Math.round((price + dir * 3 * analysis.atr) * 100) / 100;
        if (stop <= 0 || target <= 0) continue;

        const quantity = sizePosition({
          equityEUR: equity,
          cashEUR: state.portfolio.cashEUR,
          riskPct: c.riskPct,
          maxAllocPct: c.maxAllocPct,
          entryUSD: price,
          stopUSD: stop,
          fx,
        });

        if (quantity < 0.001) {
          pushLog('info', `${symbol} : signal ${analysis.score}, mais liquidités insuffisantes.`);
          continue;
        }

        try {
          await apiRequest('POST', '/api/order', s, {
            symbol,
            name: ASSETS.find((item) => item.symbol === symbol)?.name ?? symbol,
            side: dir === 1 ? 'ACHAT' : 'VENTE',
            type: 'MARCHÉ',
            quantity,
            leverage: 1,
            stopLoss: stop,
            takeProfit: target,
          });

          cooldown.current.set(symbol, Date.now() + 4 * 3600_000);
          entries += 1;
          openCount += 1;

          pushLog(
            'buy',
            `${symbol} : ${dir === 1 ? 'achat' : 'vente'} de ${numberFormat(quantity)} (score ${analysis.score}), stop ${stop} $, objectif ${target} $.`,
          );
        } catch (error) {
          pushLog('error', `${symbol} : ordre refusé (${error instanceof Error ? error.message : 'erreur'}).`);
        }
      }

      if (entries === 0) pushLog('info', `Analyse terminée (${c.symbols.length} valeurs) : aucune nouvelle entrée.`);
    } catch (error) {
      pushLog('error', error instanceof Error ? error.message : 'Erreur du robot.');
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }, [pushLog]);

  useEffect(() => {
    if (!cfg.enabled || !pseudo) return;

    void run();
    const id = window.setInterval(() => void run(), 60_000);

    return () => window.clearInterval(id);
  }, [cfg.enabled, pseudo, run]);

  return { cfg, setCfg, log, running, lastRun, run };
}

function BotPanel({ bot, account }: { bot: ReturnType<typeof useBot>; account: Account | null }) {
  const { cfg, setCfg } = bot;
  const [symbolsText, setSymbolsText] = useState(cfg.symbols.join(', '));

  useEffect(() => setSymbolsText(cfg.symbols.join(', ')), [cfg.symbols]);

  const patch = (change: Partial<BotConfig>) => setCfg((current) => ({ ...current, ...change }));

  const number = (value: string, min: number, max: number, fallback: number) => {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };

  const commitSymbols = () => {
    const list = Array.from(
      new Set(
        symbolsText
          .split(/[\s,;]+/)
          .map((item) => item.trim().toUpperCase())
          .filter((item) => ASSET_SYMBOLS.has(item)),
      ),
    ).slice(0, 15);

    if (list.length) patch({ symbols: list });
    else setSymbolsText(cfg.symbols.join(', '));
  };

  return (
    <div className="ai-stack">
      <div className="ai-card">
        <div className="ai-title-row">
          <div>
            <h3 className="ai-h">Robot de trading</h3>
            <span className="muted">
              {cfg.enabled ? (bot.running ? 'Analyse en cours…' : 'Actif : analyse toutes les minutes') : 'Désactivé'}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cfg.enabled}
            className={`ai-switch ${cfg.enabled ? 'on' : ''}`}
            onClick={() => patch({ enabled: !cfg.enabled })}
          >
            <i />
          </button>
        </div>

        <p className="hint">
          Le robot achète quand le score de l’analyste dépasse le seuil, place un stop-loss (2 ATR) et un take-profit
          (3 ATR), puis clôture si le signal se retourne. Il ne travaille que pendant la séance et <strong>tant que cette
          page reste ouverte</strong>. Il se désactive à chaque rechargement.
        </p>
      </div>

      <div className="ai-card">
        <h4 className="ai-sub">Réglages</h4>

        <label className="field-label" htmlFor="bot-symbols">
          Valeurs surveillées (15 max)
        </label>
        <input
          id="bot-symbols"
          className="input"
          value={symbolsText}
          onChange={(event) => setSymbolsText(event.target.value)}
          onBlur={commitSymbols}
          placeholder="AAPL, MSFT, NVDA"
        />
        {account && account.favorites.length > 0 && (
          <button
            type="button"
            className="link-btn"
            onClick={() => patch({ symbols: account.favorites.filter((s) => ASSET_SYMBOLS.has(s)).slice(0, 15) })}
          >
            Utiliser mes favoris
          </button>
        )}

        <div className="form-grid">
          <div>
            <label className="field-label" htmlFor="bot-risk">
              Risque par trade (%)
            </label>
            <input
              id="bot-risk"
              className="input"
              type="number"
              min="0.1"
              max="5"
              step="0.1"
              value={cfg.riskPct}
              onChange={(event) => patch({ riskPct: number(event.target.value, 0.1, 5, cfg.riskPct) })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="bot-alloc">
              Allocation max (%)
            </label>
            <input
              id="bot-alloc"
              className="input"
              type="number"
              min="1"
              max="50"
              step="1"
              value={cfg.maxAllocPct}
              onChange={(event) => patch({ maxAllocPct: number(event.target.value, 1, 50, cfg.maxAllocPct) })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="bot-max">
              Positions max
            </label>
            <input
              id="bot-max"
              className="input"
              type="number"
              min="1"
              max="10"
              step="1"
              value={cfg.maxPositions}
              onChange={(event) => patch({ maxPositions: Math.round(number(event.target.value, 1, 10, cfg.maxPositions)) })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="bot-th">
              Seuil d’entrée (score)
            </label>
            <input
              id="bot-th"
              className="input"
              type="number"
              min="20"
              max="90"
              step="5"
              value={cfg.threshold}
              onChange={(event) => patch({ threshold: Math.round(number(event.target.value, 20, 90, cfg.threshold)) })}
            />
          </div>
        </div>

        <label className="check">
          <input type="checkbox" checked={cfg.allowShort} onChange={(event) => patch({ allowShort: event.target.checked })} />
          <span>Autoriser les ventes à découvert (score très négatif)</span>
        </label>

        <button type="button" className="btn block" disabled={bot.running || !account} onClick={() => void bot.run()}>
          {bot.running ? 'Analyse…' : 'Lancer une analyse maintenant'}
        </button>
      </div>

      <div className="ai-card">
        <h4 className="ai-sub">Journal</h4>
        {bot.log.length === 0 ? (
          <p className="muted">Aucune activité pour le moment.</p>
        ) : (
          <ul className="ai-log">
            {bot.log.map((entry) => (
              <li key={entry.id} className={entry.kind}>
                <time>{new Date(entry.t).toLocaleTimeString('fr-FR')}</time>
                <span>{entry.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="disclaimer">
        Simulation avec argent virtuel : un robot basé sur des règles simples peut perdre de l’argent. Les ordres
        passés par le robot apparaissent dans « Ordres » et comptent dans le classement.
      </p>
    </div>
  );
}

/* =========================================================
   RACINE : bouton flottant + tiroir
   ========================================================= */

type AiTab = 'entreprise' | 'analyste' | 'robot' | 'compte';

export default function StationAI() {
  const session = useSession();
  const account = useAccount(session);
  const bot = useBot(session);
  const backup = useBackup(session);
  const chartSymbol = useChartSymbol();

  const [open, setOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [tab, setTab] = useState<AiTab>('analyste');
  const [symbol, setSymbol] = useState('AAPL');
  const [follow, setFollow] = useState(true);

  useEffect(() => {
    if (follow && chartSymbol) setSymbol(chartSymbol);
  }, [follow, chartSymbol]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const { bars, loading, error } = useBars(symbol);

  const tabs: { id: AiTab; label: string }[] = [
    { id: 'analyste', label: 'Analyse' },
    { id: 'entreprise', label: 'Société' },
    { id: 'robot', label: 'Robot' },
    { id: 'compte', label: 'Compte' },
  ];

  return (
    <>
      <TickerTape
        onNews={() => setNewsOpen(true)}
        onCalendar={() => setCalOpen(true)}
        onTools={() => setOpen(true)}
        botOn={bot.cfg.enabled}
        loggedIn={Boolean(session)}
      />

      <RestoreBanner backup={backup} />

      {calOpen && <CalendarModal onClose={() => setCalOpen(false)} />}

      {newsOpen && <NewsModal symbol={chartSymbol ?? symbol} onClose={() => setNewsOpen(false)} />}

      {session && (
        <>
          {open && (
            <>
              <div className="ai-backdrop" onClick={() => setOpen(false)} />

              <aside className="ai-drawer" role="dialog" aria-label="Outils">
                <header className="ai-head">
                  <div className="ai-head-top">
                    <strong>Outils</strong>
                    <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
                      Fermer
                    </button>
                  </div>

                  <div className="ai-head-row">
                    <select
                      className="select"
                      value={symbol}
                      aria-label="Instrument analysé"
                      onChange={(event) => {
                        setFollow(false);
                        setSymbol(event.target.value);
                      }}
                    >
                      {ASSETS.map((asset) => (
                        <option key={asset.symbol} value={asset.symbol}>
                          {asset.symbol} — {asset.name}
                        </option>
                      ))}
                    </select>

                    <label className="check ai-follow">
                      <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />
                      <span>Suivre le graphique</span>
                    </label>
                  </div>

                  <div className="segmented" role="tablist" aria-label="Sections">
                    {tabs.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        role="tab"
                        aria-selected={tab === item.id}
                        className={tab === item.id ? 'on' : ''}
                        onClick={() => setTab(item.id)}
                      >
                        {item.label}
                        {item.id === 'robot' && bot.cfg.enabled ? ' ●' : ''}
                      </button>
                    ))}
                  </div>
                </header>

                <div className="ai-body">
                  {tab === 'analyste' && (
                    <AnalystPanel
                      symbol={symbol}
                      bars={bars}
                      loading={loading}
                      error={error}
                      session={session}
                      account={account}
                    />
                  )}
                  {tab === 'entreprise' && <CompanyPanel symbol={symbol} bars={bars} />}
                  {tab === 'robot' && <BotPanel bot={bot} account={account} />}
                  {tab === 'compte' && <AccountPanel session={session} backup={backup} />}
                </div>
              </aside>
            </>
          )}
        </>
      )}
    </>
  );
}