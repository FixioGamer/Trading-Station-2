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

const LEASE_SECONDS = 45;
export const INSTANCE_ID = `${process.env.RENDER_INSTANCE_ID || process.env.FLY_MACHINE_ID || process.env.HOSTNAME || 'local'}-${crypto.randomBytes(3).toString('hex')}`;

export async function ensureLeaderTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS warren_leader (
    id INT PRIMARY KEY, holder TEXT NOT NULL, expires TIMESTAMPTZ NOT NULL, since TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
}

/** true si cette instance est (ou devient) le leader. */
export async function tryLead(pool) {
  if (process.env.WARREN_ROLE === 'standby') return false;
  if (!pool) return true; // sans base : un seul serveur par construction
  const { rows } = await pool.query(
    `INSERT INTO warren_leader (id, holder, expires) VALUES (1, $1, now() + ($2 || ' seconds')::interval)
     ON CONFLICT (id) DO UPDATE
       SET holder = EXCLUDED.holder, expires = EXCLUDED.expires,
           since = CASE WHEN warren_leader.holder = EXCLUDED.holder THEN warren_leader.since ELSE now() END
       WHERE warren_leader.holder = EXCLUDED.holder OR warren_leader.expires < now()
     RETURNING holder`,
    [INSTANCE_ID, String(LEASE_SECONDS)],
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
  const { rows } = await pool.query('SELECT holder, expires, since FROM warren_leader WHERE id = 1');
  return rows[0] ?? null;
}
