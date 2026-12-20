// @ts-nocheck
/* Screener : filtre toutes les valeurs sur le prix, la variation, le volume, le secteur,
   puis analyse technique (RSI, moyennes mobiles, plus haut 52 semaines) sur les résultats. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSETS } from './shared';
import { history, snapshots, chg, dollarVol, isStock, rsiLast, smaLast, retN, pool, pct, money } from './proData';

type Row = { symbol: string; name: string; sector: string; price: number; ch: number; dv: number; tech?: { rsi: number | null; vs50: number | null; vs200: number | null; fromHigh: number | null; m1: number | null; y1: number | null; volx: number | null } };
const PRESETS: [string, string, (t: any) => boolean][] = [
  ['rsi30', 'Survendus (RSI < 30)', (t) => t.rsi != null && t.rsi < 30],
  ['rsi70', 'Suracheté (RSI > 70)', (t) => t.rsi != null && t.rsi > 70],
  ['high', 'Près du plus haut 52 sem. (< 3 %)', (t) => t.fromHigh != null && t.fromHigh > -0.03],
  ['up200', 'Au-dessus de la MM 200', (t) => t.vs200 != null && t.vs200 > 0],
  ['dn200', 'Sous la MM 200', (t) => t.vs200 != null && t.vs200 < 0],
  ['vol', 'Volume anormal (> 2× la moyenne)', (t) => t.volx != null && t.volx > 2],
];

export default function Screener({ onOpen }: { onOpen: (symbol: string) => void }) {
  const [snap, setSnap] = useState<any>(null);
  const [err, setErr] = useState('');
  const [sector, setSector] = useState('Tous');
  const [q, setQ] = useState('');
  const [chMin, setChMin] = useState<number | ''>('');
  const [chMax, setChMax] = useState<number | ''>('');
  const [pMin, setPMin] = useState<number | ''>('');
  const [pMax, setPMax] = useState<number | ''>('');
  const [dvMin, setDvMin] = useState<number>(20);
  const [sort, setSort] = useState<'ch' | 'dv' | 'price' | 'rsi'>('dv');
  const [stocksOnly, setStocksOnly] = useState(true);
  const [techRows, setTechRows] = useState<Record<string, Row['tech']>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [preset, setPreset] = useState<string | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    let live = true;
    snapshots(ASSETS.map((a: any) => a.symbol)).then((s) => live && setSnap(s)).catch(() => live && setErr('Cours indisponibles pour le moment (le serveur se réveille peut-être). Réessaie dans une minute.'));
    return () => { live = false; stop.current = true; };
  }, []);

  const sectors = useMemo(() => ['Tous', ...[...new Set(ASSETS.map((a: any) => a.sector))].sort()], []);
  const base: Row[] = useMemo(() => {
    if (!snap) return [];
    const needle = q.trim().toLowerCase();
    return ASSETS.filter((a: any) => (!stocksOnly || isStock(a)) && (sector === 'Tous' || a.sector === sector) && (!needle || a.symbol.toLowerCase().includes(needle) || a.name.toLowerCase().includes(needle)))
      .map((a: any) => ({ symbol: a.symbol, name: a.name, sector: a.sector, price: snap[a.symbol]?.price, ch: chg(snap[a.symbol]), dv: dollarVol(snap[a.symbol]) }))
      .filter((r: any) => r.price && r.ch != null && r.dv >= dvMin * 1e6
        && (chMin === '' || r.ch * 100 >= chMin) && (chMax === '' || r.ch * 100 <= chMax)
        && (pMin === '' || r.price >= pMin) && (pMax === '' || r.price <= pMax));
  }, [snap, sector, q, chMin, chMax, pMin, pMax, dvMin, stocksOnly]);

  const rows = useMemo(() => {
    let r = base.map((x) => ({ ...x, tech: techRows[x.symbol] }));
    const p = PRESETS.find((x) => x[0] === preset);
    if (p) r = r.filter((x) => x.tech && p[2](x.tech));
    const key: any = { ch: (x: any) => x.ch, dv: (x: any) => x.dv, price: (x: any) => x.price, rsi: (x: any) => x.tech?.rsi ?? -1 }[sort];
    return r.sort((a, b) => key(b) - key(a));
  }, [base, techRows, preset, sort]);

  const analyse = async () => {
    stop.current = false; setBusy(true); setProgress(0);
    const todo = [...base].sort((a, b) => b.dv - a.dv).slice(0, 60).filter((x) => !techRows[x.symbol]);
    let done = 0;
    await pool(todo, 5, async (x) => {
      if (stop.current) return null;
      const bars = await history(x.symbol);
      const c = bars.map((b) => b.c);
      if (c.length < 30) return null;
      const last = c[c.length - 1], hi = Math.max(...c.slice(-252));
      const m50 = smaLast(c, 50), m200 = smaLast(c, 200);
      const v20 = bars.slice(-21, -1).reduce((a, b) => a + b.v, 0) / 20;
      const t = { rsi: rsiLast(c), vs50: m50 ? last / m50 - 1 : null, vs200: m200 ? last / m200 - 1 : null, fromHigh: last / hi - 1, m1: retN(c, 21), y1: retN(c, 252), volx: v20 > 0 ? (snap[x.symbol]?.volume ?? 0) / v20 : null };
      setTechRows((p) => ({ ...p, [x.symbol]: t }));
      return t;
    }, () => setProgress(++done / Math.max(1, todo.length)));
    setBusy(false);
  };

  const th = (k: any, label: string) => <th className="num" style={{ cursor: 'pointer' }} onClick={() => setSort(k)}>{label}{sort === k ? ' ↓' : ''}</th>;
  const analysed = Object.keys(techRows).length;
  return (
    <section className="tl">
      <header className="tl-head"><div><h2>Screener</h2><p className="muted">Filtre l’univers sur les chiffres du jour, puis lance l’<b>analyse technique</b> sur les 60 valeurs les plus échangées du résultat (RSI, moyennes mobiles, plus haut 52 semaines, volume anormal) et applique un filtre technique.</p></div></header>
      {err && <p className="ac-warn">{err}</p>}
      <div className="sc-filters">
        <label className="f">Recherche<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="symbole ou nom" /></label>
        <label className="f">Secteur<select value={sector} onChange={(e) => setSector(e.target.value)}>{sectors.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="f">Variation min (%)<input type="number" value={chMin} onChange={(e) => setChMin(e.target.value === '' ? '' : Number(e.target.value))} /></label>
        <label className="f">Variation max (%)<input type="number" value={chMax} onChange={(e) => setChMax(e.target.value === '' ? '' : Number(e.target.value))} /></label>
        <label className="f">Prix min ($)<input type="number" value={pMin} onChange={(e) => setPMin(e.target.value === '' ? '' : Number(e.target.value))} /></label>
        <label className="f">Prix max ($)<input type="number" value={pMax} onChange={(e) => setPMax(e.target.value === '' ? '' : Number(e.target.value))} /></label>
        <label className="f">Volume échangé min (M$)<input type="number" value={dvMin} onChange={(e) => setDvMin(Number(e.target.value) || 0)} /></label>
        <label className="f chk"><input type="checkbox" checked={stocksOnly} onChange={(e) => setStocksOnly(e.target.checked)} /> Actions seulement</label>
      </div>
      <div className="sc-tech">
        <button className="lab-btn" disabled={busy || !base.length} onClick={analyse}>{busy ? `Analyse… ${Math.round(progress * 100)} %` : `Analyse technique des ${Math.min(60, base.length)} plus échangées`}</button>
        {analysed > 0 && PRESETS.map(([id, label]) => <button key={id} className={`chip ${preset === id ? 'on' : ''}`} onClick={() => setPreset(preset === id ? null : id)}>{label}</button>)}
        <span className="muted">{rows.length} résultat(s){analysed > 0 ? ` · ${analysed} analysées` : ''}</span>
      </div>
      <div className="table-wrap"><table className="data-table">
        <thead><tr><th>Symbole</th><th>Entreprise</th><th>Secteur</th>{th('price', 'Cours')}{th('ch', 'Jour')}{th('dv', 'Volume $')}{th('rsi', 'RSI')}<th className="num">vs MM50</th><th className="num">vs MM200</th><th className="num">/ plus haut 52s</th><th className="num">1 an</th></tr></thead>
        <tbody>
          {rows.slice(0, 200).map((r: any) => (
            <tr key={r.symbol} onClick={() => onOpen(r.symbol)} style={{ cursor: 'pointer' }}>
              <td><strong>{r.symbol}</strong></td><td>{r.name}</td><td><span className="tag">{r.sector}</span></td>
              <td className="num">{r.price.toFixed(2)}</td><td className={`num ${r.ch >= 0 ? 'up' : 'down'}`}>{pct(r.ch)}</td><td className="num">{money(r.dv)}</td>
              <td className={`num ${r.tech?.rsi != null ? (r.tech.rsi < 30 ? 'up' : r.tech.rsi > 70 ? 'down' : '') : ''}`}>{r.tech?.rsi != null ? r.tech.rsi.toFixed(0) : '—'}</td>
              <td className={`num ${(r.tech?.vs50 ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(r.tech?.vs50, 1)}</td><td className={`num ${(r.tech?.vs200 ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(r.tech?.vs200, 1)}</td>
              <td className="num">{pct(r.tech?.fromHigh, 1)}</td><td className={`num ${(r.tech?.y1 ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(r.tech?.y1, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {!rows.length && snap && <p className="muted">Aucune valeur ne correspond. Assouplis un filtre{preset ? ' ou retire le filtre technique' : ''}.</p>}
      <p className="muted">Les filtres techniques ne portent que sur les valeurs analysées. Un RSI bas ou une cassure n’est pas un conseil d’achat : c’est un point de départ pour regarder le graphique.</p>
    </section>
  );
}