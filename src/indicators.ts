/* =========================================================
   INDICATEURS TECHNIQUES
   Aucune dépendance : chaque calcul renvoie, pour chaque série,
   un tableau aligné sur les bougies (NaN = pas de valeur).
   ========================================================= */

export type Bar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type Placement = 'overlay' | 'pane';

export type SeriesSpec = {
  key: string;
  label: string;
  color: string;
  kind?: 'line' | 'histogram';
  width?: 1 | 2 | 3 | 4;
  dashed?: boolean;
  /** Points isolés au lieu d'une ligne (Parabolic SAR). */
  dots?: boolean;
  /** Histogramme : couleur des valeurs négatives (la couleur de base sert aux positives). */
  negColor?: string;
};

export type IndicatorDef = {
  id: string;
  name: string;
  group: string;
  description: string;
  placement: Placement;
  series: SeriesSpec[];
  /** Lignes horizontales de référence (sous-graphiques). */
  levels?: number[];
  /** Échelle fixe (oscillateurs bornés). */
  range?: [number, number];
  compute: (bars: Bar[]) => Record<string, number[]>;
};

/* ---------- outils de calcul ---------- */

const fin = Number.isFinite;
const nan = (n: number) => new Array<number>(n).fill(Number.NaN);

function sma(src: number[], p: number): number[] {
  const out = nan(src.length);
  for (let i = p - 1; i < src.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!fin(src[j])) {
        ok = false;
        break;
      }
      sum += src[j];
    }
    if (ok) out[i] = sum / p;
  }
  return out;
}

/** Lissage récursif amorcé par une moyenne simple (EMA : alpha = 2/(p+1), Wilder : 1/p). */
function smooth(src: number[], p: number, alpha: number): number[] {
  const out = nan(src.length);
  const start = src.findIndex(fin);
  if (start < 0 || start + p > src.length) return out;

  let prev = 0;
  for (let i = start; i < start + p; i++) prev += src[i];
  prev /= p;
  out[start + p - 1] = prev;

  for (let i = start + p; i < src.length; i++) {
    if (fin(src[i])) prev += alpha * (src[i] - prev);
    out[i] = prev;
  }
  return out;
}

const ema = (src: number[], p: number) => smooth(src, p, 2 / (p + 1));
const wilder = (src: number[], p: number) => smooth(src, p, 1 / p);

function wma(src: number[], p: number): number[] {
  const out = nan(src.length);
  const div = (p * (p + 1)) / 2;
  for (let i = p - 1; i < src.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - p + 1 + j];
      if (!fin(v)) {
        ok = false;
        break;
      }
      sum += v * (j + 1);
    }
    if (ok) out[i] = sum / div;
  }
  return out;
}

function rollingSum(src: number[], p: number): number[] {
  const out = nan(src.length);
  for (let i = p - 1; i < src.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!fin(src[j])) {
        ok = false;
        break;
      }
      sum += src[j];
    }
    if (ok) out[i] = sum;
  }
  return out;
}

function stdev(src: number[], p: number): number[] {
  const mean = sma(src, p);
  const out = nan(src.length);
  for (let i = p - 1; i < src.length; i++) {
    if (!fin(mean[i])) continue;
    let sq = 0;
    for (let j = i - p + 1; j <= i; j++) sq += (src[j] - mean[i]) ** 2;
    out[i] = Math.sqrt(sq / p);
  }
  return out;
}

function highest(src: number[], p: number): number[] {
  const out = nan(src.length);
  for (let i = p - 1; i < src.length; i++) {
    let best = -Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!fin(src[j])) {
        ok = false;
        break;
      }
      if (src[j] > best) best = src[j];
    }
    if (ok) out[i] = best;
  }
  return out;
}

function lowest(src: number[], p: number): number[] {
  const out = nan(src.length);
  for (let i = p - 1; i < src.length; i++) {
    let best = Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!fin(src[j])) {
        ok = false;
        break;
      }
      if (src[j] < best) best = src[j];
    }
    if (ok) out[i] = best;
  }
  return out;
}

const map2 = (a: number[], b: number[], f: (x: number, y: number) => number) =>
  a.map((x, i) => (fin(x) && fin(b[i]) ? f(x, b[i]) : Number.NaN));

const shift = (src: number[], k: number) => src.map((_, i) => (i - k >= 0 ? src[i - k] : Number.NaN));

const closes = (b: Bar[]) => b.map((x) => x.close);
const highs = (b: Bar[]) => b.map((x) => x.high);
const lows = (b: Bar[]) => b.map((x) => x.low);
const vols = (b: Bar[]) => b.map((x) => x.volume);
const typical = (b: Bar[]) => b.map((x) => (x.high + x.low + x.close) / 3);
const median = (b: Bar[]) => b.map((x) => (x.high + x.low) / 2);

function trueRange(b: Bar[]): number[] {
  return b.map((x, i) => {
    if (i === 0) return x.high - x.low;
    const pc = b[i - 1].close;
    return Math.max(x.high - x.low, Math.abs(x.high - pc), Math.abs(x.low - pc));
  });
}

function rsiOf(src: number[], p: number): number[] {
  const gain = nan(src.length);
  const loss = nan(src.length);
  for (let i = 1; i < src.length; i++) {
    const d = src[i] - src[i - 1];
    gain[i] = Math.max(d, 0);
    loss[i] = Math.max(-d, 0);
  }
  const g = wilder(gain, p);
  const l = wilder(loss, p);
  return g.map((x, i) => {
    if (!fin(x) || !fin(l[i])) return Number.NaN;
    if (x === 0 && l[i] === 0) return 50;
    if (l[i] === 0) return 100;
    return 100 - 100 / (1 + x / l[i]);
  });
}

const sessionKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });

/* =========================================================
   CATALOGUE
   ========================================================= */

