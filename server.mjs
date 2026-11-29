import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3001;

/*
  Flux de données Alpaca (dans .env, facultatif) :
    ALPACA_FEED=iex              → gratuit, temps réel, une partie des échanges (défaut)
    ALPACA_FEED=sip              → tous les échanges (temps réel si abonnement payant)
    ALPACA_DELAY_MINUTES=20      → retard appliqué à l'historique
                                   (défaut : 20 avec sip, 0 avec iex)
*/
const FEED = process.env.ALPACA_FEED === 'sip' ? 'sip' : 'iex';
const DELAY_MINUTES = Number(
  process.env.ALPACA_DELAY_MINUTES ?? (FEED === 'sip' ? 20 : 0)
);

app.use(cors({
  origin: 'http://localhost:5173',
}));

const intervals = {
  '5min': { timeframe: '5Min', days: 60 },
  '15min': { timeframe: '15Min', days: 150 },
  '1h': { timeframe: '1Hour', days: 150 },
  '1day': { timeframe: '1Day', years: 20 },
  '1week': { timeframe: '1Week', years: 20 },
  '1month': { timeframe: '1Month', years: 20 },
};

function alpacaHeaders() {
  const apiKey = process.env.ALPACA_API_KEY;
  const secretKey = process.env.ALPACA_SECRET_KEY;

  if (!apiKey || !secretKey) return null;

  return {
    'APCA-API-KEY-ID': apiKey,
    'APCA-API-SECRET-KEY': secretKey,
  };
}

/* ---------------------------------------------------------
   HISTORIQUE (bougies)
   --------------------------------------------------------- */

app.get('/api/history', async (req, res) => {
  try {
    const symbol = String(req.query.symbol || 'AAPL').toUpperCase();
    const interval = String(req.query.interval || '1month');

    if (!/^[A-Z0-9._-]{1,20}$/.test(symbol)) {
      return res.status(400).json({
        error: 'Symbole invalide.',
      });
    }

    const settings = intervals[interval];

    if (!settings) {
      return res.status(400).json({
        error: 'Intervalle invalide.',
      });
    }

    const headers = alpacaHeaders();

    if (!headers) {
      return res.status(500).json({
        error: 'Identifiants Alpaca absents du fichier .env.',
      });
    }

    const end = new Date(Date.now() - DELAY_MINUTES * 60 * 1000);
    const start = new Date(end);

    if (settings.years) {
      start.setUTCFullYear(
        start.getUTCFullYear() - settings.years
      );
    }

    if (settings.days) {
      start.setUTCDate(
        start.getUTCDate() - settings.days
      );
    }

    const baseUrl = new URL(
      `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(symbol)}/bars`
    );

    baseUrl.searchParams.set('timeframe', settings.timeframe);
    baseUrl.searchParams.set('start', start.toISOString());
    baseUrl.searchParams.set('end', end.toISOString());
    baseUrl.searchParams.set('limit', '10000');
    baseUrl.searchParams.set('sort', 'asc');
    baseUrl.searchParams.set('feed', FEED);
    baseUrl.searchParams.set('adjustment', 'all');

    let allBars = [];
    let pageToken = null;
    let pageCount = 0;

    do {
      const url = new URL(baseUrl);

      if (pageToken) {
        url.searchParams.set('page_token', pageToken);
      }

      const response = await fetch(url, { headers });
      const data = await response.json();

      if (!response.ok) {
        return res.status(502).json({
          error: data.message || 'Erreur Alpaca.',
        });
      }

      if (!Array.isArray(data.bars)) {
        return res.status(502).json({
          error: 'Réponse Alpaca invalide.',
        });
      }

      allBars.push(...data.bars);

      pageToken = data.next_page_token || null;
      pageCount++;

      if (pageCount >= 10 && pageToken) {
        return res.status(502).json({
          error: 'Limite de pages atteinte.',
        });
      }

    } while (pageToken);

    const candles = allBars.map((item) => ({
      time: ['5min', '15min', '1h'].includes(interval)
        ? Math.floor(new Date(item.t).getTime() / 1000)
        : item.t.slice(0, 10),

      open: Number(item.o),
      high: Number(item.h),
      low: Number(item.l),
      close: Number(item.c),
      volume: Number(item.v) || 0,
    }));

    res.json({
      symbol,
      interval,
      candles,
      count: candles.length,
      pages: pageCount,
      serverVersion: 'alpaca-live-1',
      source: `Alpaca ${FEED.toUpperCase()}`,
    });

  } catch (error) {
    console.error('Erreur serveur :', error);

    res.status(500).json({
      error: 'Erreur interne du serveur.',
    });
  }
});

