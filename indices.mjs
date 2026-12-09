/* =========================================================
   INDICES, FUTURES, DEVISES, MATIÈRES PREMIÈRES ET VALEURS FRANÇAISES
   en VRAIS niveaux (points), sans coefficient sur un ETF.

   /api/indices  →  { updatedAt, providers, items: [{ symbol, name, group, price, change,
                     changePct, prevClose, currency, source, at, delayed }] }

   Bascule automatique entre fournisseurs : si l'un atteint sa limite
   (HTTP 429 / quota) ou tombe en panne, il est mis de côté un moment et
   le suivant prend le relais, symbole par symbole.

     1. Yahoo Finance (sans clé)
     2. Stooq (sans clé, cours différés)
     3. Twelve Data   (TWELVEDATA_API_KEY, 800 appels/jour gratuits)
     4. Finnhub       (FINNHUB_API_KEY, 60 appels/minute gratuits)
     5. Financial Modeling Prep (FMP_API_KEY)
     6. Alpha Vantage (ALPHAVANTAGE_API_KEY, 25 appels/jour gratuits)

   Dans server.mjs :
     import { registerIndices } from './indices.mjs';
     registerIndices(app);
   ========================================================= */

const UA = 'Mozilla/5.0 (compatible; TradingStation/1.0)';

/* name / yahoo / stooq / td (Twelve Data) / fh (Finnhub) / fmp / av (Alpha Vantage) */
const LIST = [
  // États-Unis
  { symbol: 'SPX', name: 'S&P 500', group: 'us', yahoo: '^GSPC', stooq: '^spx', fmp: '^GSPC', etf: 'SPY' },
  { symbol: 'NDX', name: 'Nasdaq 100', group: 'us', yahoo: '^NDX', stooq: '^ndx', fmp: '^NDX', etf: 'QQQ' },
  { symbol: 'COMP', name: 'Nasdaq Composite', group: 'us', yahoo: '^IXIC', stooq: '^ndq', fmp: '^IXIC' },
  { symbol: 'DJI', name: 'Dow Jones', group: 'us', yahoo: '^DJI', stooq: '^dji', fmp: '^DJI', etf: 'DIA' },
  { symbol: 'RUT', name: 'Russell 2000', group: 'us', yahoo: '^RUT', stooq: '^rut', fmp: '^RUT', etf: 'IWM' },
  { symbol: 'VIX', name: 'VIX (volatilité)', group: 'us', yahoo: '^VIX', stooq: '^vix', fmp: '^VIX' },
  // Futures (cotent presque 24 h/24 : suivi du marché hors séance)
  { symbol: 'ES', name: 'S&P 500 futures', group: 'futures', yahoo: 'ES=F', stooq: 'es.f' },
  { symbol: 'NQ', name: 'Nasdaq 100 futures', group: 'futures', yahoo: 'NQ=F', stooq: 'nq.f' },
  { symbol: 'YM', name: 'Dow futures', group: 'futures', yahoo: 'YM=F', stooq: 'ym.f' },
  // France et Europe
  { symbol: 'CAC', name: 'CAC 40', group: 'eu', yahoo: '^FCHI', stooq: '^cac', fmp: '^FCHI' },
  { symbol: 'DAX', name: 'DAX 40', group: 'eu', yahoo: '^GDAXI', stooq: '^dax', fmp: '^GDAXI' },
  { symbol: 'FTSE', name: 'FTSE 100', group: 'eu', yahoo: '^FTSE', stooq: '^ukx', fmp: '^FTSE' },
  { symbol: 'SX5E', name: 'Euro Stoxx 50', group: 'eu', yahoo: '^STOXX50E', stooq: '^sx5e', fmp: '^STOXX50E' },
  { symbol: 'IBEX', name: 'IBEX 35', group: 'eu', yahoo: '^IBEX', stooq: '^ibex' },
  { symbol: 'MIB', name: 'FTSE MIB', group: 'eu', yahoo: 'FTSEMIB.MI', stooq: '^fmib' },
  { symbol: 'SMI', name: 'SMI (Suisse)', group: 'eu', yahoo: '^SSMI', stooq: '^smi' },
  // Asie
  { symbol: 'N225', name: 'Nikkei 225', group: 'asia', yahoo: '^N225', stooq: '^nkx', fmp: '^N225' },
  { symbol: 'HSI', name: 'Hang Seng', group: 'asia', yahoo: '^HSI', stooq: '^hsi', fmp: '^HSI' },
  { symbol: 'SSEC', name: 'Shanghai Composite', group: 'asia', yahoo: '000001.SS', stooq: '^shc' },
  // Taux, devises, matières premières, crypto
  { symbol: 'US10Y', name: 'Taux US 10 ans', group: 'macro', yahoo: '^TNX', stooq: '10usy.b', unit: '%' },
  { symbol: 'EURUSD', name: 'EUR/USD', group: 'macro', yahoo: 'EURUSD=X', stooq: 'eurusd', td: 'EUR/USD', fh: 'OANDA:EUR_USD', fmp: 'EURUSD', av: ['EUR', 'USD'], digits: 4 },
  { symbol: 'DXY', name: 'Indice dollar', group: 'macro', yahoo: 'DX-Y.NYB', stooq: 'dx.f' },
  { symbol: 'GOLD', name: 'Or', group: 'macro', yahoo: 'GC=F', stooq: 'gc.f' },
  { symbol: 'WTI', name: 'Pétrole WTI', group: 'macro', yahoo: 'CL=F', stooq: 'cl.f' },
  { symbol: 'BRENT', name: 'Pétrole Brent', group: 'macro', yahoo: 'BZ=F', stooq: 'lco.f' },
  { symbol: 'BTC', name: 'Bitcoin', group: 'macro', yahoo: 'BTC-USD', stooq: 'btcusd', td: 'BTC/USD', fmp: 'BTCUSD', av: ['BTC', 'USD'] },
  { symbol: 'ETH', name: 'Ethereum', group: 'macro', yahoo: 'ETH-USD', stooq: 'ethusd' },
  { symbol: 'SOL', name: 'Solana', group: 'macro', yahoo: 'SOL-USD' },
  { symbol: 'SILVER', name: 'Argent', group: 'macro', yahoo: 'SI=F', stooq: 'si.f' },
  { symbol: 'COPPER', name: 'Cuivre', group: 'macro', yahoo: 'HG=F', stooq: 'hg.f' },
  { symbol: 'NATGAS', name: 'Gaz naturel', group: 'macro', yahoo: 'NG=F', stooq: 'ng.f' },
  // Valeurs françaises (Euronext Paris) : cours en euros, non négociables dans le simulateur
  ...[
    ['MC', 'LVMH'], ['TTE', 'TotalEnergies'], ['SAN', 'Sanofi'], ['AIR', 'Airbus'], ['OR', 'L’Oréal'],
    ['BNP', 'BNP Paribas'], ['SU', 'Schneider Electric'], ['AI', 'Air Liquide'], ['RMS', 'Hermès'], ['CS', 'AXA'],
    ['DG', 'Vinci'], ['SAF', 'Safran'], ['KER', 'Kering'], ['EL', 'EssilorLuxottica'], ['GLE', 'Société Générale'],
    ['ACA', 'Crédit Agricole'], ['RI', 'Pernod Ricard'], ['STMPA', 'STMicroelectronics'], ['CAP', 'Capgemini'], ['ORA', 'Orange'],
  ].map(([code, name]) => ({ symbol: `${code}.PA`, name, group: 'fr', yahoo: `${code}.PA`, stooq: `${code.toLowerCase()}.fr`, currency: 'EUR' })),
];

