import { EXTRA_RISK_SECTOR } from './universe.mjs';

/* =========================================================
   MOTEUR DE SIGNAUX (partagé par Warren, les robots des joueurs
   et les conseils affichés sur le site)
   - indicateurs : MM 20/50/200, EMA, RSI, MACD, ATR, Bollinger, Stochastique,
     ADX, volume relatif, canal de Donchian, momentum, VWAP glissant
   - stratégies : tendance, retour à la moyenne, cassure, momentum, scalping
   - simulation : rejoue une stratégie sur l'historique (stop / objectif / durée)
   - régime de marché à partir du SPY
   Fonctions pures : aucune dépendance au serveur.
   ========================================================= */

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

const NaNs = (n) => new Array(n).fill(NaN);

function smaSeries(v, n) {
  const out = NaNs(v.length);
  let sum = 0;
  for (let i = 0; i < v.length; i++) {
    sum += v[i];
    if (i >= n) sum -= v[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

function emaSeries(v, n) {
  const k = 2 / (n + 1);
  const out = [];
  let e = v[0];
  for (let i = 0; i < v.length; i++) {
    e = i === 0 ? v[0] : v[i] * k + e * (1 - k);
    out.push(e);
  }
  return out;
}

function stdSeries(v, n, mean) {
  const out = NaNs(v.length);
  for (let i = n - 1; i < v.length; i++) {
    let s = 0;
    for (let k = i - n + 1; k <= i; k++) s += (v[k] - mean[i]) ** 2;
    out[i] = Math.sqrt(s / n);
  }
  return out;
}

function rsiSeries(v, n = 14) {
  const out = NaNs(v.length);
  if (v.length <= n) return out;
  let g = 0;
  let l = 0;
  for (let i = 1; i <= n; i++) {
    const d = v[i] - v[i - 1];
    if (d >= 0) g += d;
    else l -= d;
  }
  g /= n;
  l /= n;
  out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n;
    l = (l * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

function wilder(values, n, start) {
  const out = NaNs(values.length);
  let prev = 0;
  for (let i = start; i < start + n; i++) prev += values[i];
  out[start + n - 1] = prev;
  for (let i = start + n; i < values.length; i++) {
    prev = prev - prev / n + values[i];
    out[i] = prev;
  }
  return out;
}

/** Construit toutes les séries d'indicateurs d'un jeu de bougies. */
export function buildSeries(candles) {
  const n = candles.length;
  const close = candles.map((c) => c.close);
  const high = candles.map((c) => c.high);
  const low = candles.map((c) => c.low);
  const vol = candles.map((c) => c.volume || 0);
  const open = candles.map((c) => c.open);
  const time = candles.map((c) => c.time);

  const sma20 = smaSeries(close, 20);
  const sma50 = smaSeries(close, 50);
  const sma200 = smaSeries(close, 200);
  const e12 = emaSeries(close, 12);
  const e26 = emaSeries(close, 26);
  const line = e12.map((x, i) => x - e26[i]);
  const sig = emaSeries(line, 9);
  const macdHist = line.map((x, i) => x - sig[i]);
  const rsi = rsiSeries(close);

  // ATR et ADX (Wilder)
  const tr = NaNs(n);
  const pdm = NaNs(n);
  const ndm = NaNs(n);
  for (let i = 1; i < n; i++) {
    tr[i] = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
    const up = high[i] - high[i - 1];
    const dn = low[i - 1] - low[i];
    pdm[i] = up > dn && up > 0 ? up : 0;
    ndm[i] = dn > up && dn > 0 ? dn : 0;
  }
  const atr = NaNs(n);
  const adx = NaNs(n);
  if (n > 40) {
    const trS = wilder(tr, 14, 1);
    const pS = wilder(pdm, 14, 1);
    const nS = wilder(ndm, 14, 1);
    const dx = NaNs(n);
    for (let i = 14; i < n; i++) {
      atr[i] = trS[i] / 14;
      const pi = (100 * pS[i]) / trS[i];
      const ni = (100 * nS[i]) / trS[i];
      dx[i] = (100 * Math.abs(pi - ni)) / Math.max(1e-9, pi + ni);
    }
    let a = 0;
    for (let i = 14; i < 28; i++) a += dx[i];
    a /= 14;
    adx[27] = a;
    for (let i = 28; i < n; i++) {
      a = (a * 13 + dx[i]) / 14;
      adx[i] = a;
    }
  }

  // Bollinger 20, 2
  const sd = stdSeries(close, 20, sma20);
  const bbUpper = sma20.map((m, i) => m + 2 * sd[i]);
  const bbLower = sma20.map((m, i) => m - 2 * sd[i]);
  const bbPct = close.map((c, i) => (c - bbLower[i]) / Math.max(1e-9, bbUpper[i] - bbLower[i]));
  const bbWidth = bbUpper.map((u, i) => (u - bbLower[i]) / sma20[i]);

  // Stochastique 14, lissée sur 3
  const rawK = NaNs(n);
  for (let i = 13; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let k = i - 13; k <= i; k++) {
      hh = Math.max(hh, high[k]);
      ll = Math.min(ll, low[k]);
    }
    rawK[i] = hh === ll ? 50 : (100 * (close[i] - ll)) / (hh - ll);
  }
  const stochK = NaNs(n);
  for (let i = 15; i < n; i++) stochK[i] = (rawK[i] + rawK[i - 1] + rawK[i - 2]) / 3;

  // Volume relatif, Donchian (20 bougies précédentes), momentum, VWAP glissant (30)
  const volAvg = smaSeries(vol, 20);
  const volRatio = vol.map((v, i) => (volAvg[i] > 0 ? v / volAvg[i] : 1));
  const donHigh = NaNs(n);
  const donLow = NaNs(n);
  for (let i = 20; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let k = i - 20; k < i; k++) {
      hh = Math.max(hh, high[k]);
      ll = Math.min(ll, low[k]);
    }
    donHigh[i] = hh;
    donLow[i] = ll;
  }
  const roc20 = close.map((c, i) => (i >= 20 ? (c / close[i - 20] - 1) * 100 : NaN));
  const roc60 = close.map((c, i) => (i >= 60 ? (c / close[i - 60] - 1) * 100 : NaN));
  const vwap = NaNs(n);
  for (let i = 29; i < n; i++) {
    let pv = 0;
    let vv = 0;
    for (let k = i - 29; k <= i; k++) {
      const tp = (high[k] + low[k] + close[k]) / 3;
      pv += tp * vol[k];
      vv += vol[k];
    }
    vwap[i] = vv > 0 ? pv / vv : close[i];
  }

  // Séries supplémentaires (toutes calculées avec le passé seul, sans regard vers l'avenir).
  // Rang de la largeur des bandes de Bollinger sur 120 bougies (0 = très comprimé), OBV, tendances hebdo/mensuelle reconstruites.
  const bbRank = NaNs(n);
  for (let i = 120; i < n; i++) {
    if (!Number.isFinite(bbWidth[i])) continue;
    let below = 0;
    let cnt = 0;
    for (let k = i - 119; k <= i; k++) if (Number.isFinite(bbWidth[k])) { cnt += 1; if (bbWidth[k] <= bbWidth[i]) below += 1; }
    bbRank[i] = cnt ? below / cnt : NaN;
  }
  const obv = NaNs(n);
  obv[0] = 0;
  for (let i = 1; i < n; i++) obv[i] = obv[i - 1] + (close[i] > close[i - 1] ? vol[i] : close[i] < close[i - 1] ? -vol[i] : 0);
  const meanAt = (i, step, count) => {
    let sum = 0;
    for (let k = 0; k < count; k++) sum += close[i - k * step];
    return sum / count;
  };
  const wkMean = close.map((_, i) => (i >= 45 ? meanAt(i, 5, 10) : NaN)); // 10 clôtures hebdomadaires
  const moMean = close.map((_, i) => (i >= 105 ? meanAt(i, 21, 6) : NaN)); // 6 clôtures mensuelles
  const ret5 = close.map((c, i) => (i >= 5 ? c / close[i - 5] - 1 : NaN));
  const roc120 = close.map((c, i) => (i >= 120 ? c / close[i - 120] - 1 : NaN));
  const vol20 = NaNs(n);
  for (let i = 21; i < n; i++) {
    let m = 0;
    for (let k = i - 19; k <= i; k++) m += close[k] / close[k - 1] - 1;
    m /= 20;
    let v = 0;
    for (let k = i - 19; k <= i; k++) v += (close[k] / close[k - 1] - 1 - m) ** 2;
    vol20[i] = Math.sqrt(v / 19);
  }

  return { n, open, time, close, high, low, vol, bbRank, obv, wkMean, moMean, ret5, roc120, vol20, sma20, sma50, sma200, macdHist, rsi, atr, adx, bbPct, bbWidth, stochK, volRatio, donHigh, donLow, roc20, roc60, vwap };
}

/* ---------------------------------------------------------
   STRATÉGIES : (S, i) -> null | { sig, why, stopATR, targetATR, hold }
   sig entre -1 (vente forte) et +1 (achat fort)
   --------------------------------------------------------- */

const ok = (...v) => v.every((x) => Number.isFinite(x));

export const STRATEGIES = {
  trend(S, i) {
    const c = S.close[i];
    if (!ok(c, S.sma20[i], S.sma50[i], S.adx[i], S.atr[i])) return null;
    const m200 = S.sma200[i];
    const up = c > S.sma50[i] && S.sma20[i] > S.sma50[i] && (!Number.isFinite(m200) || c > m200);
    const dn = c < S.sma50[i] && S.sma20[i] < S.sma50[i] && (!Number.isFinite(m200) || c < m200);
    if (!up && !dn) return null;
    const dir = up ? 1 : -1;
    const why = [up ? 'MM20 > MM50 > MM200' : 'MM20 < MM50 < MM200'];
    let sig = 0.35;
    if (S.adx[i] > 22) { sig += 0.2; why.push(`ADX ${S.adx[i].toFixed(0)} (tendance installée)`); }
    if (S.macdHist[i] * dir > 0 && S.macdHist[i] * dir >= S.macdHist[i - 1] * dir) { sig += 0.2; why.push('MACD dans le sens'); }
    if ((dir > 0 && S.rsi[i] >= 50 && S.rsi[i] <= 70) || (dir < 0 && S.rsi[i] <= 50 && S.rsi[i] >= 30)) { sig += 0.1; why.push(`RSI ${S.rsi[i].toFixed(0)}`); }
    if ((dir > 0 && S.rsi[i] > 78) || (dir < 0 && S.rsi[i] < 22)) sig -= 0.25;
    if (S.roc60[i] * dir > 5) { sig += 0.1; why.push('momentum 60 j'); }
    return { sig: dir * clamp(sig, 0, 1), why, stopATR: 2, targetATR: 4, hold: 30 };
  },

  meanrev(S, i) {
    const c = S.close[i];
    if (!ok(c, S.rsi[i], S.bbPct[i], S.adx[i], S.atr[i], S.sma20[i])) return null;
    if (S.adx[i] > 30) return null; // tendance forte : on ne joue pas contre
    const m200 = S.sma200[i];
    if (S.rsi[i] < 30 && S.bbPct[i] < 0.08 && (!Number.isFinite(m200) || c > m200 * 0.96)) {
      const dist = clamp((S.sma20[i] - c) / S.atr[i], 1, 3);
      return {
        sig: clamp(0.5 + (30 - S.rsi[i]) / 40 + (S.stochK[i] < 15 ? 0.1 : 0), 0, 0.95),
        why: [`RSI ${S.rsi[i].toFixed(0)} survendu`, 'sous la bande de Bollinger basse', 'marché sans tendance forte'],
        stopATR: 1.5,
        targetATR: dist,
        hold: 8,
      };
    }
    if (S.rsi[i] > 70 && S.bbPct[i] > 0.92) {
      const dist = clamp((c - S.sma20[i]) / S.atr[i], 1, 3);
      return {
        sig: -clamp(0.45 + (S.rsi[i] - 70) / 40, 0, 0.9),
        why: [`RSI ${S.rsi[i].toFixed(0)} suracheté`, 'au-dessus de la bande de Bollinger haute', 'marché sans tendance forte'],
        stopATR: 1.5,
        targetATR: dist,
        hold: 8,
      };
    }
    return null;
  },

  breakout(S, i) {
    const c = S.close[i];
    if (!ok(c, S.donHigh[i], S.donLow[i], S.adx[i], S.atr[i])) return null;
    const vr = S.volRatio[i];
    if (vr < 1.4 || S.adx[i] < 15) return null;
    const bonus = clamp((vr - 1.4) / 3, 0, 0.25);
    if (c > S.donHigh[i]) {
      return { sig: clamp(0.5 + bonus + (S.sma50[i] > S.sma200[i] ? 0.1 : 0), 0, 1), why: ['cassure du plus haut 20 bougies', `volume ×${vr.toFixed(1)}`], stopATR: 1.8, targetATR: 4, hold: 15 };
    }
    if (c < S.donLow[i]) {
      return { sig: -clamp(0.5 + bonus + (S.sma50[i] < S.sma200[i] ? 0.1 : 0), 0, 1), why: ['cassure du plus bas 20 bougies', `volume ×${vr.toFixed(1)}`], stopATR: 1.8, targetATR: 4, hold: 15 };
    }
    return null;
  },

  momentum(S, i) {
    const c = S.close[i];
    if (!ok(c, S.roc60[i], S.sma50[i], S.atr[i])) return null;
    if (S.roc60[i] > 12 && c > S.sma50[i]) return { sig: clamp(0.35 + S.roc60[i] / 60, 0, 0.9), why: [`+${S.roc60[i].toFixed(0)} % sur 60 séances`, 'au-dessus de la MM50'], stopATR: 2.2, targetATR: 5, hold: 40 };
    if (S.roc60[i] < -12 && c < S.sma50[i]) return { sig: -clamp(0.35 + -S.roc60[i] / 60, 0, 0.9), why: [`${S.roc60[i].toFixed(0)} % sur 60 séances`, 'sous la MM50'], stopATR: 2.2, targetATR: 5, hold: 40 };
    return null;
  },

  /** Volatilité : compression des bandes puis expansion, dans le sens de la cassure et du flux de volume (OBV). */
  volatility(S, i) {
    const c = S.close[i];
    if (!ok(c, S.bbRank[i], S.bbRank[i - 3], S.atr[i], S.donHigh[i], S.donLow[i], S.obv[i - 10])) return null;
    const squeezed = Math.min(S.bbRank[i - 1], S.bbRank[i - 2], S.bbRank[i - 3]) < 0.2;
    if (!squeezed || S.bbRank[i] < S.bbRank[i - 1]) return null; // compression puis début d'expansion
    const obvUp = S.obv[i] > S.obv[i - 10];
    if (c > S.donHigh[i] || (c > S.sma20[i] && S.volRatio[i] > 1.3 && c > S.close[i - 1])) {
      if (c <= S.sma20[i]) return null;
      return { sig: clamp(0.45 + (obvUp ? 0.15 : 0) + (S.volRatio[i] > 1.5 ? 0.1 : 0), 0, 0.9), why: ['compression de volatilité puis expansion', obvUp ? 'flux de volume (OBV) acheteur' : 'OBV neutre', 'dans le sens haussier'], stopATR: 1.6, targetATR: 3.6, hold: 15 };
    }
    if (c < S.donLow[i] || (c < S.sma20[i] && S.volRatio[i] > 1.3 && c < S.close[i - 1])) {
      if (c >= S.sma20[i]) return null;
      return { sig: -clamp(0.45 + (!obvUp ? 0.15 : 0) + (S.volRatio[i] > 1.5 ? 0.1 : 0), 0, 0.9), why: ['compression de volatilité puis expansion', !obvUp ? 'flux de volume (OBV) vendeur' : 'OBV neutre', 'dans le sens baissier'], stopATR: 1.6, targetATR: 3.6, hold: 15 };
    }
    return null;
  },

  /** Multi-échelles : tendance journalière, hebdomadaire et mensuelle alignées, entrée sur repli dans le sens commun. */
  mtf(S, i) {
    const c = S.close[i];
    if (!ok(c, S.wkMean[i], S.moMean[i], S.sma20[i], S.sma50[i], S.rsi[i], S.atr[i])) return null;
    const d = S.sma20[i] > S.sma50[i] ? 1 : -1;
    const w = c > S.wkMean[i] ? 1 : -1;
    const m = c > S.moMean[i] ? 1 : -1;
    if (d !== w || w !== m) return null;
    const dipUp = d > 0 && S.rsi[i] < 52 && S.rsi[i] > 35 && c > S.sma50[i];
    const dipDn = d < 0 && S.rsi[i] > 48 && S.rsi[i] < 65 && c < S.sma50[i];
    if (!dipUp && !dipDn) return null;
    const why = ['journalier, hebdomadaire et mensuel alignés', `repli d'entrée (RSI ${S.rsi[i].toFixed(0)})`];
    let sig = 0.55 + (S.adx[i] > 20 ? 0.15 : 0);
    if (S.adx[i] > 20) why.push(`ADX ${S.adx[i].toFixed(0)}`);
    return { sig: d * clamp(sig, 0, 0.9), why, stopATR: 2, targetATR: 4.5, hold: 25 };
  },

  /** Quantitative : score composite (momentum 6 mois ajusté de la volatilité + retour à court terme + tendance). */
  quant(S, i) {
    const c = S.close[i];
    if (!ok(c, S.roc120[i], S.ret5[i], S.vol20[i], S.sma200[i], S.atr[i]) || !(S.vol20[i] > 0)) return null;
    const zMom = S.roc120[i] / (S.vol20[i] * Math.sqrt(120));
    const zRev = -S.ret5[i] / (S.vol20[i] * Math.sqrt(5));
    const zTrend = c > S.sma200[i] ? 0.5 : -0.5;
    const score = 0.5 * clamp(zMom, -2, 2) + 0.25 * clamp(zRev, -2, 2) + 0.25 * zTrend * 2;
    if (Math.abs(score) < 0.55) return null;
    return { sig: clamp(score / 1.6, -0.9, 0.9), why: [`score quantitatif ${score >= 0 ? '+' : ''}${score.toFixed(2)}`, `momentum 6 mois ajusté de la volatilité ${zMom.toFixed(1)}`, `retour court terme ${zRev.toFixed(1)}`], stopATR: 2, targetATR: 3.5, hold: 15 };
  },

  /** Scalping : à utiliser sur des bougies de 5 minutes. */
  scalp(S, i) {
    const c = S.close[i];
    if (!ok(c, S.vwap[i], S.atr[i], S.stochK[i], S.rsi[i])) return null;
    const dev = (c - S.vwap[i]) / S.atr[i];
    if (S.stochK[i] < 15 && S.rsi[i] < 35 && dev < -0.8) {
      return { sig: clamp(0.55 + Math.min(0.3, -dev / 6), 0, 0.9), why: ['rebond attendu vers le VWAP', `Stochastique ${S.stochK[i].toFixed(0)}`, `RSI ${S.rsi[i].toFixed(0)}`], stopATR: 0.9, targetATR: 1.4, hold: 18 };
    }
    if (S.stochK[i] > 85 && S.rsi[i] > 65 && dev > 0.8) {
      return { sig: -clamp(0.55 + Math.min(0.3, dev / 6), 0, 0.9), why: ['repli attendu vers le VWAP', `Stochastique ${S.stochK[i].toFixed(0)}`, `RSI ${S.rsi[i].toFixed(0)}`], stopATR: 0.9, targetATR: 1.4, hold: 18 };
    }
    if (ok(S.donHigh[i]) && c > S.donHigh[i] && S.volRatio[i] > 2) return { sig: 0.6, why: ['cassure 5 min sur fort volume', `volume ×${S.volRatio[i].toFixed(1)}`], stopATR: 1, targetATR: 1.6, hold: 18 };
    if (ok(S.donLow[i]) && c < S.donLow[i] && S.volRatio[i] > 2) return { sig: -0.6, why: ['cassure baissière 5 min sur fort volume', `volume ×${S.volRatio[i].toFixed(1)}`], stopATR: 1, targetATR: 1.6, hold: 18 };
    return null;
  },
};

export const SWING_STRATEGIES = ['trend', 'meanrev', 'breakout', 'momentum', 'volatility', 'mtf', 'quant'];

/* ---------------------------------------------------------
   SIMULATION SUR HISTORIQUE
   --------------------------------------------------------- */

/** Rejoue une stratégie. Retourne les trades { i, R } (R = multiple du risque initial). */
/* Coût d'un aller-retour en points de base : spread + glissement (slippage) + frais. */
export const DEFAULT_COST_BPS = { daily: 6, intraday: 9 };

/**
 * Simulation sans biais d'anticipation : le signal est calculé à la clôture de la bougie i,
 * l'entrée se fait à l'OUVERTURE de la bougie suivante, les stops/objectifs sont testés ensuite.
 * Frais, spread et glissement sont déduits (en multiples du risque R).
 */
export function simulate(S, name, minSig = 0.5, from = 210, opts = {}) {
  const sm = opts.stopMul ?? 1;
  const tm = opts.targetMul ?? 1;
  const hm = opts.holdMul ?? 1;
  const costBps = opts.costBps ?? DEFAULT_COST_BPS.daily;
  const fn = STRATEGIES[name];
  const trades = [];
  let i = from;

  while (i < S.n - 3) {
    const s = opts.sigs ? opts.sigs[i] : fn(S, i);
    if (!s || Math.abs(s.sig) < minSig || !(S.atr[i] > 0)) {
      i += 1;
      continue;
    }

    const dir = Math.sign(s.sig);
    const entry = Number.isFinite(S.open?.[i + 1]) ? S.open[i + 1] : S.close[i];
    const risk = s.stopATR * sm * S.atr[i];
    const stop = entry - dir * risk;
    const target = entry + dir * s.targetATR * tm * S.atr[i];
    const maxJ = Math.min(S.n - 1, i + 1 + Math.round(s.hold * hm));
    let R = null;
    let j = i + 1;

    for (; j <= maxJ; j++) {
      const hitStop = dir > 0 ? S.low[j] <= stop : S.high[j] >= stop;
      const hitTarget = dir > 0 ? S.high[j] >= target : S.low[j] <= target;
      if (hitStop) { R = -1; break; } // hypothèse prudente : si les deux sont touchés, le stop passe d'abord
      if (hitTarget) { R = (s.targetATR * tm) / (s.stopATR * sm); break; }
    }
    if (R === null) {
      j = maxJ;
      R = ((S.close[maxJ] - entry) * dir) / risk;
    }

    const costR = ((costBps / 10_000) * entry) / risk;
    trades.push({ i, p: i / S.n, dir, bars: j - i, R: R - costR, costR });
    i = j + 1;
  }

  return trades;
}

const toMs = (t) => (typeof t === 'number' ? (t > 1e11 ? t : t * 1000) : Date.parse(`${t}T00:00:00Z`));

/**
 * Indicateurs de performance d'une liste de trades (ordre chronologique approximatif).
 * Capital de référence 100 000 ; chaque trade risque riskPct du capital courant.
 */
export function metricsOf(trades, S, riskPct = 0.01, capital = 100_000) {
  const n = trades.length;
  if (!n) return null;
  const sorted = [...trades].sort((a, b) => a.p - b.p);
  let eq = capital;
  let peak = capital;
  let maxDD = 0;
  const rets = [];
  let gain = 0;
  let loss = 0;
  let wins = 0;
  let bars = 0;
  let costs = 0;

  for (const t of sorted) {
    const r = riskPct * t.R;
    eq *= 1 + r;
    rets.push(r);
    peak = Math.max(peak, eq);
    maxDD = Math.max(maxDD, 1 - eq / peak);
    if (t.R > 0) { gain += t.R; wins += 1; } else loss += -t.R;
    bars += t.bars;
    costs += t.costR;
  }

  const mean = rets.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  const down = Math.sqrt(rets.reduce((a, b) => a + Math.min(0, b) ** 2, 0) / n);

  const first = S?.time?.[Math.floor(sorted[0].p * S.n)];
  const last = S?.time?.[S.n - 1];
  const years = first !== undefined && last !== undefined ? Math.max(0.25, (toMs(last) - toMs(first)) / (365.25 * 86400_000)) : 1;
  const perYear = n / years;

  return {
    trades: n,
    totalReturn: round((eq / capital - 1) * 100, 1),
    annualized: round((Math.pow(eq / capital, 1 / years) - 1) * 100, 1),
    win: round((wins / n) * 100, 1),
    avgWinR: wins ? round(gain / wins, 2) : 0,
    avgLossR: n - wins ? round(-loss / (n - wins), 2) : 0,
    profitFactor: loss > 0 ? round(gain / loss, 2) : null,
    sharpe: sd > 0 ? round((mean / sd) * Math.sqrt(perYear), 2) : null,
    sortino: down > 0 ? round((mean / down) * Math.sqrt(perYear), 2) : null,
    maxDD: round(maxDD * 100, 1),
    volatility: round(sd * Math.sqrt(perYear) * 100, 1),
    exposure: S ? round(Math.min(100, (bars / S.n) * 100), 1) : null,
    costsR: round(costs, 1),
    avgR: round(sorted.reduce((a, t) => a + t.R, 0) / n, 3),
  };
}

/** Précalcule les signaux d'une stratégie sur toute la série (réutilisés par toutes les variantes de paramètres). */
export function precompute(S, name, from = 210) {
  const fn = STRATEGIES[name];
  const out = new Array(S.n).fill(null);
  for (let i = from; i < S.n - 2; i++) out[i] = fn(S, i);
  return out;
}

export function statsOf(trades) {
  const n = trades.length;
  if (!n) return { n: 0, win: 0, avgR: 0, sumR: 0 };
  const sum = trades.reduce((a, t) => a + t.R, 0);
  return { n, win: trades.filter((t) => t.R > 0).length / n, avgR: sum / n, sumR: sum };
}

/** Simulation de Monte-Carlo sur les multiples de risque : distribution du capital final et du pire repli. */
export function monteCarlo(Rs, riskPct, tradesPerPath = 60, paths = 800) {
  // paths peut aller jusqu'à plusieurs millions (boucle serrée, ~1 s par million de trajectoires de 60 trades)
  if (Rs.length < 20) return null;
  const finals = [];
  let ruin = 0;
  let deep = 0;

  for (let p = 0; p < paths; p++) {
    let eq = 1;
    let peak = 1;
    let worst = 0;
    for (let t = 0; t < tradesPerPath; t++) {
      eq *= 1 + riskPct * Rs[(Math.random() * Rs.length) | 0];
      peak = Math.max(peak, eq);
      worst = Math.max(worst, 1 - eq / peak);
    }
    finals.push(eq);
    if (worst > 0.25) ruin += 1;
    if (worst > 0.12) deep += 1;
  }

  finals.sort((a, b) => a - b);
  return {
    p5: round(finals[Math.floor(paths * 0.05)], 3),
    p50: round(finals[Math.floor(paths * 0.5)], 3),
    p95: round(finals[Math.floor(paths * 0.95)], 3),
    probDD12: round(deep / paths, 3),
    probDD25: round(ruin / paths, 3),
  };
}

/* ---------------------------------------------------------
   RÉGIME DE MARCHÉ (à partir du SPY journalier)
   --------------------------------------------------------- */

export function regimeOf(spyDaily) {
  const i = spyDaily.n - 1;
  const c = spyDaily.close[i];
  const atrPct = spyDaily.atr[i] / c;
  const bull = c > spyDaily.sma50[i] && spyDaily.sma50[i] > spyDaily.sma200[i];
  const bear = c < spyDaily.sma200[i];
  const volatile = atrPct > 0.017;

  return {
    name: bull ? 'haussier' : bear ? 'baissier' : 'neutre',
    volatile,
    atrPct: round(atrPct * 100, 2),
    // Biais structurel haussier (les marchés montent sur le long terme) sans interdire les ventes à découvert.
    longBias: bull ? 1.2 : bear ? 0.9 : 1.08,
    shortBias: bear ? 1.1 : bull ? 0.8 : 0.92,
    riskMult: volatile ? 0.7 : 1,
    maxLeverage: volatile || bear ? 1 : 3,
  };
}

/* ---------------------------------------------------------
   SECTEURS (limite de concentration)
   --------------------------------------------------------- */

const SECTORS = {
  tech: ['AAPL', 'MSFT', 'NVDA', 'AVGO', 'AMD', 'ORCL', 'CRM', 'ADBE', 'INTC', 'QCOM', 'CSCO', 'IBM', 'NOW', 'PLTR', 'PANW', 'CRWD', 'XLK', 'SMH', 'SOXX', 'QQQ'],
  conso: ['AMZN', 'TSLA', 'NFLX', 'META', 'GOOGL', 'UBER', 'ABNB', 'BKNG', 'DIS', 'KO', 'PEP', 'MCD', 'WMT', 'COST', 'NKE', 'PG', 'SBUX', 'SPOT', 'F', 'GM'],
  finance: ['JPM', 'BAC', 'GS', 'MS', 'V', 'MA', 'AXP', 'BLK', 'SCHW', 'XLF'],
  energie: ['XOM', 'CVX', 'COP', 'SLB', 'XLE', 'USO'],
  sante: ['LLY', 'JNJ', 'ABBV', 'MRK', 'PFE', 'UNH', 'AMGN', 'ISRG', 'XLV'],
  industrie: ['CAT', 'DE', 'BA', 'GE', 'HON', 'UPS', 'RTX', 'LMT'],
};

export const sectorOf = (symbol) => Object.entries(SECTORS).find(([, list]) => list.includes(symbol))?.[0] ?? EXTRA_RISK_SECTOR[symbol] ?? 'indices et autres';

/* ---------------------------------------------------------
   CONSEIL SYNTHÉTIQUE (affiché aux joueurs et utilisé par leur robot)
   --------------------------------------------------------- */

/** Combine les stratégies sur bougies journalières et horaires. */
export function advise(daily, hourly) {
  const picks = [];

  for (const [S, tf] of [[daily, 'jour'], [hourly, '1 h']]) {
    if (!S || S.n < 60) continue;
    const i = S.n - 1;
    for (const name of SWING_STRATEGIES) {
      const r = STRATEGIES[name](S, i);
      if (r) picks.push({ name, tf, ...r, atr: S.atr[i], price: S.close[i] });
    }
  }

  const d = daily && daily.n > 60 ? daily : null;
  const base = d ? d.close[d.n - 1] : hourly?.close[hourly.n - 1];

  if (!picks.length) {
    return { verdict: 'NEUTRE', score: 0, picks: [], reasons: ['Aucun signal net : le marché hésite.'], price: base ?? null, atr: d ? d.atr[d.n - 1] : null };
  }

  // Les signaux de même sens se renforcent, les signaux opposés s'annulent en partie.
  const sum = picks.reduce((a, p) => a + p.sig * (p.tf === 'jour' ? 1.2 : 0.8), 0);
  const score = clamp((sum / Math.max(1.5, picks.length)) * 100, -100, 100);
  const best = [...picks].sort((a, b) => Math.abs(b.sig) - Math.abs(a.sig))[0];

  const verdict = score >= 60 ? 'ACHAT FORT' : score >= 25 ? 'ACHAT' : score <= -60 ? 'VENTE FORTE' : score <= -25 ? 'VENTE' : 'NEUTRE';
  const dir = Math.sign(score);
  const atr = d ? d.atr[d.n - 1] : best.atr;

  return {
    verdict,
    score: Math.round(score),
    price: base,
    atr,
    stop: dir ? round(base - dir * best.stopATR * atr, 2) : null,
    target: dir ? round(base + dir * best.targetATR * atr, 2) : null,
    picks: picks.map((p) => ({ strategy: p.name, timeframe: p.tf, sig: round(p.sig, 2), why: p.why })),
    reasons: picks.flatMap((p) => p.why.map((w) => `${p.tf === 'jour' ? 'Jour' : '1 h'} · ${w}`)).slice(0, 8),
  };
}

/* ---------------------------------------------------------
   ACCÈS AUX DONNÉES AVEC CACHE (partagé par tous les robots)
   --------------------------------------------------------- */

const SERIES_TTL = { '1min': 30_000, '5min': 60_000, '15min': 150_000, '1h': 300_000, '1day': 1_800_000, '1week': 6 * 3600_000 };

export function createData(loadHistory) {
  const cache = new Map();

  return {
    /** { S, candles } pour un symbole et un intervalle. */
    async series(symbol, interval, last = 700) {
      const key = `${symbol}|${interval}`;
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < (SERIES_TTL[interval] ?? 120_000)) return hit.value;

      const body = await loadHistory(symbol, interval);
      const candles = (body.candles ?? []).slice(-last);
      const value = { S: buildSeries(candles), candles };
      cache.set(key, { at: Date.now(), value });
      if (cache.size > 700) cache.delete(cache.keys().next().value);
      return value;
    },
  };
}

/** Minutes écoulées depuis minuit à New York (ouverture 570, clôture 960). */
export function nyMinutes(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(now));
  const h = Number(parts.find((p) => p.type === 'hour').value) % 24;
  return h * 60 + Number(parts.find((p) => p.type === 'minute').value);
}
