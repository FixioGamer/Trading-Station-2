/* Moteur de backtest du constructeur de stratégies (sans dépendance, testable seul).
   Règles de réalisme : les signaux sont calculés à la CLÔTURE d'une bougie et exécutés à l'OUVERTURE de la suivante
   (pas de regard dans le futur) ; frais et glissement à l'entrée et à la sortie ; stop touché avant objectif si les deux
   le sont dans la même bougie ; pas de levier. */

export type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };

export type IndKind = 'close' | 'sma' | 'ema' | 'rsi' | 'atrp' | 'volr' | 'hi' | 'lo' | 'chg';
export type Operand = { ind: IndKind; n?: number } | { num: number };
export type Op = '>' | '<' | 'xup' | 'xdown';
export type Cond = { a: Operand; op: Op; b: Operand };
export type Strategy = {
  name: string;
  side: 'long' | 'short';
  entry: Cond[]; // toutes vraies (ET)
  exit: Cond[]; // une seule suffit (OU)
  stop: { kind: 'none' | 'pct' | 'atr'; v: number };
  target: { kind: 'none' | 'r' | 'pct'; v: number };
  maxDays: number; // 0 = illimité
  riskPct: number; // % du capital risqué par trade (si stop)
};
export type Params = { capital: number; feeBps: number; slipBps: number };
export type Trade = { entryIdx: number; exitIdx: number; entry: number; exit: number; qty: number; pnl: number; r: number | null; reason: string };
export type Metrics = { total: number; cagr: number; vol: number; sharpe: number; sortino: number; maxDD: number; calmar: number; days: number };
export type Result = {
  equity: number[]; // une valeur par bougie
  hold: number[]; // acheter et garder, même capital
  trades: Trade[];
  exposure: number; // part du temps investi, 0..1
  all: Metrics; train: Metrics; test: Metrics; holdAll: Metrics;
  stats: { winRate: number; profitFactor: number; expectancyR: number | null; avgDays: number; n: number };
  splitIdx: number;
  warnings: string[];
};

/* ---------------- indicateurs ---------------- */
export const WARMUP: Record<IndKind, (n: number) => number> = {
  close: () => 0, sma: (n) => n, ema: (n) => n, rsi: (n) => n + 1, atrp: (n) => n + 1, volr: () => 20, hi: (n) => n + 1, lo: (n) => n + 1, chg: (n) => n,
};

function sma(a: number[], n: number) {
  const out = new Array(a.length).fill(NaN);
  let s = 0;
  for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
function ema(a: number[], n: number) {
  const out = new Array(a.length).fill(NaN);
  if (a.length < n) return out;
  let e = a.slice(0, n).reduce((x, y) => x + y, 0) / n;
  out[n - 1] = e;
  const k = 2 / (n + 1);
  for (let i = n; i < a.length; i++) { e = a[i] * k + e * (1 - k); out[i] = e; }
  return out;
}
function rsi(c: number[], n: number) {
  const out = new Array(c.length).fill(NaN);
  if (c.length <= n) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  const val = () => (g === 0 && l === 0 ? 50 : l === 0 ? 100 : 100 - 100 / (1 + g / l));
  out[n] = val();
  for (let i = n + 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n;
    l = (l * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = val();
  }
  return out;
}
function atr(b: Bar[], n: number) {
  const out = new Array(b.length).fill(NaN);
  if (b.length <= n) return out;
  const tr = b.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - b[i - 1].close), Math.abs(x.low - b[i - 1].close))));
  let a = 0;
  for (let i = 1; i <= n; i++) a += tr[i];
  a /= n;
  out[n] = a;
  for (let i = n + 1; i < b.length; i++) { a = (a * (n - 1) + tr[i]) / n; out[i] = a; }
  return out;
}

