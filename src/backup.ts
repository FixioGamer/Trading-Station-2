import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from './api';
import type { Session } from './shared';

type Summary = {
  savedAt: number;
  createdAt: number;
  trades: number;
  orders: number;
  positions: number;
  cash: number;
};

type LocalBackup = { backup: SignedBackup; summary: Summary };

export type SignedBackup = { payload: string; sig: string };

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
const activityOf = (summary: Summary) => summary.trades + summary.orders + summary.positions;

function summarize(backup: SignedBackup): Summary | null {
  try {
    const data = JSON.parse(backup.payload) as {
      createdAt?: number;
      portfolio?: { trades?: unknown[]; orders?: unknown[]; positions?: unknown[]; cashEUR?: number };
    };
    const portfolio = data.portfolio;
    if (!portfolio || typeof data.createdAt !== 'number') return null;

    return {
      savedAt: Date.now(),
      createdAt: data.createdAt,
      trades: portfolio.trades?.length ?? 0,
      orders: portfolio.orders?.length ?? 0,
      positions: portfolio.positions?.length ?? 0,
      cash: portfolio.cashEUR ?? 0,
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
  const [local, setLocal] = useState<LocalBackup | null>(() => (pseudo ? readLocal(pseudo) : null));
  const [offer, setOffer] = useState<LocalBackup | null>(null);
  const [supported, setSupported] = useState(true);
  const [storage, setStorage] = useState('');

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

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
      const currentSession = sessionRef.current;
      if (!currentSession || document.hidden) return;

      try {
        const fresh = await apiRequest<SignedBackup>('GET', '/api/backup', currentSession);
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
      const currentSession = sessionRef.current;
      const backup = source ?? offer?.backup;
      if (!currentSession || !backup) return 'Aucune sauvegarde à restaurer.';

      try {
        await apiRequest('POST', '/api/restore', currentSession, { backup });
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
