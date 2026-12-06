import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';

/* =========================================================
   CALENDRIER ÉCONOMIQUE, RÉSULTATS D'ENTREPRISES ET ROBOT IA
   Même logique que TradingView : jour / heure, importance,
   valeur actuelle, prévision, précédent.
   ========================================================= */

type EcoEvent = {
  id: string;
  time: number;
  currency: string;
  country?: string | null;
  title: string;
  impact: 'high' | 'medium' | 'low';
  previous: string | null;
  forecast: string | null;
  actual: string | null;
  estimated?: boolean;
};

type Earning = {
  symbol: string;
  time: number;
  epsEstimated: number | null;
  epsActual: number | null;
  revenueEstimated: number | null;
  revenueActual: number | null;
};

type CapitalStats = {
  initial: number; equity: number; cash: number; positionsValue: number; exposurePct: number; unrealized: number; realized: number;
  gains: number; losses: number; drawdown: number; maxDrawdown: number;
  returns: { day: number | null; week: number | null; month: number | null; year: number | null; total: number };
};

type BotView = {
  pseudo: string;
  equity: number;
  cash: number;
  positions: { symbol: string; quantity: number; averagePriceUSD: number; lastPriceUSD: number; leverage?: number; strategy?: string | null }[];
  trades: number;
  log: { t: number; symbol: string; action: string; reason: string }[];
  macro: { bias: number; reasons: string[]; imminent: EcoEvent | null };
  note: string;
  lastRun: number;
  universe: string[];
  admin?: {
    stats: CapitalStats;
    version: string;
    versions: { v: string; at: number; oos: number | null; changes: string[] }[];
    tech: { t: number; level: string; text: string }[];
    paused: boolean;
    running: boolean;
    errors: number;
  };
  stats?: CapitalStats;
  public?: boolean;
  initialCapital?: number;
  returnPct?: number;
  drawdown?: number;
  winRate?: number | null;
  closed?: { symbol: string; direction: string; entryUSD: number; exitUSD: number; pnlEUR: number | null; closedAt: number | null }[];
  regime?: { name: string; volatile: boolean; atrPct: number; maxLeverage: number };
  watch?: { symbol: string; strat: string; dir: number; score: number }[];
  brain?: {
    generation: number;
    trained: number;
    simCount?: number;
    lastBacktest: number;
    backtesting: boolean;
    backtest: { samples: number; symbols: number; sims?: number } | null;
    mc: { p5: number; p50: number; p95: number; probDD12: number; probDD25: number; paths?: number } | null;
    strategies: {
      id: string;
      label: string;
      w: number;
      minSig: number;
      bt: { n: number; win: number; avgR: number; oos: number; oosN: number; foldA?: number; foldB?: number; train?: number } | null;
      status?: string;
      metrics?: { trades: number; totalReturn: number; annualized: number; win: number; avgWinR: number; avgLossR: number; profitFactor: number | null; sharpe: number | null; sortino: number | null; maxDD: number; volatility: number; exposure: number | null; costsR: number } | null;
      live: { n: number; wins: number; sumR: number; ewma: number };
    }[];
    liveTrades: number;
    winRate: number | null;
    avgR: number | null;
    pnlEUR: number;
    recentWinRate: number | null;
    drawdown: number;
    halted: string;
    lessons: { t: number; text: string }[];
    sentiment: number;
    sentimentHits: { s: number; title: string }[];
    paused: { symbol: string; until: number }[];
  };
};

type Tab = 'calendrier' | 'resultats' | 'ia';

const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' });

const dayFmt = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});
const hourFmt = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});
const dayKey = (t: number) =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(t));

