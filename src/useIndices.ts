import { useEffect, useState } from 'react';

export type IndexQuote = {
  symbol: string;
  name: string;
  group: 'us' | 'futures' | 'eu' | 'asia' | 'macro' | 'fr';
  etf: string | null;
  price: number;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  currency: string;
  unit: string | null;
  digits: number;
  source: string;
  at: number;
  delayed: boolean;
  stale?: boolean;
};

export type IndicesState = { items: IndexQuote[]; bySymbol: Record<string, IndexQuote>; updatedAt: number; ok: boolean };

/** Niveaux officiels des indices (S&P 500 ≈ 6 000 points, Nasdaq 100, CAC 40…), rafraîchis toutes les 15 s. */
export function useIndices(): IndicesState {
  const [state, setState] = useState<IndicesState>({ items: [], bySymbol: {}, updatedAt: 0, ok: false });

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    const tick = async () => {
      try {
        const response = await fetch('/api/indices', { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { items: IndexQuote[]; updatedAt: number };
        const bySymbol: Record<string, IndexQuote> = {};
        for (const item of body.items) bySymbol[item.symbol] = item;
        if (!controller.signal.aborted) setState({ items: body.items, bySymbol, updatedAt: body.updatedAt, ok: true });
      } catch {
        // le serveur n'a pas encore indices.mjs : on garde l'ancien affichage
      }
      if (!controller.signal.aborted) timer = window.setTimeout(tick, document.hidden ? 45_000 : 15_000);
    };

    void tick();
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  return state;
}

export const formatLevel = (q: IndexQuote): string =>
  `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: q.digits, maximumFractionDigits: q.digits }).format(q.price)}${
    q.group === 'fr' ? ' €' : q.unit === '%' ? ' %' : ''
  }`;
