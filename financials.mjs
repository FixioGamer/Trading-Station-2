/* =========================================================
   FICHE FINANCIÈRE COMPLÈTE : /api/financials?symbol=AAPL
   compte de résultat, bilan, flux de trésorerie (annuel + trimestriel) et ratios (PER…).

   Plusieurs fournisseurs avec bascule automatique quand l'un atteint sa limite
   journalière ou ne couvre pas la valeur / la période :
     1. Financial Modeling Prep  (FMP_API_KEY)        annuel (trimestriel selon l'offre)
     2. Alpha Vantage            (ALPHAVANTAGE_API_KEY) annuel + trimestriel, 25 appels/jour
     3. Finnhub                  (FINNHUB_API_KEY)     annuel (états déclarés), ratios

   Résultat gardé 12 h en mémoire : une valeur consultée n'utilise le quota qu'une fois.

   Dans server.mjs :
     import { registerFinancials } from './financials.mjs';
     registerFinancials(app, { symbolSet: SYMBOL_SET });
   ========================================================= */

const UA = 'Mozilla/5.0 (compatible; Meridian/1.0)';
const TTL_MS = 12 * 3600_000;

class LimitError extends Error {}

const providers = {
  fmp: { label: 'Financial Modeling Prep', key: 'FMP_API_KEY', blockedUntil: 0 },
  alphavantage: { label: 'Alpha Vantage', key: 'ALPHAVANTAGE_API_KEY', blockedUntil: 0 },
  finnhub: { label: 'Finnhub', key: 'FINNHUB_API_KEY', blockedUntil: 0 },
};

const midnight = () => {
  const d = new Date();
  d.setUTCHours(24, 0, 5, 0);
  return d.getTime();
};