const FLAG: Record<string, string> = {
  US: '🇺🇸', USD: '🇺🇸', EU: '🇪🇺', EA: '🇪🇺', EUR: '🇪🇺', DE: '🇩🇪', FR: '🇫🇷', IT: '🇮🇹', ES: '🇪🇸', GB: '🇬🇧', UK: '🇬🇧', GBP: '🇬🇧',
  JP: '🇯🇵', JPY: '🇯🇵', CN: '🇨🇳', CNY: '🇨🇳', CA: '🇨🇦', CAD: '🇨🇦', AU: '🇦🇺', AUD: '🇦🇺', NZ: '🇳🇿', NZD: '🇳🇿', CH: '🇨🇭', CHF: '🇨🇭',
};
const COUNTRY_NAME: Record<string, string> = {
  USD: 'États-Unis', EUR: 'Zone euro', GBP: 'Royaume-Uni', JPY: 'Japon', CNY: 'Chine', CAD: 'Canada', AUD: 'Australie', NZD: 'Nouvelle-Zélande', CHF: 'Suisse',
  DE: 'Allemagne', FR: 'France', IT: 'Italie', ES: 'Espagne', US: 'États-Unis', GB: 'Royaume-Uni', JP: 'Japon', CN: 'Chine', CA: 'Canada', AU: 'Australie', CH: 'Suisse', EU: 'Zone euro', EA: 'Zone euro',
};
const flagOf = (e: { country?: string | null; currency: string }) => FLAG[e.country ?? ''] ?? FLAG[e.currency] ?? '🏳️';
const areaOf = (e: { country?: string | null; currency: string }) => e.country && COUNTRY_NAME[e.country] ? e.country : e.currency;

const parisWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Paris' });
function mondayKey(t: number): string {
  let d = t;
  for (let i = 0; i < 7 && parisWeekday.format(d) !== 'Mon'; i++) d -= 86_400_000;
  return dayKey(d);
}
const weekOffset = (t: number, monKey: string) => Math.floor((Date.parse(dayKey(t)) - Date.parse(monKey)) / (7 * 86_400_000));

const pctOrDash = (v: number | null) => (v === null ? '—' : `${v >= 0 ? '+' : ''}${v} %`);

function gapOf(actual: string | null, forecast: string | null): string | null {
  const a = toNum(actual);
  const f = toNum(forecast);
  if (a === null || f === null) return null;
  const d = a - f;
  if (Math.abs(d) < 1e-9) return '0';
  return `${d > 0 ? '+' : ''}${Math.abs(d) >= 100 ? d.toFixed(0) : Math.abs(d) >= 1 ? d.toFixed(2) : d.toFixed(3)}`;
}

