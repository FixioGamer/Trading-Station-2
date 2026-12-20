/* =========================================================
   TRADING STATION : SERVEUR
   - cours Alpaca récupérés UNE fois par le serveur, puis servis
     depuis un cache (le nombre de visiteurs n'affecte pas le quota)
   - comptes par pseudo (PIN facultatif) : fichiers ./data ou, si
     DATABASE_URL est défini, base PostgreSQL (survit aux redémarrages)
   - moteur d'ordres exécuté côté serveur
   - taux EUR/USD récupéré automatiquement (BCE), non modifiable
   - classement (ce mois-ci / tous les temps)

   .env :
     ALPACA_API_KEY=...
     ALPACA_SECRET_KEY=...
     ALPACA_MODE=hybrid         # hybrid (défaut) | delayed | iex | realtime
     ALPACA_DELAY_MINUTES=16    # retard de l'historique SIP (plan gratuit)
     PORT=3001
     CORS_ORIGIN=http://localhost:5173
     DATA_DIR=./data            # dossier des comptes (mode fichiers)
     DATABASE_URL=...           # facultatif : PostgreSQL (npm i pg)
     DATABASE_SSL=true          # false pour une base locale sans SSL
     ALLOW_AFTER_HOURS=true     # false : interdit l'exécution hors séance
     FMP_API_KEY=...            # facultatif : niveaux réels des indices
     FX_FALLBACK=0.89           # taux USD→EUR si la BCE est injoignable

   Modes :
     hybrid   → prix = dernière transaction IEX en direct (gratuit),
                clôtures de référence = SIP consolidé (> 15 min).
     delayed  → tout en SIP consolidé avec ~16 min de retard.
     iex      → temps réel IEX uniquement.
     realtime → SIP temps réel (abonnement payant).
   ========================================================= */

import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { UNIVERSE_EXTRA } from './universe.mjs';
import { registerExtras } from './extras.mjs';
import { registerCalendar } from './Calendar.mjs';
import { registerArena } from './Arena.mjs';
import { registerClassroom } from './classroom.mjs';
import { registerFundamentals } from './Fundamentals.mjs';
import { registerIndices } from './indices.mjs';
import { registerFinancials } from './financials.mjs';
import { startBot } from './Bot.mjs';
import { warrenDb } from './warrenstore.mjs';
import { ensureLeaderTable, tryLead, releaseLead, leaderInfo, INSTANCE_ID } from './leader.mjs';
import { startUserBots } from './userbots.mjs';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const app = express();
const PORT = Number(process.env.PORT) || 3001;

const MODE = ['hybrid', 'delayed', 'iex', 'realtime'].includes(process.env.ALPACA_MODE)
  ? process.env.ALPACA_MODE
  : 'hybrid';
const FEED = MODE === 'iex' ? 'iex' : 'sip'; // historique et références
const DELAY_MINUTES = Number(
  process.env.ALPACA_DELAY_MINUTES ?? (MODE === 'delayed' || MODE === 'hybrid' ? 16 : 0),
);
// Retard des PRIX affichés : nul en hybrid (prix IEX en direct)
const PRICE_DELAY_MINUTES = MODE === 'delayed' ? DELAY_MINUTES : 0;

const POLL_OPEN_MS = MODE === 'delayed' ? 15_000 : MODE === 'hybrid' ? 2_000 : 1_000;
const POLL_CLOSED_MS = MODE === 'delayed' || MODE === 'hybrid' ? 60_000 : 10_000;
const POLL_MAX_BACKOFF_MS = 30_000;
const QUOTE_MAX_AGE_MS = 180_000; // le moteur ignore les cours plus vieux

const ALLOW_AFTER_HOURS = process.env.ALLOW_AFTER_HOURS !== 'false';
const FX_FALLBACK = Number(process.env.FX_FALLBACK) > 0 ? Number(process.env.FX_FALLBACK) : 0.89;

app.set('trust proxy', 1);
app.use(
  cors({
    origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(','),
  }),
);
app.use(express.json({ limit: '300kb' }));
// Mémorise le dernier visiteur : l'entraînement de Warren ralentit tant que quelqu'un utilise l'application.
app.use((req, _res, next) => {
  if (req.path.startsWith('/api/') && req.path !== '/api/health' && !req.get('x-relayed-by')) globalThis.__lastUserHit = Date.now();
  next();
});

// Rôle de ce serveur : leader (il fait trader Warren et écrit les comptes) ou veille.
// Un serveur en veille ne perd pas les requêtes : tout ce qui touche aux comptes (connexion, ordres, classement, Warren)
// est relayé au leader quand son adresse publique (PUBLIC_URL) est connue ; les cours et graphiques sont servis localement.
let isPrimary = true; // = possède Warren (fait trader et entraîner le robot)
let leaderUrl = null;
// WARREN_MODE : all (défaut, un seul serveur fait tout) | bot (Oracle : Warren seul) | accounts (Render : joueurs et comptes, relaye Warren vers Oracle).
const SPLIT = ['bot', 'accounts'].includes((process.env.WARREN_MODE || '').trim()) ? process.env.WARREN_MODE.trim() : 'all';
const ownsBot = () => isPrimary;
const ownsUsers = () => (SPLIT === 'accounts' ? true : SPLIT === 'bot' ? false : isPrimary);
const owns = (account) => (account?.isBot ? ownsBot() : ownsUsers());
const isBotPath = (p) => p === '/api/bot' || p.startsWith('/api/bot/');
const ACCOUNT_GET = (p) => p === '/api/state' || p === '/api/leaderboard' || p === '/api/bot' || p.startsWith('/api/bot/');
app.use(async (req, res, next) => {
  if (!req.path.startsWith('/api/')) return next();
  const readOnly = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (SPLIT === 'bot' && !readOnly && !isBotPath(req.path) && !req.get('x-relayed-by')) {
    return res.status(503).json({ error: 'Ce serveur ne gère que Warren : les comptes sont sur le serveur principal du site.' });
  }
  if (SPLIT === 'accounts' ? !isBotPath(req.path) : isPrimary) return next();
  if (SPLIT !== 'accounts' && readOnly && !ACCOUNT_GET(req.path)) return next();
  if (req.method === 'OPTIONS') return next();
  if (!leaderUrl || req.get('x-relayed-by')) {
    if (readOnly) return next(); // lecture sur l'image des comptes rechargée depuis la base
    return res.status(503).json({ error: 'Ce serveur est en veille : le serveur principal est occupé ou injoignable. Réessaie dans quelques secondes.' });
  }
  try {
    const headers = { 'x-relayed-by': INSTANCE_ID };
    for (const h of ['content-type', 'x-pseudo', 'x-pin', 'accept']) if (req.get(h)) headers[h] = req.get(h);
    const init = { method: req.method, headers, signal: AbortSignal.timeout(20_000) };
    if (!readOnly && req.body !== undefined) init.body = JSON.stringify(req.body);
    const r = await fetch(leaderUrl + req.originalUrl, init);
    res.status(r.status);
    const ct = r.headers.get('content-type');
    if (ct) res.set('content-type', ct);
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (error) {
    if (readOnly) return next();
    res.status(503).json({ error: `Serveur principal injoignable (${error.message}). Réessaie dans quelques secondes.` });
  }
});
app.get('/healthz', (_req, res) => res.json({ ok: true, mode: SPLIT, role: isPrimary ? 'leader' : 'veille', instance: INSTANCE_ID, uptime: Math.round(process.uptime()), storage: pool ? 'postgres' : 'fichiers (temporaire)', accounts: accounts.size }));

/* ---------------------------------------------------------
   INSTRUMENTS
   --------------------------------------------------------- */

const BASE_SYMBOLS = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'AMD', 'NFLX',
  'ORCL', 'CRM', 'ADBE', 'INTC', 'QCOM', 'CSCO', 'IBM', 'NOW', 'PLTR', 'PANW',
  'CRWD', 'UBER', 'ABNB', 'BKNG', 'DIS', 'KO', 'PEP', 'MCD', 'WMT', 'COST',
  'NKE', 'PG', 'SBUX', 'JPM', 'BAC', 'GS', 'MS', 'V', 'MA', 'AXP',
  'BLK', 'SCHW', 'XOM', 'CVX', 'COP', 'SLB', 'LLY', 'JNJ', 'ABBV', 'MRK',
  'PFE', 'UNH', 'AMGN', 'ISRG', 'CAT', 'DE', 'BA', 'GE', 'HON', 'UPS',
  'RTX', 'LMT', 'F', 'GM', 'T', 'VZ', 'CMCSA', 'SPOT', 'SPY', 'QQQ',
  'DIA', 'IWM', 'VTI', 'GLD', 'TLT', 'XLF', 'XLK', 'XLE', 'XLV', 'SMH',
  'SOXX', 'ARKK', 'VNQ', 'USO', 'EEM', 'EFA',
];
const SYMBOLS = [...BASE_SYMBOLS, ...UNIVERSE_EXTRA.map((x) => x[0]).filter((x) => !BASE_SYMBOLS.includes(x))];
const SYMBOL_SET = new Set(SYMBOLS);

const INTERVALS = {
  '1min': { timeframe: '1Min', days: 12 },
  '2min': { timeframe: '2Min', days: 20 },
  '3min': { timeframe: '3Min', days: 30 },
  '5min': { timeframe: '5Min', days: 60 },
  '10min': { timeframe: '10Min', days: 90 },
  '15min': { timeframe: '15Min', days: 150 },
  '20min': { timeframe: '20Min', days: 180 },
  '30min': { timeframe: '30Min', days: 220 },
  '45min': { timeframe: '45Min', days: 300 },
  '1h': { timeframe: '1Hour', days: 300 },
  '2h': { timeframe: '2Hour', days: 450 },
  '3h': { timeframe: '3Hour', days: 600 },
  '4h': { timeframe: '4Hour', days: 800 },
  '6h': { timeframe: '6Hour', days: 1000 },
  '12h': { timeframe: '12Hour', days: 1400 },
  '1day': { timeframe: '1Day', years: 20 },
  '1week': { timeframe: '1Week', years: 20 },
  '1month': { timeframe: '1Month', years: 20 },
  '3month': { timeframe: '3Month', years: 20 },
};
const INTRADAY = ['1min', '2min', '3min', '5min', '10min', '15min', '20min', '30min', '45min', '1h', '2h', '3h', '4h', '6h', '12h'];

/* ---------------------------------------------------------
   OUTILS
   --------------------------------------------------------- */

const bad = (res, message, status = 400) => res.status(status).json({ error: message });

/** Réponse JSON, compressée en gzip quand le navigateur l'accepte. */
function sendJson(req, res, body, status = 200) {
  const json = JSON.stringify(body);

  res.status(status).type('application/json');
  res.set('Cache-Control', 'no-store');

  if (json.length > 1024 && /\bgzip\b/.test(req.get('accept-encoding') || '')) {
    zlib.gzip(json, (error, buffer) => {
      if (error) {
        res.send(json);
        return;
      }
      res.set('Content-Encoding', 'gzip');
      res.set('Vary', 'Accept-Encoding');
      res.send(buffer);
    });
    return;
  }

  res.send(json);
}

const eurFmt = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 2,
});
const usdFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
const numFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });

const nyDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false,
});
const parisParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
});