const usable = (name) => Boolean(process.env[providers[name].key]) && Date.now() >= providers[name].blockedUntil;

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 429) throw new LimitError('limite atteinte');
  if (res.status === 402 || res.status === 403) throw new Error('non inclus dans l’offre');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const num = (v) => {
  if (v === null || v === undefined || v === '' || v === 'None' || v === '-') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/* ----- lignes normalisées ----- */

const LINES = {
  income: [
    ['revenue', 'Chiffre d’affaires'],
    ['costOfRevenue', 'Coût des ventes'],
    ['grossProfit', 'Marge brute'],
    ['rd', 'Recherche et développement'],
    ['sga', 'Frais commerciaux et généraux'],
    ['operatingIncome', 'Résultat d’exploitation'],
    ['ebitda', 'EBITDA'],
    ['pretax', 'Résultat avant impôt'],
    ['tax', 'Impôts'],
    ['netIncome', 'Résultat net'],
    ['eps', 'BPA dilué ($)'],
  ],
  balance: [
    ['cash', 'Trésorerie'],
    ['receivables', 'Créances clients'],
    ['inventory', 'Stocks'],
    ['currentAssets', 'Actifs courants'],
    ['totalAssets', 'Total des actifs'],
    ['currentLiabilities', 'Dettes courantes'],
    ['longTermDebt', 'Dette à long terme'],
    ['totalLiabilities', 'Total des dettes'],
    ['equity', 'Capitaux propres'],
  ],
  cashflow: [
    ['operatingCF', 'Flux d’exploitation'],
    ['capex', 'Investissements (capex)'],
    ['investingCF', 'Flux d’investissement'],
    ['financingCF', 'Flux de financement'],
    ['freeCF', 'Flux de trésorerie libre'],
    ['dividends', 'Dividendes versés'],
    ['buybacks', 'Rachats d’actions'],
  ],
};

const table = (kind, periods) => ({
  kind,
  periods: periods.map((p) => p.label),
  rows: LINES[kind].map(([key, label]) => ({ key, label, values: periods.map((p) => p.v[key] ?? null) })),
});

const abs = (v) => (v === null ? null : Math.abs(v));

/* ----- FMP ----- */

const FMP_MAP = {
  income: (r) => ({
    revenue: num(r.revenue), costOfRevenue: num(r.costOfRevenue), grossProfit: num(r.grossProfit),
    rd: num(r.researchAndDevelopmentExpenses), sga: num(r.sellingGeneralAndAdministrativeExpenses),
    operatingIncome: num(r.operatingIncome), ebitda: num(r.ebitda), pretax: num(r.incomeBeforeTax),
    tax: num(r.incomeTaxExpense), netIncome: num(r.netIncome), eps: num(r.epsDiluted ?? r.epsdiluted ?? r.eps),
  }),
  balance: (r) => ({
    cash: num(r.cashAndCashEquivalents), receivables: num(r.netReceivables ?? r.accountsReceivables), inventory: num(r.inventory),
    currentAssets: num(r.totalCurrentAssets), totalAssets: num(r.totalAssets), currentLiabilities: num(r.totalCurrentLiabilities),
    longTermDebt: num(r.longTermDebt), totalLiabilities: num(r.totalLiabilities), equity: num(r.totalStockholdersEquity ?? r.totalEquity),
  }),
  cashflow: (r) => ({
    operatingCF: num(r.netCashProvidedByOperatingActivities ?? r.operatingCashFlow), capex: num(r.capitalExpenditure),
    investingCF: num(r.netCashProvidedByInvestingActivities), financingCF: num(r.netCashProvidedByFinancingActivities),
    freeCF: num(r.freeCashFlow), dividends: abs(num(r.commonDividendsPaid ?? r.netDividendsPaid)), buybacks: abs(num(r.commonStockRepurchased)),
  }),
};

const FMP_ENDPOINT = { income: 'income-statement', balance: 'balance-sheet-statement', cashflow: 'cash-flow-statement' };

async function fmpStatements(symbol, freq) {
  const key = process.env.FMP_API_KEY;
  const out = {};
  for (const kind of ['income', 'balance', 'cashflow']) {
    const data = await getJson(
      `https://financialmodelingprep.com/stable/${FMP_ENDPOINT[kind]}?symbol=${encodeURIComponent(symbol)}&period=${freq === 'annual' ? 'annual' : 'quarter'}&limit=${freq === 'annual' ? 5 : 8}&apikey=${key}`,
    );
    if (!Array.isArray(data) || !data.length) throw new Error('aucune donnée');
    out[kind] = table(
      kind,
      data.map((r) => ({
        label: freq === 'annual' ? String(r.fiscalYear ?? r.calendarYear ?? String(r.date).slice(0, 4)) : `${r.period ?? 'T'} ${r.fiscalYear ?? String(r.date).slice(0, 4)}`,
        v: FMP_MAP[kind](r),
      })),
    );
  }
  return out;
}

async function fmpRatios(symbol) {
  const key = process.env.FMP_API_KEY;
  const [r, m] = await Promise.all([
    getJson(`https://financialmodelingprep.com/stable/ratios-ttm?symbol=${encodeURIComponent(symbol)}&apikey=${key}`).catch(() => null),
    getJson(`https://financialmodelingprep.com/stable/key-metrics-ttm?symbol=${encodeURIComponent(symbol)}&apikey=${key}`).catch(() => null),
  ]);
  const a = Array.isArray(r) ? r[0] ?? {} : {};
  const b = Array.isArray(m) ? m[0] ?? {} : {};
  if (!Object.keys(a).length && !Object.keys(b).length) throw new Error('aucune donnée');
  const f = (...vals) => vals.map(num).find((v) => v !== null) ?? null;
  const pct = (v) => (v === null ? null : v * 100);
  return {
    pe: f(a.priceToEarningsRatioTTM, a.peRatioTTM), ps: f(a.priceToSalesRatioTTM), pb: f(a.priceToBookRatioTTM),
    evEbitda: f(b.evToEBITDATTM, a.enterpriseValueMultipleTTM), peg: f(a.priceToEarningsGrowthRatioTTM, a.pegRatioTTM),
    dividendYield: pct(f(a.dividendYieldTTM)), grossMargin: pct(f(a.grossProfitMarginTTM)), operatingMargin: pct(f(a.operatingProfitMarginTTM)),
    netMargin: pct(f(a.netProfitMarginTTM)), roe: pct(f(b.returnOnEquityTTM, a.returnOnEquityTTM)), roa: pct(f(b.returnOnAssetsTTM, a.returnOnAssetsTTM)),
    currentRatio: f(a.currentRatioTTM, b.currentRatioTTM), debtToEquity: f(a.debtToEquityRatioTTM, a.debtEquityRatioTTM),
    marketCap: f(b.marketCap),
  };
}

/* ----- Alpha Vantage ----- */

const AV_FN = { income: 'INCOME_STATEMENT', balance: 'BALANCE_SHEET', cashflow: 'CASH_FLOW' };
const AV_MAP = {
  income: (r) => ({
    revenue: num(r.totalRevenue), costOfRevenue: num(r.costOfRevenue), grossProfit: num(r.grossProfit),
    rd: num(r.researchAndDevelopment), sga: num(r.sellingGeneralAndAdministrative), operatingIncome: num(r.operatingIncome),
    ebitda: num(r.ebitda), pretax: num(r.incomeBeforeTax), tax: num(r.incomeTaxExpense), netIncome: num(r.netIncome), eps: null,
  }),
  balance: (r) => ({
    cash: num(r.cashAndCashEquivalentsAtCarryingValue), receivables: num(r.currentNetReceivables), inventory: num(r.inventory),
    currentAssets: num(r.totalCurrentAssets), totalAssets: num(r.totalAssets), currentLiabilities: num(r.totalCurrentLiabilities),
    longTermDebt: num(r.longTermDebt), totalLiabilities: num(r.totalLiabilities), equity: num(r.totalShareholderEquity),
  }),
  cashflow: (r) => {
    const op = num(r.operatingCashflow);
    const capex = num(r.capitalExpenditures);
    return {
      operatingCF: op, capex: capex === null ? null : -Math.abs(capex), investingCF: num(r.cashflowFromInvestment),
      financingCF: num(r.cashflowFromFinancing), freeCF: op !== null && capex !== null ? op - Math.abs(capex) : null,
      dividends: abs(num(r.dividendPayout)), buybacks: abs(num(r.paymentsForRepurchaseOfCommonStock)),
    };
  },
};

async function avStatements(symbol, freq) {
  const key = process.env.ALPHAVANTAGE_API_KEY;
  const out = {};
  for (const kind of ['income', 'balance', 'cashflow']) {
    const data = await getJson(`https://www.alphavantage.co/query?function=${AV_FN[kind]}&symbol=${encodeURIComponent(symbol)}&apikey=${key}`);
    if (data.Note || data.Information) throw new LimitError('quota');
    const list = (freq === 'annual' ? data.annualReports : data.quarterlyReports) ?? [];
    if (!list.length) throw new Error('aucune donnée');
    out[kind] = table(
      kind,
      list.slice(0, freq === 'annual' ? 5 : 8).map((r) => {
        const d = String(r.fiscalDateEnding);
        const q = Math.ceil(Number(d.slice(5, 7)) / 3);
        return { label: freq === 'annual' ? d.slice(0, 4) : `T${q} ${d.slice(0, 4)}`, v: AV_MAP[kind](r) };
      }),
    );
  }
  return out;
}

/* ----- Finnhub ----- */

const pickConcept = (list, names) => {
  for (const n of names) {
    const hit = list.find((x) => String(x.concept).replace(/^[a-z-]+_/i, '') === n);
    if (hit && num(hit.value) !== null) return num(hit.value);
  }
  return null;
};

async function finnhubStatements(symbol) {
  const key = process.env.FINNHUB_API_KEY;
  const data = await getJson(`https://finnhub.io/api/v1/stock/financials-reported?symbol=${encodeURIComponent(symbol)}&freq=annual&token=${key}`);
  const reports = (data.data ?? []).slice(0, 5);
  if (!reports.length) throw new Error('aucune donnée');

  const rows = reports.map((r) => {
    const ic = r.report?.ic ?? [];
    const bs = r.report?.bs ?? [];
    const cf = r.report?.cf ?? [];
    const revenue = pickConcept(ic, ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'RevenueFromContractWithCustomerIncludingAssessedTax']);
    const cost = pickConcept(ic, ['CostOfRevenue', 'CostOfGoodsAndServicesSold']);
    const op = pickConcept(cf, ['NetCashProvidedByUsedInOperatingActivities']);
    const capex = pickConcept(cf, ['PaymentsToAcquirePropertyPlantAndEquipment']);
    return {
      year: String(r.year),
      income: {
        revenue, costOfRevenue: cost, grossProfit: pickConcept(ic, ['GrossProfit']) ?? (revenue !== null && cost !== null ? revenue - cost : null),
        rd: pickConcept(ic, ['ResearchAndDevelopmentExpense']), sga: pickConcept(ic, ['SellingGeneralAndAdministrativeExpense']),
        operatingIncome: pickConcept(ic, ['OperatingIncomeLoss']), ebitda: null,
        pretax: pickConcept(ic, ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest', 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments']),
        tax: pickConcept(ic, ['IncomeTaxExpenseBenefit']), netIncome: pickConcept(ic, ['NetIncomeLoss', 'ProfitLoss']),
        eps: pickConcept(ic, ['EarningsPerShareDiluted']),
      },
      balance: {
        cash: pickConcept(bs, ['CashAndCashEquivalentsAtCarryingValue']), receivables: pickConcept(bs, ['AccountsReceivableNetCurrent']),
        inventory: pickConcept(bs, ['InventoryNet']), currentAssets: pickConcept(bs, ['AssetsCurrent']), totalAssets: pickConcept(bs, ['Assets']),
        currentLiabilities: pickConcept(bs, ['LiabilitiesCurrent']), longTermDebt: pickConcept(bs, ['LongTermDebtNoncurrent', 'LongTermDebt']),
        totalLiabilities: pickConcept(bs, ['Liabilities']), equity: pickConcept(bs, ['StockholdersEquity']),
      },
      cashflow: {
        operatingCF: op, capex: capex === null ? null : -Math.abs(capex), investingCF: pickConcept(cf, ['NetCashProvidedByUsedInInvestingActivities']),
        financingCF: pickConcept(cf, ['NetCashProvidedByUsedInFinancingActivities']), freeCF: op !== null && capex !== null ? op - Math.abs(capex) : null,
        dividends: abs(pickConcept(cf, ['PaymentsOfDividends', 'PaymentsOfDividendsCommonStock'])), buybacks: abs(pickConcept(cf, ['PaymentsForRepurchaseOfCommonStock'])),
      },
    };
  });

  const out = {};
  for (const kind of ['income', 'balance', 'cashflow']) out[kind] = table(kind, rows.map((r) => ({ label: r.year, v: r[kind] })));
  return out;
}

