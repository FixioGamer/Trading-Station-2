// @ts-nocheck
/* Outils de tracé sur le graphique : tendance (rayon), niveau horizontal, retracement de Fibonacci.
   Les tracés sont enregistrés dans ce navigateur, par valeur et par période. Aucune donnée n'est envoyée au serveur. */
import { useCallback, useEffect, useRef, useState } from 'react';

type Anchor = { time: number; price: number };
type Drawing = { id: string; kind: 'trend' | 'hline' | 'fib'; a: Anchor; b?: Anchor };
type Tool = 'none' | 'trend' | 'hline' | 'fib';

const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_COL = ['#7280a0', '#f5a524', '#fb923c', '#f472b6', '#4c8dff', '#22d3ee', '#7280a0'];
const KEY = (k: string) => `meridian.draw.v1:${k}`;
const px = (p: number) => (Math.abs(p) < 1 ? p.toFixed(4) : p.toFixed(2));

function load(k: string): Drawing[] { try { const v = JSON.parse(localStorage.getItem(KEY(k)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }

export default function Drawings({ chart, series, getBars, storageKey, version }: { chart: any; series: any; getBars: () => any[]; storageKey: string; version: number }) {
  const [list, setList] = useState<Drawing[]>(() => load(storageKey));
  const [tool, setTool] = useState<Tool>('none');
  const [pending, setPending] = useState<Anchor | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [, setTick] = useState(0);
  const box = useRef<HTMLDivElement | null>(null);
  const lastSig = useRef('');

  useEffect(() => { setList(load(storageKey)); setPending(null); setTool('none'); }, [storageKey]);
  useEffect(() => { try { localStorage.setItem(KEY(storageKey), JSON.stringify(list.slice(0, 60))); } catch {} }, [list, storageKey]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setTool('none'); setPending(null); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const toXY = useCallback((a: Anchor) => {
    if (!chart || !series) return null;
    try {
      const x = chart.timeScale().timeToCoordinate(a.time), y = series.priceToCoordinate(a.price);
      return x == null || y == null ? null : { x: x as number, y: y as number };
    } catch { return null; }
  }, [chart, series]);

  /* redessin quand le graphique bouge (défilement, zoom, échelle de prix) */
  useEffect(() => {
    if (!chart || !series) return;
    let raf = 0, live = true;
    const loop = () => {
      if (!live) return;
      const el = box.current;
      let sig = el ? `${el.clientWidth}x${el.clientHeight}` : '';
      const all = pending ? [...list.flatMap((d) => [d.a, d.b]), pending] : list.flatMap((d) => [d.a, d.b]);
      for (const a of all) { if (!a) continue; const p = toXY(a); sig += p ? `|${Math.round(p.x)},${Math.round(p.y)}` : '|n'; }
      if (sig !== lastSig.current) { lastSig.current = sig; setTick((n) => n + 1); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [chart, series, list, pending, toXY, version]);

  const anchorAt = (e: React.MouseEvent): Anchor | null => {
    const el = box.current; const bars = getBars();
    if (!el || !chart || !series || !bars.length) return null;
    const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const lg = chart.timeScale().coordinateToLogical(x);
    const price = series.coordinateToPrice(y);
    if (lg == null || price == null) return null;
    const idx = Math.max(0, Math.min(bars.length - 1, Math.round(lg)));
    return { time: bars[idx].time as number, price: price as number };
  };

  const click = (e: React.MouseEvent) => {
    const a = anchorAt(e); if (!a) return;
    const id = Math.random().toString(36).slice(2, 9);
    if (tool === 'hline') { setList((l) => [...l, { id, kind: 'hline', a }]); setTool('none'); return; }
    if (!pending) { setPending(a); return; }
    if (tool === 'trend' || tool === 'fib') { setList((l) => [...l, { id, kind: tool, a: pending, b: a }]); setPending(null); setTool('none'); }
  };
  const move = (e: React.MouseEvent) => { const el = box.current; if (!el) return; const r = el.getBoundingClientRect(); setCursor({ x: e.clientX - r.left, y: e.clientY - r.top }); };
  const remove = (id: string) => setList((l) => l.filter((d) => d.id !== id));

  const W = box.current?.clientWidth ?? 0, H = box.current?.clientHeight ?? 0;
  const hint = tool === 'none' ? '' : tool === 'hline' ? 'Clique sur le niveau voulu' : !pending ? 'Clique sur le premier point' : 'Clique sur le deuxième point (Échap pour annuler)';

  const del = (x: number, y: number, id: string) => (
    <g style={{ cursor: 'pointer', pointerEvents: 'all' }} onClick={(e) => { e.stopPropagation(); remove(id); }}>
      <circle cx={x} cy={y} r="8" fill="#151b2b" stroke="#7280a0" /><path d={`M${x - 3},${y - 3}L${x + 3},${y + 3}M${x + 3},${y - 3}L${x - 3},${y + 3}`} stroke="#aab4cb" strokeWidth="1.4" />
      <title>Supprimer ce tracé</title>
    </g>
  );

  const shapes: React.ReactNode[] = [];
  list.forEach((d) => {
    const A = toXY(d.a), B = d.b ? toXY(d.b) : null;
    if (d.kind === 'hline') {
      if (!A) return;
      shapes.push(<g key={d.id}><line x1="0" x2={W} y1={A.y} y2={A.y} stroke="#f5a524" strokeWidth="1.3" strokeDasharray="6 4" />
        <rect x={W - 72} y={A.y - 9} width="62" height="18" rx="4" fill="#f5a524" /><text x={W - 41} y={A.y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#0e1320">{px(d.a.price)}</text>{del(W - 86, A.y, d.id)}</g>);
    } else if (d.kind === 'trend' && A && B) {
      let x1 = A.x, y1 = A.y, x2 = B.x, y2 = B.y; if (x2 < x1) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
      const slope = x2 !== x1 ? (y2 - y1) / (x2 - x1) : 0, yEnd = y2 + slope * (W - x2);
      shapes.push(<g key={d.id}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#4c8dff" strokeWidth="2" />
        {x2 < W && <line x1={x2} y1={y2} x2={W} y2={yEnd} stroke="#4c8dff" strokeWidth="1.3" strokeDasharray="6 4" opacity=".75" />}
        <circle cx={A.x} cy={A.y} r="3.5" fill="#4c8dff" /><circle cx={B.x} cy={B.y} r="3.5" fill="#4c8dff" />{del(A.x, A.y - 16, d.id)}</g>);
    } else if (d.kind === 'fib' && A && B) {
      const xl = Math.min(A.x, B.x);
      shapes.push(<g key={d.id}>
        {FIB.map((l, i) => { const price = d.b!.price - (d.b!.price - d.a.price) * l, y = series.priceToCoordinate(price); if (y == null) return null;
          return <g key={l}><line x1={xl} x2={W} y1={y} y2={y} stroke={FIB_COL[i]} strokeWidth="1.2" opacity=".9" />
            <text x={W - 8} y={y - 4} textAnchor="end" fontSize="11" fill={FIB_COL[i]}>{(l * 100).toFixed(l === 0 || l === 1 || l === 0.5 ? 0 : 1)} % · {px(price)}</text></g>; })}
        <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#7280a0" strokeWidth="1" strokeDasharray="3 3" />
        <circle cx={A.x} cy={A.y} r="3.5" fill="#aab4cb" /><circle cx={B.x} cy={B.y} r="3.5" fill="#aab4cb" />{del(xl - 14, Math.min(A.y, B.y), d.id)}</g>);
    }
  });

  /* aperçu pendant le tracé */
  let preview: React.ReactNode = null;
  if (pending && cursor && tool !== 'hline') {
    const P = toXY(pending);
    if (P) preview = <g><circle cx={P.x} cy={P.y} r="4" fill="#4c8dff" /><line x1={P.x} y1={P.y} x2={cursor.x} y2={cursor.y} stroke="#4c8dff" strokeWidth="1.3" strokeDasharray="4 4" /></g>;
  }
  const btn = (t: Tool, label: string, title: string) => (
    <button type="button" className={`dw-btn ${tool === t ? 'on' : ''}`} title={title} onClick={() => { setPending(null); setTool(tool === t ? 'none' : t); }}>{label}</button>
  );

  return (
    <div className="dw-layer" ref={box}>
      <svg width={W} height={H} className="dw-svg" style={{ pointerEvents: tool === 'none' ? 'none' : 'auto', cursor: tool === 'none' ? 'default' : 'crosshair' }} onClick={tool === 'none' ? undefined : click} onMouseMove={tool === 'none' ? undefined : move}>
        {shapes}{preview}
      </svg>
      <div className="dw-bar" role="toolbar" aria-label="Outils de tracé">
        {btn('trend', 'Tendance', 'Droite de tendance (prolongée vers la droite)')}
        {btn('hline', 'Niveau', 'Ligne horizontale (support / résistance)')}
        {btn('fib', 'Fibonacci', 'Retracement de Fibonacci')}
        {list.length > 0 && <button type="button" className="dw-btn" title="Effacer tous les tracés de ce graphique" onClick={() => { if (confirm('Effacer tous les tracés de ce graphique ?')) setList([]); }}>Tout effacer ({list.length})</button>}
        {hint && <span className="dw-hint">{hint}</span>}
      </div>
    </div>
  );
}