/** Clé du mois courant, heure de Paris (« 2026-12 »). */
function monthKey(now) {
  const parts = parisParts.formatToParts(new Date(now));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get('year')}-${get('month')}`;
}

function nyParts(date) {
  const parts = nyClock.formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  return { weekday: get('weekday'), minutes: hour * 60 + Number(get('minute')) };
}

/**
 * Séances (heure de New York), depuis le passage au 23 h / 5 j (dimanche 6 décembre 2026) :
 *   nuit 21h00-04h00 · pré-marché 04h00-09h30 · RÉGULIÈRE 09h30-16h00 · après-bourse 16h00-20h00 · pause 20h00-21h00.
 *   Le marché rouvre le dimanche à 21h00 et ferme le vendredi à 20h00. Jours fériés non gérés.
 * `open`  = séance régulière (comportement historique des joueurs, inchangé).
 * `tradable` = n'importe quelle séance (utilisé par Warren). La nuit, seuls les ordres limites existent en vrai :
 *   le simulateur applique donc des spreads plus larges et exige un cours récent (voir quoteUsable).
 */
function getMarketStatus(now) {
  const { weekday, minutes } = nyParts(new Date(now));
  let session = 'closed';

  if (weekday === 'Sat') session = 'closed';
  else if (weekday === 'Sun') session = minutes >= 1260 ? 'overnight' : 'closed';
  else if (weekday === 'Fri' && minutes >= 1200) session = 'closed';
  else if (minutes < 240) session = 'overnight';
  else if (minutes < 570) session = 'pre';
  else if (minutes < 960) session = 'regular';
  else if (minutes < 1200) session = 'post';
  else if (minutes < 1260) session = 'closed';
  else session = 'overnight';

  const labels = {
    regular: 'Marché US ouvert',
    pre: 'Pré-marché US',
    post: 'Après-bourse US',
    overnight: 'Séance de nuit US (liquidité réduite)',
    closed: weekday === 'Sat' || weekday === 'Sun' ? 'Marché US fermé (week-end)' : 'Marché US en pause',
  };
  return { open: session === 'regular', tradable: session !== 'closed', session, label: labels[session] };
}

function isRegularSession(date) {
  const { weekday, minutes } = nyParts(date);
  return weekday !== 'Sat' && weekday !== 'Sun' && minutes >= 570 && minutes < 960;
}

let idSequence = 0;
function newId() {
  idSequence = (idSequence + 1) % 1000;
  return Date.now() * 1000 + idSequence;
}

/* ---------------------------------------------------------
   CHANGE EUR/USD : automatique (BCE), jamais saisi par les joueurs
   Cours de référence publié vers 16h00 (Paris) chaque jour ouvré.
   --------------------------------------------------------- */

const fxState = { usdEur: FX_FALLBACK, date: null, source: 'valeur par défaut', at: 0 };
const currentFx = () => fxState.usdEur;

async function refreshFx() {
  try {
    const response = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml', {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`BCE : erreur ${response.status}`);

    const xml = await response.text();
    const match =
      xml.match(/<Cube[^>]*currency=['"]USD['"][^>]*rate=['"]([0-9.]+)['"]/i) ||
      xml.match(/<Cube[^>]*rate=['"]([0-9.]+)['"][^>]*currency=['"]USD['"]/i);
    const day = xml.match(/<Cube[^>]*time=['"](\d{4}-\d{2}-\d{2})['"]/i)?.[1] ?? null;

    const usdPerEur = match ? Number(match[1]) : Number.NaN;
    const rate = 1 / usdPerEur;

    // Garde-fou : un taux aberrant est ignoré.
    if (!(usdPerEur > 0) || !(rate > 0.4 && rate < 2.5)) throw new Error('taux BCE illisible');

    fxState.usdEur = rate;
    fxState.date = day;
    fxState.source = 'BCE';
    fxState.at = Date.now();
    console.log(`Change USD→EUR (BCE${day ? `, ${day}` : ''}) : 1 $ = ${rate.toFixed(4)} €`);
  } catch (error) {
    console.warn('Taux de change non rafraîchi :', error.message);
  }
}

/* ---------------------------------------------------------
   ALPACA : APPELS
   --------------------------------------------------------- */

function alpacaHeaders() {
  const apiKey = process.env.ALPACA_API_KEY;
  const secretKey = process.env.ALPACA_SECRET_KEY;
  if (!apiKey || !secretKey) return null;
  return { 'APCA-API-KEY-ID': apiKey, 'APCA-API-SECRET-KEY': secretKey };
}

/* File d'attente vers Alpaca : le plan gratuit autorise 200 requêtes / minute. On en utilise au plus ALPACA_RPM (170 par défaut),
   dont 40 sont RÉSERVÉES à l'affichage (graphiques, cours) : l'entraînement de Warren ne peut jamais les priver de passage.
   Un « 429 » est rejoué automatiquement après la pause demandée par Alpaca (en-tête Retry-After). */
const rl = { stamps: [], blockedUntil: 0, total: 0, retries: 0, waitedMs: 0 };
async function alpacaSlot(ui) {
  const cap = (Number(process.env.ALPACA_RPM) || 170) - (ui ? 0 : 40);
  const begin = Date.now();
  for (;;) {
    const now = Date.now();
    rl.stamps = rl.stamps.filter((t) => now - t < 60_000);
    if (now >= rl.blockedUntil && rl.stamps.length < cap) {
      rl.stamps.push(now);
      rl.total += 1;
      rl.waitedMs += now - begin;
      return;
    }
    const wait = Math.max(rl.blockedUntil - now, rl.stamps.length >= cap ? 60_000 - (now - rl.stamps[0]) : 0, 200);
    await new Promise((resolve) => setTimeout(resolve, Math.min(wait, 3000)));
  }
}

async function alpacaGet(url, { ui = false } = {}) {
  const headers = alpacaHeaders();

  if (!headers) {
    const error = new Error('Identifiants Alpaca absents du fichier .env.');
    error.status = 500;
    throw error;
  }

  for (let attempt = 0; ; attempt++) {
    await alpacaSlot(ui);
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(25_000) });

    if (response.status === 429 && attempt < 5) {
      const wait = Number(response.headers.get('retry-after')) || 4 * (attempt + 1);
      rl.blockedUntil = Date.now() + wait * 1000;
      rl.retries += 1;
      continue;
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(data.message || `Erreur Alpaca ${response.status}`);
      error.status = response.status;
      throw error;
    }

    return data;
  }
}

/** Bougies de plusieurs symboles en une requête (pagination incluse). */
async function fetchBarsMulti(symbols, timeframe, start, end, { maxPages = 10, ui = false, adjustment = 'raw' } = {}) {
  const out = {};
  let pageToken = null;
  let pages = 0;

  do {
    const url = new URL('https://data.alpaca.markets/v2/stocks/bars');
    url.searchParams.set('symbols', symbols.join(','));
    url.searchParams.set('timeframe', timeframe);
    url.searchParams.set('start', start.toISOString());
    url.searchParams.set('end', end.toISOString());
    url.searchParams.set('limit', '10000');
    url.searchParams.set('sort', 'asc');
    url.searchParams.set('feed', FEED);
    url.searchParams.set('adjustment', adjustment);
    if (pageToken) url.searchParams.set('page_token', pageToken);

    const data = await alpacaGet(url, { ui });

    for (const [symbol, list] of Object.entries(data.bars || {})) {
      (out[symbol] ||= []).push(...list);
    }

    pageToken = data.next_page_token || null;
    pages += 1;
  } while (pageToken && pages < maxPages);

  return out;
}

/* ---------------------------------------------------------
   COURS : CACHE PARTAGÉ
   --------------------------------------------------------- */

const quoteCache = new Map(); // symbol -> { price, time, prevClose, open, high, low, volume, at }
const quoteStatus = { ok: false, error: null, updatedAt: 0, polls: 0 };

function setQuote(symbol, built) {
  const before = quoteCache.get(symbol);

  quoteCache.set(symbol, {
    price: built.price,
    bid: built.bid ?? null,
    ask: built.ask ?? null,
    bidSize: built.bidSize ?? null,
    askSize: built.askSize ?? null,
    quoteTime: built.quoteTime ?? null,
    time: built.time ?? before?.time ?? null,
    prevClose: built.prevClose ?? before?.prevClose ?? null,
    open: built.open ?? before?.open,
    high: built.high ?? before?.high,
    low: built.low ?? before?.low,
    volume: built.volume ?? before?.volume,
    at: Date.now(),
  });
}

/* ----- Mode « delayed » : barres SIP, fin de fenêtre = maintenant − retard ----- */

async function pollDelayed() {
  const end = new Date(Date.now() - DELAY_MINUTES * 60_000);
  const dailyStart = new Date(end.getTime() - 10 * 86_400_000);
  const minuteStart = new Date(end.getTime() - 30 * 60_000);

  const [daily, minutes] = await Promise.all([
    fetchBarsMulti(SYMBOLS, '1Day', dailyStart, end),
    fetchBarsMulti(SYMBOLS, '1Min', minuteStart, end),
  ]);

  const endPastClose = !isRegularSession(end) && nyParts(end).minutes >= 960;

  for (const symbol of SYMBOLS) {
    const d = daily[symbol] ?? [];
    const m = (minutes[symbol] ?? []).filter((bar) => isRegularSession(new Date(bar.t)));

    const lastDaily = d[d.length - 1];
    const lastMinute = m[m.length - 1];

    if (!lastDaily && !lastMinute) continue;

    const dailyDay = lastDaily ? lastDaily.t.slice(0, 10) : null;
    const tradeDay = lastMinute ? nyDay.format(new Date(lastMinute.t)) : dailyDay;
    const sameSession = dailyDay !== null && tradeDay === dailyDay;

    // Après la clôture, le cours officiel est la clôture de la barre journalière.
    let price = lastMinute?.c ?? lastDaily?.c;
    if (sameSession && endPastClose && lastDaily) price = lastDaily.c;

    const prevBar = sameSession ? d[d.length - 2] : lastDaily;
    const prevClose = Number(prevBar?.c);

    if (!Number.isFinite(Number(price)) || Number(price) <= 0) continue;

    const built = {
      price: Number(price),
      time: lastMinute?.t ?? lastDaily?.t ?? null,
      prevClose: Number.isFinite(prevClose) && prevClose > 0 ? prevClose : null,
    };

    if (sameSession && lastDaily) {
      built.open = Number(lastDaily.o);
      built.high = Number(lastDaily.h);
      built.low = Number(lastDaily.l);
      built.volume = Number(lastDaily.v);
    }

    setQuote(symbol, built);
  }
}

/* ----- Modes « iex » et « realtime » : instantanés, une requête ----- */

function buildSnapshot(snap) {
  if (!snap) return null;

  const price = Number(snap.latestTrade?.p ?? snap.minuteBar?.c ?? snap.dailyBar?.c);
  if (!Number.isFinite(price) || price <= 0) return null;

  const tradeDay = snap.latestTrade?.t ? nyDay.format(new Date(snap.latestTrade.t)) : null;
  const dailyDay = snap.dailyBar?.t ? nyDay.format(new Date(snap.dailyBar.t)) : null;
  const sameSession = tradeDay !== null && tradeDay === dailyDay;

  const prevClose = Number(sameSession ? snap.prevDailyBar?.c : snap.dailyBar?.c);

  const bid = Number(snap.latestQuote?.bp);
  const ask = Number(snap.latestQuote?.ap);
  const quoteTime = snap.latestQuote?.t ? Date.parse(snap.latestQuote.t) : null;

  const out = {
    price,
    bid: bid > 0 && ask > 0 && ask >= bid ? bid : null,
    ask: bid > 0 && ask > 0 && ask >= bid ? ask : null,
    bidSize: Number(snap.latestQuote?.bs) || null,
    askSize: Number(snap.latestQuote?.as) || null,
    quoteTime,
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

/** Instantanés Alpaca par paquets de 150 valeurs (l'univers compte plusieurs centaines de titres). */
async function fetchSnapshots(feed = FEED) {
  const out = {};
  for (let i = 0; i < SYMBOLS.length; i += 150) {
    const url = new URL('https://data.alpaca.markets/v2/stocks/snapshots');
    url.searchParams.set('symbols', SYMBOLS.slice(i, i + 150).join(','));
    url.searchParams.set('feed', feed);
    const raw = await alpacaGet(url, { ui: true });
    Object.assign(out, raw.snapshots ?? raw);
  }
  return out;
}

async function pollSnapshots() {
  const data = await fetchSnapshots();

  for (const [symbol, snap] of Object.entries(data)) {
    const built = buildSnapshot(snap);
    if (built) setQuote(symbol, built);
  }
}

/* ----- Mode « hybrid » : prix IEX en direct + clôtures SIP de référence ----- */

const dailyRefs = new Map(); // symbol -> { price, prevClose, open, high, low, volume }
let refsKey = '';
let refsAt = 0;

function sessionState(now) {
  const { weekday, minutes } = nyParts(new Date(now));
  const weekdayNow = weekday !== 'Sat' && weekday !== 'Sun';
  // La clôture officielle n'est lisible qu'après 16h00 + retard SIP.
  const settled = 960 + DELAY_MINUTES + 1;

  if (weekdayNow && minutes >= 570 && minutes < settled) return 'live';
  if (weekdayNow && minutes >= settled) return 'after';
  return 'closed';
}

async function refreshDailyRefs(now, state) {
  const end = new Date(now - DELAY_MINUTES * 60_000);
  const start = new Date(end.getTime() - 14 * 86_400_000);
  const daily = await fetchBarsMulti(SYMBOLS, '1Day', start, end);
  const today = nyDay.format(new Date(now));

  for (const symbol of SYMBOLS) {
    const bars = (daily[symbol] ?? []).map((bar) => ({ ...bar, day: bar.t.slice(0, 10) }));

    // Séances terminées : la barre du jour n'est complète qu'après la clôture.
    const done = bars.filter(
      (bar) => bar.day < today || (state === 'after' && bar.day === today),
    );
    if (done.length === 0) continue;

    const last = done[done.length - 1];
    const before = done[done.length - 2];
    const todayBar = bars.find((bar) => bar.day === today);

    if (state === 'live') {
      dailyRefs.set(symbol, {
        price: Number(last.c),
        prevClose: Number(last.c),
        open: todayBar ? Number(todayBar.o) : undefined,
        high: todayBar ? Number(todayBar.h) : undefined,
        low: todayBar ? Number(todayBar.l) : undefined,
        volume: todayBar ? Number(todayBar.v) : undefined,
      });
    } else {
      dailyRefs.set(symbol, {
        price: Number(last.c),
        prevClose: before ? Number(before.c) : null,
        open: Number(last.o),
        high: Number(last.h),
        low: Number(last.l),
        volume: Number(last.v),
      });
    }
  }
}

async function ensureDailyRefs(now, state) {
  const key = `${state}|${nyDay.format(new Date(now))}`;
  const ttl = state === 'live' ? 5 * 60_000 : 30 * 60_000;

  if (key === refsKey && now - refsAt < ttl) return;

  try {
    await refreshDailyRefs(now, state);
    refsKey = key;
    refsAt = now;
  } catch (error) {
    if (dailyRefs.size === 0) throw error;
    console.warn('Références SIP non rafraîchies :', error.message);
    refsKey = key;
    refsAt = now - ttl + 30_000; // nouvel essai dans 30 s
  }
}

async function pollHybrid() {
  const now = Date.now();
  const state = sessionState(now);

  await ensureDailyRefs(now, state);

  let snaps = {};

  if (state === 'live') {
    snaps = await fetchSnapshots('iex');
  }

  for (const symbol of SYMBOLS) {
    const ref = dailyRefs.get(symbol);
    if (!ref) continue;

    const trade = snaps[symbol]?.latestTrade;
    const last = Number(trade?.p);
    const price = state === 'live' && Number.isFinite(last) && last > 0 ? last : ref.price;

    setQuote(symbol, {
      price,
      time: trade?.t ?? null,
      prevClose: ref.prevClose,
      open: ref.open,
      high: ref.high,
      low: ref.low,
      volume: ref.volume,
    });
  }
}

/* ---------------------------------------------------------
   INDICES : niveau = cours de l'ETF × facteur
   Facteur recalibré une fois par jour avec la clôture officielle de
   l'indice (FMP, plan gratuit) ÷ la clôture de l'ETF le même jour.
   --------------------------------------------------------- */

const FMP_KEY = process.env.FMP_API_KEY || '';

const INDEX_ETFS = {
  SPY: { fmp: '^GSPC', fallback: 10 },
  DIA: { fmp: '^DJI', fallback: 100 },
  IWM: { fmp: '^RUT', fallback: 10 },
  QQQ: { fmp: '^NDX', fallback: 41 },
};

const indexFactors = {}; // etf -> { factor, day }
let indexNextTry = 0;

async function fmpCloses(symbol) {
  const url = new URL('https://financialmodelingprep.com/stable/historical-price-eod/light');
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('apikey', FMP_KEY);

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const data = await response.json().catch(() => null);

  if (!response.ok || !Array.isArray(data)) {
    throw new Error(`FMP ${symbol} : erreur ${response.status}`);
  }

  const closes = new Map();

  for (const row of data) {
    const price = Number(row?.price);
    if (typeof row?.date === 'string' && price > 0) closes.set(row.date.slice(0, 10), price);
  }

  return closes;
}

/** Clôtures journalières d'un indice via Yahoo (sans clé) : repli quand FMP refuse (offre gratuite). */
async function yahooCloses(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`;
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TradingStation/1.0)' },
    signal: AbortSignal.timeout(12_000),
  });
  const data = await response.json().catch(() => null);
  const result = data?.chart?.result?.[0];

  if (!response.ok || !result?.timestamp) throw new Error(`Yahoo ${symbol} : erreur ${response.status}`);

  const closes = new Map();
  const values = result.indicators?.quote?.[0]?.close ?? [];

  result.timestamp.forEach((ts, i) => {
    const price = Number(values[i]);
    if (price > 0) closes.set(new Date(ts * 1000).toISOString().slice(0, 10), price);
  });

  return closes;
}