async function finnhubRatios(symbol) {
  const key = process.env.FINNHUB_API_KEY;
  const data = await getJson(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(symbol)}&metric=all&token=${key}`);
  const m = data.metric ?? {};
  if (!Object.keys(m).length) throw new Error('aucune donnée');
  return {
    pe: num(m.peTTM ?? m.peBasicExclExtraTTM), ps: num(m.psTTM), pb: num(m.pbQuarterly ?? m.pbAnnual), evEbitda: num(m['currentEv/freeCashFlowTTM']),
    peg: null, dividendYield: num(m.dividendYieldIndicatedAnnual), grossMargin: num(m.grossMarginTTM), operatingMargin: num(m.operatingMarginTTM),
    netMargin: num(m.netProfitMarginTTM), roe: num(m.roeTTM), roa: num(m.roaTTM), currentRatio: num(m.currentRatioQuarterly),
    debtToEquity: num(m['totalDebt/totalEquityQuarterly']), marketCap: num(m.marketCapitalization) === null ? null : num(m.marketCapitalization) * 1e6,
    beta: num(m.beta), high52: num(m['52WeekHigh']), low52: num(m['52WeekLow']), revenueGrowth: num(m.revenueGrowthTTMYoy), epsTTM: num(m.epsTTM),
  };
}


/* ----- Estimations des analystes, dernières publications, recommandations ----- */

async function fmpEstimates(symbol) {
  const key = process.env.FMP_API_KEY;
  const [est, earn] = await Promise.all([
    getJson(`https://financialmodelingprep.com/stable/analyst-estimates?symbol=${encodeURIComponent(symbol)}&period=annual&page=0&limit=8&apikey=${key}`).catch(() => null),
    getJson(`https://financialmodelingprep.com/stable/earnings?symbol=${encodeURIComponent(symbol)}&limit=8&apikey=${key}`).catch(() => null),
  ]);
  const thisYear = new Date().getUTCFullYear();
  const years = (Array.isArray(est) ? est : [])
    .map((r) => ({ year: Number(String(r.date).slice(0, 4)), revenue: num(r.revenueAvg), eps: num(r.epsAvg), netIncome: num(r.netIncomeAvg), ebitda: num(r.ebitdaAvg), analysts: num(r.numAnalystsEps ?? r.numberAnalystEstimatedEps) }))
    .filter((r) => r.year >= thisYear - 1 && r.year <= thisYear + 3)
    .sort((a, b) => a.year - b.year);
  const results = (Array.isArray(earn) ? earn : [])
    .filter((r) => num(r.epsActual) !== null)
    .map((r) => ({ date: String(r.date), epsActual: num(r.epsActual), epsEstimate: num(r.epsEstimated), revenueActual: num(r.revenueActual), revenueEstimate: num(r.revenueEstimated) }))
    .slice(0, 6);
  if (!years.length && !results.length) throw new Error('aucune donnée');
  return { years, results };
}

