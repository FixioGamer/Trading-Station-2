/* =========================================================
   VERROU DE LEADER (bail dans PostgreSQL)
   Un seul serveur à la fois a le droit de FAIRE TRADER Warren et d'écrire les comptes. Sinon deux serveurs
   (ton PC et l'hébergeur, par exemple) se battraient pour les mêmes comptes et s'écraseraient.
   - Le leader renouvelle une bail de 45 s toutes les 15 s. S'il s'arrête (PC éteint, plantage), la bail expire
     et un autre serveur reprend la main tout seul : Warren ne s'arrête donc jamais tant qu'UN serveur tourne.
   - Fonctionne avec le pooler de Neon (pas de verrou de session).
   - WARREN_ROLE=standby force un serveur à ne jamais devenir leader (utile pour ton PC de développement).
   ========================================================= */

import crypto from 'node:crypto';
import os from 'node:os';

const LEASE_SECONDS = 45;
// Identifiant STABLE par machine : un serveur qui se relance (code 75) reprend tout de suite son propre bail,
// au lieu de se prendre pour « un autre serveur » et de boucler. L'aléa n'est utilisé que pour les tests (WARREN_TEST_RANDOM_ID).
export const INSTANCE_ID = `${process.env.RENDER_INSTANCE_ID || process.env.FLY_MACHINE_ID || process.env.HOSTNAME || os.hostname() || 'local'}${process.env.WARREN_TEST_RANDOM_ID ? '-' + crypto.randomBytes(3).toString('hex') : ''}`;

/** Priorité : un serveur en ligne (Oracle, Render…) passe devant ton PC, qui reste en veille tant que l'autre tourne. */
export const PRIORITY = Number(process.env.WARREN_PRIORITY ?? (process.env.RENDER || process.env.FLY_MACHINE_ID ? 5 : process.env.PUBLIC_URL ? 10 : 0));
export const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '') || null;

export async function ensureLeaderTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS warren_leader (
    id INT PRIMARY KEY, holder TEXT NOT NULL, expires TIMESTAMPTZ NOT NULL, since TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query('ALTER TABLE warren_leader ADD COLUMN IF NOT EXISTS priority INT NOT NULL DEFAULT 0');
  await pool.query('ALTER TABLE warren_leader ADD COLUMN IF NOT EXISTS url TEXT');
}

/** true si cette instance est (ou devient) le leader. */
export async function tryLead(pool) {
  if (process.env.WARREN_ROLE === 'standby') return false;
  if (!pool) return true; // sans base : un seul serveur par construction
  const { rows } = await pool.query(
    `INSERT INTO warren_leader (id, holder, expires, priority, url) VALUES (1, $1, now() + ($2 || ' seconds')::interval, $3, $4)
     ON CONFLICT (id) DO UPDATE
       SET holder = EXCLUDED.holder, expires = EXCLUDED.expires, priority = EXCLUDED.priority, url = EXCLUDED.url,
           since = CASE WHEN warren_leader.holder = EXCLUDED.holder THEN warren_leader.since ELSE now() END
       WHERE warren_leader.holder = EXCLUDED.holder OR warren_leader.expires < now() OR warren_leader.priority < EXCLUDED.priority
     RETURNING holder`,
    [INSTANCE_ID, String(LEASE_SECONDS), PRIORITY, PUBLIC_URL],
  );
  return rows.length > 0 && rows[0].holder === INSTANCE_ID;
}

export async function releaseLead(pool) {
  if (!pool) return;
  try {
    await pool.query("UPDATE warren_leader SET expires = now() - interval '1 second' WHERE id = 1 AND holder = $1", [INSTANCE_ID]);
  } catch {
    // la bail expirera d'elle-même
  }
}

export async function leaderInfo(pool) {
  if (!pool) return null;
  const { rows } = await pool.query('SELECT holder, expires, since, priority, url, expires > now() AS alive FROM warren_leader WHERE id = 1');
  return rows[0] ?? null;
}
