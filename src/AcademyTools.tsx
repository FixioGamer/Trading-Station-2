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

/* =====================  Finance de marché : outils avancés  ===================== */
const Nn = (x: number) => { // loi normale centrée réduite (approximation d'Abramowitz-Stegun)
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
};
const phi = (x: number) => 0.3989422804014327 * Math.exp((-x * x) / 2);

/* ---- obligation : prix, duration, convexité ---- */
export function BondTool() {
  const [coupon, setCoupon] = useState(4);
  const [y, setY] = useState(4);
  const [years, setYears] = useState(10);
  const [shock, setShock] = useState(100);
  const r = useMemo(() => {
    const c = Number(coupon) || 0, yy = (Number(y) || 0) / 100, n = Math.max(1, Math.round(Number(years) || 1));
    const price = (rate: number) => { let p = 0; for (let t = 1; t <= n; t++) p += c / Math.pow(1 + rate, t); return p + 100 / Math.pow(1 + rate, n); };
    let p = 0, dm = 0, cx = 0;
    for (let t = 1; t <= n; t++) { const cf = c + (t === n ? 100 : 0), pv = cf / Math.pow(1 + yy, t); p += pv; dm += t * pv; cx += t * (t + 1) * pv / Math.pow(1 + yy, 2); }
    const mac = dm / p, mod = mac / (1 + yy), conv = cx / p;
    const dy = (Number(shock) || 0) / 10000;
    const exact = price(yy + dy), approx1 = p * (1 - mod * dy), approx2 = p * (1 - mod * dy + 0.5 * conv * dy * dy);
    const curve: [number, number][] = []; for (let k = -30; k <= 30; k++) { const rr = Math.max(0.0001, yy + k * 0.001); curve.push([rr * 100, price(rr)]); }
    return { p, mac, mod, conv, exact, approx1, approx2, curve, yy };
  }, [coupon, y, years, shock]);
  const W = 560, H = 170, xs = r.curve.map((c) => c[0]), ys = r.curve.map((c) => c[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = (v: number) => 10 + ((v - x0) / (x1 - x0 || 1)) * (W - 20), Y = (v: number) => 10 + (1 - (v - y0) / (y1 - y0 || 1)) * (H - 20);
  return (
    <div className="ac-tool">
      <h4>Simulateur : prix, duration et convexité d’une obligation</h4>
      <div className="ac-grid">
        <Field label="Coupon annuel (% du nominal 100)" value={coupon} onChange={setCoupon} />
        <Field label="Rendement du marché (%)" value={y} onChange={setY} />
        <Field label="Maturité (années)" value={years} onChange={setYears} step={1} />
        <Field label="Choc de taux (points de base)" value={shock} onChange={setShock} step={25} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Prix en fonction du rendement">
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2.6" points={r.curve.map((c) => `${X(c[0])},${Y(c[1])}`).join(' ')} />
        <circle cx={X(r.yy * 100)} cy={Y(r.p)} r="5" fill="#f5a524" />
      </svg>
      <div className="ac-out">
        <div><span>Prix (nominal 100)</span><strong>{num(r.p)}</strong></div>
        <div><span>Duration de Macaulay</span><strong>{num(r.mac)} ans</strong></div>
        <div><span>Duration modifiée</span><strong>{num(r.mod)}</strong></div>
        <div><span>Convexité</span><strong>{num(r.conv, 1)}</strong></div>
      </div>
      <div className="ac-out">
        <div><span>Prix exact après le choc</span><strong>{num(r.exact)}</strong></div>
        <div><span>Estimation par la duration seule</span><strong>{num(r.approx1)}</strong></div>
        <div><span>Avec la convexité</span><strong>{num(r.approx2)}</strong></div>
      </div>
      <p className="muted">Points de repère : un coupon égal au rendement donne un prix de 100. Un choc de +100 pb fait baisser le prix d’environ « duration modifiée % ». Teste un choc de −300 pb ou +300 pb : l’écart entre l’estimation linéaire et le prix exact, c’est la convexité.</p>
    </div>
  );
}

/* ---- option : Black-Scholes et grecques ---- */
export function OptionTool() {
  const [kind, setKind] = useState<'call' | 'put'>('call');
  const [S, setS] = useState(100);
  const [K, setK] = useState(100);
  const [T, setT] = useState(0.5);
  const [sig, setSig] = useState(25);
  const [rf, setRf] = useState(3);
  const g = useMemo(() => {
    const s = Number(S) || 0, k = Number(K) || 0, t = Math.max(Number(T) || 0, 1e-6), v = Math.max((Number(sig) || 0) / 100, 1e-4), r = (Number(rf) || 0) / 100;
    const price = (spot: number, tt: number) => {
      if (tt <= 1e-9) return kind === 'call' ? Math.max(spot - k, 0) : Math.max(k - spot, 0);
      const d1 = (Math.log(spot / k) + (r + v * v / 2) * tt) / (v * Math.sqrt(tt)), d2 = d1 - v * Math.sqrt(tt);
      return kind === 'call' ? spot * Nn(d1) - k * Math.exp(-r * tt) * Nn(d2) : k * Math.exp(-r * tt) * Nn(-d2) - spot * Nn(-d1);
    };
    const d1 = (Math.log(s / k) + (r + v * v / 2) * t) / (v * Math.sqrt(t)), d2 = d1 - v * Math.sqrt(t);
    const p = price(s, t);
    const delta = kind === 'call' ? Nn(d1) : Nn(d1) - 1;
    const gamma = phi(d1) / (s * v * Math.sqrt(t));
    const vega = s * phi(d1) * Math.sqrt(t) / 100;
    const thetaY = kind === 'call' ? -s * phi(d1) * v / (2 * Math.sqrt(t)) - r * k * Math.exp(-r * t) * Nn(d2) : -s * phi(d1) * v / (2 * Math.sqrt(t)) + r * k * Math.exp(-r * t) * Nn(-d2);
    const rho = (kind === 'call' ? k * t * Math.exp(-r * t) * Nn(d2) : -k * t * Math.exp(-r * t) * Nn(-d2)) / 100;
    const pts: { x: number; now: number; exp: number }[] = [];
    for (let i = 0; i <= 60; i++) { const sp = k * (0.6 + (i / 60) * 0.8); pts.push({ x: sp, now: price(sp, t), exp: price(sp, 0) }); }
    return { p, delta, gamma, vega, theta: thetaY / 365, rho, pts, intrinsic: price(s, 0) };
  }, [kind, S, K, T, sig, rf]);
  const W = 560, H = 180, mx = Math.max(...g.pts.map((p) => Math.max(p.now, p.exp)), 1);
  const X = (i: number) => 10 + (i / 60) * (W - 20), Y = (v: number) => 10 + (1 - v / mx) * (H - 20);
  return (
    <div className="ac-tool">
      <h4>Simulateur : prix d’une option (Black-Scholes) et grecques</h4>
      <div className="ac-grid">
        <label className="ac-field">Type<select value={kind} onChange={(e) => setKind(e.target.value as any)}><option value="call">Call</option><option value="put">Put</option></select></label>
        <Field label="Cours de l’action" value={S} onChange={setS} />
        <Field label="Strike" value={K} onChange={setK} />
        <Field label="Durée (années)" value={T} onChange={setT} step={0.05} />
        <Field label="Volatilité implicite (%)" value={sig} onChange={setSig} />
        <Field label="Taux sans risque (%)" value={rf} onChange={setRf} step={0.25} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Valeur de l’option selon le cours">
        <polyline fill="none" stroke="#7280a0" strokeWidth="2" strokeDasharray="5 4" points={g.pts.map((p, i) => `${X(i)},${Y(p.exp)}`).join(' ')} />
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2.6" points={g.pts.map((p, i) => `${X(i)},${Y(p.now)}`).join(' ')} />
      </svg>
      <div className="ac-out">
        <div><span>Prix théorique</span><strong>{num(g.p)}</strong></div>
        <div><span>Valeur intrinsèque</span><strong>{num(g.intrinsic)}</strong></div>
        <div><span>Valeur temps</span><strong>{num(g.p - g.intrinsic)}</strong></div>
      </div>
      <div className="ac-out">
        <div><span>Delta</span><strong>{num(g.delta, 3)}</strong></div>
        <div><span>Gamma</span><strong>{num(g.gamma, 4)}</strong></div>
        <div><span>Vega (par point de vol.)</span><strong>{num(g.vega, 3)}</strong></div>
        <div><span>Thêta (par jour)</span><strong className="neg">{num(g.theta, 3)}</strong></div>
        <div><span>Rho (par 1 % de taux)</span><strong>{num(g.rho, 3)}</strong></div>
      </div>
      <p className="muted">Trait plein : valeur de l’option aujourd’hui. Pointillés : valeur à l’échéance. Essaie de réduire la durée : la courbe se rapproche des pointillés (le thêta ronge la valeur temps). Monte la volatilité : toutes les options renchérissent (vega). Modèle simplifié : sans dividendes, exercice européen.</p>
    </div>
  );
}

/* ---- portefeuille à deux actifs : diversification ---- */
export function PortfolioTool() {
  const [rA, setRA] = useState(9);
  const [vA, setVA] = useState(20);
  const [rB, setRB] = useState(4);
  const [vB, setVB] = useState(7);
  const [rho, setRho] = useState(0.2);
  const [w, setW] = useState(60);
  const [rf, setRf] = useState(2);
  const m = useMemo(() => {
    const a = (Number(rA) || 0) / 100, b = (Number(rB) || 0) / 100, sa = Math.max((Number(vA) || 0) / 100, 1e-4), sb = Math.max((Number(vB) || 0) / 100, 1e-4), c = Math.max(-1, Math.min(1, Number(rho) || 0)), f = (Number(rf) || 0) / 100;
    const at = (wa: number) => { const ret = wa * a + (1 - wa) * b; const vol = Math.sqrt(Math.max(0, wa * wa * sa * sa + (1 - wa) ** 2 * sb * sb + 2 * wa * (1 - wa) * c * sa * sb)); return { ret, vol, sh: vol > 0 ? (ret - f) / vol : 0 }; };
    const curve = Array.from({ length: 101 }, (_, i) => ({ w: i / 100, ...at(i / 100) }));
    const minV = curve.reduce((p, q) => (q.vol < p.vol ? q : p));
    const best = curve.reduce((p, q) => (q.sh > p.sh ? q : p));
    return { cur: at((Number(w) || 0) / 100), curve, minV, best, wavg: ((Number(w) || 0) / 100) * sa + (1 - (Number(w) || 0) / 100) * sb };
  }, [rA, vA, rB, vB, rho, w, rf]);
  const W = 560, H = 200, vs = m.curve.map((c) => c.vol), rs = m.curve.map((c) => c.ret);
  const x0 = Math.min(...vs) * 0.9, x1 = Math.max(...vs) * 1.05, y0 = Math.min(...rs), y1 = Math.max(...rs);
  const X = (v: number) => 20 + ((v - x0) / (x1 - x0 || 1)) * (W - 40), Y = (v: number) => 10 + (1 - (v - y0) / (y1 - y0 || 1)) * (H - 30);
  return (
    <div className="ac-tool">
      <h4>Simulateur : la diversification avec deux actifs</h4>
      <div className="ac-grid">
        <Field label="Actif A : rendement (%)" value={rA} onChange={setRA} />
        <Field label="Actif A : volatilité (%)" value={vA} onChange={setVA} />
        <Field label="Actif B : rendement (%)" value={rB} onChange={setRB} />
        <Field label="Actif B : volatilité (%)" value={vB} onChange={setVB} />
        <Field label="Corrélation (−1 à 1)" value={rho} onChange={setRho} step={0.1} />
        <Field label="Poids de A (%)" value={w} onChange={setW} step={5} />
        <Field label="Taux sans risque (%)" value={rf} onChange={setRf} step={0.25} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Frontière rendement / risque">
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2.6" points={m.curve.map((c) => `${X(c.vol)},${Y(c.ret)}`).join(' ')} />
        <circle cx={X(m.minV.vol)} cy={Y(m.minV.ret)} r="5" fill="#1fbf8f" />
        <circle cx={X(m.best.vol)} cy={Y(m.best.ret)} r="5" fill="#8b7cf6" />
        <circle cx={X(m.cur.vol)} cy={Y(m.cur.ret)} r="6" fill="#f5a524" />
        <text x={W - 10} y={H - 4} textAnchor="end" fontSize="11" fill="#7280a0">risque (volatilité) →</text>
        <text x="12" y="12" fontSize="11" fill="#7280a0">↑ rendement</text>
      </svg>
      <div className="ac-out">
        <div><span>Ton portefeuille : rendement</span><strong>{num(m.cur.ret * 100)} %</strong></div>
        <div><span>Risque réel</span><strong>{num(m.cur.vol * 100)} %</strong></div>
        <div><span>Risque sans diversification</span><strong>{num(m.wavg * 100)} %</strong></div>
        <div><span>Ratio de Sharpe</span><strong>{num(m.cur.sh)}</strong></div>
      </div>
      <div className="ac-out">
        <div><span>Variance minimale (point vert)</span><strong>{num(m.minV.w * 100, 0)} % en A · risque {num(m.minV.vol * 100)} %</strong></div>
        <div><span>Meilleur Sharpe (point violet)</span><strong>{num(m.best.w * 100, 0)} % en A · Sharpe {num(m.best.sh)}</strong></div>
      </div>
      <p className="muted">Point orange : ton mélange. Avec une corrélation de 1, le risque est la simple moyenne des risques (aucun gain de diversification). Descends la corrélation vers 0 puis −0,5 : la courbe se creuse et le risque du mélange passe sous celui de chaque actif. Rendements et risques ici sont des hypothèses à modifier, pas des prévisions.</p>
    </div>
  );
}

/* ---- Value at Risk paramétrique ---- */
export function VarTool() {
  const [val, setVal] = useState(10000);
  const [vol, setVol] = useState(1.2);
  const [conf, setConf] = useState(99);
  const [days, setDays] = useState(10);
  const r = useMemo(() => {
    const z = ({ 90: 1.2816, 95: 1.6449, 97.5: 1.96, 99: 2.3263 } as Record<number, number>)[Number(conf)] ?? 2.3263;
    const s = (Number(vol) || 0) / 100 * Math.sqrt(Math.max(1, Number(days) || 1));
    const v = z * s * (Number(val) || 0);
    const es = (Number(val) || 0) * s * phi(z) / (1 - Number(conf) / 100);
    return { z, v, es, s };
  }, [val, vol, conf, days]);
  return (
    <div className="ac-tool">
      <h4>Simulateur : Value at Risk (VaR) paramétrique</h4>
      <div className="ac-grid">
        <Field label="Valeur du portefeuille ($)" value={val} onChange={setVal} step={1000} />
        <Field label="Volatilité quotidienne (%)" value={vol} onChange={setVol} step={0.1} />
        <label className="ac-field">Niveau de confiance<select value={conf} onChange={(e) => setConf(Number(e.target.value))}><option value={90}>90 %</option><option value={95}>95 %</option><option value={97.5}>97,5 %</option><option value={99}>99 %</option></select></label>
        <Field label="Horizon (jours)" value={days} onChange={setDays} step={1} />
      </div>
      <div className="ac-out">
        <div><span>VaR</span><strong className="neg">{num(r.v, 0)} $</strong></div>
        <div><span>Perte moyenne au-delà (Expected Shortfall)</span><strong className="neg">{num(r.es, 0)} $</strong></div>
        <div><span>VaR en % du portefeuille</span><strong>{num((r.v / (Number(val) || 1)) * 100)} %</strong></div>
      </div>
      <p className="muted">Lecture : « avec {conf} % de confiance, on ne devrait pas perdre plus de {num(r.v, 0)} $ sur {days} jour(s) ». Les {100 - Number(conf)} % restants sont les jours de crise, où la perte peut être bien pire : c’est ce que mesure l’Expected Shortfall. Hypothèse de loi normale : elle sous-estime les krachs (queues épaisses), ce qui est la principale critique de la VaR.</p>
    </div>
  );
}

/* =====================  Finance d'entreprise : outils  ===================== */
/* ---- VAN, TRI, délai de récupération ---- */
export function NpvTool() {
  const [inv, setInv] = useState(1000);
  const [cf, setCf] = useState(300);
  const [g, setG] = useState(0);
  const [years, setYears] = useState(5);
  const [rate, setRate] = useState(8);
  const [resid, setResid] = useState(0);
  const m = useMemo(() => {
    const n = Math.max(1, Math.min(30, Math.round(Number(years) || 1)));
    const flows = [-(Number(inv) || 0)];
    for (let t = 1; t <= n; t++) flows.push((Number(cf) || 0) * Math.pow(1 + (Number(g) || 0) / 100, t - 1) + (t === n ? Number(resid) || 0 : 0));
    const npv = (r: number) => flows.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
    let lo = -0.9, hi = 10, irr: number | null = null;
    if (npv(lo) * npv(hi) < 0) { for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid; } irr = (lo + hi) / 2; }
    let cum = flows[0], pay: number | null = null;
    for (let t = 1; t <= n; t++) { const prev = cum; cum += flows[t]; if (pay === null && cum >= 0) pay = t - 1 + (-prev) / flows[t]; }
    const curve = Array.from({ length: 31 }, (_, i) => ({ r: i / 100, v: npv(i / 100) }));
    return { v: npv((Number(rate) || 0) / 100), irr, pay, curve, flows };
  }, [inv, cf, g, years, rate, resid]);
  const W = 560, H = 160, mn = Math.min(...m.curve.map((c) => c.v)), mx = Math.max(...m.curve.map((c) => c.v));
  const X = (r: number) => 10 + (r / 0.3) * (W - 20), Y = (v: number) => 10 + (1 - (v - mn) / (mx - mn || 1)) * (H - 20);
  return (
    <div className="ac-tool">
      <h4>Simulateur : VAN, TRI et délai de récupération d’un projet</h4>
      <div className="ac-grid">
        <Field label="Investissement initial" value={inv} onChange={setInv} step={100} />
        <Field label="Flux de trésorerie, année 1" value={cf} onChange={setCf} step={50} />
        <Field label="Croissance annuelle des flux (%)" value={g} onChange={setG} />
        <Field label="Durée (années)" value={years} onChange={setYears} step={1} />
        <Field label="Valeur résiduelle (dernière année)" value={resid} onChange={setResid} step={100} />
        <Field label="Taux d’actualisation exigé (%)" value={rate} onChange={setRate} step={0.5} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="VAN selon le taux d’actualisation">
        <line x1="10" x2={W - 10} y1={Y(0)} y2={Y(0)} stroke="#566" strokeDasharray="4 4" />
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2.6" points={m.curve.map((c) => `${X(c.r)},${Y(c.v)}`).join(' ')} />
        {m.irr != null && m.irr >= 0 && m.irr <= 0.3 && <circle cx={X(m.irr)} cy={Y(0)} r="5" fill="#f5a524" />}
      </svg>
      <div className="ac-out">
        <div><span>VAN au taux exigé</span><strong className={m.v >= 0 ? '' : 'neg'}>{num(m.v, 0)}</strong></div>
        <div><span>TRI (point orange)</span><strong>{m.irr != null ? num(m.irr * 100) + ' %' : 'non défini'}</strong></div>
        <div><span>Délai de récupération</span><strong>{m.pay != null ? num(m.pay, 1) + ' ans' : 'jamais'}</strong></div>
      </div>
      <p className="muted">Règle : on accepte un projet si sa VAN est positive, c’est-à-dire si son TRI dépasse le taux exigé. La courbe montre la VAN pour chaque taux d’actualisation : là où elle coupe zéro, c’est le TRI. Monte le taux exigé : la VAN baisse et finit par devenir négative.</p>
    </div>
  );
}

/* ---- DCF : valeur d'une entreprise ---- */
export function DcfTool() {
  const [fcf, setFcf] = useState(100);
  const [g1, setG1] = useState(10);
  const [gt, setGt] = useState(2.5);
  const [wacc, setWacc] = useState(9);
  const [debt, setDebt] = useState(300);
  const [shares, setShares] = useState(100);
  const calc = (w: number, gT: number) => {
    const f0 = Number(fcf) || 0, gg = (Number(g1) || 0) / 100;
    let pv = 0, f = f0;
    const flows: number[] = [];
    for (let t = 1; t <= 5; t++) { f *= 1 + gg; flows.push(f); pv += f / Math.pow(1 + w, t); }
    const tv = w > gT / 100 ? (flows[4] * (1 + gT / 100)) / (w - gT / 100) : NaN;
    const pvTv = tv / Math.pow(1 + w, 5);
    const ev = pv + pvTv, eq = ev - (Number(debt) || 0), ps = eq / Math.max(Number(shares) || 1, 1e-9);
    return { pv, pvTv, ev, eq, ps, share: pvTv / ev, flows };
  };
  const base = useMemo(() => calc((Number(wacc) || 0) / 100, Number(gt) || 0), [fcf, g1, gt, wacc, debt, shares]);
  const grid = useMemo(() => [-1, 0, 1].map((dw) => [-0.5, 0, 0.5].map((dg) => calc(((Number(wacc) || 0) + dw) / 100, (Number(gt) || 0) + dg).ps)), [fcf, g1, gt, wacc, debt, shares]);
  return (
    <div className="ac-tool">
      <h4>Simulateur : valorisation par actualisation des flux (DCF)</h4>
      <div className="ac-grid">
        <Field label="Flux de trésorerie libre actuel (M$)" value={fcf} onChange={setFcf} step={10} />
        <Field label="Croissance des 5 premières années (%)" value={g1} onChange={setG1} />
        <Field label="Croissance à l’infini (%)" value={gt} onChange={setGt} step={0.25} />
        <Field label="Coût du capital, WACC (%)" value={wacc} onChange={setWacc} step={0.5} />
        <Field label="Dette nette (M$)" value={debt} onChange={setDebt} step={50} />
        <Field label="Nombre d’actions (M)" value={shares} onChange={setShares} step={10} />
      </div>
      {Number.isFinite(base.ev) ? (
        <>
          <div className="ac-out">
            <div><span>Valeur des flux 1 à 5</span><strong>{num(base.pv, 0)}</strong></div>
            <div><span>Valeur terminale actualisée</span><strong>{num(base.pvTv, 0)}</strong></div>
            <div><span>Valeur d’entreprise</span><strong>{num(base.ev, 0)}</strong></div>
            <div><span>Valeur des fonds propres</span><strong>{num(base.eq, 0)}</strong></div>
            <div><span>Valeur par action ($)</span><strong>{num(base.ps)}</strong></div>
          </div>
          <p className="muted">La valeur terminale pèse <b>{num(base.share * 100, 0)} %</b> de la valeur d’entreprise : c’est typique, et c’est la zone la plus fragile du modèle.</p>
          <table className="ac-table"><thead><tr><th>Valeur par action</th><th>g −0,5</th><th>g</th><th>g +0,5</th></tr></thead>
            <tbody>{[-1, 0, 1].map((dw, i) => <tr key={dw}><th>WACC {dw > 0 ? '+' : ''}{dw}</th>{grid[i].map((v, j) => <td key={j} style={i === 1 && j === 1 ? { fontWeight: 700 } : undefined}>{Number.isFinite(v) ? num(v) : '—'}</td>)}</tr>)}</tbody></table>
        </>
      ) : <p className="neg">Le WACC doit être supérieur à la croissance à l’infini, sinon la valeur est infinie.</p>}
      <p className="muted">Teste : un changement de 1 point sur le WACC ou de 0,5 point sur la croissance à l’infini déplace fortement le résultat. C’est pourquoi un DCF donne une <b>fourchette</b>, jamais un prix exact. Hypothèses d’exemple, pas des prévisions.</p>
    </div>
  );
}

/* ---- LBO simplifié ---- */
export function LboTool() {
  const [ebitda, setEbitda] = useState(100);
  const [entry, setEntry] = useState(9);
  const [lev, setLev] = useState(5);
  const [rate, setRate] = useState(8);
  const [g, setG] = useState(6);
  const [conv, setConv] = useState(50);
  const [years, setYears] = useState(5);
  const [exit, setExit] = useState(9);
  const r = useMemo(() => {
    const e0 = Number(ebitda) || 0, n = Math.max(1, Math.min(10, Math.round(Number(years) || 1)));
    const ev0 = e0 * (Number(entry) || 0), d0 = Math.min(e0 * (Number(lev) || 0), ev0), eq0 = ev0 - d0;
    let d = d0, e = e0; const rows: { y: number; ebitda: number; debt: number }[] = [];
    for (let t = 1; t <= n; t++) { e *= 1 + (Number(g) || 0) / 100; const interest = d * (Number(rate) || 0) / 100; const cash = e * (Number(conv) || 0) / 100 - interest; d = Math.max(0, d - cash); rows.push({ y: t, ebitda: e, debt: d }); }
    const evN = e * (Number(exit) || 0), eqN = evN - d;
    const moic = eq0 > 0 ? eqN / eq0 : NaN, irr = moic > 0 ? Math.pow(moic, 1 / n) - 1 : NaN;
    const src = { growth: (e - e0) * (Number(entry) || 0), multiple: e * ((Number(exit) || 0) - (Number(entry) || 0)), debt: d0 - d };
    return { ev0, d0, eq0, evN, d, eqN, moic, irr, rows, src };
  }, [ebitda, entry, lev, rate, g, conv, years, exit]);
  return (
    <div className="ac-tool">
      <h4>Simulateur : rachat avec effet de levier (LBO) simplifié</h4>
      <div className="ac-grid">
        <Field label="EBITDA actuel (M$)" value={ebitda} onChange={setEbitda} step={10} />
        <Field label="Multiple d’achat (× EBITDA)" value={entry} onChange={setEntry} step={0.5} />
        <Field label="Dette (× EBITDA)" value={lev} onChange={setLev} step={0.5} />
        <Field label="Taux d’intérêt de la dette (%)" value={rate} onChange={setRate} step={0.5} />
        <Field label="Croissance annuelle de l’EBITDA (%)" value={g} onChange={setG} />
        <Field label="Part de l’EBITDA convertie en cash avant intérêts (%)" value={conv} onChange={setConv} step={5} />
        <Field label="Durée de détention (années)" value={years} onChange={setYears} step={1} />
        <Field label="Multiple de revente (× EBITDA)" value={exit} onChange={setExit} step={0.5} />
      </div>
      <div className="ac-out">
        <div><span>Prix d’achat (valeur d’entreprise)</span><strong>{num(r.ev0, 0)}</strong></div>
        <div><span>Dette / fonds propres investis</span><strong>{num(r.d0, 0)} / {num(r.eq0, 0)}</strong></div>
        <div><span>À la revente : valeur / dette restante</span><strong>{num(r.evN, 0)} / {num(r.d, 0)}</strong></div>
      </div>
      <div className="ac-out">
        <div><span>Fonds propres à la sortie</span><strong>{num(r.eqN, 0)}</strong></div>
        <div><span>Multiple de capital (MOIC)</span><strong>{Number.isFinite(r.moic) ? num(r.moic) + ' ×' : '—'}</strong></div>
        <div><span>Rendement annuel (TRI)</span><strong className={r.irr < 0 ? 'neg' : ''}>{Number.isFinite(r.irr) ? num(r.irr * 100) + ' %' : '—'}</strong></div>
      </div>
      <p className="muted">D’où vient la création de valeur ? Croissance de l’EBITDA : {num(r.src.growth, 0)} · variation du multiple : {num(r.src.multiple, 0)} · désendettement : {num(r.src.debt, 0)}. Essaie de réduire la dette (levier 2 ×) : le TRI s’effondre. Essaie un multiple de revente plus bas que celui d’achat : le levier amplifie la perte. Modèle simplifié, sans frais ni impôts.</p>
    </div>
  );
}

/* =====================  Macro : outils  ===================== */
/* ---- Règle de Taylor ---- */
export function TaylorTool() {
  const [pi, setPi] = useState(4);
  const [target, setTarget] = useState(2);
  const [gap, setGap] = useState(0);
  const [rstar, setRstar] = useState(1);
  const [actual, setActual] = useState(3);
  const r = useMemo(() => {
    const p = Number(pi) || 0, t = Number(target) || 0, y = Number(gap) || 0, rs = Number(rstar) || 0;
    const rule = rs + p + 0.5 * (p - t) + 0.5 * y;
    return { rule, diff: (Number(actual) || 0) - rule, real: (Number(actual) || 0) - p };
  }, [pi, target, gap, rstar, actual]);
  return (
    <div className="ac-tool">
      <h4>Simulateur : la règle de Taylor (quel taux directeur « devrait » fixer la banque centrale ?)</h4>
      <div className="ac-grid">
        <Field label="Inflation actuelle (%)" value={pi} onChange={setPi} step={0.5} />
        <Field label="Cible d’inflation (%)" value={target} onChange={setTarget} step={0.5} />
        <Field label="Écart de production (% du PIB potentiel)" value={gap} onChange={setGap} step={0.5} />
        <Field label="Taux réel neutre (%)" value={rstar} onChange={setRstar} step={0.25} />
        <Field label="Taux directeur actuel (%)" value={actual} onChange={setActual} step={0.25} />
      </div>
      <div className="ac-out">
        <div><span>Taux suggéré par la règle</span><strong>{num(r.rule)} %</strong></div>
        <div><span>Écart avec le taux actuel</span><strong className={r.diff < 0 ? 'neg' : ''}>{r.diff > 0 ? '+' : ''}{num(r.diff)} pt</strong></div>
        <div><span>Taux directeur réel (nominal − inflation)</span><strong>{num(r.real)} %</strong></div>
      </div>
      <p className="muted">Formule : taux = taux neutre réel + inflation + 0,5 × (inflation − cible) + 0,5 × écart de production. Essaie une inflation de 8 % avec un taux actuel de 1 % : la règle réclame un taux bien plus élevé, ce qui ressemble à 2021-2022, quand la Fed a été jugée « en retard ». C’est un repère de lecture, pas ce que font réellement les banques centrales, qui regardent beaucoup d’autres données.</p>
    </div>
  );
}

/* ---- Change à terme et carry trade ---- */
export function FxTool() {
  const [spot, setSpot] = useState(150);
  const [ri, setRi] = useState(5);
  const [rf, setRf] = useState(0.5);
  const [months, setMonths] = useState(12);
  const [move, setMove] = useState(0);
  const m = useMemo(() => {
    const s = Number(spot) || 0, inv = (Number(ri) || 0) / 100, fund = (Number(rf) || 0) / 100, t = (Number(months) || 0) / 12;
    const fwd = s * (1 + fund * t) / (1 + inv * t);
    const carry = (inv - fund) * t * 100;
    return { fwd, carry, total: carry + (Number(move) || 0), disc: (fwd / s - 1) * 100 };
  }, [spot, ri, rf, months, move]);
  return (
    <div className="ac-tool">
      <h4>Simulateur : change à terme et carry trade</h4>
      <p className="muted">Exemple type : tu empruntes du yen (taux très bas) pour placer des dollars (taux élevé). Le cours est exprimé en <b>yen pour 1 dollar</b>.</p>
      <div className="ac-grid">
        <Field label="Cours au comptant (unités de devise de financement pour 1 de placement)" value={spot} onChange={setSpot} step={1} />
        <Field label="Taux de la devise de placement (%)" value={ri} onChange={setRi} step={0.25} />
        <Field label="Taux de la devise de financement (%)" value={rf} onChange={setRf} step={0.25} />
        <Field label="Horizon (mois)" value={months} onChange={setMonths} step={1} />
        <Field label="Variation de la devise de placement (%)" value={move} onChange={setMove} step={0.5} />
      </div>
      <div className="ac-out">
        <div><span>Cours à terme théorique</span><strong>{num(m.fwd, 2)}</strong></div>
        <div><span>Écart terme / comptant</span><strong>{num(m.disc)} %</strong></div>
        <div><span>Gain de portage (carry) sur la période</span><strong>{num(m.carry)} %</strong></div>
        <div><span>Résultat total du carry non couvert</span><strong className={m.total < 0 ? 'neg' : ''}>{num(m.total)} %</strong></div>
      </div>
      <p className="muted">La <b>parité des taux couverte</b> dit que le cours à terme compense exactement l’écart de taux : la devise à taux élevé cote <b>à terme moins cher</b> que le comptant, donc aucun gain sans risque si l’on se couvre. Le <b>carry trade</b> consiste à ne pas se couvrir : on encaisse le différentiel de taux tant que le change ne bouge pas… et on perd vite si la devise de placement se déprécie. Mets −8 % dans la dernière case : un an de portage est effacé.</p>
    </div>
  );
}

/* ---- Dynamique de la dette publique ---- */
export function DebtTool() {
  const [d0, setD0] = useState(100);
  const [r, setR] = useState(3);
  const [g, setG] = useState(2);
  const [pb, setPb] = useState(0);
  const [years, setYears] = useState(20);
  const m = useMemo(() => {
    const n = Math.max(1, Math.min(50, Math.round(Number(years) || 1)));
    const out: number[] = [Number(d0) || 0];
    for (let t = 1; t <= n; t++) out.push(out[t - 1] * (1 + (Number(r) || 0) / 100) / (1 + (Number(g) || 0) / 100) - (Number(pb) || 0));
    const stab = ((Number(r) || 0) / 100 - (Number(g) || 0) / 100) / (1 + (Number(g) || 0) / 100) * (Number(d0) || 0);
    return { out, stab };
  }, [d0, r, g, pb, years]);
  const W = 560, H = 160, mn = Math.min(...m.out, 0), mx = Math.max(...m.out, 1);
  const X = (i: number) => 10 + (i / (m.out.length - 1 || 1)) * (W - 20), Y = (v: number) => 10 + (1 - (v - mn) / (mx - mn || 1)) * (H - 20);
  return (
    <div className="ac-tool">
      <h4>Simulateur : la dette publique est-elle soutenable ?</h4>
      <div className="ac-grid">
        <Field label="Dette / PIB initiale (%)" value={d0} onChange={setD0} step={10} />
        <Field label="Taux d’intérêt moyen sur la dette (%)" value={r} onChange={setR} step={0.25} />
        <Field label="Croissance nominale du PIB (%)" value={g} onChange={setG} step={0.25} />
        <Field label="Solde primaire (% du PIB, + = excédent)" value={pb} onChange={setPb} step={0.5} />
        <Field label="Horizon (années)" value={years} onChange={setYears} step={1} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ac-svg" role="img" aria-label="Dette sur PIB dans le temps">
        <line x1="10" x2={W - 10} y1={Y(0)} y2={Y(0)} stroke="#566" strokeDasharray="4 4" />
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2.6" points={m.out.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} />
      </svg>
      <div className="ac-out">
        <div><span>Dette / PIB finale</span><strong className={m.out[m.out.length - 1] > m.out[0] ? 'neg' : ''}>{num(m.out[m.out.length - 1], 0)} %</strong></div>
        <div><span>Solde primaire qui stabilise la dette</span><strong>{num(m.stab)} % du PIB</strong></div>
      </div>
      <p className="muted">Formule : dette/PIB(t+1) = dette/PIB(t) × (1 + r) / (1 + g) − solde primaire. Si <b>r &gt; g</b>, la dette grossit d’elle-même (effet « boule de neige ») sauf excédent primaire suffisant. Si <b>r &lt; g</b>, elle se réduit toute seule. Teste r = 5 %, g = 2 %, solde primaire = 0 : la dette s’emballe. Hypothèses simples, taux et croissance constants.</p>
    </div>
  );
}