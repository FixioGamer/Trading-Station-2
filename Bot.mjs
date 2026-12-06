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

const TFS = { trend: ['1day'], momentum: ['1day'], meanrev: ['1h', '1day'], breakout: ['1h', '1day'], scalp: ['5min'] };
const STRAT_LABEL = {
  trend: 'Tendance', meanrev: 'Retour à la moyenne', breakout: 'Cassure', momentum: 'Momentum', scalp: 'Scalping', event: 'Événement',
};
const ALL_STRATS = ['trend', 'meanrev', 'breakout', 'momentum', 'scalp', 'event'];

const STATUS_MULT = { 'validée': 1.1, validation: 1, simulation: 0.85, 'développement': 0.7, suspendue: 0, 'abandonnée': 0 };
const CYCLE_MS = 30_000;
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
  const rawPseudo = (process.env.BOT_PSEUDO || 'Warren').trim();
  const pseudo = rawPseudo.toLowerCase();
  const universe = UNIVERSE.filter((s) => symbolSet.has(s));
  const scalpList = SCALP_LIST.filter((s) => symbolSet.has(s));
  const trainList = universe;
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
    };
    account.portfolio = { ...account.portfolio, orders: [order, ...account.portfolio.orders].slice(0, 200) };
    processAccount(account);
    dirty.add(pseudo);
  }

  /* ================== 1. SIMULATION SUR L'HISTORIQUE ================== */

  /* Journal technique (visible de l'administrateur) */
  const tech = (level, text) => {
    brain.tech = Array.isArray(brain.tech) ? brain.tech : [];
    brain.tech.unshift({ t: Date.now(), level, text });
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

  async function runBacktest() {
    if (status.backtesting) return;
    status.backtesting = true;
    const t0 = Date.now();
    tech('info', 'Entraînement : début (validation walk-forward, frais et glissement inclus).');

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
      let fetched = 0;

      const lab = async (strat, S, perSymbol, costBps) => {
        const sigs = precompute(S, strat);
        sample[strat] ??= S;
        for (const th of THRESH) {
          for (const sm of SM) {
            for (const tm of TM) {
              const trades = simulate(S, strat, th, 210, { sigs, stopMul: sm, targetMul: tm, costBps });
              sims += trades.length;
              const bucket = ((pool[strat] ??= {})[`${th}|${sm}|${tm}`] ??= { th, sm, tm, tr: [], a: [], b: [], all: [] });
              for (const t of trades) {
                if (t.p < TRAIN_END) bucket.tr.push(t.R);
                else if (t.p < 0.8) bucket.a.push(t.R);
                else bucket.b.push(t.R);
                if (t.p >= TRAIN_END) bucket.all.push(t);
                if (perSymbol && th === 0.45 && sm === 1 && tm === 1.5) perSymbol.push(t.R);
              }
            }
          }
        }
      };

      for (const symbol of trainList) {
        let S;
        try {
          S = (await data.series(symbol, '1day', 1500)).S;
          fetched += 1;
        } catch (error) {
          tech('warn', `Données indisponibles pour ${symbol} : ${error.message}`);
          continue;
        }
        if (S.n < 320) continue;
        samples += S.n;
        const mine = [];
        for (const strat of SWING_STRATEGIES) await lab(strat, S, mine, DEFAULT_COST_BPS.daily);
        edge[symbol] = { n: mine.length, avgR: mine.length ? round(avg(mine), 3) : 0 };

        if (scalpList.includes(symbol)) {
          try {
            const S5 = (await data.series(symbol, '5min', 4000)).S;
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
        const champKey = `${st.minSig}|${st.stopMul ?? 1}|${st.targetMul ?? 1}`;
        const champion = pool[strat]?.[champKey];

        const testScore = (c) => avg([...c.a, ...c.b]);
        const chTest = testScore(challenger.c);
        const cpTest = champion && champion.a.length + champion.b.length >= 20 ? testScore(champion) : null;

        // Promotion : seulement si le challenger fait mieux que le champion sur données inédites.
        const promote = cpTest === null || chTest > cpTest + 0.01;
        const use = promote ? challenger.c : champion;
        const useKey = promote ? challenger.k : champKey;

        if (promote && cpTest !== null && (use.th !== st.minSig || use.sm !== (st.stopMul ?? 1) || use.tm !== (st.targetMul ?? 1))) {
          changes.push(`${STRAT_LABEL[strat]} : seuil ${st.minSig}→${use.th}, stop ×${st.stopMul ?? 1}→${use.sm}, objectif ×${st.targetMul ?? 1}→${use.tm} (validation ${round(cpTest, 3)} R → ${round(chTest, 3)} R)`);
        }

        st.minSig = use.th;
        st.stopMul = use.sm;
        st.targetMul = use.tm;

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
        tech('info', `Nouvelle version V${brain.ver} promue (${changes.length || 1} changement(s)) : ${changes.slice(0, 2).join(' | ')}`);
      } else {
        tech('info', `Aucune promotion : le challenger n'a pas dépassé la version V${brain.ver} sur les données de validation.`);
      }

      // Monte-Carlo : plusieurs centaines de milliers de trajectoires de 60 trades sur les trades de VALIDATION.
      let mc = null;
      const runs = [];
      for (let k = 0; k < 4 && allR.length >= 20; k++) {
        runs.push(monteCarlo(allR, BASE_RISK, 60, 250_000));
        sims += 250_000;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      if (runs.length) {
        const m = (key) => round(runs.reduce((x, r) => x + r[key], 0) / runs.length, 3);
        mc = { p5: m('p5'), p50: m('p50'), p95: m('p95'), probDD12: m('probDD12'), probDD25: m('probDD25'), paths: runs.length * 250_000 };
      }

      brain.edge = edge;
      brain.mc = mc;
      brain.trained += 1;
      brain.simCount = (brain.simCount ?? 0) + sims;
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
      tech('info', `Entraînement terminé en ${brain.backtest.seconds} s : ${sims.toLocaleString('fr-FR')} simulations, ${fetched} séries, ${ALL_STRATS.filter((x) => brain.strat[x].status === 'validée').length} stratégie(s) validée(s).`);
      log('—', 'Apprentissage', `${sims.toLocaleString('fr-FR')} simulations terminées (total ${brain.simCount.toLocaleString('fr-FR')}) : réglages et poids mis à jour.`);
    } catch (error) {
      tech('error', `Entraînement interrompu : ${error.message}`);
      console.warn('Warren, simulation :', error.message);
    } finally {
      status.backtesting = false;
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

  async function symbolNews(symbol, now) {
    const hit = newsCache.get(symbol);
    if (hit && now - hit.at < 12 * 60_000) return hit.sentiment;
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

    for (const strat of ['trend', 'momentum', 'meanrev', 'breakout']) {
      for (const tf of TFS[strat]) {
        const S = cache[tf] ?? (cache[tf] = (await data.series(symbol, tf, 700)).S);
        if (S.n < 120) continue;
        const r = STRATEGIES[strat](S, S.n - 1);
        if (r && Math.abs(r.sig) >= brain.strat[strat].minSig) cands.push({ strat, tf, ...r, S });
      }
    }

    if (scalpList.includes(symbol)) {
      const S = (await data.series(symbol, '5min', 400)).S;
      if (S.n > 120) {
        const r = STRATEGIES.scalp(S, S.n - 1);
        if (r && Math.abs(r.sig) >= 0.55) cands.push({ strat: 'scalp', tf: '5min', ...r, S });
      }
    }

    const news = await symbolNews(symbol, now);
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

      // Actualités : un titre contraire pénalise, un titre favorable renforce.
      if (c.strat !== 'event') {
        if (news.value * dir < -0.4) adj *= 0.55;
        else if (news.value * dir > 0.4) adj *= 1.1;
      }
      adj *= 1 + 0.12 * clamp(ctxm.macro.bias, -1.5, 1.5) * dir;

      const why = [...c.why];
      if (news.value * dir < -0.4) why.push('actualités contraires');
      if (news.value * dir > 0.4) why.push('actualités favorables');

      const atr = c.S.atr[c.S.n - 1];
      if (!(atr > 0)) continue;
      out.push({ symbol, strat: c.strat, tf: c.tf, dir, adj, sig: c.sig, why, stopATR: c.stopATR * (brain.strat[c.strat].stopMul ?? 1), targetATR: c.targetATR * (brain.strat[c.strat].targetMul ?? 1), hold: c.hold, atr, price: c.S.close[c.S.n - 1], earningsSoon: ern.soon });
    }

    out.sort((a, b) => b.adj - a.adj);
    return out[0] ?? null;
  }

  /* ================== 4. CYCLE ================== */

  async function marketSentiment(now) {
    try {
      const s = sentimentOf(await getHeadlines('markets'), now);
      status.sentiment = { market: s.value, hits: s.hits };
    } catch {
      // dernière valeur conservée
    }
  }

  const holdMs = (strat, tf, hold) =>
    strat === 'scalp' ? hold * 5 * 60_000 : tf === '1h' ? hold * 3600_000 * 1.4 : hold * 86400_000 * 1.5;

  let rrAll = 0;
  let rrScalp = 0;

  async function cycle() {
    try {
      const now = Date.now();
      status.lastRun = now;
      learnFromClosedTrades(now);

      // Courbe de capital (un point par heure) : source des rendements journaliers, hebdo, mensuels, annuels.
      brain.equityLog = Array.isArray(brain.equityLog) ? brain.equityLog : [];
      if (!brain.equityLog.length || now - brain.equityLog[brain.equityLog.length - 1].t > 3600_000) {
        brain.equityLog.push({ t: now, e: round(totalEquityOf(account.portfolio, currentFx()), 2) });
        if (brain.equityLog.length > 9000) brain.equityLog.splice(0, brain.equityLog.length - 9000);
        dirty.add(pseudo);
      }
      if (now - brain.lastBacktest > BACKTEST_EVERY_MS) void runBacktest();

      const market = getMarketStatus(now);
      if (!market.open) {
        status.note = status.backtesting ? 'Marché fermé : Warren s’entraîne sur l’historique.' : 'Marché fermé : Warren révise ses leçons et attend l’ouverture.';
        return;
      }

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

      const positions = account.portfolio.positions;
      const held = positions.map((p) => p.symbol);

      /* --- gestion des positions ouvertes --- */
      for (const pos of [...positions]) {
        const symbol = pos.symbol;
        const o = brain.open[symbol] ?? { t: now - 3600_000, strat: 'trend', tf: '1day', dir: Math.sign(pos.quantity), leverage: pos.leverage ?? 1, riskPx: Math.abs(pos.averagePriceUSD) * 0.03, hold: 20 };
        const dir = Math.sign(pos.quantity);
        const quote = quoteCache.get(symbol);
        if (!quote) continue;
        const last = quote.price;
        const qty = Math.abs(pos.quantity);
        const close = (action, why) => {
          placeOrder(symbol, dir > 0 ? 'VENTE' : 'ACHAT', qty);
          log(symbol, action, why);
        };

        // Levier coupé avant une publication majeure et avant la clôture.
        if ((pos.leverage ?? 1) > 1 && macro.imminent) { close('Clôture (publication)', `Position avec levier ×${pos.leverage} soldée avant ${macro.imminent.title}.`); continue; }
        if ((pos.leverage ?? 1) > 1 && mins >= 945) { close('Clôture (levier)', 'Aucune position à levier gardée pour la nuit.'); continue; }
        if (o.strat === 'scalp' && mins >= 950) { close('Clôture du scalp', 'Fin de séance : le scalp est soldé.'); continue; }

        // Durée maximale de la stratégie.
        if (now - o.t > holdMs(o.strat, o.tf, o.hold)) { close('Clôture (durée)', `Durée maximale de la stratégie « ${STRAT_LABEL[o.strat]} » atteinte.`); continue; }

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
      if (mins < 575 || mins > 945) return; // pas dans les 5 premières minutes ni les 15 dernières

      const queue = new Set();
      for (let k = 0; k < 5; k++) queue.add(universe[rrAll++ % universe.length]);
      if (scalpList.length) for (let k = 0; k < 2; k++) queue.add(scalpList[rrScalp++ % scalpList.length]);
      for (const s of held) queue.delete(s);

      const watch = [];

      for (const symbol of queue) {
        if (account.portfolio.positions.length >= MAX_POSITIONS) break;
        const quote = quoteCache.get(symbol);
        if (!quote || now - quote.at > 180_000) continue;
        if ((brain.cooldown[symbol] ?? 0) > now) continue;

        let c;
        try {
          c = await bestCandidate(symbol, ctxm, now);
        } catch {
          continue;
        }
        if (!c) continue;
        watch.push({ symbol, strat: c.strat, dir: c.dir, score: round(c.adj, 2) });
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
        if (c.strat === 'scalp') leverage = Math.min(leverage, 2);
        if (mins >= 900) leverage = 1;
        if (earningsPlay) leverage = 1;

        const entry = c.price * (c.dir > 0 ? 1.0005 : 0.9995);
        const riskPx = c.stopATR * c.atr;
        const riskEUR = equity * BASE_RISK * riskMult * clamp(brain.strat[c.strat].w, 0.5, 1.5) * (earningsPlay ? 0.6 : 1) * (c.adj >= 1 ? 1.4 : 1);
        const openRisk = Object.values(brain.open).reduce((a, x) => a + (x.riskEUR ?? 0), 0);
        if (openRisk + riskEUR > equity * MAX_OPEN_RISK) continue;

        const byRisk = riskEUR / (riskPx * fx);
        const byMargin = (equity * MAX_MARGIN_PCT * leverage) / (entry * fx);
        const byCash = (account.portfolio.cashEUR * 0.9 * leverage) / (entry * fx);
        const qty = Math.floor(Math.min(byRisk, byMargin, byCash));
        if (qty < 1) continue;

        const stop = entry - c.dir * riskPx;
        const target = entry + c.dir * c.targetATR * c.atr;

        placeOrder(symbol, c.dir > 0 ? 'ACHAT' : 'VENTE', qty, Number(stop.toFixed(2)), Number(target.toFixed(2)), leverage);
        brain.open[symbol] = { t: now, strat: c.strat, tf: c.tf, dir: c.dir, leverage, riskPx, riskEUR, hold: c.hold, adj: round(c.adj, 2) };

        log(
          symbol,
          `${c.dir > 0 ? 'Achat' : 'Vente à découvert'} ${qty} ×${leverage}`,
          `${earningsPlay ? 'PARI SUR LES RÉSULTATS · ' : ''}${STRAT_LABEL[c.strat]} (${c.tf}), conviction ${round(c.adj, 2)} : ${c.why.slice(0, 4).join(' · ')}. Stop ${stop.toFixed(2)} · objectif ${target.toFixed(2)}.`,
        );
      }

      status.watch = watch.sort((a, b) => b.score - a.score).slice(0, 8);
    } catch (error) {
      console.warn('Warren :', error.message);
    }
  }

  setInterval(() => void cycle(), CYCLE_MS).unref();
  setTimeout(() => void cycle(), 20_000).unref();
  setTimeout(() => void runBacktest(), 45_000).unref();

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
    };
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
          quantity: p.quantity,
          averagePriceUSD: p.averagePriceUSD,
          lastPriceUSD: p.lastPriceUSD,
          leverage: p.leverage ?? 1,
        })),
        trades: n,
        closed,
        winRate: n ? round((wins / n) * 100, 0) : null,
        stats: capitalStats(),
        lastRun: status.lastRun,
        note: '',
        log: [],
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
        brain: {
          generation: brain.generation,
          trained: brain.trained,
          simCount: brain.simCount ?? 0,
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