async function indexCloses(symbol) {
  if (FMP_KEY) {
    try {
      return await fmpCloses(symbol);
    } catch {
      // Offre FMP limitée : on passe à Yahoo.
    }
  }
  return yahooCloses(symbol);
}

async function calibrateIndexFactors(now) {
  if (now < indexNextTry) return;

  indexNextTry = now + 2 * 3600_000; // en cas d'échec : nouvel essai dans 2 h

  const today = nyDay.format(new Date(now));
  const end = new Date(now - DELAY_MINUTES * 60_000);
  const start = new Date(end.getTime() - 14 * 86_400_000);
  const etfBars = await fetchBarsMulti(Object.keys(INDEX_ETFS), '1Day', start, end);

  let ok = 0;

  for (const [etf, cfg] of Object.entries(INDEX_ETFS)) {
    try {
      const indexClosesMap = await indexCloses(cfg.fmp);
      const etfCloses = new Map(
        (etfBars[etf] ?? []).map((bar) => [bar.t.slice(0, 10), Number(bar.c)]),
      );

      // Dernière séance terminée présente dans les deux sources.
      const day = [...indexClosesMap.keys()]
        .filter((d) => d < today && etfCloses.has(d))
        .sort()
        .pop();
      if (!day) continue;

      const factor = indexClosesMap.get(day) / etfCloses.get(day);

      // Garde-fou : un facteur très éloigné de la valeur attendue est rejeté.
      if (!(factor > 0) || Math.abs(factor / cfg.fallback - 1) > 0.1) {
        console.warn(`Facteur ${etf} rejeté : ${factor}`);
        continue;
      }

      indexFactors[etf] = { factor, day };
      ok += 1;
    } catch (error) {
      console.warn('Calibration des indices :', error.message);
    }
  }

  if (ok > 0) indexNextTry = now + 6 * 3600_000;
}

function indexFactorsPayload() {
  const out = {};

  for (const [etf, cfg] of Object.entries(INDEX_ETFS)) {
    const calibrated = indexFactors[etf];
    out[etf] = {
      factor: calibrated?.factor ?? cfg.fallback,
      exact: Boolean(calibrated),
      day: calibrated?.day ?? null,
    };
  }

  return out;
}

/* ---------------------------------------------------------
   BOUCLE DE COURS
   --------------------------------------------------------- */

let pollBackoff = 0;

async function pollLoop() {
  const started = Date.now();

  try {
    if (MODE === 'delayed') {
      await pollDelayed();
    } else if (MODE === 'hybrid') {
      try {
        await pollHybrid();
      } catch (error) {
        console.warn('Mode hybrid indisponible, repli sur le flux différé :', error.message);
        await pollDelayed();
      }
    } else {
      await pollSnapshots();
    }

    quoteStatus.ok = true;
    quoteStatus.error = null;
    quoteStatus.updatedAt = Date.now();
    quoteStatus.polls += 1;
    pollBackoff = 0;

    runEngine();

    void calibrateIndexFactors(Date.now()).catch((error) =>
      console.warn('Calibration des indices :', error.message),
    );
  } catch (error) {
    quoteStatus.ok = false;
    quoteStatus.error = error.message;
    pollBackoff = Math.min(pollBackoff === 0 ? 2000 : pollBackoff * 2, POLL_MAX_BACKOFF_MS);
    console.warn('Cours indisponibles :', error.message);
  }

  const interval = getMarketStatus(Date.now()).open ? POLL_OPEN_MS : POLL_CLOSED_MS;
  const wait = Math.max(pollBackoff, interval - (Date.now() - started), 250);

  setTimeout(pollLoop, wait);
}

/* ---------------------------------------------------------
   HISTORIQUE (bougies) : cache court + requêtes dédoublonnées
   --------------------------------------------------------- */

const HISTORY_TTL_MS = 15_000;
const BG_DAYS = { '1min': 5, '5min': 12, '15min': 25, '30min': 45, '1h': 70, '2h': 120, '4h': 260 };
const historyCache = new Map();
const historyInflight = new Map();

async function buildHistory(symbol, interval, { ui = true } = {}) {
  const settings = { ...INTERVALS[interval] };
  // Warren n'a besoin que de la fin de l'historique : fenêtres courtes = bien moins de requêtes.
  if (!ui && BG_DAYS[interval]) {
    settings.days = BG_DAYS[interval];
    delete settings.years;
  }

  const end = new Date(Date.now() - DELAY_MINUTES * 60_000);
  const start = new Date(end);

  if (settings.years) start.setUTCFullYear(start.getUTCFullYear() - settings.years);
  if (settings.days) start.setUTCDate(start.getUTCDate() - settings.days);

  // Cause de l'erreur « Limite de pages atteinte » en 1 h / 4 h : Alpaca renvoie, sur une longue
  // période intraday, un grand nombre de pages presque vides (le curseur avance par tranches de
  // temps, pas par paquets de 10 000 bougies) et l'ancien plafond de 10 pages était dépassé.
  // Correction : la période est découpée en fenêtres indépendantes, téléchargées en parallèle,
  // chacune paginée avec un plafond large, puis fusionnées et dédoublonnées. Aucun historique n'est raccourci.
  const intraday = INTRADAY.includes(interval);
  const windowDays = intraday ? 45 : 36500;
  const windows = [];
  for (let cursor = new Date(start); cursor < end; ) {
    const next = new Date(Math.min(end.getTime(), cursor.getTime() + windowDays * 86400_000));
    windows.push([new Date(cursor), next]);
    cursor = next;
  }

  let pages = 0;

  async function fetchWindow([from, to]) {
    const baseUrl = new URL(`https://data.alpaca.markets/v2/stocks/${encodeURIComponent(symbol)}/bars`);
    baseUrl.searchParams.set('timeframe', settings.timeframe);
    baseUrl.searchParams.set('start', from.toISOString());
    baseUrl.searchParams.set('end', to.toISOString());
    baseUrl.searchParams.set('limit', '10000');
    baseUrl.searchParams.set('sort', 'asc');
    baseUrl.searchParams.set('feed', FEED);
    // « split » : comme TradingView par défaut.
    baseUrl.searchParams.set('adjustment', 'split');

    const out = [];
    let pageToken = null;
    let n = 0;

    do {
      const url = new URL(baseUrl);
      if (pageToken) url.searchParams.set('page_token', pageToken);
      const data = await alpacaGet(url, { ui });

      if (!Array.isArray(data.bars)) {
        const error = new Error('Réponse Alpaca invalide.');
        error.status = 502;
        throw error;
      }

      out.push(...data.bars);
      pageToken = data.next_page_token || null;
      n += 1;
      pages += 1;

      if (n >= 60 && pageToken) {
        const error = new Error('Historique trop fragmenté chez le fournisseur : réessaie dans un instant.');
        error.status = 502;
        throw error;
      }
    } while (pageToken);

    return out;
  }

  const parts = new Array(windows.length);
  let nextWindow = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, windows.length) }, async () => {
      while (nextWindow < windows.length) {
        const i = nextWindow++;
        parts[i] = await fetchWindow(windows[i]);
      }
    }),
  );

  const seenTimes = new Set();
  const allBars = parts.flat().filter((item) => {
    if (seenTimes.has(item.t)) return false;
    seenTimes.add(item.t);
    return true;
  });
  allBars.sort((a, b) => (a.t < b.t ? -1 : 1));

  const candles = allBars.map((item) => ({
    time: INTRADAY.includes(interval)
      ? Math.floor(new Date(item.t).getTime() / 1000)
      : item.t.slice(0, 10),
    open: Number(item.o),
    high: Number(item.h),
    low: Number(item.l),
    close: Number(item.c),
    volume: Number(item.v) || 0,
  }));

  return {
    symbol,
    interval,
    candles,
    count: candles.length,
    pages,
    serverVersion: 'station-3',
    source: `Alpaca ${FEED.toUpperCase()}${DELAY_MINUTES ? ` (retard ${DELAY_MINUTES} min)` : ''}`,
  };
}

