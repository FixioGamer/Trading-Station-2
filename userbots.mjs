/* =========================================================
   ROBOT DES JOUEURS + SIGNAUX (côté serveur)

   - Chaque joueur peut activer SON robot : il tourne sur le serveur, donc
     il continue quand la page est fermée ou que l'ordinateur est éteint
     (tant que le serveur tourne). Les stop-loss et take-profit sont déjà
     exécutés hors ligne par le moteur du serveur.
   - /api/signals : conseils d'achat / vente pour tout le monde (sans compte),
     calculés par le moteur de Warren (tendance, retour à la moyenne, cassure,
     momentum, sur bougies journalières et 1 h).
   - /api/mybot            GET   : réglages + journal du robot du joueur
   - /api/mybot/config     POST  : enregistre les réglages (activer, risque…)
   - /api/mybot/run        POST  : lance une analyse tout de suite
   - /api/mybot/act        POST  : agir sur un signal précis (bouton « Appliquer »)

   Dans server.mjs, après startBot(...) :
     import { startUserBots } from './userbots.mjs';
     startUserBots(app, auth, { accounts, dirty, quoteCache, processAccount, newId, symbolSet: SYMBOL_SET,
                                getMarketStatus, currentFx, totalEquityOf, data: bot.data });
   ========================================================= */

import { advise } from './Engine.mjs';
import { fullScore, sentimentOf, fundamentalScore, CRYPTO_LINKED } from './scoring.mjs';
import { getHeadlines } from './extras.mjs';
import { getFinancials } from './financials.mjs';
import { warrenDb } from './warrenstore.mjs';

const SIGNAL_LIST = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'AMD', 'NFLX',
  'ORCL', 'CRM', 'ADBE', 'PLTR', 'UBER', 'JPM', 'BAC', 'GS', 'V', 'MA',
  'XOM', 'CVX', 'LLY', 'JNJ', 'UNH', 'ABBV', 'WMT', 'COST', 'KO', 'PG',
  'CAT', 'BA', 'DIS', 'SPY', 'QQQ', 'IWM', 'DIA', 'GLD', 'XLF', 'XLK', 'SMH',
];

