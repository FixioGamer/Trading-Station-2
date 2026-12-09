/* =========================================================
   BIBLIOTHÈQUE DE STRATÉGIES (génome)
   Une stratégie = 1 à 4 CONDITIONS (« RSI < 30 », « prix > moyenne 200 », « compression des bandes »…)
   + un sens (achat / vente à découvert) + stop, objectif et durée maximale.
   Avec ~85 conditions, plus de 100 000 combinaisons existent. Warren en tire au hasard, croise et fait muter les meilleures,
   les teste sur des périodes d'entraînement puis sur deux périodes de validation jamais vues, et ne GARDE que celles qui
   résistent à plusieurs essais successifs sur des échantillons de valeurs différents (protection contre la chance : sur des
   milliers d'essais, quelques-uns réussissent toujours par hasard, d'où l'exigence de répétition).
   ========================================================= */

import { simulate } from './Engine.mjs';

const f = Number.isFinite;
const atoms = [];
const mk = (id, label, test) => atoms.push({ id, label, test });

for (const v of [20, 30, 40]) mk(`rsi<${v}`, `RSI < ${v}`, (S, i) => S.rsi[i] < v);
for (const v of [60, 70, 80]) mk(`rsi>${v}`, `RSI > ${v}`, (S, i) => S.rsi[i] > v);
for (const n of [20, 50, 200]) {
  mk(`px>sma${n}`, `prix > moyenne ${n}`, (S, i) => S[`sma${n}`][i] < S.close[i]);
  mk(`px<sma${n}`, `prix < moyenne ${n}`, (S, i) => S[`sma${n}`][i] > S.close[i]);
}
mk('sma20>50', 'moyenne 20 > moyenne 50', (S, i) => S.sma20[i] > S.sma50[i]);
mk('sma20<50', 'moyenne 20 < moyenne 50', (S, i) => S.sma20[i] < S.sma50[i]);
mk('sma50>200', 'moyenne 50 > moyenne 200', (S, i) => S.sma50[i] > S.sma200[i]);
mk('sma50<200', 'moyenne 50 < moyenne 200', (S, i) => S.sma50[i] < S.sma200[i]);
mk('macd>0', 'MACD positif', (S, i) => S.macdHist[i] > 0);
mk('macd<0', 'MACD négatif', (S, i) => S.macdHist[i] < 0);
mk('macd↑', 'MACD en hausse', (S, i) => S.macdHist[i] > S.macdHist[i - 1]);
mk('macd↓', 'MACD en baisse', (S, i) => S.macdHist[i] < S.macdHist[i - 1]);
for (const v of [18, 25, 32]) mk(`adx>${v}`, `ADX > ${v} (tendance forte)`, (S, i) => S.adx[i] > v);
mk('adx<18', 'ADX < 18 (marché sans tendance)', (S, i) => S.adx[i] < 18);
for (const v of [0.05, 0.2]) mk(`bb<${v}`, `bas des bandes de Bollinger (< ${v * 100} %)`, (S, i) => S.bbPct[i] < v);
for (const v of [0.8, 0.95]) mk(`bb>${v}`, `haut des bandes de Bollinger (> ${v * 100} %)`, (S, i) => S.bbPct[i] > v);
mk('squeeze', 'compression des bandes (volatilité faible)', (S, i) => S.bbRank[i] < 0.15);
mk('expansion', 'volatilité en expansion', (S, i) => S.bbRank[i] > 0.8);
mk('stoch<20', 'stochastique < 20', (S, i) => S.stochK[i] < 20);
mk('stoch>80', 'stochastique > 80', (S, i) => S.stochK[i] > 80);
for (const v of [1.5, 2.2]) mk(`vol>${v}`, `volume ×${v} la normale`, (S, i) => S.volRatio[i] > v);
mk('vol<0.7', 'volume faible', (S, i) => S.volRatio[i] < 0.7);
for (const v of [5, 10]) {
  mk(`roc20>${v}`, `hausse 20 j > ${v} %`, (S, i) => S.roc20[i] > v);
  mk(`roc20<-${v}`, `baisse 20 j > ${v} %`, (S, i) => S.roc20[i] < -v);
}
for (const v of [10, 20]) {
  mk(`roc60>${v}`, `hausse 60 j > ${v} %`, (S, i) => S.roc60[i] > v);
  mk(`roc60<-${v}`, `baisse 60 j > ${v} %`, (S, i) => S.roc60[i] < -v);
}
mk('roc120>25', 'hausse 6 mois > 25 %', (S, i) => S.roc120[i] > 0.25);
mk('roc120<-25', 'baisse 6 mois > 25 %', (S, i) => S.roc120[i] < -0.25);
for (const v of [0.03, 0.06]) {
  mk(`ret5>${v}`, `hausse 5 j > ${v * 100} %`, (S, i) => S.ret5[i] > v);
  mk(`ret5<-${v}`, `baisse 5 j > ${v * 100} %`, (S, i) => S.ret5[i] < -v);
}
mk('donUp', 'cassure du plus haut 20 j', (S, i) => S.close[i] > S.donHigh[i]);
mk('donDn', 'cassure du plus bas 20 j', (S, i) => S.close[i] < S.donLow[i]);
mk('obv↑', 'volume cumulé (OBV) en hausse', (S, i) => S.obv[i] > S.obv[i - 10]);
mk('obv↓', 'volume cumulé (OBV) en baisse', (S, i) => S.obv[i] < S.obv[i - 10]);
mk('px>wk', 'prix > moyenne hebdomadaire', (S, i) => S.close[i] > S.wkMean[i]);
mk('px<wk', 'prix < moyenne hebdomadaire', (S, i) => S.close[i] < S.wkMean[i]);
mk('px>mo', 'prix > moyenne mensuelle', (S, i) => S.close[i] > S.moMean[i]);
mk('px<mo', 'prix < moyenne mensuelle', (S, i) => S.close[i] < S.moMean[i]);
mk('px>vwap', 'prix > VWAP 30 j', (S, i) => S.close[i] > S.vwap[i]);
mk('px<vwap', 'prix < VWAP 30 j', (S, i) => S.close[i] < S.vwap[i]);
mk('atr>3%', 'forte volatilité (ATR > 3 %)', (S, i) => S.atr[i] / S.close[i] > 0.03);
mk('atr<1.5%', 'faible volatilité (ATR < 1,5 %)', (S, i) => S.atr[i] / S.close[i] < 0.015);
mk('up', 'séance haussière', (S, i) => S.close[i] > S.close[i - 1]);
mk('down', 'séance baissière', (S, i) => S.close[i] < S.close[i - 1]);
mk('nearHigh', 'clôture près du plus haut du jour', (S, i) => (S.close[i] - S.low[i]) / Math.max(1e-9, S.high[i] - S.low[i]) > 0.8);
mk('nearLow', 'clôture près du plus bas du jour', (S, i) => (S.close[i] - S.low[i]) / Math.max(1e-9, S.high[i] - S.low[i]) < 0.2);
mk('3up', '3 séances haussières de suite', (S, i) => S.close[i] > S.close[i - 1] && S.close[i - 1] > S.close[i - 2] && S.close[i - 2] > S.close[i - 3]);
mk('3down', '3 séances baissières de suite', (S, i) => S.close[i] < S.close[i - 1] && S.close[i - 1] < S.close[i - 2] && S.close[i - 2] < S.close[i - 3]);
mk('dip', 'repli dans une tendance (prix < moy. 20 mais > moy. 50)', (S, i) => S.close[i] < S.sma20[i] && S.close[i] > S.sma50[i]);
mk('bounce', 'rebond (prix > moy. 20 mais < moy. 50)', (S, i) => S.close[i] > S.sma20[i] && S.close[i] < S.sma50[i]);


