/* =========================================================
   INDICE WARREN 0–100 (50 = neutre, 0 = pire, 100 = meilleur achat)
   Agrège tous les indicateurs disponibles + actualités + fondamentaux.
   Chaque composante vaut de -1 (très baissier) à +1 (très haussier) ; l'indice est la moyenne pondérée,
   étirée puis ramenée sur 0–100. Une composante dont la donnée manque est ignorée et signalée (jamais inventée).
   Les seuils des composantes sont des heuristiques classiques de l'analyse technique, pas des vérités :
   leur pouvoir prédictif réel est ce que l'entraînement de Warren mesure.
   ========================================================= */

import { STRATEGIES, SWING_STRATEGIES, clamp } from './engine.mjs';

const POS = /\b(beat|beats|surge|surges|soar|soars|rally|rallies|record|upgrade|upgraded|raises|raised|strong|jumps?|gains?|rises?|profit|growth|approval|approved|outperform|bullish|boost|rebound|tops|optimism|wins?|breakthrough|buyback|partnership|contract|adoption|inflows?|etf approval)\b/i;
const NEG = /\b(miss|misses|plunge|plunges|tumble|tumbles|downgrade|downgraded|lawsuit|probe|investigation|recall|cuts?|layoffs?|falls?|slump|warning|warns?|bankruptcy|fraud|tariffs?|sell-?off|crash|slides?|drops?|weak|recession|fears?|loss|losses|war|default|sanctions|halt|resigns?|delay|delays|delayed|ban|banned|fine|fined|hack|hacked|outflows?|liquidations?)\b/i;

export function sentimentOf(items, now = Date.now()) {
  let sum = 0;
  let weight = 0;
  const hits = [];
  for (const item of items.slice(0, 14)) {
    const age = now - item.time;
    const w = age < 3 * 3600_000 ? 1 : age < 12 * 3600_000 ? 0.6 : 0.3;
    const s = (POS.test(item.title) ? 1 : 0) - (NEG.test(item.title) ? 1 : 0);
    sum += s * w;
    weight += w;
    if (s !== 0 && hits.length < 3) hits.push({ s, title: item.title, recent: age < 6 * 3600_000 });
  }
  return { value: weight ? clamp((sum / weight) * 1.6, -1, 1) : 0, hits, n: items.length };
}

/** Valeurs liées au Bitcoin et aux cryptomonnaies : elles réagissent aux actualités crypto. */
export const CRYPTO_LINKED = new Set(['COIN', 'MSTR', 'HOOD', 'IBIT', 'FBTC', 'ETHA', 'BITO', 'SOFI', 'XYZ', 'PYPL', 'MARA', 'RIOT', 'CLSK']);

const rowVal = (table, key, k = 0) => table?.rows?.find((r) => r.key === key)?.values?.[k] ?? null;

