/* =========================================================
   MODE CLASSE : un professeur crée une classe (code à partager), lance des défis chronométrés, et suit ses élèves.
   - Classements calculés par le SERVEUR à partir de la vraie courbe de capital de chaque compte.
   - Les élèves ne voient que les pseudos et chiffres de leurs camarades (déjà publics dans le classement général).
   - La progression dans l'Académie est DÉCLARÉE par le navigateur de l'élève : elle est indicative, jamais notée.
   - Isolé du reste : une erreur ici ne touche ni Warren, ni les comptes, ni l'arène.
   ========================================================= */

const METRICS = {
  return: 'Meilleur rendement',
  sortino: 'Meilleur ratio de Sortino',
  drawdown: 'Plus faible perte maximale',
};
const MAX_CLASSES_PER_TEACHER = 3;
const MAX_MEMBERS = 60;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I

const err = (status, message) => { const e = new Error(message); e.status = status; return e; };

function newCode() {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

/** Mesures d'un compte sur une fenêtre de temps, à partir de sa courbe de capital [{t, v}]. */
export function windowStats(equity, start, end) {
  if (!Array.isArray(equity) || equity.length < 2) return null;
  const pts = equity.filter((p) => p && p.t >= start && p.t <= end && p.v > 0);
  const before = [...equity].reverse().find((p) => p && p.t < start && p.v > 0);
  if (before) pts.unshift({ t: start, v: before.v });
  if (pts.length < 2) return null;
  // un point par jour (dernier du jour) pour calculer des rendements journaliers
  const byDay = new Map();
  for (const p of pts) byDay.set(new Date(p.t).toISOString().slice(0, 10), p.v);
  const vals = [...byDay.values()];
  const total = pts[pts.length - 1].v / pts[0].v - 1;
  let peak = pts[0].v, dd = 0;
  for (const p of pts) { peak = Math.max(peak, p.v); dd = Math.max(dd, 1 - p.v / peak); }
  let sortino = null;
  if (vals.length >= 4) {
    const r = [];
    for (let i = 1; i < vals.length; i++) r.push(vals[i] / vals[i - 1] - 1);
    const mean = r.reduce((a, b) => a + b, 0) / r.length;
    const down = Math.sqrt(r.reduce((a, b) => a + Math.min(b, 0) ** 2, 0) / r.length);
    sortino = down > 0 ? (mean / down) * Math.sqrt(252) : null;
  }
  return { total, maxDD: dd, sortino, points: pts.length, days: vals.length };
}

const cleanName = (s, max) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export function registerClassroom(app, { auth, getPool, accounts, normalizePseudo, totalEquity }) {
  let ready = null;
  const lastWrite = new Map();

  async function db() {
    const pool = getPool();
    if (!pool) throw err(503, 'Le mode classe demande la base de données, indisponible sur ce serveur.');
    if (!ready) {
      ready = (async () => {
        await pool.query(`CREATE TABLE IF NOT EXISTS classes (
          id BIGSERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, teacher TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
        await pool.query(`CREATE TABLE IF NOT EXISTS class_members (
          class_id BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE, pseudo TEXT NOT NULL,
          joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), progress JSONB NOT NULL DEFAULT '{}'::jsonb, PRIMARY KEY (class_id, pseudo))`);
        await pool.query(`CREATE TABLE IF NOT EXISTS class_challenges (
          id BIGSERIAL PRIMARY KEY, class_id BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE, title TEXT NOT NULL, metric TEXT NOT NULL,
          starts_at TIMESTAMPTZ NOT NULL DEFAULT now(), ends_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      })().catch((e) => { ready = null; throw e; });
    }
    await ready;
    return pool;
  }

  const me = (req) => req.account?.pseudo ? normalizePseudo(req.account.pseudo) : normalizePseudo(req.get('X-Pseudo'));
  const display = (p) => accounts.get(p)?.pseudo ?? p;
  const throttle = (p, ms = 1500) => { const n = Date.now(); if (n - (lastWrite.get(p) ?? 0) < ms) throw err(429, 'Doucement, réessaie dans un instant.'); lastWrite.set(p, n); };
  const wrap = (fn) => async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); await fn(req, res); }
    catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message });
      console.error('Mode classe :', e.message);
      res.status(502).json({ error: 'Mode classe momentanément indisponible.' });
    }
  };

  async function role(pool, classId, pseudo) {
    const c = (await pool.query('SELECT id, code, name, teacher FROM classes WHERE id=$1', [classId])).rows[0];
    if (!c) throw err(404, 'Classe introuvable.');
    if (c.teacher === pseudo) return { cls: c, role: 'teacher' };
    const m = (await pool.query('SELECT 1 FROM class_members WHERE class_id=$1 AND pseudo=$2', [classId, pseudo])).rows[0];
    if (!m) throw err(403, 'Tu ne fais pas partie de cette classe.');
    return { cls: c, role: 'student' };
  }

  // ---- créer ----
  app.post('/api/class/create', auth, wrap(async (req, res) => {
    const p = me(req); throttle(p);
    if (req.account?.isBot) throw err(400, 'Warren ne peut pas créer de classe.');
    const name = cleanName(req.body?.name, 40);
    if (name.length < 2) throw err(400, 'Donne un nom à ta classe (2 caractères minimum).');
    const pool = await db();
    const n = Number((await pool.query('SELECT COUNT(*) AS n FROM classes WHERE teacher=$1', [p])).rows[0].n);
    if (n >= MAX_CLASSES_PER_TEACHER) throw err(400, `Tu as déjà ${MAX_CLASSES_PER_TEACHER} classes.`);
    for (let i = 0; i < 6; i++) {
      try {
        const r = await pool.query('INSERT INTO classes (code, name, teacher) VALUES ($1,$2,$3) RETURNING id, code, name', [newCode(), name, p]);
        return res.json({ ok: true, id: Number(r.rows[0].id), code: r.rows[0].code, name: r.rows[0].name });
      } catch (e) { if (e.code !== '23505') throw e; } // code déjà pris : on retente
    }
    throw err(502, 'Impossible de générer un code, réessaie.');
  }));

  // ---- rejoindre / quitter ----
  app.post('/api/class/join', auth, wrap(async (req, res) => {
    const p = me(req); throttle(p);
    const code = String(req.body?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (code.length < 4) throw err(400, 'Code invalide.');
    const pool = await db();
    const c = (await pool.query('SELECT id, name, teacher FROM classes WHERE code=$1', [code])).rows[0];
    if (!c) throw err(404, 'Aucune classe avec ce code.');
    if (c.teacher === p) throw err(400, 'Tu es le professeur de cette classe.');
    const n = Number((await pool.query('SELECT COUNT(*) AS n FROM class_members WHERE class_id=$1', [c.id])).rows[0].n);
    if (n >= MAX_MEMBERS) throw err(400, 'Cette classe est complète.');
    await pool.query('INSERT INTO class_members (class_id, pseudo) VALUES ($1,$2) ON CONFLICT DO NOTHING', [c.id, p]);
    res.json({ ok: true, id: Number(c.id), name: c.name });
  }));

  app.post('/api/class/leave', auth, wrap(async (req, res) => {
    const p = me(req);
    const pool = await db();
    await pool.query('DELETE FROM class_members WHERE class_id=$1 AND pseudo=$2', [Number(req.body?.id) || 0, p]);
    res.json({ ok: true });
  }));

  // ---- mes classes ----
  app.get('/api/class/mine', auth, wrap(async (req, res) => {
    const p = me(req);
    const pool = await db();
    const rows = (await pool.query(
      `SELECT c.id, c.code, c.name, c.teacher, (c.teacher = $1) AS is_teacher,
              (SELECT COUNT(*) FROM class_members m WHERE m.class_id = c.id) AS members
         FROM classes c
        WHERE c.teacher = $1 OR EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = c.id AND m.pseudo = $1)
        ORDER BY c.created_at DESC`, [p])).rows;
    res.json({ classes: rows.map((r) => ({ id: Number(r.id), name: r.name, teacher: display(r.teacher), role: r.is_teacher ? 'teacher' : 'student', code: r.is_teacher ? r.code : undefined, members: Number(r.members) })) });
  }));

  // ---- détail d'une classe : élèves, défis, classements ----
  app.get('/api/class/:id', auth, wrap(async (req, res) => {
    const p = me(req);
    const pool = await db();
    const { cls, role: r } = await role(pool, Number(req.params.id) || 0, p);
    const members = (await pool.query('SELECT pseudo, joined_at, progress FROM class_members WHERE class_id=$1 ORDER BY joined_at', [cls.id])).rows;
    const challenges = (await pool.query('SELECT id, title, metric, starts_at, ends_at FROM class_challenges WHERE class_id=$1 ORDER BY ends_at DESC LIMIT 20', [cls.id])).rows;
    const now = Date.now();

    const list = challenges.map((ch) => {
      const start = new Date(ch.starts_at).getTime(), end = new Date(ch.ends_at).getTime();
      const rows = members.map((m) => {
        const st = windowStats(accounts.get(m.pseudo)?.equity, start, Math.min(end, now));
        return { pseudo: display(m.pseudo), value: st ? (ch.metric === 'sortino' ? st.sortino : ch.metric === 'drawdown' ? st.maxDD : st.total) : null, days: st?.days ?? 0 };
      }).filter((x) => x.value != null && Number.isFinite(x.value));
      rows.sort((a, b) => (ch.metric === 'drawdown' ? a.value - b.value : b.value - a.value));
      return { id: Number(ch.id), title: ch.title, metric: ch.metric, metricLabel: METRICS[ch.metric], start, end, active: now < end, ranking: rows.slice(0, 30), participants: rows.length };
    });

    const fx = null; void fx;
    res.json({
      id: Number(cls.id), name: cls.name, teacher: display(cls.teacher), role: r, code: r === 'teacher' ? cls.code : undefined,
      members: members.map((m) => {
        const acc = accounts.get(m.pseudo);
        let equity = null;
        try { equity = acc ? Math.round(totalEquity(acc)) : null; } catch { /* ignoré */ }
        return { pseudo: display(m.pseudo), equity, progress: m.progress ?? {}, joinedAt: new Date(m.joined_at).getTime() };
      }),
      challenges: list,
    });
  }));

  // ---- défis (professeur) ----
  app.post('/api/class/challenge', auth, wrap(async (req, res) => {
    const p = me(req); throttle(p);
    const pool = await db();
    const { cls, role: r } = await role(pool, Number(req.body?.classId) || 0, p);
    if (r !== 'teacher') throw err(403, 'Réservé au professeur.');
    const title = cleanName(req.body?.title, 60);
    if (title.length < 3) throw err(400, 'Donne un titre au défi.');
    const metric = METRICS[req.body?.metric] ? req.body.metric : 'return';
    const days = Math.max(1, Math.min(90, Math.round(Number(req.body?.days) || 7)));
    const n = Number((await pool.query('SELECT COUNT(*) AS n FROM class_challenges WHERE class_id=$1', [cls.id])).rows[0].n);
    if (n >= 30) throw err(400, 'Trop de défis dans cette classe : supprime les anciens.');
    await pool.query(`INSERT INTO class_challenges (class_id, title, metric, ends_at) VALUES ($1,$2,$3, now() + make_interval(days => $4::int))`, [cls.id, title, metric, days]);
    res.json({ ok: true });
  }));

  app.delete('/api/class/challenge/:id', auth, wrap(async (req, res) => {
    const p = me(req);
    const pool = await db();
    const ch = (await pool.query('SELECT class_id FROM class_challenges WHERE id=$1', [Number(req.params.id) || 0])).rows[0];
    if (!ch) throw err(404, 'Défi introuvable.');
    const { role: r } = await role(pool, ch.class_id, p);
    if (r !== 'teacher') throw err(403, 'Réservé au professeur.');
    await pool.query('DELETE FROM class_challenges WHERE id=$1', [Number(req.params.id)]);
    res.json({ ok: true });
  }));

  // ---- retirer un élève / supprimer la classe (professeur) ----
  app.post('/api/class/kick', auth, wrap(async (req, res) => {
    const p = me(req);
    const pool = await db();
    const { cls, role: r } = await role(pool, Number(req.body?.classId) || 0, p);
    if (r !== 'teacher') throw err(403, 'Réservé au professeur.');
    const target = normalizePseudo(String(req.body?.pseudo ?? ''));
    if (target) await pool.query('DELETE FROM class_members WHERE class_id=$1 AND pseudo=$2', [cls.id, target]);
    res.json({ ok: true });
  }));

  app.delete('/api/class/:id', auth, wrap(async (req, res) => {
    const p = me(req);
    const pool = await db();
    const { cls, role: r } = await role(pool, Number(req.params.id) || 0, p);
    if (r !== 'teacher') throw err(403, 'Réservé au professeur.');
    await pool.query('DELETE FROM classes WHERE id=$1', [cls.id]);
    res.json({ ok: true });
  }));

  // ---- progression déclarée dans l'Académie (toutes mes classes) ----
  app.post('/api/class/progress', auth, wrap(async (req, res) => {
    const p = me(req); throttle(p, 5000);
    const pool = await db();
    const lessons = Math.max(0, Math.min(200, Math.round(Number(req.body?.lessons) || 0)));
    const quiz = {};
    for (const [k, v] of Object.entries(req.body?.quiz ?? {}).slice(0, 20)) {
      if (/^[a-z0-9_-]{1,30}$/.test(k) && Number.isFinite(Number(v))) quiz[k] = Math.max(0, Math.min(50, Math.round(Number(v))));
    }
    await pool.query('UPDATE class_members SET progress=$2::jsonb WHERE pseudo=$1', [p, JSON.stringify({ lessons, quiz, at: Date.now() })]);
    res.json({ ok: true });
  }));
}
