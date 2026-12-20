// @ts-nocheck
/* Heatmap du marché : chaque carré = une valeur, taille = volume échangé en dollars, couleur = variation du jour. */
import { useEffect, useMemo, useState } from 'react';
import { ASSETS } from './shared';
import { snapshots, chg, dollarVol, isStock, pct } from './proData';

type Item = { symbol: string; name: string; sector: string; v: number; ch: number };
type Rect = { x: number; y: number; w: number; h: number };

/** treemap « squarified » : renvoie un rectangle par élément (valeurs triées décroissantes) */
function squarify<T extends { v: number }>(items: T[], box: Rect): (T & Rect)[] {
  const out: (T & Rect)[] = [];
  const total = items.reduce((a, b) => a + b.v, 0) || 1;
  const area = box.w * box.h;
  const scaled = items.map((it) => ({ it, a: (it.v / total) * area }));
  let { x, y, w, h } = box;
  let row: typeof scaled = [];
  const worst = (r: typeof scaled, side: number) => {
    const s = r.reduce((a, b) => a + b.a, 0); const mx = Math.max(...r.map((q) => q.a)), mn = Math.min(...r.map((q) => q.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const flush = () => {
    if (!row.length) return;
    const s = row.reduce((a, b) => a + b.a, 0);
    if (w >= h) { const rw = s / h; let yy = y; row.forEach((q) => { const rh = q.a / rw; out.push({ ...q.it, x, y: yy, w: rw, h: rh }); yy += rh; }); x += rw; w -= rw; }
    else { const rh = s / w; let xx = x; row.forEach((q) => { const rw = q.a / rh; out.push({ ...q.it, x: xx, y, w: rw, h: rh }); xx += rw; }); y += rh; h -= rh; }
    row = [];
  };
  for (const q of scaled) {
    const side = Math.min(w, h);
    if (row.length && worst([...row, q], side) > worst(row, side)) flush();
    row.push(q);
  }
  flush();
  return out;
}

function colorOf(c: number) {
  const k = Math.max(-1, Math.min(1, c / 0.03));
  if (Math.abs(k) < 0.02) return '#2a3350';
  return k > 0 ? `color-mix(in srgb, #1fbf8f ${Math.round(25 + 65 * k)}%, #1b2336)` : `color-mix(in srgb, #f0485b ${Math.round(25 + 65 * -k)}%, #1b2336)`;
}

export default function Heatmap({ onOpen }: { onOpen: (symbol: string) => void }) {
  const [snap, setSnap] = useState<any>(null);
  const [err, setErr] = useState('');
  const [top, setTop] = useState(150);
  const [mode, setMode] = useState<'actions' | 'tout'>('actions');
  const [hover, setHover] = useState<Item | null>(null);

  useEffect(() => {
    let live = true;
    const run = () => snapshots(ASSETS.map((a: any) => a.symbol)).then((s) => { if (live) { setSnap(s); setErr(''); } }).catch(() => live && setErr('Cours indisponibles pour le moment (le serveur se réveille peut-être). Réessaie dans une minute.'));
    void run(); const id = setInterval(run, 90000);
    return () => { live = false; clearInterval(id); };
  }, []);

  const W = 1000, H = 600;
  const layout = useMemo(() => {
    if (!snap) return null;
    let items: Item[] = ASSETS.filter((a: any) => (mode === 'tout' ? true : isStock(a)))
      .map((a: any) => ({ symbol: a.symbol, name: a.name, sector: a.sector, v: dollarVol(snap[a.symbol]), ch: chg(snap[a.symbol]) as number }))
      .filter((x) => x.v > 0 && x.ch != null);
    items = items.sort((a, b) => b.v - a.v).slice(0, top);
    const bySector = new Map<string, Item[]>();
    items.forEach((i) => { if (!bySector.has(i.sector)) bySector.set(i.sector, []); bySector.get(i.sector)!.push(i); });
    const sectors = [...bySector.entries()].map(([name, list]) => ({ name, v: list.reduce((a, b) => a + b.v, 0), list })).sort((a, b) => b.v - a.v);
    const sRects = squarify(sectors, { x: 0, y: 0, w: W, h: H });
    const tiles: (Item & Rect)[] = []; const heads: { name: string; x: number; y: number; w: number }[] = [];
    sRects.forEach((s) => {
      const head = s.w > 70 && s.h > 60 ? 15 : 0;
      heads.push({ name: s.name, x: s.x, y: s.y, w: s.w });
      const inner = { x: s.x + 1, y: s.y + head + 1, w: s.w - 2, h: s.h - head - 2 };
      squarify(s.list.sort((a, b) => b.v - a.v), inner).forEach((t) => tiles.push(t));
    });
    return { tiles, heads };
  }, [snap, top, mode]);

  return (
    <section className="tl">
      <header className="tl-head">
        <div><h2>Heatmap du marché</h2><p className="muted">Chaque carré est une valeur : sa <b>taille</b> dépend du volume échangé en dollars (faute de capitalisation boursière dans nos données), sa <b>couleur</b> de la variation du jour. Clique pour ouvrir le graphique.</p></div>
        <div className="tl-ctrl">
          <label>Valeurs affichées<select value={top} onChange={(e) => setTop(Number(e.target.value))}>{[60, 100, 150, 250, 400].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          <label>Univers<select value={mode} onChange={(e) => setMode(e.target.value as any)}><option value="actions">Actions</option><option value="tout">Actions + ETF + matières</option></select></label>
        </div>
      </header>
      {err && <p className="ac-warn">{err}</p>}
      {!snap && !err && <p className="muted">Chargement des cours…</p>}
      {layout && (
        <>
          <div className="hm" style={{ aspectRatio: `${W} / ${H}` }}>
            {layout.tiles.map((t) => (
              <button key={t.symbol} className="hm-t" onClick={() => onOpen(t.symbol)} onMouseEnter={() => setHover(t)} onMouseLeave={() => setHover(null)}
                style={{ left: `${(t.x / W) * 100}%`, top: `${(t.y / H) * 100}%`, width: `${(t.w / W) * 100}%`, height: `${(t.h / H) * 100}%`, background: colorOf(t.ch) }} title={`${t.name} (${t.symbol}) · ${pct(t.ch)}`}>
                {t.w > 38 && t.h > 26 && <span className="hm-s" style={{ fontSize: Math.max(9, Math.min(20, t.w / 5)) }}>{t.symbol}{t.h > 40 && <small>{pct(t.ch, 1)}</small>}</span>}
              </button>
            ))}
            {layout.heads.map((h) => h.w > 70 && <span key={h.name} className="hm-h" style={{ left: `${(h.x / W) * 100}%`, top: `${(h.y / H) * 100}%`, width: `${(h.w / W) * 100}%` }}>{h.name}</span>)}
          </div>
          <div className="hm-legend"><span>−3 % et moins</span><i /><span>0</span><i className="up" /><span>+3 % et plus</span>
            {hover && <b className="hm-info">{hover.name} ({hover.symbol}) · {pct(hover.ch)} · {hover.sector}</b>}</div>
        </>
      )}
    </section>
  );
}