// ---- Conditions supplémentaires : bougies, écarts, plus hauts/bas annuels, pentes, volatilité ----
const hi250 = new WeakMap();
const ext = (S, kind) => {
  let m = hi250.get(S);
  if (!m) hi250.set(S, (m = {}));
  if (!m[kind]) {
    const a = new Float32Array(S.n);
    for (let i = 0; i < S.n; i++) {
      let v = kind === 'hi' ? -Infinity : Infinity;
      for (let k = Math.max(0, i - 250); k <= i; k++) v = kind === 'hi' ? Math.max(v, S.high[k]) : Math.min(v, S.low[k]);
      a[i] = v;
    }
    m[kind] = a;
  }
  return m[kind];
};
for (const v of [0.02, 0.05, 0.1]) {
  mk(`h52<${v}`, `à moins de ${v * 100} % du plus haut annuel`, (S, i) => S.close[i] > ext(S, 'hi')[i] * (1 - v));
  mk(`l52<${v}`, `à moins de ${v * 100} % du plus bas annuel`, (S, i) => S.close[i] < ext(S, 'lo')[i] * (1 + v));
}
mk('far52', 'à plus de 25 % sous le plus haut annuel', (S, i) => S.close[i] < ext(S, 'hi')[i] * 0.75);
mk('gapUp', 'ouverture en hausse de plus de 2 %', (S, i) => S.open[i] > S.close[i - 1] * 1.02);
mk('gapDn', 'ouverture en baisse de plus de 2 %', (S, i) => S.open[i] < S.close[i - 1] * 0.98);
mk('inside', 'séance interne (dans la séance précédente)', (S, i) => S.high[i] < S.high[i - 1] && S.low[i] > S.low[i - 1]);
mk('bullEng', 'avalement haussier', (S, i) => S.close[i - 1] < S.open[i - 1] && S.close[i] > S.open[i] && S.close[i] > S.open[i - 1] && S.open[i] < S.close[i - 1]);
mk('bearEng', 'avalement baissier', (S, i) => S.close[i - 1] > S.open[i - 1] && S.close[i] < S.open[i] && S.close[i] < S.open[i - 1] && S.open[i] > S.close[i - 1]);
mk('hammer', 'marteau (longue mèche basse)', (S, i) => { const body = Math.abs(S.close[i] - S.open[i]); const low = Math.min(S.close[i], S.open[i]) - S.low[i]; return low > 2 * body && low > 0.5 * (S.high[i] - S.low[i]); });
mk('shooting', 'étoile filante (longue mèche haute)', (S, i) => { const body = Math.abs(S.close[i] - S.open[i]); const up = S.high[i] - Math.max(S.close[i], S.open[i]); return up > 2 * body && up > 0.5 * (S.high[i] - S.low[i]); });
mk('wide', 'grande séance (amplitude > 2 ATR)', (S, i) => S.high[i] - S.low[i] > 2 * S.atr[i]);
mk('narrow', 'petite séance (amplitude < 0,6 ATR)', (S, i) => S.high[i] - S.low[i] < 0.6 * S.atr[i]);
mk('atrUp', 'volatilité qui monte (ATR +30 % en 10 j)', (S, i) => S.atr[i] > S.atr[i - 10] * 1.3);
mk('atrDn', 'volatilité qui baisse (ATR −25 % en 10 j)', (S, i) => S.atr[i] < S.atr[i - 10] * 0.75);
mk('s200up', 'moyenne 200 orientée à la hausse', (S, i) => S.sma200[i] > S.sma200[i - 20]);
mk('s200dn', 'moyenne 200 orientée à la baisse', (S, i) => S.sma200[i] < S.sma200[i - 20]);
mk('s50up', 'moyenne 50 orientée à la hausse', (S, i) => S.sma50[i] > S.sma50[i - 10]);
mk('s50dn', 'moyenne 50 orientée à la baisse', (S, i) => S.sma50[i] < S.sma50[i - 10]);
mk('rsiUp', 'RSI en hausse sur 3 séances', (S, i) => S.rsi[i] > S.rsi[i - 3] + 5);
mk('rsiDn', 'RSI en baisse sur 3 séances', (S, i) => S.rsi[i] < S.rsi[i - 3] - 5);
mk('far20', 'prix > 8 % au-dessus de la moyenne 20', (S, i) => S.close[i] > S.sma20[i] * 1.08);
mk('under20', 'prix > 8 % sous la moyenne 20', (S, i) => S.close[i] < S.sma20[i] * 0.92);
mk('volDry', 'volume en assèchement (3 j < 0,7×)', (S, i) => S.volRatio[i] < 0.7 && S.volRatio[i - 1] < 0.7 && S.volRatio[i - 2] < 0.7);
mk('volClimax', 'volume extrême (> 3×) sur baisse', (S, i) => S.volRatio[i] > 3 && S.close[i] < S.close[i - 1]);
mk('volBurst', 'volume extrême (> 3×) sur hausse', (S, i) => S.volRatio[i] > 3 && S.close[i] > S.close[i - 1]);
mk('hh', 'plus haut et plus bas en hausse (2 séances)', (S, i) => S.high[i] > S.high[i - 1] && S.low[i] > S.low[i - 1] && S.high[i - 1] > S.high[i - 2]);
mk('ll', 'plus haut et plus bas en baisse (2 séances)', (S, i) => S.high[i] < S.high[i - 1] && S.low[i] < S.low[i - 1] && S.low[i - 1] < S.low[i - 2]);