async function loadHistory(symbol, interval, { ui = false } = {}) {
  // Séances quotidiennes : lues dans la réserve compacte (rafraîchie en bloc), sans aucun appel réseau.
  if (interval === '1day' && dailyStore.has(symbol)) {
    if (Date.now() - dailyMeta.at > DAILY_STALE_MS && !dailyMeta.running) void bulkRefreshDaily({ full: false });
    return dailyBody(symbol);
  }

  const key = `${symbol}|${interval}`;
  const cached = historyCache.get(key);

  const fast = ['1min', '2min', '3min', '5min'].includes(interval);
  const ttl = INTRADAY.includes(interval) && !fast ? (ui ? 45_000 : 240_000) : fast && !ui ? 90_000 : HISTORY_TTL_MS;
  if (cached && Date.now() - cached.at < ttl) return cached.body;
  if (historyInflight.has(key)) return historyInflight.get(key);

  const promise = buildHistory(symbol, interval, { ui })
    .then((body) => {
      historyCache.set(key, { at: Date.now(), body });

      if (historyCache.size > 300) {
        historyCache.delete(historyCache.keys().next().value);
      }

      return body;
    })
    .finally(() => historyInflight.delete(key));

  historyInflight.set(key, promise);
  return promise;
}

/* ---------------------------------------------------------
   RÉSERVE QUOTIDIENNE : tout l'univers en quelques dizaines de requêtes
   Un chargement complet au démarrage (≈ 10 ans, par paquets de 50 valeurs), puis un rafraîchissement
   léger (12 derniers jours) toutes les 30 minutes. Warren lit ensuite ses 650 valeurs en mémoire, sans réseau.
   Stockage compact (Float32) : ~45 Mo pour 650 valeurs sur 10 ans.
   --------------------------------------------------------- */

const dailyStore = new Map(); // symbole -> { ymd:Int32Array, o,h,l,c,v:Float32Array }
const dailyMeta = { at: 0, running: false, fullAt: 0, loaded: 0, requests: 0, lastError: '', startedAt: 0, durationMs: 0 };
const DAILY_STALE_MS = 30 * 60_000;
const DAILY_START = process.env.DAILY_HISTORY_START || '2016-01-04';

const ymdOf = (iso) => Number(iso.slice(0, 10).replaceAll('-', ''));
const isoOf = (ymd) => `${Math.floor(ymd / 10000)}-${String(Math.floor(ymd / 100) % 100).padStart(2, '0')}-${String(ymd % 100).padStart(2, '0')}`;

function mergeDaily(symbol, bars) {
  const map = new Map();
  const old = dailyStore.get(symbol);
  if (old) for (let i = 0; i < old.ymd.length; i++) map.set(old.ymd[i], [old.o[i], old.h[i], old.l[i], old.c[i], old.v[i]]);
  for (const b of bars) map.set(ymdOf(b.t), [Number(b.o), Number(b.h), Number(b.l), Number(b.c), Number(b.v) || 0]);
  const keys = [...map.keys()].sort((a, b) => a - b);
  const n = keys.length;
  const entry = { ymd: new Int32Array(n), o: new Float32Array(n), h: new Float32Array(n), l: new Float32Array(n), c: new Float32Array(n), v: new Float32Array(n) };
  keys.forEach((k, i) => {
    const [o, h, l, c, v] = map.get(k);
    entry.ymd[i] = k; entry.o[i] = o; entry.h[i] = h; entry.l[i] = l; entry.c[i] = c; entry.v[i] = v;
  });
  dailyStore.set(symbol, entry);
}

function dailyBody(symbol) {
  const e = dailyStore.get(symbol);
  const candles = [];
  for (let i = 0; i < e.ymd.length; i++) {
    candles.push({ time: isoOf(e.ymd[i]), open: e.o[i], high: e.h[i], low: e.l[i], close: e.c[i], volume: e.v[i] });
  }
  return { symbol, interval: '1day', candles, count: candles.length, pages: 0, serverVersion: 'station-3', source: `Alpaca ${FEED.toUpperCase()} (réserve quotidienne)` };
}

async function bulkRefreshDaily({ full }) {
  if (dailyMeta.running) return;
  dailyMeta.running = true;
  dailyMeta.startedAt = Date.now();
  const before = rl.total;
  try {
    const end = new Date(Date.now() - DELAY_MINUTES * 60_000);
    const start = full ? new Date(`${DAILY_START}T00:00:00Z`) : new Date(end.getTime() - 12 * 86_400_000);
    const chunk = full ? 40 : 150;
    let loaded = 0;
    for (let i = 0; i < SYMBOLS.length; i += chunk) {
      const part = SYMBOLS.slice(i, i + chunk);
      const bars = await fetchBarsMulti(part, '1Day', start, end, { maxPages: 60, adjustment: 'split' });
      for (const symbol of part) {
        if (bars[symbol]?.length) { mergeDaily(symbol, bars[symbol]); loaded += 1; }
      }
    }
    dailyMeta.at = Date.now();
    if (full) dailyMeta.fullAt = Date.now();
    dailyMeta.loaded = dailyStore.size;
    dailyMeta.lastError = '';
    console.log(`Réserve quotidienne ${full ? 'complète' : 'mise à jour'} : ${dailyStore.size} valeurs, ${rl.total - before} requêtes, ${Math.round((Date.now() - dailyMeta.startedAt) / 1000)} s.`);
  } catch (error) {
    dailyMeta.lastError = error.message;
    console.warn('Réserve quotidienne : ', error.message);
  } finally {
    dailyMeta.requests += rl.total - before;
    dailyMeta.durationMs = Date.now() - dailyMeta.startedAt;
    dailyMeta.running = false;
  }
}

app.get('/api/history', async (req, res) => {
  try {
    const symbol = String(req.query.symbol || 'AAPL').toUpperCase();
    const interval = String(req.query.interval || '1month');

    if (!/^[A-Z0-9._-]{1,20}$/.test(symbol)) return bad(res, 'Symbole invalide.');
    if (!INTERVALS[interval]) return bad(res, 'Intervalle invalide.');

    sendJson(req, res, await loadHistory(symbol, interval, { ui: true }));
  } catch (error) {
    console.error('Erreur historique :', error.message);
    bad(res, error.message || 'Erreur interne du serveur.', error.status === 429 ? 429 : 502);
  }
});

/* ---------------------------------------------------------
   COURS POUR LE NAVIGATEUR : lecture du cache, aucun appel Alpaca
   --------------------------------------------------------- */

app.get('/api/snapshots', (req, res) => {
  const symbols = Array.from(
    new Set(
      String(req.query.symbols || '')
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean),
    ),
  );

  if (
    symbols.length === 0 ||
    symbols.length > 900 ||
    !symbols.every((item) => /^[A-Z0-9._-]{1,20}$/.test(item))
  ) {
    return bad(res, 'Liste de symboles invalide.');
  }

  if (quoteCache.size === 0) {
    return bad(res, quoteStatus.error || 'Cours en cours de chargement…', 503);
  }

  const snapshots = {};

  for (const symbol of symbols) {
    const q = quoteCache.get(symbol);
    if (!q) continue;

    snapshots[symbol] = {
      price: q.price,
      time: q.time,
      prevClose: q.prevClose,
      open: q.open,
      high: q.high,
      low: q.low,
      volume: q.volume,
      bid: q.bid ?? null,
      ask: q.ask ?? null,
      bidSize: q.bidSize ?? null,
      askSize: q.askSize ?? null,
    };
  }

  sendJson(req, res, {
    feed: FEED,
    mode: MODE,
    delayMinutes: PRICE_DELAY_MINUTES,
    updatedAt: quoteStatus.updatedAt,
    usdEur: fxState.usdEur,
    indexFactors: indexFactorsPayload(),
    snapshots,
  });
});

app.get('/api/status', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    mode: MODE,
    feed: FEED,
    delayMinutes: PRICE_DELAY_MINUTES,
    market: getMarketStatus(Date.now()),
    quotes: quoteCache.size,
    quotesOk: quoteStatus.ok,
    quotesError: quoteStatus.error,
    updatedAt: quoteStatus.updatedAt,
    accounts: accounts.size,
    storage: pool ? 'postgresql' : 'fichiers',
    role: isPrimary ? 'leader' : 'veille',
    alpaca: { requestsLastMinute: rl.stamps.filter((t) => Date.now() - t < 60_000).length, total: rl.total, retries429: rl.retries, waitedSeconds: Math.round(rl.waitedMs / 1000), limitPerMinute: Number(process.env.ALPACA_RPM) || 170 },
    dailyStore: { symbols: dailyStore.size, universe: SYMBOLS.length, lastRefresh: dailyMeta.at || null, fullLoad: dailyMeta.fullAt || null, running: dailyMeta.running, lastError: dailyMeta.lastError },
    fx: { usdEur: fxState.usdEur, source: fxState.source, date: fxState.date },
  });
});


/* =========================================================
   MOTEUR DU PORTEFEUILLE
   ========================================================= */

const STARTING_CASH = 100000;
const LEVERAGES = [1, 2, 3, 5, 10, 20, 50, 100, 200, 300, 500];
const ORDER_TYPES = ['MARCHÉ', 'LIMITE', 'STOP', 'STOP-LIMITE'];

const SPREAD_RATE = 0.0004;
const HALF_SPREAD = SPREAD_RATE / 2;
const FEE_RATE = 0.0005;
const MIN_FEE_EUR = 1;
const FINANCING_RATE = 0.06;
const FINANCING_STEP_MS = 60_000;
const YEAR_MS = 365 * 24 * 3600 * 1000;
const LIQ_RATIO = 0.2;

const MAX_TRADES = 500;
const MAX_ORDERS = 400;
const MAX_EQUITY_POINTS = 3000;
const MAX_NOTICES = 100;
const MAX_ACCOUNTS = 500;
/* Comptes tenus par le serveur (robots) : pseudos interdits aux joueurs. */
const BOT_PSEUDOS = new Set([(process.env.BOT_PSEUDO || 'Warren').trim().toLowerCase()]);
const EPS = 1e-9;

const askOf = (price) => price * (1 + HALF_SPREAD);
const bidOf = (price) => price * (1 - HALF_SPREAD);
const feeFor = (notionalEUR) => Math.max(MIN_FEE_EUR, notionalEUR * FEE_RATE);

const positionPnL = (position, fx) =>
  (position.lastPriceUSD * fx - position.averagePriceEUR) * position.quantity;

function totalEquityOf(portfolio, fx) {
  let margin = 0;
  let pnl = 0;

  for (const position of portfolio.positions) {
    margin += position.marginEUR;
    pnl += positionPnL(position, fx);
  }

  return portfolio.cashEUR + margin + pnl;
}

function emptyPortfolio() {
  return {
    cashEUR: STARTING_CASH,
    realizedPnL: 0,
    feesPaidEUR: 0,
    positions: [],
    orders: [],
    trades: [],
  };
}

const executedIds = (portfolio) =>
  new Set(portfolio.orders.filter((order) => order.status === 'EXÉCUTÉ').map((order) => order.id));

/**
 * Exécute un ordre au prix donné : ouverture, renforcement, réduction,
 * clôture et retournement (long ↔ short). Frais prélevés sur les liquidités.
 * Protection contre le solde négatif : une perte ne dépasse jamais la marge
 * de la partie clôturée.
 */
