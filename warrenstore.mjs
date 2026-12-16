/* =========================================================
   STOCKAGE DÉDIÉ DE WARREN (PostgreSQL / Neon)
   Tables séparées des comptes : historique d'entraînement, versions, instantanés de stratégies, trades des
   portefeuilles virtuels, décisions, journal technique, analyses, actualités, calendrier économique et révisions.
   - Sans DATABASE_URL, toutes les méthodes ne font rien (Warren garde son état dans le compte, comme avant).
   - Écritures « au fil de l'eau » : une erreur de base n'interrompt jamais Warren (elle est journalisée).
   - Migrations numérotées : on ajoute une entrée à MIGRATIONS, jamais on ne modifie une ancienne.
   ========================================================= */

const MIGRATIONS = [
  // 1 : tables de Warren
  `
  CREATE TABLE IF NOT EXISTS warren_runs (
    id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sims BIGINT, mc_paths BIGINT, seconds REAL, symbols INT, samples BIGINT,
    version TEXT, oos REAL, promoted BOOLEAN, details JSONB
  );
  CREATE TABLE IF NOT EXISTS warren_versions (
    ver TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), oos REAL, changes JSONB, params JSONB
  );
  CREATE TABLE IF NOT EXISTS warren_strategy_snapshots (
    id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), run_id BIGINT,
    strat TEXT NOT NULL, status TEXT, params JSONB, metrics JSONB, bt JSONB
  );
  CREATE INDEX IF NOT EXISTS warren_snap_idx ON warren_strategy_snapshots (strat, at DESC);
  CREATE TABLE IF NOT EXISTS warren_shadow_trades (
    id BIGSERIAL PRIMARY KEY, strat TEXT NOT NULL, symbol TEXT NOT NULL, dir SMALLINT,
    entry REAL, exit REAL, pnl REAL, r REAL, reason TEXT, t0 TIMESTAMPTZ, t1 TIMESTAMPTZ,
    UNIQUE (strat, symbol, t0)
  );
  CREATE TABLE IF NOT EXISTS warren_decisions (
    id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), symbol TEXT, action TEXT, reason TEXT
  );
  CREATE INDEX IF NOT EXISTS warren_dec_idx ON warren_decisions (at DESC);
  CREATE TABLE IF NOT EXISTS warren_events (
    id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), level TEXT, text TEXT
  );
  CREATE TABLE IF NOT EXISTS warren_analyses (
    id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), symbol TEXT NOT NULL,
    score SMALLINT, label TEXT, price REAL, components JSONB, missing JSONB
  );
  CREATE INDEX IF NOT EXISTS warren_ana_idx ON warren_analyses (symbol, at DESC);
  CREATE TABLE IF NOT EXISTS warren_news (
    id TEXT PRIMARY KEY, published TIMESTAMPTZ NOT NULL, fetched TIMESTAMPTZ NOT NULL DEFAULT now(),
    scope TEXT, category TEXT, source TEXT, title TEXT NOT NULL, title_fr TEXT, url TEXT, lang TEXT,
    symbols TEXT[], sector TEXT, countries TEXT[], summary TEXT
  );
  CREATE INDEX IF NOT EXISTS warren_news_idx ON warren_news (published DESC);
  CREATE TABLE IF NOT EXISTS warren_calendar (
    id TEXT PRIMARY KEY, event_time TIMESTAMPTZ NOT NULL, currency TEXT, country TEXT, title TEXT,
    impact TEXT, previous TEXT, forecast TEXT, actual TEXT, actual_source TEXT,
    first_seen TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS warren_cal_idx ON warren_calendar (event_time DESC);
  CREATE TABLE IF NOT EXISTS warren_calendar_revisions (
    id BIGSERIAL PRIMARY KEY, event_id TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(),
    field TEXT NOT NULL, old_value TEXT, new_value TEXT
  );
  `,
];