// ---- Extension : ~70 conditions de plus (moyennes exponentielles, cassures sur plusieurs durées, croisements, écarts, séries) ----
const memo = new WeakMap();
const cached = (S, key, build) => {
  let m = memo.get(S);
  if (!m) memo.set(S, (m = {}));
  return m[key] ?? (m[key] = build());
};
const emaOf = (S, n) => cached(S, `ema${n}`, () => {
  const a = new Float32Array(S.n);
  const k = 2 / (n + 1);
  a[0] = S.close[0];
  for (let i = 1; i < S.n; i++) a[i] = S.close[i] * k + a[i - 1] * (1 - k);
  return a;
});
const rollMax = (S, n, field) => cached(S, `max${field}${n}`, () => {
  const a = new Float32Array(S.n);
  for (let i = 0; i < S.n; i++) { let v = -Infinity; for (let k = Math.max(0, i - n); k < i; k++) v = Math.max(v, S[field][k]); a[i] = v; }
  return a;
});
const rollMin = (S, n, field) => cached(S, `min${field}${n}`, () => {
  const a = new Float32Array(S.n);
  for (let i = 0; i < S.n; i++) { let v = Infinity; for (let k = Math.max(0, i - n); k < i; k++) v = Math.min(v, S[field][k]); a[i] = v; }
  return a;
});
for (const n of [9, 21, 50]) {
  mk(`px>ema${n}`, `prix > moyenne exponentielle ${n}`, (S, i) => S.close[i] > emaOf(S, n)[i]);
  mk(`px<ema${n}`, `prix < moyenne exponentielle ${n}`, (S, i) => S.close[i] < emaOf(S, n)[i]);
}
mk('ema9>21', 'moyenne exp. 9 > moyenne exp. 21', (S, i) => emaOf(S, 9)[i] > emaOf(S, 21)[i]);
mk('ema9<21', 'moyenne exp. 9 < moyenne exp. 21', (S, i) => emaOf(S, 9)[i] < emaOf(S, 21)[i]);
mk('ema9x21up', 'croisement haussier des moyennes exp. 9/21', (S, i) => emaOf(S, 9)[i] > emaOf(S, 21)[i] && emaOf(S, 9)[i - 1] <= emaOf(S, 21)[i - 1]);
mk('ema9x21dn', 'croisement baissier des moyennes exp. 9/21', (S, i) => emaOf(S, 9)[i] < emaOf(S, 21)[i] && emaOf(S, 9)[i - 1] >= emaOf(S, 21)[i - 1]);
for (const n of [5, 10, 60, 120]) {
  mk(`brk${n}`, `cassure du plus haut ${n} j`, (S, i) => S.close[i] > rollMax(S, n, 'high')[i]);
  mk(`brkdn${n}`, `cassure du plus bas ${n} j`, (S, i) => S.close[i] < rollMin(S, n, 'low')[i]);
}
for (const v of [0.02, 0.04]) {
  mk(`ret1>${v}`, `hausse du jour > ${v * 100} %`, (S, i) => S.close[i] > S.close[i - 1] * (1 + v));
  mk(`ret1<${v}`, `baisse du jour > ${v * 100} %`, (S, i) => S.close[i] < S.close[i - 1] * (1 - v));
}
mk('gapUp1', 'ouverture en hausse de plus de 1 %', (S, i) => S.open[i] > S.close[i - 1] * 1.01);
mk('gapDn1', 'ouverture en baisse de plus de 1 %', (S, i) => S.open[i] < S.close[i - 1] * 0.99);
mk('gapUp4', 'ouverture en hausse de plus de 4 %', (S, i) => S.open[i] > S.close[i - 1] * 1.04);
mk('gapDn4', 'ouverture en baisse de plus de 4 %', (S, i) => S.open[i] < S.close[i - 1] * 0.96);
mk('far50up', 'prix > 12 % au-dessus de la moyenne 50', (S, i) => S.close[i] > S.sma50[i] * 1.12);
mk('far50dn', 'prix > 12 % sous la moyenne 50', (S, i) => S.close[i] < S.sma50[i] * 0.88);
mk('far200up', 'prix > 25 % au-dessus de la moyenne 200', (S, i) => S.close[i] > S.sma200[i] * 1.25);
mk('far200dn', 'prix > 15 % sous la moyenne 200', (S, i) => S.close[i] < S.sma200[i] * 0.85);
mk('near50', 'prix à moins de 2 % de la moyenne 50', (S, i) => Math.abs(S.close[i] / S.sma50[i] - 1) < 0.02);
mk('near200', 'prix à moins de 3 % de la moyenne 200', (S, i) => Math.abs(S.close[i] / S.sma200[i] - 1) < 0.03);
for (const v of [25, 35]) mk(`rsi<${v}b`, `RSI < ${v} (seuil ${v})`, (S, i) => S.rsi[i] < v);
for (const v of [65, 75]) mk(`rsi>${v}b`, `RSI > ${v} (seuil ${v})`, (S, i) => S.rsi[i] > v);
mk('rsiX30', 'RSI repasse au-dessus de 30', (S, i) => S.rsi[i] > 30 && S.rsi[i - 1] <= 30);
mk('rsiX70', 'RSI repasse sous 70', (S, i) => S.rsi[i] < 70 && S.rsi[i - 1] >= 70);
mk('rsiX50up', 'RSI franchit 50 à la hausse', (S, i) => S.rsi[i] > 50 && S.rsi[i - 1] <= 50);
mk('rsiX50dn', 'RSI franchit 50 à la baisse', (S, i) => S.rsi[i] < 50 && S.rsi[i - 1] >= 50);
mk('pxX20up', 'prix repasse au-dessus de la moyenne 20', (S, i) => S.close[i] > S.sma20[i] && S.close[i - 1] <= S.sma20[i - 1]);
mk('pxX20dn', 'prix repasse sous la moyenne 20', (S, i) => S.close[i] < S.sma20[i] && S.close[i - 1] >= S.sma20[i - 1]);
mk('pxX50up', 'prix repasse au-dessus de la moyenne 50', (S, i) => S.close[i] > S.sma50[i] && S.close[i - 1] <= S.sma50[i - 1]);
mk('pxX50dn', 'prix repasse sous la moyenne 50', (S, i) => S.close[i] < S.sma50[i] && S.close[i - 1] >= S.sma50[i - 1]);
mk('golden', 'croix dorée récente (moy. 50 > 200 depuis moins de 10 j)', (S, i) => S.sma50[i] > S.sma200[i] && S.sma50[i - 10] <= S.sma200[i - 10]);
mk('death', 'croix de la mort récente (moy. 50 < 200 depuis moins de 10 j)', (S, i) => S.sma50[i] < S.sma200[i] && S.sma50[i - 10] >= S.sma200[i - 10]);
mk('bb<0', 'sous la bande basse de Bollinger', (S, i) => S.bbPct[i] < 0);
mk('bb>1', 'au-dessus de la bande haute de Bollinger', (S, i) => S.bbPct[i] > 1);
mk('adxUp', 'ADX en hausse (tendance qui se renforce)', (S, i) => S.adx[i] > S.adx[i - 5] + 2);
mk('adxDn', 'ADX en baisse (tendance qui s’essouffle)', (S, i) => S.adx[i] < S.adx[i - 5] - 2);
mk('macdXup', 'MACD passe au positif', (S, i) => S.macdHist[i] > 0 && S.macdHist[i - 1] <= 0);
mk('macdXdn', 'MACD passe au négatif', (S, i) => S.macdHist[i] < 0 && S.macdHist[i - 1] >= 0);
mk('stochXup', 'stochastique repasse au-dessus de 20', (S, i) => S.stochK[i] > 20 && S.stochK[i - 1] <= 20);
mk('stochXdn', 'stochastique repasse sous 80', (S, i) => S.stochK[i] < 80 && S.stochK[i - 1] >= 80);
mk('4up', '4 séances haussières de suite', (S, i) => S.close[i] > S.close[i - 1] && S.close[i - 1] > S.close[i - 2] && S.close[i - 2] > S.close[i - 3] && S.close[i - 3] > S.close[i - 4]);
mk('5down', '5 séances baissières de suite', (S, i) => S.close[i] < S.close[i - 1] && S.close[i - 1] < S.close[i - 2] && S.close[i - 2] < S.close[i - 3] && S.close[i - 3] < S.close[i - 4] && S.close[i - 4] < S.close[i - 5]);
mk('abovePrevHigh', 'clôture au-dessus du plus haut de la veille', (S, i) => S.close[i] > S.high[i - 1]);
mk('belowPrevLow', 'clôture sous le plus bas de la veille', (S, i) => S.close[i] < S.low[i - 1]);
mk('nr7', 'séance la plus étroite des 7 derniers jours', (S, i) => { const r = S.high[i] - S.low[i]; for (let k = 1; k < 7; k++) if (S.high[i - k] - S.low[i - k] <= r) return false; return true; });
mk('upperThird', 'clôture dans le tiers haut des 10 derniers jours', (S, i) => { const hi = rollMax(S, 10, 'high')[i]; const lo = rollMin(S, 10, 'low')[i]; return S.close[i] > lo + (hi - lo) * 0.67; });
mk('lowerThird', 'clôture dans le tiers bas des 10 derniers jours', (S, i) => { const hi = rollMax(S, 10, 'high')[i]; const lo = rollMin(S, 10, 'low')[i]; return S.close[i] < lo + (hi - lo) * 0.33; });
mk('volUp3', 'volume supérieur à la normale 3 jours de suite', (S, i) => S.volRatio[i] > 1.2 && S.volRatio[i - 1] > 1.2 && S.volRatio[i - 2] > 1.2);
mk('atr<1%', 'très faible volatilité (ATR < 1 %)', (S, i) => S.atr[i] / S.close[i] < 0.01);
mk('atr>5%', 'volatilité extrême (ATR > 5 %)', (S, i) => S.atr[i] / S.close[i] > 0.05);
mk('s20up', 'moyenne 20 orientée à la hausse', (S, i) => S.sma20[i] > S.sma20[i - 5]);
mk('s20dn', 'moyenne 20 orientée à la baisse', (S, i) => S.sma20[i] < S.sma20[i - 5]);
mk('stack', 'moyennes alignées à la hausse (prix > 20 > 50 > 200)', (S, i) => S.close[i] > S.sma20[i] && S.sma20[i] > S.sma50[i] && S.sma50[i] > S.sma200[i]);
mk('stackDn', 'moyennes alignées à la baisse (prix < 20 < 50 < 200)', (S, i) => S.close[i] < S.sma20[i] && S.sma20[i] < S.sma50[i] && S.sma50[i] < S.sma200[i]);
mk('roc20pos', 'momentum 20 j positif', (S, i) => S.roc20[i] > 0);
mk('roc20neg', 'momentum 20 j négatif', (S, i) => S.roc20[i] < 0);
mk('roc60pos', 'momentum 60 j positif', (S, i) => S.roc60[i] > 0);
mk('roc60neg', 'momentum 60 j négatif', (S, i) => S.roc60[i] < 0);