function applyFill(portfolio, orderId, fillUSD, fx, now, reason) {
  const order = portfolio.orders.find((item) => item.id === orderId);

  if (!order) return { portfolio, ok: false, message: 'Ordre introuvable.' };

  const patchOrder = (patch) =>
    portfolio.orders.map((item) => (item.id === orderId ? { ...item, ...patch } : item));

  const reject = (message) => ({
    portfolio: { ...portfolio, orders: patchOrder({ status: 'REJETÉ', note: message }) },
    ok: false,
    message: `Ordre rejeté : ${message}`,
  });

  if (!(fillUSD > 0) || !(fx > 0)) return reject('prix ou taux de conversion invalide.');

  const quantity = order.quantity;
  const direction = order.side === 'ACHAT' ? 1 : -1;
  const existing = portfolio.positions.find((item) => item.symbol === order.symbol);

  const closesExisting = !!existing && Math.sign(existing.quantity) !== direction;
  const closingQty = closesExisting ? Math.min(quantity, Math.abs(existing.quantity)) : 0;
  const openingQty = quantity - closingQty;

  const fillEUR = fillUSD * fx;
  const fee = feeFor(quantity * fillEUR);

  let cash = portfolio.cashEUR - fee;
  let realized = portfolio.realizedPnL;
  let trades = portfolio.trades;
  let current = existing ?? null;

  if (existing && closingQty > 0) {
    const absQty = Math.abs(existing.quantity);
    const fraction = closingQty / absQty;
    const releasedMargin = existing.marginEUR * fraction;

    let pnl = (fillEUR - existing.averagePriceEUR) * closingQty * Math.sign(existing.quantity);
    if (pnl < -releasedMargin) pnl = -releasedMargin; // pas de solde négatif

    cash += releasedMargin + pnl;
    realized += pnl;

    trades = [
      {
        id: newId(),
        symbol: existing.symbol,
        name: existing.name,
        direction: existing.quantity > 0 ? 'LONG' : 'SHORT',
        quantity: closingQty,
        entryUSD: existing.averagePriceUSD,
        exitUSD: fillUSD,
        pnlEUR: pnl,
        feesEUR: fee * (closingQty / quantity),
        openedAt: existing.openedAt,
        closedAt: now,
        reason: reason ?? order.type,
      },
      ...trades,
    ].slice(0, MAX_TRADES);

    const left = absQty - closingQty;

    current =
      left > EPS
        ? {
            ...existing,
            quantity: Math.sign(existing.quantity) * left,
            marginEUR: existing.marginEUR - releasedMargin,
            lastPriceUSD: fillUSD,
          }
        : null;
  }

  if (openingQty > EPS) {
    const requiredMargin = (openingQty * fillEUR) / order.leverage;

    if (requiredMargin > cash) return reject('liquidités insuffisantes (marge + frais).');

    cash -= requiredMargin;

    if (current && Math.sign(current.quantity) === direction) {
      const oldQty = Math.abs(current.quantity);
      const newQty = oldQty + openingQty;

      current = {
        ...current,
        quantity: direction * newQty,
        averagePriceUSD: (current.averagePriceUSD * oldQty + fillUSD * openingQty) / newQty,
        averagePriceEUR: (current.averagePriceEUR * oldQty + fillEUR * openingQty) / newQty,
        lastPriceUSD: fillUSD,
        marginEUR: current.marginEUR + requiredMargin,
        leverage: (current.leverage * oldQty + order.leverage * openingQty) / newQty,
        stopLoss: order.stopLoss ?? current.stopLoss,
        takeProfit: order.takeProfit ?? current.takeProfit,
        trailingPct: order.trailingPct ?? current.trailingPct,
        extremePrice: current.extremePrice ?? fillUSD,
      };
    } else {
      current = {
        symbol: order.symbol,
        name: order.name,
        quantity: direction * openingQty,
        averagePriceUSD: fillUSD,
        averagePriceEUR: fillEUR,
        lastPriceUSD: fillUSD,
        marginEUR: requiredMargin,
        leverage: order.leverage,
        openedAt: now,
        financedAt: now,
        stopLoss: order.stopLoss,
        takeProfit: order.takeProfit,
        trailingPct: order.trailingPct,
        extremePrice: order.trailingPct ? fillUSD : undefined,
      };
    }
  }

  const positions = portfolio.positions.filter((item) => item.symbol !== order.symbol);
  if (current) positions.push(current);

  const verb = direction === 1 ? 'Achat' : 'Vente';

  return {
    portfolio: {
      ...portfolio,
      cashEUR: cash,
      realizedPnL: realized,
      feesPaidEUR: portfolio.feesPaidEUR + fee,
      positions,
      trades,
      orders: patchOrder({
        status: 'EXÉCUTÉ',
        executionPrice: fillUSD,
        feeEUR: fee,
        ...(reason ? { note: reason } : {}),
      }),
    },
    ok: true,
    message: `${verb} de ${numFmt.format(quantity)} ${order.symbol} exécuté à ${usdFmt.format(fillUSD)} (frais ${eurFmt.format(fee)}).`,
  };
}

/** Clôture complète d'une position au prix de marché (écart achat/vente appliqué). */
function closePosition(portfolio, position, midPrice, fx, now, reason, isRealQuote = false) {
  const closingLong = position.quantity > 0;

  const order = {
    id: newId(),
    symbol: position.symbol,
    name: position.name,
    side: closingLong ? 'VENTE' : 'ACHAT',
    type: 'MARCHÉ',
    quantity: Math.abs(position.quantity),
    leverage: position.leverage,
    stopTriggered: false,
    status: 'EN ATTENTE',
    note: reason,
    createdAt: new Date(now).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }),
  };

  const withOrder = {
    ...portfolio,
    orders: [order, ...portfolio.orders].slice(0, MAX_ORDERS),
  };

  const fill = isRealQuote ? midPrice : closingLong ? bidOf(midPrice) : askOf(midPrice); // cours réel déjà au bid / à l'ask

  return applyFill(withOrder, order.id, fill, fx, now, reason);
}

/**
 * Appelé à chaque nouveau cours :
 *  1. réévalue les positions et prélève le coût de financement ;
 *  2. exécute les ordres en attente dont la condition est remplie ;
 *  3. met à jour les stops suiveurs, puis déclenche stop-loss,
 *     take-profit et liquidations.
 */
function processPortfolio(input, quotes, fx, canTrade, now) {
  let portfolio = input;
  const notices = [];

  // 1. Valorisation et financement
  let cash = portfolio.cashEUR;
  let fees = portfolio.feesPaidEUR;
  let touched = false;

  const marked = portfolio.positions.map((position) => {
    let next = position;
    const quote = quotes[position.symbol];

    if (quote && quote.last !== position.lastPriceUSD) {
      next = { ...next, lastPriceUSD: quote.last };
    }

    const elapsed = now - position.financedAt;

    if (elapsed >= FINANCING_STEP_MS) {
      const borrowed =
        Math.abs(next.quantity) * next.lastPriceUSD * fx * (1 - 1 / next.leverage);
      // Le financement ne peut pas rendre les liquidités négatives.
      const cost = Math.min(borrowed * FINANCING_RATE * (elapsed / YEAR_MS), Math.max(cash, 0));

      next = { ...next, financedAt: now };

      if (cost > 0) {
        cash -= cost;
        fees += cost;
      }
    }

    if (next !== position) touched = true;
    return next;
  });

  if (touched) {
    portfolio = { ...portfolio, cashEUR: cash, feesPaidEUR: fees, positions: marked };
  }

  if (!canTrade) return { portfolio, notices };

  // 2. Ordres en attente
  const pending = portfolio.orders
    .filter((order) => order.status === 'EN ATTENTE')
    .sort((a, b) => a.id - b.id);

  for (const original of pending) {
    const quote = quotes[original.symbol];
    if (!quote) continue;

    const order = portfolio.orders.find((item) => item.id === original.id);
    if (!order || order.status !== 'EN ATTENTE') continue;

    const mid = quote.last;
    const buying = order.side === 'ACHAT';
    const executable = buying ? (quote.ask ?? askOf(mid)) : (quote.bid ?? bidOf(mid));

    const limitOk = () =>
      buying
        ? executable <= (order.limitPrice ?? 0)
        : executable >= (order.limitPrice ?? Infinity);

    const stopHit = () =>
      buying ? mid >= (order.triggerPrice ?? Infinity) : mid <= (order.triggerPrice ?? 0);

    let ready = false;

    if (order.type === 'MARCHÉ') ready = true;
    else if (order.type === 'LIMITE') ready = limitOk();
    else if (order.type === 'STOP') ready = stopHit();
    else if (order.type === 'STOP-LIMITE') {
      const triggered = order.stopTriggered || stopHit();

      if (triggered && !order.stopTriggered) {
        portfolio = {
          ...portfolio,
          orders: portfolio.orders.map((item) =>
            item.id === order.id ? { ...item, stopTriggered: true } : item,
          ),
        };
        notices.push({
          kind: 'info',
          text: `${order.symbol} : stop touché, l’ordre limite est maintenant actif.`,
        });
      }

      ready = triggered && limitOk();
    }

    if (!ready) continue;

    const result = applyFill(portfolio, order.id, executable, fx, now);

    portfolio = result.portfolio;
    notices.push({ kind: result.ok ? 'success' : 'error', text: result.message });
  }

  // 3. Stops suiveurs, stop-loss, take-profit, liquidation
  for (const snapshot of [...portfolio.positions]) {
    let position = portfolio.positions.find((item) => item.symbol === snapshot.symbol);
    const quote = quotes[snapshot.symbol];

    if (!position || !quote) continue;

    const mid = quote.last;
    const long = position.quantity > 0;
    // Une sortie se fait au bid (position longue) ou à l'ask (position courte) : c'est ce prix qui déclenche les stops.
    const exitPx = long ? (quote.bid ?? mid) : (quote.ask ?? mid);

    // Stop suiveur : suit le plus haut (long) ou le plus bas (short) atteint,
    // et ne recule jamais.
    if (position.trailingPct > 0) {
      const previous = position.extremePrice ?? position.averagePriceUSD;
      const extreme = long ? Math.max(previous, mid) : Math.min(previous, mid);
      const trail = long
        ? extreme * (1 - position.trailingPct / 100)
        : extreme * (1 + position.trailingPct / 100);

      const stop =
        position.stopLoss === undefined
          ? trail
          : long
            ? Math.max(position.stopLoss, trail)
            : Math.min(position.stopLoss, trail);

      if (extreme !== position.extremePrice || stop !== position.stopLoss) {
        const updated = { ...position, extremePrice: extreme, stopLoss: stop };

        portfolio = {
          ...portfolio,
          positions: portfolio.positions.map((item) =>
            item.symbol === updated.symbol ? updated : item,
          ),
        };
        position = updated;
      }
    }

    let reason = null;

    if (
      position.stopLoss !== undefined &&
      (long ? exitPx <= position.stopLoss : exitPx >= position.stopLoss)
    ) {
      reason = position.trailingPct > 0 ? 'Stop suiveur déclenché' : 'Stop-loss déclenché';
    } else if (
      position.takeProfit !== undefined &&
      (long ? exitPx >= position.takeProfit : exitPx <= position.takeProfit)
    ) {
      reason = 'Take-profit atteint';
    } else {
      const pnl = positionPnL({ ...position, lastPriceUSD: mid }, fx);

      if (position.marginEUR + pnl <= position.marginEUR * LIQ_RATIO) {
        reason = 'Liquidation : marge insuffisante';
      }
    }

    if (!reason) continue;

    const result = closePosition(portfolio, position, quote.bid || quote.ask ? exitPx : mid, fx, now, reason, Boolean(quote.bid || quote.ask));

    portfolio = result.portfolio;
    notices.push({
      kind: reason.startsWith('Take') ? 'success' : 'error',
      text: `${position.symbol} · ${reason}. ${result.message}`,
    });
  }

  return { portfolio, notices };
}

/* =========================================================
   STOCKAGE : fichiers (défaut) ou PostgreSQL (DATABASE_URL)
   ========================================================= */

let pool = null;

