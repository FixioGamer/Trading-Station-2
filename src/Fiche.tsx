// @ts-nocheck
/* Fiche entreprise : deux hexagones façon « carte de joueur » (profil financier et profil boursier), avec duel possible entre deux valeurs. */
import { useEffect, useMemo, useState } from 'react';
import { ASSETS } from './shared';
import { getJson, history, annVol, maxDD, retN, smaLast, scale, pct } from './proData';

type Axis = { k: string; label: string; v: number | null; raw: string; how: string };
type Profile = { symbol: string; name: string; sector: string; bourse: Axis[]; finance: Axis[] | null; reason?: string; mcap?: number | null };

const inv = (v: number | null) => (v == null ? null : 100 - v);
const avg = (...x: (number | null)[]) => { const y = x.filter((v) => v != null) as number[]; return y.length ? Math.round(y.reduce((a, b) => a + b, 0) / y.length) : null; };
const f1 = (v: number | null | undefined, s = '') => (v == null ? 'n/d' : `${v.toFixed(1).replace('.', ',')}${s}`);

async function profile(symbol: string): Promise<Profile> {
  const a = ASSETS.find((x: any) => x.symbol === symbol) ?? { name: symbol, sector: '' };
  const [bars, spy, fund] = await Promise.all([history(symbol), history('SPY').catch(() => []), getJson(`/api/fundamentals?symbol=${symbol}`, 20000).catch(() => ({ available: false, reason: 'Serveur injoignable' }))]);
  const c = bars.map((b: any) => b.c);
  const last = c[c.length - 1];
  const r12 = retN(c, 252), s12 = retN(spy.map((b: any) => b.c), 252);
  const m50 = smaLast(c, 50), m200 = smaLast(c, 200);
  const vol = annVol(c.slice(-252));
  const dd = c.length > 30 ? maxDD(c.slice(-252)) : null;
  const dv = bars.slice(-20).reduce((s: number, b: any) => s + b.c * b.v, 0) / Math.max(1, Math.min(20, bars.length));
  const bourse: Axis[] = [
    { k: 'mom', label: 'Momentum', v: scale(r12, -0.3, 0.6), raw: `12 mois : ${pct(r12, 0)}`, how: 'Performance sur 12 mois. 0 = −30 % ou pire, 100 = +60 % ou mieux.' },
    { k: 'tend', label: 'Tendance', v: avg(scale(m200 ? last / m200 - 1 : null, -0.15, 0.25), scale(m50 ? last / m50 - 1 : null, -0.1, 0.15)), raw: `vs MM200 : ${m200 ? pct(last / m200 - 1, 0) : 'n/d'}`, how: 'Position du prix par rapport aux moyennes mobiles 50 et 200 jours.' },
    { k: 'stab', label: 'Stabilité', v: inv(scale(vol, 0.15, 0.6)), raw: `volatilité : ${vol != null ? Math.round(vol * 100) + ' %' : 'n/d'}`, how: 'Inverse de la volatilité annuelle. 100 = très calme (15 %), 0 = très agité (60 % ou plus).' },
    { k: 'res', label: 'Résistance', v: scale(dd, -0.5, 0), raw: `pire baisse 1 an : ${pct(dd, 0)}`, how: 'Plus forte baisse depuis un sommet sur 1 an. 100 = aucune, 0 = −50 % ou pire.' },
    { k: 'rel', label: 'Force relative', v: scale(r12 != null && s12 != null ? r12 - s12 : null, -0.3, 0.3), raw: `vs S&P 500 : ${r12 != null && s12 != null ? pct(r12 - s12, 0) : 'n/d'}`, how: 'Performance 12 mois moins celle du S&P 500 (SPY). 50 = identique à l’indice.' },
    { k: 'liq', label: 'Liquidité', v: scale(dv > 0 ? Math.log10(dv) : null, 6, 10), raw: `${dv >= 1e9 ? (dv / 1e9).toFixed(1) + ' Md$' : Math.round(dv / 1e6) + ' M$'} / jour`, how: 'Volume échangé en dollars par jour. 0 = 1 M$, 100 = 10 Md$ ou plus.' },
  ];
  let finance: Axis[] | null = null;
  if (fund?.available && fund.metrics) {
    const m = fund.metrics;
    finance = [
      { k: 'val', label: 'Valorisation', v: m.pe == null ? null : m.pe <= 0 ? 10 : inv(scale(m.pe, 10, 45)), raw: `PER : ${f1(m.pe)}`, how: 'PER bas = bon marché. 100 = PER ≤ 10, 0 = PER ≥ 45, 10 si l’entreprise perd de l’argent.' },
      { k: 'crois', label: 'Croissance', v: avg(scale(m.revGrowth, -5, 30), scale(m.epsGrowth, -10, 40)), raw: `CA : ${f1(m.revGrowth, ' %')} · BPA : ${f1(m.epsGrowth, ' %')}`, how: 'Croissance du chiffre d’affaires et du bénéfice par action sur un an.' },
      { k: 'renta', label: 'Rentabilité', v: scale(m.netMargin, 0, 30), raw: `marge nette : ${f1(m.netMargin, ' %')}`, how: 'Marge nette. 0 = nulle, 100 = 30 % ou plus (à comparer au secteur).' },
      { k: 'qual', label: 'Qualité', v: scale(m.roe, 0, 30), raw: `ROE : ${f1(m.roe, ' %')}`, how: 'Rentabilité des capitaux propres (ROE). 100 = 30 % ou plus.' },
      { k: 'sol', label: 'Solidité', v: avg(inv(scale(m.debtEquity, 0, 2)), scale(m.currentRatio, 0.8, 2.5)), raw: `dette/capitaux : ${f1(m.debtEquity)} · liquidité : ${f1(m.currentRatio)}`, how: 'Peu de dette et bonne trésorerie à court terme.' },
      { k: 'div', label: 'Dividende', v: scale(m.divYield, 0, 5), raw: `rendement : ${f1(m.divYield, ' %')}`, how: 'Rendement du dividende. 0 = aucun, 100 = 5 % ou plus.' },
    ];
  }
  return { symbol, name: a.name, sector: a.sector, bourse, finance, reason: fund?.reason, mcap: fund?.metrics?.marketCapM ?? null };
}