export const ATOMS = atoms;
const ATOM_BY_ID = new Map(atoms.map((a) => [a.id, a]));
export const ATOM_COUNT = atoms.length;

/** Tableau 0/1 d'une condition sur toute la série (calculé une fois par série puis réutilisé). */
const cache = new WeakMap();
export function atomArray(S, id) {
  let m = cache.get(S);
  if (!m) cache.set(S, (m = new Map()));
  let arr = m.get(id);
  if (!arr) {
    const a = ATOM_BY_ID.get(id);
    arr = new Uint8Array(S.n);
    for (let i = 5; i < S.n; i++) {
      try {
        arr[i] = a.test(S, i) ? 1 : 0; // une valeur manquante (NaN) donne false : la condition n'est pas remplie
      } catch {
        arr[i] = 0;
      }
    }
    m.set(id, arr);
  }
  return arr;
}

const STOPS = [0.8, 1.2, 1.6, 2, 2.5, 3];
const TARGETS = [1, 1.5, 2, 3, 4, 6];
const HOLDS = [3, 5, 8, 12, 20, 30];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const keyOf = (g) => `${[...g.atoms].sort().join('&')}|${g.dir}|${g.stop}|${g.target}|${g.hold}`;

export function randomGenome() {
  const r = Math.random();
  const k = r < 0.2 ? 1 : r < 0.55 ? 2 : r < 0.88 ? 3 : 4;
  const set = new Set();
  while (set.size < k) set.add(pick(atoms).id);
  return { atoms: [...set], dir: Math.random() < 0.6 ? 1 : -1, stop: pick(STOPS), target: pick(TARGETS), hold: pick(HOLDS) };
}

