// @ts-nocheck
/* Outils interactifs de l'Académie : intérêts composés, récupération après perte, payoff d'option, valorisation, entraînement à lire un graphique. */
import { useMemo, useState } from 'react';

const num = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
function Field({ label, value, onChange, step = 'any' }: any) {
  return (
    <label className="ac-field">{label}
      <input type="number" step={step} value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
    </label>
  );
}
function mulberry32(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(r: () => number) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

/* ---- intérêts composés ---- */
export function Compound() {
  const [start, setStart] = useState(1000);
  const [monthly, setMonthly] = useState(100);
  const [rate, setRate] = useState(7);
  const [years, setYears] = useState(20);
  const rows = useMemo(() => {
    const out: { y: number; total: number; paid: number }[] = [];
    let v = Number(start) || 0, paid = v;
    const m = Math.pow(1 + (Number(rate) || 0) / 100, 1 / 12) - 1;
    for (let mo = 1; mo <= (Number(years) || 0) * 12; mo++) { v = v * (1 + m) + (Number(monthly) || 0); paid += Number(monthly) || 0; if (mo % 12 === 0) out.push({ y: mo / 12, total: v, paid }); }
    return out;
  }, [start, monthly, rate, years]);
  const last = rows[rows.length - 1];
  const W = 560, H = 160, max = Math.max(1, ...rows.map((r) => r.total));
  const X = (i: number) => 10 + (i / Math.max(1, rows.length - 1)) * (W - 20), Y = (v: number) => H - 12 - (v / max) * (H - 24);
  return (
    <div className="ac-tool">
      <h4>Simulateur : intérêts composés</h4>
      <div className="ac-grid">
        <Field label="Capital de départ" value={start} onChange={setStart} />
        <Field label="Versement mensuel" value={monthly} onChange={setMonthly} />
        <Field label="Rendement annuel (%)" value={rate} onChange={setRate} />
        <Field label="Durée (années)" value={years} onChange={setYears} />
      </div>
      {last && (<>
        <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Évolution du capital">
          <polyline fill="none" stroke="#7c8db3" strokeWidth="2" points={rows.map((r, i) => `${X(i)},${Y(r.paid)}`).join(' ')} />
          <polyline fill="none" stroke="#2fe0a5" strokeWidth="2.5" points={rows.map((r, i) => `${X(i)},${Y(r.total)}`).join(' ')} />
        </svg>
        <div className="ac-out">
          <div><span>Capital final</span><strong className="pos">{num(last.total, 0)}</strong></div>
          <div><span>Argent versé</span><strong>{num(last.paid, 0)}</strong></div>
          <div><span>Gain dû aux intérêts</span><strong className="pos">{num(last.total - last.paid, 0)}</strong></div>
        </div>
      </>)}
      <p className="muted">Courbe verte : capital avec intérêts · grise : argent versé. Un rendement régulier est une hypothèse, pas une promesse : les marchés réels alternent bonnes et mauvaises années.</p>
    </div>
  );
}

/* ---- récupération après une perte ---- */
export function Recovery() {
  const [loss, setLoss] = useState(30);
  const need = loss >= 100 ? Infinity : (1 / (1 - loss / 100) - 1) * 100;
  const table = [10, 20, 30, 40, 50, 70, 90];
  return (
    <div className="ac-tool">
      <h4>Outil : combien faut-il gagner pour récupérer ?</h4>
      <div className="ac-grid"><Field label="Perte subie (%)" value={loss} onChange={setLoss} /></div>
      <div className="ac-out">
        <div><span>Gain nécessaire pour revenir à l’équilibre</span><strong className="neg">{Number.isFinite(need) ? `+${num(need, 1)} %` : 'impossible'}</strong></div>
      </div>
      <div className="ac-bars">
        {table.map((p) => { const n = (1 / (1 - p / 100) - 1) * 100; return (
          <div key={p} className="ac-bar"><span>−{p} %</span><div><i style={{ width: `${Math.min(100, n / 9)}%` }} /></div><b>+{num(n, 0)} %</b></div>
        ); })}
      </div>
      <p className="muted">Les pertes pèsent plus que les gains : −50 % exige +100 %. C’est la raison de la gestion du risque.</p>
    </div>
  );
}

/* ---- payoff d'option ---- */
export function Payoff() {
  const [kind, setKind] = useState<'call' | 'put'>('call');
  const [side, setSide] = useState<'achat' | 'vente'>('achat');
  const [strike, setStrike] = useState(100);
  const [prem, setPrem] = useState(4);
  const pts = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = 0; i <= 60; i++) {
      const s = strike * (0.6 + (i / 60) * 0.8);
      const intr = kind === 'call' ? Math.max(s - strike, 0) : Math.max(strike - s, 0);
      out.push([s, (side === 'achat' ? 1 : -1) * (intr - prem)]);
    }
    return out;
  }, [kind, side, strike, prem]);
  const W = 560, H = 180, ys = pts.map((p) => p[1]), mn = Math.min(...ys, -prem * 2), mx = Math.max(...ys, prem * 2);
  const X = (i: number) => 10 + (i / 60) * (W - 20), Y = (v: number) => 10 + (1 - (v - mn) / (mx - mn || 1)) * (H - 20);
  const be = kind === 'call' ? strike + prem : strike - prem;
  const maxLoss = side === 'achat' ? prem : kind === 'put' ? strike - prem : Infinity;
  return (
    <div className="ac-tool">
      <h4>Simulateur : gain et perte d’une option à l’échéance</h4>
      <div className="ac-grid">
        <label className="ac-field">Type<select value={kind} onChange={(e) => setKind(e.target.value as any)}><option value="call">Call</option><option value="put">Put</option></select></label>
        <label className="ac-field">Position<select value={side} onChange={(e) => setSide(e.target.value as any)}><option value="achat">Achat</option><option value="vente">Vente</option></select></label>
        <Field label="Strike" value={strike} onChange={setStrike} />
        <Field label="Prime (par action)" value={prem} onChange={setPrem} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Courbe de gain et perte">
        <line x1="10" x2={W - 10} y1={Y(0)} y2={Y(0)} stroke="#566" strokeDasharray="4 4" />
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2.6" points={pts.map((p, i) => `${X(i)},${Y(p[1])}`).join(' ')} />
      </svg>
      <div className="ac-out">
        <div><span>Point mort</span><strong>{num(be)}</strong></div>
        <div><span>Perte maximale (par action)</span><strong className="neg">{Number.isFinite(maxLoss) ? num(maxLoss) : 'illimitée'}</strong></div>
        <div><span>Par contrat (100 actions)</span><strong className="neg">{Number.isFinite(maxLoss) ? num(maxLoss * 100, 0) : 'illimitée'}</strong></div>
      </div>
      <p className="muted">Axe horizontal : cours à l’échéance (60 % à 140 % du strike). Teste la vente d’un call : le gain est plafonné, la perte ne l’est pas.</p>
    </div>
  );
}