export function series(bars: Bar[], ind: IndKind, n = 14, cache?: Map<string, number[]>): number[] {
  const key = `${ind}:${n}`;
  const hit = cache?.get(key);
  if (hit) return hit;
  const close = bars.map((x) => x.close);
  let out: number[];
  switch (ind) {
    case 'close': out = close; break;
    case 'sma': out = sma(close, n); break;
    case 'ema': out = ema(close, n); break;
    case 'rsi': out = rsi(close, n); break;
    case 'atrp': { const a = atr(bars, n); out = a.map((v, i) => (Number.isFinite(v) ? (v / close[i]) * 100 : NaN)); break; }
    case 'volr': { const v = bars.map((x) => x.volume); const m = sma(v, 20); out = v.map((x, i) => (m[i] > 0 ? x / m[i] : NaN)); break; }
    case 'hi': out = bars.map((_, i) => (i < n ? NaN : Math.max(...bars.slice(i - n, i).map((x) => x.high)))); break; // plus haut des n bougies PRÉCÉDENTES
    case 'lo': out = bars.map((_, i) => (i < n ? NaN : Math.min(...bars.slice(i - n, i).map((x) => x.low)))); break;
    case 'chg': out = close.map((x, i) => (i < n ? NaN : (x / close[i - n] - 1) * 100)); break;
    default: out = close.map(() => NaN);
  }
  cache?.set(key, out);
  return out;
}

const operandSeries = (bars: Bar[], o: Operand, cache: Map<string, number[]>) =>
  'num' in o ? bars.map(() => o.num) : series(bars, o.ind, o.n ?? 14, cache);

export function condTrue(bars: Bar[], c: Cond, i: number, cache: Map<string, number[]>): boolean {
  const A = operandSeries(bars, c.a, cache), B = operandSeries(bars, c.b, cache);
  const a = A[i], b = B[i];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (c.op === '>') return a > b;
  if (c.op === '<') return a < b;
  const pa = A[i - 1], pb = B[i - 1];
  if (i < 1 || !Number.isFinite(pa) || !Number.isFinite(pb)) return false;
  return c.op === 'xup' ? pa <= pb && a > b : pa >= pb && a < b;
}

export function warmupOf(s: Strategy): number {
  const all = [...s.entry, ...s.exit];
  let w = 2;
  for (const c of all) for (const o of [c.a, c.b]) if ('ind' in o) w = Math.max(w, WARMUP[o.ind](o.n ?? 14) + 1);
  if (s.stop.kind === 'atr') w = Math.max(w, 15);
  return w;
}

/* ---------------- métriques ---------------- */
export function metrics(eq: number[]): Metrics {
  const empty = { total: 0, cagr: 0, vol: 0, sharpe: NaN, sortino: NaN, maxDD: 0, calmar: NaN, days: eq.length };
  if (eq.length < 3 || !(eq[0] > 0)) return empty;
  const r: number[] = [];
  for (let i = 1; i < eq.length; i++) r.push(eq[i] / eq[i - 1] - 1);
  const n = r.length;
  const mean = r.reduce((x, y) => x + y, 0) / n;
  const sd = Math.sqrt(r.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, n - 1));
  const dd = Math.sqrt(r.reduce((x, y) => x + Math.min(y, 0) ** 2, 0) / n);
  const k = Math.sqrt(252);
  let peak = eq[0], maxDD = 0;
  for (const v of eq) { peak = Math.max(peak, v); maxDD = Math.max(maxDD, 1 - v / peak); }
  const total = eq[eq.length - 1] / eq[0] - 1;
  const years = n / 252;
  const cagr = years > 0.05 ? Math.pow(Math.max(1e-9, 1 + total), 1 / years) - 1 : total;
  return { total, cagr, vol: sd * k, sharpe: sd > 0 ? (mean / sd) * k : NaN, sortino: dd > 0 ? (mean / dd) * k : NaN, maxDD, calmar: maxDD > 0 ? cagr / maxDD : NaN, days: eq.length };
}

