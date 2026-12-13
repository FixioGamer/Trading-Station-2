/* =========================================================
   WARREN : robot de trading côté serveur, multi-stratégies, qui apprend
   Un vrai compte (pseudo + PIN) visible au classement. Il travaille sur
   le serveur : même si personne n'est connecté, même si tu es hors ligne
   (le serveur doit rester allumé).

   STRATÉGIES (comme un fonds quantitatif : plusieurs façons de gagner)
   - tendance        : MM 20/50/200 + ADX + MACD + RSI (swing, plusieurs jours)
   - retour moyenne  : RSI + Bollinger quand le marché n'a pas de tendance forte
   - cassure         : plus haut / plus bas 20 bougies + volume
   - momentum        : force relative sur 60 séances
   - scalping        : bougies 5 min, VWAP + Stochastique + volume (quelques dizaines de minutes)
   - événement       : actualités très marquées / résultats d'entreprise + confirmation du prix
   Il peut acheter ET vendre à découvert, avec un levier de 1 à 3 selon la conviction.

   FILTRES : régime du marché (SPY), calendrier économique (pas d'entrée avant
   NFP / CPI / Fed, levier coupé avant la publication), résultats d'entreprises,
   ambiance des titres d'actualité, limites par secteur, risque total ouvert,
   disjoncteur de perte journalière, réduction du risque en cas de repli.

   APPRENTISSAGE
   1. Simulation : toutes les 12 h il rejoue chaque stratégie sur ~6 ans de
      bougies de tout l'univers (stop, objectif, durée, frais), mesure l'espérance
      de gain hors échantillon, choisit le meilleur seuil de signal et règle le
      poids de chaque stratégie. Monte-Carlo pour calibrer le risque.
   2. Réel : à chaque trade clôturé il mesure son résultat en multiple du risque
      (R), met à jour la fiabilité de la stratégie, écrit une leçon et met la
      valeur en pause après une perte.
   Son cerveau est enregistré dans le compte : il survit aux redémarrages.

   Simulation uniquement, pas un conseil en investissement.
   Identifiants : BOT_PSEUDO (défaut « Warren ») et BOT_PIN dans le .env.
   ========================================================= */

import crypto from 'node:crypto';
import {
  STRATEGIES, SWING_STRATEGIES, buildSeries, simulate, precompute, metricsOf, DEFAULT_COST_BPS, statsOf, monteCarlo, regimeOf, sectorOf,
  createData, nyMinutes, clamp, round,
} from './Engine.mjs';
import { loadCalendar, loadEarnings, macroState, earningsState } from './Calendar.mjs';
import { getHeadlines } from './extras.mjs';
import { getFinancials } from './financials.mjs';
import { warrenDb } from './warrenstore.mjs';
import { fundamentalScore, CRYPTO_LINKED } from './scoring.mjs';
import { randomGenome, mutate, crossover, evaluate as evalGenome, passes as genomePasses, scoreOf as genomeScore, keyOf as genomeKey, describe as describeGenome, firesNow, ATOM_COUNT, sigsOf } from './genome.mjs';
import { loadLong, getLong, longStatus, bucketTrades, summarize, WINDOWS } from './longhistory.mjs';

const UNIVERSE = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'AMD', 'NFLX',
  'ORCL', 'CRM', 'ADBE', 'PLTR', 'UBER', 'JPM', 'BAC', 'GS', 'V', 'MA',
  'XOM', 'CVX', 'LLY', 'JNJ', 'UNH', 'ABBV', 'WMT', 'COST', 'KO', 'PG',
  'CAT', 'BA', 'DIS', 'SPY', 'QQQ', 'IWM', 'GLD', 'XLF', 'XLK', 'SMH',
  'INTC', 'QCOM', 'CSCO', 'IBM', 'NOW', 'PANW', 'CRWD', 'MS', 'AXP', 'BLK',
  'COP', 'SLB', 'MRK', 'PFE', 'AMGN', 'DE', 'GE', 'HON', 'UPS', 'RTX',
  'LMT', 'PEP', 'MCD', 'NKE', 'SBUX', 'ABNB', 'BKNG', 'XLE', 'XLV', 'USO',
];
const SCALP_LIST = ['NVDA', 'TSLA', 'AAPL', 'AMD', 'META', 'AMZN', 'MSFT', 'SPY', 'QQQ', 'PLTR'];

const TFS = { trend: ['1day'], momentum: ['1day'], volatility: ['1day'], mtf: ['1day'], quant: ['1day'], meanrev: ['1h', '1day'], breakout: ['1h', '1day'], scalp: ['5min'] };
const STRAT_LABEL = {
  trend: 'Tendance', meanrev: 'Retour à la moyenne', breakout: 'Cassure', momentum: 'Momentum', scalp: 'Scalping', event: 'Événement', volatility: 'Volatilité', mtf: 'Multi-échelles', quant: 'Quantitative', lib: 'Bibliothèque',
};
const ALL_STRATS = ['trend', 'meanrev', 'breakout', 'momentum', 'volatility', 'mtf', 'quant', 'scalp', 'event', 'lib'];

const STATUS_MULT = { 'validée': 1.1, validation: 1, simulation: 0.85, 'développement': 0.7, suspendue: 0, 'abandonnée': 0 };
const CYCLE_MS = 30_000;
// Serveur dédié à Warren (WARREN_MODE=bot) : tout le processeur sert à la recherche.
const DEDICATED = (process.env.WARREN_MODE || '').trim() === 'bot';
const BACKTEST_EVERY_MS = 12 * 3600_000;
const MAX_POSITIONS = 10;
const MAX_PER_SECTOR = 4;
const BASE_RISK = 0.012; // part du capital risquée par trade
const MAX_OPEN_RISK = 0.15; // risque total ouvert maximum
const MAX_MARGIN_PCT = 0.2; // marge maximale par position
const DAILY_LOSS_STOP = 0.06;
const ENTRY_MIN = 0.45;
const LOG_MAX = 100;
const LESSON_MAX = 40;

/* ----- sentiment des titres ----- */

const POS = /\b(beat|beats|surge|surges|soar|soars|rally|rallies|record|upgrade|upgraded|raises|raised|strong|jumps?|gains?|rises?|profit|growth|approval|approved|outperform|bullish|boost|rebound|tops|optimism|wins?|breakthrough|buyback|partnership|contract)\b/i;
const NEG = /\b(miss|misses|plunge|plunges|tumble|tumbles|downgrade|downgraded|lawsuit|probe|investigation|recall|cuts?|layoffs?|falls?|slump|warning|warns?|bankruptcy|fraud|tariffs?|sell-?off|crash|slides?|drops?|weak|recession|fears?|loss|losses|war|default|sanctions|halt|resigns?|delay|delays|delayed|ban|banned|fine|fined)\b/i;

function sentimentOf(items, now) {
  let sum = 0;
  let weight = 0;
  const hits = [];

  for (const item of items.slice(0, 14)) {
    const age = now - item.time;
    const w = age < 3 * 3600_000 ? 1 : age < 12 * 3600_000 ? 0.6 : 0.3;
    const s = (POS.test(item.title) ? 1 : 0) - (NEG.test(item.title) ? 1 : 0);
    sum += s * w;
    weight += w;
    if (s !== 0 && hits.length < 3) hits.push({ s, title: item.title, recent: age < 6 * 3600_000 });
  }

  return { value: weight ? clamp((sum / weight) * 1.6, -1, 1) : 0, hits };
}

/* ----- robot ----- */