const CORE: IndicatorDef[] = [
  /* ---------------- Sur le graphique : tendance ---------------- */
  {
    id: 'ema50',
    name: 'EMA 50',
    group: 'Tendance',
    description: 'Moyenne mobile exponentielle sur 50 bougies.',
    placement: 'overlay',
    series: [{ key: 'v', label: 'EMA 50', color: '#ffb86b', width: 2 }],
    compute: (b) => ({ v: ema(closes(b), 50) }),
  },
  {
    id: 'wma20',
    name: 'WMA 20',
    group: 'Tendance',
    description: 'Moyenne mobile pondérée : les bougies récentes pèsent plus.',
    placement: 'overlay',
    series: [{ key: 'v', label: 'WMA 20', color: '#9be15d', width: 2 }],
    compute: (b) => ({ v: wma(closes(b), 20) }),
  },
  {
    id: 'hma20',
    name: 'Hull MA 20',
    group: 'Tendance',
    description: 'Moyenne de Hull : très réactive, peu de retard.',
    placement: 'overlay',
    series: [{ key: 'v', label: 'HMA 20', color: '#ff7ad9', width: 2 }],
    compute: (b) => {
      const c = closes(b);
      const diff = map2(wma(c, 10), wma(c, 20), (half, full) => 2 * half - full);
      return { v: wma(diff, 4) };
    },
  },
  {
    id: 'dema20',
    name: 'DEMA 20',
    group: 'Tendance',
    description: 'Double EMA : réduit le retard d’une EMA classique.',
    placement: 'overlay',
    series: [{ key: 'v', label: 'DEMA 20', color: '#6ee7b7', width: 2 }],
    compute: (b) => {
      const e1 = ema(closes(b), 20);
      return { v: map2(e1, ema(e1, 20), (a, c) => 2 * a - c) };
    },
  },
  {
    id: 'vwma20',
    name: 'VWMA 20',
    group: 'Tendance',
    description: 'Moyenne mobile pondérée par les volumes.',
    placement: 'overlay',
    series: [{ key: 'v', label: 'VWMA 20', color: '#7dd3fc', width: 2 }],
    compute: (b) => {
      const pv = rollingSum(b.map((x) => x.close * x.volume), 20);
      const v = rollingSum(vols(b), 20);
      return { v: map2(pv, v, (a, c) => (c > 0 ? a / c : Number.NaN)) };
    },
  },
  {
    id: 'linreg',
    name: 'Régression linéaire 20',
    group: 'Tendance',
    description: 'Droite de régression des 20 dernières clôtures (valeur finale).',
    placement: 'overlay',
    series: [{ key: 'v', label: 'LinReg', color: '#fda4af', width: 2 }],
    compute: (b) => {
      const p = 20;
      const c = closes(b);
      const out = nan(c.length);
      const sx = (p * (p - 1)) / 2;
      const sxx = ((p - 1) * p * (2 * p - 1)) / 6;
      for (let i = p - 1; i < c.length; i++) {
        let sy = 0;
        let sxy = 0;
        for (let j = 0; j < p; j++) {
          const y = c[i - p + 1 + j];
          sy += y;
          sxy += j * y;
        }
        const slope = (p * sxy - sx * sy) / (p * sxx - sx * sx);
        out[i] = (sy - slope * sx) / p + slope * (p - 1);
      }
      return { v: out };
    },
  },
  {
    id: 'supertrend',
    name: 'Supertrend (10, 3)',
    group: 'Tendance',
    description: 'Ligne de tendance basée sur l’ATR : verte en hausse, rouge en baisse.',
    placement: 'overlay',
    series: [
      { key: 'up', label: 'Supertrend haussier', color: '#2ebd85', width: 2 },
      { key: 'down', label: 'Supertrend baissier', color: '#f6465d', width: 2 },
    ],
    compute: (b) => {
      const atr = wilder(trueRange(b), 10);
      const up = nan(b.length);
      const down = nan(b.length);
      let fu = Number.NaN;
      let fl = Number.NaN;
      let dir = 1;

      for (let i = 0; i < b.length; i++) {
        if (!fin(atr[i])) continue;
        const mid = (b[i].high + b[i].low) / 2;
        const bu = mid + 3 * atr[i];
        const bl = mid - 3 * atr[i];

        if (!fin(fu)) {
          fu = bu;
          fl = bl;
          dir = b[i].close >= mid ? 1 : -1;
        } else {
          const pc = b[i - 1].close;
          fu = bu < fu || pc > fu ? bu : fu;
          fl = bl > fl || pc < fl ? bl : fl;
          if (dir === 1 && b[i].close < fl) dir = -1;
          else if (dir === -1 && b[i].close > fu) dir = 1;
        }

        if (dir === 1) up[i] = fl;
        else down[i] = fu;
      }
      return { up, down };
    },
  },
  {
    id: 'psar',
    name: 'Parabolic SAR',
    group: 'Tendance',
    description: 'Points sous le prix en hausse, au-dessus en baisse (0,02 / 0,2).',
    placement: 'overlay',
    series: [
      { key: 'bull', label: 'SAR haussier', color: '#2ebd85', dots: true },
      { key: 'bear', label: 'SAR baissier', color: '#f6465d', dots: true },
    ],
    compute: (b) => {
      const bull = nan(b.length);
      const bear = nan(b.length);
      if (b.length < 3) return { bull, bear };

      const step = 0.02;
      const max = 0.2;
      let up = b[1].close >= b[0].close;
      let sar = up ? b[0].low : b[0].high;
      let ep = up ? b[0].high : b[0].low;
      let af = step;

      for (let i = 1; i < b.length; i++) {
        sar += af * (ep - sar);
        const l2 = i > 1 ? b[i - 2].low : b[i - 1].low;
        const h2 = i > 1 ? b[i - 2].high : b[i - 1].high;

        if (up) {
          sar = Math.min(sar, b[i - 1].low, l2);
          if (b[i].low < sar) {
            up = false;
            sar = ep;
            ep = b[i].low;
            af = step;
          } else if (b[i].high > ep) {
            ep = b[i].high;
            af = Math.min(af + step, max);
          }
        } else {
          sar = Math.max(sar, b[i - 1].high, h2);
          if (b[i].high > sar) {
            up = true;
            sar = ep;
            ep = b[i].high;
            af = step;
          } else if (b[i].low < ep) {
            ep = b[i].low;
            af = Math.min(af + step, max);
          }
        }

        if (up) bull[i] = sar;
        else bear[i] = sar;
      }
      return { bull, bear };
    },
  },
  {
    id: 'vwap',
    name: 'VWAP',
    group: 'Volume',
    description: 'Prix moyen pondéré par les volumes (remis à zéro à chaque séance en intraday, 20 bougies sinon).',
    placement: 'overlay',
    series: [{ key: 'v', label: 'VWAP', color: '#facc15', width: 2 }],
    compute: (b) => {
      const out = nan(b.length);
      const gap = b.length > 1 ? b[1].time - b[0].time : 86400;
      const intraday = gap < 86400;
      const tp = typical(b);

      if (intraday) {
        let day = '';
        let pv = 0;
        let v = 0;
        for (let i = 0; i < b.length; i++) {
          const key = sessionKey.format(new Date(b[i].time * 1000));
          if (key !== day) {
            day = key;
            pv = 0;
            v = 0;
          }
          pv += tp[i] * b[i].volume;
          v += b[i].volume;
          if (v > 0) out[i] = pv / v;
        }
        return { v: out };
      }

      const pv = rollingSum(tp.map((x, i) => x * b[i].volume), 20);
      const v = rollingSum(vols(b), 20);
      return { v: map2(pv, v, (a, c) => (c > 0 ? a / c : Number.NaN)) };
    },
  },
  {
    id: 'ichimoku',
    name: 'Ichimoku (9, 26, 52)',
    group: 'Tendance',
    description: 'Tenkan, Kijun et nuage (Senkou A/B décalés de 26 bougies vers l’avant).',
    placement: 'overlay',
    series: [
      { key: 'tenkan', label: 'Tenkan', color: '#38bdf8' },
      { key: 'kijun', label: 'Kijun', color: '#f43f5e' },
      { key: 'spanA', label: 'Senkou A', color: '#4ade80' },
      { key: 'spanB', label: 'Senkou B', color: '#fb923c' },
    ],
    compute: (b) => {
      const h = highs(b);
      const l = lows(b);
      const mid = (p: number) => map2(highest(h, p), lowest(l, p), (x, y) => (x + y) / 2);
      const tenkan = mid(9);
      const kijun = mid(26);
      return {
        tenkan,
        kijun,
        spanA: shift(map2(tenkan, kijun, (x, y) => (x + y) / 2), 26),
        spanB: shift(mid(52), 26),
      };
    },
  },

  /* ---------------- Sur le graphique : canaux et volatilité ---------------- */
  {
    id: 'keltner',
    name: 'Canal de Keltner (20, 10, 2)',
    group: 'Volatilité',
    description: 'EMA 20 entourée de 2 × ATR 10.',
    placement: 'overlay',
    series: [
      { key: 'upper', label: 'Keltner haut', color: '#a78bfa' },
      { key: 'middle', label: 'Keltner milieu', color: '#8b7fc7', dashed: true },
      { key: 'lower', label: 'Keltner bas', color: '#a78bfa' },
    ],
    compute: (b) => {
      const middle = ema(closes(b), 20);
      const atr = wilder(trueRange(b), 10);
      return {
        upper: map2(middle, atr, (m, a) => m + 2 * a),
        middle,
        lower: map2(middle, atr, (m, a) => m - 2 * a),
      };
    },
  },
  {
    id: 'donchian',
    name: 'Canal de Donchian 20',
    group: 'Volatilité',
    description: 'Plus haut et plus bas des 20 dernières bougies.',
    placement: 'overlay',
    series: [
      { key: 'upper', label: 'Donchian haut', color: '#22d3ee' },
      { key: 'middle', label: 'Donchian milieu', color: '#4aa3b5', dashed: true },
      { key: 'lower', label: 'Donchian bas', color: '#22d3ee' },
    ],
    compute: (b) => {
      const upper = highest(highs(b), 20);
      const lower = lowest(lows(b), 20);
      return { upper, middle: map2(upper, lower, (x, y) => (x + y) / 2), lower };
    },
  },
  {
    id: 'envelope',
    name: 'Enveloppes MM 20 (±2,5 %)',
    group: 'Volatilité',
    description: 'Bandes à ±2,5 % autour de la moyenne mobile 20.',
    placement: 'overlay',
    series: [
      { key: 'upper', label: 'Enveloppe haute', color: '#94a3b8', dashed: true },
      { key: 'lower', label: 'Enveloppe basse', color: '#94a3b8', dashed: true },
    ],
    compute: (b) => {
      const m = sma(closes(b), 20);
      return { upper: m.map((x) => x * 1.025), lower: m.map((x) => x * 0.975) };
    },
  },

  /* ---------------- Sous-graphiques : momentum ---------------- */
  {
    id: 'stoch',
    name: 'Stochastique (14, 3, 3)',
    group: 'Momentum',
    description: 'Position de la clôture dans la fourchette récente. Surachat > 80, survente < 20.',
    placement: 'pane',
    range: [0, 100],
    levels: [20, 80],
    series: [
      { key: 'k', label: '%K', color: '#5eb0f0', width: 2 },
      { key: 'd', label: '%D', color: '#f0c35a', width: 2 },
    ],
    compute: (b) => {
      const hh = highest(highs(b), 14);
      const ll = lowest(lows(b), 14);
      const raw = b.map((x, i) =>
        fin(hh[i]) && fin(ll[i]) ? (hh[i] === ll[i] ? 50 : ((x.close - ll[i]) / (hh[i] - ll[i])) * 100) : Number.NaN,
      );
      const k = sma(raw, 3);
      return { k, d: sma(k, 3) };
    },
  },
  {
    id: 'stochrsi',
    name: 'Stochastique RSI (14, 14, 3, 3)',
    group: 'Momentum',
    description: 'Stochastique appliqué au RSI : plus nerveux que le RSI seul.',
    placement: 'pane',
    range: [0, 100],
    levels: [20, 80],
    series: [
      { key: 'k', label: '%K', color: '#5eb0f0', width: 2 },
      { key: 'd', label: '%D', color: '#f0c35a', width: 2 },
    ],
    compute: (b) => {
      const rsi = rsiOf(closes(b), 14);
      const hh = highest(rsi, 14);
      const ll = lowest(rsi, 14);
      const raw = rsi.map((x, i) =>
        fin(x) && fin(hh[i]) && fin(ll[i]) ? (hh[i] === ll[i] ? 50 : ((x - ll[i]) / (hh[i] - ll[i])) * 100) : Number.NaN,
      );
      const k = sma(raw, 3);
      return { k, d: sma(k, 3) };
    },
  },
  {
    id: 'cci',
    name: 'CCI 20',
    group: 'Momentum',
    description: 'Écart du prix typique à sa moyenne. Extrêmes au-delà de ±100.',
    placement: 'pane',
    levels: [-100, 0, 100],
    series: [{ key: 'v', label: 'CCI', color: '#c4b5fd', width: 2 }],
    compute: (b) => {
      const p = 20;
      const tp = typical(b);
      const mean = sma(tp, p);
      const out = nan(b.length);
      for (let i = p - 1; i < b.length; i++) {
        if (!fin(mean[i])) continue;
        let dev = 0;
        for (let j = i - p + 1; j <= i; j++) dev += Math.abs(tp[j] - mean[i]);
        dev /= p;
        out[i] = dev === 0 ? 0 : (tp[i] - mean[i]) / (0.015 * dev);
      }
      return { v: out };
    },
  },
  {
    id: 'willr',
    name: 'Williams %R 14',
    group: 'Momentum',
    description: 'Oscillateur de -100 à 0. Surachat > -20, survente < -80.',
    placement: 'pane',
    range: [-100, 0],
    levels: [-80, -20],
    series: [{ key: 'v', label: '%R', color: '#fb7185', width: 2 }],
    compute: (b) => {
      const hh = highest(highs(b), 14);
      const ll = lowest(lows(b), 14);
      return {
        v: b.map((x, i) =>
          fin(hh[i]) && fin(ll[i]) ? (hh[i] === ll[i] ? -50 : ((hh[i] - x.close) / (hh[i] - ll[i])) * -100) : Number.NaN,
        ),
      };
    },
  },
  {
    id: 'roc',
    name: 'ROC 12',
    group: 'Momentum',
    description: 'Variation en % de la clôture par rapport à 12 bougies plus tôt.',
    placement: 'pane',
    levels: [0],
    series: [{ key: 'v', label: 'ROC', color: '#34d399', width: 2 }],
    compute: (b) => ({
      v: b.map((x, i) => (i >= 12 && b[i - 12].close !== 0 ? (x.close / b[i - 12].close - 1) * 100 : Number.NaN)),
    }),
  },
  {
    id: 'mom',
    name: 'Momentum 10',
    group: 'Momentum',
    description: 'Différence entre la clôture et celle d’il y a 10 bougies.',
    placement: 'pane',
    levels: [0],
    series: [{ key: 'v', label: 'MOM', color: '#fbbf24', width: 2 }],
    compute: (b) => ({ v: b.map((x, i) => (i >= 10 ? x.close - b[i - 10].close : Number.NaN)) }),
  },
  {
    id: 'ao',
    name: 'Awesome Oscillator',
    group: 'Momentum',
    description: 'MM5 − MM34 du prix médian, en histogramme.',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'v', label: 'AO', color: 'rgba(46,189,133,0.7)', negColor: 'rgba(246,70,93,0.7)', kind: 'histogram' },
    ],
    compute: (b) => {
      const m = median(b);
      return { v: map2(sma(m, 5), sma(m, 34), (x, y) => x - y) };
    },
  },
  {
    id: 'uo',
    name: 'Ultimate Oscillator (7, 14, 28)',
    group: 'Momentum',
    description: 'Combine trois horizons de pression acheteuse.',
    placement: 'pane',
    range: [0, 100],
    levels: [30, 70],
    series: [{ key: 'v', label: 'UO', color: '#f9a8d4', width: 2 }],
    compute: (b) => {
      const bp = b.map((x, i) => (i === 0 ? Number.NaN : x.close - Math.min(x.low, b[i - 1].close)));
      const tr = b.map((x, i) =>
        i === 0 ? Number.NaN : Math.max(x.high, b[i - 1].close) - Math.min(x.low, b[i - 1].close),
      );
      const avg = (p: number) => map2(rollingSum(bp, p), rollingSum(tr, p), (x, y) => (y === 0 ? 0 : x / y));
      const a7 = avg(7);
      const a14 = avg(14);
      const a28 = avg(28);
      return {
        v: a7.map((x, i) =>
          fin(x) && fin(a14[i]) && fin(a28[i]) ? (100 * (4 * x + 2 * a14[i] + a28[i])) / 7 : Number.NaN,
        ),
      };
    },
  },
  {
    id: 'trix',
    name: 'TRIX 15',
    group: 'Momentum',
    description: 'Variation en % d’une triple EMA : filtre le bruit.',
    placement: 'pane',
    levels: [0],
    series: [{ key: 'v', label: 'TRIX', color: '#67e8f9', width: 2 }],
    compute: (b) => {
      const e3 = ema(ema(ema(closes(b), 15), 15), 15);
      return { v: e3.map((x, i) => (i > 0 && fin(x) && fin(e3[i - 1]) && e3[i - 1] !== 0 ? (x / e3[i - 1] - 1) * 100 : Number.NaN)) };
    },
  },
  {
    id: 'dpo',
    name: 'DPO 20',
    group: 'Momentum',
    description: 'Oscillateur sans tendance : met en évidence les cycles.',
    placement: 'pane',
    levels: [0],
    series: [{ key: 'v', label: 'DPO', color: '#a3e635', width: 2 }],
    compute: (b) => {
      const p = 20;
      const m = sma(closes(b), p);
      const back = Math.floor(p / 2) + 1;
      return { v: b.map((_, i) => (i - back >= 0 && fin(m[i]) ? b[i - back].close - m[i] : Number.NaN)) };
    },
  },

  /* ---------------- Sous-graphiques : tendance ---------------- */
  {
    id: 'adx',
    name: 'ADX 14 (+DI / −DI)',
    group: 'Tendance',
    description: 'Force de la tendance (ADX > 25 = tendance marquée) et direction (+DI / −DI).',
    placement: 'pane',
    range: [0, 100],
    levels: [25],
    series: [
      { key: 'adx', label: 'ADX', color: '#f8fafc', width: 2 },
      { key: 'plus', label: '+DI', color: '#2ebd85' },
      { key: 'minus', label: '−DI', color: '#f6465d' },
    ],
    compute: (b) => {
      const n = b.length;
      const plusDM = nan(n);
      const minusDM = nan(n);
      for (let i = 1; i < n; i++) {
        const up = b[i].high - b[i - 1].high;
        const down = b[i - 1].low - b[i].low;
        plusDM[i] = up > down && up > 0 ? up : 0;
        minusDM[i] = down > up && down > 0 ? down : 0;
      }
      const tr = trueRange(b);
      tr[0] = Number.NaN;
      const atr = wilder(tr, 14);
      const plus = map2(wilder(plusDM, 14), atr, (x, a) => (a === 0 ? 0 : (100 * x) / a));
      const minus = map2(wilder(minusDM, 14), atr, (x, a) => (a === 0 ? 0 : (100 * x) / a));
      const dx = map2(plus, minus, (p, m) => (p + m === 0 ? 0 : (100 * Math.abs(p - m)) / (p + m)));
      return { adx: wilder(dx, 14), plus, minus };
    },
  },
  {
    id: 'aroon',
    name: 'Aroon 25',
    group: 'Tendance',
    description: 'Ancienneté du plus haut et du plus bas récents.',
    placement: 'pane',
    range: [0, 100],
    levels: [50],
    series: [
      { key: 'up', label: 'Aroon haut', color: '#2ebd85', width: 2 },
      { key: 'down', label: 'Aroon bas', color: '#f6465d', width: 2 },
    ],
    compute: (b) => {
      const p = 25;
      const up = nan(b.length);
      const down = nan(b.length);
      for (let i = p; i < b.length; i++) {
        let hi = i - p;
        let lo = i - p;
        for (let j = i - p; j <= i; j++) {
          if (b[j].high >= b[hi].high) hi = j;
          if (b[j].low <= b[lo].low) lo = j;
        }
        up[i] = (100 * (p - (i - hi))) / p;
        down[i] = (100 * (p - (i - lo))) / p;
      }
      return { up, down };
    },
  },
  {
    id: 'chop',
    name: 'Choppiness Index 14',
    group: 'Tendance',
    description: 'Mesure si le marché est en tendance (< 38) ou sans direction (> 62).',
    placement: 'pane',
    range: [0, 100],
    levels: [38.2, 61.8],
    series: [{ key: 'v', label: 'CHOP', color: '#fcd34d', width: 2 }],
    compute: (b) => {
      const p = 14;
      const sumTR = rollingSum(trueRange(b), p);
      const hh = highest(highs(b), p);
      const ll = lowest(lows(b), p);
      return {
        v: b.map((_, i) =>
          fin(sumTR[i]) && fin(hh[i]) && fin(ll[i]) && hh[i] > ll[i]
            ? (100 * Math.log10(sumTR[i] / (hh[i] - ll[i]))) / Math.log10(p)
            : Number.NaN,
        ),
      };
    },
  },

  /* ---------------- Sous-graphiques : volatilité ---------------- */
  {
    id: 'atr',
    name: 'ATR 14',
    group: 'Volatilité',
    description: 'Amplitude moyenne des bougies (lissage de Wilder), en dollars.',
    placement: 'pane',
    series: [{ key: 'v', label: 'ATR', color: '#fdba74', width: 2 }],
    compute: (b) => ({ v: wilder(trueRange(b), 14) }),
  },
  {
    id: 'bbpct',
    name: 'Bollinger %B (20, 2)',
    group: 'Volatilité',
    description: 'Position du prix dans les bandes de Bollinger (0 = bande basse, 1 = haute).',
    placement: 'pane',
    levels: [0, 0.5, 1],
    series: [{ key: 'v', label: '%B', color: '#93c5fd', width: 2 }],
    compute: (b) => {
      const c = closes(b);
      const m = sma(c, 20);
      const s = stdev(c, 20);
      return { v: c.map((x, i) => (fin(m[i]) && s[i] > 0 ? (x - (m[i] - 2 * s[i])) / (4 * s[i]) : Number.NaN)) };
    },
  },
  {
    id: 'hv20',
    name: 'Volatilité historique 20',
    group: 'Volatilité',
    description: 'Écart-type des rendements sur 20 bougies, en % par bougie.',
    placement: 'pane',
    series: [{ key: 'v', label: 'Vol. %', color: '#e879f9', width: 2 }],
    compute: (b) => {
      const ret = b.map((x, i) => (i > 0 && b[i - 1].close > 0 ? Math.log(x.close / b[i - 1].close) : Number.NaN));
      return { v: stdev(ret, 20).map((x) => x * 100) };
    },
  },

  /* ---------------- Sous-graphiques : volume ---------------- */
  {
    id: 'mfi',
    name: 'MFI 14',
    group: 'Volume',
    description: 'RSI pondéré par les volumes. Surachat > 80, survente < 20.',
    placement: 'pane',
    range: [0, 100],
    levels: [20, 80],
    series: [{ key: 'v', label: 'MFI', color: '#5eead4', width: 2 }],
    compute: (b) => {
      const tp = typical(b);
      const flow = tp.map((x, i) => x * b[i].volume);
      const pos = flow.map((x, i) => (i > 0 && tp[i] > tp[i - 1] ? x : i > 0 ? 0 : Number.NaN));
      const neg = flow.map((x, i) => (i > 0 && tp[i] < tp[i - 1] ? x : i > 0 ? 0 : Number.NaN));
      return {
        v: map2(rollingSum(pos, 14), rollingSum(neg, 14), (p, n) => (n === 0 ? (p === 0 ? 50 : 100) : 100 - 100 / (1 + p / n))),
      };
    },
  },
  {
    id: 'obv',
    name: 'OBV',
    group: 'Volume',
    description: 'Volume cumulé : ajouté si la clôture monte, retranché si elle baisse.',
    placement: 'pane',
    series: [{ key: 'v', label: 'OBV', color: '#60a5fa', width: 2 }],
    compute: (b) => {
      let total = 0;
      return {
        v: b.map((x, i) => {
          if (i > 0) total += x.close > b[i - 1].close ? x.volume : x.close < b[i - 1].close ? -x.volume : 0;
          return total;
        }),
      };
    },
  },
  {
    id: 'cmf',
    name: 'Chaikin Money Flow 20',
    group: 'Volume',
    description: 'Pression acheteuse ou vendeuse pondérée par les volumes.',
    placement: 'pane',
    levels: [0],
    series: [{ key: 'v', label: 'CMF', color: '#86efac', width: 2 }],
    compute: (b) => {
      const mfv = b.map((x) => (x.high === x.low ? 0 : (((x.close - x.low) - (x.high - x.close)) / (x.high - x.low)) * x.volume));
      return { v: map2(rollingSum(mfv, 20), rollingSum(vols(b), 20), (a, v) => (v === 0 ? 0 : a / v)) };
    },
  },
  {
    id: 'adl',
    name: 'Accumulation / Distribution',
    group: 'Volume',
    description: 'Cumul du flux de volume selon la position de la clôture dans la bougie.',
    placement: 'pane',
    series: [{ key: 'v', label: 'A/D', color: '#fca5a5', width: 2 }],
    compute: (b) => {
      let total = 0;
      return {
        v: b.map((x) => {
          if (x.high !== x.low) total += (((x.close - x.low) - (x.high - x.close)) / (x.high - x.low)) * x.volume;
          return total;
        }),
      };
    },
  },
  {
    id: 'force',
    name: 'Force Index 13',
    group: 'Volume',
    description: 'EMA 13 de (variation du prix × volume), en histogramme.',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'v', label: 'Force', color: 'rgba(46,189,133,0.7)', negColor: 'rgba(246,70,93,0.7)', kind: 'histogram' },
    ],
    compute: (b) => {
      const raw = b.map((x, i) => (i > 0 ? (x.close - b[i - 1].close) * x.volume : Number.NaN));
      return { v: ema(raw, 13) };
    },
  },
];

