import { useEffect, useMemo, useState } from 'react';

/* =========================================================
   CALENDRIER ÉCONOMIQUE, RÉSULTATS D'ENTREPRISES ET ROBOT IA
   Même logique que TradingView : jour / heure, importance,
   valeur actuelle, prévision, précédent.
   ========================================================= */

type EcoEvent = {
  id: string;
  time: number;
  currency: string;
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
  regime?: { name: string; volatile: boolean; atrPct: number; maxLeverage: number };
  watch?: { symbol: string; strat: string; dir: number; score: number }[];
  brain?: {
    generation: number;
    trained: number;
    lastBacktest: number;
    backtesting: boolean;
    backtest: { samples: number; symbols: number } | null;
    mc: { p5: number; p50: number; p95: number; probDD12: number; probDD25: number } | null;
    strategies: {
      id: string;
      label: string;
      w: number;
      minSig: number;
      bt: { n: number; win: number; avgR: number; oos: number; oosN: number } | null;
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

export default function CalendarModal({ onClose, initialTab = 'calendrier' }: { onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [events, setEvents] = useState<EcoEvent[] | null>(null);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [earnings, setEarnings] = useState<Earning[] | null>(null);
  const [bot, setBot] = useState<BotView | null>(null);
  const [onlyHigh, setOnlyHigh] = useState(false);
  const [currency, setCurrency] = useState('ALL');
  const [now, setNow] = useState(() => Date.now());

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
          const r = await fetch('/api/bot', { signal: controller.signal });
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

  const currencies = useMemo(() => ['ALL', ...Array.from(new Set((events ?? []).map((e) => e.currency).filter(Boolean))).sort()], [events]);

  const days = useMemo(() => {
    const list = (events ?? []).filter(
      (e) => (!onlyHigh || e.impact === 'high') && (currency === 'ALL' || e.currency === currency),
    );
    const map = new Map<string, EcoEvent[]>();
    for (const e of list) {
      const k = dayKey(e.time);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [events, onlyHigh, currency]);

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
              <div className="cal-filters">
                <label className="cal-check">
                  <input type="checkbox" checked={onlyHigh} onChange={(e) => setOnlyHigh(e.target.checked)} />
                  Importance forte uniquement
                </label>
                <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Devise">
                  {currencies.map((c) => (
                    <option key={c} value={c}>
                      {c === 'ALL' ? 'Toutes les devises' : c}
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

                  <div className="cal-head">
                    <span>Heure</span>
                    <span>Événement</span>
                    <span>Actuel</span>
                    <span>Prévision</span>
                    <span>Précédent</span>
                  </div>

                  {list.map((e) => {
                    const past = e.time <= now;
                    return (
                      <div key={e.id} className={`cal-row ${past ? 'past' : ''} ${e.id === nextId ? 'next' : ''}`}>
                        <span className="cal-time">
                          {hourFmt.format(new Date(e.time))}
                          {e.id === nextId && <small>{countdown(e.time - now)}</small>}
                        </span>
                        <span className="cal-title">
                          <i className={`cal-impact ${e.impact}`} title={e.impact === 'high' ? 'Forte importance' : 'Importance moyenne'} />
                          <b>{e.currency}</b>
                          {e.title}
                          {e.estimated && <small> · horaire estimé</small>}
                        </span>
                        <span className="cal-val actual">
                          {e.actual ?? (past ? '—' : '')}
                          <Surprise actual={e.actual} forecast={e.forecast} />
                        </span>
                        <span className="cal-val">{e.forecast ?? '—'}</span>
                        <span className="cal-val">{e.previous ?? '—'}</span>
                      </div>
                    );
                  })}
                </div>
              ))}

              {source && <p className="muted cal-source">Source : {source}. Les valeurs « actuel » apparaissent à la publication.</p>}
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

                  <p className="bot-note">
                    {bot.note}
                    {bot.macro.imminent && <> · Publication proche : {bot.macro.imminent.title}.</>}
                  </p>

                  {bot.macro.reasons.length > 0 && (
                    <ul className="bot-reasons">
                      {bot.macro.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  )}

                  {bot.brain && (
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
                            ? `Entraînement n°${bot.brain.trained} ${ago(bot.brain.lastBacktest, now)} : ${bot.brain.backtest.samples.toLocaleString('fr-FR')} bougies rejouées sur ${bot.brain.backtest.symbols} valeurs.`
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
                        {bot.brain.strategies.map((st) => (
                          <div className="strat-row" key={st.id}>
                            <span>{st.label}</span>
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
                          Monte-Carlo (60 trades, 800 scénarios) : capital final entre ×{bot.brain.mc.p5} et ×{bot.brain.mc.p95} (médiane ×{bot.brain.mc.p50}) ·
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
                        {bot.brain.paused.length > 0 && <> · en pause : {bot.brain.paused.map((p) => p.symbol).join(', ')}</>}.
                      </p>

                      {bot.brain.lessons.length > 0 && (
                        <>
                          <h3>Leçons apprises</h3>
                          {bot.brain.lessons.map((l) => (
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
                  {bot.positions.length === 0 && <div className="empty">Aucune position.</div>}
                  {bot.positions.map((p) => {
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

                  <h3>Journal des décisions</h3>
                  {bot.log.length === 0 && <div className="empty">Aucune décision pour l’instant : le robot travaille pendant les séances de bourse.</div>}
                  {bot.log.slice(0, 40).map((l) => (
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