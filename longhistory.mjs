/* =========================================================
   HISTORIQUE LONG (jusqu'à 30 ans) POUR LES TESTS DE CRISE
   Source : Yahoo Finance (graphiques journaliers, sans clé), cours ajustés des dividendes et splits.
   Chaque valeur est téléchargée une seule fois puis gardée sur disque (./cache) 7 jours.
   Téléchargement espacé (1 requête / 1,5 s) : environ une minute pour toute la liste.
   ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { buildSeries } from './Engine.mjs';

const DIR = path.resolve(process.env.WARREN_CACHE_DIR || './cache');
const TTL = 7 * 24 * 3600_000;
const UA = 'Mozilla/5.0 (compatible; Meridian/1.0)';

/** ETF et grandes valeurs ayant un historique long : indices, secteurs, or, énergie, taux, valeurs de tous les cycles. */
export const LONG_SYMBOLS = [
  'SPY', 'QQQ', 'IWM', 'DIA', 'XLE', 'XLF', 'XLK', 'XLV', 'XLU', 'XLP', 'XLB', 'XLI', 'XLY', 'GLD', 'SLV', 'USO', 'TLT', 'EEM',
  'AAPL', 'MSFT', 'AMZN', 'INTC', 'CSCO', 'IBM', 'ORCL', 'XOM', 'CVX', 'JPM', 'BAC', 'C', 'GE', 'JNJ', 'PFE', 'MRK', 'PG', 'KO', 'WMT',
  'HD', 'MCD', 'CAT', 'DD', 'NEM', 'FCX', 'UNH', 'T', 'VZ', 'DIS', 'NKE', 'BA', 'NVDA',
];

/** Fenêtres de crise et périodes de comparaison (dates de début et de fin incluses). */
export const WINDOWS = [
  { id: 'dotcom', label: 'Éclatement de la bulle internet', from: '2000-03-10', to: '2002-10-09', kind: 'crise' },
  { id: 'gfc', label: 'Crise financière 2008', from: '2007-10-09', to: '2009-03-09', kind: 'crise' },
  { id: 'euro', label: 'Crise de la dette 2011', from: '2011-07-22', to: '2011-10-03', kind: 'crise' },
  { id: 'chine', label: 'Krach chinois 2015-2016', from: '2015-08-10', to: '2016-02-11', kind: 'crise' },
  { id: 'q418', label: 'Chute de fin 2018', from: '2018-10-03', to: '2018-12-24', kind: 'crise' },
  { id: 'covid', label: 'Krach Covid 2020', from: '2020-02-19', to: '2020-04-07', kind: 'crise' },
  { id: 'inflation', label: 'Marché baissier 2022 (inflation, taux)', from: '2022-01-03', to: '2022-10-12', kind: 'crise' },
  { id: 'rebond09', label: 'Rebond 2009-2010', from: '2009-03-10', to: '2010-04-23', kind: 'prospérité' },
  { id: 'bull1317', label: 'Marché haussier 2013-2017', from: '2013-01-02', to: '2017-12-29', kind: 'prospérité' },
  { id: 'rebond20', label: 'Rebond post-Covid 2020-2021', from: '2020-04-08', to: '2021-12-31', kind: 'prospérité' },
  { id: 'ia', label: 'Boom de l’IA 2023-2025', from: '2023-01-03', to: '2025-12-31', kind: 'prospérité' },
];
const ts = (d) => Date.parse(`${d}T00:00:00Z`) / 1000;
export const WINDOW_BOUNDS = WINDOWS.map((w) => ({ ...w, t0: ts(w.from), t1: ts(w.to) + 86400 }));

const file = (s) => path.join(DIR, `long-${s}.json`);

/** Source de secours : Stooq (CSV journalier, sans clé). */
async function fetchStooq(symbol) {
  const res = await fetch(`https://stooq.com/q/d/l/?s=${encodeURIComponent(symbol.toLowerCase().replace('-', '.'))}.us&i=d`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Stooq HTTP ${res.status}`);
  const txt = await res.text();
  const out = [];
  for (const line of txt.split('\n').slice(1)) {
    const [d, o, h, lo, c, v] = line.trim().split(',');
    const t = Date.parse(`${d}T21:00:00Z`) / 1000;
    if (!(t > 0)) continue;
    const O = +o, H = +h, L = +lo, C = +c;
    if (!(C > 0) || !(O > 0) || !(H > 0) || !(L > 0)) continue;
    out.push({ time: t, open: O, high: H, low: L, close: C, volume: +v || 0 });
  }
  if (out.length < 500) throw new Error('Stooq : historique trop court');
  return out;
}

async function fetchYahoo(symbol, host, query, attempt = 0) {
  const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 429 && attempt < 2) { await new Promise((r) => setTimeout(r, 4000 * (attempt + 1))); return fetchYahoo(symbol, host, query, attempt + 1); }
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
  return res.json();
}

function parseYahoo(j) {
  const r = j?.chart?.result?.[0];
  if (!r?.timestamp) throw new Error(j?.chart?.error?.description || 'aucune donnée');
  const q = r.indicators.quote[0];
  const adj = r.indicators.adjclose?.[0]?.adjclose;
  const out = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    const c = q.close[i];
    if (!(c > 0) || !(q.open[i] > 0) || !(q.high[i] > 0) || !(q.low[i] > 0)) continue;
    const k = adj && adj[i] > 0 ? adj[i] / c : 1; // même coefficient sur toute la bougie : les formes restent intactes
    out.push({ time: r.timestamp[i], open: q.open[i] * k, high: q.high[i] * k, low: q.low[i] * k, close: c * k, volume: q.volume[i] || 0 });
  }
  if (out.length < 500) throw new Error(`Yahoo : ${out.length} bougies seulement (granularité ${r.meta?.dataGranularity ?? '?'})`);
  return out;
}

/** Source 3 (facultative) : Twelve Data, si TWELVEDATA_API_KEY est renseignée (20 ans de bougies journalières). */
async function fetchTwelve(symbol) {
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) throw new Error('Twelve Data : pas de clé');
  const res = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=5000&order=ASC&apikey=${key}`, { signal: AbortSignal.timeout(25_000) });
  const j = await res.json();
  if (!Array.isArray(j?.values)) throw new Error(`Twelve Data : ${j?.message ?? 'aucune donnée'}`);
  const out = j.values.map((v) => ({ time: Date.parse(`${v.datetime}T21:00:00Z`) / 1000, open: +v.open, high: +v.high, low: +v.low, close: +v.close, volume: +v.volume || 0 })).filter((c) => c.close > 0 && c.open > 0 && c.high > 0 && c.low > 0 && c.time > 0);
  if (out.length < 500) throw new Error('Twelve Data : historique trop court');
  return out;
}