/* =========================================================
   CATALOGUE ÉTENDU
   ========================================================= */

const roc = (src: number[], p: number) =>
  src.map((x, i) => (i >= p && fin(src[i - p]) && src[i - p] !== 0 ? (x / src[i - p] - 1) * 100 : Number.NaN));
const diffs = (src: number[]) => src.map((x, i) => (i > 0 ? x - src[i - 1] : Number.NaN));
const sub = (a: number[], b: number[]) => map2(a, b, (x, y) => x - y);
const add = (a: number[], b: number[]) => map2(a, b, (x, y) => x + y);

/** Régression linéaire glissante : valeur finale et pente. */
function linreg(src: number[], p: number) {
  const value = nan(src.length);
  const slope = nan(src.length);
  const sx = (p * (p - 1)) / 2;
  const sxx = ((p - 1) * p * (2 * p - 1)) / 6;
  for (let i = p - 1; i < src.length; i++) {
    let sy = 0;
    let sxy = 0;
    for (let j = 0; j < p; j++) {
      const y = src[i - p + 1 + j];
      sy += y;
      sxy += j * y;
    }
    const m = (p * sxy - sx * sy) / (p * sxx - sx * sx);
    slope[i] = m;
    value[i] = (sy - m * sx) / p + m * (p - 1);
  }
  return { value, slope };
}

