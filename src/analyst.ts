import type { Candle } from './shared';
import { computeAutoLevels, type AutoLevel } from './autoLevels';

/* =========================================================
   ANALYSTE : moteur d'analyse technique à règles
   Il combine tendance, momentum, volatilité et volume en un
   score de -100 (vente forte) à +100 (achat fort).
   Ce n'est pas un conseil en investissement.
   ========================================================= */

export type Tone = 'pos' | 'neg' | 'neutral';
export type Signal = { name: string; text: string; points: number };

export type Analysis = {
  score: number;
  verdict: string;
  tone: Tone;
  trend: string;
  signals: Signal[];
  last: number;
  atr: number | null;
  rsi: number | null;
  support: AutoLevel | null;
  resistance: AutoLevel | null;
  levels: AutoLevel[];
};

const NAN = Number.NaN;
const ok = Number.isFinite;

function sma(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NAN);
  let sum = 0;

  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }

  return out;
}

function ema(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NAN);
  const start = values.findIndex(ok);

  if (start < 0 || values.length - start < period) return out;

  let prev = 0;
  for (let i = start; i < start + period; i++) prev += values[i];
  prev /= period;
  out[start + period - 1] = prev;

  const k = 2 / (period + 1);

  for (let i = start + period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }

  return out;
}

function rsiLast(closes: number[], period = 14): number | null {
  if (closes.length <= period) return null;

  let gain = 0;
  let loss = 0;

  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }

  gain /= period;
  loss /= period;

  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }

  if (gain === 0 && loss === 0) return 50;
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

function atrLast(bars: Candle[], period = 14): number | null {
  if (bars.length <= period) return null;

  const ranges: number[] = [];

  for (let i = 1; i < bars.length; i++) {
    const pc = bars[i - 1].close;
    ranges.push(
      Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc)),
    );
  }

  let atr = ranges.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (let i = period; i < ranges.length; i++) atr = (atr * (period - 1) + ranges[i]) / period;

  return atr;
}