/* ----- état des fournisseurs (quota atteint = mis de côté) ----- */

const providers = {
  yahoo: { label: 'Yahoo Finance', blockedUntil: 0, calls: 0, fails: 0 },
  stooq: { label: 'Stooq', blockedUntil: 0, calls: 0, fails: 0 },
  twelvedata: { label: 'Twelve Data', blockedUntil: 0, calls: 0, fails: 0, key: 'TWELVEDATA_API_KEY' },
  finnhub: { label: 'Finnhub', blockedUntil: 0, calls: 0, fails: 0, key: 'FINNHUB_API_KEY' },
  fmp: { label: 'Financial Modeling Prep', blockedUntil: 0, calls: 0, fails: 0, key: 'FMP_API_KEY' },
  alphavantage: { label: 'Alpha Vantage', blockedUntil: 0, calls: 0, fails: 0, key: 'ALPHAVANTAGE_API_KEY' },
};

const midnightUtc = () => {
  const d = new Date();
  d.setUTCHours(24, 0, 5, 0);
  return d.getTime();
};

class LimitError extends Error {}

function usable(name) {
  const p = providers[name];
  if (p.key && !process.env[p.key]) return false;
  return Date.now() >= p.blockedUntil;
}

function penalize(name, error) {
  const p = providers[name];
  p.fails += 1;
  if (error instanceof LimitError) {
    // Quota journalier : on revient demain ; quota par minute : dans 90 s.
    p.blockedUntil = name === 'twelvedata' || name === 'alphavantage' ? midnightUtc() : Date.now() + 90_000;
    console.warn(`Indices : ${p.label} a atteint sa limite, bascule sur le fournisseur suivant.`);
  } else if (p.fails % 5 === 0) {
    p.blockedUntil = Date.now() + 60_000; // série d'échecs : pause d'une minute
  }
}