function overlay(
  id: string,
  name: string,
  group: string,
  description: string,
  color: string,
  compute: (b: Bar[]) => number[],
): IndicatorDef {
  return {
    id,
    name,
    group,
    description,
    placement: 'overlay',
    series: [{ key: 'v', label: name, color, width: 2 }],
    compute: (b) => ({ v: compute(b) }),
  };
}

function pane(
  id: string,
  name: string,
  group: string,
  description: string,
  color: string,
  compute: (b: Bar[]) => number[],
  opts: { levels?: number[]; range?: [number, number] } = {},
): IndicatorDef {
  return {
    id,
    name,
    group,
    description,
    placement: 'pane',
    series: [{ key: 'v', label: name, color, width: 2 }],
    compute: (b) => ({ v: compute(b) }),
    ...opts,
  };
}

function histogramPane(
  id: string,
  name: string,
  group: string,
  description: string,
  compute: (b: Bar[]) => number[],
  levels: number[] = [0],
): IndicatorDef {
  return {
    id,
    name,
    group,
    description,
    placement: 'pane',
    levels,
    series: [{ key: 'v', label: name, color: 'rgba(46,189,133,0.7)', negColor: 'rgba(246,70,93,0.7)', kind: 'histogram' }],
    compute: (b) => ({ v: compute(b) }),
  };
}