const HISTORY = {
  runs: 'SELECT * FROM warren_runs ORDER BY at DESC',
  versions: 'SELECT * FROM warren_versions ORDER BY at DESC',
  strategies: 'SELECT * FROM warren_strategy_snapshots ORDER BY at DESC',
  shadow: 'SELECT * FROM warren_shadow_trades ORDER BY t1 DESC',
  decisions: 'SELECT * FROM warren_decisions ORDER BY at DESC',
  events: 'SELECT * FROM warren_events ORDER BY at DESC',
  analyses: 'SELECT * FROM warren_analyses ORDER BY at DESC',
  news: 'SELECT * FROM warren_news ORDER BY published DESC',
  calendar: 'SELECT * FROM warren_calendar ORDER BY event_time DESC',
  revisions: 'SELECT * FROM warren_calendar_revisions ORDER BY at DESC',
};

const ts = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const str = (v) => (v === null || v === undefined || v === '' ? null : String(v));

let pool = null;
let lastError = '';
const seenNews = new Set();
const calMemo = new Map(); // id -> signature des champs variables

async function q(text, params = []) {
  if (!pool) return null;
  try {
    return await pool.query(text, params);
  } catch (error) {
    lastError = `${error.message}`;
    console.warn('Warren (base) :', error.message);
    return null;
  }
}

/* Écritures groupées : décisions, événements et trades fictifs sont mis en file puis envoyés en une seule requête
   toutes les 30 secondes, au lieu d'une requête par ligne (la base gratuite limite le nombre d'opérations). */
const BATCH_MS = 30_000;
const BATCH_MAX = 5000;
const batches = {
  shadow: { rows: [], sql: 'INSERT INTO warren_shadow_trades (strat, symbol, dir, entry, exit, pnl, r, reason, t0, t1) VALUES', tail: ' ON CONFLICT DO NOTHING', cols: 10 },
  decision: { rows: [], sql: 'INSERT INTO warren_decisions (at, symbol, action, reason) VALUES', tail: '', cols: 4 },
  event: { rows: [], sql: 'INSERT INTO warren_events (at, level, text) VALUES', tail: '', cols: 3 },
};

function enqueue(kind, params) {
  const b = batches[kind];
  b.rows.push(params);
  if (b.rows.length > BATCH_MAX) b.rows.splice(0, b.rows.length - BATCH_MAX);
  return Promise.resolve(null);
}

async function flushBatches() {
  if (!pool) return;
  for (const b of Object.values(batches)) {
    while (b.rows.length) {
      const chunk = b.rows.splice(0, 400);
      const values = chunk.map((_, r) => `(${Array.from({ length: b.cols }, (__, c) => `$${r * b.cols + c + 1}`).join(',')})`).join(',');
      const res = await q(`${b.sql} ${values}${b.tail}`, chunk.flat());
      if (res === null) { b.rows.unshift(...chunk); break; } // base indisponible : on réessaiera au prochain passage
    }
  }
}
setInterval(() => void flushBatches(), BATCH_MS).unref();