async function finnhubEstimates(symbol) {
  const key = process.env.FINNHUB_API_KEY;
  const [earn, rec] = await Promise.all([
    getJson(`https://finnhub.io/api/v1/stock/earnings?symbol=${encodeURIComponent(symbol)}&limit=6&token=${key}`).catch(() => null),
    getJson(`https://finnhub.io/api/v1/stock/recommendation?symbol=${encodeURIComponent(symbol)}&token=${key}`).catch(() => null),
  ]);
  const results = (Array.isArray(earn) ? earn : []).filter((r) => num(r.actual) !== null).map((r) => ({ date: String(r.period), epsActual: num(r.actual), epsEstimate: num(r.estimate), revenueActual: null, revenueEstimate: null }));
  const r0 = Array.isArray(rec) ? rec[0] : null;
  const reco = r0 ? { strongBuy: r0.strongBuy ?? 0, buy: r0.buy ?? 0, hold: r0.hold ?? 0, sell: r0.sell ?? 0, strongSell: r0.strongSell ?? 0, period: r0.period } : null;
  if (!results.length && !reco) throw new Error('aucune donnée');
  return { years: [], results, reco };
}

/* ----- orchestration avec bascule ----- */

async function tryChain(steps) {
  const errors = [];
  for (const [name, fn] of steps) {
    if (!usable(name)) continue;
    try {
      return { source: providers[name].label, value: await fn() };
    } catch (error) {
      errors.push(`${providers[name].label} : ${error.message}`);
      if (error instanceof LimitError) {
        providers[name].blockedUntil = name === 'alphavantage' ? midnight() : Date.now() + 90_000;
        console.warn(`Finances : ${providers[name].label} a atteint sa limite, bascule sur le suivant.`);
      }
    }
  }
  return { source: null, value: null, errors };
}

