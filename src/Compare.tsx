// @ts-nocheck
/* Comparateur : plusieurs valeurs superposées en base 100, avec l'indice de référence. */
import { useEffect, useRef, useState } from 'react';
import { createChart, LineSeries } from 'lightweight-charts';
import { ASSETS } from './shared';
import { history, pct } from './proData';

const COLORS = ['#4c8dff', '#1fbf8f', '#f5a524', '#f472b6', '#8b7cf6', '#22d3ee'];
const RANGES: [string, number][] = [['1 mois', 21], ['3 mois', 63], ['6 mois', 126], ['1 an', 252], ['3 ans', 756], ['Tout', 99999]];

export default function Compare({ initial = ['AAPL', 'MSFT', 'SPY'] }: { initial?: string[] }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [syms, setSyms] = useState<string[]>(initial);
  const [range, setRange] = useState(252);
  const [input, setInput] = useState('');
  const [ends, setEnds] = useState<{ s: string; v: number | null }[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let live = true;
    const el = box.current!;
    const chart = createChart(el, { width: el.clientWidth, height: 420, layout: { background: { color: 'transparent' }, textColor: '#8593b3' }, grid: { vertLines: { color: 'rgba(130,150,200,.07)' }, horzLines: { color: 'rgba(130,150,200,.07)' } }, rightPriceScale: { borderColor: '#263049' }, timeScale: { borderColor: '#263049' } });
    const ro = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth })); ro.observe(el);
    (async () => {
      setBusy(true); setErr('');
      const out: { s: string; v: number | null }[] = [];
      for (let i = 0; i < syms.length; i++) {
        try {
          const bars = (await history(syms[i])).slice(-range);
          if (bars.length < 2) { out.push({ s: syms[i], v: null }); continue; }
          if (!live) return;
          const b = bars[0].c;
          const ln = chart.addSeries(LineSeries, { color: COLORS[i % COLORS.length], lineWidth: 2, priceLineVisible: false, title: syms[i] });
          ln.setData(bars.map((x) => ({ time: x.t, value: (x.c / b) * 100 })));
          out.push({ s: syms[i], v: bars[bars.length - 1].c / b - 1 });
        } catch { out.push({ s: syms[i], v: null }); }
      }
      if (!live) return;
      chart.timeScale().fitContent(); setEnds(out); setBusy(false);
      if (out.every((x) => x.v == null)) setErr('Données indisponibles pour le moment (le serveur se réveille peut-être). Réessaie dans une minute.');
    })();
    return () => { live = false; ro.disconnect(); chart.remove(); };
  }, [syms, range]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const s = input.trim().toUpperCase();
    if (!s) return; setInput('');
    if (!ASSETS.some((a: any) => a.symbol === s)) { setErr(`« ${s} » n’est pas dans la liste des valeurs.`); return; }
    if (syms.includes(s) || syms.length >= 6) return;
    setSyms([...syms, s]);
  };
  return (
    <section className="tl">
      <header className="tl-head"><div><h2>Comparateur</h2><p className="muted">Superpose jusqu’à 6 valeurs, toutes ramenées à 100 au début de la période : tu vois tout de suite laquelle a fait mieux, ou moins bien que l’indice (SPY).</p></div>
        <div className="tl-ctrl">{RANGES.map(([l, n]) => <button key={l} className={`chip ${range === n ? 'on' : ''}`} onClick={() => setRange(n)}>{l}</button>)}</div></header>
      <form className="cp-add" onSubmit={add}>
        <input list="cp-list" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ajouter un symbole (ex. NVDA)" aria-label="Ajouter un symbole" />
        <datalist id="cp-list">{ASSETS.map((a: any) => <option key={a.symbol} value={a.symbol}>{a.name}</option>)}</datalist>
        <button className="lab-btn" type="submit" disabled={syms.length >= 6}>Ajouter</button>
        <span className="muted">{syms.length}/6</span>
      </form>
      <div className="cp-legend">{syms.map((s, i) => { const e = ends.find((x) => x.s === s); return (
        <span key={s} className="cp-chip" style={{ borderColor: COLORS[i % COLORS.length] }}><i style={{ background: COLORS[i % COLORS.length] }} />{s}{e?.v != null && <b className={e.v >= 0 ? 'up' : 'down'}> {pct(e.v, 1)}</b>}
          <button aria-label={`Retirer ${s}`} onClick={() => setSyms(syms.filter((x) => x !== s))}>✕</button></span>); })}</div>
      {err && <p className="ac-warn">{err}</p>}
      {busy && <p className="muted">Chargement…</p>}
      <div ref={box} className="cp-chart" />
    </section>
  );
}