/* ---- valorisation ---- */
export function Valuation() {
  const [price, setPrice] = useState(60);
  const [eps, setEps] = useState(3);
  const [growth, setGrowth] = useState(10);
  const [fairPer, setFairPer] = useState(18);
  const per = eps ? price / eps : NaN;
  const eps5 = eps * Math.pow(1 + growth / 100, 5);
  const target = eps5 * fairPer;
  const ret = ((target / price) ** (1 / 5) - 1) * 100;
  return (
    <div className="ac-tool">
      <h4>Calculateur : PER et scénario à 5 ans</h4>
      <div className="ac-grid">
        <Field label="Prix de l’action" value={price} onChange={setPrice} />
        <Field label="Bénéfice par action (BPA)" value={eps} onChange={setEps} />
        <Field label="Croissance du BPA (%/an)" value={growth} onChange={setGrowth} />
        <Field label="PER « raisonnable » dans 5 ans" value={fairPer} onChange={setFairPer} />
      </div>
      <div className="ac-out">
        <div><span>PER actuel</span><strong>{num(per, 1)}</strong></div>
        <div><span>BPA dans 5 ans</span><strong>{num(eps5)}</strong></div>
        <div><span>Prix théorique dans 5 ans</span><strong>{num(target)}</strong></div>
        <div><span>Rendement annuel implicite</span><strong className={ret >= 0 ? 'pos' : 'neg'}>{ret >= 0 ? '+' : ''}{num(ret, 1)} %</strong></div>
      </div>
      <p className="muted">Ce n’est pas une prévision : change les hypothèses et vois à quel point le résultat dépend d’elles (une croissance de 10 % ou de 5 % change tout).</p>
    </div>
  );
}

