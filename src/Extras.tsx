import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ASSETS, STARTING_CASH, type EquityPoint, type Portfolio, type QuoteSnapshot } from './shared';
import { WarrenCurve, type CurvePoint } from './CalendarModal';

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
          <div className="ex-scroll"><table className="table">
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
          </table></div>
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
  return { background: `rgba(${base},${(0.16 + a * 0.6).toFixed(2)})`, color: a > 0.45 ? '#fff' : 'inherit' };
}

/** Résumé de Warren (rendement depuis son début et S&P 500 sur la même période), pour se comparer à lui. */
function useWarrenSummary() {
  const [sum, setSum] = useState<{ warren: number; sp: number | null } | null>(null);
  useEffect(() => {
    let alive = true;
    getJson<{ returnPct?: number; curve?: { b: number | null }[] }>('/api/bot', 30_000)
      .then((d) => {
        if (!alive || typeof d.returnPct !== 'number') return;
        const bs = (d.curve ?? []).map((p) => p.b).filter((v): v is number => typeof v === 'number' && v > 0);
        setSum({ warren: d.returnPct, sp: bs.length > 1 ? (bs[bs.length - 1] / bs[0] - 1) * 100 : null });
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return sum;
}

export function AnalysisPage({ quotes, portfolio, fx, equity, onOpen }: {
  quotes: Record<string, QuoteSnapshot>;
  portfolio: Portfolio;
  fx: number;
  equity: EquityPoint[];
  onOpen?: (symbol: string) => void;
}) {
  const sectors = useMemo(() => {
    // Variation du secteur pondérée par les montants échangés (cours × volume) : les grosses valeurs pèsent plus que les petites.
    const map = new Map<string, { w: number; sum: number; n: number }>();
    for (const a of ASSETS) {
      const q = quotes[a.symbol];
      const ch = q?.changePct;
      if (typeof ch !== 'number' || !Number.isFinite(ch) || a.sector === 'Indices / ETF') continue;
      const w = q.last > 0 && q.volume > 0 ? q.last * q.volume : 1;
      const cur = map.get(a.sector) ?? { w: 0, sum: 0, n: 0 };
      cur.w += w; cur.sum += ch * w; cur.n += 1;
      map.set(a.sector, cur);
    }
    return [...map.entries()].map(([name, v]) => ({ name, avg: v.w > 0 ? v.sum / v.w : 0, n: v.n })).sort((a, b) => b.avg - a.avg);
  }, [quotes]);

  // Repères sectoriels : des ETF qui suivent un secteur entier (cours réels).
  const etfs = useMemo(() => {
    const list: [string, string][] = [
      ['SMH', 'Semi-conducteurs'], ['SOXX', 'Semi-conducteurs (autre indice)'], ['XLK', 'Technologie'], ['XLF', 'Finance'],
      ['XLE', 'Énergie'], ['XLV', 'Santé'], ['ARKK', 'Innovation'], ['VNQ', 'Immobilier'], ['USO', 'Pétrole'], ['GLD', 'Or'],
      ['TLT', 'Obligations longues'], ['EEM', 'Marchés émergents'],
    ];
    return list.map(([symbol, label]) => ({ symbol, label, q: quotes[symbol] })).filter((x) => x.q && x.q.last > 0);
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

      <VersusPanel portfolio={portfolio} equity={equity} fx={fx} quotes={quotes} />

      <BadgesPanel portfolio={portfolio} equity={equity} />

      <div className="panel pad">
        <h3>Carte des secteurs (variation du jour)</h3>
        <p className="muted ex-hint">Chaque secteur est pondéré par les montants échangés : les grandes valeurs comptent plus que les petites.</p>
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
        {etfs.length > 0 && (
          <div className="ex-etf">
            <h4>Repères par secteur (ETF, cours réels)</h4>
            <div className="ex-etf-grid">
              {etfs.map((x) => (
                <button key={x.symbol} type="button" className="ex-etf-card" onClick={() => onOpen?.(x.symbol)}>
                  <span className="muted">{x.label}</span>
                  <strong>{x.symbol} · {usd2.format(x.q.last)}</strong>
                  <span className={cls(x.q.changePct ?? 0)}>{x.q.changePct != null ? pct(x.q.changePct) : '—'}</span>
                </button>
              ))}
            </div>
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
   DÉFIS DE LA SEMAINE ET BADGES (calculés sur ton compte)
   --------------------------------------------------------- */

function VersusPanel({ portfolio, equity, fx, quotes }: { portfolio: Portfolio; equity: EquityPoint[]; fx: number; quotes: Record<string, QuoteSnapshot> }) {
  const sum = useWarrenSummary();
  const [copied, setCopied] = useState(false);
  const f = fx > 0 ? fx : 0.92;
  const last = equity.length ? equity[equity.length - 1].v : 0;
  const equityNow = last > 0 ? last : portfolio.cashEUR + portfolio.positions.reduce((a, p) => a + Math.abs(p.quantity) * (quotes[p.symbol]?.last ?? p.lastPriceUSD) * f / Math.max(1, p.leverage), 0);
  const mine = equityNow > 0 ? (equityNow / STARTING_CASH - 1) * 100 : 0;

  const text = `Sur Meridian (simulation, argent fictif), mon portefeuille est à ${eur0.format(equityNow)} (${pct(mine)})${sum ? ` ; Warren, le robot, est à ${pct(sum.warren)}` : ''}.`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Meridian', text });
      else { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 2500); }
    } catch { /* partage annulé */ }
  };

  const rows = [
    { label: 'Toi', v: mine as number | null },
    { label: 'Warren', v: sum ? sum.warren : null },
    { label: 'S&P 500 (même période que Warren)', v: sum ? sum.sp : null },
  ];
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.v ?? 0)));

  return (
    <div className="panel pad">
      <h3>Toi, Warren et le S&amp;P 500</h3>
      <div className="ex-bars">
        {rows.map((r) => (
          <div key={r.label} className="ex-vs-row">
            <span>{r.label}</span>
            <div className="ex-bar"><span style={{ width: `${r.v == null ? 0 : Math.min(100, (Math.abs(r.v) / max) * 100)}%`, background: (r.v ?? 0) >= 0 ? '#2ebd85' : '#f6465d' }} /></div>
            <span className={`num ${cls(r.v ?? 0)}`}>{r.v == null ? '…' : pct(r.v)}</span>
          </div>
        ))}
      </div>
      {sum && <p className="muted ex-hint">{mine >= sum.warren ? 'Tu fais mieux que Warren depuis ton départ.' : 'Warren fait mieux que toi pour l’instant.'} Les périodes de départ diffèrent : c’est un repère, pas un classement.</p>}
      <div className="ex-actions"><button type="button" className="btn" onClick={() => void share()}>{copied ? 'Texte copié !' : 'Partager ma performance'}</button></div>
    </div>
  );
}

function BadgesPanel({ portfolio, equity }: { portfolio: Portfolio; equity: EquityPoint[] }) {
  const info = useMemo(() => {
    const now = Date.now();
    const weekAgo = now - 7 * 86400_000;
    const week = equity.filter((p) => p.t >= weekAgo);
    const base = week.length ? week[0].v : equity.length ? equity[0].v : 0;
    const last = equity.length ? equity[equity.length - 1].v : 0;
    const weekRet = base > 0 ? (last / base - 1) * 100 : 0;
    let peak = -Infinity;
    let dd = 0;
    for (const p of week) { peak = Math.max(peak, p.v); if (peak > 0) dd = Math.max(dd, (1 - p.v / peak) * 100); }
    const tradesWeek = portfolio.trades.filter((t) => t.closedAt >= weekAgo).length;
    const sectors = new Set(portfolio.positions.map((p) => SECTOR_OF.get(p.symbol) ?? p.symbol)).size;

    const ordered = portfolio.trades.slice().sort((a, b) => a.closedAt - b.closedAt);
    let streak = 0;
    let best = 0;
    for (const t of ordered) { streak = t.pnlEUR > 0 ? streak + 1 : 0; best = Math.max(best, streak); }
    const realized = portfolio.trades.reduce((s, t) => s + t.pnlEUR, 0);
    const bestTrade = portfolio.trades.length ? Math.max(...portfolio.trades.map((t) => t.pnlEUR)) : 0;
    const protectedAll = portfolio.positions.length > 0 && portfolio.positions.every((p) => p.stopLoss);

    return { weekRet, dd, tradesWeek, sectors, best, realized, bestTrade, protectedAll, hasWeek: week.length >= 2 };
  }, [portfolio, equity]);

  const challenges = [
    { label: 'Gagner 1 % cette semaine', value: info.weekRet, goal: 1, text: `${info.weekRet.toFixed(2).replace('.', ',')} % sur 7 jours`, done: info.hasWeek && info.weekRet >= 1 },
    { label: 'Ne jamais reculer de plus de 3 %', value: Math.max(0, 3 - info.dd), goal: 3, text: `repli maximal ${info.dd.toFixed(2).replace('.', ',')} %`, done: info.hasWeek && info.dd < 3 },
    { label: 'Clôturer 3 opérations', value: info.tradesWeek, goal: 3, text: `${info.tradesWeek} sur 3`, done: info.tradesWeek >= 3 },
    { label: 'Répartir sur 3 secteurs', value: info.sectors, goal: 3, text: `${info.sectors} secteur(s) en portefeuille`, done: info.sectors >= 3 },
  ];

  const badges = [
    { name: 'Premier pas', desc: 'Clôturer une première opération', got: portfolio.trades.length >= 1 },
    { name: 'Habitué', desc: '10 opérations clôturées', got: portfolio.trades.length >= 10 },
    { name: 'Dans le vert', desc: 'Résultat total des opérations positif', got: portfolio.trades.length > 0 && info.realized > 0 },
    { name: 'Série de 3', desc: '3 gains d’affilée', got: info.best >= 3 },
    { name: 'Gros coup', desc: 'Une opération à plus de 500 €', got: info.bestTrade >= 500 },
    { name: 'À découvert', desc: 'Avoir clôturé une vente à découvert', got: portfolio.trades.some((t) => t.direction === 'SHORT') },
    { name: 'Prudent', desc: 'Toutes les positions ouvertes ont un stop-loss', got: info.protectedAll },
  ];

  return (
    <div className="panel pad">
      <h3>Défis des 7 derniers jours</h3>
      <div className="ex-chal">
        {challenges.map((c) => (
          <div key={c.label} className={`ex-chal-row${c.done ? ' done' : ''}`}>
            <div className="ex-chal-top"><strong>{c.done ? '✓ ' : ''}{c.label}</strong><span className="muted">{c.text}</span></div>
            <div className="ex-bar"><span style={{ width: `${Math.max(0, Math.min(100, (c.value / c.goal) * 100))}%` }} /></div>
          </div>
        ))}
      </div>
      <h3 className="ex-badges-title">Badges ({badges.filter((b) => b.got).length}/{badges.length})</h3>
      <div className="ex-badges">
        {badges.map((b) => (
          <div key={b.name} className={`ex-badge${b.got ? ' got' : ''}`} title={b.desc}>
            <strong>{b.got ? '★ ' : '☆ '}{b.name}</strong>
            <small className="muted">{b.desc}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   ÉTAT DU SYSTÈME (administrateur uniquement)
   --------------------------------------------------------- */

const SESSION_KEY = 'trading-station-session';
function readSession(): { pseudo: string; pin: string } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return raw && typeof raw.pseudo === 'string' ? { pseudo: raw.pseudo, pin: typeof raw.pin === 'string' ? raw.pin : '' } : null;
  } catch {
    return null;
  }
}

type AdminStatus = {
  now: number;
  server: { mode: string; role: string; instance: string; uptime: number; rssMB: number; heapMB: number; load1: number; cpus: number; node: string; accounts: number; dirty: number; storage: string };
  quotes: { ok: boolean; count: number; updatedAt: number; error: string | null; feed: string };
  db: { configured: boolean; ok: boolean; ms: number | null; error: string | null };
  leader: { holder: string; alive: boolean; url: string | null; since: string | null } | null;
  warrenServer: { reachable: boolean; self: boolean; ms: number | null; mode?: string | null; role?: string | null; uptime?: number | null; url?: string; error?: string } | null;
  warren: { version?: string; lastRun?: number | string | null; note: string; backtesting: boolean; equity?: number; positions: number; genomesTested: number };
};

async function fetchStatus(): Promise<AdminStatus> {
  const sess = readSession();
  const res = await fetch('/api/admin/status', {
    signal: AbortSignal.timeout(25_000),
    headers: { Accept: 'application/json', 'X-Pseudo': sess?.pseudo ?? '', 'X-Pin': sess?.pin ?? '' },
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as AdminStatus;
}

/** Vrai seulement si le serveur confirme que le compte connecté est l'administrateur (ADMIN_PSEUDO + PIN). */
export function useIsAdmin(pseudo: string | undefined) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    setAdmin(false);
    if (!pseudo) return;
    fetchStatus().then(() => { if (alive) setAdmin(true); }).catch(() => { if (alive) setAdmin(false); });
    return () => { alive = false; };
  }, [pseudo]);
  return admin;
}

function dur(sec: number | null | undefined) {
  if (sec == null) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

export function StatusPage() {
  const [st, setSt] = useState<AdminStatus | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await fetchStatus();
        if (alive) { setSt(d); setError(''); setAt(Date.now()); }
      } catch (e) {
        if (alive) setError('Impossible de lire l’état (serveur lent ou accès refusé). Nouvel essai automatique…');
      }
    };
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  const Light = ({ ok, warn }: { ok: boolean; warn?: boolean }) => (
    <span className={`ex-light ${ok ? (warn ? 'warn' : 'ok') : 'ko'}`} aria-hidden="true" />
  );
  const quotesAge = st ? Math.round((st.now - st.quotes.updatedAt) / 1000) : 0;

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h1>État du système</h1>
          <p className="page-sub">Réservé à l’administrateur. Mise à jour toutes les 15 secondes{at ? ` · dernière à ${new Date(at).toLocaleTimeString('fr-FR')}` : ''}.</p>
        </div>
      </div>
      {error && <div className="panel pad muted">{error}</div>}
      {!st && !error && <div className="panel pad muted">Chargement…</div>}
      {st && (
        <>
          <div className="ex-status-grid">
            <div className="panel pad">
              <h3><Light ok /> Ce serveur</h3>
              <p className="muted ex-hint">Mode « {st.server.mode} » · rôle {st.server.role}</p>
              <ul className="ex-list">
                <li>Actif depuis <strong>{dur(st.server.uptime)}</strong></li>
                <li>Mémoire : <strong>{st.server.rssMB} Mo</strong> (utilisée {st.server.heapMB} Mo)</li>
                <li>Charge processeur : <strong>{st.server.load1}</strong> sur {st.server.cpus} cœur(s)</li>
                <li>{st.server.accounts} comptes en mémoire · {st.server.dirty} en attente d’enregistrement</li>
                <li>Node {st.server.node}</li>
              </ul>
            </div>

            <div className="panel pad">
              <h3><Light ok={st.db.ok} /> Base de données</h3>
              <ul className="ex-list">
                <li>{st.db.configured ? (st.db.ok ? <>Connectée · réponse en <strong>{st.db.ms} ms</strong></> : <>Erreur : {st.db.error}</>) : 'Non configurée : les données sont perdues au redémarrage.'}</li>
                <li>Stockage : {st.server.storage}</li>
                <li>Serveur Warren (bail) : {st.leader ? <>{st.leader.alive ? 'actif' : 'expiré'} · {st.leader.holder}</> : '—'}</li>
              </ul>
            </div>

            <div className="panel pad">
              <h3><Light ok={Boolean(st.warrenServer?.reachable)} warn={(st.warrenServer?.ms ?? 0) > 3000} /> Serveur de Warren</h3>
              {!st.warrenServer ? <p className="muted ex-hint">Adresse du serveur Warren inconnue (PUBLIC_URL manquant côté Warren ?).</p> : (
                <ul className="ex-list">
                  <li>{st.warrenServer.reachable ? <>Joignable{st.warrenServer.self ? ' (c’est ce serveur)' : <> · réponse en <strong>{st.warrenServer.ms} ms</strong></>}</> : <>Injoignable{st.warrenServer.error ? ` : ${st.warrenServer.error}` : ''}</>}</li>
                  <li>Mode {st.warrenServer.mode ?? '—'} · rôle {st.warrenServer.role ?? '—'}</li>
                  <li>Actif depuis <strong>{dur(st.warrenServer.uptime)}</strong></li>
                  {st.warrenServer.url && <li className="muted">{st.warrenServer.url}</li>}
                </ul>
              )}
            </div>

            <div className="panel pad">
              <h3><Light ok={st.quotes.ok && quotesAge < 180} warn={quotesAge > 60} /> Cours de bourse</h3>
              <ul className="ex-list">
                <li>{st.quotes.count} valeurs en mémoire · flux {st.quotes.feed}</li>
                <li>Dernière mise à jour : il y a <strong>{quotesAge} s</strong></li>
                {st.quotes.error && <li className="down">{st.quotes.error}</li>}
              </ul>
            </div>

            <div className="panel pad">
              <h3><Light ok={Boolean(st.warren.backtesting) || st.warren.positions >= 0} /> Warren</h3>
              <ul className="ex-list">
                <li>Version {st.warren.version ?? '—'} · {st.warren.backtesting ? 'entraînement en cours' : 'en attente'}</li>
                <li>Capital : <strong>{st.warren.equity != null ? eur0.format(st.warren.equity) : '—'}</strong> · {st.warren.positions} position(s)</li>
                <li>{big(st.warren.genomesTested)} combinaisons testées</li>
                {st.warren.note && <li className="muted">{st.warren.note}</li>}
              </ul>
            </div>
          </div>
          <p className="muted ex-hint">Le nombre d’opérations de la base se consulte sur la console du fournisseur (Prisma), pas ici.</p>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------
   BANDEAU « SERVEUR EN VEILLE / INJOIGNABLE »
   --------------------------------------------------------- */

export function ServerBanner() {
  const [down, setDown] = useState(false);
  const fails = useRef(0);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch('/healthz', { signal: AbortSignal.timeout(9000), cache: 'no-store' });
        if (!r.ok) throw new Error('hs');
        fails.current = 0;
        if (alive) setDown(false);
      } catch {
        fails.current += 1;
        if (alive && fails.current >= 2) setDown(true);
      }
    };
    const timer = window.setInterval(() => void check(), 30_000);
    const online = () => void check();
    window.addEventListener('online', online);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener('online', online); };
  }, []);

  if (!down) return null;
  return (
    <div className="ex-banner" role="status">
      Le serveur se réveille ou ne répond pas pour le moment. Ça peut prendre jusqu’à une minute : le site réessaie tout seul.
    </div>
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
  curve?: CurvePoint[];
  stats?: { initial?: number; cash?: number; positionsValue?: number; exposurePct?: number; unrealized?: number; realized?: number; gains?: number; losses?: number };
  closed?: { symbol: string; direction: string; entryUSD: number; exitUSD: number; pnlEUR: number | null; closedAt: number | null }[];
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

          {bot.curve && bot.curve.length >= 2 && (
            <div className="panel pad">
              <WarrenCurve points={bot.curve} />
            </div>
          )}

          <CopySimulation curve={bot.curve} equity={bot.equity} />

          {bot.stats && (
            <div className="panel pad">
              <h3>Bilan du portefeuille</h3>
              <div className="ex-kpis">
                <div><span className="muted">Liquidités</span><strong>{bot.stats.cash != null ? eur0.format(bot.stats.cash) : '—'}</strong></div>
                <div><span className="muted">Investi</span><strong>{bot.stats.positionsValue != null ? eur0.format(bot.stats.positionsValue) : '—'}</strong></div>
                <div><span className="muted">Part investie</span><strong>{bot.stats.exposurePct != null ? `${bot.stats.exposurePct} %` : '—'}</strong></div>
                <div><span className="muted">Gains latents</span><strong className={cls(bot.stats.unrealized ?? 0)}>{bot.stats.unrealized != null ? eur0.format(bot.stats.unrealized) : '—'}</strong></div>
                <div><span className="muted">Gains réalisés</span><strong className={cls(bot.stats.realized ?? 0)}>{bot.stats.realized != null ? eur0.format(bot.stats.realized) : '—'}</strong></div>
                <div><span className="muted">Repli depuis le sommet</span><strong>{bot.drawdown != null ? `${String(bot.drawdown).replace('.', ',')} %` : '—'}</strong></div>
              </div>
            </div>
          )}

          <div className="panel pad">
            <h3>Positions ouvertes</h3>
            {!bot.positions?.length ? <div className="empty">Aucune position : Warren attend une bonne occasion.</div> : (
              <div className="ex-scroll"><table className="table">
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
              </table></div>
            )}
          </div>

          {bot.closed && bot.closed.length > 0 && (
            <div className="panel pad">
              <h3>Dernières opérations clôturées</h3>
              <div className="ex-scroll"><table className="table">
                <thead><tr><th>Valeur</th><th>Sens</th><th className="num">Entrée</th><th className="num">Sortie</th><th className="num">Résultat</th><th className="num">Date</th></tr></thead>
                <tbody>
                  {bot.closed.slice(0, 15).map((c, k) => (
                    <tr key={`${c.symbol}-${c.closedAt}-${k}`}>
                      <td>
                        <button type="button" className="pos-link" onClick={() => onOpen?.(c.symbol)}>
                          <strong>{c.symbol}</strong><span className="pos-name">{NAME_OF.get(c.symbol)}</span>
                        </button>
                      </td>
                      <td>{c.direction === 'SHORT' ? 'Vente' : 'Achat'}</td>
                      <td className="num">{usd2.format(c.entryUSD)}</td>
                      <td className="num">{usd2.format(c.exitUSD)}</td>
                      <td className={`num ${cls(c.pnlEUR ?? 0)}`}>{c.pnlEUR != null ? eur2.format(c.pnlEUR) : '—'}</td>
                      <td className="num">{c.closedAt ? new Date(c.closedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          )}

          <div className="panel pad">
            <div className="ex-row-head">
              <h3>Ses dernières décisions</h3>
              {bot.log && bot.log.length > 0 && (
                <button type="button" className="btn" onClick={() => downloadCsv('journal-warren.csv', [
                  ['Date', 'Valeur', 'Action', 'Raison'],
                  ...(bot.log ?? []).map((l) => [new Date(l.t).toISOString(), l.symbol ?? '', l.action, l.reason ?? '']),
                ])}>Exporter (CSV)</button>
              )}
            </div>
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
   COPIER WARREN (simulation, argent fictif)
   --------------------------------------------------------- */

const COPY_KEY = 'meridian.copy.v1';
const COPY_FEE = 0.1; // frais de performance fictifs : 10 % des gains

function CopySimulation({ curve, equity }: { curve?: CurvePoint[]; equity?: number }) {
  const [amount, setAmount] = useState('1000');
  const [copy, setCopy] = useState<{ amount: number; startE: number; startT: number } | null>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(COPY_KEY) || 'null');
      return raw && raw.amount > 0 && raw.startE > 0 ? raw : null;
    } catch {
      return null;
    }
  });
  const nowE = curve && curve.length ? curve[curve.length - 1].e : equity ?? 0;

  const start = () => {
    const a = Number(amount.replace(',', '.'));
    if (!(a > 0) || !(nowE > 0)) return;
    const next = { amount: Math.min(a, 1_000_000), startE: nowE, startT: Date.now() };
    setCopy(next);
    try { localStorage.setItem(COPY_KEY, JSON.stringify(next)); } catch { /* ignoré */ }
  };
  const stop = () => {
    setCopy(null);
    try { localStorage.removeItem(COPY_KEY); } catch { /* ignoré */ }
  };

  const gross = copy && nowE > 0 ? copy.amount * (nowE / copy.startE) : 0;
  const gain = copy ? gross - copy.amount : 0;
  const fee = gain > 0 ? gain * COPY_FEE : 0;

  return (
    <div className="panel pad">
      <h3>Copier Warren (simulation)</h3>
      <p className="muted ex-hint">
        Imagine que tu confies une somme <strong>fictive</strong> à Warren : on suit son évolution depuis le moment où tu commences. Aucun argent réel n’est utilisé ni accepté sur ce site.
      </p>
      {!copy ? (
        <div className="ex-form">
          <label>
            <span className="muted">Somme fictive (€)</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <button type="button" className="btn btn-primary" onClick={start} disabled={!(nowE > 0)}>Commencer la copie</button>
        </div>
      ) : (
        <>
          <div className="ex-kpis">
            <div><span className="muted">Mise de départ</span><strong>{eur0.format(copy.amount)}</strong></div>
            <div><span className="muted">Valeur actuelle</span><strong>{eur2.format(gross)}</strong></div>
            <div><span className="muted">Gain ou perte</span><strong className={cls(gain)}>{eur2.format(gain)} ({pct(copy.amount > 0 ? (gain / copy.amount) * 100 : 0)})</strong></div>
            <div><span className="muted">Frais de performance fictifs (10 % des gains)</span><strong>{eur2.format(fee)}</strong></div>
            <div><span className="muted">Pour toi, après frais</span><strong className={cls(gain - fee)}>{eur2.format(copy.amount + gain - fee)}</strong></div>
            <div><span className="muted">Depuis le</span><strong>{new Date(copy.startT).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}</strong></div>
          </div>
          <div className="ex-actions">
            <button type="button" className="btn" onClick={stop}>Arrêter la copie</button>
          </div>
        </>
      )}
    </div>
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