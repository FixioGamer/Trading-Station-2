import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from './api';
import { moneyEUR, type Session } from './shared';

/* =========================================================
   SAUVEGARDE DU COMPTE
   Toutes les 20 s, le navigateur garde une copie signée du compte.
   Si le serveur perd ses fichiers (disque effacé par l'hébergeur),
   un bandeau propose de restaurer cette copie.
   ========================================================= */

type SignedBackup = { payload: string; sig: string };

type Summary = {
  savedAt: number;
  createdAt: number;
  trades: number;
  orders: number;
  positions: number;
  cash: number;
};

type LocalBackup = { backup: SignedBackup; summary: Summary };

export type BackupState = {
  supported: boolean;
  storage: string;
  local: LocalBackup | null;
  offer: LocalBackup | null;
  restore: (source?: SignedBackup) => Promise<string | null>;
  dismiss: () => void;
};

const RESTORE_WINDOW_MS = 30 * 60_000;
const storeKey = (pseudo: string) => `ts-backup:${pseudo}`;
const activityOf = (s: Summary) => s.trades + s.orders + s.positions;

function summarize(backup: SignedBackup): Summary | null {
  try {
    const data = JSON.parse(backup.payload) as {
      createdAt?: number;
      portfolio?: { trades?: unknown[]; orders?: unknown[]; positions?: unknown[]; cashEUR?: number };
    };
    const p = data.portfolio;
    if (!p || typeof data.createdAt !== 'number') return null;

    return {
      savedAt: Date.now(),
      createdAt: data.createdAt,
      trades: p.trades?.length ?? 0,
      orders: p.orders?.length ?? 0,
      positions: p.positions?.length ?? 0,
      cash: p.cashEUR ?? 0,
    };
  } catch {
    return null;
  }
}

function readLocal(pseudo: string): LocalBackup | null {
  try {
    const raw = window.localStorage.getItem(storeKey(pseudo));
    return raw ? (JSON.parse(raw) as LocalBackup) : null;
  } catch {
    return null;
  }
}

export function useBackup(session: Session | null): BackupState {
  const pseudo = session?.pseudo ?? '';
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const [local, setLocal] = useState<LocalBackup | null>(null);
  const [offer, setOffer] = useState<LocalBackup | null>(null);
  const [supported, setSupported] = useState(true);
  const [storage, setStorage] = useState('');

  useEffect(() => {
    setOffer(null);
    setLocal(pseudo ? readLocal(pseudo) : null);
  }, [pseudo]);

  useEffect(() => {
    fetch('/api/status')
      .then((response) => response.json() as Promise<{ storage?: string }>)
      .then((data) => setStorage(String(data.storage ?? '')))
      .catch(() => setStorage(''));
  }, []);

  useEffect(() => {
    if (!pseudo) return;

    let stopped = false;

    const tick = async () => {
      const s = sessionRef.current;
      if (!s || document.hidden) return;

      try {
        const fresh = await apiRequest<SignedBackup>('GET', '/api/backup', s);
        if (stopped) return;

        const summary = summarize(fresh);
        if (!summary) return;

        const stored = readLocal(pseudo);
        const sameLineage = !stored || stored.summary.createdAt === summary.createdAt;
        const expired = Date.now() - summary.createdAt >= RESTORE_WINDOW_MS;

        if (activityOf(summary) > 0) {
          if (sameLineage || expired) {
            const item: LocalBackup = { backup: fresh, summary };
            try {
              window.localStorage.setItem(storeKey(pseudo), JSON.stringify(item));
            } catch {
              // Stockage plein ou interdit.
            }
            setLocal(item);
            setOffer(null);
          }
          return;
        }

        // Compte vide : une ancienne sauvegarde plus riche existe-t-elle ?
        if (stored && activityOf(stored.summary) > 0 && stored.summary.createdAt < summary.createdAt && !expired) {
          setOffer(stored);
        } else {
          setOffer(null);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 501) setSupported(false);
      }
    };

    void tick();
    const id = window.setInterval(() => void tick(), 20_000);

    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [pseudo]);

  const restore = useCallback(
    async (source?: SignedBackup) => {
      const s = sessionRef.current;
      const backup = source ?? offer?.backup;
      if (!s || !backup) return 'Aucune sauvegarde à restaurer.';

      try {
        await apiRequest('POST', '/api/restore', s, { backup });
        window.location.reload();
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : 'Restauration impossible.';
      }
    },
    [offer],
  );

  const dismiss = useCallback(() => {
    try {
      window.localStorage.removeItem(storeKey(pseudo));
    } catch {
      // Facultatif.
    }
    setOffer(null);
    setLocal(null);
  }, [pseudo]);

  return { supported, storage, local, offer, restore, dismiss };
}

/** Bandeau affiché quand le serveur a recréé un compte vide alors qu'une sauvegarde existe. */
export function RestoreBanner({ backup }: { backup: BackupState }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!backup.offer) return null;

  const s = backup.offer.summary;

  return (
    <div className="restore-banner" role="alert">
      <div>
        <strong>Ton compte a été remis à zéro par le serveur.</strong>{' '}
        Une sauvegarde du {new Date(s.savedAt).toLocaleString('fr-FR')} est disponible ({s.trades} trade(s), {s.positions}{' '}
        position(s), {s.orders} ordre(s)).
        {error && <span className="neg"> {error}</span>}
      </div>

      <div className="restore-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            const message = await backup.restore();
            if (message) setError(message);
            setBusy(false);
          }}
        >
          {busy ? 'Restauration…' : 'Restaurer'}
        </button>
        <button type="button" className="btn btn-sm" onClick={backup.dismiss}>
          Ignorer
        </button>
      </div>
    </div>
  );
}