export function analyze(bars: Candle[]): Analysis | null {
  if (bars.length < 40) return null;

  const closes = bars.map((bar) => bar.close);
  const n = closes.length;
  const last = closes[n - 1];

  const s20 = sma(closes, 20)[n - 1];
  const s50 = sma(closes, 50)[n - 1];
  const s200 = sma(closes, 200)[n - 1];

  const signals: Signal[] = [];
  let raw = 0;

  const add = (name: string, text: string, points: number) => {
    signals.push({ name, text, points });
    raw += points;
  };

  /* ----- tendance ----- */
  if (ok(s50)) {
    add(
      'Moyenne 50',
      last > s50 ? 'Le cours est au-dessus de la MM 50.' : 'Le cours est sous la MM 50.',
      last > s50 ? 15 : -15,
    );
  }

  if (ok(s20) && ok(s50)) {
    add(
      'MM 20 / MM 50',
      s20 > s50 ? 'MM 20 au-dessus de la MM 50 : élan haussier.' : 'MM 20 sous la MM 50 : élan baissier.',
      s20 > s50 ? 10 : -10,
    );
  }

  if (ok(s200)) {
    add(
      'Moyenne 200',
      last > s200 ? 'Tendance de fond haussière (au-dessus de la MM 200).' : 'Tendance de fond baissière (sous la MM 200).',
      last > s200 ? 15 : -15,
    );
  }

  /* ----- RSI ----- */
  const rsi = rsiLast(closes);

  if (rsi !== null) {
    if (rsi >= 70) add('RSI 14', `RSI à ${rsi.toFixed(0)} : zone de surachat, risque de repli.`, -10);
    else if (rsi <= 30) add('RSI 14', `RSI à ${rsi.toFixed(0)} : zone de survente, rebond possible.`, 10);
    else if (rsi >= 50) add('RSI 14', `RSI à ${rsi.toFixed(0)} : momentum positif.`, 8);
    else add('RSI 14', `RSI à ${rsi.toFixed(0)} : momentum faible.`, -8);
  }

  /* ----- MACD ----- */
  if (n >= 35) {
    const e12 = ema(closes, 12);
    const e26 = ema(closes, 26);
    const line = closes.map((_, i) => (ok(e12[i]) && ok(e26[i]) ? e12[i] - e26[i] : NAN));
    const signal = ema(line, 9);
    const hist = line.map((value, i) => (ok(value) && ok(signal[i]) ? value - signal[i] : NAN));
    const h = hist[n - 1];
    const hPrev = hist[n - 2];

    if (ok(h)) {
      const rising = ok(hPrev) && h > hPrev;
      add(
        'MACD',
        h > 0
          ? `Histogramme positif${rising ? ' et croissant' : ''} : pression acheteuse.`
          : `Histogramme négatif${!rising && ok(hPrev) ? ' et décroissant' : ''} : pression vendeuse.`,
        (h > 0 ? 10 : -10) + (rising ? 5 : -5) * (ok(hPrev) ? 1 : 0),
      );
    }
  }

  /* ----- Stochastique ----- */
  if (n >= 14) {
    const window = bars.slice(-14);
    const hh = Math.max(...window.map((bar) => bar.high));
    const ll = Math.min(...window.map((bar) => bar.low));
    const k = hh === ll ? 50 : ((last - ll) / (hh - ll)) * 100;

    if (k >= 80) add('Stochastique', `%K à ${k.toFixed(0)} : marché étiré à la hausse.`, -5);
    else if (k <= 20) add('Stochastique', `%K à ${k.toFixed(0)} : marché étiré à la baisse.`, 5);
  }

  /* ----- Bollinger ----- */
  if (n >= 20 && ok(s20)) {
    const window = closes.slice(-20);
    const sd = Math.sqrt(window.reduce((sum, v) => sum + (v - s20) ** 2, 0) / 20);

    if (sd > 0) {
      const pctB = (last - (s20 - 2 * sd)) / (4 * sd);

      if (pctB >= 0.95) add('Bollinger', 'Le prix touche la bande haute.', -5);
      else if (pctB <= 0.05) add('Bollinger', 'Le prix touche la bande basse.', 5);
    }
  }

  /* ----- performance récente ----- */
  if (n > 21) {
    const perf = (last / closes[n - 21] - 1) * 100;
    add(
      'Performance 20 séances',
      `${perf >= 0 ? '+' : ''}${perf.toFixed(1)} % sur les 20 dernières bougies.`,
      perf >= 0 ? 5 : -5,
    );
  }

  /* ----- volume ----- */
  if (n > 21) {
    const volumes = bars.slice(-21, -1).map((bar) => bar.volume);
    const avg = volumes.reduce((a, b) => a + b, 0) / volumes.length;
    const today = bars[n - 1];

    if (avg > 0 && today.volume > avg * 1.5) {
      const up = today.close >= today.open;
      add(
        'Volume',
        up ? 'Volume élevé sur une bougie haussière.' : 'Volume élevé sur une bougie baissière.',
        up ? 5 : -5,
      );
    }
  }

  const score = Math.max(-100, Math.min(100, Math.round(raw * 1.2)));

  let verdict = 'Neutre';
  let tone: Tone = 'neutral';

  if (score >= 50) [verdict, tone] = ['Achat fort', 'pos'];
  else if (score >= 20) [verdict, tone] = ['Achat', 'pos'];
  else if (score <= -50) [verdict, tone] = ['Vente forte', 'neg'];
  else if (score <= -20) [verdict, tone] = ['Vente', 'neg'];

  let trend = 'Indécise';
  if (ok(s50) && ok(s200)) {
    if (last > s50 && s50 > s200) trend = 'Haussière';
    else if (last < s50 && s50 < s200) trend = 'Baissière';
  } else if (ok(s20) && ok(s50)) {
    if (last > s20 && s20 > s50) trend = 'Haussière';
    else if (last < s20 && s20 < s50) trend = 'Baissière';
  }

  const levels = computeAutoLevels(bars);
  const supports = levels.filter((level) => level.type === 'SUPPORT');
  const resistances = levels.filter((level) => level.type === 'RÉSISTANCE');

  return {
    score,
    verdict,
    tone,
    trend,
    signals,
    last,
    atr: atrLast(bars),
    rsi,
    support: supports.length ? supports.reduce((a, b) => (b.price > a.price ? b : a)) : null,
    resistance: resistances.length ? resistances.reduce((a, b) => (b.price < a.price ? b : a)) : null,
    levels,
  };
}

/** Quantité d'un ordre sans levier : limitée par le risque, l'allocation et les liquidités. */
export function sizePosition(p: {
  equityEUR: number;
  cashEUR: number;
  riskPct: number;
  maxAllocPct: number;
  entryUSD: number;
  stopUSD: number;
  fx: number;
}): number {
  const distance = Math.abs(p.entryUSD - p.stopUSD);

  if (!(distance > 0) || !(p.fx > 0) || !(p.entryUSD > 0)) return 0;

  const byRisk = (p.equityEUR * (p.riskPct / 100)) / (distance * p.fx);
  const byAlloc = (p.equityEUR * (p.maxAllocPct / 100)) / (p.entryUSD * p.fx);
  const byCash = (p.cashEUR * 0.97) / (p.entryUSD * 1.001 * p.fx);

  const quantity = Math.min(byRisk, byAlloc, byCash);

  return Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity * 1000) / 1000 : 0;
}