const DEFAULTS = {
  enabled: false,
  symbols: ['AAPL', 'MSFT', 'NVDA', 'SPY', 'QQQ'],
  riskPct: 1,
  maxAllocPct: 20,
  maxPositions: 3,
  threshold: 40,
  allowShort: false,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LOG_MAX = 60;

export function startUserBots(app, auth, ctx) {
  const { accounts, dirty, quoteCache, processAccount, newId, symbolSet, getMarketStatus, currentFx, totalEquityOf, data } = ctx;

  /* ---------- conseils (cache 5 min par valeur) ---------- */

  const adviceCache = new Map(); // symbole -> { at, advice }

  async function adviceFor(symbol, maxAge = 5 * 60_000) {
    const hit = adviceCache.get(symbol);
    if (hit && Date.now() - hit.at < maxAge) return hit.advice;

    const daily = (await data.series(symbol, '1day', 500)).S;
    let hourly = null;
    try {
      hourly = (await data.series(symbol, '1h', 300)).S;
    } catch {
      // l'analyse journalière suffit
    }
    const advice = { symbol, ...advise(daily, hourly) };
    adviceCache.set(symbol, { at: Date.now(), advice });
    return advice;
  }

  let signals = { updatedAt: 0, items: [] };
  let refreshing = false;

  async function refreshSignals() {
    if (refreshing) return;
    refreshing = true;
    try {
      const items = [];
      for (const symbol of SIGNAL_LIST.filter((s) => symbolSet.has(s))) {
        try {
          const a = await adviceFor(symbol, 3 * 60_000);
          const q = quoteCache.get(symbol);
          items.push({ symbol, verdict: a.verdict, score: a.score, price: q?.price ?? a.price, stop: a.stop, target: a.target, reasons: a.reasons?.slice(0, 5) ?? [] });
        } catch {
          // valeur sans historique pour l'instant
        }
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      items.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
      signals = { updatedAt: Date.now(), items };
    } finally {
      refreshing = false;
    }
  }

  /* ---------- réglages ---------- */

  const cfgOf = (account) => {
    const raw = account.botCfg ?? {};
    const symbols = Array.isArray(raw.symbols) ? raw.symbols.filter((s) => symbolSet.has(s)).slice(0, 15) : DEFAULTS.symbols;
    return { ...DEFAULTS, ...raw, symbols: symbols.length ? symbols : DEFAULTS.symbols };
  };

  const clean = (body, current) => ({
    enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
    symbols: Array.isArray(body.symbols)
      ? [...new Set(body.symbols.map((s) => String(s).toUpperCase()).filter((s) => symbolSet.has(s)))].slice(0, 15)
      : current.symbols,
    riskPct: clamp(Number(body.riskPct ?? current.riskPct) || current.riskPct, 0.1, 5),
    maxAllocPct: clamp(Number(body.maxAllocPct ?? current.maxAllocPct) || current.maxAllocPct, 1, 50),
    maxPositions: Math.round(clamp(Number(body.maxPositions ?? current.maxPositions) || current.maxPositions, 1, 10)),
    threshold: Math.round(clamp(Number(body.threshold ?? current.threshold) || current.threshold, 20, 90)),
    allowShort: typeof body.allowShort === 'boolean' ? body.allowShort : current.allowShort,
  });

  const note = (account, kind, text) => {
    const log = (account.myBotLog = Array.isArray(account.myBotLog) ? account.myBotLog : []);
    if (log[0]?.text === text && Date.now() - log[0].t < 3600_000) return;
    log.unshift({ t: Date.now(), kind, text });
    if (log.length > LOG_MAX) log.length = LOG_MAX;
    dirty.add(account.pseudo);
  };

  /* ---------- ordres ---------- */

  function placeOrder(account, symbol, side, quantity, stopLoss, takeProfit) {
    const order = {
      id: newId(),
      symbol,
      name: symbol,
      side,
      type: 'MARCHÉ',
      quantity,
      leverage: 1,
      stopLoss,
      takeProfit,
      stopTriggered: false,
      status: 'EN ATTENTE',
      createdAt: new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }),
    };
    account.portfolio = { ...account.portfolio, orders: [order, ...account.portfolio.orders].slice(0, 200) };
    processAccount(account);
    dirty.add(account.pseudo);
  }

  function sizeOf(account, cfg, price, stop) {
    const fx = currentFx();
    const equity = totalEquityOf(account.portfolio, fx);
    const risk = Math.abs(price - stop) * fx;
    if (!(risk > 0) || !(fx > 0)) return 0;
    const byRisk = (equity * cfg.riskPct) / 100 / risk;
    const byAlloc = (equity * cfg.maxAllocPct) / 100 / (price * fx);
    const byCash = (account.portfolio.cashEUR * 0.95) / (price * fx);
    return Math.floor(Math.min(byRisk, byAlloc, byCash) * 1000) / 1000;
  }

  /* ---------- un passage pour un joueur ---------- */

  async function runAccount(account, { dry = false } = {}) {
    const cfg = cfgOf(account);
    const now = Date.now();
    account.myBotLastRun = now;

    if (!getMarketStatus(now).open) {
      if (!dry) note(account, 'info', 'Marché fermé : le robot attend l’ouverture de la séance (il travaille sur le serveur, même page fermée).');
      return { acted: 0 };
    }

    const cooldown = (account.myBotCooldown = account.myBotCooldown ?? {});
    const pending = new Set(account.portfolio.orders.filter((o) => o.status === 'EN ATTENTE').map((o) => o.symbol));
    let open = account.portfolio.positions.length;
    let entries = 0;
    let acted = 0;

    for (const symbol of cfg.symbols) {
      if (pending.has(symbol)) continue;
      let a;
      try {
        a = await adviceFor(symbol);
      } catch {
        continue;
      }

      const position = account.portfolio.positions.find((p) => p.symbol === symbol);
      const price = quoteCache.get(symbol)?.price ?? a.price;
      if (!price) continue;

      if (position) {
        const long = position.quantity > 0;
        if (long ? a.score <= -20 : a.score >= 20) {
          if (!dry) {
            placeOrder(account, symbol, long ? 'VENTE' : 'ACHAT', Math.abs(position.quantity));
            note(account, 'sell', `${symbol} : position clôturée (score ${a.score}, signal retourné).`);
          } else note(account, 'info', `${symbol} : le robot clôturerait la position (score ${a.score}).`);
          open -= 1;
          acted += 1;
        }
        continue;
      }

      if (entries >= 1 || open >= cfg.maxPositions) continue;
      if ((cooldown[symbol] ?? 0) > now) continue;

      const dir = a.score >= cfg.threshold ? 1 : cfg.allowShort && a.score <= -cfg.threshold ? -1 : 0;
      if (!dir || !a.stop || !a.target) continue;

      const qty = sizeOf(account, cfg, price, a.stop);
      if (qty < 0.001) {
        note(account, 'info', `${symbol} : signal ${a.score}, mais liquidités ou risque insuffisants.`);
        continue;
      }

      if (dry) {
        note(account, 'info', `${symbol} : le robot ${dir > 0 ? 'achèterait' : 'vendrait'} ${qty} (score ${a.score}), stop ${a.stop} $, objectif ${a.target} $. (robot désactivé : aucun ordre passé)`);
        continue;
      }

      placeOrder(account, symbol, dir > 0 ? 'ACHAT' : 'VENTE', qty, a.stop, a.target);
      cooldown[symbol] = now + 4 * 3600_000;
      entries += 1;
      open += 1;
      acted += 1;
      note(account, 'buy', `${symbol} : ${dir > 0 ? 'achat' : 'vente à découvert'} de ${qty} (score ${a.score}), stop ${a.stop} $, objectif ${a.target} $.`);
    }

    if (!acted && !dry) note(account, 'info', `Analyse terminée (${cfg.symbols.length} valeurs) : aucune nouvelle entrée.`);
    return { acted };
  }

  /* ---------- boucles ---------- */

  let busy = false;
  async function cycle() {
    if (ctx.isPrimary && !ctx.isPrimary()) return;
    if (busy) return;
    busy = true;
    try {
      for (const account of accounts.values()) {
        if (account.isBot || !account.botCfg?.enabled) continue;
        try {
          await runAccount(account);
        } catch (error) {
          note(account, 'error', error instanceof Error ? error.message : 'Erreur du robot.');
        }
      }
    } finally {
      busy = false;
    }
  }

  setInterval(() => void cycle(), 60_000).unref();
  setInterval(() => void refreshSignals().catch(() => {}), 3 * 60_000).unref();
  setTimeout(() => void refreshSignals().catch(() => {}), 25_000).unref();

  /* ---------- routes ---------- */

  app.get('/api/signals', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!signals.updatedAt) await refreshSignals().catch(() => {});
    res.json({ updatedAt: signals.updatedAt, items: signals.items });
  });

  app.get('/api/mybot', auth, (req, res) => {
    const account = req.account;
    res.set('Cache-Control', 'no-store');
    res.json({
      config: cfgOf(account),
      log: account.myBotLog ?? [],
      lastRun: account.myBotLastRun ?? 0,
      marketOpen: getMarketStatus(Date.now()).open,
    });
  });

  app.post('/api/mybot/config', auth, (req, res) => {
    const account = req.account;
    if (account.isBot) return res.status(400).json({ error: 'Le compte de Warren ne se règle pas ici.' });
    const next = clean(req.body ?? {}, cfgOf(account));
    const wasOn = Boolean(account.botCfg?.enabled);
    const turnedOn = next.enabled && !wasOn;
    account.botCfg = next;
    dirty.add(account.pseudo);
    if (turnedOn) note(account, 'info', 'Robot activé : il analyse chaque minute, sur le serveur, même quand tu es déconnecté.');
    if (!next.enabled && wasOn) note(account, 'info', 'Robot désactivé.');
    res.json({ config: next });
  });

  app.post('/api/mybot/run', auth, async (req, res) => {
    const account = req.account;
    try {
      const cfg = cfgOf(account);
      const result = await runAccount(account, { dry: !cfg.enabled });
      res.json({ ok: true, ...result, log: account.myBotLog ?? [], lastRun: account.myBotLastRun });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Analyse impossible.' });
    }
  });


  /* ---------- indice Warren 0–100 (tous indicateurs + actualités + fondamentaux) ---------- */

  const scoreCache = new Map();
  const tmo = (p, ms, fallback) => Promise.race([p, new Promise((resolve, reject) => setTimeout(() => (fallback === undefined ? reject(new Error('délai dépassé')) : resolve(fallback)), ms))]);
  app.get('/api/score', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const symbol = String(req.query.symbol || '').toUpperCase();
    if (!symbolSet.has(symbol)) return res.status(400).json({ error: 'Instrument inconnu.' });
    const hit = scoreCache.get(symbol);
    if (hit && Date.now() - hit.at < 60_000) return res.json(hit.body);
    try {
      const daily = (await tmo(data.series(symbol, '1day', 700), 20_000)).S;
      let hourly = null;
      try { hourly = (await tmo(data.series(symbol, '1h', 300), 8_000)).S; } catch { /* intraday absent */ }
      const [newsItems, finBody, marketItems] = await Promise.all([
        tmo(getHeadlines('symbol', symbol), 8_000, []).catch(() => []),
        tmo(getFinancials(symbol), 8_000, null).catch(() => null),
        CRYPTO_LINKED.has(symbol) ? getHeadlines('markets').catch(() => []) : Promise.resolve([]),
      ]);
      const news = sentimentOf(newsItems);
      const crypto = CRYPTO_LINKED.has(symbol) ? sentimentOf(marketItems.filter((i) => /bitcoin|crypto|ethereum|btc\b/i.test(i.title))) : null;
      const result = fullScore({ daily, hourly, news, fundamentals: fundamentalScore(finBody, { price: daily.close[daily.n - 1] }), crypto });
      if (!result) return res.status(404).json({ error: 'Historique insuffisant pour noter cette valeur.' });
      const adv = advise(daily, hourly);
      const body = { symbol, ...result, price: quoteCache.get(symbol)?.price ?? adv.price, stop: adv.stop, target: adv.target, updatedAt: Date.now() };
      scoreCache.set(symbol, { at: Date.now(), body });
      if (!hit || Date.now() - hit.at > 10 * 60_000) void warrenDb.analysis(body);
      res.json(body);
    } catch (error) {
      res.status(502).json({ error: `Note indisponible : ${error.message}` });
    }
  });

  app.post('/api/mybot/act', auth, async (req, res) => {
    const account = req.account;
    const symbol = String(req.body?.symbol ?? '').toUpperCase();
    if (!symbolSet.has(symbol)) return res.status(400).json({ error: 'Instrument inconnu.' });
    if (!getMarketStatus(Date.now()).open) return res.status(400).json({ error: 'Marché fermé : réessaie pendant la séance.' });

    try {
      const a = await adviceFor(symbol, 60_000);
      const price = quoteCache.get(symbol)?.price ?? a.price;
      const dir = Math.sign(a.score);
      if (!dir || Math.abs(a.score) < 25 || !a.stop || !a.target || !price) return res.status(400).json({ error: 'Pas de signal assez net sur cette valeur.' });

      const cfg = cfgOf(account);
      const position = account.portfolio.positions.find((p) => p.symbol === symbol);

      if (position) {
        const long = position.quantity > 0;
        if ((dir > 0) !== long) {
          placeOrder(account, symbol, long ? 'VENTE' : 'ACHAT', Math.abs(position.quantity));
          note(account, 'sell', `${symbol} : position clôturée sur ton clic (signal ${a.verdict}).`);
          return res.json({ ok: true, message: `Position ${symbol} clôturée.` });
        }
        return res.status(400).json({ error: 'Tu as déjà une position dans ce sens.' });
      }

      const qty = sizeOf(account, cfg, price, a.stop);
      if (qty < 0.001) return res.status(400).json({ error: 'Liquidités ou risque insuffisants pour cet ordre.' });

      placeOrder(account, symbol, dir > 0 ? 'ACHAT' : 'VENTE', qty, a.stop, a.target);
      note(account, 'buy', `${symbol} : ${dir > 0 ? 'achat' : 'vente à découvert'} de ${qty} sur ton clic (${a.verdict}), stop ${a.stop} $, objectif ${a.target} $.`);
      res.json({ ok: true, message: `${dir > 0 ? 'Achat' : 'Vente'} de ${qty} ${symbol}, stop ${a.stop} $, objectif ${a.target} $.` });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Ordre impossible.' });
    }
  });

  return { signals: () => signals };
}