/** Note fondamentale de -1 à +1 à partir des ratios et des comptes annuels (null si aucune donnée). */
export function fundamentalScore(fin, { price = null } = {}) {
  if (!fin?.available) return null;
  const r = fin.ratios ?? {};
  const why = [];
  let sum = 0;
  let n = 0;
  const add = (v, text) => { sum += v; n += 1; why.push(text); };

  if (r.pe != null) {
    if (r.pe <= 0) add(-0.6, `PER négatif (${r.pe.toFixed(1)}) : entreprise déficitaire`);
    else if (r.pe < 15) add(0.5, `PER bas (${r.pe.toFixed(1)})`);
    else if (r.pe < 28) add(0.1, `PER raisonnable (${r.pe.toFixed(1)})`);
    else if (r.pe < 45) add(-0.25, `PER élevé (${r.pe.toFixed(1)})`);
    else add(-0.5, `PER très élevé (${r.pe.toFixed(1)})`);
  }
  if (r.peg != null && r.peg > 0) add(r.peg < 1 ? 0.5 : r.peg < 2 ? 0.1 : -0.4, `PEG ${r.peg.toFixed(1)}`);
  if (r.netMargin != null) add(r.netMargin > 20 ? 0.6 : r.netMargin > 8 ? 0.25 : r.netMargin > 0 ? -0.1 : -0.6, `marge nette ${r.netMargin.toFixed(1)} %`);
  if (r.roe != null) add(r.roe > 20 ? 0.5 : r.roe > 10 ? 0.2 : r.roe > 0 ? -0.1 : -0.5, `ROE ${r.roe.toFixed(1)} %`);
  if (r.debtToEquity != null) add(r.debtToEquity > 2.5 ? -0.5 : r.debtToEquity > 1.2 ? -0.15 : 0.2, `dette / fonds propres ${r.debtToEquity.toFixed(1)}`);
  if (r.currentRatio != null) add(r.currentRatio < 1 ? -0.3 : 0.1, `ratio de liquidité ${r.currentRatio.toFixed(1)}`);

  const rev0 = rowVal(fin.annual?.income, 'revenue', 0);
  const rev1 = rowVal(fin.annual?.income, 'revenue', 1);
  if (rev0 != null && rev1 > 0) {
    const g = (rev0 / rev1 - 1) * 100;
    add(g > 15 ? 0.6 : g > 5 ? 0.3 : g > 0 ? 0 : -0.5, `chiffre d’affaires ${g >= 0 ? '+' : ''}${g.toFixed(1)} % sur un an`);
  }
  const ni0 = rowVal(fin.annual?.income, 'netIncome', 0);
  const ni1 = rowVal(fin.annual?.income, 'netIncome', 1);
  if (ni0 != null && ni1 != null && ni1 > 0) {
    const g = (ni0 / ni1 - 1) * 100;
    add(g > 15 ? 0.5 : g > 0 ? 0.2 : -0.4, `bénéfice net ${g >= 0 ? '+' : ''}${g.toFixed(0)} % sur un an`);
  }
  const fcf = rowVal(fin.annual?.cashflow, 'freeCF', 0);
  if (fcf != null) add(fcf > 0 ? 0.25 : -0.35, fcf > 0 ? 'flux de trésorerie libre positif' : 'flux de trésorerie libre négatif');

  // ---- Perspectives : bénéfices et chiffre d'affaires estimés par les analystes, dernières publications ----
  const E = fin.estimates;
  if (E) {
    const ys = E.years ?? [];
    const thisYear = new Date().getUTCFullYear();
    const cur = ys.find((y) => y.year === thisYear) ?? ys[0];
    const nxt = ys.find((y) => y.year === (cur?.year ?? thisYear) + 1);
    const prev = ys.find((y) => y.year === (cur?.year ?? thisYear) - 1);
    if (cur?.eps != null && nxt?.eps != null && cur.eps > 0) {
      const g = (nxt.eps / cur.eps - 1) * 100;
      add(g > 20 ? 0.6 : g > 8 ? 0.35 : g > 0 ? 0.05 : -0.5, `bénéfice par action attendu ${g >= 0 ? '+' : ''}${g.toFixed(0)} % en ${nxt.year}`);
    }
    if (cur?.revenue != null && nxt?.revenue != null && cur.revenue > 0) {
      const g = (nxt.revenue / cur.revenue - 1) * 100;
      add(g > 15 ? 0.5 : g > 5 ? 0.25 : g > 0 ? 0 : -0.4, `chiffre d’affaires attendu ${g >= 0 ? '+' : ''}${g.toFixed(0)} % en ${nxt.year}`);
    }
    if (price && nxt?.eps > 0) {
      const fpe = price / nxt.eps;
      add(fpe < 14 ? 0.5 : fpe < 25 ? 0.15 : fpe < 40 ? -0.2 : -0.45, `PER prévisionnel ${fpe.toFixed(1)} (bénéfice attendu ${nxt.year})`);
    } else if (price && cur?.eps > 0) {
      const fpe = price / cur.eps;
      add(fpe < 14 ? 0.5 : fpe < 25 ? 0.15 : fpe < 40 ? -0.2 : -0.45, `PER prévisionnel ${fpe.toFixed(1)}`);
    }
    const last = (E.results ?? [])[0];
    if (last?.epsActual != null && last.epsEstimate != null && Math.abs(last.epsEstimate) > 0.01) {
      const sp = ((last.epsActual - last.epsEstimate) / Math.abs(last.epsEstimate)) * 100;
      add(sp > 10 ? 0.5 : sp > 2 ? 0.3 : sp > -2 ? 0 : sp > -10 ? -0.3 : -0.55, `dernière publication : bénéfice ${sp >= 0 ? 'au-dessus' : 'sous'} les attentes (${sp >= 0 ? '+' : ''}${sp.toFixed(0)} %)`);
    }
    const rc = E.reco;
    if (rc) {
      const tot = rc.strongBuy + rc.buy + rc.hold + rc.sell + rc.strongSell;
      if (tot >= 5) {
        const m = (2 * rc.strongBuy + rc.buy - rc.sell - 2 * rc.strongSell) / tot; // -2 .. +2
        add(clamp(m / 1.5, -1, 1) * 0.5, `analystes : ${rc.strongBuy + rc.buy} achat / ${rc.hold} conserver / ${rc.sell + rc.strongSell} vente`);
      }
    }
  }

  if (!n) return null;
  return { value: clamp(sum / n, -1, 1), why: why.slice(0, 12), n, source: fin.sources?.ratios ?? fin.sources?.annual ?? null };
}