const EXTRA: IndicatorDef[] = [
  /* ---------------- Moyennes mobiles ---------------- */
  overlay('sma10', 'SMA 10', 'Tendance', 'Moyenne mobile simple sur 10 bougies.', '#fde68a', (b) => sma(closes(b), 10)),
  overlay('sma30', 'SMA 30', 'Tendance', 'Moyenne mobile simple sur 30 bougies.', '#bef264', (b) => sma(closes(b), 30)),
  overlay('sma150', 'SMA 150', 'Tendance', 'Moyenne mobile simple sur 150 bougies.', '#c4b5fd', (b) => sma(closes(b), 150)),
  overlay('ema9', 'EMA 9', 'Tendance', 'Moyenne mobile exponentielle sur 9 bougies.', '#fca5a5', (b) => ema(closes(b), 9)),
  overlay('ema21', 'EMA 21', 'Tendance', 'Moyenne mobile exponentielle sur 21 bougies.', '#fdba74', (b) => ema(closes(b), 21)),
  overlay('ema100', 'EMA 100', 'Tendance', 'Moyenne mobile exponentielle sur 100 bougies.', '#a5b4fc', (b) => ema(closes(b), 100)),
  overlay('ema200', 'EMA 200', 'Tendance', 'Moyenne mobile exponentielle sur 200 bougies.', '#f0abfc', (b) => ema(closes(b), 200)),
  overlay('smma20', 'SMMA 20 (Wilder)', 'Tendance', 'Moyenne lissée de Wilder sur 20 bougies.', '#99f6e4', (b) => wilder(closes(b), 20)),
  overlay('tema20', 'TEMA 20', 'Tendance', 'Triple EMA : très peu de retard.', '#6ee7b7', (b) => {
    const e1 = ema(closes(b), 20);
    const e2 = ema(e1, 20);
    const e3 = ema(e2, 20);
    return e1.map((x, i) => 3 * x - 3 * e2[i] + e3[i]);
  }),
  overlay('zlema20', 'ZLEMA 20', 'Tendance', 'EMA à retard nul.', '#7dd3fc', (b) => {
    const c = closes(b);
    const lag = Math.floor((20 - 1) / 2);
    return ema(c.map((x, i) => (i >= lag ? 2 * x - c[i - lag] : Number.NaN)), 20);
  }),
  overlay('kama', 'KAMA (10, 2, 30)', 'Tendance', 'Moyenne adaptative de Kaufman : lente en range, rapide en tendance.', '#fbbf24', (b) => {
    const c = closes(b);
    const out = nan(c.length);
    if (c.length <= 10) return out;
    const fast = 2 / 3;
    const slow = 2 / 31;
    let prev = c[9];
    for (let i = 10; i < c.length; i++) {
      let vol = 0;
      for (let j = i - 9; j <= i; j++) vol += Math.abs(c[j] - c[j - 1]);
      const er = vol === 0 ? 0 : Math.abs(c[i] - c[i - 10]) / vol;
      const sc = (er * (fast - slow) + slow) ** 2;
      prev += sc * (c[i] - prev);
      out[i] = prev;
    }
    return out;
  }),
  overlay('alma', 'ALMA (9, 0,85, 6)', 'Tendance', 'Moyenne de Arnaud Legoux : lisse avec peu de retard.', '#f9a8d4', (b) => {
    const c = closes(b);
    const w = 9;
    const m = 0.85 * (w - 1);
    const s = w / 6;
    const weights = Array.from({ length: w }, (_, j) => Math.exp(-((j - m) ** 2) / (2 * s * s)));
    const norm = weights.reduce((a, x) => a + x, 0);
    const out = nan(c.length);
    for (let i = w - 1; i < c.length; i++) {
      let sum = 0;
      for (let j = 0; j < w; j++) sum += c[i - w + 1 + j] * weights[j];
      out[i] = sum / norm;
    }
    return out;
  }),
  overlay('mcginley', 'McGinley Dynamic 14', 'Tendance', 'Moyenne qui s’ajuste à la vitesse du marché.', '#5eead4', (b) => {
    const c = closes(b);
    const out = nan(c.length);
    if (!c.length) return out;
    let md = c[0];
    for (let i = 1; i < c.length; i++) {
      md += (c[i] - md) / (0.6 * 14 * (c[i] / md) ** 4);
      out[i] = md;
    }
    return out;
  }),
  {
    id: 'ribbon',
    name: 'Ruban d’EMA (8, 13, 21, 34, 55)',
    group: 'Tendance',
    description: 'Cinq EMA : l’écartement du ruban mesure la force de la tendance.',
    placement: 'overlay',
    series: [
      { key: 'e8', label: 'EMA 8', color: '#fecaca' },
      { key: 'e13', label: 'EMA 13', color: '#fdba74' },
      { key: 'e21', label: 'EMA 21', color: '#fde68a' },
      { key: 'e34', label: 'EMA 34', color: '#86efac' },
      { key: 'e55', label: 'EMA 55', color: '#7dd3fc' },
    ],
    compute: (b) => {
      const c = closes(b);
      return { e8: ema(c, 8), e13: ema(c, 13), e21: ema(c, 21), e34: ema(c, 34), e55: ema(c, 55) };
    },
  },
  {
    id: 'gannhilo',
    name: 'Gann HiLo Activator 10',
    group: 'Tendance',
    description: 'Moyennes des plus hauts / plus bas : verte en hausse, rouge en baisse.',
    placement: 'overlay',
    series: [
      { key: 'up', label: 'HiLo haussier', color: '#2ebd85', width: 2 },
      { key: 'down', label: 'HiLo baissier', color: '#f6465d', width: 2 },
    ],
    compute: (b) => {
      const hi = sma(highs(b), 10);
      const lo = sma(lows(b), 10);
      const up = nan(b.length);
      const down = nan(b.length);
      let trend = 0;
      for (let i = 1; i < b.length; i++) {
        if (!fin(hi[i - 1]) || !fin(lo[i - 1]) || !fin(hi[i]) || !fin(lo[i])) continue;
        if (b[i].close > hi[i - 1]) trend = 1;
        else if (b[i].close < lo[i - 1]) trend = -1;
        if (trend === 1) up[i] = lo[i];
        else if (trend === -1) down[i] = hi[i];
      }
      return { up, down };
    },
  },
  {
    id: 'chandelier',
    name: 'Chandelier Exit (22, 3)',
    group: 'Volatilité',
    description: 'Stops dynamiques : plus haut − 3 ATR (long) et plus bas + 3 ATR (short).',
    placement: 'overlay',
    series: [
      { key: 'long', label: 'Stop long', color: '#2ebd85', dashed: true },
      { key: 'short', label: 'Stop short', color: '#f6465d', dashed: true },
    ],
    compute: (b) => {
      const atr = wilder(trueRange(b), 22);
      const hh = highest(highs(b), 22);
      const ll = lowest(lows(b), 22);
      return {
        long: map2(hh, atr, (h, a) => h - 3 * a),
        short: map2(ll, atr, (l, a) => l + 3 * a),
      };
    },
  },
  {
    id: 'pivots',
    name: 'Points pivots (barre précédente)',
    group: 'Support / résistance',
    description: 'Pivot, R1/R2 et S1/S2 calculés à partir de la bougie précédente.',
    placement: 'overlay',
    series: [
      { key: 'pp', label: 'Pivot', color: '#facc15' },
      { key: 'r1', label: 'R1', color: '#f87171' },
      { key: 'r2', label: 'R2', color: '#dc2626' },
      { key: 's1', label: 'S1', color: '#4ade80' },
      { key: 's2', label: 'S2', color: '#16a34a' },
    ],
    compute: (b) => {
      const pp = nan(b.length);
      const r1 = nan(b.length);
      const r2 = nan(b.length);
      const s1 = nan(b.length);
      const s2 = nan(b.length);
      for (let i = 1; i < b.length; i++) {
        const p = b[i - 1];
        const mid = (p.high + p.low + p.close) / 3;
        pp[i] = mid;
        r1[i] = 2 * mid - p.low;
        s1[i] = 2 * mid - p.high;
        r2[i] = mid + (p.high - p.low);
        s2[i] = mid - (p.high - p.low);
      }
      return { pp, r1, r2, s1, s2 };
    },
  },
  {
    id: 'linregchan',
    name: 'Canal de régression 20 (±2σ)',
    group: 'Volatilité',
    description: 'Droite de régression entourée de deux écarts-types.',
    placement: 'overlay',
    series: [
      { key: 'upper', label: 'Canal haut', color: '#fb923c' },
      { key: 'middle', label: 'Régression', color: '#fdba74', dashed: true },
      { key: 'lower', label: 'Canal bas', color: '#fb923c' },
    ],
    compute: (b) => {
      const c = closes(b);
      const mid = linreg(c, 20).value;
      const sd = stdev(c, 20);
      return { upper: map2(mid, sd, (m, s) => m + 2 * s), middle: mid, lower: map2(mid, sd, (m, s) => m - 2 * s) };
    },
  },
  {
    id: 'starc',
    name: 'Bandes STARC (6, 15, 2)',
    group: 'Volatilité',
    description: 'SMA 6 entourée de 2 ATR 15.',
    placement: 'overlay',
    series: [
      { key: 'upper', label: 'STARC haut', color: '#c084fc' },
      { key: 'lower', label: 'STARC bas', color: '#c084fc' },
    ],
    compute: (b) => {
      const mid = sma(closes(b), 6);
      const atr = wilder(trueRange(b), 15);
      return { upper: map2(mid, atr, (m, a) => m + 2 * a), lower: map2(mid, atr, (m, a) => m - 2 * a) };
    },
  },
  {
    id: 'bb3',
    name: 'Bollinger 3σ (20)',
    group: 'Volatilité',
    description: 'Bandes de Bollinger à trois écarts-types : mouvements extrêmes.',
    placement: 'overlay',
    series: [
      { key: 'upper', label: 'Bollinger 3σ haut', color: '#f472b6', dashed: true },
      { key: 'lower', label: 'Bollinger 3σ bas', color: '#f472b6', dashed: true },
    ],
    compute: (b) => {
      const c = closes(b);
      const m = sma(c, 20);
      const s = stdev(c, 20);
      return { upper: map2(m, s, (a, d) => a + 3 * d), lower: map2(m, s, (a, d) => a - 3 * d) };
    },
  },

  /* ---------------- Momentum ---------------- */
  {
    id: 'ppo',
    name: 'PPO (12, 26, 9)',
    group: 'Momentum',
    description: 'MACD exprimé en pourcentage : comparable d’un titre à l’autre.',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'hist', label: 'Histogramme', color: 'rgba(46,189,133,0.6)', negColor: 'rgba(246,70,93,0.6)', kind: 'histogram' },
      { key: 'ppo', label: 'PPO', color: '#5eb0f0', width: 2 },
      { key: 'signal', label: 'Signal', color: '#f0c35a', width: 2 },
    ],
    compute: (b) => {
      const c = closes(b);
      const ppo = map2(ema(c, 12), ema(c, 26), (a, d) => ((a - d) / d) * 100);
      const signal = ema(ppo, 9);
      return { ppo, signal, hist: sub(ppo, signal) };
    },
  },
  {
    id: 'kst',
    name: 'KST (Know Sure Thing)',
    group: 'Momentum',
    description: 'Somme pondérée de quatre ROC lissés, avec ligne de signal.',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'kst', label: 'KST', color: '#38bdf8', width: 2 },
      { key: 'signal', label: 'Signal', color: '#fbbf24', width: 2 },
    ],
    compute: (b) => {
      const c = closes(b);
      const r1 = sma(roc(c, 10), 10);
      const r2 = sma(roc(c, 15), 10);
      const r3 = sma(roc(c, 20), 10);
      const r4 = sma(roc(c, 30), 15);
      const kst = r1.map((x, i) => x + 2 * r2[i] + 3 * r3[i] + 4 * r4[i]);
      return { kst, signal: sma(kst, 9) };
    },
  },
  pane('coppock', 'Courbe de Coppock', 'Momentum', 'WMA 10 de ROC 14 + ROC 11 : signaux de retournement à long terme.', '#a78bfa', (b) => {
    const c = closes(b);
    return wma(add(roc(c, 14), roc(c, 11)), 10);
  }, { levels: [0] }),
  {
    id: 'tsi',
    name: 'TSI (25, 13)',
    group: 'Momentum',
    description: 'True Strength Index : momentum lissé deux fois.',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'tsi', label: 'TSI', color: '#34d399', width: 2 },
      { key: 'signal', label: 'Signal', color: '#fb7185', width: 2 },
    ],
    compute: (b) => {
      const m = diffs(closes(b));
      const num = ema(ema(m, 25), 13);
      const den = ema(ema(m.map(Math.abs), 25), 13);
      const tsi = map2(num, den, (n, d) => (d === 0 ? 0 : (100 * n) / d));
      return { tsi, signal: ema(tsi, 7) };
    },
  },
  histogramPane('ac', 'Accelerator Oscillator', 'Momentum', 'Accélération du momentum : AO − SMA 5 de l’AO.', (b) => {
    const m = median(b);
    const ao = sub(sma(m, 5), sma(m, 34));
    return sub(ao, sma(ao, 5));
  }),
  {
    id: 'elder',
    name: 'Elder Ray (13)',
    group: 'Momentum',
    description: 'Bull Power (plus haut − EMA 13) et Bear Power (plus bas − EMA 13).',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'bull', label: 'Bull', color: '#2ebd85', width: 2 },
      { key: 'bear', label: 'Bear', color: '#f6465d', width: 2 },
    ],
    compute: (b) => {
      const e = ema(closes(b), 13);
      return { bull: sub(highs(b), e), bear: sub(lows(b), e) };
    },
  },
  {
    id: 'vortex',
    name: 'Vortex 14',
    group: 'Tendance',
    description: 'VI+ au-dessus de VI− : tendance haussière.',
    placement: 'pane',
    levels: [1],
    series: [
      { key: 'plus', label: 'VI+', color: '#2ebd85', width: 2 },
      { key: 'minus', label: 'VI−', color: '#f6465d', width: 2 },
    ],
    compute: (b) => {
      const vmp = b.map((x, i) => (i > 0 ? Math.abs(x.high - b[i - 1].low) : Number.NaN));
      const vmm = b.map((x, i) => (i > 0 ? Math.abs(x.low - b[i - 1].high) : Number.NaN));
      const tr = trueRange(b);
      tr[0] = Number.NaN;
      const str = rollingSum(tr, 14);
      return { plus: map2(rollingSum(vmp, 14), str, (a, d) => a / d), minus: map2(rollingSum(vmm, 14), str, (a, d) => a / d) };
    },
  },
  pane('cmo', 'Chande Momentum 14', 'Momentum', 'Momentum de -100 à +100 (surachat > 50).', '#f9a8d4', (b) => {
    const d = diffs(closes(b));
    const su = rollingSum(d.map((x) => (fin(x) ? Math.max(x, 0) : x)), 14);
    const sd = rollingSum(d.map((x) => (fin(x) ? Math.max(-x, 0) : x)), 14);
    return map2(su, sd, (u, v) => (u + v === 0 ? 0 : (100 * (u - v)) / (u + v)));
  }, { range: [-100, 100], levels: [-50, 0, 50] }),
  pane('rmi', 'RMI (14, 5)', 'Momentum', 'RSI calculé sur un momentum de 5 bougies : moins de bruit.', '#67e8f9', (b) => {
    const c = closes(b);
    const m = c.map((x, i) => (i >= 5 ? x - c[i - 5] : Number.NaN));
    const g = wilder(m.map((x) => (fin(x) ? Math.max(x, 0) : x)), 14);
    const l = wilder(m.map((x) => (fin(x) ? Math.max(-x, 0) : x)), 14);
    return map2(g, l, (a, d) => (d === 0 ? (a === 0 ? 50 : 100) : 100 - 100 / (1 + a / d)));
  }, { range: [0, 100], levels: [30, 70] }),
  pane('rsi2', 'RSI 2', 'Momentum', 'RSI très court : retours à la moyenne (< 10 survente, > 90 surachat).', '#fda4af', (b) => rsiOf(closes(b), 2), { range: [0, 100], levels: [10, 90] }),
  pane('rsi7', 'RSI 7', 'Momentum', 'RSI sur 7 bougies : plus réactif que le RSI 14.', '#fdba74', (b) => rsiOf(closes(b), 7), { range: [0, 100], levels: [30, 70] }),
  pane('rsi21', 'RSI 21', 'Momentum', 'RSI sur 21 bougies : plus stable que le RSI 14.', '#bef264', (b) => rsiOf(closes(b), 21), { range: [0, 100], levels: [30, 70] }),
  pane('connors', 'Connors RSI (3, 2, 100)', 'Momentum', 'Moyenne du RSI 3, du RSI de la série de hausses/baisses et du rang percentile du ROC.', '#c4b5fd', (b) => {
    const c = closes(b);
    const streak = nan(c.length);
    streak[0] = 0;
    for (let i = 1; i < c.length; i++) {
      streak[i] = c[i] > c[i - 1] ? (streak[i - 1] > 0 ? streak[i - 1] + 1 : 1) : c[i] < c[i - 1] ? (streak[i - 1] < 0 ? streak[i - 1] - 1 : -1) : 0;
    }
    const r3 = rsiOf(c, 3);
    const rs = rsiOf(streak, 2);
    const r1 = c.map((x, i) => (i > 0 ? (x / c[i - 1] - 1) * 100 : Number.NaN));
    const pr = nan(c.length);
    for (let i = 101; i < c.length; i++) {
      let below = 0;
      for (let j = i - 100; j < i; j++) if (r1[j] < r1[i]) below++;
      pr[i] = below;
    }
    return r3.map((x, i) => (fin(x) && fin(rs[i]) && fin(pr[i]) ? (x + rs[i] + pr[i]) / 3 : Number.NaN));
  }, { range: [0, 100], levels: [20, 80] }),
  pane('roc21', 'ROC 21', 'Momentum', 'Variation en % sur 21 bougies.', '#6ee7b7', (b) => roc(closes(b), 21), { levels: [0] }),
  {
    id: 'stochfast',
    name: 'Stochastique rapide (14, 3)',
    group: 'Momentum',
    description: 'Stochastique non lissé : signaux plus fréquents.',
    placement: 'pane',
    range: [0, 100],
    levels: [20, 80],
    series: [
      { key: 'k', label: '%K', color: '#5eb0f0', width: 2 },
      { key: 'd', label: '%D', color: '#f0c35a', width: 2 },
    ],
    compute: (b) => {
      const hh = highest(highs(b), 14);
      const ll = lowest(lows(b), 14);
      const k = b.map((x, i) => (fin(hh[i]) && fin(ll[i]) ? (hh[i] === ll[i] ? 50 : ((x.close - ll[i]) / (hh[i] - ll[i])) * 100) : Number.NaN));
      return { k, d: sma(k, 3) };
    },
  },
  {
    id: 'smi',
    name: 'Stochastic Momentum Index (10, 3)',
    group: 'Momentum',
    description: 'Distance de la clôture au milieu de la fourchette, de -100 à +100.',
    placement: 'pane',
    range: [-100, 100],
    levels: [-40, 0, 40],
    series: [
      { key: 'smi', label: 'SMI', color: '#38bdf8', width: 2 },
      { key: 'signal', label: 'Signal', color: '#fbbf24', width: 2 },
    ],
    compute: (b) => {
      const hh = highest(highs(b), 10);
      const ll = lowest(lows(b), 10);
      const d = b.map((x, i) => (fin(hh[i]) ? x.close - (hh[i] + ll[i]) / 2 : Number.NaN));
      const r = b.map((_, i) => (fin(hh[i]) ? hh[i] - ll[i] : Number.NaN));
      const smi = map2(ema(ema(d, 3), 3), ema(ema(r, 3), 3), (n, den) => (den === 0 ? 0 : (100 * n) / (den / 2)));
      return { smi, signal: ema(smi, 3) };
    },
  },
  {
    id: 'fisher',
    name: 'Fisher Transform 9',
    group: 'Momentum',
    description: 'Transforme le prix en distribution gaussienne : retournements nets.',
    placement: 'pane',
    levels: [-1.5, 0, 1.5],
    series: [
      { key: 'fisher', label: 'Fisher', color: '#2ebd85', width: 2 },
      { key: 'trigger', label: 'Signal', color: '#f6465d', width: 2 },
    ],
    compute: (b) => {
      const mid = median(b);
      const hh = highest(mid, 9);
      const ll = lowest(mid, 9);
      const fisher = nan(b.length);
      const trigger = nan(b.length);
      let v = 0;
      let f = 0;
      for (let i = 0; i < b.length; i++) {
        if (!fin(hh[i])) continue;
        const x = hh[i] === ll[i] ? 0 : 2 * ((mid[i] - ll[i]) / (hh[i] - ll[i]) - 0.5);
        v = Math.max(Math.min(0.33 * x + 0.67 * v, 0.999), -0.999);
        trigger[i] = f;
        f = 0.5 * Math.log((1 + v) / (1 - v)) + 0.5 * f;
        fisher[i] = f;
      }
      return { fisher, trigger };
    },
  },
  {
    id: 'rvi',
    name: 'Relative Vigor Index 10',
    group: 'Momentum',
    description: 'Compare la clôture à l’ouverture : la tendance « pousse » dans le sens de la clôture.',
    placement: 'pane',
    levels: [0],
    series: [
      { key: 'rvi', label: 'RVI', color: '#34d399', width: 2 },
      { key: 'signal', label: 'Signal', color: '#fb7185', width: 2 },
    ],
    compute: (b) => {
      const co = b.map((x) => x.close - x.open);
      const hl = b.map((x) => x.high - x.low);
      const swma = (s: number[]) => s.map((x, i) => (i >= 3 ? (x + 2 * s[i - 1] + 2 * s[i - 2] + s[i - 3]) / 6 : Number.NaN));
      const rvi = map2(sma(swma(co), 10), sma(swma(hl), 10), (n, d) => (d === 0 ? 0 : n / d));
      return { rvi, signal: swma(rvi) };
    },
  },
  {
    id: 'aroonosc',
    name: 'Oscillateur Aroon 25',
    group: 'Tendance',
    description: 'Aroon haut − Aroon bas : de -100 (baisse) à +100 (hausse).',
    placement: 'pane',
    range: [-100, 100],
    levels: [0],
    series: [{ key: 'v', label: 'Aroon osc.', color: '#fcd34d', width: 2 }],
    compute: (b) => {
      const p = 25;
      const out = nan(b.length);
      for (let i = p; i < b.length; i++) {
        let hi = i - p;
        let lo = i - p;
        for (let j = i - p; j <= i; j++) {
          if (b[j].high >= b[hi].high) hi = j;
          if (b[j].low <= b[lo].low) lo = j;
        }
        out[i] = (100 * (lo - hi)) / p;
      }
      return { v: out };
    },
  },
  pane('vhf', 'Vertical Horizontal Filter 28', 'Tendance', 'Distingue tendance (valeur haute) et range (valeur basse).', '#93c5fd', (b) => {
    const c = closes(b);
    const path = rollingSum(diffs(c).map(Math.abs), 28);
    return map2(map2(highest(c, 28), lowest(c, 28), (h, l) => h - l), path, (r, s) => (s === 0 ? 0 : r / s));
  }),
  pane('er', 'Efficiency Ratio 10', 'Tendance', 'Rapport entre le déplacement net et le chemin parcouru (0 à 1).', '#86efac', (b) => {
    const c = closes(b);
    const path = rollingSum(diffs(c).map(Math.abs), 10);
    return c.map((x, i) => (i >= 10 && fin(path[i]) ? (path[i] === 0 ? 0 : Math.abs(x - c[i - 10]) / path[i]) : Number.NaN));
  }, { range: [0, 1], levels: [0.3, 0.6] }),
  pane('linslope', 'Pente de régression 20', 'Tendance', 'Pente de la droite de régression des 20 dernières clôtures.', '#fdba74', (b) => linreg(closes(b), 20).slope, { levels: [0] }),
  pane('dist50', 'Écart à la MM 50 (%)', 'Tendance', 'Distance du cours à sa moyenne mobile 50.', '#7dd3fc', (b) => {
    const c = closes(b);
    return map2(c, sma(c, 50), (x, m) => (x / m - 1) * 100);
  }, { levels: [0] }),
  pane('dist200', 'Écart à la MM 200 (%)', 'Tendance', 'Distance du cours à sa moyenne mobile 200.', '#c4b5fd', (b) => {
    const c = closes(b);
    return map2(c, sma(c, 200), (x, m) => (x / m - 1) * 100);
  }, { levels: [0] }),
  pane('zscore', 'Z-score 20', 'Statistiques', 'Nombre d’écarts-types entre le prix et sa moyenne 20.', '#f0abfc', (b) => {
    const c = closes(b);
    const m = sma(c, 20);
    const s = stdev(c, 20);
    return c.map((x, i) => (fin(m[i]) && s[i] > 0 ? (x - m[i]) / s[i] : Number.NaN));
  }, { levels: [-2, 0, 2] }),
  pane('psych', 'Ligne psychologique 12', 'Statistiques', 'Pourcentage de bougies haussières sur 12 bougies.', '#fde68a', (b) => {
    const up = b.map((x, i) => (i > 0 ? (x.close > b[i - 1].close ? 1 : 0) : Number.NaN));
    return rollingSum(up, 12).map((x) => (x * 100) / 12);
  }, { range: [0, 100], levels: [25, 75] }),

  /* ---------------- Volatilité ---------------- */
  pane('stddev', 'Écart-type 20 ($)', 'Volatilité', 'Écart-type des clôtures sur 20 bougies.', '#fb923c', (b) => stdev(closes(b), 20)),
  pane('natr', 'NATR 14 (%)', 'Volatilité', 'ATR 14 en pourcentage du cours.', '#fdba74', (b) => {
    const atr = wilder(trueRange(b), 14);
    return map2(atr, closes(b), (a, c) => (a / c) * 100);
  }),
  pane('truerange', 'True Range', 'Volatilité', 'Amplitude réelle de chaque bougie, gaps inclus.', '#fca5a5', (b) => trueRange(b)),
  pane('bbw', 'Largeur de Bollinger (%)', 'Volatilité', 'Écart entre les bandes de Bollinger : compression avant explosion.', '#93c5fd', (b) => {
    const c = closes(b);
    return map2(sma(c, 20), stdev(c, 20), (m, s) => (m === 0 ? Number.NaN : ((4 * s) / m) * 100));
  }),
  pane('hv252', 'Volatilité annualisée 20 (%)', 'Volatilité', 'Écart-type des rendements sur 20 bougies, annualisé (base 252 jours).', '#e879f9', (b) => {
    const r = b.map((x, i) => (i > 0 && b[i - 1].close > 0 ? Math.log(x.close / b[i - 1].close) : Number.NaN));
    return stdev(r, 20).map((x) => x * Math.sqrt(252) * 100);
  }),
  pane('parkinson', 'Volatilité de Parkinson 20 (%)', 'Volatilité', 'Volatilité estimée à partir des plus hauts / plus bas.', '#f472b6', (b) => {
    const s = b.map((x) => Math.log(x.high / x.low) ** 2);
    return sma(s, 20).map((x) => Math.sqrt(x / (4 * Math.log(2))) * 100);
  }),
  pane('chaikinvol', 'Volatilité de Chaikin 10', 'Volatilité', 'Variation en % de l’EMA 10 de l’amplitude haut − bas.', '#a5b4fc', (b) => roc(ema(sub(highs(b), lows(b)), 10), 10), { levels: [0] }),
  pane('ulcer', 'Ulcer Index 14', 'Volatilité', 'Mesure la profondeur et la durée des baisses récentes.', '#fda4af', (b) => {
    const c = closes(b);
    const mx = highest(c, 14);
    const dd = c.map((x, i) => (fin(mx[i]) ? ((x - mx[i]) / mx[i]) * 100 : Number.NaN));
    return sma(dd.map((x) => x * x), 14).map(Math.sqrt);
  }),
  pane('mass', 'Mass Index (9, 25)', 'Volatilité', 'Détecte les retournements via l’élargissement des amplitudes (> 27 puis < 26,5).', '#fcd34d', (b) => {
    const e1 = ema(sub(highs(b), lows(b)), 9);
    return rollingSum(map2(e1, ema(e1, 9), (a, d) => a / d), 25);
  }, { levels: [26.5, 27] }),
  pane('range', 'Amplitude de bougie (%)', 'Volatilité', '(plus haut − plus bas) / clôture.', '#86efac', (b) => b.map((x) => ((x.high - x.low) / x.close) * 100)),
  histogramPane('gap', 'Gap d’ouverture (%)', 'Volatilité', 'Écart entre l’ouverture et la clôture précédente.', (b) =>
    b.map((x, i) => (i > 0 ? ((x.open - b[i - 1].close) / b[i - 1].close) * 100 : Number.NaN)),
  ),

  /* ---------------- Volume ---------------- */
  pane('relvol', 'Volume relatif 20', 'Volume', 'Volume divisé par sa moyenne sur 20 bougies (1 = normal).', '#7dd3fc', (b) => map2(vols(b), sma(vols(b), 20), (v, m) => (m === 0 ? Number.NaN : v / m)), { levels: [1] }),
  pane('vroc', 'ROC du volume 14', 'Volume', 'Variation en % du volume sur 14 bougies.', '#a5f3fc', (b) => roc(vols(b), 14), { levels: [0] }),
  pane('volosc', 'Oscillateur de volume (5, 10)', 'Volume', 'Écart entre EMA 5 et EMA 10 du volume, en %.', '#c4b5fd', (b) => {
    const v = vols(b);
    return map2(ema(v, 5), ema(v, 10), (a, d) => (d === 0 ? 0 : ((a - d) / d) * 100));
  }, { levels: [0] }),
  pane('pvt', 'Price Volume Trend', 'Volume', 'Volume cumulé pondéré par la variation du prix.', '#6ee7b7', (b) => {
    let total = 0;
    return b.map((x, i) => {
      if (i > 0 && b[i - 1].close > 0) total += ((x.close - b[i - 1].close) / b[i - 1].close) * x.volume;
      return total;
    });
  }),
  pane('chaikinosc', 'Oscillateur de Chaikin (3, 10)', 'Volume', 'EMA 3 − EMA 10 de la ligne Accumulation / Distribution.', '#f9a8d4', (b) => {
    let total = 0;
    const adl = b.map((x) => {
      if (x.high !== x.low) total += (((x.close - x.low) - (x.high - x.close)) / (x.high - x.low)) * x.volume;
      return total;
    });
    return sub(ema(adl, 3), ema(adl, 10));
  }, { levels: [0] }),
  pane('eom', 'Ease of Movement 14', 'Volume', 'Facilité avec laquelle le prix se déplace par rapport au volume.', '#fde047', (b) => {
    const raw = b.map((x, i) => {
      if (i === 0 || x.high === x.low || x.volume === 0) return Number.NaN;
      const dm = (x.high + x.low) / 2 - (b[i - 1].high + b[i - 1].low) / 2;
      return dm / (x.volume / 1e6 / (x.high - x.low));
    });
    return sma(raw, 14);
  }, { levels: [0] }),
  pane('wad', 'Williams Accumulation / Distribution', 'Volume', 'Cumul de la pression acheteuse / vendeuse, sans volume.', '#fb923c', (b) => {
    let total = 0;
    return b.map((x, i) => {
      if (i > 0) {
        const pc = b[i - 1].close;
        if (x.close > pc) total += x.close - Math.min(x.low, pc);
        else if (x.close < pc) total += x.close - Math.max(x.high, pc);
      }
      return total;
    });
  }),
  pane('bop', 'Balance of Power 14', 'Volume', 'Force des acheteurs face aux vendeurs, lissée sur 14 bougies.', '#5eead4', (b) => sma(b.map((x) => (x.high === x.low ? 0 : (x.close - x.open) / (x.high - x.low))), 14), { levels: [0] }),
  histogramPane('qstick', 'QStick 8', 'Volume', 'Moyenne de (clôture − ouverture) sur 8 bougies.', (b) => sma(b.map((x) => x.close - x.open), 8)),
];