export function startBot(ctx) {
  const {
    accounts, dirty, quoteCache, freshAccount, processAccount, newId, loadHistory,
    symbolSet, getMarketStatus, currentFx, totalEquityOf,
  } = ctx;

  const data = ctx.data ?? createData(loadHistory);
  const isPrimary = ctx.isPrimary ?? (() => true);
  const rawPseudo = (process.env.BOT_PSEUDO || 'Warren').trim();
  const pseudo = rawPseudo.toLowerCase();
  const coreUniverse = UNIVERSE.filter((s) => symbolSet.has(s));
  const NO_TRADE = new Set(['TQQQ', 'SQQQ', 'SPXL', 'SPXS', 'SOXL', 'SOXS', 'VXX', 'UUP', 'BITO']); // produits à levier ou à terme : hors périmètre
  const extraUniverse = [...symbolSet].filter((s) => !coreUniverse.includes(s) && !NO_TRADE.has(s));
  const universe = [...coreUniverse, ...extraUniverse];
  const scalpList = SCALP_LIST.filter((s) => symbolSet.has(s));
  let generated = '';

  let pin = (process.env.BOT_PIN || '').trim();
  if (!/^\d{4,12}$/.test(pin)) pin = '';

  let account = accounts.get(pseudo);

  if (!account) {
    if (!pin) {
      pin = String(crypto.randomInt(100000, 999999));
      generated = pin;
    }
    account = freshAccount(pseudo, pin);
    account.settings.showInRanking = true;
    account.isBot = true;
    accounts.set(pseudo, account);
    dirty.add(pseudo);
  } else {
    account.isBot = true;
    if (pin) {
      const salt = crypto.randomBytes(16).toString('hex');
      account.pin = { salt, hash: crypto.scryptSync(pin, salt, 32).toString('hex') };
      dirty.add(pseudo);
    }
  }

  for (const [name, other] of accounts) {
    if (name !== pseudo && other.isBot) {
      other.isBot = false;
      other.settings = { ...other.settings, showInRanking: false };
      dirty.add(name);
    }
  }

  console.log(
    `Robot « ${rawPseudo} » actif. Connexion : pseudo « ${rawPseudo} » · PIN ` +
      (generated ? `${generated} (généré : note-le, mets BOT_PIN dans .env pour le fixer)` : pin ? 'celui de BOT_PIN' : 'inchangé'),
  );

  account.botLog = Array.isArray(account.botLog) ? account.botLog : [];

  /* ---- cerveau persistant ---- */
  const saved = account.brain?.version === 3 ? account.brain : {};
  const brain = (account.brain = {
    version: 3,
    generation: 0,
    trained: 0,
    lastBacktest: 0,
    backtest: null,
    mc: null,
    edge: {},
    open: {},
    cooldown: {},
    lessons: [],
    stats: { trades: 0, wins: 0, sumPnl: 0, sumR: 0, recent: [] },
    symbolStats: {},
    peak: 0,
    day: { key: '', equity: 0 },
    ...saved,
  });
  brain.strat = brain.strat ?? {};
  for (const s of ALL_STRATS) {
    brain.strat[s] = {
      w: s === 'scalp' || s === 'event' ? 0.6 : 0.8,
      minSig: 0.5,
      bt: null,
      status: s === 'event' ? 'simulation' : 'développement',
      validationRuns: 0,
      failRuns: 0,
      live: { n: 0, wins: 0, sumR: 0, ewma: 0 },
      ...(brain.strat[s] ?? {}),
    };
  }

  const status = {
    lastRun: 0,
    macro: { bias: 0, reasons: [], imminent: null },
    regime: null,
    note: 'En attente de la prochaine séance.',
    sentiment: { market: 0, hits: [] },
    backtesting: false,
    watch: [],
    halted: '',
  };

  const log = (symbol, action, reason) => {
    account.botLog.unshift({ t: Date.now(), symbol, action, reason });
    void warrenDb.decision({ t: Date.now(), symbol, action, reason });
    if (account.botLog.length > LOG_MAX) account.botLog.length = LOG_MAX;
    dirty.add(pseudo);
  };

  const lesson = (text) => {
    brain.lessons.unshift({ t: Date.now(), text });
    if (brain.lessons.length > LESSON_MAX) brain.lessons.length = LESSON_MAX;
    dirty.add(pseudo);
  };

  function placeOrder(symbol, side, quantity, stopLoss, takeProfit, leverage = 1) {
    const order = {
      id: newId(),
      symbol,
      name: symbol,
      side,
      type: 'MARCHÉ',
      quantity,
      leverage,
      stopLoss,
      takeProfit,
      stopTriggered: false,
      status: 'EN ATTENTE',
      createdAt: new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }),
      createdMs: Date.now(),
    };
    account.portfolio = { ...account.portfolio, orders: [order, ...account.portfolio.orders].slice(0, 200) };
    processAccount(account);
    dirty.add(pseudo);
    return account.portfolio.orders.find((o) => o.id === order.id) ?? order;
  }

  /** Un ordre de Warren déjà en attente sur ce titre ? (évite d'empiler des ordres de clôture identiques) */
  const pendingOrder = (symbol) => account.portfolio.orders.find((o) => o.symbol === symbol && o.status === 'EN ATTENTE');
  /** Annule les ordres de Warren restés sans exécution depuis plus de 4 minutes (cours absent, hors séance…). */
  function cancelStaleOrders(now) {
    let n = 0;
    const orders = account.portfolio.orders.map((o) => {
      if (o.status === 'EN ATTENTE' && now - (o.createdMs ?? 0) > 4 * 60_000) { n += 1; return { ...o, status: 'ANNULÉ', note: 'Non exécuté : cours indisponible ou hors séance.' }; }
      return o;
    });
    if (n) { account.portfolio = { ...account.portfolio, orders }; dirty.add(pseudo); tech('warn', `${n} ordre(s) non exécuté(s) depuis plus de 4 min annulé(s) : Warren les recalculera au prochain cycle.`); }
  }

  /* ================== 1. SIMULATION SUR L'HISTORIQUE ================== */

  /* Journal technique (visible de l'administrateur) */
  const tech = (level, text) => {
    brain.tech = Array.isArray(brain.tech) ? brain.tech : [];
    brain.tech.unshift({ t: Date.now(), level, text });
    void warrenDb.event({ t: Date.now(), level, text });
    if (brain.tech.length > 300) brain.tech.length = 300;
    dirty.add(pseudo);
  };

  const lcb = (rs) => {
    // borne basse de confiance de l'espérance : moyenne - 1 écart-type de la moyenne (pénalise les petits échantillons)
    const n = rs.length;
    if (n < 2) return -9;
    const m = rs.reduce((x, y) => x + y, 0) / n;
    const sd = Math.sqrt(rs.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1));
    return m - sd / Math.sqrt(n);
  };
  const avg = (rs) => (rs.length ? rs.reduce((x, y) => x + y, 0) / rs.length : 0);

  const statusOf = (st) => {
    if (st.failRuns >= 5) return 'abandonnée';
    if (st.live.n >= 8 && st.live.ewma < -0.3) return 'suspendue';
    if (!st.bt) return 'développement';
    if (st.validationRuns >= 3) return 'validée';
    if (st.validationRuns >= 1) return 'validation';
    return 'simulation';
  };

  let libSeen = null;
  const fundView = new Map(); // dernières analyses fondamentales faites par Warren (affichées dans le centre admin)
  /** Warren cède la place aux visiteurs : dès qu'une requête de l'application date de moins de 15 s, il ne calcule plus que par petits morceaux espacés. */
  const politeYield = () => {
    const busy = Date.now() - (globalThis.__lastUserHit ?? 0) < 15_000;
    return new Promise((resolve) => (busy ? setTimeout(resolve, 300) : setImmediate(resolve)));
  };
  let runSeq = 0;
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé')), ms))]);
  async function runBacktest() {
    if (status.backtesting && Date.now() - (status.backtestStart ?? 0) < 20 * 60_000) return;
    if (status.backtesting) tech('warn', 'Entraînement précédent bloqué depuis plus de 20 min : abandonné, un nouveau démarre.');
    const myRun = ++runSeq;
    const dead = () => myRun !== runSeq; // une relance a remplacé cet entraînement
    status.backtesting = true;
    status.backtestStart = Date.now();
    const t0 = Date.now();
    tech('info', 'Entraînement : début (validation walk-forward, frais et glissement inclus).');
    void loadLong((m) => tech('info', m)).catch((e) => tech('warn', `Historique long indisponible : ${e.message}`));

    try {
      // Grille de paramètres : seuil de signal × largeur du stop × distance de l'objectif.
      const THRESH = [0.35, 0.45, 0.55, 0.65];
      const SM = [0.7, 1, 1.4];
      const TM = [0.7, 1, 1.5, 2];
      const TRAIN_END = 0.6; // premiers 60 % de l'historique : sélection des paramètres
      // Les 40 % restants, jamais vus pendant la sélection : deux plis de validation (A puis B).
      const pool = {}; // strat -> clé -> { th, sm, tm, tr: [R], a: [R], b: [R], all: [trades], S }
      const edge = {};
      const sample = {}; // strat -> série de référence pour les dates
      let samples = 0;
      let sims = 0;
      let mcPaths = 0;
      let fetched = 0;
      const libSeries = [];

      // Recherche : grille fixe + réglage en service + variations aléatoires autour du champion + tirages globaux.
      const rnd = (a, b) => a + Math.random() * (b - a);
      const r2 = (x) => Math.round(x * 100) / 100;
      const paramSets = (strat) => {
        const st = brain.strat[strat];
        const m = new Map();
        const add = (th, sm, tm, hm = 1) => m.set(`${th}|${sm}|${tm}|${hm}`, { th, sm, tm, hm });
        for (const th of THRESH) for (const sm of SM) for (const tm of TM) add(th, sm, tm, 1);
        add(st.minSig, st.stopMul ?? 1, st.targetMul ?? 1, st.holdMul ?? 1);
        for (let k = 0; k < 30; k++) {
          if (k < 18) add(r2(clamp(st.minSig + rnd(-0.1, 0.1), 0.25, 0.85)), r2(clamp((st.stopMul ?? 1) * rnd(0.8, 1.25), 0.5, 2.2)), r2(clamp((st.targetMul ?? 1) * rnd(0.8, 1.25), 0.5, 3)), r2(clamp((st.holdMul ?? 1) * rnd(0.8, 1.25), 0.5, 2)));
          else add(r2(rnd(0.25, 0.8)), r2(rnd(0.5, 2.2)), r2(rnd(0.5, 3)), r2(rnd(0.6, 1.8)));
        }
        return [...m.values()];
      };
      const PS = {};
      for (const x of [...SWING_STRATEGIES, 'scalp']) PS[x] = paramSets(x);

      const lab = async (strat, S, perSymbol, costBps) => {
        const sigs = precompute(S, strat);
        sample[strat] ??= S;
        for (const { th, sm, tm, hm } of PS[strat]) {
          const trades = simulate(S, strat, th, 210, { sigs, stopMul: sm, targetMul: tm, holdMul: hm, costBps });
          sims += trades.length;
          const bucket = ((pool[strat] ??= {})[`${th}|${sm}|${tm}|${hm}`] ??= { th, sm, tm, hm, tr: [], a: [], b: [], all: [] });
          for (const t of trades) {
            if (t.p < TRAIN_END) bucket.tr.push(t.R);
            else if (t.p < 0.8) bucket.a.push(t.R);
            else bucket.b.push(t.R);
            if (t.p >= TRAIN_END) bucket.all.push(t);
            if (perSymbol && th === 0.45 && sm === 1 && tm === 1.5 && hm === 1) perSymbol.push(t.R);
          }
        }
      };

      // Échantillon : les valeurs de référence + un tirage aléatoire des autres ; toutes finissent par être couvertes.
      const shuffled = [...extraUniverse].sort(() => Math.random() - 0.5);
      const trainList = [...coreUniverse, ...shuffled.slice(0, 140)];

      for (const symbol of trainList) {
        if (dead()) return;
        await politeYield();
        let S;
        try {
          S = (await withTimeout(data.series(symbol, '1day', 1500), 25_000)).S;
          fetched += 1;
        } catch (error) {
          tech('warn', `Données indisponibles pour ${symbol} : ${error.message}`);
          continue;
        }
        if (S.n < 320) continue;
        libSeries.push(S);
        samples += S.n;
        const mine = [];
        for (const strat of SWING_STRATEGIES) await lab(strat, S, mine, DEFAULT_COST_BPS.daily);
        edge[symbol] = { n: mine.length, avgR: mine.length ? round(avg(mine), 3) : 0 };

        if (scalpList.includes(symbol)) {
          try {
            const S5 = (await withTimeout(data.series(symbol, '5min', 4000), 25_000)).S;
            if (S5.n > 600) {
              samples += S5.n;
              await lab('scalp', S5, null, DEFAULT_COST_BPS.intraday);
            }
          } catch {
            // pas d'historique intraday pour ce titre
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      if (samples < 4000) throw new Error('historique insuffisant');

      const allR = [];
      const changes = [];

      for (const strat of [...SWING_STRATEGIES, 'scalp']) {
        const st = brain.strat[strat];
        const combos = Object.entries(pool[strat] ?? {}).filter(([, c]) => c.tr.length >= 40 && c.a.length + c.b.length >= 20);
        if (!combos.length) {
          st.status = statusOf(st);
          continue;
        }

        // Challenger : meilleur réglage SUR L'ENTRAÎNEMENT uniquement (borne basse de confiance).
        let challenger = null;
        for (const [k, c] of combos) {
          const sc = lcb(c.tr);
          if (!challenger || sc > challenger.sc) challenger = { k, c, sc };
        }
        // Champion : réglage actuellement en service, évalué sur les MÊMES données de validation.
        const champKey = `${st.minSig}|${st.stopMul ?? 1}|${st.targetMul ?? 1}|${st.holdMul ?? 1}`;
        const champion = pool[strat]?.[champKey];

        const testScore = (c) => avg([...c.a, ...c.b]);
        const chTest = testScore(challenger.c);
        const cpTest = champion && champion.a.length + champion.b.length >= 20 ? testScore(champion) : null;

        // Promotion : seulement si le challenger fait mieux que le champion sur données inédites.
        // Il doit faire mieux d'au moins 0,02 R ET sur chacun des deux plis : un gain dû au hasard d'un échantillon ne passe pas.
        const promote = cpTest === null || (chTest > cpTest + 0.02 && avg(challenger.c.a) > avg(champion.a) && avg(challenger.c.b) > avg(champion.b));
        const use = promote ? challenger.c : champion;
        const useKey = promote ? challenger.k : champKey;

        if (promote && cpTest !== null && (use.th !== st.minSig || use.sm !== (st.stopMul ?? 1) || use.tm !== (st.targetMul ?? 1) || use.hm !== (st.holdMul ?? 1))) {
          changes.push(`${STRAT_LABEL[strat]} : seuil ${st.minSig}→${use.th}, stop ×${st.stopMul ?? 1}→${use.sm}, objectif ×${st.targetMul ?? 1}→${use.tm}, durée ×${st.holdMul ?? 1}→${use.hm} (validation ${round(cpTest, 3)} R → ${round(chTest, 3)} R)`);
        }

        st.minSig = use.th;
        st.stopMul = use.sm;
        st.targetMul = use.tm;
        st.holdMul = use.hm;

        const A = avg(use.a);
        const B = avg(use.b);
        const test = [...use.a, ...use.b];
        const robust = use.a.length >= 15 && use.b.length >= 15 && A > 0 && B > 0 && avg(test) > 0.03;
        st.validationRuns = robust ? (st.validationRuns ?? 0) + 1 : 0;
        st.failRuns = robust ? 0 : (st.failRuns ?? 0) + 1;

        const metrics = metricsOf(use.all, sample[strat]);
        st.metrics = metrics;
        st.bt = {
          n: use.tr.length + test.length,
          win: round(test.filter((r) => r > 0).length / Math.max(1, test.length), 2),
          avgR: round(avg(use.tr), 3),
          oos: round(avg(test), 3),
          oosN: test.length,
          foldA: round(A, 3),
          foldB: round(B, 3),
          train: round(avg(use.tr), 3),
        };

        const target = clamp(0.4 + 1.8 * st.bt.oos, 0.1, 2);
        const L = st.live;
        const wLive = L.n >= 6 ? clamp(0.4 + 1.8 * L.ewma, 0.1, 2) : null;
        st.w = round(wLive === null ? target : 0.4 * target + 0.6 * wLive, 2);
        st.status = statusOf(st);
        if (st.status === 'validée' || st.status === 'validation') allR.push(...test);
        void useKey;
      }

      // Versionnement : une nouvelle version n'existe que si au moins un réglage a été promu.
      brain.versions = Array.isArray(brain.versions) ? brain.versions : [];
      const snapshot = () => Object.fromEntries(ALL_STRATS.map((x) => [x, { minSig: brain.strat[x].minSig, stopMul: brain.strat[x].stopMul ?? 1, targetMul: brain.strat[x].targetMul ?? 1, oos: brain.strat[x].bt?.oos ?? null, status: brain.strat[x].status ?? 'développement' }]));
      const globalOos = (() => {
        const xs = ALL_STRATS.map((x) => brain.strat[x].bt?.oos).filter((v) => typeof v === 'number');
        return xs.length ? round(avg(xs), 3) : null;
      })();
      if (!brain.versions.length || changes.length) {
        brain.ver = (brain.ver ?? 0) + 1;
        brain.versions.unshift({ v: `V${brain.ver}`, at: Date.now(), oos: globalOos, changes: brain.versions.length ? changes : ['Version initiale : réglages issus du premier entraînement.'], params: snapshot() });
        brain.versions = brain.versions.slice(0, 30);
        void warrenDb.version(brain.versions[0]);
        tech('info', `Nouvelle version V${brain.ver} promue (${changes.length || 1} changement(s)) : ${changes.slice(0, 2).join(' | ')}`);
      } else {
        tech('info', `Aucune promotion : le challenger n'a pas dépassé la version V${brain.ver} sur les données de validation.`);
      }

      // ---- Bibliothèque de stratégies : recherche de combinaisons de conditions (génomes), validées hors échantillon ----
      try {
        brain.hof = brain.hof ?? [];
        const budgetMs = Number(process.env.WARREN_GENOME_SECONDS ?? (DEDICATED ? 150 : 60)) * 1000;
        if (libSeries.length >= 30) {
          const shuf = [...libSeries].sort(() => Math.random() - 0.5);
          const half = Math.floor(shuf.length / 2);
          const setA = shuf.slice(0, Math.min(45, half));
          const setB = shuf.slice(half, half + Math.min(45, shuf.length - half));
          const quickSet = setA.slice(0, 12);
          // Troisième échantillon (valeurs jamais vues dans A ni B quand c'est possible) : confirmation finale avant d'entrer en réserve.
          const used = new Set([...setA, ...setB]);
          const rest = shuf.filter((S) => !used.has(S));
          const setC = rest.length >= 25 ? rest.slice(0, 45) : [...libSeries].sort(() => Math.random() - 0.5).slice(0, Math.min(45, libSeries.length));
          const tg = Date.now();
          let tested = 0;
          let found = 0;
          const simsOf = (e) => e.trades;
          // 1) les génomes déjà retenus sont re-testés sur de NOUVEAUX échantillons : ils doivent continuer à réussir
          for (const h of brain.hof) {
            await politeYield(); // laisse le serveur répondre aux visiteurs
            const e = evalGenome(h.g, setB, DEFAULT_COST_BPS.daily);
            sims += simsOf(e);
            h.runs = (h.runs ?? 1) + 1;
            if (genomePasses(e)) { h.ok = (h.ok ?? 1) + 1; h.score = round(0.5 * (h.score ?? genomeScore(e)) + 0.5 * genomeScore(e), 3); h.stats = { a: round(e.a, 3), b: round(e.b, 3), n: e.nA + e.nB, sym: round(e.symShare, 2), stress: e.stressR == null ? null : round(e.stressR, 3) }; }
            else h.ko = (h.ko ?? 0) + 1;
          }
          brain.hof = brain.hof.filter((h) => (h.ko ?? 0) < 3 || (h.ok ?? 1) / (h.runs ?? 1) > 0.5);
          // 2) nouvelles explorations : tirages aléatoires, mutations et croisements des meilleurs
          libSeen = libSeen ?? new Set();
          if (libSeen.size > 600_000) libSeen.clear();
          while (Date.now() - tg < budgetMs) {
            await politeYield(); // un calcul de quelques millisecondes, puis on rend la main
            for (let k = 0; k < 3; k++) {
              const r = Math.random();
              let g;
              if (brain.hof.length >= 2 && r < 0.25) g = crossover(brain.hof[Math.floor(Math.random() * brain.hof.length)].g, brain.hof[Math.floor(Math.random() * brain.hof.length)].g);
              else if (brain.hof.length && r < 0.6) g = mutate(brain.hof[Math.floor(Math.random() * brain.hof.length)].g);
              else g = randomGenome();
              const key = genomeKey(g);
              if (libSeen.has(key)) continue; // jamais deux fois le même test
              libSeen.add(key);
              // Tri rapide : un test sur 12 valeurs seulement écarte la grande majorité des combinaisons sans intérêt
              // (entraînement non positif ou trop peu de trades). Seules les survivantes passent au test complet.
              const q = evalGenome(g, quickSet, DEFAULT_COST_BPS.daily);
              tested += 1;
              sims += simsOf(q);
              if (q.nTrain < 12 || !(q.train > 0)) continue;
              const e = evalGenome(g, setA, DEFAULT_COST_BPS.daily);
              sims += simsOf(e);
              if (!genomePasses(e)) continue;
              // confirmation sur un autre échantillon de valeurs
              const e2 = evalGenome(g, setB, DEFAULT_COST_BPS.daily);
              sims += simsOf(e2);
              if (!genomePasses(e2)) continue;
              const e3 = evalGenome(g, setC, DEFAULT_COST_BPS.daily);
              sims += simsOf(e3);
              if (!(e3.nA >= 15 && e3.nB >= 15 && e3.a > 0 && e3.b > 0 && e3.symShare >= 0.5)) continue; // troisième confirmation
              found += 1;
              const sc = round((genomeScore(e) + genomeScore(e2)) / 2, 3);
              if (!brain.hof.some((h) => genomeKey(h.g) === key)) brain.hof.push({ g, at: Date.now(), runs: 2, ok: 2, ko: 0, score: sc, stats: { a: round(e2.a, 3), b: round(e2.b, 3), n: e2.nA + e2.nB, sym: round(e2.symShare, 2), stress: e2.stressR == null ? null : round(e2.stressR, 3) } });
            }
            await new Promise((resolve) => setTimeout(resolve, 0));
            if (libSeen.size > 400_000) libSeen.clear();
          }
          brain.hof.sort((x, y) => y.score - x.score);
          brain.hof = brain.hof.slice(0, 40);
          brain.genomesTested = (brain.genomesTested ?? 0) + tested;
          const lib = brain.strat.lib;
          const solid = brain.hof.filter((h) => (h.ok ?? 0) >= 3);
          lib.bt = solid.length ? { oos: round(avg(solid.map((h) => h.score)), 3), foldA: round(avg(solid.map((h) => h.stats?.a ?? 0)), 3), foldB: round(avg(solid.map((h) => h.stats?.b ?? 0)), 3) } : null;
          lib.status = solid.length >= 3 ? 'validée' : brain.hof.length ? 'simulation' : 'développement';
          // Test de taille de position : la bibliothèque confirmée, jouée avec 0,5 / 1 / 2 / 3 % de risque par trade
          if (solid.length) {
            const pool = [];
            for (const h of solid.slice(0, 15)) pool.push(...(evalGenome(h.g, setB, DEFAULT_COST_BPS.daily).rs ?? []));
            if (pool.length >= 60) {
              brain.sizing = {};
              for (const risk of [0.005, 0.01, 0.02, 0.03]) {
                const m = monteCarlo(pool, risk, 60, 60_000);
                mcPaths += 60_000;
                brain.sizing[risk] = { p5: m.p5, p50: m.p50, p95: m.p95, probDD12: m.probDD12, probDD25: m.probDD25 };
              }
              brain.sizing.n = pool.length;
            }
          }
          tech('info', `Bibliothèque : ${tested.toLocaleString('fr-FR')} nouvelles combinaisons testées (${found} ont réussi trois validations), ${brain.hof.length} en réserve dont ${solid.length} confirmées 3 fois ou plus. Total testé : ${brain.genomesTested.toLocaleString('fr-FR')} sur ${ATOM_COUNT} conditions.`);
        }
      } catch (error) {
        tech('warn', `Bibliothèque de stratégies : erreur ${error.message}`);
      }

      // ---- Tests de crise sur 20 à 30 ans d'historique (2000, 2008, 2011, 2015, 2018, Covid, 2022) ----
      try {
        const long = getLong();
        const tCrisis = Date.now();
        const over = () => Date.now() - tCrisis > 150_000; // budget : le serveur doit rester réactif
        if (!long?.length) tech('warn', `Tests de crise : historique long pas encore chargé (${longStatus.symbols}/${longStatus.wanted}${longStatus.failed.length ? `, échecs : ${longStatus.failed.slice(0, 3).join(', ')}` : ''}). Ils auront lieu au prochain entraînement.`);
        if (long?.length) {
          const merge = (acc, b) => { for (const k of Object.keys(b)) (acc[k] ??= []).push(...b[k]); };
          // stratégies classiques : une fois par heure au plus
          if (Date.now() - (brain.crisisAt ?? 0) > 3600_000) {
            brain.crisis = {};
            for (const strat of SWING_STRATEGIES) {
              const acc = {};
              for (const S of long) {
                if (over()) break;
                await politeYield();
                const trades = simulate(S, strat, brain.strat[strat].minSig, 210, { sigs: precompute(S, strat), stopMul: brain.strat[strat].stopMul ?? 1, targetMul: brain.strat[strat].targetMul ?? 1, holdMul: brain.strat[strat].holdMul ?? 1, costBps: DEFAULT_COST_BPS.daily });
                sims += trades.length;
                merge(acc, bucketTrades(S, trades));
              }
              brain.crisis[strat] = summarize(acc);
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
            brain.crisisAt = Date.now();
            tech('info', `Tests de crise : ${SWING_STRATEGIES.length} stratégies rejouées sur ${long.length} valeurs depuis ${longStatus.firstYear}.`);
          }
          // stratégies de la bibliothèque
          for (const h of (brain.hof ?? []).slice(0, 25)) {
            if (h.crisis && h.crisisAt && Date.now() - h.crisisAt < 6 * 3600_000) continue;
            const acc = {};
            if (over()) break;
            for (const S of long) {
              if (over()) break;
              await politeYield();
              const trades = simulate(S, 'trend', 0.5, 210, { sigs: sigsOf(S, h.g), costBps: DEFAULT_COST_BPS.daily });
              sims += trades.length;
              merge(acc, bucketTrades(S, trades));
            }
            h.crisis = summarize(acc);
            h.crisisAt = Date.now();
            const crises = h.crisis.filter((w) => w.kind === 'crise' && w.n >= 15);
            h.crisisScore = crises.length >= 3 ? round(avg(crises.map((w) => w.r)), 3) : null;
            h.robust = h.crisisScore != null && h.crisisScore > -0.05 && crises.filter((w) => w.r > 0).length >= Math.ceil(crises.length / 2);
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      } catch (error) {
        tech('warn', `Tests de crise : erreur ${error.message}`);
      }

      // Monte-Carlo : plusieurs centaines de milliers de trajectoires de 60 trades sur les trades de VALIDATION.
      let mc = null;
      const runs = [];
      for (let k = 0; k < 8 && allR.length >= 20; k++) {
        runs.push(monteCarlo(allR, BASE_RISK, 60, 250_000));
        mcPaths += 250_000;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      if (runs.length) {
        const m = (key) => round(runs.reduce((x, r) => x + r[key], 0) / runs.length, 3);
        mc = { p5: m('p5'), p50: m('p50'), p95: m('p95'), probDD12: m('probDD12'), probDD25: m('probDD25'), paths: runs.length * 250_000 };
      }

      brain.edge = { ...brain.edge, ...edge };
      brain.mc = mc;
      brain.trained += 1;
      brain.simCount = (brain.simCount ?? 0) + sims;
      brain.mcCount = (brain.mcCount ?? 0) + mcPaths;
      brain.runSeconds = (brain.runSeconds ?? 0) + (Date.now() - t0) / 1000;
      brain.lastBacktest = Date.now();
      brain.generation += 1;
      brain.backtest = { samples, symbols: Object.keys(edge).length, sims, seconds: Math.round((Date.now() - t0) / 1000), fetched };

      const ranked = [...SWING_STRATEGIES, 'scalp'].filter((x) => brain.strat[x].bt).sort((x, y) => brain.strat[y].bt.oos - brain.strat[x].bt.oos);
      const best = ranked[0];
      if (best) {
        const st = brain.strat[best];
        lesson(
          `Entraînement n°${brain.trained} : ${sims.toLocaleString('fr-FR')} simulations (${samples.toLocaleString('fr-FR')} bougies, ${brain.backtest.symbols} valeurs), frais et glissement inclus. ` +
            `Meilleure sur données inédites : « ${STRAT_LABEL[best]} » ${st.bt.oos >= 0 ? '+' : ''}${st.bt.oos} R/trade (plis ${st.bt.foldA} / ${st.bt.foldB}), statut ${st.status}. ` +
            (mc ? `Monte-Carlo ${mc.paths.toLocaleString('fr-FR')} trajectoires : repli > 12 % = ${Math.round(mc.probDD12 * 100)} %.` : ''),
        );
      }
      // Historique permanent en base (si PostgreSQL) : une ligne par entraînement + instantané de chaque stratégie.
      void warrenDb
        .run({ sims, mcPaths, seconds: brain.backtest.seconds, symbols: brain.backtest.symbols, samples, version: `V${brain.ver}`, oos: globalOosNow(), promoted: Boolean(brain.versions[0] && Date.now() - brain.versions[0].at < 60_000), details: { fetched } })
        .then((runId) => warrenDb.strategies(runId, ALL_STRATS.map((x) => ({ strat: x, status: brain.strat[x].status, params: { minSig: brain.strat[x].minSig, stopMul: brain.strat[x].stopMul ?? 1, targetMul: brain.strat[x].targetMul ?? 1, holdMul: brain.strat[x].holdMul ?? 1 }, metrics: brain.strat[x].metrics ?? null, bt: brain.strat[x].bt ?? null }))))
        .catch(() => {});
      tech('info', `Entraînement terminé en ${brain.backtest.seconds} s : ${sims.toLocaleString('fr-FR')} simulations, ${fetched} séries, ${ALL_STRATS.filter((x) => brain.strat[x].status === 'validée').length} stratégie(s) validée(s).`);
      log('—', 'Apprentissage', `${sims.toLocaleString('fr-FR')} simulations terminées (total ${brain.simCount.toLocaleString('fr-FR')}) : réglages et poids mis à jour.`);
    } catch (error) {
      tech('error', `Entraînement interrompu : ${error.message}`);
      console.warn('Warren, simulation :', error.message);
    } finally {
      if (myRun === runSeq) status.backtesting = false;
    }
  }

  /* ================== 2. APPRENTISSAGE SUR LES TRADES RÉELS ================== */

  function learnFromClosedTrades(now) {
    for (const [symbol, o] of Object.entries(brain.open)) {
      if (account.portfolio.positions.some((p) => p.symbol === symbol)) continue;

      const trade = account.portfolio.trades.find((t) => t.symbol === symbol && t.closedAt >= o.t);
      if (!trade) {
        if (now - o.t > 4 * 86400_000) delete brain.open[symbol];
        continue;
      }

      const dir = trade.direction === 'SHORT' ? -1 : 1;
      const R = ((trade.exitUSD - trade.entryUSD) * dir) / Math.max(1e-9, o.riskPx);
      const win = R > 0;
      const st = brain.strat[o.strat] ?? brain.strat.trend;
      const L = st.live;

      L.n += 1;
      L.wins += win ? 1 : 0;
      L.sumR += R;
      L.ewma = L.n === 1 ? R : L.ewma * 0.85 + R * 0.15;

      const before = st.w;
      if (L.n >= 6) {
        const wLive = clamp(0.4 + 1.8 * L.ewma, 0.1, 2);
        const wBt = st.bt ? clamp(0.4 + 1.8 * st.bt.oos, 0.1, 2) : st.w;
        st.w = round(0.4 * wBt + 0.6 * wLive, 2);
      }

      const s = brain.stats;
      s.trades += 1;
      s.wins += win ? 1 : 0;
      s.sumR += R;
      s.sumPnl += trade.pnlEUR ?? 0;
      s.recent = [...s.recent, win ? 1 : 0].slice(-20);

      const ss = (brain.symbolStats[symbol] = brain.symbolStats[symbol] ?? { n: 0, sumR: 0 });
      ss.n += 1;
      ss.sumR += R;

      let pause = '';
      if (!win) {
        const ms = o.strat === 'scalp' ? 30 * 60_000 : ss.n >= 3 && ss.sumR < -2 ? 5 * 86400_000 : 86400_000;
        brain.cooldown[symbol] = now + ms;
        pause = ` ${symbol} mis en pause ${ms >= 86400_000 ? Math.round(ms / 86400_000) + ' j' : '30 min'}.`;
      }

      brain.generation += 1;
      lesson(
        `${win ? 'Gain' : 'Perte'} sur ${symbol} (${STRAT_LABEL[o.strat] ?? o.strat}, ${dir > 0 ? 'achat' : 'vente à découvert'} ×${o.leverage}) : ${R >= 0 ? '+' : ''}${round(R, 2)} R. ` +
          `Fiabilité de la stratégie : ${L.n} trades réels, ${round((L.wins / L.n) * 100, 0)} % de réussite.` +
          (Math.abs(st.w - before) >= 0.01 ? ` Poids ${round(before, 2)} → ${st.w}.` : '') +
          pause,
      );
      log(symbol, win ? 'Leçon (gain)' : 'Leçon (perte)', `${round(R, 2)} R avec la stratégie « ${STRAT_LABEL[o.strat] ?? o.strat} » : confiance ajustée.`);

      delete brain.open[symbol];
      dirty.add(pseudo);
    }
  }

  const streakFactor = () => {
    const r = brain.stats.recent;
    if (r.length >= 3 && r.slice(-3).every((x) => x === 0)) return 0.5;
    if (r.length >= 4 && r.slice(-4).every((x) => x === 1)) return 1.15;
    return 1;
  };

  /* ================== 3. ANALYSE ================== */

  const newsCache = new Map();

  async function symbolNews(symbol, now, maxAge = 12 * 60_000) {
    const hit = newsCache.get(symbol);
    if (hit && now - hit.at < maxAge) return hit.sentiment;
    let sentiment = { value: 0, hits: [] };
    try {
      sentiment = sentimentOf(await getHeadlines('symbol', symbol), now);
    } catch {
      // neutre
    }
    newsCache.set(symbol, { at: now, sentiment });
    return sentiment;
  }

  /** Meilleur candidat (stratégie + sens) pour un symbole, après tous les filtres. */
  async function bestCandidate(symbol, ctxm, now) {
    const needDaily = await data.series(symbol, '1day', 700);
    const D = needDaily.S;
    if (D.n < 120) return null;

    const cands = [];
    const cache = { '1day': D };

    for (const strat of SWING_STRATEGIES) {
      for (const tf of TFS[strat]) {
        const S = cache[tf] ?? (cache[tf] = (await data.series(symbol, tf, 700)).S);
        if (S.n < 120) continue;
        const r = STRATEGIES[strat](S, S.n - 1);
        if (r && Math.abs(r.sig) >= brain.strat[strat].minSig) cands.push({ strat, tf, ...r, S });
      }
    }

    // Bibliothèque : stratégies composées validées hors échantillon (au moins 2 confirmations), déclenchées sur la dernière barre.
    for (const h of (brain.hof ?? []).filter((x) => (x.ok ?? 0) >= 2 && !(x.crisisScore != null && x.crisisScore < -0.15)).slice(0, 15)) {
      try {
        if (firesNow(D, h.g)) cands.push({ strat: 'lib', tf: '1day', sig: h.g.dir * 0.7, why: [describeGenome(h.g), `validée hors échantillon (${h.stats?.a >= 0 ? '+' : ''}${h.stats?.a}/${h.stats?.b} R par trade)`], stopATR: h.g.stop, targetATR: h.g.target, hold: h.g.hold, robust: h.robust ?? null, S: D });
      } catch {
        // condition non calculable sur cette valeur : ignorée
      }
    }

    if (scalpList.includes(symbol)) {
      const S = (await data.series(symbol, '5min', 400)).S;
      if (S.n > 120) {
        const r = STRATEGIES.scalp(S, S.n - 1);
        if (r && Math.abs(r.sig) >= 0.55) cands.push({ strat: 'scalp', tf: '5min', ...r, S });
      }
    }

    let news = await symbolNews(symbol, now);
    // Valeurs liées au Bitcoin : le ton des actualités crypto compte presque autant que celui de la valeur elle-même.
    if (CRYPTO_LINKED.has(symbol) && status.sentiment?.crypto) news = { ...news, value: clamp(news.value + 0.7 * status.sentiment.crypto, -1, 1) };
    let fund = null;
    try {
      const finBody = await getFinancials(symbol, { allowFetch: false }); // cache seul : le quota est réservé aux valeurs retenues
      fund = fundamentalScore(finBody, { price: D.close[D.n - 1] });
      if (fund) fundView.set(symbol, { at: Date.now(), value: round(fund.value, 2), why: fund.why, source: fund.source, ratios: finBody?.ratios ? { pe: finBody.ratios.pe, ps: finBody.ratios.ps, peg: finBody.ratios.peg, netMargin: finBody.ratios.netMargin, roe: finBody.ratios.roe, debtToEquity: finBody.ratios.debtToEquity } : null, estimates: finBody?.estimates ? { years: finBody.estimates.years, last: finBody.estimates.results?.[0] ?? null, reco: finBody.estimates.reco } : null, price: D.close[D.n - 1] });
    } catch {
      // fondamentaux indisponibles : ils ne pèsent pas dans la décision
    }
    const ern = earningsState(ctxm.earnList, symbol);
    const last = D.close[D.n - 1];

    // Stratégie « événement » : titres très marqués ou résultats surprenants, confirmés par le prix.
    const recentHits = news.hits.filter((h) => h.recent);
    const move3 = D.n > 4 ? (last / D.close[D.n - 4] - 1) * 100 : 0;
    if (Math.abs(news.value) >= 0.6 && recentHits.length >= 2 && Math.sign(move3) === Math.sign(news.value) && Math.abs(move3) > 0.8) {
      cands.push({ strat: 'event', tf: '1day', sig: Math.sign(news.value) * 0.65, why: [`actualités ${news.value > 0 ? 'très positives' : 'très négatives'} confirmées par le cours`, `« ${recentHits[0].title.slice(0, 70)} »`], stopATR: 1.6, targetATR: 3.2, hold: 3, S: D });
    }
    if (Math.abs(ern.bias) >= 0.6 && !ern.soon) {
      cands.push({ strat: 'event', tf: '1day', sig: Math.sign(ern.bias) * 0.7, why: ern.reasons, stopATR: 1.6, targetATR: 3.5, hold: 4, S: D });
    }

    const out = [];

    for (const c of cands) {
      const dir = Math.sign(c.sig);
      const mult = STATUS_MULT[brain.strat[c.strat].status ?? 'simulation'] ?? 0.85;
      if (!mult) continue; // stratégie suspendue ou abandonnée : aucune entrée
      let adj = Math.abs(c.sig) * mult * clamp(brain.strat[c.strat].w, 0.1, 2) * (dir > 0 ? ctxm.regime.longBias : ctxm.regime.shortBias);
      // Tests de crise (2000, 2008, 2011, 2015, 2018, 2020, 2022…) : une stratégie qui s'effondre en crise est freinée quand le marché est
      // baissier ou volatil ; une stratégie qui a tenu pendant les krachs est renforcée.
      if (ctxm.regime.name === 'baissier' || ctxm.regime.volatile) {
        if (c.strat === 'lib') {
          if (c.robust === true) adj *= 1.15;
          else if (c.robust === false) adj *= 0.75;
        } else {
          const cr = (brain.crisis?.[c.strat] ?? []).filter((w) => w.kind === 'crise' && w.n >= 15 && w.r != null);
          if (cr.length >= 3) {
            const m = cr.reduce((x, w) => x + w.r, 0) / cr.length;
            adj *= m < -0.05 ? 0.8 : m > 0.05 ? 1.1 : 1;
          }
        }
      }

      // Actualités : un titre contraire pénalise, un titre favorable renforce.
      if (c.strat !== 'event') {
        if (news.value * dir < -0.4) adj *= 0.55;
        else if (news.value * dir > 0.4) adj *= 1.1;
      }
      adj *= 1 + 0.12 * clamp(ctxm.macro.bias, -1.5, 1.5) * dir;
      // Fondamentaux : de bons comptes appuient un achat et pénalisent une vente à découvert, et inversement.
      if (fund && c.strat !== 'event' && c.strat !== 'scalp') adj *= 1 + 0.18 * fund.value * dir;

      const why = [...c.why];
      if (news.value * dir < -0.4) why.push('actualités contraires');
      if (news.value * dir > 0.4) why.push('actualités favorables');
      if (fund && Math.abs(fund.value) > 0.25) why.push(`fondamentaux ${fund.value * dir > 0 ? 'favorables' : 'défavorables'} (${fund.why[0]})`);

      const atr = c.S.atr[c.S.n - 1];
      if (!(atr > 0)) continue;
      out.push({ symbol, strat: c.strat, tf: c.tf, dir, adj, sig: c.sig, why, stopATR: c.stopATR * (brain.strat[c.strat].stopMul ?? 1), targetATR: c.targetATR * (brain.strat[c.strat].targetMul ?? 1), hold: c.hold * (brain.strat[c.strat].holdMul ?? 1), atr, price: c.S.close[c.S.n - 1], earningsSoon: ern.soon });
    }

    out.sort((a, b) => b.adj - a.adj);
    lastCands.set(symbol, out);
    return out[0] ?? null;
  }


  /* ================== 3b. PORTEFEUILLES VIRTUELS PAR STRATÉGIE ================== */
  // Chaque stratégie dispose de 100 000 (virtuels) et trade seule, sans tenir compte des autres :
  // on mesure ainsi ce que chacune vaut réellement, indépendamment du portefeuille principal de Warren.
  const lastCands = new Map();
  const SHADOW_CAPITAL = 100_000;
  const SHADOW_MAX_OPEN = 6;
  const SHADOW_RISK = 0.01;
  brain.shadow = brain.shadow ?? {};
  for (const s of ALL_STRATS) {
    brain.shadow[s] = { realized: 0, open: {}, closed: [], eq: [], ...(brain.shadow[s] ?? {}) };
  }

  const shadowCost = (tf, notional) => notional * ((tf === '1day' ? DEFAULT_COST_BPS.daily : DEFAULT_COST_BPS.intraday) / 10000);

  function shadowEnter(c, now) {
    const sh = brain.shadow[c.strat];
    if (!sh || c.adj < ENTRY_MIN || sh.open[c.symbol] || Object.keys(sh.open).length >= SHADOW_MAX_OPEN) return;
    const equity = SHADOW_CAPITAL + sh.realized;
    const stopDist = c.stopATR * c.atr;
    if (!(stopDist > 0)) return;
    const q = quoteCache.get(c.symbol);
    if (!q || now - q.at > 180_000) return; // entrée au cours réel du moment, jamais sur une bougie ancienne
    const px = q.price;
    const qty = Math.min((equity * SHADOW_RISK) / stopDist, (equity * 0.2) / px);
    if (!(qty > 0)) return;
    sh.open[c.symbol] = {
      t: now, dir: c.dir, entry: px, qty: round(qty, 4), tf: c.tf, hold: c.hold, riskPx: stopDist,
      stop: px - c.dir * stopDist, target: px + c.dir * c.targetATR * c.atr, why: c.why.slice(0, 2),
    };
    sh.realized -= shadowCost(c.tf, qty * px);
    dirty.add(pseudo);
  }

  function shadowManage(now) {
    for (const strat of ALL_STRATS) {
      const sh = brain.shadow[strat];
      for (const [symbol, o] of Object.entries(sh.open)) {
        const q = quoteCache.get(symbol);
        if (!q || now - q.at > 300_000) continue;
        const px = q.price;
        let reason = '';
        if (o.dir > 0 ? px <= o.stop : px >= o.stop) reason = 'stop';
        else if (o.dir > 0 ? px >= o.target : px <= o.target) reason = 'objectif';
        else if (now - o.t > holdMs(strat, o.tf, o.hold)) reason = 'durée';
        if (!reason) continue;
        const gross = (px - o.entry) * o.dir * o.qty;
        const pnl = gross - shadowCost(o.tf, o.qty * px);
        sh.realized += pnl;
        void warrenDb.shadowTrade({ strat, symbol, dir: o.dir, entry: o.entry, exit: px, pnl, R: round(gross / (o.riskPx * o.qty), 2), reason, t0: o.t, t1: now });
        sh.closed.unshift({ symbol, dir: o.dir, entry: round(o.entry, 2), exit: round(px, 2), pnl: round(pnl, 2), R: round(gross / (o.riskPx * o.qty), 2), reason, t0: o.t, t1: now });
        if (sh.closed.length > 200) sh.closed.length = 200;
        delete sh.open[symbol];
        dirty.add(pseudo);
      }
      const unreal = Object.entries(sh.open).reduce((a, [sym, o]) => {
        const q = quoteCache.get(sym);
        return a + (q ? (q.price - o.entry) * o.dir * o.qty : 0);
      }, 0);
      const eq = SHADOW_CAPITAL + sh.realized + unreal;
      if (!sh.eq.length || now - sh.eq[sh.eq.length - 1].t > 3600_000) {
        sh.eq.push({ t: now, e: round(eq, 2) });
        if (sh.eq.length > 3000) sh.eq.splice(0, sh.eq.length - 3000);
      }
      sh.last = round(eq, 2);
    }
  }

  function shadowView() {
    return ALL_STRATS.map((s) => {
      const sh = brain.shadow[s];
      const c = sh.closed;
      const wins = c.filter((x) => x.pnl > 0);
      const gp = wins.reduce((a, x) => a + x.pnl, 0);
      const gl = -c.filter((x) => x.pnl <= 0).reduce((a, x) => a + x.pnl, 0);
      let peak = SHADOW_CAPITAL, mdd = 0;
      for (const p of sh.eq) { peak = Math.max(peak, p.e); mdd = Math.max(mdd, 1 - p.e / peak); }
      const eq = sh.last ?? SHADOW_CAPITAL + sh.realized;
      return {
        id: s, label: STRAT_LABEL[s], status: brain.strat[s].status,
        equity: round(eq, 0), returnPct: round((eq / SHADOW_CAPITAL - 1) * 100, 2),
        trades: c.length, open: Object.keys(sh.open).length,
        winRate: c.length ? round((wins.length / c.length) * 100, 0) : null,
        profitFactor: gl > 0 ? round(gp / gl, 2) : null,
        avgR: c.length ? round(c.reduce((a, x) => a + x.R, 0) / c.length, 2) : null,
        maxDD: round(mdd * 100, 1),
        recent: c.slice(0, 8),
      };
    });
  }

  /* ================== 4. CYCLE ================== */

  async function marketSentiment(now) {
    try {
      const items = await getHeadlines('markets');
      const s = sentimentOf(items, now);
      const cr = sentimentOf(items.filter((i) => /bitcoin|crypto|ethereum|\bbtc\b/i.test(i.title)), now);
      status.sentiment = { market: s.value, hits: s.hits, crypto: cr.value, cryptoHits: cr.hits };
    } catch {
      // dernière valeur conservée
    }
  }

  const holdMs = (strat, tf, hold) =>
    strat === 'scalp' ? hold * 5 * 60_000 : tf === '1h' ? hold * 3600_000 * 1.4 : hold * 86400_000 * 1.0;

  let rrAll = 0;
  let rrScalp = 0;

  let cycling = false;
  async function cycle() {
    if (!isPrimary()) return;
    if (cycling) return; // jamais deux cycles en même temps : sinon une clôture serait envoyée deux fois et rouvrirait la position en sens inverse
    cycling = true;
    try {
      const now = Date.now();
      status.lastRun = now;
      learnFromClosedTrades(now);

      // Courbe de capital (un point par heure) : source des rendements journaliers, hebdo, mensuels, annuels.
      brain.equityLog = Array.isArray(brain.equityLog) ? brain.equityLog : [];
      if (!brain.equityLog.length || now - brain.equityLog[brain.equityLog.length - 1].t > 3600_000) {
        brain.equityLog.push({ t: now, e: round(totalEquityOf(account.portfolio, currentFx()), 2), b: quoteCache.get('SPY')?.price ?? null });
        if (brain.equityLog.length > 9000) brain.equityLog.splice(0, brain.equityLog.length - 9000);
        dirty.add(pseudo);
      }

      const market = getMarketStatus(now);
      if (!market.tradable || market.session === 'overnight') { // pas de trading entre 2h et 10h (Paris) : liquidité trop faible
        status.note = status.backtesting ? 'Marché fermé : aucun ordre possible, Warren s’entraîne sur l’historique.' : 'Marché fermé : aucun ordre possible, Warren révise ses leçons et attend le pré-marché (10h, heure de Paris).';
        return;
      }

      const extended = market.session !== 'regular';
      status.session = market.session;
      shadowManage(now);
      const mins = nyMinutes(now);
      const fx = currentFx();
      const equity = totalEquityOf(account.portfolio, fx);

      // Disjoncteur journalier et repli maximal.
      const dayKey = new Date(now).toISOString().slice(0, 10);
      if (brain.day.key !== dayKey) brain.day = { key: dayKey, equity };
      brain.peak = Math.max(brain.peak || equity, equity);
      const dayLoss = 1 - equity / brain.day.equity;
      const drawdown = 1 - equity / brain.peak;
      status.halted = dayLoss > DAILY_LOSS_STOP ? `Perte journalière de ${round(dayLoss * 100, 1)} % : plus aucune nouvelle position aujourd’hui.` : '';

      const [{ events }, earn] = await Promise.all([loadCalendar(), loadEarnings(symbolSet)]);
      await marketSentiment(now);
      const macro = macroState(events, now);
      status.macro = macro;

      const spy = await data.series('SPY', '1day', 700);
      const regime = regimeOf(spy.S);
      status.regime = regime;

      const ctxm = { macro, regime, earnList: earn.list };
      const riskMult = regime.riskMult * streakFactor() * (drawdown > 0.08 ? 0.5 : 1);

      status.note = macro.imminent
        ? `Publication importante imminente (${macro.imminent.title}) : pas de nouvelle entrée, levier coupé.`
        : status.halted || `Régime ${regime.name}${regime.volatile ? ', volatilité élevée' : ''} : surveillance active.`;

      cancelStaleOrders(now);
      const positions = account.portfolio.positions;
      const held = positions.map((p) => p.symbol);

      /* --- gestion des positions ouvertes --- */
      for (const pos of [...positions]) {
        const symbol = pos.symbol;
        const o = brain.open[symbol] ?? { t: now - 3600_000, strat: 'trend', tf: '1day', dir: Math.sign(pos.quantity), leverage: pos.leverage ?? 1, riskPx: Math.abs(pos.averagePriceUSD) * 0.03, hold: 20 };
        const dir = Math.sign(pos.quantity);
        const quote = quoteCache.get(symbol);
        if (!quote) continue;
        // Hors séance régulière (pré-marché 10h-15h30, après-bourse jusqu'à 2h, heure de Paris) : on n'agit que sur un dernier échange de moins de 15 min.
        if (extended && !(quote.time && now - Date.parse(quote.time) < 15 * 60_000)) continue;
        const last = quote.price;
        const qty = Math.abs(pos.quantity);
        const close = (action, why) => {
          if (pendingOrder(symbol)) return; // une clôture est déjà en cours : on n'en empile pas une deuxième
          const result = placeOrder(symbol, dir > 0 ? 'VENTE' : 'ACHAT', qty);
          if (result.status === 'REJETÉ') {
            tech('warn', `Clôture de ${symbol} rejetée : ${result.note ?? 'raison inconnue'}.`);
            return;
          }
          log(symbol, result.status === 'EN ATTENTE' ? `${action} · en attente d’exécution` : action, why);
        };

        // Levier coupé avant une publication majeure et avant la clôture.
        if ((pos.leverage ?? 1) > 1 && macro.imminent) { close('Clôture (publication)', `Position avec levier ×${pos.leverage} soldée avant ${macro.imminent.title}.`); continue; }
        if ((pos.leverage ?? 1) > 1 && mins >= 945) { close('Clôture (levier)', 'Aucune position à levier gardée pour la nuit.'); continue; }
        if (o.strat === 'scalp' && mins >= 950) { close('Clôture du scalp', 'Fin de séance : le scalp est soldé.'); continue; }

        // Durée maximale de la stratégie.
        if (now - o.t > holdMs(o.strat, o.tf, o.hold)) { close('Clôture (durée)', `Durée maximale de la stratégie « ${STRAT_LABEL[o.strat]} » atteinte.`); continue; }

        // Sortie technique : Warren ne dépend pas seulement du stop et de l'objectif (souvent trop loin).
        // Il solde quand ce qu'il attendait s'est produit, ou quand le scénario est invalidé.
        try {
          const Sd = (await data.series(symbol, '1day', 260)).S;
          const j = Sd.n - 1;
          const px = last;
          const Rnow = ((px - pos.averagePriceUSD) * dir) / Math.max(1e-9, o.riskPx);
          const ageDays = (now - o.t) / 86400_000;
          const ema10 = (() => { let e = Sd.close[Math.max(0, j - 40)]; for (let k = Math.max(1, j - 39); k <= j; k++) e = Sd.close[k] * (2 / 11) + e * (9 / 11); return e; })();
          const mr = o.strat === 'meanrev' || o.strat === 'volatility';
          if (mr && ageDays >= 1 && ((dir > 0 && px >= Sd.sma20[j]) || (dir < 0 && px <= Sd.sma20[j])) && Rnow > 0) {
            close('Clôture (retour à la moyenne)', `Le prix a rejoint la moyenne 20 jours (${Sd.sma20[j].toFixed(2)} $) : le retour à la moyenne attendu a eu lieu (${Rnow >= 0 ? '+' : ''}${round(Rnow, 1)} R).`); continue;
          }
          if (!mr && ageDays >= 1 && Rnow >= 0.8 && ((dir > 0 && px < ema10) || (dir < 0 && px > ema10))) {
            close('Clôture (tendance essoufflée)', `Gain de ${round(Rnow, 1)} R protégé : le prix repasse ${dir > 0 ? 'sous' : 'au-dessus de'} sa moyenne exponentielle 10 jours (${ema10.toFixed(2)} $).`); continue;
          }
          if (ageDays >= 3 && Rnow < -0.5 && ((dir > 0 && px < Sd.sma20[j] && Sd.sma20[j] < Sd.sma20[j - 3]) || (dir < 0 && px > Sd.sma20[j] && Sd.sma20[j] > Sd.sma20[j - 3]))) {
            close('Clôture (scénario invalidé)', `Le prix est ${dir > 0 ? 'sous' : 'au-dessus de'} une moyenne 20 jours qui tourne contre moi (${round(Rnow, 1)} R) : je coupe avant le stop.`); continue;
          }
          if (ageDays >= 5 && Math.abs(Rnow) < 0.3 && mins >= 900) {
            close('Clôture (position qui stagne)', `Plus de ${Math.floor(ageDays)} jours sans mouvement utile (${round(Rnow, 1)} R) : je libère le capital.`); continue;
          }
        } catch {
          // historique indisponible : les stops et la durée maximale restent actifs
        }

        // Stop suiveur par paliers de risque (R).
        const R = ((last - pos.averagePriceUSD) * dir) / Math.max(1e-9, o.riskPx);
        const lock = R >= 2 ? 1 : R >= 1 ? 0.1 : null;
        if (lock !== null && pos.stopLoss !== undefined) {
          const newStop = Number((pos.averagePriceUSD + dir * lock * o.riskPx).toFixed(2));
          if (dir > 0 ? newStop > pos.stopLoss : newStop < pos.stopLoss) {
            account.portfolio = { ...account.portfolio, positions: account.portfolio.positions.map((p) => (p.symbol === symbol ? { ...p, stopLoss: newStop } : p)) };
            processAccount(account);
            dirty.add(pseudo);
            log(symbol, 'Stop remonté', `+${round(R, 1)} R : stop placé à ${newStop} $ (${lock >= 1 ? 'gain verrouillé' : 'seuil de rentabilité'}).`);
          }
        }

        // Signal retourné : on sort.
        try {
          const c = await bestCandidate(symbol, ctxm, now);
          if (c && c.dir === -dir && c.adj >= ENTRY_MIN + 0.1) close('Clôture (signal inversé)', `Nouveau signal « ${STRAT_LABEL[c.strat]} » dans l’autre sens : ${c.why.slice(0, 2).join(', ')}.`);
        } catch {
          // analyse indisponible : on garde la position et ses stops
        }
      }

      /* --- recherche d'entrées --- */
      if (brain.adminPaused) {
        status.note = 'Suspendu par l’administrateur : seules les positions ouvertes sont gérées.';
        return;
      }
      if (macro.imminent || status.halted) return;
      if (!extended && (mins < 575 || mins > 945)) return; // séance régulière : ni les 5 premières minutes ni les 15 dernières

      const queue = new Set();
      for (let k = 0; k < 25; k++) queue.add(universe[rrAll++ % universe.length]);
      if (scalpList.length) for (let k = 0; k < 2; k++) queue.add(scalpList[rrScalp++ % scalpList.length]);
      for (const s of held) queue.delete(s);
      for (const o of account.portfolio.orders) if (o.status === 'EN ATTENTE') queue.delete(o.symbol);

      const watch = [];

      for (const symbol of queue) {
        if (account.portfolio.positions.length >= MAX_POSITIONS) break;
        const quote = quoteCache.get(symbol);
        if (!quote || now - quote.at > 180_000) continue;
        // Hors séance régulière, on n'agit que sur un dernier échange de moins de 15 minutes (sinon le prix est périmé).
        if (extended && !(quote.time && now - Date.parse(quote.time) < 15 * 60_000)) continue;
        if ((brain.cooldown[symbol] ?? 0) > now) continue;

        let c;
        try {
          c = await bestCandidate(symbol, ctxm, now);
        } catch {
          continue;
        }
        for (const cand of lastCands.get(symbol) ?? []) { if (!cand.earningsSoon || cand.adj >= 0.7) shadowEnter(cand, now); }
        if (!c) continue;
        watch.push({ symbol, strat: c.strat, dir: c.dir, score: round(c.adj, 2) });
        if (c.adj >= ENTRY_MIN - 0.1) void getFinancials(symbol).catch(() => {}); // charge les fondamentaux pour les prochains tours
        if (c.adj < ENTRY_MIN) continue;

        // Résultats proches : Warren décide lui-même. Il ne s'abstient plus, il estime.
        // Il joue la publication seulement si la conviction est forte ; sans levier (risque de gap), taille réduite.
        let earningsPlay = false;
        if (c.earningsSoon) {
          if (c.adj < 0.7) {
            log(symbol, 'Évité', `Résultats d’entreprise proches et conviction insuffisante (${round(c.adj, 2)} < 0,7) : je n’ai pas assez d’avantage pour jouer la publication.`);
            continue;
          }
          earningsPlay = true;
        }

        const sector = sectorOf(symbol);
        if (account.portfolio.positions.filter((p) => sectorOf(p.symbol) === sector).length >= MAX_PER_SECTOR) continue;

        const edge = brain.edge[symbol];
        if (c.strat !== 'scalp' && c.strat !== 'event' && edge && edge.n >= 10 && edge.avgR < -0.15) {
          log(symbol, 'Évité', `Sur ${symbol}, mes stratégies ont perdu en moyenne ${edge.avgR} R par trade dans l’historique.`);
          brain.cooldown[symbol] = now + 6 * 3600_000;
          continue;
        }

        // Levier : 1 par défaut, 2 et 3 seulement avec conviction, régime favorable et peu de repli.
        let leverage = 1;
        if (c.adj >= 0.8 && regime.maxLeverage >= 2 && macro.bias * c.dir > -0.5) leverage = 2;
        if (c.adj >= 1.0 && regime.maxLeverage >= 3 && drawdown < 0.03 && brain.strat[c.strat].live.ewma >= 0) leverage = 3;
        if (c.strat === 'scalp' && extended) continue; // pas de scalp quand la liquidité est réduite
        if (c.strat === 'scalp') leverage = Math.min(leverage, 2);
        if (mins >= 900 || extended) leverage = 1; // pas de levier en fin de séance ni hors séance régulière
        if (earningsPlay) leverage = 1;

        // Prix d'entrée = vrai carnet (ask pour acheter, bid pour vendre) quand il est récent ; sinon prix + 0,05 %.
        const rq = quoteCache.get(symbol);
        const bookOk = rq?.quoteTime && now - rq.quoteTime < 120_000 && rq.bid > 0 && rq.ask >= rq.bid;
        const entry = c.dir > 0 ? (bookOk ? rq.ask : c.price * 1.0005) : bookOk ? rq.bid : c.price * 0.9995;
        const riskPx = c.stopATR * c.atr;
        const riskEUR = equity * BASE_RISK * riskMult * (extended ? 0.5 : 1) * clamp(brain.strat[c.strat].w, 0.5, 1.5) * (earningsPlay ? 0.6 : 1) * (c.adj >= 1 ? 1.4 : 1);
        const openRisk = Object.values(brain.open).reduce((a, x) => a + (x.riskEUR ?? 0), 0);
        if (openRisk + riskEUR > equity * MAX_OPEN_RISK) continue;

        const byRisk = riskEUR / (riskPx * fx);
        const byMargin = (equity * MAX_MARGIN_PCT * leverage) / (entry * fx);
        const byCash = (account.portfolio.cashEUR * 0.9 * leverage) / (entry * fx);
        const qty = Math.floor(Math.min(byRisk, byMargin, byCash));
        const notionalEUR = qty * entry * fx;
        if (qty < 1 || notionalEUR < Math.max(300, equity * 0.003)) continue; // micro-position : les frais minimum la rendraient absurde

        const stop = entry - c.dir * riskPx;
        const target = entry + c.dir * c.targetATR * c.atr;

        placeOrder(symbol, c.dir > 0 ? 'ACHAT' : 'VENTE', qty, Number(stop.toFixed(2)), Number(target.toFixed(2)), leverage);
        brain.open[symbol] = { t: now, strat: c.strat, tf: c.tf, dir: c.dir, leverage, riskPx, riskEUR, hold: c.hold, adj: round(c.adj, 2) };

        log(
          symbol,
          `${c.dir > 0 ? 'Achat' : 'Vente à découvert'} ${qty} ×${leverage}`,
          `${earningsPlay ? 'PARI SUR LES RÉSULTATS · ' : ''}${STRAT_LABEL[c.strat]} (${c.tf}), conviction ${round(c.adj, 2)} : ${c.why.slice(0, 4).join(' · ')}. Stop ${stop.toFixed(2)} · objectif ${target.toFixed(2)}. Position ${Math.round(notionalEUR).toLocaleString('fr-FR')} € (${round((notionalEUR / equity) * 100, 1)} % du capital), risque ${Math.round(riskEUR)} €.`,
        );
      }

      status.watch = watch.sort((a, b) => b.score - a.score).slice(0, 8);
    } catch (error) {
      console.warn('Warren :', error.message);
    } finally {
      cycling = false;
    }
  }

  /* ---- Veille rapide des positions ouvertes : toutes les 10 s (le cycle complet tourne toutes les 30 s) ----
     Elle ne cherche pas de nouvelles entrées : elle protège le capital en cas de choc de prix ou de mauvaise nouvelle. */
  const watchPx = new Map(); // symbole -> derniers prix observés (5 min)
  const watchNewsAt = new Map();
  let watching = false;
  async function watch() {
    if (!isPrimary() || watching || cycling || brain.adminPaused) return;
    const positions = account.portfolio?.positions ?? [];
    if (!positions.length) { watchPx.clear(); return; }
    watching = true;
    try {
      const now = Date.now();
      const market = getMarketStatus(now);
      if (!market.tradable || market.session === 'overnight') return;
      const extended = market.session !== 'regular';
      for (const pos of [...positions]) {
        const symbol = pos.symbol;
        const quote = quoteCache.get(symbol);
        if (!quote || !(quote.price > 0)) continue;
        if (extended && !(quote.time && now - Date.parse(quote.time) < 15 * 60_000)) continue;
        const arr = watchPx.get(symbol) ?? [];
        arr.push({ t: now, p: quote.price });
        while (arr.length && now - arr[0].t > 5 * 60_000) arr.shift();
        watchPx.set(symbol, arr);
        if (pendingOrder(symbol)) continue;
        const dir = Math.sign(pos.quantity);
        const qty = Math.abs(pos.quantity);
        let action = null;
        let why = '';

        // 1) choc de prix : mouvement contre la position en moins de 5 minutes, supérieur à la volatilité normale
        if (arr.length >= 4 && now - arr[0].t >= 60_000) {
          let atrPct = 0.015;
          try {
            const Sd = (await data.series(symbol, '1day', 700)).S;
            const k = Sd.n - 1;
            if (Sd.atr[k] > 0 && Sd.close[k] > 0) atrPct = Sd.atr[k] / Sd.close[k];
          } catch { /* valeur par défaut */ }
          const mv = dir * (quote.price / arr[0].p - 1);
          if (mv < -Math.max(0.015, 0.8 * atrPct)) {
            action = 'Clôture (choc de prix)';
            why = `${symbol} a perdu ${round(Math.abs(mv) * 100, 1)} % en moins de 5 minutes contre ma position (seuil ${round(Math.max(0.015, 0.8 * atrPct) * 100, 1)} %) : je sors avant que ça s’aggrave.`;
          }
        }

        // 2) mauvaise nouvelle : actualités très contraires et récentes (rafraîchies toutes les 3 minutes pour les valeurs détenues)
        if (!action && now - (watchNewsAt.get(symbol) ?? 0) > 60_000) {
          watchNewsAt.set(symbol, now);
          try {
            const news = await symbolNews(symbol, now, 3 * 60_000);
            const recent = news.hits.filter((h) => h.recent);
            if (news.value * dir <= -0.7 && recent.length >= 2) {
              action = 'Clôture (actualités)';
              why = `Actualités très défavorables sur ${symbol} (${recent.length} titres récents) : je sors de la position.`;
            }
          } catch { /* neutre */ }
        }

        if (action) {
          const result = placeOrder(symbol, dir > 0 ? 'VENTE' : 'ACHAT', qty);
          if (result.status === 'REJETÉ') { tech('warn', `Veille : clôture de ${symbol} rejetée : ${result.note ?? 'raison inconnue'}.`); continue; }
          log(symbol, result.status === 'EN ATTENTE' ? `${action} · en attente d’exécution` : action, why);
        }
      }
    } catch (error) {
      tech('warn', `Veille rapide : ${error instanceof Error ? error.message : error}`);
    } finally {
      watching = false;
    }
  }

  setInterval(() => void cycle(), CYCLE_MS).unref();
  setInterval(() => void watch(), 10_000).unref();
  setTimeout(() => void cycle(), 20_000).unref();

  // Entraînement permanent : marché ouvert ou fermé, sans intervention. Chaque tour explore de nouveaux réglages
  // (aléatoires autour du champion + tirages globaux) sur un nouvel échantillon de valeurs ; rien n'est promu
  // sans meilleure performance sur des données de validation jamais vues.
  const TRAIN_PAUSE_MS = Number(process.env.WARREN_TRAIN_PAUSE_MS) || (DEDICATED ? 5_000 : 20_000);
  (async function trainLoop() {
    await new Promise((r) => setTimeout(r, 20_000));
    // On attend la réserve quotidienne (chargée d'un coup) : sinon l'entraînement irait chercher chaque valeur une à une.
    for (let waited = 0; ctx.dailyReady && !ctx.dailyReady() && waited < 300_000; waited += 5000) await new Promise((r) => setTimeout(r, 5000));
    for (;;) {
      const before = brain.trained;
      if (!isPrimary()) { await new Promise((r) => setTimeout(r, 15_000)); continue; }
      await Promise.race([runBacktest(), new Promise((r) => setTimeout(r, 22 * 60_000))]);
      if (status.backtesting && Date.now() - (status.backtestStart ?? 0) > 20 * 60_000) { tech('warn', 'Entraînement trop long : relancé.'); runSeq++; status.backtesting = false; }
      const failed = brain.trained === before;
      await new Promise((r) => setTimeout(r, failed ? 120_000 : TRAIN_PAUSE_MS));
    }
  })().catch((e) => tech('error', `Boucle d’entraînement arrêtée : ${e.message}`));

  const initialCapital = 100_000;

  function periodReturns(equity) {
    const l = brain.equityLog ?? [];
    const at = (ms) => {
      const target = Date.now() - ms;
      let hit = null;
      for (const p of l) { if (p.t <= target) hit = p; else break; }
      return hit ?? l[0] ?? null;
    };
    const r = (ms) => {
      const p = at(ms);
      return p && p.e > 0 ? round((equity / p.e - 1) * 100, 2) : null;
    };
    return { day: r(86400_000), week: r(7 * 86400_000), month: r(30 * 86400_000), year: r(365 * 86400_000), total: round((equity / initialCapital - 1) * 100, 2) };
  }

  const globalOosNow = () => {
    const xs = [...SWING_STRATEGIES, 'scalp'].map((x) => brain.strat[x].bt?.oos).filter((v) => Number.isFinite(v));
    return xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length, 3) : null;
  };

  function capitalStats() {
    const fx = currentFx();
    const equity = totalEquityOf(account.portfolio, fx);
    const positionsValue = account.portfolio.positions.reduce((a, p) => a + Math.abs(p.quantity) * (p.lastPriceUSD ?? p.averagePriceUSD) * fx, 0);
    const unrealized = account.portfolio.positions.reduce((a, p) => a + (p.lastPriceUSD - p.averagePriceUSD) * p.quantity * fx, 0);
    const realized = account.portfolio.trades.reduce((a, t) => a + (t.pnlEUR ?? 0), 0);
    const wins = account.portfolio.trades.filter((t) => (t.pnlEUR ?? 0) > 0);
    const losses = account.portfolio.trades.filter((t) => (t.pnlEUR ?? 0) < 0);
    return {
      initial: initialCapital,
      equity: round(equity, 2),
      cash: round(account.portfolio.cashEUR, 2),
      positionsValue: round(positionsValue, 2),
      exposurePct: equity > 0 ? round((positionsValue / equity) * 100, 1) : 0,
      unrealized: round(unrealized, 2),
      realized: round(realized, 2),
      gains: round(wins.reduce((a, t) => a + t.pnlEUR, 0), 2),
      losses: round(losses.reduce((a, t) => a + t.pnlEUR, 0), 2),
      returns: periodReturns(equity),
      drawdown: brain.peak ? round((1 - equity / brain.peak) * 100, 1) : 0,
      maxDrawdown: round(maxDrawdownOf(brain.equityLog ?? []) * 100, 1),
      benchmark: benchmarkVsSpy(equity),
    };
  }

  /** Warren contre le S&P 500 (SPY, dividendes non inclus) depuis le début de l'enregistrement. Aucune promesse : on mesure. */
  function benchmarkVsSpy(equity) {
    const l = (brain.equityLog ?? []).filter((p) => p.b > 0);
    const spy = quoteCache.get('SPY')?.price;
    if (!l.length || !(spy > 0)) return null;
    const first = l[0];
    const days = Math.max(0, (Date.now() - first.t) / 86400_000);
    const w = (equity / first.e - 1) * 100;
    const b = (spy / first.b - 1) * 100;
    const annual = (pct) => (days >= 30 ? round((((1 + pct / 100) ** (365 / days)) - 1) * 100, 1) : null);
    return { since: first.t, days: round(days, 1), warrenPct: round(w, 2), spyPct: round(b, 2), alphaPct: round(w - b, 2), warrenAnnual: annual(w), spyAnnual: annual(b), goalAnnual: 10 };
  }

  function maxDrawdownOf(l) {
    let peak = 0;
    let worst = 0;
    for (const p of l) {
      peak = Math.max(peak, p.e);
      if (peak > 0) worst = Math.max(worst, 1 - p.e / peak);
    }
    return worst;
  }

  return {
    pseudo,
    data,
    /** Vue PUBLIQUE : capital, positions ouvertes, opérations clôturées, performances. Rien d'interne. */
    publicView() {
      const fx = currentFx();
      const equity = totalEquityOf(account.portfolio, fx);
      const initial = 100_000;
      const closed = account.portfolio.trades.slice(0, 60).map((t) => ({
        symbol: t.symbol,
        direction: t.direction ?? 'LONG',
        entryUSD: t.entryUSD,
        exitUSD: t.exitUSD,
        pnlEUR: t.pnlEUR ?? null,
        closedAt: t.closedAt ?? null,
      }));
      const wins = account.portfolio.trades.filter((t) => (t.pnlEUR ?? 0) > 0).length;
      const n = account.portfolio.trades.length;

      return {
        pseudo: rawPseudo,
        public: true,
        initialCapital: initial,
        equity,
        cash: account.portfolio.cashEUR,
        returnPct: round((equity / initial - 1) * 100, 2),
        drawdown: brain.peak ? round((1 - equity / brain.peak) * 100, 1) : 0,
        positions: account.portfolio.positions.map((p) => ({
          symbol: p.symbol,
          name: p.name ?? null,
          quantity: p.quantity,
          averagePriceUSD: p.averagePriceUSD,
          lastPriceUSD: p.lastPriceUSD,
          leverage: p.leverage ?? 1,
          strategy: STRAT_LABEL[brain.open[p.symbol]?.strat] ?? null,
          openedAt: brain.open[p.symbol]?.t ?? null,
        })),
        trades: n,
        closed,
        winRate: n ? round((wins / n) * 100, 0) : null,
        stats: capitalStats(),
        lastRun: status.lastRun,
        note: status.note ?? '',
        log: (account.botLog ?? []).slice(0, 40),
        regime: status.regime,
        version: `V${brain.ver ?? 1}`,
        learning: {
          conditions: ATOM_COUNT,
          genomesTested: brain.genomesTested ?? 0,
          simulations: brain.simCount ?? 0,
          mcPaths: brain.mcCount ?? 0,
          trainings: brain.trained ?? 0,
          library: (brain.hof ?? []).length,
          backtesting: status.backtesting,
          lastBacktest: brain.lastBacktest ?? null,
          crisisWindows: WINDOWS.length,
          longSymbols: longStatus.symbols,
          secondsTraining: Math.round(brain.runSeconds ?? 0),
        },
        curve: (() => {
          const log = Array.isArray(brain.equityLog) ? brain.equityLog : [];
          const step = Math.max(1, Math.ceil(log.length / 400));
          const pts = log.filter((_, k) => k % step === 0 || k === log.length - 1).map((p) => ({ t: p.t, e: p.e, b: p.b ?? null }));
          return pts;
        })(),
        universe: universe,
      };
    },

    admin: {
      setPaused(v) {
        brain.adminPaused = Boolean(v);
        tech('info', brain.adminPaused ? 'Warren suspendu par l’administrateur.' : 'Warren repris par l’administrateur.');
      },
      runBacktest() {
        if (status.backtesting) return false;
        void runBacktest();
        return true;
      },
    },

    adminView() {
      const fx = currentFx();
      const equity = totalEquityOf(account.portfolio, fx);
      const { trades, wins, sumR, sumPnl, recent } = brain.stats;

      return {
        pseudo: rawPseudo,
        equity,
        cash: account.portfolio.cashEUR,
        positions: account.portfolio.positions.map((p) => ({
          symbol: p.symbol,
          name: p.name ?? null,
          quantity: p.quantity,
          averagePriceUSD: p.averagePriceUSD,
          lastPriceUSD: p.lastPriceUSD,
          leverage: p.leverage ?? 1,
          strategy: STRAT_LABEL[brain.open[p.symbol]?.strat] ?? null,
        })),
        trades: account.portfolio.trades.length,
        log: account.botLog,
        macro: status.macro,
        note: status.note,
        lastRun: status.lastRun,
        universe,
        regime: status.regime,
        watch: status.watch,
        admin: {
          stats: capitalStats(),
          version: `V${brain.ver ?? 1}`,
          versions: brain.versions ?? [],
          tech: (brain.tech ?? []).slice(0, 120),
          paused: Boolean(brain.adminPaused),
          running: status.backtesting,
          costs: DEFAULT_COST_BPS,
          errors: (brain.tech ?? []).filter((x) => x.level === 'error').length,
        },
        shadow: shadowView(),
        brain: {
          generation: brain.generation,
          trained: brain.trained,
          simCount: brain.simCount ?? 0,
          genomesTested: brain.genomesTested ?? 0,
          sizing: brain.sizing ?? null,
          fundamentals: [...fundView.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, 40).map(([symbol, v]) => ({ symbol, ...v })),
          library: (brain.hof ?? []).slice(0, 25).map((h) => ({ text: describeGenome(h.g), score: h.score, ok: h.ok, runs: h.runs, stats: h.stats, crisisScore: h.crisisScore ?? null, robust: h.robust ?? null, crisis: h.crisis ?? null })),
          crisis: brain.crisis ?? null,
          crisisWindows: WINDOWS.map((w) => ({ id: w.id, label: w.label, kind: w.kind })),
          longHistory: { symbols: longStatus.symbols, wanted: longStatus.wanted, firstYear: longStatus.firstYear, failed: longStatus.failed.length, running: longStatus.running },
          mcCount: brain.mcCount ?? 0,
          runSeconds: Math.round(brain.runSeconds ?? 0),
          lastBacktest: brain.lastBacktest,
          backtesting: status.backtesting,
          backtest: brain.backtest,
          mc: brain.mc,
          strategies: ALL_STRATS.map((s) => ({ id: s, label: STRAT_LABEL[s], ...brain.strat[s] })),
          liveTrades: trades,
          winRate: trades ? round((wins / trades) * 100, 0) : null,
          avgR: trades ? round(sumR / trades, 2) : null,
          pnlEUR: round(sumPnl, 0),
          recentWinRate: recent.length ? round((recent.reduce((a, b) => a + b, 0) / recent.length) * 100, 0) : null,
          drawdown: brain.peak ? round((1 - equity / brain.peak) * 100, 1) : 0,
          halted: status.halted,
          lessons: brain.lessons.slice(0, 12),
          sentiment: round(status.sentiment.market, 2),
          sentimentHits: status.sentiment.hits,
          paused: Object.entries(brain.cooldown).filter(([, t]) => t > Date.now()).map(([k, t]) => ({ symbol: k, until: t })),
        },
      };
    },
  };
}
