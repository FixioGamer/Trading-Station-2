import type { Candle } from './shared';
import type { Period } from './intervals';

/* =========================================================
   SUPPORTS / RÉSISTANCES AUTOMATIQUES
   Méthode classique des plateformes : on repère les pivots
   (plus hauts / plus bas locaux), on regroupe ceux qui sont
   proches (zone de tolérance basée sur l'ATR), et on garde les
   zones les plus touchées et les plus récentes. Le calcul
   s'adapte tout seul à l'intervalle choisi (5 min, 1 h, jour…).
   ========================================================= */

export type AutoLevel = {
  price: number;
  type: 'SUPPORT' | 'RÉSISTANCE';
  touches: number;
  strength: number;
};

export function computeAutoLevels(bars: Candle[], maxPerSide = 3, period: Period = '1day'): AutoLevel[] {
  const lookback: Record<Period, number> = {
    '1min': 350,
    '5min': 350,
    '10min': 350,
    '15min': 350,
    '30min': 320,
    '1h': 300,
    '2h': 260,
    '4h': 220,
    '1day': 220,
    '1week': 104,
    '1month': 72,
  };
  const data = bars.slice(-lookback[period]);
  const n = data.length;
  if (n < 30) return [];

  const last = data[n - 1].close;

  // ATR 14 : sert à définir la largeur d'une zone.
  let sum = 0;
  let count = 0;
  for (let i = Math.max(1, n - 14); i < n; i++) {
    const bar = data[i];
    const prev = data[i - 1].close;
    sum += Math.max(bar.high - bar.low, Math.abs(bar.high - prev), Math.abs(bar.low - prev));
    count += 1;
  }
  const atr = count > 0 ? sum / count : last * 0.005;
  const tolerance = Math.max(atr * 0.6, last * 0.0015);

  // Pivots : un plus haut (ou plus bas) qui domine k bougies de chaque côté.
  const k = n >= 120 ? 5 : 3;
  const pivots: { price: number; index: number }[] = [];

  for (let i = k; i < n - k; i++) {
    let isHigh = true;
    let isLow = true;

    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (data[j].high > data[i].high) isHigh = false;
      if (data[j].low < data[i].low) isLow = false;
      if (!isHigh && !isLow) break;
    }

    if (isHigh) pivots.push({ price: data[i].high, index: i });
    if (isLow) pivots.push({ price: data[i].low, index: i });
  }

  pivots.sort((a, b) => a.price - b.price);

  // Regroupement des pivots proches en zones.
  const clusters: { total: number; count: number; lastIndex: number }[] = [];

  for (const pivot of pivots) {
    const current = clusters[clusters.length - 1];

    if (current && pivot.price - current.total / current.count <= tolerance) {
      current.total += pivot.price;
      current.count += 1;
      current.lastIndex = Math.max(current.lastIndex, pivot.index);
    } else {
      clusters.push({ total: pivot.price, count: 1, lastIndex: pivot.index });
    }
  }

  const levels: AutoLevel[] = [];

  for (const cluster of clusters) {
    if (cluster.count < 2) continue;

    const price = cluster.total / cluster.count;

    if (Math.abs(price / last - 1) > 0.3) continue; // trop loin du cours
    if (Math.abs(price - last) < tolerance * 0.5) continue; // collé au cours actuel

    levels.push({
      price,
      type: price < last ? 'SUPPORT' : 'RÉSISTANCE',
      touches: cluster.count,
      strength: cluster.count + 1.5 * (cluster.lastIndex / n),
    });
  }

  const pick = (type: AutoLevel['type']) =>
    levels
      .filter((level) => level.type === type)
      .sort((a, b) => b.strength - a.strength)
      .slice(0, maxPerSide);

  return [...pick('SUPPORT'), ...pick('RÉSISTANCE')].sort((a, b) => b.price - a.price);
}