function ichimoku(S) {
  const n = S.n;
  if (n < 80) return null;
  const hi = (i, p) => { let m = -Infinity; for (let k = i - p + 1; k <= i; k++) m = Math.max(m, S.high[k]); return m; };
  const lo = (i, p) => { let m = Infinity; for (let k = i - p + 1; k <= i; k++) m = Math.min(m, S.low[k]); return m; };
  const tk = (i) => (hi(i, 9) + lo(i, 9)) / 2;
  const kj = (i) => (hi(i, 26) + lo(i, 26)) / 2;
  const i = n - 1;
  const j = i - 26;
  const spanA = (tk(j) + kj(j)) / 2;
  const spanB = (hi(j, 52) + lo(j, 52)) / 2;
  const top = Math.max(spanA, spanB);
  const bottom = Math.min(spanA, spanB);
  const c = S.close[i];
  const cloud = c > top ? 1 : c < bottom ? -1 : 0;
  const cross = tk(i) > kj(i) ? 1 : -1;
  return { value: 0.6 * cloud + 0.4 * cross, cloud, cross };
}

const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const fin = Number.isFinite;

export function fullScore({ daily: D, hourly: H, news = null, fundamentals = null, crypto = null }) {
  const comps = [];
  const missing = [];
  const add = (name, weight, value, text) => comps.push({ name, weight, value: clamp(value, -1, 1), text });

  if (!D || D.n < 120) return null;
  const i = D.n - 1;
  const c = D.close[i];

  // 1. Tendance
  if (fin(D.sma20[i]) && fin(D.sma50[i])) {
    let t = (c > D.sma20[i] ? 1 : -1) * 0.25 + (c > D.sma50[i] ? 1 : -1) * 0.25 + (D.sma20[i] > D.sma50[i] ? 1 : -1) * 0.125;
    if (fin(D.sma200[i])) t += (c > D.sma200[i] ? 1 : -1) * 0.25 + (D.sma50[i] > D.sma200[i] ? 1 : -1) * 0.125;
    else t *= 1.6;
    add('Tendance (moyennes mobiles 20/50/200)', 1.5, t, t > 0.3 ? 'prix et moyennes alignés à la hausse' : t < -0.3 ? 'prix et moyennes alignés à la baisse' : 'tendance mitigée');
  }
  // 2. Momentum
  if (fin(D.roc20[i]) && fin(D.roc60[i])) {
    const m = 0.4 * Math.tanh(D.roc20[i] / 8) + 0.35 * Math.tanh(D.roc60[i] / 15) + (fin(D.roc120[i]) ? 0.25 * Math.tanh((D.roc120[i] * 100) / 25) : 0);
    add('Momentum (20 / 60 / 120 séances)', 1.2, m, `${D.roc20[i] >= 0 ? '+' : ''}${D.roc20[i].toFixed(1)} % sur 20 j, ${D.roc60[i] >= 0 ? '+' : ''}${D.roc60[i].toFixed(1)} % sur 60 j`);
  }
  // 3. MACD
  if (fin(D.macdHist[i]) && fin(D.macdHist[i - 1])) add('MACD', 0.8, 0.6 * sgn(D.macdHist[i]) + 0.4 * sgn(D.macdHist[i] - D.macdHist[i - 1]), D.macdHist[i] > 0 ? 'histogramme positif' : 'histogramme négatif');
  // 4. RSI
  if (fin(D.rsi[i])) {
    const r = D.rsi[i];
    const v = r < 30 ? 0.4 : r < 45 ? -0.3 : r < 60 ? 0.3 : r < 70 ? 0.5 : r < 80 ? 0.1 : -0.4;
    add('RSI 14', 0.6, v, `RSI ${r.toFixed(0)}${r > 70 ? ' (suracheté)' : r < 30 ? ' (survendu)' : ''}`);
  }
  // 5. ADX
  if (fin(D.adx[i]) && fin(D.sma50[i])) {
    const dir = c > D.sma50[i] ? 1 : -1;
    add('Force de tendance (ADX)', 0.6, dir * clamp((D.adx[i] - 15) / 25, 0, 1), `ADX ${D.adx[i].toFixed(0)} : tendance ${D.adx[i] > 25 ? 'nette' : 'faible'}`);
  }
  // 6. Bollinger + stochastique
  if (fin(D.bbPct[i])) {
    const b = D.bbPct[i];
    let v = b > 0.95 ? -0.3 : b < 0.05 ? 0.3 : (b - 0.5) * 0.6;
    if (fin(D.stochK[i])) v += D.stochK[i] < 20 ? 0.2 : D.stochK[i] > 80 ? -0.2 : 0;
    add('Bandes de Bollinger / stochastique', 0.5, v, `position dans les bandes ${(b * 100).toFixed(0)} %`);
  }
  // 7. Volumes
  if (fin(D.obv[i - 20])) {
    const v = 0.5 * sgn(D.obv[i] - D.obv[i - 20]) + (D.volRatio[i] > 1.3 ? 0.5 * sgn(c - D.close[i - 1]) : 0);
    add('Volumes (OBV, volume relatif)', 0.7, v, D.obv[i] > D.obv[i - 20] ? 'flux de volume acheteur sur 20 j' : 'flux de volume vendeur sur 20 j');
  }
  // 8. VWAP
  if (fin(D.vwap[i]) && fin(D.atr[i]) && D.atr[i] > 0) add('Écart au VWAP 30 j', 0.4, (c - D.vwap[i]) / D.atr[i] / 2, c > D.vwap[i] ? 'au-dessus du prix moyen pondéré' : 'sous le prix moyen pondéré');
  // 9. Ichimoku
  const ich = ichimoku(D);
  if (ich) add('Ichimoku', 0.8, ich.value, `${ich.cloud > 0 ? 'au-dessus du' : ich.cloud < 0 ? 'sous le' : 'dans le'} nuage, Tenkan ${ich.cross > 0 ? '>' : '<'} Kijun`);
  // 10. Multi-échelles
  if (fin(D.wkMean[i]) && fin(D.moMean[i]) && fin(D.sma20[i]) && fin(D.sma50[i])) {
    const a = [D.sma20[i] > D.sma50[i], c > D.wkMean[i], c > D.moMean[i]].map((x) => (x ? 1 : -1));
    add('Alignement jour / semaine / mois', 1, (a[0] + a[1] + a[2]) / 3, `jour ${a[0] > 0 ? '↑' : '↓'} · semaine ${a[1] > 0 ? '↑' : '↓'} · mois ${a[2] > 0 ? '↑' : '↓'}`);
  }
  // 11. Consensus des stratégies
  {
    const sigs = SWING_STRATEGIES.map((n) => ({ n, r: STRATEGIES[n](D, i) })).filter((x) => x.r);
    const v = sigs.reduce((a, x) => a + x.r.sig, 0) / 2.5;
    add('Consensus des stratégies de Warren', 1.3, v, sigs.length ? sigs.map((x) => `${x.n} ${x.r.sig > 0 ? '+' : ''}${x.r.sig.toFixed(2)}`).join(' · ') : 'aucune stratégie ne se déclenche');
  }
  // 12. Court terme (1 h)
  if (H && H.n > 80 && fin(H.sma20[H.n - 1]) && fin(H.sma50[H.n - 1])) {
    const k = H.n - 1;
    const v = ((H.close[k] > H.sma20[k] ? 1 : -1) + (H.sma20[k] > H.sma50[k] ? 1 : -1) + sgn(H.macdHist[k])) / 3;
    add('Court terme (bougies 1 h)', 0.7, v, v > 0.3 ? 'haussier à l’heure' : v < -0.3 ? 'baissier à l’heure' : 'indécis à l’heure');
  } else missing.push('Court terme 1 h : historique intraday indisponible');

  // 13. Actualités
  if (news && news.n > 0) add('Actualités récentes', 1, news.value, news.hits.length ? `« ${news.hits[0].title.slice(0, 80)} »` : `${news.n} titres, ton neutre`);
  else missing.push('Actualités : aucun titre récent sur cette valeur');
  if (crypto && Math.abs(crypto.value) > 0.05) add('Actualités Bitcoin / crypto', 0.8, crypto.value, crypto.hits[0] ? `« ${crypto.hits[0].title.slice(0, 80)} »` : 'ton des actualités crypto');

  // 14. Fondamentaux
  if (fundamentals) add('Fondamentaux (résultats, ratios)', 1.2, fundamentals.value, fundamentals.why.slice(0, 3).join(' · '));
  else missing.push('Fondamentaux : indisponibles (clé FMP / Finnhub / Alpha Vantage absente, limite atteinte ou valeur non couverte)');

  const wsum = comps.reduce((a, x) => a + x.weight, 0);
  const mean = comps.reduce((a, x) => a + x.weight * x.value, 0) / wsum;
  const score = Math.round(clamp(50 + 50 * clamp(mean * 1.5, -1, 1), 0, 100));
  const label = score >= 75 ? 'ACHAT FORT' : score >= 60 ? 'ACHAT' : score > 40 ? 'NEUTRE' : score > 25 ? 'VENTE' : 'VENTE FORTE';

  return {
    score,
    label,
    components: comps.map((x) => ({ name: x.name, weight: x.weight, score: Math.round(50 + 50 * x.value), text: x.text })),
    missing,
    volatilityPct: fin(D.atr[i]) ? Math.round((D.atr[i] / c) * 1000) / 10 : null,
  };
}
