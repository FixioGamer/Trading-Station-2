import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ASSETS, type EquityPoint, type Portfolio, type QuoteSnapshot } from './shared';

/* =========================================================
   AJOUTS : onglets Analyse, Alertes et Warren, offre/demande, visite guidée.
   Fichier autonome : il ne modifie aucune logique existante.
   ========================================================= */

const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const usd2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const pct = (v: number, d = 2) => `${v >= 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')} %`;
const cls = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

const SECTOR_OF = new Map(ASSETS.map((a) => [a.symbol, a.sector] as const));
const NAME_OF = new Map(ASSETS.map((a) => [a.symbol, a.name] as const));

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = rows.map((r) => r.map(esc).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function getJson<T>(path: string, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(path, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Erreur ${res.status}`);
  return (await res.json()) as T;
}

/* ---------------------------------------------------------
   OFFRE / DEMANDE (meilleur prix d'achat et de vente)
   --------------------------------------------------------- */

type Snap = { price: number; bid: number | null; ask: number | null; bidSize: number | null; askSize: number | null };

export function BidAskStrip({ symbol }: { symbol: string }) {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let alive = true;
    setSnap(null);
    setErr(false);
    const load = async () => {
      try {
        const data = await getJson<{ snapshots?: Record<string, Snap> }>(`/api/snapshots?symbols=${encodeURIComponent(symbol)}`, 10_000);
        if (alive) { setSnap(data.snapshots?.[symbol] ?? null); setErr(false); }
      } catch {
        if (alive) setErr(true);
      }
    };
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [symbol]);

  if (!snap || snap.bid == null || snap.ask == null) {
    return err ? null : (
      <div className="ex-ba muted">Offre / demande : indisponible pour {symbol} (marché fermé ou cotation non reçue).</div>
    );
  }
  const spread = snap.ask - snap.bid;
  const spreadPct = snap.price > 0 ? (spread / snap.price) * 100 : 0;
  const bs = snap.bidSize ?? 0;
  const as = snap.askSize ?? 0;
  const total = bs + as;
  const bidShare = total > 0 ? (bs / total) * 100 : 50;

  return (
    <div className="ex-ba" aria-label={`Offre et demande de ${symbol}`}>
      <div className="ex-ba-cell">
        <span className="muted">Acheteurs (bid)</span>
        <strong className="up">{usd2.format(snap.bid)}</strong>
        {bs > 0 && <small className="muted">{num.format(bs)} lots</small>}
      </div>
      <div className="ex-ba-mid">
        <div className="ex-ba-bar" title={`${bidShare.toFixed(0)} % de la taille côté acheteurs`}>
          <span style={{ width: `${bidShare}%` }} />
        </div>
        <small className="muted">
          Écart {usd2.format(spread)} ({spreadPct.toFixed(3).replace('.', ',')} %)
        </small>
      </div>
      <div className="ex-ba-cell right">
        <span className="muted">Vendeurs (ask)</span>
        <strong className="down">{usd2.format(snap.ask)}</strong>
        {as > 0 && <small className="muted">{num.format(as)} lots</small>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   ALERTES DE PRIX (enregistrées sur cet appareil)
   --------------------------------------------------------- */

export type PriceAlert = { id: string; symbol: string; dir: 'above' | 'below'; price: number; createdAt: number; triggeredAt?: number };
const ALERT_KEY = 'meridian.alerts.v1';

function readAlerts(): PriceAlert[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ALERT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((a) => a && typeof a.symbol === 'string' && Number.isFinite(a.price)) : [];
  } catch {
    return [];
  }
}

export function useAlerts(quotes: Record<string, QuoteSnapshot>, notify: (text: string, kind?: 'info' | 'success' | 'error') => void) {
  const [alerts, setAlerts] = useState<PriceAlert[]>(readAlerts);

  useEffect(() => {
    try { localStorage.setItem(ALERT_KEY, JSON.stringify(alerts)); } catch { /* stockage indisponible */ }
  }, [alerts]);

  useEffect(() => {
    const hit: PriceAlert[] = [];
    for (const a of alerts) {
      if (a.triggeredAt) continue;
      const last = quotes[a.symbol]?.last;
      if (!(last > 0)) continue;
      if ((a.dir === 'above' && last >= a.price) || (a.dir === 'below' && last <= a.price)) hit.push(a);
    }
    if (!hit.length) return;
    const now = Date.now();
    setAlerts((cur) => cur.map((a) => (hit.some((h) => h.id === a.id) ? { ...a, triggeredAt: now } : a)));
    for (const a of hit) {
      notify(`Alerte : ${a.symbol} ${a.dir === 'above' ? 'a dépassé' : 'est passé sous'} ${usd2.format(a.price)} (cours ${usd2.format(quotes[a.symbol]?.last ?? a.price)}).`, 'success');
    }
  }, [quotes, alerts, notify]);

  const add = useCallback((symbol: string, dir: 'above' | 'below', price: number) => {
    setAlerts((cur) => [...cur, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, symbol, dir, price, createdAt: Date.now() }].slice(-60));
  }, []);
  const remove = useCallback((id: string) => setAlerts((cur) => cur.filter((a) => a.id !== id)), []);
  const clearDone = useCallback(() => setAlerts((cur) => cur.filter((a) => !a.triggeredAt)), []);
  return { alerts, add, remove, clearDone };
}

export function AlertsPage({ quotes, alertsApi, onOpen }: {
  quotes: Record<string, QuoteSnapshot>;
  alertsApi: ReturnType<typeof useAlerts>;
  onOpen?: (symbol: string) => void;
}) {
  const { alerts, add, remove, clearDone } = alertsApi;
  const [symbol, setSymbol] = useState('');
  const [dir, setDir] = useState<'above' | 'below'>('above');
  const [price, setPrice] = useState('');
  const [msg, setMsg] = useState('');

  const sym = symbol.trim().toUpperCase();
  const last = quotes[sym]?.last;

  const submit = () => {
    const p = Number(price.replace(',', '.'));
    if (!SECTOR_OF.has(sym)) { setMsg('Choisis un symbole existant dans la liste (ex. AAPL).'); return; }
    if (!(p > 0)) { setMsg('Entre un prix supérieur à 0.'); return; }
    add(sym, dir, p);
    setMsg(`Alerte ajoutée : ${sym} ${dir === 'above' ? 'au-dessus de' : 'en dessous de'} ${usd2.format(p)}.`);
    setPrice('');
  };

  const active = alerts.filter((a) => !a.triggeredAt);
  const done = alerts.filter((a) => a.triggeredAt);

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h1>Alertes de prix</h1>
          <p className="page-sub">Sois prévenu quand une valeur atteint un prix. Les alertes sont gardées sur cet appareil et se déclenchent tant que le site est ouvert.</p>
        </div>
      </div>

      <div className="panel pad">
        <div className="ex-form">
          <label>
            <span className="muted">Valeur</span>
            <input list="ex-symbols" value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="AAPL" autoCapitalize="characters" />
            <datalist id="ex-symbols">
              {ASSETS.map((a) => <option key={a.symbol} value={a.symbol}>{a.name}</option>)}
            </datalist>
          </label>
          <label>
            <span className="muted">Condition</span>
            <select value={dir} onChange={(e) => setDir(e.target.value as 'above' | 'below')}>
              <option value="above">Dépasse</option>
              <option value="below">Passe sous</option>
            </select>
          </label>
          <label>
            <span className="muted">Prix (USD)</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={last ? last.toFixed(2) : '0.00'} />
          </label>
          <button type="button" className="btn btn-primary" onClick={submit}>Ajouter l’alerte</button>
        </div>
        {sym && last > 0 && <p className="muted ex-hint">Cours actuel de {sym} : <strong>{usd2.format(last)}</strong></p>}
        {msg && <p className="muted ex-hint">{msg}</p>}
      </div>

      <div className="panel pad">
        <h3>Alertes actives ({active.length})</h3>
        {active.length === 0 ? <div className="empty">Aucune alerte active.</div> : (
          <table className="table">
            <thead><tr><th>Valeur</th><th>Condition</th><th className="num">Cours</th><th className="num">Écart</th><th /></tr></thead>
            <tbody>
              {active.map((a) => {
                const l = quotes[a.symbol]?.last;
                const gap = l > 0 ? (a.price / l - 1) * 100 : null;
                return (
                  <tr key={a.id}>
                    <td>
                      <button type="button" className="pos-link" onClick={() => onOpen?.(a.symbol)}>
                        <strong>{a.symbol}</strong><span className="pos-name">{NAME_OF.get(a.symbol)}</span>
                      </button>
                    </td>
                    <td>{a.dir === 'above' ? 'Dépasse' : 'Passe sous'} {usd2.format(a.price)}</td>
                    <td className="num">{l > 0 ? usd2.format(l) : '—'}</td>
                    <td className={`num ${gap != null ? cls(gap) : ''}`}>{gap != null ? pct(gap) : '—'}</td>
                    <td className="num"><button type="button" className="btn" onClick={() => remove(a.id)}>Supprimer</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {done.length > 0 && (
        <div className="panel pad">
          <div className="ex-row-head">
            <h3>Déclenchées ({done.length})</h3>
            <button type="button" className="btn" onClick={clearDone}>Effacer</button>
          </div>
          <ul className="ex-list">
            {done.slice().reverse().map((a) => (
              <li key={a.id}>
                <strong>{a.symbol}</strong> {a.dir === 'above' ? 'a dépassé' : 'est passé sous'} {usd2.format(a.price)}
                <span className="muted"> · {new Date(a.triggeredAt ?? 0).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ---------------------------------------------------------
   ANALYSE : secteurs, risque du portefeuille, exports
   --------------------------------------------------------- */

function heat(v: number | null): { background: string; color: string } {
  if (v == null) return { background: 'rgba(255,255,255,.05)', color: 'inherit' };
  const a = Math.min(1, Math.abs(v) / 3);
  const base = v >= 0 ? '46,189,133' : '246,70,93';
  return { background: `rgba(${base},${(0.16 + a * 0.6).toFixed(2)})`, color: '#fff' };
}

export function AnalysisPage({ quotes, portfolio, fx, equity, onOpen }: {
  quotes: Record<string, QuoteSnapshot>;
  portfolio: Portfolio;
  fx: number;
  equity: EquityPoint[];
  onOpen?: (symbol: string) => void;
}) {
  const sectors = useMemo(() => {
    const map = new Map<string, { sum: number; n: number; members: { symbol: string; ch: number }[] }>();
    for (const a of ASSETS) {
      const ch = quotes[a.symbol]?.changePct;
      if (typeof ch !== 'number' || !Number.isFinite(ch)) continue;
      const cur = map.get(a.sector) ?? { sum: 0, n: 0, members: [] };
      cur.sum += ch; cur.n += 1; cur.members.push({ symbol: a.symbol, ch });
      map.set(a.sector, cur);
    }
    return [...map.entries()].map(([name, v]) => ({ name, avg: v.sum / v.n, n: v.n, members: v.members })).sort((a, b) => b.avg - a.avg);
  }, [quotes]);

  const movers = useMemo(() => {
    const all = ASSETS.map((a) => ({ symbol: a.symbol, name: a.name, ch: quotes[a.symbol]?.changePct }))
      .filter((x): x is { symbol: string; name: string; ch: number } => typeof x.ch === 'number' && Number.isFinite(x.ch));
    all.sort((a, b) => b.ch - a.ch);
    return { up: all.slice(0, 6), down: all.slice(-6).reverse() };
  }, [quotes]);

  const risk = useMemo(() => {
    const f = fx > 0 ? fx : 0.92;
    const rows = portfolio.positions.map((p) => {
      const px = quotes[p.symbol]?.last ?? p.lastPriceUSD;
      const value = Math.abs(p.quantity) * px * f;
      const long = p.quantity > 0;
      const stopRisk = p.stopLoss ? Math.abs(px - p.stopLoss) * Math.abs(p.quantity) * f : null;
      return { symbol: p.symbol, name: p.name, value, long, sector: SECTOR_OF.get(p.symbol) ?? 'Autre', stopRisk, leverage: p.leverage };
    });
    const exposure = rows.reduce((s, r) => s + r.value, 0);
    const longV = rows.filter((r) => r.long).reduce((s, r) => s + r.value, 0);
    const shortV = exposure - longV;
    const total = portfolio.cashEUR + rows.reduce((s, r) => s + r.value / Math.max(1, r.leverage), 0);
    const bySector = new Map<string, number>();
    for (const r of rows) bySector.set(r.sector, (bySector.get(r.sector) ?? 0) + r.value);
    const sec = [...bySector.entries()].map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v);
    const biggest = rows.slice().sort((a, b) => b.value - a.value)[0];

    const tr = portfolio.trades;
    const wins = tr.filter((t) => t.pnlEUR > 0);
    const losses = tr.filter((t) => t.pnlEUR < 0);
    const gross = wins.reduce((s, t) => s + t.pnlEUR, 0);
    const lossAbs = Math.abs(losses.reduce((s, t) => s + t.pnlEUR, 0));

    let peak = -Infinity;
    let maxDD = 0;
    for (const p of equity) { peak = Math.max(peak, p.v); if (peak > 0) maxDD = Math.max(maxDD, 1 - p.v / peak); }
    const lastV = equity.length ? equity[equity.length - 1].v : 0;
    const curDD = peak > 0 && lastV > 0 ? 1 - lastV / peak : 0;

    return {
      rows, exposure, longV, shortV, total, sec, biggest,
      stats: {
        n: tr.length,
        winRate: tr.length ? (wins.length / tr.length) * 100 : null,
        avgWin: wins.length ? gross / wins.length : null,
        avgLoss: losses.length ? -lossAbs / losses.length : null,
        pf: lossAbs > 0 ? gross / lossAbs : null,
        best: tr.length ? Math.max(...tr.map((t) => t.pnlEUR)) : null,
        worst: tr.length ? Math.min(...tr.map((t) => t.pnlEUR)) : null,
        maxDD: maxDD * 100,
        curDD: curDD * 100,
      },
    };
  }, [portfolio, quotes, fx, equity]);

  const exportTrades = () => downloadCsv('operations-cloturees.csv', [
    ['Symbole', 'Société', 'Sens', 'Quantité', 'Entrée USD', 'Sortie USD', 'Résultat EUR', 'Frais EUR', 'Ouverture', 'Clôture', 'Motif'],
    ...portfolio.trades.map((t) => [t.symbol, t.name, t.direction, t.quantity, t.entryUSD, t.exitUSD, t.pnlEUR, t.feesEUR,
      new Date(t.openedAt).toISOString(), new Date(t.closedAt).toISOString(), t.reason]),
  ]);
  const exportPositions = () => downloadCsv('positions-ouvertes.csv', [
    ['Symbole', 'Société', 'Sens', 'Quantité', 'Prix moyen USD', 'Dernier cours USD', 'Levier', 'Stop-loss', 'Objectif'],
    ...portfolio.positions.map((p) => [p.symbol, p.name, p.quantity > 0 ? 'LONG' : 'SHORT', Math.abs(p.quantity), p.averagePriceUSD,
      quotes[p.symbol]?.last ?? p.lastPriceUSD, p.leverage, p.stopLoss ?? '', p.takeProfit ?? '']),
  ]);

  const s = risk.stats;
  const money = (v: number | null) => (v == null ? '—' : eur2.format(v));

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h1>Analyse</h1>
          <p className="page-sub">L’état du marché par secteur, le risque de ton portefeuille et tes exports.</p>
        </div>
      </div>

      <div className="panel pad">
        <h3>Carte des secteurs (variation du jour)</h3>
        {sectors.length === 0 ? <div className="empty">Cours en cours de chargement…</div> : (
          <div className="ex-heat">
            {sectors.map((sec) => (
              <div key={sec.name} className="ex-tile" style={heat(sec.avg)}>
                <strong>{sec.name}</strong>
                <span className="ex-tile-v">{pct(sec.avg)}</span>
                <small>{sec.n} valeurs</small>
              </div>
            ))}
          </div>
        )}
        {movers.up.length > 0 && (
          <div className="ex-movers">
            <div>
              <h4>Plus fortes hausses</h4>
              {movers.up.map((m) => (
                <button key={m.symbol} type="button" className="ex-mv" onClick={() => onOpen?.(m.symbol)}>
                  <span><strong>{m.symbol}</strong> <span className="muted">{m.name}</span></span>
                  <span className="up">{pct(m.ch)}</span>
                </button>
              ))}
            </div>
            <div>
              <h4>Plus fortes baisses</h4>
              {movers.down.map((m) => (
                <button key={m.symbol} type="button" className="ex-mv" onClick={() => onOpen?.(m.symbol)}>
                  <span><strong>{m.symbol}</strong> <span className="muted">{m.name}</span></span>
                  <span className="down">{pct(m.ch)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="panel pad">
        <h3>Risque du portefeuille</h3>
        <div className="ex-kpis">
          <div><span className="muted">Exposition</span><strong>{eur0.format(risk.exposure)}</strong></div>
          <div><span className="muted">Positions longues</span><strong>{eur0.format(risk.longV)}</strong></div>
          <div><span className="muted">Positions vendeuses</span><strong>{eur0.format(risk.shortV)}</strong></div>
          <div><span className="muted">Liquidités</span><strong>{eur0.format(portfolio.cashEUR)}</strong></div>
          <div><span className="muted">Plus grosse position</span><strong>{risk.biggest ? `${risk.biggest.symbol} · ${risk.total > 0 ? ((risk.biggest.value / risk.total) * 100).toFixed(0) : 0} %` : '—'}</strong></div>
          <div><span className="muted">Repli actuel / maximal</span><strong>{s.curDD.toFixed(1).replace('.', ',')} % / {s.maxDD.toFixed(1).replace('.', ',')} %</strong></div>
        </div>

        {risk.sec.length > 0 ? (
          <div className="ex-bars">
            <h4>Répartition par secteur</h4>
            {risk.sec.map((x) => (
              <div key={x.name} className="ex-bar-row">
                <span>{x.name}</span>
                <div className="ex-bar"><span style={{ width: `${risk.exposure > 0 ? (x.v / risk.exposure) * 100 : 0}%` }} /></div>
                <span className="num">{risk.exposure > 0 ? ((x.v / risk.exposure) * 100).toFixed(0) : 0} %</span>
              </div>
            ))}
          </div>
        ) : <div className="empty">Aucune position ouverte : pas de risque en cours.</div>}

        {risk.rows.some((r) => r.stopRisk != null) && (
          <p className="muted ex-hint">
            Perte maximale si tous les stop-loss sont touchés : <strong>{eur0.format(risk.rows.reduce((a, r) => a + (r.stopRisk ?? 0), 0))}</strong>
            {' '}(positions sans stop-loss non comptées).
          </p>
        )}
      </div>

      <div className="panel pad">
        <h3>Performance de tes opérations</h3>
        {s.n === 0 ? <div className="empty">Aucune opération clôturée pour l’instant.</div> : (
          <div className="ex-kpis">
            <div><span className="muted">Opérations</span><strong>{s.n}</strong></div>
            <div><span className="muted">Taux de réussite</span><strong>{s.winRate != null ? `${s.winRate.toFixed(0)} %` : '—'}</strong></div>
            <div><span className="muted">Gain moyen</span><strong className="up">{money(s.avgWin)}</strong></div>
            <div><span className="muted">Perte moyenne</span><strong className="down">{money(s.avgLoss)}</strong></div>
            <div><span className="muted">Facteur de profit</span><strong>{s.pf != null ? s.pf.toFixed(2).replace('.', ',') : '—'}</strong></div>
            <div><span className="muted">Meilleure / pire</span><strong>{money(s.best)} / {money(s.worst)}</strong></div>
          </div>
        )}
        <div className="ex-actions">
          <button type="button" className="btn" onClick={exportTrades} disabled={portfolio.trades.length === 0}>Exporter les opérations (CSV)</button>
          <button type="button" className="btn" onClick={exportPositions} disabled={portfolio.positions.length === 0}>Exporter les positions (CSV)</button>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------
   WARREN : comment il pense (vue publique)
   --------------------------------------------------------- */

type BotLog = { t: number; symbol?: string; action: string; reason?: string };
type BotPublic = {
  equity?: number; returnPct?: number; drawdown?: number; winRate?: number | null; trades?: number; note?: string; version?: string;
  regime?: { name?: string; volatile?: boolean } | null;
  positions?: { symbol: string; name: string | null; quantity: number; averagePriceUSD: number; lastPriceUSD: number; strategy: string | null; openedAt: number | null }[];
  log?: BotLog[];
  learning?: { conditions: number; genomesTested: number; simulations: number; mcPaths: number; trainings: number; library: number; crisisWindows: number; longSymbols: number; backtesting?: boolean };
};

const big = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} milliards` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} millions` : num.format(n));

export function WarrenThinkPage({ onOpen }: { onOpen?: (symbol: string) => void }) {
  const [bot, setBot] = useState<BotPublic | null>(null);
  const [error, setError] = useState('');
  const first = useRef(true);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await getJson<BotPublic>('/api/bot', 30_000);
        if (alive) { setBot(d); setError(''); }
      } catch (e) {
        if (alive) setError(first.current || !bot ? 'Warren met du temps à répondre (le serveur se réveille peut-être). Nouvel essai automatique…' : '');
      } finally {
        first.current = false;
      }
    };
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    return () => { alive = false; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const L = bot?.learning;
  const age = (t: number) => {
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`;
  };

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h1>Comment Warren pense</h1>
          <p className="page-sub">Le robot de trading du site : ce qu’il voit, ce qu’il décide, et pourquoi. Mis à jour toutes les 30 secondes.</p>
        </div>
      </div>

      {error && <div className="panel pad muted">{error}</div>}
      {!bot && !error && <div className="panel pad muted">Chargement de Warren…</div>}

      {bot && (
        <>
          <div className="panel pad">
            <div className="ex-kpis">
              <div><span className="muted">Capital</span><strong>{bot.equity != null ? eur0.format(bot.equity) : '—'}</strong></div>
              <div><span className="muted">Depuis le début</span><strong className={cls(bot.returnPct ?? 0)}>{bot.returnPct != null ? pct(bot.returnPct) : '—'}</strong></div>
              <div><span className="muted">Taux de réussite</span><strong>{bot.winRate != null ? `${bot.winRate} %` : '—'}</strong></div>
              <div><span className="muted">Opérations</span><strong>{bot.trades ?? 0}</strong></div>
              <div><span className="muted">Climat du marché</span><strong>{bot.regime?.name ?? '—'}{bot.regime?.volatile ? ' · agité' : ''}</strong></div>
              <div><span className="muted">Version</span><strong>{bot.version ?? '—'}</strong></div>
            </div>
            {bot.note && <p className="ex-now"><span className="muted">En ce moment :</span> {bot.note}</p>}
          </div>

          <div className="panel pad">
            <h3>Positions ouvertes</h3>
            {!bot.positions?.length ? <div className="empty">Aucune position : Warren attend une bonne occasion.</div> : (
              <table className="table">
                <thead><tr><th>Valeur</th><th>Sens</th><th>Stratégie</th><th className="num">Entrée</th><th className="num">Cours</th><th className="num">Résultat</th></tr></thead>
                <tbody>
                  {bot.positions.map((p) => {
                    const long = p.quantity > 0;
                    const r = p.averagePriceUSD > 0 ? ((p.lastPriceUSD / p.averagePriceUSD - 1) * (long ? 1 : -1)) * 100 : 0;
                    return (
                      <tr key={p.symbol}>
                        <td>
                          <button type="button" className="pos-link" onClick={() => onOpen?.(p.symbol)}>
                            <strong>{p.symbol}</strong><span className="pos-name">{p.name ?? NAME_OF.get(p.symbol)}</span>
                          </button>
                        </td>
                        <td>{long ? 'Achat' : 'Vente à découvert'}</td>
                        <td>{p.strategy ?? '—'}{p.openedAt ? <small className="cell-sub">{age(p.openedAt)}</small> : null}</td>
                        <td className="num">{usd2.format(p.averagePriceUSD)}</td>
                        <td className="num">{usd2.format(p.lastPriceUSD)}</td>
                        <td className={`num ${cls(r)}`}>{pct(r)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel pad">
            <h3>Ses dernières décisions</h3>
            {!bot.log?.length ? <div className="empty">Pas encore de décision.</div> : (
              <ul className="ex-timeline">
                {bot.log.slice(0, 25).map((l, k) => (
                  <li key={`${l.t}-${k}`}>
                    <div className="ex-tl-head">
                      <strong>{l.action}</strong>
                      {l.symbol && <button type="button" className="pos-link ex-inline" onClick={() => onOpen?.(l.symbol as string)}>{l.symbol}</button>}
                      <span className="muted">{age(l.t)}</span>
                    </div>
                    {l.reason && <p className="muted">{l.reason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {L && (
            <div className="panel pad">
              <h3>Ce qu’il a appris</h3>
              <div className="ex-kpis">
                <div><span className="muted">Conditions étudiées</span><strong>{num.format(L.conditions)}</strong></div>
                <div><span className="muted">Combinaisons testées</span><strong>{big(L.genomesTested)}</strong></div>
                <div><span className="muted">Simulations de trades</span><strong>{big(L.simulations)}</strong></div>
                <div><span className="muted">Trajectoires Monte-Carlo</span><strong>{big(L.mcPaths)}</strong></div>
                <div><span className="muted">Stratégies validées en réserve</span><strong>{L.library}</strong></div>
                <div><span className="muted">Crises rejouées</span><strong>{L.crisisWindows} sur {L.longSymbols} valeurs</strong></div>
              </div>
            </div>
          )}
        </>
      )}

      <div className="panel pad">
        <h3>Sa méthode, en 6 étapes</h3>
        <ol className="ex-steps">
          <li><strong>Il apprend.</strong> Sans arrêt, il teste des millions de combinaisons de conditions (tendance, moyennes, cassures, volatilité…) sur l’historique.</li>
          <li><strong>Il valide.</strong> Une idée n’est gardée que si elle réussit sur des périodes et des valeurs qu’elle n’a jamais vues, avec les frais inclus.</li>
          <li><strong>Il s’éprouve.</strong> Ses meilleures idées sont rejouées sur les grandes crises (2000, 2008, Covid, 2022) pour voir si elles tiennent.</li>
          <li><strong>Il lit le contexte.</strong> Actualités, calendrier économique, résultats d’entreprises et climat du marché modifient sa prudence.</li>
          <li><strong>Il dose le risque.</strong> La taille de chaque position dépend du risque accepté, du stop-loss et d’un disjoncteur en cas de mauvaise journée.</li>
          <li><strong>Il sort avec des raisons.</strong> Stop, objectif, retour à la moyenne, scénario invalidé, choc de prix ou mauvaise nouvelle : chaque clôture est expliquée dans son journal.</li>
        </ol>
        <p className="muted ex-hint">Warren est un projet pédagogique : il trade en simulation avec de l’argent fictif. Rien ici n’est un conseil en investissement.</p>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------
   VISITE GUIDÉE (première visite)
   --------------------------------------------------------- */

const TOUR_KEY = 'meridian.tour.v1';
const TOUR_STEPS: { title: string; text: string }[] = [
  { title: 'Bienvenue sur Meridian', text: 'Une plateforme de trading en simulation : 100 000 € fictifs, des cours américains réels, et un robot, Warren, avec qui tu peux te comparer.' },
  { title: 'Marchés et graphiques', text: 'Cherche une valeur, ouvre son graphique, ajoute des indicateurs (moyennes mobiles, RSI, MACD, niveaux de support et de résistance).' },
  { title: 'Passer des ordres', text: 'Achète ou vends à découvert, avec stop-loss, objectif et stop suiveur. Chaque position apparaît dans ton portefeuille, avec ses lignes sur le graphique.' },
  { title: 'Analyse et alertes', text: 'L’onglet Analyse montre les secteurs du jour et le risque de ton portefeuille. Les alertes te préviennent quand un prix est atteint.' },
  { title: 'Warren et le classement', text: 'L’onglet Warren explique comment le robot décide. Le classement te compare à lui et aux autres joueurs.' },
];

export function GuidedTour({ forceOpen, onClose }: { forceOpen?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (forceOpen) { setStep(0); setOpen(true); return; }
    try { if (!localStorage.getItem(TOUR_KEY)) setOpen(true); } catch { /* stockage indisponible */ }
  }, [forceOpen]);

  const close = () => {
    try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* ignoré */ }
    setOpen(false);
    onClose?.();
  };
  if (!open) return null;
  const last = step === TOUR_STEPS.length - 1;
  return (
    <>
      <div className="modal-backdrop" onClick={close} />
      <section className="ex-tour" role="dialog" aria-label="Visite guidée">
        <small className="muted">Étape {step + 1} sur {TOUR_STEPS.length}</small>
        <h3>{TOUR_STEPS[step].title}</h3>
        <p>{TOUR_STEPS[step].text}</p>
        <div className="ex-tour-dots">{TOUR_STEPS.map((_, k) => <span key={k} className={k === step ? 'on' : ''} />)}</div>
        <div className="ex-actions">
          <button type="button" className="btn" onClick={close}>Passer</button>
          {step > 0 && <button type="button" className="btn" onClick={() => setStep(step - 1)}>Retour</button>}
          <button type="button" className="btn btn-primary" onClick={() => (last ? close() : setStep(step + 1))}>{last ? 'Commencer' : 'Suivant'}</button>
        </div>
      </section>
    </>
  );
}