export function mutate(g) {
  const c = { atoms: [...g.atoms], dir: g.dir, stop: g.stop, target: g.target, hold: g.hold };
  const r = Math.random();
  if (r < 0.3) c.atoms[Math.floor(Math.random() * c.atoms.length)] = pick(atoms).id;
  else if (r < 0.45 && c.atoms.length < 4) c.atoms.push(pick(atoms).id);
  else if (r < 0.55 && c.atoms.length > 1) c.atoms.splice(Math.floor(Math.random() * c.atoms.length), 1);
  else if (r < 0.7) c.stop = pick(STOPS);
  else if (r < 0.85) c.target = pick(TARGETS);
  else if (r < 0.97) c.hold = pick(HOLDS);
  else c.dir = -c.dir;
  c.atoms = [...new Set(c.atoms)];
  return c;
}

export function crossover(a, b) {
  const pool = [...new Set([...a.atoms, ...b.atoms])].sort(() => Math.random() - 0.5);
  return { atoms: pool.slice(0, Math.min(4, Math.max(1, Math.round((a.atoms.length + b.atoms.length) / 2)))), dir: Math.random() < 0.5 ? a.dir : b.dir, stop: Math.random() < 0.5 ? a.stop : b.stop, target: Math.random() < 0.5 ? a.target : b.target, hold: Math.random() < 0.5 ? a.hold : b.hold };
}

