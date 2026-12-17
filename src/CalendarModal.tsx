import { Component, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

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
  benchmark?: { since: number; days: number; warrenPct: number; spyPct: number; alphaPct: number; warrenAnnual: number | null; spyAnnual: number | null; goalAnnual: number } | null;
  returns: { day: number | null; week: number | null; month: number | null; year: number | null; total: number };
};

type CrisisRow = { id: string; label: string; kind: string; n: number; r: number | null; win: number | null };
type FundRow = {
  symbol: string; at: number; value: number; why: string[]; source: string | null; price: number;
  ratios: { pe: number | null; ps: number | null; peg: number | null; netMargin: number | null; roe: number | null; debtToEquity: number | null } | null;
  estimates: { years: { year: number; revenue: number | null; eps: number | null }[]; last: { date: string; epsActual: number | null; epsEstimate: number | null } | null; reco: { strongBuy: number; buy: number; hold: number; sell: number; strongSell: number } | null } | null;
};

type BotView = {
  pseudo: string;
  equity: number;
  cash: number;
  positions: { symbol: string; name?: string | null; quantity: number; averagePriceUSD: number; lastPriceUSD: number; leverage?: number; strategy?: string | null }[];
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
  shadow?: { id: string; label: string; status: string; equity: number; returnPct: number; trades: number; open: number; winRate: number | null; profitFactor: number | null; avgR: number | null; maxDD: number }[];
  public?: boolean;
  learning?: { conditions: number; genomesTested: number; simulations: number; mcPaths: number; trainings: number; library: number; backtesting: boolean; lastBacktest: number | null; crisisWindows: number; longSymbols: number; secondsTraining: number };
  curve?: { t: number; e: number; b: number | null }[];
  version?: string;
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
    genomesTested?: number;
    library?: { text: string; score: number; ok: number; runs: number; stats?: { a: number; b: number; n: number; sym: number; stress?: number | null }; crisisScore: number | null; robust: boolean | null; crisis: CrisisRow[] | null }[];
    sizing?: ({ n?: number } & Record<string, { p5: number; p50: number; p95: number; probDD12: number; probDD25: number } | number>) | null;
    crisis?: Record<string, CrisisRow[]> | null;
    crisisWindows?: { id: string; label: string; kind: string }[];
    longHistory?: { symbols: number; wanted: number; firstYear: number | null; failed: number; running: boolean };
    fundamentals?: FundRow[];
    mcCount?: number;
    runSeconds?: number;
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
          // délai maximum : si le serveur est occupé, on le dit au lieu de rester sur « Chargement… »
          const attempt = new AbortController();
          const onOuterAbort = () => attempt.abort();
          controller.signal.addEventListener('abort', onOuterAbort);
          const giveUp = window.setTimeout(() => attempt.abort(), 25_000);
          try {
            const r = await fetch('/api/bot', { signal: attempt.signal, headers });
            if (!r.ok) throw new Error('Robot indisponible.');
            setBot(await r.json());
            setError('');
          } finally {
            window.clearTimeout(giveUp);
            controller.signal.removeEventListener('abort', onOuterAbort);
          }
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : 'Erreur réseau.');
        else if (!controller.signal.aborted) setError('Le serveur met du temps à répondre (il calcule). Nouvelle tentative…');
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
      return w >= -1 && w <= 1; // toujours les 3 semaines : précédente, en cours, suivante
    });
    const map = new Map<string, EcoEvent[]>();
    for (const e of list) {
      const k = dayKey(e.time);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [events, impactMin, currency, query, now]);

  // À l'ouverture, la liste se place sur aujourd'hui (les jours passés restent visibles au-dessus).
  useEffect(() => {
    if (!events) return;
    const t = window.setTimeout(() => document.getElementById('cal-today-anchor')?.scrollIntoView({ block: 'start' }), 120);
    return () => window.clearTimeout(t);
  }, [events === null]);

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
            <h2>Calendrier économique</h2>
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
                <div className="cal-day" key={key} id={key === todayKey ? 'cal-today-anchor' : undefined}>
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

          {/* Ancien onglet Warren : tout est maintenant dans l'onglet Warren du site, celui-ci n'est plus accessible. */}
          {(tab as string) === 'ia' && (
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


                  {bot.public && (bot.curve?.length ?? 0) > 1 && <WarrenCurve points={bot.curve ?? []} />}

                  {bot.public && bot.learning && (
                    <>
                      <h3>Apprentissage de Warren {bot.version ? `· ${bot.version}` : ''}</h3>
                      <div className="bot-top four">
                        <div><span className="muted">Combinaisons testées</span><strong>{bot.learning.genomesTested.toLocaleString('fr-FR')}</strong></div>
                        <div><span className="muted">Simulations</span><strong>{bot.learning.simulations.toLocaleString('fr-FR')}</strong></div>
                        <div><span className="muted">Conditions combinables</span><strong>{bot.learning.conditions}</strong></div>
                        <div><span className="muted">Trajectoires Monte-Carlo</span><strong>{bot.learning.mcPaths.toLocaleString('fr-FR')}</strong></div>
                      </div>
                      <p className="muted cal-source">
                        {bot.learning.trainings} entraînements · {bot.learning.library} stratégies retenues en bibliothèque · {bot.learning.crisisWindows} périodes de crise rejouées sur {bot.learning.longSymbols} valeurs · {Math.round(bot.learning.secondsTraining / 3600)} h de calcul
                        {bot.learning.backtesting ? ' · entraînement en cours…' : ''}
                      </p>
                    </>
                  )}

                  <p className="bot-note">
                    {bot.public ? 'Vue publique : capital, positions, ordres, courbe et apprentissage de Warren en direct. Les réglages internes restent privés.' : bot.note}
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
                        <span className="muted">{(bot.brain?.simCount ?? 0).toLocaleString('fr-FR')} simulations de trades · {(bot.brain?.mcCount ?? 0).toLocaleString('fr-FR')} trajectoires Monte-Carlo · {bot.brain?.trained ?? 0} entraînements · Version {bot.admin.version} · {bot.admin.errors} erreur(s) technique(s) · {bot.universe.length} actifs surveillés</span>
                        <button type="button" className="btn btn-sm" onClick={() => void adminCall('pause', { paused: !bot.admin?.paused })}>
                          {bot.admin.paused ? 'Reprendre Warren' : 'Suspendre Warren'}
                        </button>
                        <button type="button" className="btn btn-sm" disabled={bot.admin.running} onClick={() => void adminCall('backtest', {})}>
                          {bot.admin.running ? 'Backtest en cours…' : 'Lancer un backtest'}
                        </button>
                      </div>

                      {bot.admin.stats.benchmark && (
                        <p className="brain-note">
                          Depuis {Math.round(bot.admin.stats.benchmark.days)} jour(s) : Warren {pctOrDash(bot.admin.stats.benchmark.warrenPct)} contre S&amp;P 500 (SPY) {pctOrDash(bot.admin.stats.benchmark.spyPct)}, écart {pctOrDash(bot.admin.stats.benchmark.alphaPct)}.
                          {bot.admin.stats.benchmark.warrenAnnual !== null
                            ? ` Annualisé : Warren ${pctOrDash(bot.admin.stats.benchmark.warrenAnnual)} contre ${pctOrDash(bot.admin.stats.benchmark.spyAnnual)} (objectif : plus de ${bot.admin.stats.benchmark.goalAnnual} % par an et battre l’indice).`
                            : ' L’annualisation n’a de sens qu’après 30 jours.'}
                        </p>
                      )}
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

                      {bot.shadow && (
                        <>
                          <h4>Portefeuilles virtuels par stratégie (100 000 chacun)</h4>
                          <div className="shadow-table">
                            <div className="shadow-row shadow-head">
                              <span>Stratégie</span><span>Capital</span><span>Rend.</span><span>Trades</span><span>Gain %</span><span>PF</span><span>R moy.</span><span>Repli</span>
                            </div>
                            {bot.shadow.map((x) => (
                              <div className="shadow-row" key={x.id}>
                                <span>{x.label}<small className={`st-pill st-${x.status}`}>{x.status}</small></span>
                                <span>{eur.format(x.equity)}</span>
                                <span className={x.returnPct >= 0 ? 'up' : 'down'}>{pctOrDash(x.returnPct)}</span>
                                <span>{x.trades}{x.open ? ` (+${x.open})` : ''}</span>
                                <span>{x.winRate ?? '—'}</span>
                                <span>{x.profitFactor ?? '—'}</span>
                                <span>{x.avgR ?? '—'}</span>
                                <span>{x.maxDD} %</span>
                              </div>
                            ))}
                          </div>
                          <p className="muted brain-note">Chaque stratégie trade seule, avec son propre capital, sur les mêmes cours que Warren. Frais inclus. Seuls les trades réellement clôturés comptent ; une stratégie suspendue n’ouvre plus de position.</p>
                        </>
                      )}

                      {bot.brain && (
                        <>
                          <h4>Bibliothèque de stratégies</h4>
                          <p className="muted brain-note">
                            {(bot.brain.genomesTested ?? 0).toLocaleString('fr-FR')} combinaisons de conditions testées. Une combinaison n’entre ici qu’après avoir réussi l’entraînement, deux périodes de validation inédites et un second échantillon de valeurs ; « conf. » compte les re-tests réussis. Rendements en R par trade (1 R = le risque pris).
                          </p>
                          {(bot.brain.library ?? []).length === 0 && <div className="empty">Aucune combinaison validée pour l’instant : la recherche continue.</div>}
                          <div className="shadow-table lib-table">
                            {(bot.brain.library ?? []).map((h, i) => (
                              <div className="lib-row" key={i}>
                                <div className="lib-text">{h.text}</div>
                                <div className="lib-meta">
                                  <span>validation {h.stats ? `${h.stats.a} / ${h.stats.b} R` : '—'}</span>
                                  <span>conf. {h.ok}/{h.runs}</span>
                                  <span>{h.stats ? `${Math.round(h.stats.sym * 100)} % des valeurs positives` : ''}</span>
                                  <span className={h.crisisScore == null ? '' : h.crisisScore >= 0 ? 'up' : 'down'}>crises : {h.crisisScore == null ? 'non testé' : `${h.crisisScore >= 0 ? '+' : ''}${h.crisisScore} R`}{h.robust ? ' · robuste' : ''}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}

                      {bot.brain?.crisis && (
                        <>
                          <h4>Tests de crise (historique long{bot.brain.longHistory?.firstYear ? ` depuis ${bot.brain.longHistory.firstYear}` : ''})</h4>
                          <div className="shadow-table crisis-table">
                            <div className="shadow-row shadow-head crisis-row">
                              <span>Période</span>
                              {Object.keys(bot.brain.crisis).map((k) => <span key={k}>{bot.brain?.strategies.find((x) => x.id === k)?.label ?? k}</span>)}
                            </div>
                            {(bot.brain.crisisWindows ?? []).map((w) => (
                              <div className="shadow-row crisis-row" key={w.id}>
                                <span>{w.label}<small className="muted"> · {w.kind}</small></span>
                                {Object.keys(bot.brain?.crisis ?? {}).map((k) => {
                                  const c = bot.brain?.crisis?.[k]?.find((x) => x.id === w.id);
                                  return <span key={k} className={c?.r == null ? '' : c.r >= 0 ? 'up' : 'down'}>{c?.r == null ? '—' : `${c.r >= 0 ? '+' : ''}${c.r}`}<small className="muted"> {c?.n ? `(${c.n})` : ''}</small></span>;
                                })}
                              </div>
                            ))}
                          </div>
                          <p className="muted brain-note">Gain moyen en R par trade, avec le nombre de trades entre parenthèses, sur {bot.brain.longHistory?.symbols ?? 0} valeurs et ETF (indices, secteurs, or, énergie, grandes entreprises). Frais inclus. Un chiffre négatif en période de crise montre où la stratégie casse : c’est ce que Warren doit apprendre à éviter.</p>
                        </>
                      )}
                      {bot.brain?.longHistory && !bot.brain.crisis && (
                        <p className="muted brain-note">Historique long : {bot.brain.longHistory.running ? 'téléchargement en cours…' : `${bot.brain.longHistory.symbols}/${bot.brain.longHistory.wanted} valeurs chargées${bot.brain.longHistory.failed ? `, ${bot.brain.longHistory.failed} indisponible(s)` : ''}`}. Les tests de crise s’affichent dès qu’il est chargé.</p>
                      )}

                      {bot.brain?.sizing && (
                        <>
                          <h4>Taille de position (bibliothèque confirmée, 60 trades)</h4>
                          <div className="shadow-table">
                            <div className="shadow-row shadow-head">
                              <span>Risque par trade</span><span>Cas défavorable</span><span>Cas médian</span><span>Cas favorable</span><span>Repli &gt; 12 %</span><span>Repli &gt; 25 %</span>
                            </div>
                            {['0.005', '0.01', '0.02', '0.03'].map((k) => {
                              const m = (bot.brain?.sizing as Record<string, unknown>)?.[k] as { p5: number; p50: number; p95: number; probDD12: number; probDD25: number } | undefined;
                              if (!m) return null;
                              return (
                                <div className="shadow-row" key={k}>
                                  <span>{Number(k) * 100} %</span>
                                  <span className={m.p5 >= 1 ? 'up' : 'down'}>×{m.p5}</span>
                                  <span className={m.p50 >= 1 ? 'up' : 'down'}>×{m.p50}</span>
                                  <span className="up">×{m.p95}</span>
                                  <span>{Math.round(m.probDD12 * 100)} %</span>
                                  <span>{Math.round(m.probDD25 * 100)} %</span>
                                </div>
                              );
                            })}
                          </div>
                          <p className="muted brain-note">Simulation Monte-Carlo sur les trades de validation : capital final en multiple du capital de départ (×1,10 = +10 %). Plus le risque par trade augmente, plus le gain potentiel et la probabilité de gros repli augmentent ensemble.</p>
                        </>
                      )}

                      {bot.brain?.fundamentals && bot.brain.fundamentals.length > 0 && (
                        <>
                          <h4>Analyse fondamentale (dernières valeurs étudiées)</h4>
                          <div className="shadow-table fund-table">
                            {bot.brain.fundamentals.map((f) => {
                              const nx = f.estimates?.years.find((y) => y.year === new Date().getFullYear() + 1) ?? f.estimates?.years[f.estimates.years.length - 1];
                              const rc = f.estimates?.reco;
                              return (
                                <div className="fund-row" key={f.symbol}>
                                  <div className="fund-head">
                                    <b>{f.symbol}</b>
                                    <span className={f.value >= 0 ? 'up' : 'down'}>note fondamentale {f.value >= 0 ? '+' : ''}{f.value}</span>
                                    <span className="muted">{ago(f.at, now)}{f.source ? ` · ${f.source}` : ''}</span>
                                  </div>
                                  <div className="lib-meta">
                                    {f.ratios?.pe != null && <span>PER {f.ratios.pe.toFixed(1)}</span>}
                                    {nx?.eps != null && f.price > 0 && <span>PER prév. {nx.year} : {(f.price / nx.eps).toFixed(1)}</span>}
                                    {f.ratios?.peg != null && <span>PEG {f.ratios.peg.toFixed(1)}</span>}
                                    {f.ratios?.netMargin != null && <span>marge nette {f.ratios.netMargin.toFixed(1)} %</span>}
                                    {f.ratios?.roe != null && <span>ROE {f.ratios.roe.toFixed(1)} %</span>}
                                    {nx?.eps != null && <span>BPA attendu {nx.year} : {nx.eps.toFixed(2)} $</span>}
                                    {nx?.revenue != null && <span>CA attendu {nx.year} : {(nx.revenue / 1e9).toFixed(1)} Md$</span>}
                                    {f.estimates?.last?.epsActual != null && <span>dernier BPA {f.estimates.last.epsActual} (attendu {f.estimates.last.epsEstimate ?? '—'})</span>}
                                    {rc && <span>analystes : {rc.strongBuy + rc.buy} achat / {rc.hold} neutre / {rc.sell + rc.strongSell} vente</span>}
                                  </div>
                                  <div className="muted fund-why">{f.why.join(' · ')}</div>
                                </div>
                              );
                            })}
                          </div>
                          <p className="muted brain-note">Ces notes pèsent dans les décisions de Warren : de bons chiffres appuient un achat et pénalisent une vente à découvert, et inversement. Sans clé FMP ou Finnhub dans le .env, les estimations restent vides.</p>
                        </>
                      )}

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
                            ? `Entraînement n°${bot.brain.trained} ${ago(bot.brain.lastBacktest, now)} : ${bot.brain.backtest.samples.toLocaleString('fr-FR')} bougies rejouées sur ${bot.brain.backtest.symbols} valeurs · ${(bot.brain.simCount ?? 0).toLocaleString('fr-FR')} simulations de trades + ${(bot.brain.mcCount ?? 0).toLocaleString('fr-FR')} trajectoires Monte-Carlo au total (entraînement permanent, sans intervention).`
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
                              {st.bt ? `${st.bt.oos >= 0 ? '+' : ''}${st.bt.oos} R${Number.isFinite(st.bt.oosN) ? ` (${st.bt.oosN} tests${Number.isFinite(st.bt.win) ? `, ${Math.round(st.bt.win * 100)} %` : ''})` : ' (bibliothèque : voir la liste)'}` : '—'}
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
                        <span className="cal-title"><b>{p.symbol}</b>{p.name ? <em className="pos-name"> {p.name} · </em> : null}{p.quantity > 0 ? 'Achat' : 'Vente à découvert'} × {Math.abs(p.quantity)}{p.leverage && p.leverage > 1 ? ` · levier ×${Math.round(p.leverage)}` : ''}{p.strategy ? ` · ${p.strategy}` : ''}</span>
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

                  <h3>Journal des décisions</h3>
                  {(bot.log?.length ?? 0) === 0 && <div className="empty">Aucune décision pour l’instant : le robot travaille pendant les séances de bourse.</div>}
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


/** Courbe d'évolution du capital de Warren (vue publique) : dégradé, comparaison au S&P 500, infobulle au survol. */
export type CurvePoint = { t: number; e: number; b: number | null };

export function WarrenCurve({ points }: { points: CurvePoint[] }) {
  const [range, setRange] = useState<'all' | '7d' | '24h'>('all');
  const [hover, setHover] = useState<number | null>(null);
  const boxRef = useRef<SVGSVGElement | null>(null);

  const shown = useMemo(() => {
    const last = points[points.length - 1]?.t ?? 0;
    const span = range === '24h' ? 86400_000 : range === '7d' ? 7 * 86400_000 : Infinity;
    const list = points.filter((p) => last - p.t <= span);
    return list.length >= 2 ? list : points;
  }, [points, range]);

  const W = 720;
  const H = 280;
  const PAD = { l: 64, r: 16, t: 14, b: 30 };
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;

  // S&P 500 (SPY) ramené au même capital de départ que Warren sur la période affichée.
  const first = shown[0];
  const bi = shown.findIndex((p) => p.b != null && p.b > 0);
  const bBase = bi >= 0 ? (shown[bi].b as number) : null;
  const eBase = bi >= 0 ? shown[bi].e : first.e;
  const bench = shown.map((p) => (bBase && p.b ? (eBase * p.b) / bBase : null));

  const values = [...shown.map((p) => p.e), ...bench.filter((v): v is number => v != null)];
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < 50) { const m = (hi + lo) / 2; lo = m - 25; hi = m + 25; }
  const pad = (hi - lo) * 0.12;
  lo -= pad;
  hi += pad;

  const t0 = shown[0].t;
  const t1 = shown[shown.length - 1].t;
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * iw;
  const y = (v: number) => PAD.t + (1 - (v - lo) / Math.max(1, hi - lo)) * ih;

  // Courbe lisse (Catmull-Rom → Bézier)
  const smooth = (pts: [number, number][]) => {
    if (pts.length < 3) return pts.map((q, k) => `${k ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = pts[k - 1] ?? pts[k];
      const p1 = pts[k];
      const p2 = pts[k + 1];
      const p3 = pts[k + 2] ?? p2;
      const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      const lim = (v: number) => Math.min(PAD.t + ih, Math.max(PAD.t, v));
      d += ` C${c1[0].toFixed(1)},${lim(c1[1]).toFixed(1)} ${c2[0].toFixed(1)},${lim(c2[1]).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  };

  const line = smooth(shown.map((p) => [x(p.t), y(p.e)]));
  const area = `${line} L${x(t1).toFixed(1)},${(PAD.t + ih).toFixed(1)} L${x(t0).toFixed(1)},${(PAD.t + ih).toFixed(1)} Z`;
  const benchPts = shown.map((p, k) => (bench[k] != null ? ([x(p.t), y(bench[k] as number)] as [number, number]) : null)).filter((q): q is [number, number] => q != null);
  const benchLine = benchPts.length > 1 ? smooth(benchPts) : '';

  const lastE = shown[shown.length - 1].e;
  const perf = first.e > 0 ? (lastE / first.e - 1) * 100 : 0;
  const lastB = bench[bench.length - 1];
  const perfB = lastB != null && eBase > 0 ? (lastB / eBase - 1) * 100 : null;
  const up = lastE >= first.e;
  const color = up ? '#2ebd85' : '#f6465d';

  const ticks = [0, 1, 2, 3, 4].map((k) => lo + ((hi - lo) * k) / 4);
  const fmtDate = (t: number, withHour = false) =>
    new Date(t).toLocaleString('fr-FR', withHour || range === '24h' ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short' });
  const xTicks = [0, 1, 2, 3].map((k) => t0 + ((t1 - t0) * k) / 3);
  const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')} %`;

  const onMove = (ev: ReactPointerEvent<SVGSVGElement>) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    const px = ((ev.clientX - box.left) / box.width) * W;
    const t = t0 + ((px - PAD.l) / iw) * (t1 - t0);
    let best = 0;
    for (let k = 1; k < shown.length; k++) if (Math.abs(shown[k].t - t) < Math.abs(shown[best].t - t)) best = k;
    setHover(best);
  };

  const hp = hover != null ? shown[hover] : null;
  const hb = hover != null ? bench[hover] : null;

  return (
    <div className="warren-curve">
      <div className="wc-head">
        <div>
          <h3>Évolution du capital de Warren</h3>
          <div className="wc-big">
            {eur.format(lastE)} <span style={{ color }}>{pct(perf)}</span>
          </div>
          {perfB != null && (
            <div className="muted wc-sub">
              S&amp;P 500 sur la même période : <strong>{pct(perfB)}</strong> · Warren {perf - perfB >= 0 ? 'devant' : 'derrière'} de {Math.abs(perf - perfB).toFixed(2).replace('.', ',')} pt
            </div>
          )}
        </div>
        <div className="wc-ranges" role="group" aria-label="Période">
          {([['24h', '24 h'], ['7d', '7 jours'], ['all', 'Tout']] as const).map(([k, label]) => (
            <button key={k} type="button" className={range === k ? 'on' : ''} onClick={() => { setRange(k); setHover(null); }}>{label}</button>
          ))}
        </div>
      </div>

      <div className="wc-wrap">
        <svg ref={boxRef} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Courbe du capital de Warren" onPointerMove={onMove} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y' }}>
          <defs>
            <linearGradient id="wcFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.38" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v, k) => (
            <g key={k}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.1" />
              <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="currentColor" fillOpacity="0.6">{eur.format(v)}</text>
            </g>
          ))}
          {xTicks.map((t, k) => (
            <text key={k} x={x(t)} y={H - 8} textAnchor={k === 0 ? 'start' : k === 3 ? 'end' : 'middle'} fontSize="11" fill="currentColor" fillOpacity="0.6">{fmtDate(t)}</text>
          ))}
          <line x1={PAD.l} x2={W - PAD.r} y1={y(first.e)} y2={y(first.e)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 4" />
          <path d={area} fill="url(#wcFill)" />
          {benchLine && <path d={benchLine} fill="none" stroke="#8aa4ff" strokeWidth="1.6" strokeDasharray="5 4" strokeOpacity="0.9" />}
          <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(t1)} cy={y(lastE)} r="4" fill={color} />
          {hp && (
            <g pointerEvents="none">
              <line x1={x(hp.t)} x2={x(hp.t)} y1={PAD.t} y2={PAD.t + ih} stroke="currentColor" strokeOpacity="0.35" />
              <circle cx={x(hp.t)} cy={y(hp.e)} r="5" fill={color} stroke="#0b0d10" strokeWidth="2" />
              {hb != null && <circle cx={x(hp.t)} cy={y(hb)} r="3.5" fill="#8aa4ff" />}
            </g>
          )}
        </svg>
        {hp && (
          <div className="wc-tip" style={{ left: `${Math.min(78, Math.max(2, (x(hp.t) / W) * 100 - 8))}%` }}>
            <div className="muted">{fmtDate(hp.t, true)}</div>
            <div><span className="wc-dot" style={{ background: color }} /> Warren <strong>{eur.format(hp.e)}</strong> ({pct(first.e > 0 ? (hp.e / first.e - 1) * 100 : 0)})</div>
            {hb != null && <div><span className="wc-dot" style={{ background: '#8aa4ff' }} /> S&amp;P 500 <strong>{eur.format(hb)}</strong></div>}
          </div>
        )}
      </div>

      <div className="muted cal-source">
        <span className="wc-dot" style={{ background: color }} /> Warren &nbsp; <span className="wc-dot" style={{ background: '#8aa4ff' }} /> S&amp;P 500 (même capital de départ) · plus bas {eur.format(Math.min(...shown.map((p) => p.e)))} · plus haut {eur.format(Math.max(...shown.map((p) => p.e)))}
      </div>
    </div>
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