async function fetchOne(symbol) {
  const errors = [];
  const now = Math.floor(Date.now() / 1000);
  // Yahoo : dates explicites (period1=0 → depuis le début), plus fiable que range=max qui peut renvoyer du mensuel.
  for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
    try {
      const j = await fetchYahoo(symbol, host, `period1=0&period2=${now}&interval=1d&includeAdjustedClose=true&events=div%2Csplit`);
      return parseYahoo(j);
    } catch (e) { errors.push(e.message); }
  }
  try { return await fetchStooq(symbol); } catch (e) { errors.push(e.message); }
  try { return await fetchTwelve(symbol); } catch (e) { errors.push(e.message); }
  throw new Error(errors.join(' / '));
}

let loaded = null;
let loading = null;
export const getLong = () => loaded;
export const longStatus = { symbols: 0, wanted: LONG_SYMBOLS.length, failed: [], firstYear: null, at: 0, running: false };

/** Charge (disque puis réseau) les séries longues ; renvoie la liste de séries `buildSeries`. */
export function loadLong(log = () => {}) {
  if (loaded && longStatus.at && Date.now() - longStatus.at < TTL) return Promise.resolve(loaded);
  if (loading) return loading;
  loading = (async () => {
    longStatus.running = true;
    longStatus.failed = [];
    try { fs.mkdirSync(DIR, { recursive: true }); } catch { /* disque en lecture seule : pas de cache disque */ }
    const list = [];
    for (const s of LONG_SYMBOLS) {
      let candles = null;
      try {
        const st = fs.statSync(file(s));
        if (Date.now() - st.mtimeMs < TTL) candles = JSON.parse(fs.readFileSync(file(s), 'utf8'));
      } catch { /* pas de cache */ }
      if (!candles) {
        try {
          candles = await fetchOne(s);
          try { fs.writeFileSync(file(s), JSON.stringify(candles)); } catch { /* ignoré */ }
        } catch (error) {
          longStatus.failed.push(`${s} (${error.message})`);
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (candles) { list.push(buildSeries(candles)); loaded = list; longStatus.symbols = list.length; }
    }
    loaded = list;
    longStatus.symbols = list.length;
    longStatus.firstYear = list.length ? new Date(Math.min(...list.map((S) => S.time[0])) * 1000).getUTCFullYear() : null;
    longStatus.at = Date.now();
    longStatus.running = false;
    log(`Historique long : ${list.length}/${LONG_SYMBOLS.length} valeurs, depuis ${longStatus.firstYear}${longStatus.failed.length ? `, indisponibles : ${longStatus.failed.slice(0, 6).join(', ')}` : ''}.`);
    return list;
  })().finally(() => { loading = null; longStatus.running = false; });
  return loading;
}

/** Répartit des trades (index de barre i, gain R) par fenêtre de crise. */
export function bucketTrades(S, trades) {
  const out = {};
  for (const t of trades) {
    let ti = S.time[t.i];
    if (ti > 1e11) ti /= 1000;
    for (const w of WINDOW_BOUNDS) if (ti >= w.t0 && ti < w.t1) (out[w.id] ??= []).push(t.R);
  }
  return out;
}

/** Résume : par fenêtre, nombre de trades, gain moyen en R, part de trades gagnants, sur toutes les valeurs. */
export function summarize(buckets) {
  return WINDOWS.map((w) => {
    const xs = buckets[w.id] ?? [];
    const n = xs.length;
    return { id: w.id, label: w.label, kind: w.kind, n, r: n ? Math.round((xs.reduce((a, b) => a + b, 0) / n) * 1000) / 1000 : null, win: n ? Math.round((xs.filter((x) => x > 0).length / n) * 100) : null };
  });
}
