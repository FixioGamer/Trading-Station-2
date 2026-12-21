// @ts-nocheck
/* Vue d'ensemble : centre de contrôle. Tout vient de données déjà présentes dans l'app
   (portefeuille virtuel, cours, courbe d'équité, actualités). Rien n'est inventé :
   une rubrique sans données affiche « Données indisponibles ». */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSETS, STARTING_CASH, moneyEUR, positionPnL } from './shared';

const PERIODS = [['1J', 1], ['1S', 7], ['1M', 30], ['3M', 91], ['6M', 182], ['1A', 365], ['5A', 1826], ['Tout', 0]] as const;
const MAJORS = [['SPY', 'S&P 500'], ['QQQ', 'Nasdaq 100'], ['DIA', 'Dow Jones'], ['IWM', 'Russell 2000'], ['GLD', 'Or'], ['TLT', 'Obligations 20 ans+']];
const pc = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')} %`);
const cls = (v: number | null | undefined) => (v == null ? '' : v > 0.0001 ? 'up' : v < -0.0001 ? 'down' : '');
const ms = (t: number) => (t < 1e12 ? t * 1000 : t);
const dayKey = (t: number) => new Date(t).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const agoText = (t: number) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };

function EquityChart({ points, up }: { points: { t: number; v: number }[]; up: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return <div className="db-empty">Pas encore assez d’historique pour tracer la courbe sur cette période.</div>;
  const W = 800, H = 240, P = 8;
  const vs = points.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const t0 = points[0].t, t1 = points[points.length - 1].t, ts = t1 - t0 || 1;
  const X = (t: number) => P + ((t - t0) / ts) * (W - 2 * P);
  const Y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  const step = Math.max(1, Math.floor(points.length / 400));
  const pts = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  const color = up ? 'var(--up, #16A783)' : 'var(--down, #E05260)';
  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const t = t0 + ((e.clientX - r.left) / r.width) * ts;
    let best = 0, d = Infinity;
    pts.forEach((p, i) => { const dd = Math.abs(p.t - t); if (dd < d) { d = dd; best = i; } });
    setHover(best);
  };
  const h = hover != null ? pts[hover] : null;
  return (
    <div className="db-chart">
      <div className="db-tip" aria-live="polite">{h ? <><strong>{moneyEUR(h.v)}</strong> · {new Date(h.t).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' })}</> : <span className="muted">Survole la courbe pour voir la valeur à une date.</span>}</div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onPointerMove={move} onPointerLeave={() => setHover(null)} role="img" aria-label="Évolution de la valeur du portefeuille">
        <path d={`${line}L${X(t1)},${H}L${X(t0)},${H}Z`} fill={color} opacity="0.10" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {h && <><line x1={X(h.t)} x2={X(h.t)} y1="0" y2={H} stroke="var(--muted, #94A3B8)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="3 3" /><circle cx={X(h.t)} cy={Y(h.v)} r="4" fill={color} /></>}
      </svg>
      <div className="db-axis"><span>{moneyEUR(lo)}</span><span>{moneyEUR(hi)}</span></div>
    </div>
  );
}

function Bars({ rows, empty }: { rows: { label: string; value: number }[]; empty: string }) {
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (!total) return <div className="db-empty">{empty}</div>;
  return (
    <ul className="db-bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="db-bl">{r.label}</span>
          <span className="db-bt"><i style={{ width: `${(r.value / total) * 100}%` }} /></span>
          <span className="db-bv">{((r.value / total) * 100).toFixed(0)} %</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard(p: {
  pseudo: string; equity: { t: number; v: number }[]; totalEquity: number; cash: number; exposure: number; unrealized: number;
  positions: any[]; fx: number; quotes: Record<string, any>; favorites: string[]; levels: Record<string, any[]>;
  updatedAt?: number; onOpen: (s: string) => void; goTo: (tab: string) => void;
}) {
  const [period, setPeriod] = useState<number>(30);
  const [news, setNews] = useState<any[] | null>(null);
  useEffect(() => {
    let off = false;
    fetch('/api/news?scope=top&limit=12', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!off) setNews(Array.isArray(j?.items) ? j.items : []); })
      .catch(() => { if (!off) setNews([]); });
    return () => { off = true; };
  }, []);

  const eq = useMemo(() => p.equity.map((x) => ({ t: ms(x.t), v: x.v })).sort((a, b) => a.t - b.t), [p.equity]);
  const shown = useMemo(() => {
    if (!period) return eq;
    const from = Date.now() - period * 864e5;
    const f = eq.filter((x) => x.t >= from);
    return f.length >= 2 ? f : eq.slice(-Math.min(eq.length, 2));
  }, [eq, period]);

  const total = p.totalEquity;
  const gain = total - STARTING_CASH;
  const today = useMemo(() => {
    const k = dayKey(Date.now());
    const before = [...eq].reverse().find((x) => dayKey(x.t) !== k);
    return before ? total - before.v : null;
  }, [eq, total]);
  const periodGain = shown.length >= 2 ? shown[shown.length - 1].v - shown[0].v : null;

  const rows = useMemo(() => p.positions.map((pos) => {
    const asset = ASSETS.find((a) => a.symbol === pos.symbol);
    const value = pos.marginEUR + positionPnL(pos, p.fx);
    return { symbol: pos.symbol, name: pos.name || asset?.name || pos.symbol, sector: asset?.sector || 'Autre', notional: Math.abs(pos.quantity) * pos.lastPriceUSD * p.fx, value, pnl: positionPnL(pos, p.fx), pct: pos.marginEUR ? (positionPnL(pos, p.fx) / pos.marginEUR) * 100 : null };
  }), [p.positions, p.fx]);
  const bySector = useMemo(() => { const m: Record<string, number> = {}; rows.forEach((r) => { m[r.sector] = (m[r.sector] || 0) + r.notional; }); return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value); }, [rows]);
  const byAsset = useMemo(() => [...rows].sort((a, b) => b.notional - a.notional).slice(0, 6).map((r) => ({ label: r.symbol, value: r.notional })), [rows]);
  const allocation = useMemo(() => [{ label: 'Liquidités', value: Math.max(0, p.cash) }, { label: 'Positions (marge)', value: Math.max(0, total - p.cash) }], [p.cash, total]);

  const alerts = Object.entries(p.levels || {}).flatMap(([sym, ls]) => (ls || []).map((l: any) => ({ sym, ...l })));
  const watch = p.favorites.slice(0, 8);
  const fresh = p.updatedAt ? agoText(p.updatedAt) : null;
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

  return (
    <div className="db">
      <header className="db-head">
        <div>
          <h1>Vue d’ensemble</h1>
          <p className="muted">Retrouvez les informations essentielles de vos marchés et de votre portefeuille.</p>
        </div>
        <div className="db-date muted"><span className="db-cap">{date}</span>{fresh ? ` · données ` : ''}<br /><small>Portefeuille virtuel — aucun argent réel</small></div>
      </header>

      <section className="db-kpis" aria-label="Indicateurs du portefeuille">
        <div className="db-kpi db-kpi-main"><span>Valeur totale</span><strong>{moneyEUR(total)}</strong><small className={cls(gain)}>{gain >= 0 ? '+' : ''}{moneyEUR(gain)} depuis le départ ({pc((gain / STARTING_CASH) * 100)})</small></div>
        <div className="db-kpi"><span>Aujourd’hui</span><strong className={cls(today)}>{today == null ? '—' : `${today >= 0 ? '+' : ''}${moneyEUR(today)}`}</strong><small>{today == null ? 'Pas de point d’hier' : pc((today / (total - today)) * 100)}</small></div>
        <div className="db-kpi"><span>Liquidités</span><strong>{moneyEUR(p.cash)}</strong><small>{total ? ((p.cash / total) * 100).toFixed(0) : 0} % du portefeuille</small></div>
        <div className="db-kpi"><span>Positions</span><strong>{p.positions.length}</strong><small className={cls(p.unrealized)}>Latent {p.unrealized >= 0 ? '+' : ''}{moneyEUR(p.unrealized)}</small></div>
        <div className="db-kpi"><span>Exposition</span><strong>{moneyEUR(p.exposure)}</strong><small>{total ? (p.exposure / total).toFixed(2).replace('.', ',') : '0'}× le capital</small></div>
      </section>

      <div className="db-grid">
        <section className="db-card db-wide">
          <div className="db-card-h">
            <h2>Performance</h2>
            <div className="segmented" role="group" aria-label="Période">
              {PERIODS.map(([l, d]) => <button key={l} type="button" className={period === d ? 'on' : ''} aria-pressed={period === d} onClick={() => setPeriod(d)}>{l}</button>)}
            </div>
          </div>
          {periodGain != null && <div className={`db-pg ${cls(periodGain)}`}>{periodGain >= 0 ? '+' : ''}{moneyEUR(periodGain)} sur la période</div>}
          <EquityChart points={shown} up={(periodGain ?? 0) >= 0} />
        </section>

        <section className="db-card">
          <div className="db-card-h"><h2>Marchés</h2><button type="button" className="db-link" onClick={() => p.goTo('marches')}>Tout voir</button></div>
          <table className="db-table"><tbody>
            {MAJORS.map(([s, n]) => { const q = p.quotes[s]; return (
              <tr key={s} onClick={() => p.onOpen(s)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && p.onOpen(s)}>
                <td>{n}<small>{s}</small></td>
                <td className="num">{q ? q.last.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) : '—'}</td>
                <td className={`num ${cls(q?.changePct)}`}>{pc(q?.changePct)}</td>
              </tr>); })}
          </tbody></table>
        </section>

        <section className="db-card">
          <div className="db-card-h"><h2>Liste de surveillance</h2><button type="button" className="db-link" onClick={() => p.goTo('marches')}>Gérer</button></div>
          {watch.length === 0 ? <div className="db-empty">Ajoute des favoris depuis Marchés avec l’étoile.</div> : (
            <table className="db-table"><tbody>
              {watch.map((s) => { const q = p.quotes[s]; const a = ASSETS.find((x) => x.symbol === s); return (
                <tr key={s} onClick={() => p.onOpen(s)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && p.onOpen(s)}>
                  <td>{a?.name ?? s}<small>{s}</small></td>
                  <td className="num">{q ? `${q.last.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $` : '—'}</td>
                  <td className={`num ${cls(q?.changePct)}`}>{pc(q?.changePct)}</td>
                </tr>); })}
            </tbody></table>)}
        </section>

        <section className="db-card">
          <div className="db-card-h"><h2>Répartition</h2></div>
          <h3>Liquidités / positions</h3><Bars rows={allocation} empty="Aucune donnée." />
          <h3>Par secteur</h3><Bars rows={bySector} empty="Aucune position ouverte." />
          <h3>Principales positions</h3><Bars rows={byAsset} empty="Aucune position ouverte." />
          <p className="db-note muted">Zone géographique et devise : données indisponibles (le portefeuille ne suit que des actions et ETF cotés en USD).</p>
        </section>

        <section className="db-card">
          <div className="db-card-h"><h2>Positions</h2><button type="button" className="db-link" onClick={() => p.goTo('portefeuille')}>Détail</button></div>
          {rows.length === 0 ? <div className="db-empty">Aucune position ouverte.</div> : (
            <table className="db-table"><tbody>
              {rows.slice(0, 6).map((r) => (
                <tr key={r.symbol} onClick={() => p.onOpen(r.symbol)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && p.onOpen(r.symbol)}>
                  <td>{r.symbol}<small>{r.name}</small></td>
                  <td className="num">{moneyEUR(r.value)}</td>
                  <td className={`num ${cls(r.pnl)}`}>{r.pnl >= 0 ? '+' : ''}{moneyEUR(r.pnl)}</td>
                </tr>))}
            </tbody></table>)}
        </section>

        <section className="db-card">
          <div className="db-card-h"><h2>Alertes</h2><button type="button" className="db-link" onClick={() => p.goTo('alertes')}>Gérer</button></div>
          {alerts.length === 0 ? <div className="db-empty">Aucun niveau d’alerte posé. Tu peux en ajouter depuis le graphique.</div> : (
            <ul className="db-list">{alerts.slice(0, 6).map((a, i) => {
              const q = p.quotes[a.sym]; const dist = q ? ((a.price - q.last) / q.last) * 100 : null;
              return <li key={i} onClick={() => p.onOpen(a.sym)}><strong>{a.sym}</strong> {String(a.type).toLowerCase()} à {a.price} $<small>{dist == null ? '' : `${pc(dist)} du cours actuel`}</small></li>; })}</ul>)}
        </section>

        <section className="db-card db-wide">
          <div className="db-card-h"><h2>Actualités récentes</h2><button type="button" className="db-link" onClick={() => p.goTo('briefing')}>Briefing</button></div>
          {news === null ? <div className="db-empty">Chargement…</div> : news.length === 0 ? <div className="db-empty">Données indisponibles pour le moment.</div> : (
            <ul className="db-news">{news.slice(0, 6).map((n, i) => (
              <li key={i}>
                <a href={n.url && n.url !== '#' ? n.url : undefined} target="_blank" rel="noopener noreferrer">{n.title}</a>
                <small>{n.source}{n.publishedAt ? ` · ${agoText(new Date(n.publishedAt).getTime())}` : ''}{Array.isArray(n.symbols) && n.symbols.length ? ` · ${n.symbols.slice(0, 3).join(', ')}` : ''}</small>
              </li>))}</ul>)}
        </section>
      </div>
    </div>
  );
}