async function getJson(url, headers = {}, timeout = 8000) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(timeout) });
  if (res.status === 429 || res.status === 402 || res.status === 403) throw new LimitError(`HTTP ${res.status}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/* ----- fournisseurs : chacun renvoie { price, prevClose, at, currency? } ----- */

const fetchers = {
  async yahoo(cfg) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cfg.yahoo)}?range=5d&interval=1d&includePrePost=true`;
    const data = await (await getJson(url)).json();
    const r = data?.chart?.result?.[0];
    const meta = r?.meta;
    if (!meta || !(meta.regularMarketPrice > 0)) throw new Error('pas de cours');
    // ATTENTION : meta.chartPreviousClose = clôture AVANT le début de la plage (il y a ~5 jours), pas celle de la veille.
    // On prend donc la dernière clôture journalière dont la date est antérieure à celle du dernier cours.
    const ts = r.timestamp ?? [];
    const cl = r.indicators?.quote?.[0]?.close ?? [];
    const off = Number(meta.gmtoffset) || 0;
    const day = (t) => Math.floor((t + off) / 86400);
    const lastDay = day(meta.regularMarketTime || ts[ts.length - 1] || 0);
    let prev = null;
    for (let i = ts.length - 1; i >= 0; i--) {
      if (cl[i] > 0 && day(ts[i]) < lastDay) { prev = cl[i]; break; }
    }
    if (prev == null) prev = num(meta.previousClose) ?? null;
    return { price: meta.regularMarketPrice, prevClose: prev, at: (meta.regularMarketTime ?? 0) * 1000, currency: meta.currency, state: meta.marketState };
  },

  async stooq(cfg) {
    const csv = await (await getJson(`https://stooq.com/q/d/l/?s=${encodeURIComponent(cfg.stooq)}&i=d`)).text();
    const rows = csv.trim().split('\n').slice(1).map((l) => l.split(','));
    if (rows.length < 2) throw new Error('pas de cours');
    const last = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    const price = num(last[4]);
    if (!(price > 0)) throw new Error('pas de cours');
    return { price, prevClose: num(prev[4]), at: Date.parse(`${last[0]}T21:00:00Z`), delayed: true };
  },

  async twelvedata(cfg) {
    if (!cfg.td) throw new Error('non couvert');
    const key = process.env.TWELVEDATA_API_KEY;
    const data = await (await getJson(`https://api.twelvedata.com/quote?symbol=${encodeURIComponent(cfg.td)}&apikey=${key}`)).json();
    if (data.code === 429) throw new LimitError('quota');
    const price = num(data.close);
    if (!(price > 0)) throw new Error(data.message || 'pas de cours');
    return { price, prevClose: num(data.previous_close), at: (data.timestamp ?? 0) * 1000 };
  },

  async finnhub(cfg) {
    if (!cfg.fh) throw new Error('non couvert');
    const key = process.env.FINNHUB_API_KEY;
    const data = await (await getJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(cfg.fh)}&token=${key}`)).json();
    if (!(data.c > 0)) throw new Error('pas de cours');
    return { price: data.c, prevClose: num(data.pc), at: (data.t ?? 0) * 1000 };
  },

  async fmp(cfg) {
    if (!cfg.fmp) throw new Error('non couvert');
    const key = process.env.FMP_API_KEY;
    const data = await (await getJson(`https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(cfg.fmp)}&apikey=${key}`)).json();
    const q = Array.isArray(data) ? data[0] : null;
    if (!(q?.price > 0)) throw new Error('pas de cours');
    return { price: q.price, prevClose: num(q.previousClose), at: (q.timestamp ?? 0) * 1000 };
  },

  async alphavantage(cfg) {
    if (!cfg.av) throw new Error('non couvert');
    const key = process.env.ALPHAVANTAGE_API_KEY;
    const data = await (await getJson(`https://www.alphavantage.co/query?function=CURRENCY_EXCHANGE_RATE&from_currency=${cfg.av[0]}&to_currency=${cfg.av[1]}&apikey=${key}`)).json();
    if (data.Note || data.Information) throw new LimitError('quota');
    const price = num(data['Realtime Currency Exchange Rate']?.['5. Exchange Rate']);
    if (!(price > 0)) throw new Error('pas de cours');
    return { price, prevClose: null, at: Date.now() };
  },
};