/* ---- entraînement : reconnaître le régime d'un graphique ---- */
type Regime = 'haussier' | 'baissier' | 'range' | 'volatil';
const REGIMES: Regime[] = ['haussier', 'baissier', 'range', 'volatil'];
const WHY: Record<Regime, string> = {
  haussier: 'Sommets et creux de plus en plus hauts : tendance haussière.',
  baissier: 'Sommets et creux de plus en plus bas : tendance baissière.',
  range: 'Le prix oscille entre un plafond et un plancher sans direction : un range.',
  volatil: 'Grands écarts dans les deux sens sans direction nette : volatilité élevée.',
};
function genSeries(seed: number, regime: Regime) {
  const r = mulberry32(seed);
  const drift = regime === 'haussier' ? 0.006 : regime === 'baissier' ? -0.006 : 0;
  const vol = regime === 'volatil' ? 0.028 : regime === 'range' ? 0.012 : 0.011;
  let p = 100; const c: { o: number; h: number; l: number; c: number }[] = [];
  for (let i = 0; i < 50; i++) {
    const o = p;
    const pull = regime === 'range' ? -0.1 * Math.log(p / 100) : 0;
    const ret = drift + pull + vol * gauss(r);
    const cl = o * (1 + ret);
    c.push({ o, c: cl, h: Math.max(o, cl) * (1 + Math.abs(gauss(r)) * vol * 0.4), l: Math.min(o, cl) * (1 - Math.abs(gauss(r)) * vol * 0.4) });
    p = cl;
  }
  return c;
}
export function PatternTrainer() {
  const [n, setN] = useState(1);
  const [stats, setStats] = useState({ ok: 0, total: 0 });
  const [pick, setPick] = useState<Regime | null>(null);
  const regime = REGIMES[Math.floor(mulberry32(n * 7919)() * 4)];
  const data = useMemo(() => genSeries(n * 104729, regime), [n]);
  const W = 560, H = 190, lo = Math.min(...data.map((d) => d.l)), hi = Math.max(...data.map((d) => d.h));
  const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - 16), bw = (W - 20) / data.length;
  const answer = (g: Regime) => { if (pick) return; setPick(g); setStats((s) => ({ ok: s.ok + (g === regime ? 1 : 0), total: s.total + 1 })); };
  return (
    <div className="ac-tool">
      <h4>Entraînement : quel est le régime de ce marché ?</h4>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Graphique en chandeliers généré aléatoirement">
        {data.map((d, i) => { const x = 10 + i * bw + bw / 2, up = d.c >= d.o, col = up ? '#2fbf94' : '#ff6b81'; return (
          <g key={i}><line x1={x} x2={x} y1={Y(d.h)} y2={Y(d.l)} stroke={col} /><rect x={x - bw * 0.32} width={bw * 0.64} y={Y(Math.max(d.o, d.c))} height={Math.max(1, Math.abs(Y(d.o) - Y(d.c)))} fill={col} /></g>
        ); })}
      </svg>
      <div className="ac-choices">
        {REGIMES.map((g) => <button key={g} className={`lab-btn ${pick ? (g === regime ? 'ok' : g === pick ? 'ko' : '') : ''}`} onClick={() => answer(g)}>{g}</button>)}
      </div>
      {pick && <p className={pick === regime ? 'pos' : 'neg'}>{pick === regime ? 'Bien vu. ' : `Non, c’était « ${regime} ». `}{WHY[regime]}</p>}
      <div className="ac-actions"><span className="muted">Score : {stats.ok} / {stats.total}</span><button className="lab-btn" onClick={() => { setN((x) => x + 1); setPick(null); }}>Graphique suivant →</button></div>
      <p className="muted">Les séries sont simulées par le code (pas des données réelles) : elles servent à entraîner l’œil, comme des gammes.</p>
    </div>
  );
}

/* ---- publication de résultats ---- */
export function Earnings() {
  const [epsC, setEpsC] = useState(1.0);
  const [epsA, setEpsA] = useState(1.1);
  const [revC, setRevC] = useState(10);
  const [revA, setRevA] = useState(10.2);
  const [guide, setGuide] = useState<'haut' | 'ligne' | 'bas'>('ligne');
  const eps = epsC ? ((epsA - epsC) / Math.abs(epsC)) * 100 : 0;
  const rev = revC ? ((revA - revC) / Math.abs(revC)) * 100 : 0;
  const score = (eps > 2 ? 1 : eps < -2 ? -1 : 0) + (rev > 1 ? 1 : rev < -1 ? -1 : 0) + (guide === 'haut' ? 2 : guide === 'bas' ? -2 : 0);
  const verdict = score >= 3 ? 'Réaction probablement très positive' : score >= 1 ? 'Réaction probablement positive' : score <= -3 ? 'Réaction probablement très négative' : score <= -1 ? 'Réaction probablement négative' : 'Réaction incertaine, souvent faible';
  return (
    <div className="ac-tool">
      <h4>Simulateur : comment le marché lit une publication</h4>
      <div className="ac-grid">
        <Field label="BPA attendu (consensus)" value={epsC} onChange={setEpsC} />
        <Field label="BPA publié" value={epsA} onChange={setEpsA} />
        <Field label="Chiffre d’affaires attendu (Md)" value={revC} onChange={setRevC} />
        <Field label="Chiffre d’affaires publié (Md)" value={revA} onChange={setRevA} />
        <label className="ac-field">Guidance (prévision)<select value={guide} onChange={(e) => setGuide(e.target.value as any)}><option value="haut">Au-dessus des attentes</option><option value="ligne">En ligne</option><option value="bas">En dessous des attentes</option></select></label>
      </div>
      <div className="ac-out">
        <div><span>Surprise sur le BPA</span><strong className={eps >= 0 ? 'pos' : 'neg'}>{eps >= 0 ? '+' : ''}{num(eps, 1)} %</strong></div>
        <div><span>Surprise sur le chiffre d’affaires</span><strong className={rev >= 0 ? 'pos' : 'neg'}>{rev >= 0 ? '+' : ''}{num(rev, 1)} %</strong></div>
        <div><span>Lecture simplifiée</span><strong className={score > 0 ? 'pos' : score < 0 ? 'neg' : ''}>{verdict}</strong></div>
      </div>
      <p className="muted">Règle pédagogique très simplifiée : la guidance pèse double. En réalité, la réaction dépend aussi de ce que le marché avait déjà « intégré » dans le prix, du secteur et du contexte.</p>
    </div>
  );
}