async function initStorage() {
  if (!process.env.DATABASE_URL) return;

  let pg;

  try {
    pg = (await import('pg')).default;
  } catch {
    console.error('DATABASE_URL est défini mais le module « pg » est absent : lance « npm i pg ».');
    process.exit(1);
  }

  pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    max: 4,
  });

  await pool.query(
    `CREATE TABLE IF NOT EXISTS accounts (
       pseudo TEXT PRIMARY KEY,
       data JSONB NOT NULL,
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );
  await ensureLeaderTable(pool);
  await warrenDb.init(pool);
}

async function storeLoadAll() {
  if (pool) {
    const { rows } = await pool.query('SELECT data FROM accounts');
    return rows.map((row) => row.data);
  }

  const list = [];

  for (const file of fs.readdirSync(DATA_DIR)) {
    if (!file.endsWith('.json')) continue;

    try {
      list.push(JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')));
    } catch (error) {
      console.warn(`Compte illisible (${file}) :`, error.message);
    }
  }

  return list;
}

async function storeSave(account) {
  if (pool) {
    await pool.query(
      `INSERT INTO accounts (pseudo, data, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (pseudo) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [account.pseudo, JSON.stringify(account)],
    );
    return;
  }

  const file = path.join(DATA_DIR, `${account.pseudo}.json`);
  const tmp = `${file}.tmp`;

  fs.writeFileSync(tmp, JSON.stringify(account));
  fs.renameSync(tmp, file);
}

/* =========================================================
   COMPTES
   ========================================================= */

const accounts = new Map(); // pseudo -> compte
const dirty = new Set();

function normalizePseudo(value) {
  if (typeof value !== 'string') return null;
  const pseudo = value.trim().toLowerCase();
  return /^[a-z0-9_.-]{2,24}$/.test(pseudo) ? pseudo : null;
}

function hashPin(pin, salt) {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

function checkPin(account, pin) {
  if (!account.pin) return true;
  if (typeof pin !== 'string' || pin === '') return false;

  const expected = Buffer.from(account.pin.hash, 'hex');
  const given = Buffer.from(hashPin(pin.trim(), account.pin.salt), 'hex');

  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/* ----- Protection contre les essais de PIN en série ----- */

const PIN_MAX_FAILURES = 8;
const PIN_WINDOW_MS = 15 * 60_000;
const PIN_LOCK_MS = 15 * 60_000;
const pinFailures = new Map(); // pseudo -> { count, first, lockedUntil }

function pinLockMinutes(pseudo) {
  const entry = pinFailures.get(pseudo);
  if (!entry || !entry.lockedUntil || entry.lockedUntil <= Date.now()) return 0;
  return Math.ceil((entry.lockedUntil - Date.now()) / 60_000);
}

function registerPinFailure(pseudo) {
  const now = Date.now();
  let entry = pinFailures.get(pseudo);

  if (!entry || now - entry.first > PIN_WINDOW_MS) {
    entry = { count: 0, first: now, lockedUntil: 0 };
  }

  entry.count += 1;
  if (entry.count >= PIN_MAX_FAILURES) {
    entry.lockedUntil = now + PIN_LOCK_MS;
    entry.count = 0;
    entry.first = now;
  }

  pinFailures.set(pseudo, entry);
}

const clearPinFailures = (pseudo) => pinFailures.delete(pseudo);

setInterval(() => {
  const now = Date.now();
  for (const [pseudo, entry] of pinFailures) {
    if (now - entry.first > PIN_WINDOW_MS && entry.lockedUntil <= now) pinFailures.delete(pseudo);
  }
}, 10 * 60_000).unref();

function freshAccount(pseudo, pin) {
  const account = {
    pseudo,
    createdAt: Date.now(),
    portfolio: emptyPortfolio(),
    favorites: ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY', 'QQQ'],
    levels: {},
    settings: { afterHours: false, showInRanking: true },
    equity: [],
    notices: [],
    monthStart: null, // { key, equity } : valeur nette au début du mois
    peakEquity: STARTING_CASH,
    tainted: false, // vrai si un ordre a été exécuté hors séance
  };

  if (pin) {
    const salt = crypto.randomBytes(16).toString('hex');
    account.pin = { salt, hash: hashPin(pin, salt) };
  }

  return account;
}

let flushing = false;

// Le compte de Warren change en permanence (compteurs d'entraînement, journal) : on ne l'écrit en base qu'une fois par minute
// (WARREN_FLUSH_SECONDS), sauf à l'arrêt du serveur. Les joueurs, eux, restent sauvegardés toutes les 3 secondes.
const BOT_FLUSH_MS = Math.max(3, Number(process.env.WARREN_FLUSH_SECONDS ?? 60)) * 1000;
const lastFlushAt = new Map();

async function flushDirty(force = false) {
  if (flushing) return;
  flushing = true;

  try {
    for (const pseudo of [...dirty]) {
      const account = accounts.get(pseudo);
      dirty.delete(pseudo);
      if (!account || !owns(account)) continue; // chaque serveur n'écrit que les comptes dont il est propriétaire
      if (account.isBot && !force && Date.now() - (lastFlushAt.get(pseudo) ?? 0) < BOT_FLUSH_MS) {
        dirty.add(pseudo);
        continue;
      }
      lastFlushAt.set(pseudo, Date.now());

      try {
        await storeSave(account);
      } catch (error) {
        console.error(`Sauvegarde impossible pour ${pseudo} :`, error.message);
        dirty.add(pseudo);
      }
    }
  } finally {
    flushing = false;
  }
}

async function loadAccounts(skipOwned = false) {
  for (const raw of await storeLoadAll()) {
    const pseudo = normalizePseudo(raw?.pseudo);
    if (!pseudo || !raw.portfolio) continue;
    if (skipOwned && owns(raw)) continue; // on ne remplace jamais en mémoire un compte qu'on possède

    const base = freshAccount(pseudo);

    accounts.set(pseudo, {
      ...base,
      ...raw,
      pseudo,
      equity: Array.isArray(raw.equity) ? raw.equity : [],
      notices: Array.isArray(raw.notices) ? raw.notices : [],
      settings: {
        afterHours: Boolean(raw.settings?.afterHours),
        showInRanking: raw.settings?.showInRanking !== false,
      },
      tainted: Boolean(raw.tainted),
      peakEquity: Number.isFinite(raw.peakEquity) ? raw.peakEquity : STARTING_CASH,
    });
  }
}

function publicState(account, withEquity = false) {
  const state = {
    pseudo: account.pseudo,
    createdAt: account.createdAt,
    pinProtected: Boolean(account.pin),
    portfolio: account.portfolio,
    favorites: account.favorites,
    levels: account.levels,
    usdEur: String(fxState.usdEur),
    fx: { usdEur: fxState.usdEur, source: fxState.source, date: fxState.date },
    settings: account.settings,
    tainted: account.tainted,
    allowAfterHours: ALLOW_AFTER_HOURS,
    notices: account.notices,
    serverTime: Date.now(),
    market: getMarketStatus(Date.now()),
    mode: MODE,
    delayMinutes: PRICE_DELAY_MINUTES,
  };

  if (withEquity) state.equity = account.equity;

  return state;
}

function engineQuotes() {
  const now = Date.now();
  const out = {};

  for (const [symbol, quote] of quoteCache) {
    if (now - quote.at >= QUOTE_MAX_AGE_MS) continue;
    out[symbol] = { last: quote.price };
    // Carnet réel : on n'utilise le bid/ask que s'il est récent et cohérent (écart < 3 %), sinon le spread modélisé.
    const fresh = quote.quoteTime && now - quote.quoteTime < 120_000;
    if (fresh && quote.bid > 0 && quote.ask >= quote.bid && (quote.ask - quote.bid) / quote.price < 0.03) {
      out[symbol].bid = quote.bid;
      out[symbol].ask = quote.ask;
    }
  }

  return out;
}

function addNotices(account, list, now) {
  if (!list.length) return;

  const entries = list.map((item) => ({ id: newId(), t: now, kind: item.kind, text: item.text }));
  account.notices = [...account.notices, ...entries].slice(-MAX_NOTICES);
}

/** Marque le compte s'il a exécuté un ordre alors que la séance était fermée. */
function checkTaint(account, before, after, now) {
  if (account.tainted || account.isBot || getMarketStatus(now).open) return;

  const known = executedIds(before);

  for (const id of executedIds(after)) {
    if (!known.has(id)) {
      account.tainted = true;
      return;
    }
  }
}

/** Fait tourner le moteur pour un compte et enregistre les évènements. */
function processAccount(account, now = Date.now()) {
  const fx = currentFx();

  const before = account.portfolio;
  const canTrade =
    getMarketStatus(now).open || (account.isBot && getMarketStatus(now).tradable) || (ALLOW_AFTER_HOURS && account.settings.afterHours);
  const result = processPortfolio(before, engineQuotes(), fx, canTrade, now);

  let changed = result.portfolio !== before;
  account.portfolio = result.portfolio;

  checkTaint(account, before, result.portfolio, now);

  if (result.notices.length) {
    addNotices(account, result.notices, now);
    changed = true;
  }

  const equity = totalEquityOf(account.portfolio, fx);
  const key = monthKey(now);

  if (!account.monthStart || account.monthStart.key !== key) {
    account.monthStart = { key, equity };
    changed = true;
  }

  if (!(account.peakEquity >= equity)) {
    account.peakEquity = equity;
    changed = true;
  }

  // Courbe : un point par minute si la valeur change, sinon un point toutes les 30 min.
  const last = account.equity[account.equity.length - 1];
  const moved = !last || Math.abs(equity - last.v) > 0.005;

  if (!last || (moved && now - last.t >= 60_000) || now - last.t >= 30 * 60_000) {
    account.equity.push({ t: now, v: equity });

    if (account.equity.length > MAX_EQUITY_POINTS) {
      const half = Math.floor(account.equity.length / 2);
      account.equity = [
        ...account.equity.slice(0, half).filter((_, index) => index % 2 === 0),
        ...account.equity.slice(half),
      ];
    }

    changed = true;
  }

  if (changed) dirty.add(account.pseudo);

  return result.notices;
}

function runEngine() {
  const now = Date.now();

  for (const account of accounts.values()) {
    if (!owns(account)) continue;
    try {
      processAccount(account, now);
    } catch (error) {
      console.error(`Moteur : erreur sur le compte ${account.pseudo} :`, error);
    }
  }
}

/* =========================================================
   CLASSEMENT
   - « month » : argent gagné depuis le début du mois (heure de Paris)
   - « all »   : plus grosse valeur nette
   Sont exclus : comptes sans activité, comptes masqués par leur
   propriétaire et comptes ayant exécuté un ordre hors séance.
   ========================================================= */

const LEADERBOARD_SIZE = 50;
let leaderboardCache = { at: 0, key: '', body: null };

function buildLeaderboard(period, requester) {
  const now = Date.now();
  const cacheKey = `${period}|${requester ?? ''}`;

  if (leaderboardCache.body && leaderboardCache.key === cacheKey && now - leaderboardCache.at < 4000) {
    return leaderboardCache.body;
  }

  const fx = currentFx();
  const key = monthKey(now);
  const rows = [];
  let me = null;

  for (const account of accounts.values()) {
    const active =
      account.portfolio.trades.length > 0 ||
      account.portfolio.positions.length > 0 ||
      account.portfolio.orders.length > 0;
    if (!active) continue;

    const equity = totalEquityOf(account.portfolio, fx);
    const base = account.monthStart?.key === key ? account.monthStart.equity : equity;

    const row = {
      pseudo: account.pseudo,
      equity,
      gainAll: equity - STARTING_CASH,
      gainMonth: equity - base,
      gainMonthPct: base > 0 ? ((equity - base) / base) * 100 : 0,
      peak: Math.max(account.peakEquity ?? equity, equity),
      trades: account.portfolio.trades.length,
      since: account.createdAt,
      bot: BOT_PSEUDOS.has(account.pseudo) || account.isBot === true,
    };

    const hidden = account.settings?.showInRanking === false;

    if (account.pseudo === requester) me = { ...row, hidden, tainted: account.tainted };
    if (hidden || account.tainted) continue;

    rows.push(row);
  }

  const score = (row) => (period === 'month' ? row.gainMonth : row.equity);
  rows.sort((a, b) => score(b) - score(a));
  rows.forEach((row, index) => {
    row.rank = index + 1;
  });

  if (me) {
    const found = rows.find((row) => row.pseudo === me.pseudo);
    me.rank = found ? found.rank : null;
  }

  const body = {
    period,
    month: key,
    total: rows.length,
    updatedAt: now,
    entries: rows.slice(0, LEADERBOARD_SIZE),
    me,
  };

  leaderboardCache = { at: now, key: cacheKey, body };
  return body;
}

app.get('/api/leaderboard', (req, res) => {
  const period = req.query.period === 'all' ? 'all' : 'month';
  const requester = normalizePseudo(req.get('X-Pseudo'));

  sendJson(req, res, buildLeaderboard(period, requester));
});

/* ---------------------------------------------------------
   ROUTES : COMPTES
   --------------------------------------------------------- */

function auth(req, res, next) {
  const pseudo = normalizePseudo(req.get('X-Pseudo'));
  const account = pseudo ? accounts.get(pseudo) : null;

  if (!account) return bad(res, 'Compte inconnu : reconnecte-toi.', 401);

  const locked = pinLockMinutes(pseudo);
  if (locked > 0) return bad(res, `Trop d’essais de PIN : réessaie dans ${locked} min.`, 429);

  if (!account.pin || !checkPin(account, req.get('X-Pin'))) {
    if (account.pin) registerPinFailure(pseudo);
    return bad(res, 'Code PIN incorrect.', 401);
  }

  clearPinFailures(pseudo);
  req.account = account;
  next();
}

app.post('/api/login', (req, res) => {
  const pseudo = normalizePseudo(req.body?.pseudo);

  if (!pseudo) {
    return bad(res, 'Pseudo invalide : 2 à 24 caractères (lettres, chiffres, _ . -).');
  }

  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  const create = req.body?.create === true;

  if (!/^\d{4,12}$/.test(pin)) {
    return res.status(400).json({ error: 'Le code PIN est obligatoire : 4 à 12 chiffres.', pinRequired: true });
  }

  let account = accounts.get(pseudo);
  let created = false;

  if (create) {
    if (account) return bad(res, 'Ce pseudo est déjà pris : choisis-en un autre ou connecte-toi.', 409);
    if (accounts.size >= MAX_ACCOUNTS) return bad(res, 'Nombre maximal de comptes atteint.', 403);

    account = freshAccount(pseudo, pin);
    accounts.set(pseudo, account);
    dirty.add(pseudo);
    created = true;
  } else {
    if (!account) {
      return bad(res, 'Compte introuvable : vérifie le pseudo ou crée un compte.', 404);
    }

    const locked = pinLockMinutes(pseudo);
    if (locked > 0) return bad(res, `Trop d’essais de PIN : réessaie dans ${locked} min.`, 429);

    if (!account.pin) {
      // Ancien compte sans PIN : le PIN choisi maintenant le protège.
      const salt = crypto.randomBytes(16).toString('hex');
      account.pin = { salt, hash: hashPin(pin, salt) };
      dirty.add(pseudo);
    } else if (!checkPin(account, pin)) {
      registerPinFailure(pseudo);
      return res.status(401).json({ error: 'Code PIN incorrect.', pinRequired: true });
    }

    clearPinFailures(pseudo);
  }

  processAccount(account);
  sendJson(req, res, { created, state: publicState(account, true) });
});

app.get('/api/state', auth, (req, res) => {
  processAccount(req.account);
  sendJson(req, res, publicState(req.account, req.query.equity === '1'));
});

app.put('/api/prefs', auth, (req, res) => {
  const account = req.account;
  const body = req.body ?? {};

  if (Array.isArray(body.favorites)) {
    account.favorites = body.favorites.filter((s) => SYMBOL_SET.has(s));
  }

  if (body.levels && typeof body.levels === 'object') {
    const clean = {};

    for (const [symbol, list] of Object.entries(body.levels)) {
      if (!SYMBOL_SET.has(symbol) || !Array.isArray(list)) continue;

      clean[symbol] = list
        .filter(
          (level) =>
            level &&
            typeof level.id === 'number' &&
            (level.type === 'SUPPORT' || level.type === 'RÉSISTANCE') &&
            Number(level.price) > 0,
        )
        .slice(0, 30)
        .map((level) => ({ id: level.id, type: level.type, price: Number(level.price) }));
    }

    account.levels = clean;
  }

  // Le taux EUR/USD n'est plus modifiable : il vient de la BCE.

  if (body.settings && typeof body.settings === 'object') {
    account.settings = {
      afterHours: ALLOW_AFTER_HOURS && Boolean(body.settings.afterHours),
      showInRanking: body.settings.showInRanking !== false,
    };
  }

  dirty.add(account.pseudo);
  res.json({ ok: true });
});

app.post('/api/reset', auth, (req, res) => {
  const account = req.account;

  account.portfolio = emptyPortfolio();
  account.equity = [];
  account.notices = [];
  account.monthStart = null;
  account.peakEquity = STARTING_CASH;
  account.tainted = false;
  dirty.add(account.pseudo);

  sendJson(req, res, { state: publicState(account, true) });
});

app.post('/api/notices/clear', auth, (req, res) => {
  req.account.notices = [];
  dirty.add(req.account.pseudo);
  res.json({ ok: true });
});

/* ---------------------------------------------------------
   ROUTES : ORDRES ET POSITIONS
   --------------------------------------------------------- */

const optionalNumber = (value) =>
  value === undefined || value === null || value === '' ? undefined : Number(value);

app.post('/api/order', auth, (req, res) => {
  const account = req.account;
  const body = req.body ?? {};

  const symbol = String(body.symbol || '').toUpperCase();
  if (!SYMBOL_SET.has(symbol)) return bad(res, 'Instrument inconnu.');

  const side = body.side;
  if (side !== 'ACHAT' && side !== 'VENTE') return bad(res, 'Sens invalide.');

  const type = body.type;
  if (!ORDER_TYPES.includes(type)) return bad(res, 'Type d’ordre invalide.');

  const quantity = Number(body.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return bad(res, 'La quantité doit être supérieure à zéro.');
  }

  const leverage = Number(body.leverage);
  if (!LEVERAGES.includes(leverage)) return bad(res, 'Levier invalide.');

  const quote = quoteCache.get(symbol);
  if (!quote) return bad(res, 'Aucun cours disponible pour cet instrument.', 503);

  const price = quote.price;
  const limit = optionalNumber(body.limitPrice);
  const trigger = optionalNumber(body.triggerPrice);
  const stopLoss = optionalNumber(body.stopLoss);
  const takeProfit = optionalNumber(body.takeProfit);
  const trailingPct = optionalNumber(body.trailingPct);

  const needsLimit = type === 'LIMITE' || type === 'STOP-LIMITE';
  const needsStop = type === 'STOP' || type === 'STOP-LIMITE';

  if (needsLimit && !(limit > 0)) return bad(res, 'Renseigne un prix limite valide.');

  if (needsStop) {
    if (!(trigger > 0)) return bad(res, 'Renseigne un prix de déclenchement valide.');
    if (side === 'ACHAT' && trigger <= price) {
      return bad(res, 'Un stop d’achat doit être au-dessus du cours actuel.');
    }
    if (side === 'VENTE' && trigger >= price) {
      return bad(res, 'Un stop de vente doit être en dessous du cours actuel.');
    }
  }

  if (
    (stopLoss !== undefined && !(stopLoss > 0)) ||
    (takeProfit !== undefined && !(takeProfit > 0))
  ) {
    return bad(res, 'Stop-loss ou take-profit invalide.');
  }

  if (trailingPct !== undefined && !(trailingPct >= 0.1 && trailingPct <= 50)) {
    return bad(res, 'Le stop suiveur doit être compris entre 0,1 % et 50 %.');
  }

  let reference = price;
  if (type === 'MARCHÉ') reference = side === 'ACHAT' ? askOf(price) : bidOf(price);
  else if (type === 'STOP') reference = trigger;
  else reference = limit;

  if (side === 'ACHAT') {
    if (stopLoss !== undefined && stopLoss >= reference) {
      return bad(res, 'Pour un achat, le stop-loss doit être sous le prix d’entrée.');
    }
    if (takeProfit !== undefined && takeProfit <= reference) {
      return bad(res, 'Pour un achat, le take-profit doit être au-dessus du prix d’entrée.');
    }
  } else {
    if (stopLoss !== undefined && stopLoss <= reference) {
      return bad(res, 'Pour une vente à découvert, le stop-loss doit être au-dessus du prix d’entrée.');
    }
    if (takeProfit !== undefined && takeProfit >= reference) {
      return bad(res, 'Pour une vente à découvert, le take-profit doit être sous le prix d’entrée.');
    }
  }

  const now = Date.now();

  const order = {
    id: newId(),
    symbol,
    name: String(body.name || symbol).slice(0, 60),
    side,
    type,
    quantity,
    leverage,
    triggerPrice: needsStop ? trigger : undefined,
    limitPrice: needsLimit ? limit : undefined,
    stopLoss,
    takeProfit,
    trailingPct,
    stopTriggered: false,
    status: 'EN ATTENTE',
    createdAt: new Date(now).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }),
  };

  account.portfolio = {
    ...account.portfolio,
    orders: [order, ...account.portfolio.orders].slice(0, MAX_ORDERS),
  };

  const notices = processAccount(account, now);
  dirty.add(account.pseudo);

  const stillPending = account.portfolio.orders.some(
    (item) => item.id === order.id && item.status === 'EN ATTENTE',
  );

  sendJson(req, res, { state: publicState(account), notices, pending: stillPending });
});

