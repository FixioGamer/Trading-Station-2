import type { Candle } from './shared';

/* =========================================================
   SUPPORTS / RÉSISTANCES AUTOMATIQUES (v2)
   - pivots détectés à deux échelles (petits et grands pivots)
   - regroupement en zones (tolérance basée sur l'ATR)
   - les grands pivots comptent double : un seul gros sommet suffit
   - les niveaux retenus sont espacés (pas de doublons collés)
   - le calcul s'adapte à l'intervalle choisi (5 min, 1 h, jour…)
   ========================================================= */

export type LevelTf = 'month' | 'week' | 'day' | 'now';

export type AutoLevel = {
  price: number;
  type: 'SUPPORT' | 'RÉSISTANCE';
  touches: number;
  strength: number;
  tf?: LevelTf;
};

type Pivot = { price: number; index: number; weight: number };
type Cluster = { total: number; count: number; weight: number; lastIndex: number };

/**
 * Chaque intervalle a son profil : en 1 min on cherche des niveaux de
 * court terme (fenêtre courte, pivots serrés), en semaine / mois des
 * niveaux majeurs (longue fenêtre, grands pivots). Résultat : des
 * supports et résistances différents selon l'intervalle choisi.
 */
const PROFILES: Record<string, { window: number; scales: number[]; tol: number; far: number }> = {
  '2min': { window: 240, scales: [2, 5], tol: 0.45, far: 0.025 },
  '3min': { window: 250, scales: [3, 5], tol: 0.45, far: 0.03 },
  '20min': { window: 310, scales: [3, 7], tol: 0.55, far: 0.08 },
  '45min': { window: 340, scales: [4, 8], tol: 0.6, far: 0.1 },
  '3h': { window: 380, scales: [4, 10], tol: 0.65, far: 0.17 },
  '6h': { window: 400, scales: [5, 10], tol: 0.7, far: 0.25 },
  '12h': { window: 400, scales: [5, 10], tol: 0.75, far: 0.3 },
  '3month': { window: 160, scales: [3, 6], tol: 1.4, far: 1.2 },
  '1min': { window: 240, scales: [2, 5], tol: 0.45, far: 0.02 },
  '5min': { window: 260, scales: [3, 6], tol: 0.5, far: 0.04 },
  '10min': { window: 280, scales: [3, 7], tol: 0.5, far: 0.05 },
  '15min': { window: 300, scales: [3, 7], tol: 0.55, far: 0.07 },
  '30min': { window: 320, scales: [4, 8], tol: 0.55, far: 0.09 },
  '1h': { window: 360, scales: [4, 9], tol: 0.6, far: 0.12 },
  '2h': { window: 380, scales: [4, 10], tol: 0.65, far: 0.15 },
  '4h': { window: 400, scales: [5, 10], tol: 0.7, far: 0.2 },
  '1day': { window: 500, scales: [5, 12], tol: 0.8, far: 0.35 },
  '1week': { window: 400, scales: [4, 10], tol: 1, far: 0.6 },
  '1month': { window: 300, scales: [3, 8], tol: 1.2, far: 0.9 },
};

export function computeAutoLevels(bars: Candle[], maxPerSide = 3, interval = '1day'): AutoLevel[] {
  const profile = PROFILES[interval] ?? PROFILES['1day'];
  const data = bars.slice(-profile.window);
  const n = data.length;
  if (n < 30) return [];

  const last = data[n - 1].close;

  // ATR 14 (moyenne des vraies amplitudes) : sert à définir la largeur d'une zone.
  let sum = 0;
  let count = 0;
  for (let i = Math.max(1, n - 14); i < n; i++) {
    const bar = data[i];
    const prev = data[i - 1].close;
    sum += Math.max(bar.high - bar.low, Math.abs(bar.high - prev), Math.abs(bar.low - prev));
    count += 1;
  }
  const atr = count > 0 ? sum / count : last * 0.005;
  const tolerance = Math.max(atr * profile.tol, last * 0.0008);

  // Pivots : un plus haut (ou plus bas) qui domine k bougies de chaque côté.
  const scales = n >= 120 ? profile.scales : [Math.min(3, profile.scales[0])];
  const seen = new Set<string>();
  const pivots: Pivot[] = [];

  for (const k of scales) {
    const weight = k >= profile.scales[profile.scales.length - 1] - 1 && n >= 120 ? 2 : 1;

    for (let i = k; i < n - k; i++) {
      let isHigh = true;
      let isLow = true;

      for (let j = i - k; j <= i + k; j++) {
        if (j === i) continue;
        if (data[j].high > data[i].high) isHigh = false;
        if (data[j].low < data[i].low) isLow = false;
        if (!isHigh && !isLow) break;
      }

      if (isHigh && !seen.has(`h${i}`)) {
        seen.add(`h${i}`);
        pivots.push({ price: data[i].high, index: i, weight });
      }
      if (isLow && !seen.has(`l${i}`)) {
        seen.add(`l${i}`);
        pivots.push({ price: data[i].low, index: i, weight });
      }
    }
  }

  pivots.sort((a, b) => a.price - b.price);

  // Regroupement des pivots proches en zones.
  const clusters: Cluster[] = [];

  for (const pivot of pivots) {
    const current = clusters[clusters.length - 1];

    if (current && pivot.price - current.total / current.count <= tolerance) {
      current.total += pivot.price;
      current.count += 1;
      current.weight += pivot.weight;
      current.lastIndex = Math.max(current.lastIndex, pivot.index);
    } else {
      clusters.push({
        total: pivot.price,
        count: 1,
        weight: pivot.weight,
        lastIndex: pivot.index,
      });
    }
  }

  const levels: AutoLevel[] = [];

  for (const cluster of clusters) {
    if (cluster.weight < 2) continue;

    const price = cluster.total / cluster.count;

    if (Math.abs(price / last - 1) > profile.far) continue; // trop loin du cours
    if (Math.abs(price - last) < tolerance * 0.5) continue; // collé au cours actuel

    const recency = cluster.lastIndex / n;

    levels.push({
      price,
      type: price < last ? 'SUPPORT' : 'RÉSISTANCE',
      touches: cluster.count,
      strength: cluster.weight + 2 * recency * recency,
    });
  }

  // Sélection : les plus solides, en gardant un espacement minimal.
  const pick = (type: AutoLevel['type']) => {
    const sorted = levels
      .filter((level) => level.type === type)
      .sort((a, b) => b.strength - a.strength);

    const kept: AutoLevel[] = [];

    for (const level of sorted) {
      if (kept.some((other) => Math.abs(other.price - level.price) < tolerance * 2.5)) continue;
      kept.push(level);
      if (kept.length >= maxPerSide) break;
    }

    return kept;
  };

  return [...pick('SUPPORT'), ...pick('RÉSISTANCE')].sort((a, b) => b.price - a.price);
}
