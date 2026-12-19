// @ts-nocheck
/* Constructeur de stratégies : on assemble des règles, le backtest se lance tout de suite, avec contrôle anti-sur-ajustement
   (70 % apprentissage / 30 % test jamais vu). Calculs dans strategyEngine.ts. Tout se passe dans ton navigateur. */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createChart, LineSeries } from 'lightweight-charts';
import { ASSETS } from './shared';
import {
  DEFAULT_N, IND_LABEL, NEEDS_N, PRESETS, backtest,
  type Bar, type Cond, type IndKind, type Operand, type Strategy,
} from './strategyEngine';

const KEY = 'meridian.strats.v1';
const OPS = [['>', 'est supérieur à'], ['<', 'est inférieur à'], ['xup', 'croise vers le haut'], ['xdown', 'croise vers le bas']];
const num = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');
const pc = (v: number, d = 1) => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${(v * 100).toFixed(d).replace('.', ',')} %` : '—');
const money = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 0 });

function loadSaved(): { id: string; symbol: string; strategy: Strategy }[] {
  try { const r = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(r) ? r : []; } catch { return []; }
}

function OperandEditor({ o, onChange }: { o: Operand; onChange: (o: Operand) => void }) {
  const kind = 'num' in o ? 'num' : o.ind;
  return (
    <span className="sl-op">
      <select value={kind} onChange={(e) => {
        const k = e.target.value;
        if (k === 'num') onChange({ num: 50 });
        else onChange({ ind: k as IndKind, n: NEEDS_N[k as IndKind] ? DEFAULT_N[k as IndKind] : undefined });
      }}>
        <option value="num">Un nombre</option>
        {(Object.keys(IND_LABEL) as IndKind[]).map((k) => <option key={k} value={k}>{IND_LABEL[k]}</option>)}
      </select>
      {'num' in o && <input type="number" step="any" value={o.num} onChange={(e) => onChange({ num: Number(e.target.value) })} />}
      {'ind' in o && NEEDS_N[o.ind] && <input type="number" min={1} max={400} value={o.n ?? 14} onChange={(e) => onChange({ ...o, n: Math.max(1, Math.min(400, Number(e.target.value) || 1)) })} title="Nombre de jours" />}
    </span>
  );
}

function CondRows({ conds, onChange, join }: { conds: Cond[]; onChange: (c: Cond[]) => void; join: string }) {
  return (
    <div className="sl-conds">
      {conds.map((c, i) => (
        <div key={i} className="sl-cond">
          {i > 0 && <em>{join}</em>}
          <OperandEditor o={c.a} onChange={(a) => onChange(conds.map((x, k) => (k === i ? { ...x, a } : x)))} />
          <select value={c.op} onChange={(e) => onChange(conds.map((x, k) => (k === i ? { ...x, op: e.target.value } : x)))}>
            {OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <OperandEditor o={c.b} onChange={(b) => onChange(conds.map((x, k) => (k === i ? { ...x, b } : x)))} />
          <button className="sl-x" onClick={() => onChange(conds.filter((_, k) => k !== i))} aria-label="Supprimer la condition">✕</button>
        </div>
      ))}
      <button className="sl-add" onClick={() => onChange([...conds, { a: { ind: 'rsi', n: 14 }, op: '<', b: { num: 30 } }])}>+ Ajouter une condition</button>
    </div>
  );
}

function EquityChart({ times, equity, hold, splitIdx }: { times: number[]; equity: number[]; hold: number[]; splitIdx: number }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = box.current!;
    const chart = createChart(el, {
      width: el.clientWidth, height: 300,
      layout: { background: { color: 'transparent' }, textColor: '#9fb0cc' },
      grid: { vertLines: { color: 'rgba(255,255,255,.04)' }, horzLines: { color: 'rgba(255,255,255,.05)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,.1)' }, timeScale: { borderColor: 'rgba(255,255,255,.1)' },
    });
    const mk = (arr: number[], color: string) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false });
      const seen = new Set<number>();
      s.setData(times.map((t, i) => ({ time: t, value: arr[i] })).filter((p) => Number.isFinite(p.value) && !seen.has(p.time) && (seen.add(p.time), true)));
      return s;
    };
    mk(hold, '#7dd3fc');
    const strat = mk(equity, '#ffd36e');
    // ligne verticale simulée : séparation apprentissage / test
    if (times[splitIdx]) {
      const mid = chart.addSeries(LineSeries, { color: 'rgba(255,255,255,.35)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      const lo = Math.min(...equity.filter(Number.isFinite), ...hold.filter(Number.isFinite)), hi = Math.max(...equity.filter(Number.isFinite), ...hold.filter(Number.isFinite));
      mid.setData([{ time: times[splitIdx], value: lo }, { time: times[splitIdx] + 1, value: hi }]);
    }
    chart.timeScale().fitContent();
    void strat;
    const ro = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth }));
    ro.observe(el);
    return () => { ro.disconnect(); chart.remove(); };
  }, [times, equity, hold, splitIdx]);
  return <div ref={box} className="ac-chart" />;
}


/* ---------------- Arène ---------------- */
const OPNAME: Record<string, string> = { '>': '>', '<': '<', xup: 'croise ↗', xdown: 'croise ↘' };
function opnd(o: any) { return 'num' in o ? String(o.num) : `${(IND_LABEL as any)[o.ind]?.split(' (')[0] ?? o.ind}${NEEDS_N[o.ind as IndKind] ? ` ${o.n}` : ''}`; }
function describe(st: Strategy) {
  const c = (l: Cond[], j: string) => l.map((x) => `${opnd(x.a)} ${OPNAME[x.op]} ${opnd(x.b)}`).join(` ${j} `) || '—';
  return `${st.side === 'long' ? 'Achat' : 'Short'} si ${c(st.entry, 'ET')}. Sortie si ${c(st.exit, 'OU')}.${st.stop.kind !== 'none' ? ` Stop ${st.stop.v}${st.stop.kind === 'atr' ? ' ATR' : ' %'}.` : ''}${st.target.kind !== 'none' ? ` Objectif ${st.target.v}${st.target.kind === 'r' ? ' R' : ' %'}.` : ''}${st.maxDays ? ` Max ${st.maxDays} j.` : ''}`;
}
function sessionHeaders(): Record<string, string> | null {
  try { const s = JSON.parse(localStorage.getItem('trading-station-session') || 'null'); return s?.pseudo ? { 'X-Pseudo': s.pseudo, 'X-Pin': s.pin ?? '' } : null; } catch { return null; }
}

function Arena({ strat, onLoad }: { strat: Strategy; onLoad: (s: Strategy) => void }) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(strat.name);
  const [open, setOpen] = useState<string | null>(null);
  const [warren, setWarren] = useState<any>(null);
  const me = useMemo(() => { try { return JSON.parse(localStorage.getItem('trading-station-session') || 'null')?.pseudo ?? null; } catch { return null; } }, []);
  useEffect(() => { setName(strat.name); }, [strat.name]);

  const load = () => fetch('/api/arena', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((d) => { setData(d); setErr(''); })
    .catch((e) => setErr(`Arène indisponible (${e.message}). Le serveur se réveille peut-être : réessaie dans une minute.`));
  useEffect(() => { void load(); fetch('/api/bot').then((r) => r.json()).then(setWarren).catch(() => {}); }, []);

  const publish = async () => {
    const h = sessionHeaders();
    if (!h) { setMsg('Connecte-toi à ton compte pour publier.'); return; }
    setBusy(true); setMsg('Le serveur rejoue ta stratégie sur 8 valeurs…');
    try {
      const r = await fetch('/api/arena/publish', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ name, strategy: strat }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setMsg(`Publiée ! Score de robustesse : ${d.score}/100.`);
      await load();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    const h = sessionHeaders(); if (!h) return;
    const r = await fetch(`/api/arena/${id}`, { method: 'DELETE', headers: h });
    if (r.ok) await load(); else setMsg((await r.json().catch(() => ({}))).error || 'Suppression impossible.');
  };

  const f = (v: any, d = 2) => (v == null ? '—' : num(v, d));
  return (
    <div className="sl-card sl-arena">
      <h4>🏆 L’arène : le classement de robustesse</h4>
      <p className="muted">Le serveur rejoue chaque stratégie publiée sur le même panier de valeurs ({data?.basket?.join(', ') ?? 'SPY, QQQ, AAPL, MSFT, JPM, XOM, JNJ, WMT'}), avec les mêmes frais. On ne classe pas le rendement brut mais la <b>robustesse</b> (score sur 100) : assez de trades, gagnante sur la période de test jamais vue, sur combien de valeurs, pire baisse supportable, et mieux que « acheter et garder » à risque égal. Les chiffres sont calculés par le serveur : impossible de les truquer.</p>

      {warren && (
        <div className="sl-warren">
          <b>Référence : Warren en direct</b> · capital {Math.round(warren.equity ?? 0).toLocaleString('fr-FR')} € ({pc((warren.returnPct ?? 0) / 100)}), baisse actuelle {warren.drawdown ?? 0} %.
          <span className="muted"> Warren trade en temps réel : on ne peut pas le rejouer sur l’historique comme une stratégie du constructeur, donc on ne le classe pas ici.</span>
        </div>
      )}

      <div className="sl-actions">
        <input className="sl-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Nom de ta stratégie" aria-label="Nom de la stratégie" />
        <button className="lab-btn" onClick={publish} disabled={busy || !name.trim()}>{busy ? 'Évaluation…' : 'Publier ma stratégie actuelle'}</button>
      </div>
      {msg && <p className="muted">{msg}</p>}
      {err && <p className="ac-warn">{err}</p>}

      {data && data.entries.length === 0 && <p className="muted">Personne n’a encore publié. Sois le premier.</p>}
      {data && data.entries.length > 0 && (
        <div className="ex-scroll"><table className="sl-table">
          <thead><tr><th>#</th><th>Joueur</th><th>Stratégie</th><th>Robustesse</th><th>Sharpe test</th><th>Gagnante en test</th><th>Trades</th><th></th></tr></thead>
          <tbody>
            {data.entries.map((e: any, i: number) => (
              <Fragment key={e.id}>
                <tr className={e.pseudo === me ? 'sl-me' : ''}>
                  <td>{i + 1}</td><td>{e.pseudo}</td><td>{e.name}</td>
                  <td><b>{e.score}</b>/100</td>
                  <td>{f(e.metrics?.testSharpe)}</td>
                  <td>{e.metrics?.testProfitable ?? '—'}/{e.metrics?.symbols ?? 8}</td>
                  <td>{e.metrics?.trades ?? '—'}</td>
                  <td><button className="sl-link" onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? 'Masquer' : 'Règles'}</button>{e.pseudo === me && <button className="sl-x" onClick={() => remove(e.id)} aria-label="Retirer de l’arène">✕</button>}</td>
                </tr>
                {open === e.id && (
                  <tr><td colSpan={8} className="sl-rules">
                    {describe(e.strategy)}
                    <div><button className="sl-link" onClick={() => onLoad({ ...e.strategy, name: `Copie de ${e.name}`.slice(0, 40) })}>Copier dans mon constructeur</button></div>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table></div>
      )}
      <p className="muted sl-note">Aucun classement ne garantit un rendement futur. Un score élevé signifie « a bien tenu sur des données que la règle n’a pas servi à construire », pas « va gagner demain ».</p>
    </div>
  );
}

export default function StrategyLab() {
  const [symbol, setSymbol] = useState('SPY');
  const [symInput, setSymInput] = useState('SPY');
  const [strat, setStrat] = useState<Strategy>(JSON.parse(JSON.stringify(PRESETS[1])));
  const [capital, setCapital] = useState(10000);
  const [fee, setFee] = useState(5);
  const [slip, setSlip] = useState(5);
  const [bars, setBars] = useState<Bar[] | null>(null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(loadSaved);
  const [io, setIo] = useState('');

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} }, [saved]);

  useEffect(() => {
    let live = true;
    setBars(null); setErr('');
    fetch(`/api/history?symbol=${encodeURIComponent(symbol)}&interval=1day`, { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => {
        if (!live) return;
        const b: Bar[] = (d.candles ?? []).map((c: any) => ({
          time: typeof c.time === 'number' ? c.time : Math.floor(Date.parse(String(c.time).slice(0, 10) + 'T00:00:00Z') / 1000),
          open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +(c.volume ?? 0),
        })).filter((c: Bar) => c.close > 0 && c.open > 0);
        if (b.length < 120) setErr('Pas assez d’historique pour cette valeur.');
        setBars(b);
      })
      .catch((e) => { if (live) setErr(`Historique indisponible (${e.message}). Le serveur est peut-être en train de se réveiller : réessaie dans une minute.`); });
    return () => { live = false; };
  }, [symbol]);

  const result = useMemo(() => {
    if (!bars || bars.length < 120) return null;
    try { return backtest(bars, strat, { capital: Math.max(100, capital || 10000), feeBps: Math.max(0, fee || 0), slipBps: Math.max(0, slip || 0) }); } catch { return null; }
  }, [bars, strat, capital, fee, slip]);

  const set = (patch: Partial<Strategy>) => setStrat((s) => ({ ...s, ...patch }));
  const symOk = (s: string) => ASSETS.some((a: any) => a.symbol === s);

  const save = () => {
    const id = String(Date.now());
    setSaved((l) => [{ id, symbol, strategy: strat }, ...l].slice(0, 30));
  };
  const exportJson = () => setIo(JSON.stringify({ symbol, strategy: strat }, null, 1));
  const importJson = () => {
    try {
      const o = JSON.parse(io);
      if (!o?.strategy?.entry || !Array.isArray(o.strategy.entry)) throw new Error('format');
      setStrat({ ...PRESETS[0], ...o.strategy });
      if (o.symbol && symOk(o.symbol)) { setSymbol(o.symbol); setSymInput(o.symbol); }
    } catch { setErr('Texte de stratégie invalide.'); }
  };

  const times = bars?.map((b) => b.time) ?? [];
  const M = ({ m, label }: any) => (
    <tr><th>{label}</th><td className={m.total >= 0 ? 'pos' : 'neg'}>{pc(m.total)}</td><td>{pc(m.cagr)}</td><td>{num(m.sharpe)}</td><td>{num(m.sortino)}</td><td className="neg">−{num(m.maxDD * 100, 1)} %</td></tr>
  );

  return (
    <section className="sl">
      <header>
        <h2>Constructeur de stratégies</h2>
        <p className="muted">Assemble des règles, vois le backtest tout de suite, puis juge-le honnêtement : la période de test (jamais utilisée pour construire la règle) dit si la stratégie est robuste ou seulement ajustée au passé. Simulation sur données passées : aucun résultat n’est une promesse.</p>
      </header>

      <div className="sl-bar">
        <label>Modèle
          <select value="" onChange={(e) => { if (e.target.value !== '') setStrat(JSON.parse(JSON.stringify(PRESETS[+e.target.value]))); }}>
            <option value="">Choisir un modèle…</option>
            {PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
          </select>
        </label>
        <label>Valeur testée
          <input list="sl-syms" value={symInput} onChange={(e) => { const v = e.target.value.toUpperCase(); setSymInput(v); if (symOk(v)) setSymbol(v); }} />
          <datalist id="sl-syms">{ASSETS.map((a: any) => <option key={a.symbol} value={a.symbol}>{a.name}</option>)}</datalist>
        </label>
        <label>Capital<input type="number" min={100} value={capital} onChange={(e) => setCapital(Number(e.target.value))} /></label>
        <label>Frais (points de base)<input type="number" min={0} value={fee} onChange={(e) => setFee(Number(e.target.value))} /></label>
        <label>Glissement (pb)<input type="number" min={0} value={slip} onChange={(e) => setSlip(Number(e.target.value))} /></label>
      </div>
      {!symOk(symInput) && <p className="ac-warn">« {symInput} » n’est pas dans la liste du site : seules les valeurs listées sont disponibles.</p>}

      <div className="sl-grid">
        <div className="sl-card">
          <h4>1. Quand entrer ?</h4>
          <div className="sl-side">
            <label><input type="radio" checked={strat.side === 'long'} onChange={() => set({ side: 'long' })} /> Acheter (long)</label>
            <label><input type="radio" checked={strat.side === 'short'} onChange={() => set({ side: 'short' })} /> Vendre à découvert (short)</label>
          </div>
          <p className="muted">Toutes les conditions doivent être vraies à la clôture. L’ordre est passé à l’ouverture suivante.</p>
          <CondRows conds={strat.entry} onChange={(entry) => set({ entry })} join="ET" />
        </div>

        <div className="sl-card">
          <h4>2. Quand sortir ?</h4>
          <p className="muted">Dès qu’une seule condition est vraie. Tu peux n’en mettre aucune et ne sortir que par le stop ou l’objectif.</p>
          <CondRows conds={strat.exit} onChange={(exit) => set({ exit })} join="OU" />
          <div className="sl-fields">
            <label>Stop
              <select value={strat.stop.kind} onChange={(e) => set({ stop: { kind: e.target.value, v: e.target.value === 'atr' ? 2 : e.target.value === 'pct' ? 5 : 0 } })}>
                <option value="none">Aucun</option><option value="pct">En % du prix</option><option value="atr">En multiples d’ATR</option>
              </select>
              {strat.stop.kind !== 'none' && <input type="number" min={0.1} step={0.1} value={strat.stop.v} onChange={(e) => set({ stop: { ...strat.stop, v: Number(e.target.value) } })} />}
            </label>
            <label>Objectif
              <select value={strat.target.kind} onChange={(e) => set({ target: { kind: e.target.value, v: e.target.value === 'r' ? 3 : e.target.value === 'pct' ? 10 : 0 } })}>
                <option value="none">Aucun</option><option value="r">En multiples du risque (R)</option><option value="pct">En % du prix</option>
              </select>
              {strat.target.kind !== 'none' && <input type="number" min={0.1} step={0.1} value={strat.target.v} onChange={(e) => set({ target: { ...strat.target, v: Number(e.target.value) } })} />}
            </label>
            <label>Durée max (jours, 0 = illimitée)<input type="number" min={0} value={strat.maxDays} onChange={(e) => set({ maxDays: Math.max(0, Number(e.target.value)) })} /></label>
            <label>Risque par trade (% du capital)<input type="number" min={0.1} max={100} step={0.1} value={strat.riskPct} onChange={(e) => set({ riskPct: Number(e.target.value) })} /></label>
          </div>
          {strat.stop.kind === 'none' && <p className="muted">Sans stop, chaque trade engage presque tout le capital (aucun levier).</p>}
        </div>
      </div>

      {err && <p className="ac-warn">{err}</p>}
      {!bars && !err && <p className="muted">Chargement de l’historique de {symbol}…</p>}

      {result && bars && (
        <div className="sl-result">
          <h3>Résultat sur {symbol} <small className="muted">({bars.length} jours de données, depuis {new Date(bars[0].time * 1000).getFullYear()})</small></h3>

          {result.warnings.length > 0 && (
            <div className="sl-warn">
              <b>À lire avant de te réjouir</b>
              <ul>{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          {result.warnings.length === 0 && <div className="sl-ok">Aucun signal d’alerte automatique. Cela ne prouve rien pour l’avenir : vérifie aussi sur d’autres valeurs.</div>}

          <EquityChart times={times} equity={result.equity} hold={result.hold} splitIdx={result.splitIdx} />
          <div className="ac-legend">
            <span><i style={{ background: '#ffd36e' }} />Ta stratégie ({money(result.equity[result.equity.length - 1])})</span>
            <span><i style={{ background: '#7dd3fc' }} />Acheter et garder ({money(result.hold[result.hold.length - 1])})</span>
            <span>Ligne pointillée : début de la période de test</span>
          </div>

          <div className="ex-scroll"><table className="sl-table">
            <thead><tr><th></th><th>Rendement</th><th>Par an</th><th>Sharpe</th><th>Sortino</th><th>Pire baisse</th></tr></thead>
            <tbody>
              <M m={result.all} label="Toute la période" />
              <M m={result.train} label="Apprentissage (70 %)" />
              <M m={result.test} label="Test jamais vu (30 %)" />
              <M m={result.holdAll} label="Acheter et garder" />
            </tbody>
          </table></div>

          <div className="ac-out">
            <div><span>Trades</span><strong>{result.stats.n}</strong></div>
            <div><span>Taux de réussite</span><strong>{result.stats.n ? `${(result.stats.winRate * 100).toFixed(0)} %` : '—'}</strong></div>
            <div><span>Profit factor</span><strong>{Number.isFinite(result.stats.profitFactor) ? num(result.stats.profitFactor) : '∞'}</strong></div>
            <div><span>Espérance par trade</span><strong>{result.stats.expectancyR != null ? `${num(result.stats.expectancyR)} R` : '—'}</strong></div>
            <div><span>Durée moyenne</span><strong>{num(result.stats.avgDays, 1)} j</strong></div>
            <div><span>Temps investi</span><strong>{(result.exposure * 100).toFixed(0)} %</strong></div>
          </div>

          <details className="sl-trades">
            <summary>Voir les derniers trades ({result.trades.length})</summary>
            <div className="ex-scroll"><table className="sl-table">
              <thead><tr><th>Entrée</th><th>Sortie</th><th>Prix entrée</th><th>Prix sortie</th><th>Résultat</th><th>R</th><th>Motif</th></tr></thead>
              <tbody>
                {result.trades.slice(-40).reverse().map((t, i) => (
                  <tr key={i}>
                    <td>{new Date(bars[t.entryIdx].time * 1000).toLocaleDateString('fr-FR')}</td>
                    <td>{new Date(bars[t.exitIdx].time * 1000).toLocaleDateString('fr-FR')}</td>
                    <td>{t.entry.toFixed(2)}</td><td>{t.exit.toFixed(2)}</td>
                    <td className={t.pnl >= 0 ? 'pos' : 'neg'}>{money(t.pnl)}</td>
                    <td>{t.r != null ? num(t.r) : '—'}</td><td>{t.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </details>

          <p className="muted sl-note">Hypothèses : signal à la clôture, exécution à l’ouverture suivante ; frais et glissement à chaque entrée et sortie ; si le stop et l’objectif sont touchés dans la même bougie, le stop passe en premier ; aucun levier ; dividendes non pris en compte. Les données gratuites remontent à ~2016 seulement, donc les crises plus anciennes ne sont pas incluses.</p>
        </div>
      )}

      <Arena strat={strat} onLoad={(st) => setStrat(st)} />

      <div className="sl-card">
        <h4>Mes stratégies</h4>
        <div className="sl-actions">
          <button className="lab-btn" onClick={save}>💾 Enregistrer celle-ci</button>
          <button className="lab-btn" onClick={exportJson}>Exporter (texte)</button>
          <button className="lab-btn" onClick={importJson} disabled={!io.trim()}>Importer le texte ci-dessous</button>
        </div>
        <textarea className="sl-io" rows={3} value={io} onChange={(e) => setIo(e.target.value)} placeholder="Colle ici une stratégie exportée pour l’importer, ou exporte la tienne pour la partager." />
        {saved.length === 0 ? <p className="muted">Aucune stratégie enregistrée. Elles restent dans ce navigateur.</p> : (
          <ul className="sl-saved">
            {saved.map((s) => (
              <li key={s.id}>
                <button onClick={() => { setStrat(s.strategy); setSymbol(s.symbol); setSymInput(s.symbol); }}><b>{s.strategy.name}</b> · {s.symbol} · {s.strategy.side === 'long' ? 'long' : 'short'}</button>
                <button className="sl-x" onClick={() => setSaved((l) => l.filter((x) => x.id !== s.id))} aria-label="Supprimer">✕</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