export const warrenDb = {
  flush: flushBatches,
  get ready() {
    return Boolean(pool);
  },
  get lastError() {
    return lastError;
  },

  /** À appeler une fois, après la création du pool PostgreSQL. Applique les migrations manquantes. */
  async init(p) {
    pool = p;
    await pool.query('CREATE TABLE IF NOT EXISTS warren_schema (version INT NOT NULL)');
    const { rows } = await pool.query('SELECT COALESCE(MAX(version), 0) AS v FROM warren_schema');
    let current = Number(rows[0]?.v ?? 0);
    for (let i = current; i < MIGRATIONS.length; i++) {
      await pool.query(MIGRATIONS[i]);
      await pool.query('INSERT INTO warren_schema (version) VALUES ($1)', [i + 1]);
      current = i + 1;
      console.log(`Warren : migration ${current} appliquée.`);
    }
  },

  run(r) {
    return q(
      'INSERT INTO warren_runs (sims, mc_paths, seconds, symbols, samples, version, oos, promoted, details) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [r.sims, r.mcPaths, r.seconds, r.symbols, r.samples, r.version, r.oos, r.promoted, JSON.stringify(r.details ?? {})],
    ).then((res) => res?.rows?.[0]?.id ?? null);
  },

  version(v) {
    return q(
      'INSERT INTO warren_versions (ver, at, oos, changes, params) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (ver) DO NOTHING',
      [v.v, ts(v.at) ?? new Date().toISOString(), v.oos ?? null, JSON.stringify(v.changes ?? []), JSON.stringify(v.params ?? {})],
    );
  },

  strategies(runId, list) {
    if (!list?.length) return null;
    return q(
      `INSERT INTO warren_strategy_snapshots (run_id, strat, status, params, metrics, bt)
       SELECT $1, x.strat, x.status, x.params, x.metrics, x.bt
       FROM jsonb_to_recordset($2::jsonb) AS x(strat text, status text, params jsonb, metrics jsonb, bt jsonb)`,
      [runId, JSON.stringify(list)],
    );
  },

  shadowTrade(t) {
    return enqueue('shadow', [t.strat, t.symbol, t.dir, t.entry, t.exit, t.pnl, t.R, t.reason, ts(t.t0), ts(t.t1)]);
  },

  decision(d) {
    return enqueue('decision', [ts(d.t) ?? new Date().toISOString(), d.symbol, d.action, d.reason]);
  },

  event(e) {
    return enqueue('event', [ts(e.t) ?? new Date().toISOString(), e.level, e.text]);
  },

  analysis(a) {
    return q('INSERT INTO warren_analyses (symbol, score, label, price, components, missing) VALUES ($1,$2,$3,$4,$5,$6)', [
      a.symbol, a.score, a.label, a.price ?? null, JSON.stringify(a.components ?? []), JSON.stringify(a.missing ?? []),
    ]);
  },

  /** Historique des actualités : un titre n'est enregistré qu'une fois (identifiant = empreinte du lien). */
  news(items, scope = '') {
    const fresh = items.filter((i) => i.id && !seenNews.has(i.id));
    if (!fresh.length) return null;
    for (const i of fresh) seenNews.add(i.id);
    if (seenNews.size > 40_000) for (const k of [...seenNews].slice(0, 10_000)) seenNews.delete(k);
    const rows = fresh.map((i) => ({
      id: i.id, published: ts(i.time), scope, category: str(i.category), source: str(i.source), title: str(i.titleOriginal ?? i.title),
      title_fr: i.translated ? str(i.title) : null, url: str(i.link), lang: str(i.lang), symbols: i.symbols ?? [], sector: str(i.sector),
      countries: i.countries ?? [], summary: str(i.summary),
    }));
    return q(
      `INSERT INTO warren_news (id, published, scope, category, source, title, title_fr, url, lang, symbols, sector, countries, summary)
       SELECT x.id, x.published::timestamptz, x.scope, x.category, x.source, x.title, x.title_fr, x.url, x.lang,
              ARRAY(SELECT jsonb_array_elements_text(x.symbols)), x.sector, ARRAY(SELECT jsonb_array_elements_text(x.countries)), x.summary
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, published text, scope text, category text, source text, title text, title_fr text, url text, lang text, symbols jsonb, sector text, countries jsonb, summary text)
       WHERE x.title IS NOT NULL AND x.published IS NOT NULL
       ON CONFLICT (id) DO UPDATE SET title_fr = COALESCE(EXCLUDED.title_fr, warren_news.title_fr)`,
      [JSON.stringify(rows)],
    );
  },

  /** Calendrier économique : chaque événement est conservé, et chaque changement de précédent / prévision / actuel est tracé. */
  async calendar(events) {
    if (!pool) return;
    const changed = [];
    for (const e of events) {
      const sig = `${e.previous ?? ''}|${e.forecast ?? ''}|${e.actual ?? ''}`;
      if (calMemo.get(e.id) === sig) continue;
      calMemo.set(e.id, sig);
      changed.push(e);
    }
    if (!changed.length) return;
    if (calMemo.size > 5000) for (const k of [...calMemo.keys()].slice(0, 1500)) calMemo.delete(k);

    const rows = [...new Map(changed.map((e) => [e.id, e])).values()].map((e) => ({
      id: e.id, event_time: ts(e.time), currency: str(e.currency), country: str(e.country), title: str(e.raw ?? e.title), impact: str(e.impact),
      previous: str(e.previous), forecast: str(e.forecast), actual: str(e.actual), actual_source: str(e.actualSource),
    }));
    // Révisions : comparaison avec ce qui était enregistré.
    await q(
      `INSERT INTO warren_calendar_revisions (event_id, field, old_value, new_value)
       SELECT x.id, f.field, f.old, f.new
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, previous text, forecast text, actual text)
       JOIN warren_calendar c ON c.id = x.id
       CROSS JOIN LATERAL (VALUES ('previous', c.previous, x.previous), ('forecast', c.forecast, x.forecast), ('actual', c.actual, x.actual)) AS f(field, old, new)
       WHERE f.old IS DISTINCT FROM f.new AND f.old IS NOT NULL`,
      [JSON.stringify(rows)],
    );
    await q(
      `INSERT INTO warren_calendar (id, event_time, currency, country, title, impact, previous, forecast, actual, actual_source)
       SELECT x.id, x.event_time::timestamptz, x.currency, x.country, x.title, x.impact, x.previous, x.forecast, x.actual, x.actual_source
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, event_time text, currency text, country text, title text, impact text, previous text, forecast text, actual text, actual_source text)
       ON CONFLICT (id) DO UPDATE SET event_time = EXCLUDED.event_time, impact = EXCLUDED.impact, previous = COALESCE(EXCLUDED.previous, warren_calendar.previous),
         forecast = COALESCE(EXCLUDED.forecast, warren_calendar.forecast), actual = COALESCE(EXCLUDED.actual, warren_calendar.actual),
         actual_source = COALESCE(EXCLUDED.actual_source, warren_calendar.actual_source), updated_at = now()`,
      [JSON.stringify(rows)],
    );
  },

  /** Événements déjà enregistrés sur une période (sert à garder les semaines passées visibles). */
  async calendarRange(fromMs, toMs) {
    if (!pool) return [];
    const res = await q('SELECT * FROM warren_calendar WHERE event_time BETWEEN $1 AND $2 ORDER BY event_time', [ts(fromMs), ts(toMs)]);
    return (res?.rows ?? []).map((r) => ({
      id: r.id, time: new Date(r.event_time).getTime(), currency: r.currency ?? '', country: r.country || null, title: r.title, raw: r.title,
      impact: r.impact, previous: r.previous, forecast: r.forecast, actual: r.actual, actualSource: r.actual_source ?? undefined, fromHistory: true,
    }));
  },

  /** Lecture de l'historique (administrateur). */
  async history(kind, limit = 200, offset = 0) {
    const sql = HISTORY[kind];
    if (!sql || !pool) return null;
    const res = await q(`${sql} LIMIT $1 OFFSET $2`, [Math.min(1000, Math.max(1, limit)), Math.max(0, offset)]);
    return res?.rows ?? [];
  },

  async counts() {
    if (!pool) return null;
    const out = {};
    for (const kind of Object.keys(HISTORY)) {
      const table = HISTORY[kind].match(/FROM (\w+)/)[1];
      const res = await q(`SELECT count(*)::int AS n FROM ${table}`);
      out[kind] = res?.rows?.[0]?.n ?? 0;
    }
    return out;
  },

  /** Nettoyage : tables volumineuses seulement (analyses, décisions, journal) au-delà de `days` jours. L'actualité et le calendrier sont gardés. */
  async prune(days = 120) {
    for (const t of ['warren_analyses', 'warren_decisions', 'warren_events']) await q(`DELETE FROM ${t} WHERE at < now() - ($1 || ' days')::interval`, [String(days)]);
  },
};
