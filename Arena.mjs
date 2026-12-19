/* =========================================================
   ARÈNE : classement public des stratégies des joueurs.
   Le serveur REJOUE lui-même chaque stratégie (moteur strategyEngine.mjs) sur un panier de valeurs, avec des frais fixes :
   les chiffres affichés ne viennent jamais du navigateur, ils ne peuvent donc pas être truqués.
   Le score de robustesse récompense ce qui tient hors de l'échantillon d'apprentissage, pas le rendement brut.
   Isolé du reste : si quelque chose échoue ici, seul /api/arena est touché.
   ========================================================= */
import { backtest } from './strategyEngine.mjs';

const BASKET = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'JPM', 'XOM', 'JNJ', 'WMT'];
const IND = new Set(['close', 'sma', 'ema', 'rsi', 'atrp', 'volr', 'hi', 'lo', 'chg']);
const OPS = new Set(['>', '<', 'xup', 'xdown']);
const MAX_PER_PLAYER = 5;
const PARAMS = { capital: 10000, feeBps: 5, slipBps: 5 };

const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
const num = (v, lo, hi, label) => {
  const x = Number(v);
  if (!Number.isFinite(x) || x < lo || x > hi) fail(`${label} invalide (entre ${lo} et ${hi}).`);
  return x;
};

function cleanOperand(o) {
  if (!o || typeof o !== 'object') fail('Condition invalide.');
  if ('num' in o) return { num: num(o.num, -1e6, 1e6, 'Nombre') };
  if (IND.has(o.ind)) return { ind: o.ind, n: Math.round(num(o.n ?? 14, 1, 400, 'Durée')) };
  return fail('Indicateur inconnu.');
}
function cleanConds(list, max, label) {
  if (!Array.isArray(list) || list.length > max) fail(`${label} : ${max} conditions maximum.`);
  return list.map((c) => {
    if (!c || !OPS.has(c.op)) fail('Opérateur invalide.');
    return { a: cleanOperand(c.a), op: c.op, b: cleanOperand(c.b) };
  });
}
export function cleanStrategy(raw, name) {
  if (!raw || typeof raw !== 'object') fail('Stratégie manquante.');
  const entry = cleanConds(raw.entry, 5, 'Entrée');
  if (!entry.length) fail('Ajoute au moins une condition d’entrée.');
  const exit = cleanConds(raw.exit ?? [], 5, 'Sortie');
  const stopKind = ['none', 'pct', 'atr'].includes(raw.stop?.kind) ? raw.stop.kind : 'none';
  const tgtKind = ['none', 'r', 'pct'].includes(raw.target?.kind) ? raw.target.kind : 'none';
  return {
    name: String(name || raw.name || 'Ma stratégie').replace(/[<>]/g, '').trim().slice(0, 40) || 'Ma stratégie',
    side: raw.side === 'short' ? 'short' : 'long',
    entry, exit,
    stop: { kind: stopKind, v: stopKind === 'none' ? 0 : num(raw.stop.v, 0.1, 50, 'Stop') },
    target: { kind: tgtKind, v: tgtKind === 'none' ? 0 : num(raw.target.v, 0.1, 100, 'Objectif') },
    maxDays: Math.round(num(raw.maxDays ?? 0, 0, 500, 'Durée max')),
    riskPct: num(raw.riskPct ?? 1, 0.1, 10, 'Risque par trade'),
  };
}

const fin = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const mean = (a) => { const f = a.filter(Number.isFinite); return f.length ? f.reduce((x, y) => x + y, 0) / f.length : NaN; };

export async function evaluate(strategy, loadHistory) {
  const res = [];
  for (const sym of BASKET) {
    try {
      const h = await loadHistory(sym, '1day');
      const bars = (h.candles ?? []).map((c) => ({ time: Date.parse(`${String(c.time).slice(0, 10)}T00:00:00Z`) / 1000, open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +c.volume || 0 })).filter((b) => b.close > 0 && b.open > 0);
      if (bars.length >= 300) res.push({ sym, r: backtest(bars, strategy, PARAMS) });
    } catch { /* valeur ignorée */ }
  }
  if (res.length < 4) fail('Données de marché indisponibles pour évaluer (le serveur se réveille ?). Réessaie dans une minute.');
  const rs = res.map((x) => x.r);
  const trades = rs.reduce((a, r) => a + r.stats.n, 0);
  const testProfitable = rs.filter((r) => r.test.total > 0).length;
  const trainSh = mean(rs.map((r) => r.train.sharpe)), testSh = mean(rs.map((r) => r.test.sharpe));
  const dd = mean(rs.map((r) => r.all.maxDD));
  const sortino = mean(rs.map((r) => r.all.sortino)), holdSortino = mean(rs.map((r) => r.holdAll.sortino));
  const share = testProfitable / rs.length;

  // Score de robustesse (0 à 100), formule publique :
  let score = 0;
  if (trades >= 60) score += 20; else score += Math.round((trades / 60) * 20);          // assez de trades pour que ce ne soit pas de la chance
  score += Math.round(share * 25);                                                      // gagnante sur la période de test, sur combien de valeurs
  if (Number.isFinite(testSh) && testSh > 0 && (!Number.isFinite(trainSh) || testSh >= trainSh * 0.5)) score += 20; // tient hors apprentissage
  if (Number.isFinite(dd) && dd < 0.25) score += 15;                                    // pire baisse supportable
  if (Number.isFinite(sortino) && Number.isFinite(holdSortino) && sortino > holdSortino) score += 20; // meilleure que simplement garder, à risque égal
  score = Math.max(0, Math.min(100, score));

  return {
    score,
    metrics: {
      symbols: rs.length, trades, testProfitable,
      trainSharpe: fin(trainSh), testSharpe: fin(testSh), testReturn: fin(mean(rs.map((r) => r.test.total))),
      totalReturn: fin(mean(rs.map((r) => r.all.total))), maxDD: fin(dd), sortino: fin(sortino), holdSortino: fin(holdSortino),
      evaluatedAt: Date.now(),
    },
  };
}