export const INDICATORS: IndicatorDef[] = [...CORE, ...EXTRA];

export const INDICATOR_MAP = new Map(INDICATORS.map((def) => [def.id, def]));

/* =========================================================
   RECHERCHE
   ========================================================= */

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export function searchIndicators(query: string): IndicatorDef[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return INDICATORS;

  return INDICATORS.filter((def) => {
    const haystack = normalize(`${def.id} ${def.name} ${def.group} ${def.description} ${def.placement === 'overlay' ? 'graphique' : 'sous-graphique'}`);
    return terms.every((term) => haystack.includes(term));
  });
}

/* =========================================================
   PRÉFÉRENCES (localStorage)
   ========================================================= */

export type IndicatorPrefs = { favorites: string[]; active: string[] };

const PREFS_KEY = 'trading-station-indicators-v1';
const DEFAULT_PREFS: IndicatorPrefs = { favorites: ['supertrend', 'stoch', 'adx'], active: [] };

export function loadIndicatorPrefs(): IndicatorPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;

    const parsed = JSON.parse(raw) as Partial<IndicatorPrefs>;
    const clean = (list: unknown): string[] =>
      Array.isArray(list)
        ? Array.from(new Set(list.filter((id): id is string => typeof id === 'string' && INDICATOR_MAP.has(id))))
        : [];

    return { favorites: clean(parsed.favorites), active: clean(parsed.active) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveIndicatorPrefs(prefs: IndicatorPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Sauvegarde facultative.
  }
}