export const describe = (g) =>
  `${g.dir > 0 ? 'Achat' : 'Vente à découvert'} quand ${g.atoms.map((id) => ATOM_BY_ID.get(id)?.label ?? id).join(' ET ')} · stop ${g.stop} ATR, objectif ${g.target} ATR, durée max ${g.hold} séances`;

/** Séries de signaux pour `simulate` : un même objet-signal réutilisé à chaque barre où toutes les conditions sont vraies. */
export function sigsOf(S, g) {
  const arrs = g.atoms.map((id) => atomArray(S, id));
  const sig = { sig: g.dir * 0.7, stopATR: g.stop, targetATR: g.target, hold: g.hold };
  const out = new Array(S.n).fill(null);
  for (let i = 210; i < S.n - 2; i++) {
    let ok = true;
    for (let k = 0; k < arrs.length; k++) if (!arrs[k][i]) { ok = false; break; }
    if (ok) out[i] = sig;
  }
  return out;
}

/** La stratégie est-elle déclenchée sur la DERNIÈRE barre ? (usage en direct) */
export function firesNow(S, g) {
  const i = S.n - 1;
  return g.atoms.every((id) => atomArray(S, id)[i] === 1);
}

const TRAIN_END = 0.6;
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * Évalue un génome sur une liste de séries : entraînement (60 % du temps) puis deux périodes de validation
 * (60-80 % et 80-100 %). Frais inclus (simulate déduit les coûts), entrée à l'ouverture suivante.
 */