export function registerArena(app, { auth, getPool, loadHistory, normalizePseudo }) {
  const mem = new Map(); // secours sans base : id -> ligne
  let seq = 1;
  let ready = null;
  const lastPublish = new Map();

  async function table() {
    const pool = getPool();
    if (!pool) return null;
    if (!ready) {
      ready = pool.query(
        `CREATE TABLE IF NOT EXISTS arena_strategies (
           id BIGSERIAL PRIMARY KEY, pseudo TEXT NOT NULL, name TEXT NOT NULL, strategy JSONB NOT NULL, metrics JSONB NOT NULL,
           score INT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (pseudo, name))`,
      ).catch((e) => { ready = null; throw e; });
    }
    await ready;
    return pool;
  }

  app.get('/api/arena', async (_req, res) => {
    try {
      const pool = await table();
      let rows;
      if (pool) {
        rows = (await pool.query('SELECT id, pseudo, name, strategy, metrics, score, updated_at FROM arena_strategies ORDER BY score DESC, updated_at DESC LIMIT 50')).rows
          .map((r) => ({ id: String(r.id), pseudo: r.pseudo, name: r.name, strategy: r.strategy, metrics: r.metrics, score: r.score, updatedAt: new Date(r.updated_at).getTime() }));
      } else rows = [...mem.values()].sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt).slice(0, 50);
      res.set('Cache-Control', 'no-store').json({ basket: BASKET, entries: rows });
    } catch (e) {
      res.status(502).json({ error: `Arène indisponible : ${e.message}` });
    }
  });

  app.post('/api/arena/publish', auth, async (req, res) => {
    try {
      const pseudo = req.account?.pseudo || normalizePseudo(req.get('X-Pseudo'));
      if (req.account?.isBot) fail('Warren ne participe pas à l’arène.');
      const last = lastPublish.get(pseudo) ?? 0;
      if (Date.now() - last < 20_000) { const e = new Error('Doucement : une publication toutes les 20 secondes.'); e.status = 429; throw e; }
      lastPublish.set(pseudo, Date.now());

      const strategy = cleanStrategy(req.body?.strategy, req.body?.name);
      const pool = await table();
      const mine = pool
        ? (await pool.query('SELECT name FROM arena_strategies WHERE pseudo=$1', [pseudo])).rows.map((r) => r.name)
        : [...mem.values()].filter((r) => r.pseudo === pseudo).map((r) => r.name);
      if (!mine.includes(strategy.name) && mine.length >= MAX_PER_PLAYER) fail(`Tu as déjà ${MAX_PER_PLAYER} stratégies dans l’arène : retire-en une avant d’en publier une autre.`);

      const { score, metrics } = await evaluate(strategy, loadHistory);
      if (pool) {
        await pool.query(
          `INSERT INTO arena_strategies (pseudo, name, strategy, metrics, score) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (pseudo, name) DO UPDATE SET strategy=EXCLUDED.strategy, metrics=EXCLUDED.metrics, score=EXCLUDED.score, updated_at=now()`,
          [pseudo, strategy.name, JSON.stringify(strategy), JSON.stringify(metrics), score],
        );
      } else {
        const ex = [...mem.values()].find((r) => r.pseudo === pseudo && r.name === strategy.name);
        const id = ex?.id ?? String(seq++);
        mem.set(id, { id, pseudo, name: strategy.name, strategy, metrics, score, updatedAt: Date.now() });
      }
      res.json({ ok: true, score, metrics });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.status ? e.message : 'Erreur interne de l’arène.' });
      if (!e.status) console.error('Arène :', e.message);
    }
  });

  app.delete('/api/arena/:id', auth, async (req, res) => {
    try {
      const pseudo = req.account?.pseudo || normalizePseudo(req.get('X-Pseudo'));
      const pool = await table();
      if (pool) {
        const r = await pool.query('DELETE FROM arena_strategies WHERE id=$1 AND pseudo=$2', [Number(req.params.id) || 0, pseudo]);
        if (!r.rowCount) return res.status(404).json({ error: 'Introuvable (ou ce n’est pas la tienne).' });
      } else {
        const row = mem.get(String(req.params.id));
        if (!row || row.pseudo !== pseudo) return res.status(404).json({ error: 'Introuvable (ou ce n’est pas la tienne).' });
        mem.delete(row.id);
      }
      res.json({ ok: true });
    } catch (e) {
      res.status(502).json({ error: `Arène indisponible : ${e.message}` });
    }
  });
}