app.post('/api/order/:id/cancel', auth, (req, res) => {
  const account = req.account;
  const id = Number(req.params.id);

  account.portfolio = {
    ...account.portfolio,
    orders: account.portfolio.orders.map((order) =>
      order.id === id && order.status === 'EN ATTENTE' ? { ...order, status: 'ANNULÉ' } : order,
    ),
  };

  dirty.add(account.pseudo);
  sendJson(req, res, { state: publicState(account) });
});

app.post('/api/position/:symbol/close', auth, (req, res) => {
  const account = req.account;
  const symbol = String(req.params.symbol).toUpperCase();
  const position = account.portfolio.positions.find((item) => item.symbol === symbol);

  if (!position) return bad(res, 'Position introuvable.', 404);

  const now = Date.now();
  const open = getMarketStatus(now).open;

  if (!(open || (ALLOW_AFTER_HOURS && account.settings.afterHours))) {
    return bad(res, 'Marché fermé : la clôture n’est possible qu’en séance.');
  }

  const fx = currentFx();

  const price = quoteCache.get(symbol)?.price ?? position.lastPriceUSD;
  const before = account.portfolio;
  const result = closePosition(account.portfolio, position, price, fx, now, 'Clôture manuelle');

  account.portfolio = result.portfolio;
  checkTaint(account, before, result.portfolio, now);
  addNotices(account, [{ kind: result.ok ? 'success' : 'error', text: result.message }], now);
  dirty.add(account.pseudo);

  sendJson(req, res, { state: publicState(account), message: result.message, ok: result.ok });
});

app.post('/api/position/:symbol/levels', auth, (req, res) => {
  const account = req.account;
  const symbol = String(req.params.symbol).toUpperCase();
  const position = account.portfolio.positions.find((item) => item.symbol === symbol);

  if (!position) return bad(res, 'Position introuvable.', 404);

  const body = req.body ?? {};
  const price = position.lastPriceUSD;
  const long = position.quantity > 0;
  const patch = {};

  for (const field of ['stopLoss', 'takeProfit']) {
    if (!(field in body)) continue;

    if (body[field] === null) {
      patch[field] = undefined;
      continue;
    }

    const value = Number(body[field]);
    if (!(value > 0)) return bad(res, `${field} invalide.`);

    const wrongSide =
      field === 'stopLoss'
        ? long
          ? value >= price
          : value <= price
        : long
          ? value <= price
          : value >= price;

    if (wrongSide) {
      return bad(
        res,
        field === 'stopLoss'
          ? `Le stop-loss doit être ${long ? 'sous' : 'au-dessus du'} cours actuel.`
          : `Le take-profit doit être ${long ? 'au-dessus du' : 'sous le'} cours actuel.`,
      );
    }

    patch[field] = value;
  }

  if ('trailingPct' in body) {
    if (body.trailingPct === null) {
      patch.trailingPct = undefined;
      patch.extremePrice = undefined;
    } else {
      const pct = Number(body.trailingPct);

      if (!(pct >= 0.1 && pct <= 50)) {
        return bad(res, 'Le stop suiveur doit être compris entre 0,1 % et 50 %.');
      }

      patch.trailingPct = pct;
      patch.extremePrice = price;
    }
  }

  account.portfolio = {
    ...account.portfolio,
    positions: account.portfolio.positions.map((item) =>
      item.symbol === symbol ? { ...item, ...patch } : item,
    ),
  };

  processAccount(account);
  dirty.add(account.pseudo);

  sendJson(req, res, { state: publicState(account) });
});

