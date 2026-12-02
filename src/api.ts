import type { UTCTimestamp } from 'lightweight-charts';
import type { ApiCandle, Candle, Session } from './shared';
import type { Period } from './intervals';

/* =========================================================
   ERREURS
   ========================================================= */

export class ApiError extends Error {
  retryable: boolean;
  status: number;
  pinRequired: boolean;

  constructor(message: string, retryable: boolean, status = 0, pinRequired = false) {
    super(message);
    this.retryable = retryable;
    this.status = status;
    this.pinRequired = pinRequired;
  }
}

/* =========================================================
   HISTORIQUE (bougies)
   ========================================================= */

function toTimestamp(value: string | number | undefined): UTCTimestamp | null {
  if (value === undefined || value === null) return null;

  let seconds: number;

  if (typeof value === 'number') {
    seconds = value > 1_000_000_000_000 ? Math.floor(value / 1000) : Math.floor(value);
  } else {
    const numeric = Number(value);

    if (value.trim() !== '' && Number.isFinite(numeric)) {
      seconds =
        numeric > 1_000_000_000_000 ? Math.floor(numeric / 1000) : Math.floor(numeric);
    } else {
      const parsed = Date.parse(value);
      if (!Number.isFinite(parsed)) return null;
      seconds = Math.floor(parsed / 1000);
    }
  }

  if (!Number.isFinite(seconds) || seconds <= 0) return null;

  return seconds as UTCTimestamp;
}

function normalizeCandle(raw: ApiCandle): Candle | null {
  const time = toTimestamp(raw.time ?? raw.timestamp ?? raw.t);

  const open = Number(raw.open ?? raw.o);
  const high = Number(raw.high ?? raw.h);
  const low = Number(raw.low ?? raw.l);
  const close = Number(raw.close ?? raw.c);
  const volume = Number(raw.volume ?? raw.v ?? 0);

  if (
    time === null ||
    ![open, high, low, close].every(Number.isFinite) ||
    open <= 0 ||
    high <= 0 ||
    low <= 0 ||
    close <= 0 ||
    high < low
  ) {
    return null;
  }

  return { time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = window.setTimeout(resolve, ms);

    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

async function fetchHistoryOnce(
  symbol: string,
  interval: Period,
  signal: AbortSignal,
): Promise<Candle[]> {
  const url =
    `/api/history?symbol=${encodeURIComponent(symbol)}` +
    `&interval=${encodeURIComponent(interval)}`;

  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });

  const text = await response.text();

  let payload: { candles?: ApiCandle[]; error?: string };

  try {
    payload = JSON.parse(text) as { candles?: ApiCandle[]; error?: string };
  } catch {
    throw new ApiError(
      'Le serveur API ne renvoie pas de JSON. Vérifie le serveur Node.',
      response.status >= 500,
      response.status,
    );
  }

  if (!response.ok || payload.error) {
    throw new ApiError(
      payload.error || `Erreur API : ${response.status}`,
      response.status === 429 || response.status >= 500,
      response.status,
    );
  }

  if (!Array.isArray(payload.candles)) {
    throw new ApiError('La réponse API ne contient pas de tableau de bougies.', false);
  }

  const candles = payload.candles
    .map(normalizeCandle)
    .filter((item): item is Candle => item !== null)
    .sort((a, b) => Number(a.time) - Number(b.time));

  if (!candles.length) {
    throw new ApiError(`Aucune bougie disponible pour ${symbol}.`, false);
  }

  return candles;
}

/** Nouvelle tentative avec attente croissante (429, 5xx, coupure réseau). */
async function fetchHistory(
  symbol: string,
  interval: Period,
  signal: AbortSignal,
): Promise<Candle[]> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetchHistoryOnce(symbol, interval, signal);
    } catch (error) {
      if (signal.aborted) throw error;

      const retryable =
        error instanceof ApiError ? error.retryable : error instanceof TypeError;

      if (!retryable) throw error;

      lastError = error;
      await sleep(700 * 2 ** attempt, signal);
    }
  }

  throw lastError;
}

const historyCache = new Map<string, { at: number; candles: Candle[] }>();

export async function fetchHistoryCached(
  symbol: string,
  interval: Period,
  signal: AbortSignal,
  maxAgeMs: number,
): Promise<Candle[]> {
  const key = `${symbol}|${interval}`;
  const cached = historyCache.get(key);

  if (cached && Date.now() - cached.at < maxAgeMs) return cached.candles;

  const candles = await fetchHistory(symbol, interval, signal);
  historyCache.set(key, { at: Date.now(), candles });

  return candles;
}

/* =========================================================
   COURS (lus depuis le cache du serveur : aucun appel Alpaca)
   ========================================================= */

export type ApiSnapshot = {
  price: number;
  time?: string | null;
  prevClose?: number | null;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
};

export type SnapshotsResult = {
  snapshots: Record<string, ApiSnapshot>;
  mode: 'delayed' | 'iex' | 'realtime' | 'hybrid';
  delayMinutes: number;
  indexFactors?: Record<string, { factor: number; exact: boolean; day: string | null }>;
};

export async function fetchSnapshots(
  symbols: string[],
  signal: AbortSignal,
): Promise<SnapshotsResult> {
  const response = await fetch(`/api/snapshots?symbols=${encodeURIComponent(symbols.join(','))}`, {
    signal,
    headers: { Accept: 'application/json' },
  });

  const payload = (await response.json()) as Partial<SnapshotsResult> & { error?: string };

  if (!response.ok || payload.error || !payload.snapshots) {
    throw new ApiError(payload.error || `Erreur API : ${response.status}`, true, response.status);
  }

  return {
    snapshots: payload.snapshots,
    mode: payload.mode ?? 'delayed',
    delayMinutes: payload.delayMinutes ?? 0,
    indexFactors: payload.indexFactors,
  };
}

/* =========================================================
   COMPTE : requêtes authentifiées par pseudo (+ PIN facultatif)
   ========================================================= */

export async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  session: Session | null,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (session) {
    headers['X-Pseudo'] = session.pseudo;
    if (session.pin) headers['X-Pin'] = session.pin;
  }

  const response = await fetch(path, {
    method,
    headers,
    signal,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();

  let payload: (T & { error?: string; pinRequired?: boolean }) | null;

  try {
    payload = JSON.parse(text) as T & { error?: string; pinRequired?: boolean };
  } catch {
    throw new ApiError(
      'Le serveur ne répond pas correctement. Vérifie qu’il est lancé.',
      response.status >= 500,
      response.status,
    );
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error || `Erreur serveur : ${response.status}`,
      response.status >= 500,
      response.status,
      Boolean(payload?.pinRequired),
    );
  }

  return payload as T;
}
