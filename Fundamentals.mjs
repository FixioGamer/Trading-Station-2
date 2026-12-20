/* =========================================================
   FONDAMENTAUX + INTRODUCTIONS EN BOURSE (Finnhub, clé gratuite FINNHUB_API_KEY)
   - /api/fundamentals?symbol=AAPL : ratios clés (PER, marges, croissance, dette…) mis en cache 12 h
   - /api/ipo : introductions en bourse des 30 prochains jours, cache 6 h
   Sans clé, les routes répondent { available:false } et le site continue de fonctionner.
   Isolé du reste : une erreur ici ne touche ni Warren, ni les comptes.
   ========================================================= */

const FUND_TTL = 12 * 3600 * 1000;
const IPO_TTL = 6 * 3600 * 1000;
const cache = new Map();
const inflight = new Map();
let ipoCache = { at: 0, data: null };
let bucket = { t: Date.now(), n: 0 };

function allow() {
  const now = Date.now();
  if (now - bucket.t > 60000) bucket = { t: now, n: 0 };
  bucket.n += 1;
  return bucket.n <= 45; // la clé gratuite autorise 60 appels/minute : on garde de la marge
}

async function getJson(url, ms = 12000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pick = (m, ...keys) => { for (const k of keys) { const v = num(m?.[k]); if (v != null) return v; } return null; };

async function loadFundamentals(symbol, key) {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < FUND_TTL) return hit.data;
  if (inflight.has(symbol)) return inflight.get(symbol);
  const p = (async () => {
    if (!allow()) throw new Error('quota');
    const j = await getJson(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(symbol)}&metric=all&token=${key}`);
    const m = j?.metric ?? {};
    const data = {
      available: Object.keys(m).length > 0,
      symbol,
      metrics: {
        pe: pick(m, 'peTTM', 'peBasicExclExtraTTM', 'peNormalizedAnnual'),
        pb: pick(m, 'pbQuarterly', 'pbAnnual'),
        roe: pick(m, 'roeTTM', 'roeRfy'),
        netMargin: pick(m, 'netProfitMarginTTM', 'netProfitMarginAnnual'),
        grossMargin: pick(m, 'grossMarginTTM', 'grossMarginAnnual'),
        opMargin: pick(m, 'operatingMarginTTM', 'operatingMarginAnnual'),
        revGrowth: pick(m, 'revenueGrowthTTMYoy', 'revenueGrowthQuarterlyYoy', 'revenueGrowth3Y'),
        epsGrowth: pick(m, 'epsGrowthTTMYoy', 'epsGrowthQuarterlyYoy', 'epsGrowth3Y'),
        debtEquity: pick(m, 'totalDebt/totalEquityQuarterly', 'totalDebt/totalEquityAnnual'),
        currentRatio: pick(m, 'currentRatioQuarterly', 'currentRatioAnnual'),
        divYield: pick(m, 'dividendYieldIndicatedAnnual', 'currentDividendYieldTTM'),
        beta: pick(m, 'beta'),
        marketCapM: pick(m, 'marketCapitalization'),
        high52: pick(m, '52WeekHigh'),
        low52: pick(m, '52WeekLow'),
      },
      source: 'Finnhub',
      at: Date.now(),
    };
    cache.set(symbol, { at: Date.now(), data });
    if (cache.size > 800) cache.delete(cache.keys().next().value);
    return data;
  })().finally(() => inflight.delete(symbol));
  inflight.set(symbol, p);
  return p;
}

export function registerFundamentals(app) {
  app.get('/api/fundamentals', async (req, res) => {
    const symbol = String(req.query.symbol ?? '').toUpperCase();
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(symbol)) return res.status(400).json({ error: 'Symbole invalide' });
    const key = process.env.FINNHUB_API_KEY;
    if (!key) return res.json({ available: false, reason: 'FINNHUB_API_KEY absente sur le serveur' });
    try {
      const data = await loadFundamentals(symbol, key);
      res.set('Cache-Control', 'public, max-age=3600').json(data);
    } catch (e) {
      res.json({ available: false, reason: e.message === 'quota' ? 'Trop de demandes, réessaie dans une minute' : 'Source indisponible' });
    }
  });

  app.get('/api/ipo', async (_req, res) => {
    const key = process.env.FINNHUB_API_KEY;
    if (!key) return res.json({ available: false, ipos: [], reason: 'FINNHUB_API_KEY absente sur le serveur' });
    if (ipoCache.data && Date.now() - ipoCache.at < IPO_TTL) return res.json(ipoCache.data);
    try {
      if (!allow()) throw new Error('quota');
      const from = new Date().toISOString().slice(0, 10);
      const to = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const j = await getJson(`https://finnhub.io/api/v1/calendar/ipo?from=${from}&to=${to}&token=${key}`);
      const ipos = (j?.ipoCalendar ?? []).slice(0, 60).map((x) => ({
        date: x.date, symbol: x.symbol ?? null, name: x.name ?? '', exchange: x.exchange ?? '',
        price: x.price ?? null, shares: num(x.numberOfShares), status: x.status ?? '',
      }));
      ipoCache = { at: Date.now(), data: { available: true, ipos, source: 'Finnhub' } };
      res.json(ipoCache.data);
    } catch (e) {
      res.json({ available: false, ipos: [], reason: 'Source indisponible' });
    }
  });
}