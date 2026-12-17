/* Calculs du Lab 3D, sans aucune dépendance (testables seuls) : mise en page de la ville,
   constellation de Warren, simulation Monte-Carlo, machine à remonter le temps. */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rnd: () => number) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rnd();
  while (v === 0) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* ---------- Couleur d'une variation (rouge, gris, vert) ---------- */
export function changeColor(ch: number | null | undefined): [number, number, number] {
  if (ch == null || !Number.isFinite(ch)) return [0.42, 0.44, 0.48];
  const k = Math.max(-1, Math.min(1, ch / 3));
  const grey: [number, number, number] = [0.42, 0.44, 0.48];
  const target: [number, number, number] = k >= 0 ? [0.18, 0.74, 0.52] : [0.96, 0.27, 0.37];
  const a = Math.abs(k);
  return [grey[0] + (target[0] - grey[0]) * a, grey[1] + (target[1] - grey[1]) * a, grey[2] + (target[2] - grey[2]) * a];
}

/* ---------- Market City ---------- */
export type CityInput = { symbol: string; name: string; sector: string; last?: number; volume?: number; changePct?: number | null };
export type CityBuilding = { symbol: string; name: string; sector: string; x: number; z: number; h: number; changePct: number | null; last: number | null };
export type CityDistrict = { name: string; x: number; z: number; width: number; count: number; avg: number | null };

export function layoutCity(items: CityInput[]): { buildings: CityBuilding[]; districts: CityDistrict[]; extent: number } {
  const bySector = new Map<string, CityInput[]>();
  for (const it of items) {
    const list = bySector.get(it.sector) ?? [];
    list.push(it);
    bySector.set(it.sector, list);
  }
  const sectors = [...bySector.entries()].sort((a, b) => b[1].length - a[1].length);

  const dollars = items.map((i) => (i.last && i.volume ? i.last * i.volume : 0)).filter((v) => v > 0).map((v) => Math.log10(v));
  const lo = dollars.length ? Math.min(...dollars) : 0;
  const hi = dollars.length ? Math.max(...dollars) : 1;

  const GAP = 1.45; // espacement entre immeubles
  const ROAD = 4; // largeur des rues entre quartiers
  const blocks = sectors.map(([name, list]) => {
    const side = Math.ceil(Math.sqrt(list.length));
    return { name, list, side, width: side * GAP };
  });
  const cols = Math.ceil(Math.sqrt(blocks.length));
  const cell = Math.max(...blocks.map((b) => b.width), 1) + ROAD;

  const buildings: CityBuilding[] = [];
  const districts: CityDistrict[] = [];
  blocks.forEach((b, k) => {
    const col = k % cols;
    const row = Math.floor(k / cols);
    const ox = col * cell;
    const oz = row * cell;
    const sorted = b.list.slice().sort((p, q) => (q.last ?? 0) * (q.volume ?? 0) - (p.last ?? 0) * (p.volume ?? 0));
    let sum = 0;
    let n = 0;
    sorted.forEach((it, i) => {
      const x = ox + (i % b.side) * GAP;
      const z = oz + Math.floor(i / b.side) * GAP;
      const d = it.last && it.volume ? Math.log10(it.last * it.volume) : null;
      const norm = d != null && hi > lo ? (d - lo) / (hi - lo) : 0.1;
      const h = 0.5 + norm * 9;
      const ch = typeof it.changePct === 'number' && Number.isFinite(it.changePct) ? it.changePct : null;
      if (ch != null) { sum += ch; n += 1; }
      buildings.push({ symbol: it.symbol, name: it.name, sector: it.sector, x, z, h, changePct: ch, last: it.last ?? null });
    });
    districts.push({ name: b.name, x: ox + (b.width - GAP) / 2, z: oz + (b.width - GAP) / 2, width: b.width, count: b.list.length, avg: n ? sum / n : null });
  });

  // on centre la ville autour de (0, 0)
  const xs = buildings.map((b) => b.x);
  const zs = buildings.map((b) => b.z);
  const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
  const cz = zs.length ? (Math.min(...zs) + Math.max(...zs)) / 2 : 0;
  for (const b of buildings) { b.x -= cx; b.z -= cz; }
  for (const d of districts) { d.x -= cx; d.z -= cz; }
  const extent = Math.max(1, ...buildings.map((b) => Math.max(Math.abs(b.x), Math.abs(b.z))));
  return { buildings, districts, extent };
}

/* ---------- Cerveau de Warren : constellation ---------- */
export type BrainNode = { x: number; y: number; z: number; family: number };
export type BrainHub = { x: number; y: number; z: number; members: number[] };

export function buildBrain(conditions: number, library: number, seed = 7) {
  const rnd = mulberry32(seed + conditions * 31 + library * 17);
  const n = Math.max(24, Math.min(400, Math.round(conditions || 172)));
  const nodes: BrainNode[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = golden * i;
    const rad = 9 + rnd() * 5; // épaisseur de la sphère
    nodes.push({ x: Math.cos(th) * r * rad, y: y * rad * 0.8, z: Math.sin(th) * r * rad, family: Math.floor(rnd() * 6) });
  }
  const hubCount = Math.max(0, Math.min(70, Math.round(library || 0)));
  const hubs: BrainHub[] = [];
  for (let h = 0; h < hubCount; h++) {
    const k = 2 + Math.floor(rnd() * 3); // 2 à 4 conditions par stratégie
    const members: number[] = [];
    for (let j = 0; j < k; j++) members.push(Math.floor(rnd() * n));
    const uniq = [...new Set(members)];
    const c = uniq.reduce((acc, id) => ({ x: acc.x + nodes[id].x, y: acc.y + nodes[id].y, z: acc.z + nodes[id].z }), { x: 0, y: 0, z: 0 });
    hubs.push({ x: (c.x / uniq.length) * 0.55, y: (c.y / uniq.length) * 0.55, z: (c.z / uniq.length) * 0.55, members: uniq });
  }
  return { nodes, hubs };
}