/* ---------------------------------------------------------
   DERNIERS PRIX (appelé chaque seconde par l'appli)
   Un seul appel Alpaca pour tous les symboles demandés.
   --------------------------------------------------------- */

const nyDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });

// SNAPSHOT-START
function buildSnapshot(snap) {
  if (!snap) return null;

  const price = Number(
    snap.latestTrade?.p ?? snap.minuteBar?.c ?? snap.dailyBar?.c
  );

  if (!Number.isFinite(price) || price <= 0) return null;

  const tradeDay = snap.latestTrade?.t
    ? nyDay.format(new Date(snap.latestTrade.t))
    : null;
  const dailyDay = snap.dailyBar?.t
    ? nyDay.format(new Date(snap.dailyBar.t))
    : null;

  // La barre journalière est celle de la séance du dernier échange ?
  const sameSession = tradeDay !== null && tradeDay === dailyDay;

  const prevClose = Number(
    sameSession ? snap.prevDailyBar?.c : snap.dailyBar?.c
  );

  const out = {
    price,
    time: snap.latestTrade?.t ?? null,
    prevClose: Number.isFinite(prevClose) && prevClose > 0 ? prevClose : null,
  };

  if (sameSession) {
    out.open = Number(snap.dailyBar.o);
    out.high = Number(snap.dailyBar.h);
    out.low = Number(snap.dailyBar.l);
    out.volume = Number(snap.dailyBar.v);
  }

  return out;
}
// SNAPSHOT-END

const snapshotCache = new Map();

app.get('/api/snapshots', async (req, res) => {
  try {
    const symbols = Array.from(
      new Set(
        String(req.query.symbols || '')
          .split(',')
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();

    if (
      symbols.length === 0 ||
      symbols.length > 120 ||
      !symbols.every((item) => /^[A-Z0-9._-]{1,20}$/.test(item))
    ) {
      return res.status(400).json({ error: 'Liste de symboles invalide.' });
    }

    const headers = alpacaHeaders();

    if (!headers) {
      return res.status(500).json({
        error: 'Identifiants Alpaca absents du fichier .env.',
      });
    }

    const key = symbols.join(',');
    const cached = snapshotCache.get(key);

    if (cached && Date.now() - cached.at < 700) {
      res.set('Cache-Control', 'no-store');
      return res.json(cached.body);
    }

    const url = new URL('https://data.alpaca.markets/v2/stocks/snapshots');
    url.searchParams.set('symbols', key);
    url.searchParams.set('feed', FEED);

    const response = await fetch(url, { headers });
    const raw = await response.json();

    if (!response.ok) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error: raw.message || 'Erreur Alpaca.',
      });
    }

    const data = raw.snapshots ?? raw;
    const snapshots = {};

    for (const [symbol, snap] of Object.entries(data)) {
      const built = buildSnapshot(snap);
      if (built) snapshots[symbol] = built;
    }

    const body = { feed: FEED, snapshots };

    snapshotCache.set(key, { at: Date.now(), body });

    // Le cache ne doit pas grossir indéfiniment.
    if (snapshotCache.size > 20) {
      const oldest = snapshotCache.keys().next().value;
      snapshotCache.delete(oldest);
    }

    res.set('Cache-Control', 'no-store');
    res.json(body);

  } catch (error) {
    console.error('Erreur snapshots :', error);

    res.status(500).json({
      error: 'Erreur interne du serveur.',
    });
  }
});

app.listen(PORT, () => {
  console.log(`Serveur Alpaca lancé sur http://localhost:${PORT} (flux ${FEED.toUpperCase()}, retard historique ${DELAY_MINUTES} min)`);
});