export function evaluate(g, seriesList, costBps) {
  const tr = [];
  const a = [];
  const b = [];
  let symPos = 0;
  let symN = 0;
  let stressSum = 0;
  let stressN = 0;
  const rs = [];
  for (const S of seriesList) {
    const sigs = sigsOf(S, g);
    const trades = simulate(S, 'trend', 0.5, 210, { sigs, costBps });
    let v = 0;
    let nv = 0;
    for (const t of trades) {
      if (t.p < TRAIN_END) tr.push(t.R);
      else if (t.p < 0.8) { a.push(t.R); v += t.R; nv += 1; }
      else { b.push(t.R); v += t.R; nv += 1; }
      if (t.p >= TRAIN_END) rs.push(t.R);
      // période de stress : valeur à plus de 15 % sous son plus haut des 120 dernières séances (krach, bear market)
      let mx = 0;
      for (let k = Math.max(0, t.i - 120); k <= t.i; k++) if (S.close[k] > mx) mx = S.close[k];
      if (S.close[t.i] < mx * 0.85) { stressSum += t.R; stressN += 1; }
    }
    if (nv >= 3) { symN += 1; if (v > 0) symPos += 1; }
  }
  return { nTrain: tr.length, nA: a.length, nB: b.length, train: avg(tr), a: avg(a), b: avg(b), symShare: symN ? symPos / symN : 0, trades: tr.length + a.length + b.length, stressR: stressN >= 15 ? stressSum / stressN : null, stressN, rs };
}

/** Règle de sélection : bon à l'entraînement ET positif sur les deux périodes inédites, sur assez de trades et de valeurs. */
export const passes = (e) => e.nTrain >= 60 && e.nA >= 25 && e.nB >= 25 && e.train > 0.04 && e.a > 0.03 && e.b > 0.03 && e.symShare >= 0.52;
export const scoreOf = (e) => Math.min(e.a, e.b); // on classe sur la PIRE des deux validations