const overall = (ax: Axis[] | null) => (ax ? avg(...ax.map((x) => x.v)) : null);
const tone = (n: number | null) => (n == null ? 'var(--text-3)' : n >= 70 ? 'var(--up)' : n >= 50 ? 'var(--amber)' : 'var(--down)');

function Hex({ a, b, ca = '#4c8dff', cb = '#f5a524' }: { a: Axis[]; b?: Axis[] | null; ca?: string; cb?: string }) {
  const S = 320, C = S / 2, R = 100, N = a.length;
  const pt = (i: number, v: number) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / N; return [C + Math.cos(ang) * R * (v / 100), C + Math.sin(ang) * R * (v / 100)]; };
  const poly = (ax: Axis[]) => ax.map((x, i) => pt(i, x.v ?? 0).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="fc-hex" role="img" aria-label="Hexagone de profil">
      {[25, 50, 75, 100].map((r) => <polygon key={r} points={a.map((_, i) => pt(i, r).join(',')).join(' ')} fill="none" stroke="var(--border-strong)" strokeWidth={r === 100 ? 1.4 : 0.8} opacity={r === 100 ? 0.9 : 0.55} />)}
      {a.map((_, i) => <line key={i} x1={C} y1={C} x2={pt(i, 100)[0]} y2={pt(i, 100)[1]} stroke="var(--border)" />)}
      <polygon points={poly(a)} fill={ca} fillOpacity="0.28" stroke={ca} strokeWidth="2.4" strokeLinejoin="round" />
      {b && <polygon points={poly(b)} fill={cb} fillOpacity="0.2" stroke={cb} strokeWidth="2.4" strokeLinejoin="round" />}
      {a.map((x, i) => { const [px, py] = pt(i, x.v ?? 0); return <circle key={i} cx={px} cy={py} r="3.4" fill={ca} />; })}
      {a.map((x, i) => {
        const [lx, ly] = pt(i, 128);
        return (
          <g key={x.k} textAnchor="middle">
            <text x={lx} y={ly - 2} fontSize="10.5" fill="var(--text-2)">{x.label}</text>
            <text x={lx} y={ly + 12} fontSize="13" fontWeight="700" fill={tone(x.v)}>{x.v ?? 'n/d'}{b ? <tspan fill={cb} dx="6">{b[i].v ?? 'n/d'}</tspan> : null}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Card({ p, color }: { p: Profile; color: string }) {
  const ob = overall(p.bourse), of = overall(p.finance);
  const all = [...p.bourse, ...(p.finance ?? [])].filter((x) => x.v != null).sort((x, y) => (y.v as number) - (x.v as number));
  return (
    <div className="fc-card" style={{ borderTopColor: color }}>
      <div className="fc-name"><b>{p.symbol}</b><span>{p.name}</span><small>{p.sector}</small></div>
      <div className="fc-scores">
        <div><span>Profil boursier</span><strong style={{ color: tone(ob) }}>{ob ?? '—'}</strong></div>
        <div><span>Profil financier</span><strong style={{ color: tone(of) }}>{of ?? '—'}</strong></div>
      </div>
      {all.length > 2 && <p className="muted fc-sw"><span className="up">Points forts :</span> {all.slice(0, 2).map((x) => x.label).join(', ')} · <span className="down">à surveiller :</span> {all.slice(-2).map((x) => x.label).join(', ')}</p>}
    </div>
  );
}

export default function Fiche({ initial = 'AAPL' }: { initial?: string }) {
  const [sym, setSym] = useState(initial);
  const [sym2, setSym2] = useState('');
  const [in1, setIn1] = useState(initial);
  const [in2, setIn2] = useState('');
  const [p1, setP1] = useState<Profile | null>(null);
  const [p2, setP2] = useState<Profile | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const known = (s: string) => ASSETS.some((a: any) => a.symbol === s);

  useEffect(() => {
    let live = true; setBusy(true); setErr('');
    Promise.all([profile(sym), sym2 ? profile(sym2) : Promise.resolve(null)])
      .then(([a, b]) => { if (live) { setP1(a); setP2(b); } })
      .catch(() => live && setErr('Données indisponibles pour le moment (le serveur se réveille peut-être). Réessaie dans une minute.'))
      .finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [sym, sym2]);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const a = in1.trim().toUpperCase(), b = in2.trim().toUpperCase();
    if (!known(a) || (b && !known(b))) { setErr('Symbole introuvable dans la liste des valeurs.'); return; }
    setSym(a); setSym2(b);
  };
  const noFin = p1 && !p1.finance;
  const rows = useMemo(() => (p1 ? [...p1.bourse, ...(p1.finance ?? [])] : []), [p1]);

  return (
    <section className="tl">
      <header className="tl-head"><div><h2>Fiche entreprise</h2><p className="muted">Deux hexagones : plus le trait s’éloigne du centre, plus l’entreprise est bien notée sur l’axe (0 à 100). Ajoute une deuxième valeur pour un <b>duel</b>.</p></div></header>
      <form className="fc-form" onSubmit={go}>
        <input list="fc-list" value={in1} onChange={(e) => setIn1(e.target.value)} placeholder="Symbole (ex. AAPL)" aria-label="Premier symbole" />
        <span className="muted">face à</span>
        <input list="fc-list" value={in2} onChange={(e) => setIn2(e.target.value)} placeholder="Duel (facultatif)" aria-label="Deuxième symbole" />
        <datalist id="fc-list">{ASSETS.map((a: any) => <option key={a.symbol} value={a.symbol}>{a.name}</option>)}</datalist>
        <button className="lab-btn" type="submit">Afficher</button>
      </form>
      {err && <p className="ac-warn">{err}</p>}
      {busy && <p className="muted">Calcul du profil…</p>}
      {p1 && !busy && (
        <>
          <div className="fc-cards"><Card p={p1} color="#4c8dff" />{p2 && <Card p={p2} color="#f5a524" />}</div>
          <div className="fc-hexes">
            <div className="fc-box"><h4>Profil boursier <small>calculé sur le cours</small></h4><Hex a={p1.bourse} b={p2?.bourse} /></div>
            <div className="fc-box"><h4>Profil financier <small>comptes de l’entreprise</small></h4>
              {p1.finance ? <Hex a={p1.finance} b={p2?.finance && p1.finance ? p2.finance : null} /> : <p className="muted fc-nofin">Données financières indisponibles. {p1.reason ?? ''} Il faut une clé gratuite <b>FINNHUB_API_KEY</b> sur le serveur (finnhub.io) ; les ETF, indices et matières premières n’ont pas de comptes d’entreprise.</p>}</div>
          </div>
          {p2 && <p className="muted"><span style={{ color: '#4c8dff' }}>● {p1.symbol}</span> &nbsp; <span style={{ color: '#f5a524' }}>● {p2.symbol}</span> — sous chaque axe, première valeur = {p1.symbol}, seconde = {p2.symbol}.</p>}
          <div className="table-wrap"><table className="data-table">
            <thead><tr><th>Axe ({p1.symbol})</th><th className="num">Note</th><th>Mesure</th><th>Comment c’est calculé</th></tr></thead>
            <tbody>{rows.map((x) => <tr key={x.k}><td><strong>{x.label}</strong></td><td className="num" style={{ color: tone(x.v) }}>{x.v ?? 'n/d'}</td><td>{x.raw}</td><td className="muted">{x.how}</td></tr>)}</tbody>
          </table></div>
          {noFin && null}
          <p className="muted">Ces notes sont des repères pédagogiques sur des échelles fixes, pas une recommandation. Une entreprise bien notée peut être chère, une mal notée peut se redresser. Compare toujours à son secteur.</p>
        </>
      )}
    </section>
  );
}