function countdown(ms: number): string {
  if (ms <= 0) return 'publié';
  const m = Math.round(ms / 60_000);
  if (m < 60) return `dans ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `dans ${h} h ${String(m % 60).padStart(2, '0')}`;
  return `dans ${Math.floor(h / 24)} j`;
}

function ago(t: number, now: number): string {
  const m = Math.max(0, Math.round((now - t) / 60_000));
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

const toNum = (v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(/[%,KMBT\s]/gi, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function Surprise({ actual, forecast }: { actual: string | null; forecast: string | null }) {
  const a = toNum(actual);
  const f = toNum(forecast);
  if (a === null || f === null || a === f) return null;
  return (
    <i className="cal-arrow" title={a > f ? 'Au-dessus de la prévision' : 'En dessous de la prévision'}>
      {a > f ? '▲' : '▼'}
    </i>
  );
}

function CalendarModalInner({ onClose, initialTab = 'calendrier' }: { onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [events, setEvents] = useState<EcoEvent[] | null>(null);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [earnings, setEarnings] = useState<Earning[] | null>(null);
  const [bot, setBot] = useState<BotView | null>(null);
  const [impactMin, setImpactMin] = useState<'all' | 'medium' | 'high'>('all');
  const [currency, setCurrency] = useState('ALL');
  const [range, setRange] = useState<'3w' | 'prev' | 'cur' | 'next' | '3d'>('cur');
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(Date.now());

  const adminCall = async (action: 'pause' | 'backtest', body: Record<string, unknown>) => {
    try {
      const raw = window.localStorage.getItem('trading-station-session');
      const sess = raw ? (JSON.parse(raw) as { pseudo?: string; pin?: string }) : null;
      await fetch(`/api/bot/admin/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Pseudo': sess?.pseudo ?? '', 'X-Pin': sess?.pin ?? '' },
        body: JSON.stringify(body),
      });
    } catch {
      // le prochain rafraîchissement montre l'état réel
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearInterval(id);
    };
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    const load = async () => {
      try {
        if (tab === 'calendrier') {
          const r = await fetch('/api/calendar', { signal: controller.signal });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'Calendrier indisponible.');
          setEvents(j.events ?? []);
          setSource(j.source ?? '');
          setError('');
        } else if (tab === 'resultats') {
          const r = await fetch('/api/earnings', { signal: controller.signal });
          const j = await r.json();
          setEarnings(j.earnings ?? []);
          setSource(j.source ?? '');
        } else {
          let headers: Record<string, string> = {};
          try {
            const raw = window.localStorage.getItem('trading-station-session');
            const sess = raw ? (JSON.parse(raw) as { pseudo?: string; pin?: string }) : null;
            if (sess?.pseudo) headers = { 'X-Pseudo': sess.pseudo, 'X-Pin': sess.pin ?? '' };
          } catch {
            // vue publique
          }
          const r = await fetch('/api/bot', { signal: controller.signal, headers });
          if (!r.ok) throw new Error('Robot indisponible.');
          setBot(await r.json());
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : 'Erreur réseau.');
      }
      timer = window.setTimeout(load, tab === 'ia' ? 20_000 : 60_000);
    };

    void load();

    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [tab]);

  const currencies = useMemo(() => ['ALL', ...Array.from(new Set((events ?? []).map(areaOf).filter(Boolean))).sort()], [events]);

  const days = useMemo(() => {
    const monKey = mondayKey(now);
    const q = query.trim().toLowerCase();
    const rank = { low: 0, medium: 1, high: 2 } as const;
    const list = (events ?? []).filter((e) => {
      if (rank[e.impact] < (impactMin === 'high' ? 2 : impactMin === 'medium' ? 1 : 0)) return false;
      if (currency !== 'ALL' && areaOf(e) !== currency) return false;
      if (q && !`${e.title} ${e.currency} ${COUNTRY_NAME[areaOf(e)] ?? ''}`.toLowerCase().includes(q)) return false;
      const w = weekOffset(e.time, monKey);
      if (range === '3d') return e.time <= now && e.time >= now - 3 * 86_400_000;
      if (range === '3w') return w >= -1 && w <= 1;
      return w === (range === 'prev' ? -1 : range === 'next' ? 1 : 0);
    });
    const map = new Map<string, EcoEvent[]>();
    for (const e of list) {
      const k = dayKey(e.time);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [events, impactMin, currency, range, query, now]);

  const nextId = useMemo(() => {
    const e = (events ?? []).find((item) => item.time > now && item.impact === 'high');
    return e?.id;
  }, [events, now]);

  const todayKey = dayKey(now);

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />

      <section className="news-modal cal-modal" role="dialog" aria-label="Calendrier économique">
        <header className="news-head">
          <div>
            <h2>Calendrier et Warren</h2>
            <span className="muted">Heures de Paris · mise à jour automatique</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Fermer
          </button>
        </header>

        <div className="segmented news-scopes" role="tablist">
          {(
            [
              ['calendrier', 'Calendrier économique'],
              ['resultats', 'Résultats d’entreprises'],
              ['ia', 'Warren (IA)'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button type="button" key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); setError(''); }}>
              {label}
            </button>
          ))}
        </div>

        <div className="news-list">
          {error && <div className="alert warn">{error}</div>}

          {tab === 'calendrier' && (
            <>
              <div className="segmented cal-range" role="group" aria-label="Période du calendrier">
                {(
                  [
                    ['prev', 'Semaine précédente'],
                    ['cur', 'Cette semaine'],
                    ['next', 'Semaine suivante'],
                    ['3w', '3 semaines'],
                    ['3d', '3 derniers jours'],
                  ] as ['prev' | 'cur' | 'next' | '3w' | '3d', string][]
                ).map(([id, label]) => (
                  <button type="button" key={id} className={range === id ? 'on' : ''} onClick={() => setRange(id)}>
                    {label}
                  </button>
                ))}
              </div>

              <div className="cal-filters">
                <input className="input" type="search" placeholder="Rechercher (ex. Payrolls, CPI, PMI…)" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Recherche" />
                <select className="input" value={impactMin} onChange={(e) => setImpactMin(e.target.value as 'all' | 'medium' | 'high')} aria-label="Importance">
                  <option value="all">Toutes les importances</option>
                  <option value="medium">Moyenne et forte</option>
                  <option value="high">Forte uniquement</option>
                </select>
                <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Pays">
                  {currencies.map((c) => (
                    <option key={c} value={c}>
                      {c === 'ALL' ? 'Tous les pays' : `${FLAG[c] ?? ''} ${COUNTRY_NAME[c] ?? c}`}
                    </option>
                  ))}
                </select>
              </div>

              {events === null && !error && <div className="empty">Chargement du calendrier…</div>}
              {events && days.length === 0 && <div className="empty">Aucune publication pour ce filtre.</div>}

              {days.map(([key, list]) => (
                <div className="cal-day" key={key}>
                  <h3>
                    {dayFmt.format(new Date(list[0].time))}
                    {key === todayKey && <span className="cal-today">Aujourd’hui</span>}
                  </h3>

                  <div className="cal-head eco">
                    <span>Heure</span>
                    <span>Événement</span>
                    <span>Actuel</span>
                    <span>Écart</span>
                    <span>Consensus</span>
                    <span>Précédent</span>
                  </div>

                  {list.map((e) => {
                    const past = e.time <= now;
                    const status = e.actual ? 'Publié' : past ? (now - e.time < 2 * 3600_000 ? 'Résultat en attente' : 'Résultat non disponible') : 'À venir';
                    const gap = gapOf(e.actual, e.forecast);
                    return (
                      <div key={e.id} className={`cal-row eco ${past ? 'past' : ''} ${e.actual ? 'done' : ''} ${e.id === nextId ? 'next' : ''}`}>
                        <span className="cal-time">
                          {hourFmt.format(new Date(e.time))}
                          <small>{e.id === nextId ? countdown(e.time - now) : 'Paris'}</small>
                        </span>
                        <span className="cal-title">
                          <i className={`cal-impact ${e.impact}`} title={e.impact === 'high' ? 'Forte importance' : e.impact === 'medium' ? 'Importance moyenne' : 'Faible importance'} />
                          <span className="cal-flag" title={COUNTRY_NAME[areaOf(e)] ?? e.currency}>{flagOf(e)}</span>
                          <b>{e.currency}</b>
                          <span className="cal-name">
                            {e.title}
                            <small className={`cal-status ${e.actual ? 'ok' : past ? 'wait' : ''}`}>
                              {status}
                              {e.estimated ? ' · horaire estimé' : ''}
                            </small>
                          </span>
                        </span>
                        <span className="cal-val actual">
                          {e.actual ?? (past ? 'Non publié' : '')}
                          <Surprise actual={e.actual} forecast={e.forecast} />
                        </span>
                        <span className="cal-val">{gap ?? '—'}</span>
                        <span className="cal-val">{e.forecast ?? '—'}</span>
                        <span className="cal-val">{e.previous ?? '—'}</span>
                      </div>
                    );
                  })}
                </div>
              ))}

              {source && <p className="muted cal-source">Source : {source}. Les noms d’événements restent en anglais (intitulés officiels). Le résultat « actuel » est récupéré automatiquement dès la publication ; une valeur absente est indiquée « Non publié », jamais remplacée par la prévision.</p>}
            </>
          )}

          {tab === 'resultats' && (
            <>
              {earnings === null && !error && <div className="empty">Chargement…</div>}
              {earnings && earnings.length === 0 && (
                <div className="empty">
                  Aucun résultat à afficher. Les dates de résultats d’entreprises demandent la clé FMP_API_KEY sur le serveur.
                </div>
              )}
              {earnings && earnings.length > 0 && (
                <div className="cal-day">
                  <div className="cal-head earn">
                    <span>Date</span>
                    <span>Société</span>
                    <span>BPA réel</span>
                    <span>BPA prévu</span>
                    <span>CA prévu</span>
                  </div>
                  {earnings.map((e) => (
                    <div key={`${e.symbol}${e.time}`} className={`cal-row earn ${e.time < now - 12 * 3600_000 ? 'past' : ''}`}>
                      <span className="cal-time">{dayFmt.format(new Date(e.time)).replace(/^\S+ /, '')}</span>
                      <span className="cal-title">
                        <b>{e.symbol}</b>
                      </span>
                      <span className="cal-val actual">
                        {e.epsActual ?? '—'}
                        <Surprise actual={String(e.epsActual ?? '')} forecast={String(e.epsEstimated ?? '')} />
                      </span>
                      <span className="cal-val">{e.epsEstimated ?? '—'}</span>
                      <span className="cal-val">{e.revenueEstimated ? `${(e.revenueEstimated / 1e9).toFixed(2)} Md$` : '—'}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'ia' && (
            <>
              {!bot && !error && <div className="empty">Chargement du robot…</div>}
              {bot && (
                <div className="bot-view">
                  <div className="bot-top">
                    <div>
                      <span className="muted">Compte du robot</span>
                      <strong>{bot.pseudo}</strong>
                    </div>
                    <div>
                      <span className="muted">Valeur nette</span>
                      <strong>{eur.format(bot.equity)}</strong>
                    </div>
                    <div>
                      <span className="muted">Ordres passés</span>
                      <strong>{bot.trades}</strong>
                    </div>
                  </div>

                  {bot.public && (
                    <div className="bot-top four">
                      <div>
                        <span className="muted">Capital de départ</span>
                        <strong>{eur.format(bot.initialCapital ?? 100000)}</strong>
                      </div>
                      <div>
                        <span className="muted">Rendement</span>
                        <strong className={(bot.returnPct ?? 0) >= 0 ? 'pos' : 'neg'}>{(bot.returnPct ?? 0) >= 0 ? '+' : ''}{bot.returnPct} %</strong>
                      </div>
                      <div>
                        <span className="muted">Réussite</span>
                        <strong>{bot.winRate === null || bot.winRate === undefined ? '—' : `${bot.winRate} %`}</strong>
                      </div>
                      <div>
                        <span className="muted">Repli</span>
                        <strong>{bot.drawdown} %</strong>
                      </div>
                    </div>
                  )}

                  <p className="bot-note">
                    {bot.public ? 'Vue publique : capital, positions et opérations clôturées de Warren. Les analyses et paramètres restent privés.' : bot.note}
                    {bot.macro?.imminent && <> · Publication proche : {bot.macro?.imminent.title}.</>}
                  </p>

                  {(bot.macro?.reasons?.length ?? 0) > 0 && (
                    <ul className="bot-reasons">
                      {(bot.macro?.reasons ?? []).map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  )}

                  {bot.admin && (
                    <div className="admin-center">
                      <h3>Centre de contrôle (administrateur)</h3>
                      <div className="admin-bar">
                        <span className={`st-pill ${bot.admin.paused ? 'st-suspendue' : 'st-validée'}`}>{bot.admin.paused ? 'Suspendu' : 'Actif'}</span>
                        <span className="muted">Version {bot.admin.version} · {bot.admin.errors} erreur(s) technique(s) · {bot.universe.length} actifs surveillés</span>
                        <button type="button" className="btn btn-sm" onClick={() => void adminCall('pause', { paused: !bot.admin?.paused })}>
                          {bot.admin.paused ? 'Reprendre Warren' : 'Suspendre Warren'}
                        </button>
                        <button type="button" className="btn btn-sm" disabled={bot.admin.running} onClick={() => void adminCall('backtest', {})}>
                          {bot.admin.running ? 'Backtest en cours…' : 'Lancer un backtest'}
                        </button>
                      </div>

                      <div className="admin-grid">
                        {([
                          ['Capital initial', eur.format(bot.admin.stats.initial)],
                          ['Capital actuel', eur.format(bot.admin.stats.equity)],
                          ['Trésorerie', eur.format(bot.admin.stats.cash)],
                          ['Valeur des positions', eur.format(bot.admin.stats.positionsValue)],
                          ['Exposition', `${bot.admin.stats.exposurePct} %`],
                          ['Gains latents', eur.format(bot.admin.stats.unrealized)],
                          ['Gains réalisés', eur.format(bot.admin.stats.gains)],
                          ['Pertes réalisées', eur.format(bot.admin.stats.losses)],
                          ['Rendement du jour', pctOrDash(bot.admin.stats.returns.day)],
                          ['Rendement 7 j', pctOrDash(bot.admin.stats.returns.week)],
                          ['Rendement 30 j', pctOrDash(bot.admin.stats.returns.month)],
                          ['Rendement 1 an', pctOrDash(bot.admin.stats.returns.year)],
                          ['Rendement cumulé', pctOrDash(bot.admin.stats.returns.total)],
                          ['Repli actuel', `${bot.admin.stats.drawdown} %`],
                          ['Repli maximal', `${bot.admin.stats.maxDrawdown} %`],
                        ] as [string, string][]).map(([k, v]) => (
                          <div key={k}>
                            <span className="muted">{k}</span>
                            <strong>{v}</strong>
                          </div>
                        ))}
                      </div>

                      <h4>Versions de Warren</h4>
                      {bot.admin.versions.map((v) => (
                        <div className="ver-row" key={v.v}>
                          <b>{v.v}</b>
                          <span className="muted">{ago(v.at, now)} · espérance hors échantillon {v.oos ?? '—'} R</span>
                          <small>{v.changes.length ? v.changes.join(' · ') : 'Aucun changement'}</small>
                        </div>
                      ))}
                      <p className="muted brain-note">Une nouvelle version n’est promue que si elle bat la précédente sur des données de validation que le réglage n’a jamais vues. Les frais, le spread et le glissement sont déduits.</p>

                      <h4>Journal technique</h4>
                      <div className="tech-log">
                        {bot.admin.tech.length === 0 && <div className="empty">Aucun événement.</div>}
                        {bot.admin.tech.map((x, i) => (
                          <div key={`${x.t}${i}`} className={`tech-row tech-${x.level}`}>
                            <span className="muted">{ago(x.t, now)}</span>
                            <b>{x.level}</b>
                            <span>{x.text}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {bot.brain && bot.brain.strategies && (
                    <div className="brain">
                      <h3>Cerveau de Warren</h3>

                      {bot.brain.halted && <p className="bot-note warn">{bot.brain.halted}</p>}

                      <div className="bot-top four">
                        <div>
                          <span className="muted">Régime du marché</span>
                          <strong>{bot.regime ? bot.regime.name : '—'}</strong>
                        </div>
                        <div>
                          <span className="muted">Réussite réelle</span>
                          <strong>{bot.brain.winRate === null ? '—' : `${bot.brain.winRate} %`}</strong>
                        </div>
                        <div>
                          <span className="muted">Gain moyen</span>
                          <strong>{bot.brain.avgR === null ? '—' : `${bot.brain.avgR > 0 ? '+' : ''}${bot.brain.avgR} R`}</strong>
                        </div>
                        <div>
                          <span className="muted">Repli actuel</span>
                          <strong>{bot.brain.drawdown} %</strong>
                        </div>
                      </div>

                      <p className="muted brain-note">
                        {bot.brain.backtesting
                          ? 'Entraînement en cours sur l’historique…'
                          : bot.brain.backtest
                            ? `Entraînement n°${bot.brain.trained} ${ago(bot.brain.lastBacktest, now)} : ${bot.brain.backtest.samples.toLocaleString('fr-FR')} bougies rejouées sur ${bot.brain.backtest.symbols} valeurs · ${(bot.brain.simCount ?? 0).toLocaleString('fr-FR')} simulations au total.`
                            : 'Premier entraînement en préparation.'}{' '}
                        Warren travaille sur le serveur : il continue même quand tu es déconnecté. Il peut acheter, vendre à découvert, scalper sur 5 min, avec un levier de 1 à 3.
                        {bot.regime && <> Levier maximal autorisé maintenant : ×{bot.regime.maxLeverage}{bot.regime.volatile ? ' (marché volatil)' : ''}.</>}
                      </p>

                      <div className="strat-table">
                        <div className="strat-row head">
                          <span>Stratégie</span>
                          <span>Poids</span>
                          <span>Simulation</span>
                          <span>Réel</span>
                        </div>
                        {(bot.brain.strategies ?? []).map((st) => (
                          <div className="strat-row" key={st.id}>
                            <span>
                              {st.label}
                              {st.status && <small className={`st-pill st-${st.status}`}>{st.status}</small>}
                              {st.metrics && (
                                <small className="muted st-metrics">
                                  Sharpe {st.metrics.sharpe ?? '—'} · Sortino {st.metrics.sortino ?? '—'} · PF {st.metrics.profitFactor ?? '—'} · repli {st.metrics.maxDD} % · {st.metrics.annualized >= 0 ? '+' : ''}{st.metrics.annualized} %/an
                                </small>
                              )}
                            </span>
                            <span>
                              <i className="mini-bar">
                                <b style={{ width: `${Math.min(100, (st.w / 2) * 100)}%` }} />
                              </i>
                              {st.w.toFixed(2)}
                            </span>
                            <span className="muted">
                              {st.bt ? `${st.bt.oos >= 0 ? '+' : ''}${st.bt.oos} R (${st.bt.oosN} tests, ${Math.round(st.bt.win * 100)} %)` : '—'}
                            </span>
                            <span className="muted">{st.live.n ? `${st.live.n} trades · ${Math.round((st.live.wins / st.live.n) * 100)} %` : '—'}</span>
                          </div>
                        ))}
                      </div>

                      {bot.brain.mc && (
                        <p className="muted brain-note">
                          Monte-Carlo (60 trades, {(bot.brain.mc.paths ?? 800).toLocaleString('fr-FR')} scénarios) : capital final entre ×{bot.brain.mc.p5} et ×{bot.brain.mc.p95} (médiane ×{bot.brain.mc.p50}) ·
                          risque de repli supérieur à 12 % : {Math.round(bot.brain.mc.probDD12 * 100)} %.
                        </p>
                      )}

                      {bot.watch && bot.watch.length > 0 && (
                        <p className="muted brain-note">
                          Sous surveillance : {bot.watch.map((w) => `${w.symbol} (${w.dir > 0 ? 'achat' : 'vente'}, ${w.score})`).join(' · ')}
                        </p>
                      )}

                      <p className="muted brain-note">
                        Ambiance des titres du marché : {bot.brain.sentiment > 0.15 ? 'positive' : bot.brain.sentiment < -0.15 ? 'négative' : 'neutre'}
                        {(bot.brain.paused?.length ?? 0) > 0 && <> · en pause : {(bot.brain.paused ?? []).map((p) => p.symbol).join(', ')}</>}.
                      </p>

                      {(bot.brain.lessons?.length ?? 0) > 0 && (
                        <>
                          <h3>Leçons apprises</h3>
                          {(bot.brain.lessons ?? []).map((l) => (
                            <div className="bot-log lesson" key={`${l.t}`}>
                              <span className="muted">{ago(l.t, now)}</span>
                              <p>{l.text}</p>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}

                  <h3>Positions ouvertes</h3>
                  {(bot.positions?.length ?? 0) === 0 && <div className="empty">Aucune position.</div>}
                  {(bot.positions ?? []).map((p) => {
                    const pct = (p.lastPriceUSD / p.averagePriceUSD - 1) * 100 * Math.sign(p.quantity);
                    return (
                      <div className="cal-row bot-pos" key={p.symbol}>
                        <span className="cal-title"><b>{p.symbol}</b>{p.quantity > 0 ? 'Achat' : 'Vente à découvert'} × {Math.abs(p.quantity)}{p.leverage && p.leverage > 1 ? ` · levier ×${Math.round(p.leverage)}` : ''}{p.strategy ? ` · ${p.strategy}` : ''}</span>
                        <span className="cal-val">{usd.format(p.averagePriceUSD)}</span>
                        <span className="cal-val">{usd.format(p.lastPriceUSD)}</span>
                        <span className={`cal-val ${pct >= 0 ? 'pos' : 'neg'}`}>{pct >= 0 ? '+' : ''}{pct.toFixed(2)} %</span>
                      </div>
                    );
                  })}

                  {bot.public && (
                    <>
                      <h3>Opérations clôturées</h3>
                      {(bot.closed?.length ?? 0) === 0 && <div className="empty">Aucune opération clôturée pour l’instant.</div>}
                      {(bot.closed ?? []).map((c, i) => (
                        <div className="cal-row bot-pos" key={`${c.symbol}${c.closedAt}${i}`}>
                          <span className="cal-title"><b>{c.symbol}</b>{c.direction === 'SHORT' ? 'Vente à découvert' : 'Achat'}{c.closedAt ? ` · ${ago(c.closedAt, now)}` : ''}</span>
                          <span className="cal-val">{usd.format(c.entryUSD)}</span>
                          <span className="cal-val">{usd.format(c.exitUSD)}</span>
                          <span className={`cal-val ${(c.pnlEUR ?? 0) >= 0 ? 'pos' : 'neg'}`}>{c.pnlEUR === null ? '—' : `${c.pnlEUR >= 0 ? '+' : ''}${eur.format(c.pnlEUR)}`}</span>
                        </div>
                      ))}
                    </>
                  )}

                  {!bot.public && <h3>Journal des décisions</h3>}
                  {!bot.public && (bot.log?.length ?? 0) === 0 && <div className="empty">Aucune décision pour l’instant : le robot travaille pendant les séances de bourse.</div>}
                  {(bot.log ?? []).slice(0, 40).map((l) => (
                    <div className="bot-log" key={`${l.t}${l.symbol}${l.action}`}>
                      <span className="muted">{ago(l.t, now)}</span>
                      <b className={l.action === 'ACHAT' ? 'pos' : l.action === 'VENTE' ? 'neg' : ''}>{l.action}</b>
                      <span>{l.symbol}</span>
                      <p>{l.reason}</p>
                    </div>
                  ))}

                  <p className="muted cal-source">
                    Moyennes mobiles, RSI, MACD, ATR, calendrier économique, résultats d’entreprises et actualités, avec apprentissage sur l’historique et sur ses propres trades. Simulation uniquement : ce n’est pas un conseil en investissement.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}


class Guard extends Component<{ onClose: () => void; children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <>
        <div className="modal-backdrop" onClick={this.props.onClose} />
        <section className="news-modal cal-modal" role="dialog" style={{ padding: 24 }}>
          <h3>Affichage indisponible</h3>
          <p className="muted">Une donnée inattendue a bloqué l’affichage ({this.state.error}). Vérifie que bot.mjs et server.mjs sont bien les dernières versions et que le serveur a été relancé.</p>
          <button type="button" className="btn" onClick={this.props.onClose}>Fermer</button>
        </section>
      </>
    );
  }
}

export default function CalendarModal(props: { onClose: () => void; initialTab?: Tab }) {
  return (
    <Guard onClose={props.onClose}>
      <CalendarModalInner {...props} />
    </Guard>
  );
}