/* ---------------------------------------------------------
   DÉMARRAGE
   --------------------------------------------------------- */

registerExtras(app, { symbolSet: SYMBOL_SET, accounts, dirty, auth });
registerCalendar(app, { symbolSet: SYMBOL_SET });
// Arène des stratégies : isolée (une erreur ici ne touche jamais Warren ni les comptes).
if (SPLIT !== 'bot') {
  try {
    registerArena(app, { auth, getPool: () => pool, loadHistory, normalizePseudo });
  } catch (error) {
    console.error('Arène désactivée :', error.message);
  }
}
// Mode classe : isolé de la même façon.
if (SPLIT !== 'bot') {
  try {
    registerClassroom(app, { auth, getPool: () => pool, accounts, normalizePseudo, totalEquity: (acc) => totalEquityOf(acc.portfolio, currentFx()) });
  } catch (error) {
    console.error('Mode classe désactivé :', error.message);
  }
  try {
    registerFundamentals(app);
  } catch (error) {
    console.error('Fondamentaux désactivés :', error.message);
  }
}
registerIndices(app);
registerFinancials(app, { symbolSet: SYMBOL_SET });

await initStorage();
isPrimary = SPLIT === 'accounts' ? false : await tryLead(pool).catch(() => false);
console.log(SPLIT === 'accounts' ? `Mode COMPTES (${INSTANCE_ID}) : ce serveur gère les joueurs et relaie Warren vers le serveur Warren.` : isPrimary
  ? `Rôle : LEADER (${INSTANCE_ID}) : ce serveur fait trader et entraîner Warren.`
  : `Rôle : VEILLE (${INSTANCE_ID}) : un autre serveur est leader (ou WARREN_ROLE=standby). Ce serveur ne trade pas et n'écrit rien.`);
await loadAccounts();
if (!pool && (process.env.RENDER || process.env.NODE_ENV === 'production' || process.env.PUBLIC_URL)) {
  console.error('⚠️  ATTENTION : aucune base PostgreSQL (DATABASE_URL absente). Les comptes sont gardés dans des fichiers temporaires et SERONT PERDUS à chaque redémarrage ou mise à jour du serveur. Ajoute DATABASE_URL dans les variables du serveur.');
}

const bot = startBot({
  accounts, dirty, quoteCache, freshAccount, processAccount, newId, loadHistory,
  symbolSet: SYMBOL_SET, getMarketStatus, currentFx, totalEquityOf, isPrimary: () => isPrimary, dailyReady: () => dailyMeta.fullAt > 0,
});

// Séparation côté serveur : le public ne reçoit que capital, positions et opérations clôturées.
// Le détail interne (analyses, stratégies, paramètres, journal) n'est envoyé qu'au compte administrateur
// (le compte de Warren lui-même, ou le pseudo défini dans ADMIN_PSEUDO) après vérification du PIN.
function adminAccount(req) {
  const pseudo = normalizePseudo(req.get('X-Pseudo'));
  const account = pseudo ? accounts.get(pseudo) : null;
  if (!account || !account.pin || pinLockMinutes(pseudo) > 0 || !checkPin(account, req.get('X-Pin'))) return null;
  const adminName = normalizePseudo(process.env.ADMIN_PSEUDO || '');
  return account.isBot || (adminName && pseudo === adminName) ? account : null;
}

app.get('/api/bot', (req, res) => sendJson(req, res, adminAccount(req) ? bot.adminView() : bot.publicView()));

// Commandes réservées à l'administrateur (vérifiées côté serveur : PIN + compte admin).
app.post('/api/bot/admin/pause', (req, res) => {
  if (!adminAccount(req)) return bad(res, 'Accès réservé à l’administrateur.', 403);
  bot.admin.setPaused(req.body?.paused === true);
  res.json({ ok: true });
});

app.get('/api/bot/admin/history/:kind', async (req, res) => {
  if (!adminAccount(req)) return bad(res, 'Accès réservé à l’administrateur.', 403);
  const rows = await warrenDb.history(req.params.kind, Number(req.query.limit) || 200, Number(req.query.offset) || 0);
  if (rows === null) return bad(res, 'Historique indisponible (base PostgreSQL absente ou type inconnu).', 404);
  res.json({ kind: req.params.kind, rows });
});

app.get('/api/bot/admin/store', async (req, res) => {
  if (!adminAccount(req)) return bad(res, 'Accès réservé à l’administrateur.', 403);
  let leader = null;
  try { leader = await leaderInfo(pool); } catch { /* sans base */ }
  res.json({ database: Boolean(pool), ready: warrenDb.ready, lastError: warrenDb.lastError, counts: await warrenDb.counts(), leader, role: isPrimary ? 'leader' : 'veille', instance: INSTANCE_ID });
});

/* Page d'état (administrateur uniquement) : santé de ce serveur, de la base et du serveur Warren. */
app.get('/api/admin/status', async (req, res) => {
  if (!adminAccount(req)) return bad(res, 'Accès réservé à l’administrateur.', 403);
  res.set('Cache-Control', 'no-store');

  let db = { configured: Boolean(pool), ok: false, ms: null, error: null };
  if (pool) {
    const t0 = Date.now();
    try {
      await pool.query('SELECT 1');
      db = { configured: true, ok: true, ms: Date.now() - t0, error: null };
    } catch (error) {
      db = { configured: true, ok: false, ms: null, error: String(error.message).slice(0, 160) };
    }
  }

  let leader = null;
  try { if (pool) leader = await leaderInfo(pool); } catch { /* sans base */ }

  // Serveur Warren : si ce serveur n'est pas celui de Warren, on l'interroge directement.
  let warrenServer = null;
  const target = isPrimary ? null : leaderUrl;
  if (isPrimary) {
    warrenServer = { reachable: true, self: true, ms: 0, mode: SPLIT, role: 'leader', uptime: Math.round(process.uptime()) };
  } else if (target) {
    const t0 = Date.now();
    try {
      const r = await fetch(`${target}/healthz`, { signal: AbortSignal.timeout(8000) });
      const j = r.ok ? await r.json() : null;
      warrenServer = { reachable: r.ok, self: false, ms: Date.now() - t0, mode: j?.mode ?? null, role: j?.role ?? null, uptime: j?.uptime ?? null, url: target };
    } catch (error) {
      warrenServer = { reachable: false, self: false, ms: null, error: String(error.message).slice(0, 120), url: target };
    }
  }

  let view = bot.publicView();
  if (!isPrimary && target && warrenServer?.reachable) {
    try {
      const r = await fetch(`${target}/api/bot`, { signal: AbortSignal.timeout(10_000) });
      if (r.ok) view = await r.json();
    } catch { /* on garde la vue locale */ }
  }
  const mem = process.memoryUsage();
  res.json({
    now: Date.now(),
    server: {
      mode: SPLIT, role: isPrimary ? 'leader' : 'veille', instance: INSTANCE_ID, uptime: Math.round(process.uptime()),
      rssMB: Math.round(mem.rss / 1048576), heapMB: Math.round(mem.heapUsed / 1048576),
      load1: Math.round(os.loadavg()[0] * 100) / 100, cpus: os.cpus().length, node: process.version,
      accounts: accounts.size, dirty: dirty.size, storage: pool ? 'postgres' : 'fichiers (temporaire)',
    },
    quotes: { ok: quoteStatus.ok, count: quoteCache.size, updatedAt: quoteStatus.updatedAt, error: quoteStatus.error, feed: FEED },
    db,
    leader: leader ? { holder: leader.holder, alive: Boolean(leader.alive), url: leader.url ?? null, since: leader.since ?? null } : null,
    warrenServer,
    warren: {
      version: view.version, lastRun: view.lastRun ?? null, note: view.note ?? '', backtesting: Boolean(view.learning?.backtesting),
      equity: view.equity, positions: view.positions?.length ?? 0, genomesTested: view.learning?.genomesTested ?? 0,
    },
  });
});

app.post('/api/bot/admin/backtest', (req, res) => {
  if (!adminAccount(req)) return bad(res, 'Accès réservé à l’administrateur.', 403);
  res.json({ ok: bot.admin.runBacktest() });
});

startUserBots(app, auth, {
  accounts, dirty, quoteCache, processAccount, newId, symbolSet: SYMBOL_SET,
  getMarketStatus, currentFx, totalEquityOf, data: bot.data, isPrimary: () => ownsUsers(),
});

// Le moteur tourne aussi entre deux cycles de cours : le classement bouge toute la journée.
setInterval(() => runEngine(), 20_000).unref();

if (!pool) {
  console.warn(
    '⚠ STOCKAGE EN FICHIERS : sur un hébergeur gratuit le disque est effacé à chaque redémarrage ' +
      'et les portefeuilles seront perdus. Définis DATABASE_URL (PostgreSQL gratuit : Neon ou Supabase) et lance « npm i pg ».',
  );
}
await refreshFx();

setInterval(() => void flushDirty(), 3000);

// Bail de leader : renouvelée toutes les 15 s. Un changement de rôle impose un redémarrage (l'état en mémoire n'est plus à jour).
async function refreshLeaderUrl() {
  if ((isPrimary && SPLIT !== 'accounts') || !pool) { leaderUrl = null; return; }
  try {
    const info = await leaderInfo(pool);
    leaderUrl = info && info.alive && info.holder !== INSTANCE_ID && info.url ? info.url : null;
  } catch { /* on garde la valeur précédente */ }
}
await refreshLeaderUrl();
// Serveur en veille : image des comptes rechargée depuis la base toutes les 30 s (120 s sur le serveur Warren) (classement, Warren et portefeuilles à jour).
setInterval(() => {
  if (!pool || (SPLIT === 'all' && isPrimary)) return;
  void refreshLeaderUrl();
  void loadAccounts(true).catch((error) => console.warn('Rechargement des comptes :', error.message));
}, Math.max(10, Number(process.env.WARREN_MIRROR_SECONDS ?? (SPLIT === 'bot' ? 120 : 30))) * 1000).unref(); // limite le nombre de lectures en base

setInterval(async () => {
  if (SPLIT === 'accounts') return;
  try {
    const now = await tryLead(pool);
    if (now !== isPrimary) {
      console.warn(now ? 'Le leader précédent a disparu : redémarrage pour devenir leader avec un état à jour…' : 'Un serveur prioritaire (en ligne) a pris la main : ce serveur redémarre en veille.');
      await flushDirty(true);
      if (now) await releaseLead(pool).catch(() => {}); // libère le bail : le serveur relancé le reprend aussitôt
      process.exit(75); // l'hébergeur (Docker / Render / Fly) relance le serveur automatiquement
    }
  } catch (error) {
    console.warn('Bail de leader illisible :', error.message);
  }
}, 15_000).unref();
setInterval(() => void refreshFx(), 3 * 3600_000).unref();

async function shutdown() {
  await flushDirty(true);
  await warrenDb.flush().catch(() => {});
  await releaseLead(pool);
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

app.listen(PORT, () => {
  console.log(
    `Serveur lancé sur http://localhost:${PORT} · mode ${MODE} (flux ${FEED.toUpperCase()}` +
      `${DELAY_MINUTES ? `, retard historique ${DELAY_MINUTES} min` : ''}) · ` +
      `${accounts.size} compte(s) · stockage ${pool ? 'PostgreSQL' : `fichiers (${DATA_DIR})`}`,
  );
  void pollLoop();
  if (isPrimary) {
    // Chargement groupé de l'historique quotidien de tout l'univers, puis mises à jour légères.
    setTimeout(() => void bulkRefreshDaily({ full: true }), 3000).unref();
    setInterval(() => void bulkRefreshDaily({ full: false }), 30 * 60_000).unref();
  }
});