/* ---------- Monte-Carlo ---------- */
export function dailyReturns(points: { t: number; v: number }[]): number[] {
  const byDay = new Map<string, number>();
  for (const p of points) {
    if (!(p.v > 0)) continue;
    byDay.set(new Date(p.t).toISOString().slice(0, 10), p.v);
  }
  const vals = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((e) => e[1]);
  const out: number[] = [];
  for (let i = 1; i < vals.length; i++) out.push(Math.log(vals[i] / vals[i - 1]));
  return out;
}

export function estimateDrift(rets: number[]) {
  if (rets.length < 8) return { mu: 0, sigma: 0.01, estimated: false, n: rets.length };
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return { mu: mean, sigma: Math.max(0.0015, Math.sqrt(variance)), estimated: true, n: rets.length };
}

export function simulatePaths(base: number, mu: number, sigma: number, paths = 240, days = 60, seed = 11) {
  const rnd = mulberry32(seed);
  const data: Float32Array[] = [];
  for (let p = 0; p < paths; p++) {
    const arr = new Float32Array(days + 1);
    let v = base;
    arr[0] = v;
    for (let d = 1; d <= days; d++) {
      v *= Math.exp(mu - 0.5 * sigma * sigma + sigma * gauss(rnd));
      arr[d] = v;
    }
    data.push(arr);
  }
  const q = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(p * (arr.length - 1))))];
  const p5: number[] = [];
  const p50: number[] = [];
  const p95: number[] = [];
  for (let d = 0; d <= days; d++) {
    const col = data.map((a) => a[d]).sort((a, b) => a - b);
    p5.push(q(col, 0.05)); p50.push(q(col, 0.5)); p95.push(q(col, 0.95));
  }
  const finals = data.map((a) => a[days]);
  const loss = finals.filter((v) => v < base).length / finals.length;
  const worst = Math.min(...data.map((a) => Math.min(...a)));
  return { data, p5, p50, p95, probLoss: loss, worst, days };
}

/* ---------- Machine à remonter le temps ---------- */
export type Candle = { time: string; open: number; high: number; low: number; close: number; volume: number };

function sma(values: number[], n: number, i: number): number | null {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += values[k];
  return s / n;
}

/** Stratégie de démonstration (pas Warren) : longue quand MM20 > MM50, avec stop de 6 % sous le plus haut depuis l'entrée. */
export function replayStrategy(candles: Candle[], from: number, to: number) {
  const closes = candles.map((c) => c.close);
  let equity = 1;
  let hold = 1;
  let peak = 1;
  let maxDD = 0;
  let long = false;
  let top = 0;
  let trades = 0;
  const state: boolean[] = [];
  const eq: number[] = [];
  const bh: number[] = [];
  for (let i = from; i <= to; i++) {
    const c = candles[i];
    const prev = candles[i - 1]?.close ?? c.open;
    const ret = c.close / prev - 1;
    if (i > from) hold *= 1 + ret;
    if (long && i > from) {
      equity *= 1 + ret;
      top = Math.max(top, c.close);
      if (c.close < top * 0.94) { long = false; trades += 1; }
    }
    const a = sma(closes, 20, i);
    const b = sma(closes, 50, i);
    if (!long && a != null && b != null && a > b) { long = true; top = c.close; }
    else if (long && a != null && b != null && a < b) { long = false; trades += 1; }
    peak = Math.max(peak, equity);
    maxDD = Math.max(maxDD, 1 - equity / peak);
    state.push(long);
    eq.push(equity);
    bh.push(hold);
  }
  return { state, eq, bh, strategy: equity - 1, buyHold: hold - 1, maxDD, trades };
}

export const WINDOWS: { id: string; label: string; from: string; to: string }[] = [
  { id: 'covid', label: 'Krach du Covid (2020)', from: '2020-01-15', to: '2020-07-31' },
  { id: 'bear22', label: 'Marché baissier (2022)', from: '2022-01-03', to: '2022-12-30' },
  { id: 'rebond23', label: 'Rebond (2023)', from: '2023-01-03', to: '2023-12-29' },
  { id: 'last', label: 'Dernière année', from: '', to: '' },
];

export function windowRange(candles: Candle[], id: string): [number, number] | null {
  if (candles.length < 80) return null;
  const w = WINDOWS.find((x) => x.id === id);
  if (!w || !w.from) return [Math.max(50, candles.length - 252), candles.length - 1];
  let a = candles.findIndex((c) => c.time >= w.from);
  let b = -1;
  for (let i = candles.length - 1; i >= 0; i--) if (candles[i].time <= w.to) { b = i; break; }
  if (a < 0 || b < 0 || b - a < 10) return null;
  a = Math.max(a, 1);
  return [a, b];
}