const ORDER = ['yahoo', 'stooq', 'twelvedata', 'finnhub', 'fmp', 'alphavantage'];

async function quoteOf(cfg, previous) {
  for (const name of ORDER) {
    if (!usable(name)) continue;
    try {
      providers[name].calls += 1;
      const q = await fetchers[name](cfg);
      const prevClose = q.prevClose ?? previous?.prevClose ?? null;
      return {
        symbol: cfg.symbol,
        name: cfg.name,
        group: cfg.group,
        etf: cfg.etf ?? null,
        price: q.price,
        prevClose,
        change: prevClose ? q.price - prevClose : null,
        changePct: prevClose ? (q.price / prevClose - 1) * 100 : null,
        currency: cfg.currency ?? q.currency ?? (cfg.group === 'fr' ? 'EUR' : 'USD'),
        unit: cfg.unit ?? null,
        digits: cfg.digits ?? 2,
        source: providers[name].label,
        at: q.at || Date.now(),
        delayed: Boolean(q.delayed),
        state: q.state ?? null,
      };
    } catch (error) {
      penalize(name, error);
    }
  }
  return previous ? { ...previous, stale: true } : null;
}

/* ----- boucle d'actualisation en arrière-plan ----- */

let store = { updatedAt: 0, items: new Map() };
let running = false;

async function refresh() {
  if (running) return;
  running = true;
  try {
    const queue = [...LIST];
    const workers = Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const cfg = queue.shift();
        const q = await quoteOf(cfg, store.items.get(cfg.symbol));
        if (q) store.items.set(cfg.symbol, q);
      }
    });
    await Promise.all(workers);
    store.updatedAt = Date.now();
  } finally {
    running = false;
  }
}


/* ----- GRAPHIQUES des instruments de référence (consultation seule, non négociables) ----- */
const RANGES = {
  '5min': ['5m', '5d'], '15min': ['15m', '1mo'], '1h': ['60m', '3mo'], '1day': ['1d', '5y'], '1week': ['1wk', '15y'], '1month': ['1mo', 'max'],
};
const histCache = new Map();

async function yahooHistory(yahoo, interval) {
  const [iv, range] = RANGES[interval];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahoo)}?range=${range}&interval=${iv}`;
  const res = await getJson(url, {}, 12000);
  const j = await res.json();
  const r = j?.chart?.result?.[0];
  if (!r?.timestamp) throw new Error('aucune donnée');
  const q = r.indicators.quote[0];
  const out = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    if (!(q.close[i] > 0) || !(q.open[i] > 0)) continue;
    out.push({ time: r.timestamp[i], open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume?.[i] || 0 });
  }
  return { candles: out, currency: r.meta?.currency ?? null, name: r.meta?.shortName ?? null };
}

export function registerIndices(app) {
  setTimeout(() => void refresh().catch(() => {}), 1000).unref();
  setInterval(() => void refresh().catch(() => {}), 20_000).unref();


  app.get('/api/indices/history', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const symbol = String(req.query.symbol || '');
    const interval = String(req.query.interval || '1day');
    const def = LIST.find((c) => c.symbol === symbol);
    if (!def || !RANGES[interval]) return res.status(400).json({ error: 'Instrument ou période inconnus.' });
    const key = `${symbol}|${interval}`;
    const hit = histCache.get(key);
    const ttl = interval === '5min' || interval === '15min' ? 30_000 : 120_000;
    if (hit && Date.now() - hit.at < ttl) return res.json(hit.body);
    try {
      if (!usable('yahoo')) throw new Error('Yahoo temporairement indisponible');
      const h = await yahooHistory(def.yahoo, interval);
      const body = { symbol, name: def.name, interval, currency: def.currency ?? h.currency ?? 'USD', tradable: false, candles: h.candles };
      histCache.set(key, { at: Date.now(), body });
      res.json(body);
    } catch (error) {
      if (hit) return res.json(hit.body); // ancien graphique plutôt que rien
      res.status(502).json({ error: `Graphique indisponible : ${error.message}` });
    }
  });

  app.get('/api/indices', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!store.updatedAt) await refresh().catch(() => {});
    const group = String(req.query.group || '');
    const items = LIST.map((c) => store.items.get(c.symbol)).filter(Boolean).filter((i) => !group || i.group === group);
    res.json({
      updatedAt: store.updatedAt,
      providers: Object.entries(providers).map(([id, p]) => ({
        id,
        label: p.label,
        configured: !p.key || Boolean(process.env[p.key]),
        blocked: Date.now() < p.blockedUntil,
        calls: p.calls,
      })),
      items,
    });
  });
}
