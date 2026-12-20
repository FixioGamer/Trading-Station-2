// @ts-nocheck
/* Outils de données partagés par le screener, la heatmap, le comparateur et la fiche entreprise. */
export async function getJson(url: string, ms = 25000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };
const hist = new Map<string, Promise<Bar[]>>();
export function history(symbol: string): Promise<Bar[]> {
  if (!hist.has(symbol)) {
    hist.set(symbol, getJson(`/api/history?symbol=${encodeURIComponent(symbol)}&interval=1day`, 40000)
      .then((d) => (d.candles ?? []).map((c: any) => ({ t: typeof c.time === 'number' ? c.time : Date.parse(String(c.time).slice(0, 10)) / 1000, o: c.open, h: c.high, l: c.low, c: c.close, v: c.volume })).filter((b: Bar) => Number.isFinite(b.c)).sort((a: Bar, b: Bar) => a.t - b.t))
      .catch((e) => { hist.delete(symbol); throw e; }));
  }
  return hist.get(symbol)!;
}

export async function snapshots(symbols: string[]) {
  const d = await getJson(`/api/snapshots?symbols=${symbols.slice(0, 890).join(',')}`, 40000);
  return (d.snapshots ?? {}) as Record<string, { price?: number; prevClose?: number; volume?: number }>;
}
export const chg = (s: any) => (s && s.price && s.prevClose ? s.price / s.prevClose - 1 : null);
export const dollarVol = (s: any) => (s && s.price && s.volume ? s.price * s.volume : 0);
export const isStock = (a: any) => !/ETF|Indices|Matières premières|Obligations/i.test(a.sector ?? '');

export const smaLast = (c: number[], n: number) => (c.length >= n ? c.slice(-n).reduce((a, b) => a + b, 0) / n : null);
export function rsiLast(c: number[], n = 14) {
  if (c.length <= n) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
export function annVol(c: number[]) {
  if (c.length < 30) return null;
  const r: number[] = []; for (let i = 1; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(252);
}
export function maxDD(c: number[]) { let p = -Infinity, w = 0; for (const x of c) { p = Math.max(p, x); w = Math.min(w, x / p - 1); } return w; }
export const retN = (c: number[], n: number) => (c.length > n ? c[c.length - 1] / c[c.length - 1 - n] - 1 : null);

export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>, onEach?: (r: R | null, i: number) => void) {
  let k = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (k < items.length) { const i = k++; let r: R | null = null; try { r = await fn(items[i]); } catch { r = null; } onEach?.(r, i); }
  }));
}

export const pct = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(d).replace('.', ',')} %`);
export const money = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1).replace('.', ',')} Md$` : v >= 1e6 ? `${(v / 1e6).toFixed(0)} M$` : `${Math.round(v / 1e3)} k$`);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const scale = (x: number | null, lo: number, hi: number) => (x == null || !Number.isFinite(x) ? null : Math.round(clamp01((x - lo) / (hi - lo)) * 100));