export function AccountPanel({ session, backup }: { session: Session; backup: BackupState }) {
  const [message, setMessage] = useState('');
  const durable = backup.storage === 'postgresql';

  function download() {
    if (!backup.local) return;

    const blob = new Blob([JSON.stringify({ pseudo: session.pseudo, backup: backup.local.backup })], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sauvegarde-${session.pseudo}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function fromFile(file: File | undefined) {
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text()) as { backup?: SignedBackup } & Partial<SignedBackup>;
      const source = parsed.backup ?? (parsed.payload && parsed.sig ? (parsed as SignedBackup) : null);
      if (!source) throw new Error('Fichier invalide.');
      setMessage((await backup.restore(source)) ?? '');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Fichier illisible.');
    }
  }

  return (
    <div className="ai-stack">
      <div className="ai-card">
        <h4 className="ai-sub">Stockage des données sur le serveur</h4>

        {backup.storage === '' ? (
          <p className="muted">État du stockage inconnu.</p>
        ) : durable ? (
          <div className="alert warn" style={{ borderColor: 'var(--up-border)', background: 'var(--up-soft)', color: '#b9f0d9' }}>
            Base PostgreSQL : tes comptes survivent aux redémarrages du serveur.
          </div>
        ) : (
          <div className="alert warn">
            <strong>Stockage par fichiers.</strong> Sur la plupart des hébergeurs gratuits, le disque est effacé à chaque
            redémarrage ou mise à jour : tous les comptes repartent alors de zéro. Pour une sauvegarde durable, crée une
            base PostgreSQL gratuite (Neon ou Supabase), mets son adresse dans <code>DATABASE_URL</code> sur l’hébergeur
            et lance <code>npm i pg</code>.
          </div>
        )}
      </div>

      <div className="ai-card">
        <h4 className="ai-sub">Copie de secours dans ce navigateur</h4>

        {!backup.supported ? (
          <p className="muted">Désactivée : définis BACKUP_SECRET (ou ALPACA_SECRET_KEY) dans le .env du serveur.</p>
        ) : backup.local ? (
          <>
            <p className="muted">
              Dernière copie : {new Date(backup.local.summary.savedAt).toLocaleString('fr-FR')} · {backup.local.summary.trades}{' '}
              trade(s), {backup.local.summary.positions} position(s), liquidités {moneyEUR(backup.local.summary.cash)}.
              Mise à jour toutes les 20 secondes tant que le site est ouvert.
            </p>
            <button type="button" className="btn block" onClick={download}>
              Télécharger la sauvegarde
            </button>
          </>
        ) : (
          <p className="muted">Aucune copie pour l’instant : elle est créée dès que tu passes un ordre.</p>
        )}

        <label className="field-label" htmlFor="restore-file">
          Restaurer depuis un fichier
        </label>
        <input id="restore-file" type="file" accept="application/json" onChange={(event) => void fromFile(event.target.files?.[0])} />
        <p className="muted" style={{ marginTop: 8 }}>
          Possible uniquement sur un compte vide créé il y a moins de 30 minutes (par exemple juste après une remise à zéro
          par le serveur). La signature empêche toute modification du fichier.
        </p>

        {message && <div className="alert error">{message}</div>}
      </div>
    </div>
  );
}