/* ---------------- backtest ---------------- */
export function backtest(bars: Bar[], s: Strategy, p: Params): Result {
  const N = bars.length;
  const cache = new Map<string, number[]>();
  const warm = warmupOf(s);
  const dir = s.side === 'long' ? 1 : -1;
  const cost = (p.feeBps + p.slipBps) / 10000;
  const atrArr = series(bars, 'atrp', 14, cache);
  const equity: number[] = new Array(N).fill(p.capital);
  const trades: Trade[] = [];
  let cash = p.capital;
  let pos: null | { qty: number; entry: number; stop: number | null; target: number | null; idx: number; riskAmt: number | null } = null;
  let pendingEntry = false, pendingExit: string | null = null, invested = 0;
  const warnings: string[] = [];
  if (N < warm + 30) warnings.push('Historique trop court pour ces réglages.');

  const closeTrade = (i: number, price: number, reason: string) => {
    if (!pos) return;
    const exitPx = price * (1 - dir * cost); // on paie le coût à la sortie
    const pnl = (exitPx - pos.entry) * pos.qty * dir;
    cash += pnl;
    trades.push({ entryIdx: pos.idx, exitIdx: i, entry: pos.entry, exit: exitPx, qty: pos.qty, pnl, r: pos.riskAmt ? pnl / pos.riskAmt : null, reason });
    pos = null;
  };

  for (let i = 0; i < N; i++) {
    const b = bars[i];
    // 1) exécution des ordres décidés à la clôture précédente
    if (pendingExit && pos) { closeTrade(i, b.open, pendingExit); }
    pendingExit = null;
    if (pendingEntry && !pos) {
      const entry = b.open * (1 + dir * cost);
      let stop: number | null = null;
      if (s.stop.kind === 'pct') stop = entry * (1 - dir * (s.stop.v / 100));
      else if (s.stop.kind === 'atr') { const a = (atrArr[i - 1] / 100) * bars[i - 1].close; stop = Number.isFinite(a) ? entry - dir * a * s.stop.v : null; }
      const dist = stop != null ? Math.abs(entry - stop) : 0;
      const eq = cash;
      let qty = dist > 0 ? (eq * (s.riskPct / 100)) / dist : (eq * 0.98) / entry;
      qty = Math.min(qty, (eq * 0.98) / entry); // jamais de levier
      let target: number | null = null;
      if (s.target.kind === 'pct') target = entry * (1 + dir * (s.target.v / 100));
      else if (s.target.kind === 'r' && dist > 0) target = entry + dir * dist * s.target.v;
      if (qty > 0 && Number.isFinite(qty)) pos = { qty, entry, stop, target, idx: i, riskAmt: dist > 0 ? dist * qty : null };
    }
    pendingEntry = false;

    // 2) vie de la position pendant la bougie : stop / objectif (le stop passe en premier)
    if (pos) {
      if (pos.stop != null && (dir === 1 ? b.low <= pos.stop : b.high >= pos.stop)) {
        const px = dir === 1 ? Math.min(b.open, pos.stop) : Math.max(b.open, pos.stop);
        closeTrade(i, px, 'Stop');
      } else if (pos.target != null && (dir === 1 ? b.high >= pos.target : b.low <= pos.target)) {
        const px = dir === 1 ? Math.max(b.open, pos.target) : Math.min(b.open, pos.target);
        closeTrade(i, px, 'Objectif');
      }
    }

    // 3) valeur du compte à la clôture
    let eqNow = cash;
    if (pos) { eqNow += (b.close - pos.entry) * pos.qty * dir; invested += 1; }
    equity[i] = eqNow;

    // 4) signaux à la clôture → exécution demain
    if (i >= warm && i < N - 1) {
      if (pos) {
        if (s.maxDays > 0 && i - pos.idx + 1 >= s.maxDays) pendingExit = 'Durée max';
        else if (s.exit.some((c) => condTrue(bars, c, i, cache))) pendingExit = 'Signal de sortie';
      } else if (s.entry.length && s.entry.every((c) => condTrue(bars, c, i, cache))) {
        pendingEntry = true;
      }
    }
  }
  if (pos) closeTrade(N - 1, bars[N - 1].close, 'Fin des données');
  equity[N - 1] = cash;

  // acheter et garder, même capital
  const first = Math.max(1, warm);
  const hold = bars.map((x, i) => (i < first ? p.capital : (p.capital * x.close) / bars[first].close));

  // période utile (après l'échauffement des indicateurs) coupée 70 % apprentissage / 30 % test
  const eqU = equity.slice(first), holdU = hold.slice(first);
  const splitIdx = first + Math.floor(eqU.length * 0.7);
  const all = metrics(eqU);
  const train = metrics(equity.slice(first, splitIdx + 1));
  const test = metrics(equity.slice(splitIdx));

  const wins = trades.filter((t) => t.pnl > 0), losses = trades.filter((t) => t.pnl < 0);
  const gp = wins.reduce((a, t) => a + t.pnl, 0), gl = -losses.reduce((a, t) => a + t.pnl, 0);
  const rs = trades.map((t) => t.r).filter((x): x is number => x != null && Number.isFinite(x));
  const stats = {
    n: trades.length,
    winRate: trades.length ? wins.length / trades.length : 0,
    profitFactor: gl > 0 ? gp / gl : gp > 0 ? Infinity : 0,
    expectancyR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
    avgDays: trades.length ? trades.reduce((a, t) => a + (t.exitIdx - t.entryIdx + 1), 0) / trades.length : 0,
  };

  if (trades.length < 30) warnings.push(`Seulement ${trades.length} trade(s) : trop peu pour tirer une conclusion fiable (il en faut plusieurs dizaines, idéalement des centaines).`);
  if (train.total > 0 && test.total <= 0) warnings.push('Gagnante sur la période d’apprentissage mais perdante sur la période de test jamais vue : signe classique de sur-ajustement.');
  else if (Number.isFinite(train.sharpe) && Number.isFinite(test.sharpe) && train.sharpe > 0.5 && test.sharpe < train.sharpe * 0.5) warnings.push('Le ratio de Sharpe s’effondre sur la période de test : la stratégie est probablement ajustée au passé.');
  if (all.total > 0 && metrics(holdU).total > all.total) warnings.push('Elle fait moins bien que simplement acheter et garder : le travail supplémentaire n’est pas payé.');
  if (Number.isFinite(all.sharpe) && all.sharpe > 2.5 && trades.length < 100) warnings.push('Un Sharpe aussi élevé avec peu de trades est suspect : méfie-toi d’un résultat trop beau.');

  return { equity, hold, trades, exposure: N ? invested / N : 0, all, train, test, holdAll: metrics(holdU), stats, splitIdx, warnings };
}