const cache = new Map();
const inflight = new Map();

async function build(symbol) {
  const [annual, quarterly, ratios, estimates, finnEst] = await Promise.all([
    tryChain([['fmp', () => fmpStatements(symbol, 'annual')], ['alphavantage', () => avStatements(symbol, 'annual')], ['finnhub', () => finnhubStatements(symbol)]]),
    tryChain([['fmp', () => fmpStatements(symbol, 'quarter')], ['alphavantage', () => avStatements(symbol, 'quarter')]]),
    tryChain([['fmp', () => fmpRatios(symbol)], ['finnhub', () => finnhubRatios(symbol)]]),
    tryChain([['fmp', () => fmpEstimates(symbol)]]),
    tryChain([['finnhub', () => finnhubEstimates(symbol)]]),
  ]);
  const est = estimates.value || finnEst.value ? { years: estimates.value?.years ?? [], results: estimates.value?.results?.length ? estimates.value.results : finnEst.value?.results ?? [], reco: finnEst.value?.reco ?? null } : null;

  const configured = Object.values(providers).some((p) => process.env[p.key]);

  return {
    symbol,
    available: Boolean(annual.value || quarterly.value || ratios.value),
    updatedAt: Date.now(),
    sources: { annual: annual.source, quarterly: quarterly.source, ratios: ratios.source },
    annual: annual.value,
    quarterly: quarterly.value,
    ratios: ratios.value,
    estimates: est,
    message: !configured
      ? 'Aucune clé de données financières : ajoute FMP_API_KEY (ou FINNHUB_API_KEY / ALPHAVANTAGE_API_KEY) dans le .env.'
      : !(annual.value || quarterly.value || ratios.value)
        ? 'Données financières indisponibles pour cette valeur (limite atteinte ou valeur non couverte).'
        : '',
  };
}

/** Fiche financière pour les autres modules (Warren, indice 0–100). Quota protégé : au plus N récupérations par heure. */
const budget = { slot: 0, n: 0 };
export async function getFinancials(symbol, { allowFetch = true } = {}) {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.body;
  if (!allowFetch) return null;
  const slot = Math.floor(Date.now() / 3600_000);
  if (budget.slot !== slot) { budget.slot = slot; budget.n = 0; }
  if (budget.n >= (Number(process.env.FUNDAMENTALS_PER_HOUR) || 40)) return null;
  budget.n += 1;
  if (!inflight.has(symbol)) inflight.set(symbol, build(symbol).finally(() => inflight.delete(symbol)));
  const body = await inflight.get(symbol);
  if (body.available) cache.set(symbol, { at: Date.now(), body });
  return body.available ? body : null;
}

export function registerFinancials(app, { symbolSet } = {}) {
  app.get('/api/financials', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const symbol = String(req.query.symbol || '').toUpperCase();
    if (symbolSet && !symbolSet.has(symbol)) return res.status(400).json({ error: 'Instrument inconnu.' });

    const hit = cache.get(symbol);
    if (hit && Date.now() - hit.at < TTL_MS) return res.json(hit.body);

    try {
      if (!inflight.has(symbol)) inflight.set(symbol, build(symbol).finally(() => inflight.delete(symbol)));
      const body = await inflight.get(symbol);
      if (body.available) cache.set(symbol, { at: Date.now(), body });
      res.json(body);
    } catch (error) {
      res.status(502).json({ error: `Finances indisponibles : ${error.message}` });
    }
  });
}