/* ---------------- modèles prêts à l'emploi ---------------- */
const I = (ind: IndKind, n?: number): Operand => ({ ind, n });
const V = (num: number): Operand => ({ num });
export const PRESETS: Strategy[] = [
  { name: 'Croisement de moyennes 50 / 200', side: 'long', entry: [{ a: I('sma', 50), op: 'xup', b: I('sma', 200) }], exit: [{ a: I('sma', 50), op: 'xdown', b: I('sma', 200) }], stop: { kind: 'none', v: 0 }, target: { kind: 'none', v: 0 }, maxDays: 0, riskPct: 1 },
  { name: 'Repli dans une tendance haussière', side: 'long', entry: [{ a: I('close'), op: '>', b: I('sma', 200) }, { a: I('rsi', 14), op: '<', b: V(40) }], exit: [{ a: I('rsi', 14), op: '>', b: V(65) }], stop: { kind: 'atr', v: 2 }, target: { kind: 'none', v: 0 }, maxDays: 20, riskPct: 1 },
  { name: 'Cassure de 20 jours avec stop ATR', side: 'long', entry: [{ a: I('close'), op: '>', b: I('hi', 20) }, { a: I('volr'), op: '>', b: V(1.2) }], exit: [{ a: I('close'), op: '<', b: I('lo', 10) }], stop: { kind: 'atr', v: 2 }, target: { kind: 'r', v: 3 }, maxDays: 0, riskPct: 1 },
  { name: 'RSI survendu (rebond court)', side: 'long', entry: [{ a: I('rsi', 2), op: '<', b: V(10) }, { a: I('close'), op: '>', b: I('sma', 200) }], exit: [{ a: I('close'), op: '>', b: I('sma', 5) }], stop: { kind: 'pct', v: 5 }, target: { kind: 'none', v: 0 }, maxDays: 10, riskPct: 1 },
];

export const IND_LABEL: Record<IndKind, string> = {
  close: 'Prix (clôture)', sma: 'Moyenne mobile simple', ema: 'Moyenne mobile exponentielle', rsi: 'RSI', atrp: 'ATR (% du prix)', volr: 'Volume / moyenne 20 j',
  hi: 'Plus haut des N jours précédents', lo: 'Plus bas des N jours précédents', chg: 'Variation sur N jours (%)',
};
export const NEEDS_N: Record<IndKind, boolean> = { close: false, sma: true, ema: true, rsi: true, atrp: true, volr: false, hi: true, lo: true, chg: true };
export const DEFAULT_N: Record<IndKind, number> = { close: 0, sma: 50, ema: 20, rsi: 14, atrp: 14, volr: 0, hi: 20, lo: 20, chg: 5 };
