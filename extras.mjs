/* =========================================================
   EXTRAS SERVEUR
   - /api/company : fiche entreprise (Financial Modeling Prep, FMP_API_KEY)
   - /api/news    : actualités mondiales / marchés / par valeur (flux RSS, sans clé)
   - /api/backup + /api/restore : sauvegarde signée du compte, pour récupérer
     un portefeuille si l'hébergeur efface le disque (voir plus bas)

   Dans server.mjs :
     import { registerExtras } from './extras.mjs';
     ...
     registerExtras(app, { symbolSet: SYMBOL_SET, accounts, dirty, auth });   // avant « await initStorage(); »

   La signature utilise BACKUP_SECRET (ou, à défaut, ALPACA_SECRET_KEY).
   ========================================================= */

import crypto from 'node:crypto';
import { warrenDb } from './warrenstore.mjs';

const UA = 'Mozilla/5.0 (compatible; TradingStation/1.0)';

/* =========================================================
   FICHES ENTREPRISES
   ========================================================= */

const COMPANY_TTL_MS = 12 * 3600_000;
const companyCache = new Map();
const companyInflight = new Map();

const apiKey = () => process.env.FMP_API_KEY || '';

const num = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const first = (obj, ...keys) => {
  for (const key of keys) {
    const value = obj?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return null;
};

const percent = (value) => {
  const n = num(value);
  return n === null ? null : n * 100;
};

async function fmp(endpoint, params) {
  const url = new URL(`https://financialmodelingprep.com/stable/${endpoint}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  url.searchParams.set('apikey', apiKey());

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const data = await response.json().catch(() => null);

  if (!response.ok || data === null || (!Array.isArray(data) && data['Error Message'])) {
    throw new Error(data?.['Error Message'] || `FMP : erreur ${response.status}`);
  }

  return Array.isArray(data) ? data[0] ?? null : data;
}

async function buildCompany(symbol) {
  const results = await Promise.allSettled([
    fmp('profile', { symbol }),
    fmp('ratios-ttm', { symbol }),
    fmp('key-metrics-ttm', { symbol }),
    fmp('income-statement', { symbol, limit: 1 }),
  ]);

  const [p, r, k, i] = results.map((result) => (result.status === 'fulfilled' ? result.value : null));

  if (!p && !r && !k && !i) {
    const failed = results.find((result) => result.status === 'rejected');
    throw new Error(failed?.reason?.message || 'aucune donnée');
  }

  return {
    symbol,
    available: true,
    source: 'Financial Modeling Prep',
    fetchedAt: Date.now(),
    profile: {
      name: first(p, 'companyName'),
      ceo: first(p, 'ceo'),
      sector: first(p, 'sector'),
      industry: first(p, 'industry'),
      country: first(p, 'country'),
      city: first(p, 'city'),
      employees: num(first(p, 'fullTimeEmployees')),
      website: first(p, 'website'),
      description: first(p, 'description'),
      exchange: first(p, 'exchange', 'exchangeFullName'),
      ipoDate: first(p, 'ipoDate'),
      isEtf: Boolean(p?.isEtf),
    },
    metrics: {
      marketCap: num(first(p, 'marketCap') ?? first(k, 'marketCap', 'marketCapTTM')),
      beta: num(first(p, 'beta')),
      pe: num(first(r, 'priceToEarningsRatioTTM', 'peRatioTTM')),
      priceToSales: num(first(r, 'priceToSalesRatioTTM')),
      priceToBook: num(first(r, 'priceToBookRatioTTM')),
      eps: num(first(i, 'eps', 'epsdiluted', 'epsDiluted')),
      dividendYield: percent(first(r, 'dividendYieldTTM')),
      grossMargin: percent(first(r, 'grossProfitMarginTTM')),
      netMargin: percent(first(r, 'netProfitMarginTTM')),
      debtToEquity: num(first(r, 'debtToEquityRatioTTM', 'debtEquityRatioTTM')),
      roe: percent(first(k, 'returnOnEquityTTM')),
      revenue: num(first(i, 'revenue')),
      netIncome: num(first(i, 'netIncome')),
      fiscalYear: first(i, 'fiscalYear', 'calendarYear') ?? (i?.date ? String(i.date).slice(0, 4) : null),
    },
  };
}

async function loadCompany(symbol) {
  const cached = companyCache.get(symbol);
  if (cached && Date.now() - cached.at < COMPANY_TTL_MS) return cached.body;
  if (companyInflight.has(symbol)) return companyInflight.get(symbol);

  const promise = buildCompany(symbol)
    .then((body) => {
      companyCache.set(symbol, { at: Date.now(), body });
      return body;
    })
    .finally(() => companyInflight.delete(symbol));

  companyInflight.set(symbol, promise);
  return promise;
}

/* =========================================================
   ACTUALITÉS (flux RSS)
   ========================================================= */

/* Reuters, AP et Bloomberg ne proposent plus de flux RSS publics : leurs titres passent par
   Google Actualités (flux « google: true »). Pour ceux-là, le texte de l'article n'est pas lisible
   automatiquement (la dépêche s'ouvre sur le site de l'agence). */
const gnews = (query, publisher = null, lang = 'en') => ({
  name: publisher,
  lang,
  google: true,
  publisher,
  url: `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:1d`)}&hl=${lang === 'fr' ? 'fr&gl=FR&ceid=FR:fr' : 'en-US&gl=US&ceid=US:en'}`,
});

const SITES_MARKETS = '(site:reuters.com OR site:bloomberg.com OR site:wsj.com OR site:ft.com OR site:cnbc.com OR site:barrons.com)';

const FEEDS = {
  /* Géopolitique : seulement le monde qui peut bouger les marchés (guerres, sanctions, élections, énergie). */
  geo: [
    gnews('site:reuters.com/world', 'Reuters'),
    gnews('site:apnews.com', 'Associated Press'),
    gnews('(war OR sanctions OR ceasefire OR tariffs OR election OR summit OR missile) site:bloomberg.com', 'Bloomberg'),
    { name: 'BBC News', lang: 'en', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
    { name: 'Al Jazeera', lang: 'en', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
    { name: 'France 24', lang: 'fr', url: 'https://www.france24.com/fr/rss' },
    { name: 'Le Monde', lang: 'fr', url: 'https://www.lemonde.fr/international/rss_full.xml' },
    { name: 'franceinfo', lang: 'fr', url: 'https://www.francetvinfo.fr/monde.rss' },
  ],
  /* Macroéconomie : banques centrales, inflation, emploi, croissance, taux, énergie, devises. */
  macro: [
    gnews('(Fed OR ECB OR inflation OR "interest rates" OR jobs OR GDP OR recession OR "Treasury yields" OR oil) site:reuters.com', 'Reuters'),
    gnews('(Fed OR ECB OR inflation OR "rate" OR economy OR yields OR dollar) site:bloomberg.com', 'Bloomberg'),
    gnews('(économie OR inflation OR BCE OR Fed OR taux OR croissance OR chômage) site:lesechos.fr', 'Les Échos', 'fr'),
    { name: 'CNBC Économie', lang: 'en', url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html' },
    { name: 'WSJ Économie', lang: 'en', url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml' },
    { name: 'Financial Times', lang: 'en', url: 'https://www.ft.com/rss/home' },
    { name: 'BBC Business', lang: 'en', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
    { name: 'Le Monde Économie', lang: 'fr', url: 'https://www.lemonde.fr/economie/rss_full.xml' },
  ],
  /* Microéconomie : entreprises (résultats, fusions, produits, justice, directions, secteurs). */
  micro: [
    gnews('(earnings OR guidance OR acquisition OR merger OR downgrade OR upgrade OR layoffs OR IPO OR antitrust) site:reuters.com', 'Reuters'),
    gnews('(earnings OR shares OR deal OR stock OR CEO) site:bloomberg.com', 'Bloomberg'),
    gnews('(résultats OR action OR rachat OR bourse) site:lesechos.fr', 'Les Échos', 'fr'),
    { name: 'CNBC', lang: 'en', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
    { name: 'WSJ Marchés', lang: 'en', url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml' },
    { name: 'MarketWatch', lang: 'en', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
    { name: 'Le Monde Économie', lang: 'fr', url: 'https://www.lemonde.fr/economie/rss_full.xml' },
  ],
};
FEEDS.world = FEEDS.geo;
FEEDS.markets = [...FEEDS.macro, ...FEEDS.micro];

/* ----- entreprises, secteurs, pays détectés dans les titres ----- */

const COMPANIES = [
  ['AAPL', 'Apple', 'Technologie'], ['MSFT', 'Microsoft', 'Technologie'], ['NVDA', 'Nvidia', 'Technologie'], ['AMZN', 'Amazon', 'Consommation'],
  ['GOOGL', 'Alphabet|Google', 'Communication'], ['META', 'Meta Platforms|Facebook|Instagram', 'Communication'], ['TSLA', 'Tesla', 'Consommation'],
  ['AVGO', 'Broadcom', 'Technologie'], ['AMD', 'AMD|Advanced Micro Devices', 'Technologie'], ['NFLX', 'Netflix', 'Communication'], ['ORCL', 'Oracle', 'Technologie'],
  ['CRM', 'Salesforce', 'Technologie'], ['ADBE', 'Adobe', 'Technologie'], ['PLTR', 'Palantir', 'Technologie'], ['UBER', 'Uber', 'Industrie'],
  ['JPM', 'JPMorgan|JP Morgan', 'Finance'], ['BAC', 'Bank of America', 'Finance'], ['GS', 'Goldman Sachs', 'Finance'], ['MS', 'Morgan Stanley', 'Finance'],
  ['V', 'Visa', 'Finance'], ['MA', 'Mastercard', 'Finance'], ['BLK', 'BlackRock', 'Finance'], ['XOM', 'Exxon', 'Énergie'], ['CVX', 'Chevron', 'Énergie'],
  ['LLY', 'Eli Lilly|Lilly', 'Santé'], ['JNJ', 'Johnson & Johnson', 'Santé'], ['UNH', 'UnitedHealth', 'Santé'], ['ABBV', 'AbbVie', 'Santé'], ['PFE', 'Pfizer', 'Santé'],
  ['MRK', 'Merck', 'Santé'], ['WMT', 'Walmart', 'Consommation'], ['COST', 'Costco', 'Consommation'], ['KO', 'Coca-Cola', 'Consommation'], ['PEP', 'PepsiCo', 'Consommation'],
  ['PG', 'Procter & Gamble', 'Consommation'], ['MCD', 'McDonald', 'Consommation'], ['NKE', 'Nike', 'Consommation'], ['SBUX', 'Starbucks', 'Consommation'],
  ['CAT', 'Caterpillar', 'Industrie'], ['BA', 'Boeing', 'Industrie'], ['GE', 'General Electric|GE Aerospace', 'Industrie'], ['RTX', 'RTX|Raytheon', 'Industrie'],
  ['LMT', 'Lockheed', 'Industrie'], ['DIS', 'Disney', 'Communication'], ['INTC', 'Intel', 'Technologie'], ['QCOM', 'Qualcomm', 'Technologie'], ['IBM', 'IBM', 'Technologie'],
  ['CSCO', 'Cisco', 'Technologie'], ['MC.PA', 'LVMH|Louis Vuitton', 'Consommation'], ['TTE.PA', 'TotalEnergies', 'Énergie'], ['AIR.PA', 'Airbus', 'Industrie'],
  ['OR.PA', 'L.Oréal', 'Consommation'], ['BNP.PA', 'BNP Paribas', 'Finance'], ['SAN.PA', 'Sanofi', 'Santé'], ['RMS.PA', 'Hermès', 'Consommation'],
].map(([symbol, names, sector]) => ({ symbol, sector, re: new RegExp(`\\b(${names})\\b`, 'i') }));

const SECTOR_KW = [
  ['Énergie', /\b(oil|crude|brent|opec|gas|energy|pétrole|gaz|énergie)\b/i],
  ['Finance', /\b(bank|banks|banking|lender|insurer|insurance|banque|assurance)\b/i],
  ['Technologie', /\b(chip|chips|semiconductor|software|cloud|ai|artificial intelligence|intelligence artificielle|puce)\b/i],
  ['Santé', /\b(drug|pharma|biotech|fda|vaccine|medicine|santé|médicament)\b/i],
  ['Industrie', /\b(aerospace|defense|defence|airline|aviation|manufacturing|industrial|défense)\b/i],
  ['Immobilier', /\b(housing|real estate|mortgage|property|immobilier)\b/i],
  ['Matières premières', /\b(gold|silver|copper|lithium|steel|wheat|or|cuivre)\b/i],
];

const COUNTRY_KW = [
  ['US', /\b(u\.s\.|us|united states|wall street|fed|federal reserve|washington|white house|trump|biden|états-unis)\b/i],
  ['EU', /\b(euro zone|eurozone|ecb|europe|european|brussels|zone euro|bce)\b/i],
  ['FR', /\b(france|french|paris|macron|français|cac 40)\b/i],
  ['DE', /\b(germany|german|berlin|dax|allemagne)\b/i],
  ['GB', /\b(britain|british|uk|london|bank of england|royaume-uni)\b/i],
  ['CN', /\b(china|chinese|beijing|yuan|chine)\b/i],
  ['JP', /\b(japan|japanese|tokyo|boj|nikkei|yen|japon)\b/i],
  ['RU', /\b(russia|russian|moscow|kremlin|putin|russie)\b/i],
  ['UA', /\b(ukraine|ukrainian|kyiv|zelensky)\b/i],
  ['IL', /\b(israel|israeli|gaza|hamas|tel aviv)\b/i],
  ['IR', /\b(iran|iranian|tehran)\b/i],
];

function enrich(item) {
  const text = `${item.title} ${item.summary ?? ''}`;
  const symbols = item.symbols ?? COMPANIES.filter((c) => c.re.test(text)).map((c) => c.symbol).slice(0, 4);
  const first = COMPANIES.find((c) => c.symbol === symbols[0]);
  const sector = first?.sector ?? SECTOR_KW.find(([, re]) => re.test(text))?.[0] ?? null;
  const countries = COUNTRY_KW.filter(([, re]) => re.test(text)).map(([code]) => code).slice(0, 3);
  return { ...item, symbols, sector, countries };
}

/* ----- importance ----- */

const SOURCE_TIER = { Reuters: 3, Bloomberg: 3, 'Associated Press': 2.5, 'Financial Times': 3, 'WSJ Économie': 2.5, 'WSJ Marchés': 2.5, CNBC: 2.2, 'CNBC Économie': 2.2, 'Les Échos': 2.2, 'BBC News': 2, 'BBC Business': 2, 'The Guardian': 1.6, 'Al Jazeera': 1.6, 'France 24': 1.6, 'Le Monde': 2, 'Le Monde Économie': 2, franceinfo: 1.4, MarketWatch: 1.2 };

const FLUFF = /\b(nfl|nba|nhl|mlb|soccer|football|tennis|golf|f1|formula 1|olympic|oscars?|grammy|emmys?|celebrity|kardashian|taylor swift|royal family|prince|princess|horoscope|recipe|travel|vacation|fashion|dating|wedding|divorce|lottery|powerball|game of the week|movie review|box office|tv show|netflix series|should you (buy|invest)|best stocks? to buy|stocks? to buy now|motley fool|zacks|\$\d+ (million|billion)? in (ai|stocks)|retire(ment)? (savings|tips)|mortgage rates today|how to|here'?s why|you need to know|sport|rugby|ligue 1|télé|recette|météo|horoscope|jeux?|cinéma|série)\b/i;

// Titres « conseils » et appâts à clics : ce ne sont pas des actualités.
const CLICKBAIT = /(\b(should|could|would) (you|investors?|i) (buy|invest|sell|own|hold)|\bis it (a good time|time|too late) to\b|\bfaut-il\b|\bdois-je\b|\bwhat (to|you need to) (know|expect|watch)\b|\btop \d+\b|\b\d+ (best|top|reasons|ways|things|stocks|etfs?|dividend|cheap|under)\b|\b(stocks?|etfs?|funds?) (to|you can) (buy|own|hold|watch)\b|\bbuy (and hold )?forever\b|\bmillionaire|\bpassive income\b|\bprice prediction\b|\bwill .{0,40} (hit|reach|soar to) \$\d+ by\b|\bin 20(26|27|28|30)\?|\bbest (stocks?|etfs?|crypto|ai)\b|\bnext (nvidia|big thing)\b|\bwarren buffett.{0,30}(buy|favorite|portfolio)|\bmotley fool\b|\bzacks\b|\bseeking alpha\b|\bsponsored\b|\bopinion:|\bpodcast\b|\bhoroscope\b|\bquiz\b|\bwhy .{0,40} (could|might|may) (be|become) .{0,30}(buy|winner)|\b(prévisions?|prédictions?) (pour )?20(26|27)\b|\bpourquoi investir\b|\bcomment (investir|placer)\b|\bbon plan\b|\bnos conseils\b)/i;

const KW = {
  geo: /\b(war|ceasefire|cease-fire|truce|invasion|invade|sanctions?|nato|missile|strike|attack|troops|nuclear|ukraine|russia|putin|zelensky|china|xi jinping|taiwan|iran|israel|gaza|hamas|hezbollah|lebanon|syria|north korea|opec|red sea|hormuz|embargo|coup|election|president|prime minister|summit|treaty|border|tariffs?|trade war|g7|g20|un security|guerre|cessez-le-feu|sanctions|élection|frappe|otan|trump|biden|macron)\b/i,
  macro: /\b(fed|federal reserve|powell|ecb|lagarde|boj|bank of england|central bank|interest rates?|rate (cut|hike|decision)|inflation|cpi|pce|ppi|payrolls?|jobs report|unemployment|jobless|gdp|growth|recession|pmi|ism|treasury|yields?|bond|dollar|euro|yen|oil|crude|brent|opec|gold|deficit|debt|tariffs?|economy|économie|croissance|taux|inflation|chômage|bce|banque centrale|pétrole)\b/i,
  micro: /\b(earnings|results|revenue|profit|guidance|forecast|outlook|shares|stock|sales|quarter|upgrade|downgrade|price target|acquisition|acquire|merger|takeover|buyout|ipo|spin-?off|layoffs?|job cuts|ceo|chief executive|resigns?|lawsuit|antitrust|fine[ds]?|recall|probe|fda|approval|buyback|dividend|bankruptcy|chapter 11|openai|nvidia|apple|microsoft|amazon|alphabet|google|meta|tesla|broadcom|amd|intel|jpmorgan|goldman|blackrock|exxon|boeing|résultats|chiffre d'affaires|bénéfice|rachat|action|licenci|introduction en bourse)\b/i,
};

const STRONG = /\b(plunge[sd]?|soar(s|ed)?|surge[sd]?|crash(es|ed)?|tumble[sd]?|record|emergency|ceasefire|invade[sd]?|invasion|default|bankruptcy|collapse[sd]?|shock|beats?|misses|slash(es|ed)?|raises? (rates?|forecast)|cuts? (rates?|forecast)|rate (cut|hike)|resigns?|ban(s|ned)?|sanctions|strikes?|blockade|tariffs?|bombs?|killed|chute|s'envole|plonge|record|faillite|krach)\b/i;

function categoryOf(item) {
  const text = `${item.title} ${item.summary ?? ''}`;
  const scores = { geo: KW.geo.test(text) ? 1 : 0, macro: KW.macro.test(text) ? 1 : 0, micro: KW.micro.test(text) ? 1 : 0 };
  const t = item.title;
  if (KW.geo.test(t)) scores.geo += 1;
  if (KW.macro.test(t)) scores.macro += 1;
  if (KW.micro.test(t)) scores.micro += 1;
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : null;
}

/** Note d'importance : source sérieuse, fraîcheur, mots forts, ampleur chiffrée, sujet pertinent pour la bourse. */
const BREAKING = new RegExp(
  [
    String.raw`\b(buffett|musk|bezos|gates|dimon|powell|lagarde|jensen huang|altman|zuckerberg|cook)\b.{0,40}\b(dies|dead|death|passed away|hospitali[sz]ed|meurt|décès|mort)\b`,
    String.raw`\b(décès|mort|death|funeral|obsèques)\b.{0,25}\b(buffett|musk|bezos|gates|dimon|powell|lagarde|jensen huang|altman|zuckerberg)\b`,
    String.raw`\b(dies|dead|death of|passed away|killed|assassinat\w*|décès|mort de|meurt|décédé)\b.{0,60}\b(ceo|chairman|founder|president|billionaire|pdg|fondateur|milliardaire|président)\b`,
    String.raw`\b(ceo|founder|pdg|fondateur)\b.{0,40}\b(dies|dead|resigns?|steps down|fired|arrested|démissionne|limogé|arrêté)\b`,
    String.raw`\b(quantum|quantique)\b.{0,60}\b(break|crack|threat|bitcoin|encryption|chiffrement)\b`,
    String.raw`\bbitcoin\b.{0,50}\b(hack|crack|ban|banned|collapse|crash|etf (approval|rejected)|reserve)\b`,
    String.raw`\b(openai|anthropic|nvidia|google|microsoft)\b.{0,60}\b(announces?|unveils?|launch(es)?|annonce|dévoile|lance)\b`,
    String.raw`\b(halts? trading|trading halt|circuit breaker|bank run|bank failure|faillite)\b`,
    String.raw`\b(nasa|spacex)\b.{0,50}\b(announces?|discover\w*|annonce)\b`,
    String.raw`\b(state of emergency|martial law|coup|invasion|blockade|blocus)\b`,
  ].join('|'),
  'i',
);

function importance(item, now) {
  if (FLUFF.test(item.title) || CLICKBAIT.test(item.title)) return -1;
  let score = SOURCE_TIER[item.source] ?? 1;
  const age = now - item.time;
  score += age < 2 * 3600_000 ? 2.5 : age < 6 * 3600_000 ? 1.5 : age < 24 * 3600_000 ? 0.5 : 0;
  if (STRONG.test(item.title)) score += 2.5;
  // Événements rares mais déterminants (disparition d'un grand dirigeant, annonce de rupture technologique, menace sur le Bitcoin…).
  if (BREAKING.test(item.title)) score += 3;
  const pct = item.title.match(/(\d{1,3}(?:[.,]\d+)?)\s?(?:%|percent|pour cent)/i);
  if (pct && Number(pct[1].replace(',', '.')) >= 4) score += 1.5;
  if (/\$\s?\d+(?:\.\d+)?\s?(?:billion|trillion|bn|tn)|\d+\s?(?:milliards?|billion)/i.test(item.title)) score += 1.5;
  const cat = item.category ?? categoryOf(item);
  if (!cat) return -1;
  return score;
}

const NEWS_TTL_MS = 45_000;
const feedCache = new Map(); // url -> { at, items }

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', hellip: '…' };

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

function cleanText(raw) {
  if (!raw) return '';
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const withTags = decodeEntities(unwrapped);
  return decodeEntities(withTags.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return match ? match[1] : '';
}

function shorten(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 200 ? cut.lastIndexOf(' ') : max)}…`;
}

function parseFeed(xml, source, lang) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  const items = [];

  for (const block of blocks) {
    const title = cleanText(tag(block, 'title'));

    let link = cleanText(tag(block, 'link'));
    if (!link) link = block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? '';

    const time = Date.parse(
      cleanText(tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date')),
    );

    let summary = cleanText(tag(block, 'description') || tag(block, 'summary') || tag(block, 'content:encoded'));
    if (summary.toLowerCase().startsWith(title.toLowerCase().slice(0, 40)) && summary.length < title.length + 20) summary = '';

    if (!title || !/^https?:\/\//.test(link) || !Number.isFinite(time)) continue;

    items.push({
      id: crypto.createHash('sha1').update(link).digest('hex').slice(0, 12),
      title,
      link,
      summary: shorten(summary, 480),
      time,
      source,
      lang,
    });
  }

  return items;
}

// Un flux qui échoue n'est pas réessayé avant 3 minutes (sinon chaque analyse de Warren relance tous les flux et sature le serveur),
// et deux demandes simultanées du même flux partagent la même requête.
const feedFail = new Map();
const feedInflight = new Map();
const feedLogAt = new Map();

async function loadFeed(feed) {
  const cached = feedCache.get(feed.url);
  if (cached && Date.now() - cached.at < NEWS_TTL_MS) return cached.items;
  if (Date.now() - (feedFail.get(feed.url) ?? 0) < 3 * 60_000) return cached?.items ?? [];
  if (feedInflight.has(feed.url)) return feedInflight.get(feed.url);
  const job = loadFeedRaw(feed, cached);
  feedInflight.set(feed.url, job);
  try {
    return await job;
  } finally {
    feedInflight.delete(feed.url);
  }
}

async function loadFeedRaw(feed, cached) {
  try {
    const response = await fetch(feed.url, {
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml, */*' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`erreur ${response.status}`);

    let items = parseFeed(await response.text(), feed.name, feed.lang);

    if (feed.google) {
      // Google ajoute « - Reuters » à la fin des titres : on l'enlève et on garde l'agence comme source.
      items = items.map((item) => {
        const m = item.title.match(/\s+[-–]\s+([^-–]{2,40})$/);
        return {
          ...item,
          title: item.title.replace(/\s+[-–]\s+[^-–]{2,40}$/, ''),
          source: feed.publisher ?? m?.[1]?.trim() ?? 'Presse',
          summary: '',
          noBody: true,
        };
      });
    }

    feedCache.set(feed.url, { at: Date.now(), items });
    return items;
  } catch (error) {
    feedFail.set(feed.url, Date.now());
    if (Date.now() - (feedLogAt.get(feed.url) ?? 0) > 10 * 60_000) {
      feedLogAt.set(feed.url, Date.now());
      console.warn(`Flux ${feed.name} indisponible :`, error.message, '(nouvel essai dans 3 min)');
    }
    // On garde les anciens articles plutôt que de vider la liste.
    return cached?.items ?? [];
  }
}

async function loadNews(feeds, { limit = 900, hours = 96 } = {}) {
  const lists = await Promise.all(feeds.map(async (feed) => (await loadFeed(feed)).map((item) => ({ ...item, feedCat: feed.cat }))));
  const horizon = Date.now() - hours * 3600_000;
  const seen = new Set();

  return lists
    .flat()
    .filter((item) => item.time > horizon && item.time < Date.now() + 10 * 60_000)
    .sort((a, b) => b.time - a.time)
    .filter((item) => {
      const key = item.title.toLowerCase().replace(/[^a-z0-9à-ÿ]/g, '').slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

for (const cat of ['geo', 'macro', 'micro']) for (const f of FEEDS[cat]) f.cat = f.cat ?? cat;

const MIN_SCORE = 6;
const symbolFeeds = (symbol) => [
  gnews(`${symbol} (stock OR shares) ${SITES_MARKETS}`, null),
  { ...gnews(`${symbol} stock site:marketwatch.com OR site:apnews.com`, null), cat: 'micro' },
];

/** Actualités filtrées par importance. scope : top | geo | macro | micro | symbol. */
async function loadScope(scope, symbol = '') {
  const now = Date.now();

  if (scope === 'symbol') {
    const raw = await loadNews(symbolFeeds(symbol), { hours: 48 });
    return raw
      .filter((item) => !FLUFF.test(item.title) && !CLICKBAIT.test(item.title))
      .map((item) => enrich({ ...item, category: 'micro', score: round1(SOURCE_TIER[item.source] ?? 1.5), symbols: [symbol] }))
      .slice(0, 60);
  }

  const cats = scope === 'top' ? ['geo', 'macro', 'micro'] : scope === 'markets' ? ['macro', 'micro'] : [scope === 'world' ? 'geo' : scope];
  const feeds = [...new Map(cats.flatMap((c) => FEEDS[c] ?? []).map((f) => [f.url, f])).values()];
  const raw = await loadNews(feeds, { hours: 96 });

  const scored = raw
    .map((item) => {
      const category = categoryOf(item);
      return { ...item, category, score: category ? importance({ ...item, category }, now) : -1 };
    })
    .filter((item) => item.category && cats.includes(item.category) && item.score > 0);

  // « À la une » garde les nouvelles les plus fortes ; les autres onglets montrent TOUTES les vraies actualités
  // (même moins importantes), seuls les sujets hors sujet et les titres-conseils sont écartés.
  let kept;
  if (scope === 'top') {
    let min = MIN_SCORE;
    kept = scored.filter((item) => item.score >= min);
    while (kept.length < 25 && min > 3) {
      min -= 0.5;
      kept = scored.filter((item) => item.score >= min);
    }
  } else {
    kept = scored;
  }

  const out = scope === 'top' ? kept.sort((a, b) => b.score - a.score) : kept.sort((a, b) => b.time - a.time);
  return out.slice(0, 800).map((item) => enrich({ ...item, score: round1(item.score) }));
}

const round1 = (v) => Math.round(v * 10) / 10;

/* =========================================================
   TRADUCTION EN FRANÇAIS ET RÉSUMÉ D'ARTICLE
   - titres anglais traduits automatiquement (cache mémoire)
   - clic sur un titre : le serveur lit l'article, en tire 5 à 6 phrases
     et les traduit ; le lien vers l'article complet reste affiché
   ========================================================= */

const trCache = new Map(); // texte anglais -> français
const TR_MAX = 4000;

async function translateOne(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return clean;
  if (trCache.has(clean)) return trCache.get(clean);

  let out = '';

  try {
    const url =
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=fr&dt=t&q=' +
      encodeURIComponent(clean.slice(0, 1800));
    const response = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(7_000) });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data?.[0])) out = data[0].map((part) => part?.[0] ?? '').join('');
    }
  } catch {
    // On tente le service de secours.
  }

  if (!out) {
    try {
      const response = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean.slice(0, 450))}&langpair=en|fr`,
        { signal: AbortSignal.timeout(7_000) },
      );
      const data = await response.json();
      const candidate = String(data?.responseData?.translatedText ?? '');
      if (candidate && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(candidate)) out = candidate;
    } catch {
      // Titre laissé en version originale.
    }
  }

  out = decodeEntities(out || clean);
  if (trCache.size > TR_MAX) trCache.delete(trCache.keys().next().value);
  if (out !== clean) trCache.set(clean, out);
  return out;
}

async function translateMany(texts, concurrency = 12) {
  const out = new Array(texts.length);
  let next = 0;

  async function worker() {
    while (next < texts.length) {
      const i = next++;
      out[i] = await translateOne(texts[i]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, texts.length) }, worker));
  return out;
}

/* Cache « périmé mais immédiat » : la réponse part tout de suite depuis la mémoire, et la mise à jour
   (flux + traduction) se fait en arrière-plan. Un préchauffage tourne en continu pour les 4 onglets. */
const scopeCache = new Map(); // clé -> { at, items }
const scopeInflight = new Map();
const SCOPE_FRESH_MS = 40_000;

async function refreshScope(key, scope, symbol) {
  if (scopeInflight.has(key)) return scopeInflight.get(key);
  const job = (async () => {
    const items = await loadScope(scope, symbol);
    scopeCache.set(key, { at: Date.now(), items });
    // Les 150 premiers titres sont traduits à l'avance : l'ouverture de l'onglet est immédiate.
    void frenchItems(items.slice(0, 150)).then((fr) => warrenDb.news([...fr, ...items.slice(150)], scope)).catch(() => {});
    return items;
  })().finally(() => scopeInflight.delete(key));
  scopeInflight.set(key, job);
  return job;
}

async function getScope(scope, symbol = '') {
  const key = `${scope}:${symbol}`;
  const hit = scopeCache.get(key);
  if (hit) {
    if (Date.now() - hit.at > SCOPE_FRESH_MS) void refreshScope(key, scope, symbol).catch(() => {});
    return { items: hit.items, updatedAt: hit.at };
  }
  const items = await refreshScope(key, scope, symbol);
  return { items, updatedAt: Date.now() };
}

function warmNews() {
  const run = () => {
    for (const scope of ['top', 'geo', 'macro', 'micro']) void refreshScope(`${scope}:`, scope, '').catch(() => {});
  };
  setTimeout(run, 1500).unref();
  setInterval(run, 45_000).unref();
}

async function frenchItems(items) {
  const todo = items.filter((item) => item.lang !== 'fr');
  const fr = await translateMany(todo.map((item) => item.title));
  const map = new Map(todo.map((item, i) => [item.id, fr[i]]));

  return items.map((item) =>
    map.has(item.id) ? { ...item, title: map.get(item.id), titleOriginal: item.title, translated: true } : item,
  );
}

const articleCache = new Map(); // id -> { at, body }
const ARTICLE_TTL_MS = 30 * 60_000;
const NOISE = /cookie|subscribe|newsletter|sign up|advertisement|all rights reserved|privacy policy|abonn|publicité|inscrivez/i;

function findItem(id) {
  for (const { items } of feedCache.values()) {
    const hit = items.find((item) => item.id === id);
    if (hit) return hit;
  }
  return null;
}

function sentencesOf(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Þ"“‘'(])/)
    .map((part) => part.trim())
    .filter((part) => part.length > 25);
}

const STOP = new Set('the a an of to in on for and or with at by from as is are was were be been it its this that after over into new says said will more less than but not has have had'.split(' '));
const tokens = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9à-ÿ ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

function relatedReadable(item) {
  const a = tokens(item.title);
  let best = null;
  let bestScore = 0.3;
  for (const { items } of feedCache.values()) {
    for (const other of items) {
      if (other.noBody || other.id === item.id) continue;
      const b = tokens(other.title);
      let inter = 0;
      for (const w of a) if (b.has(w)) inter += 1;
      const score = inter / Math.max(1, Math.min(a.size, b.size));
      if (score > bestScore) { bestScore = score; best = other; }
    }
  }
  return best;
}

async function buildArticle(item) {
  if (item.noBody) {
    // Dépêche non lisible (Reuters, Bloomberg…) : on cherche un article lisible sur le même sujet.
    const twin = relatedReadable(item);
    if (twin) {
      const body = await buildArticle(twin);
      return { ...body, id: item.id, title: item.title, source: item.source, link: item.link, note: `Résumé tiré d’un article sur le même sujet (${twin.source}) : la dépêche ${item.source} complète s’ouvre avec le lien.` };
    }
    return {
      id: item.id,
      title: item.title,
      source: item.source,
      link: item.link,
      lines: [],
      translated: item.lang !== 'fr',
      partial: true,
      note: `${item.source} ne permet pas la lecture automatique de ses dépêches : aucun article équivalent trouvé, le lien ouvre la dépêche complète.`,
    };
  }

  let paragraphs = [];

  try {
    const response = await fetch(item.link, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(9_000),
      redirect: 'follow',
    });

    if (response.ok) {
      const html = (await response.text())
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');

      const og = html.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]+content=["']([^"']+)["']/i)?.[1];
      if (og) paragraphs.push(cleanText(og));

      for (const match of html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
        const text = cleanText(match[1]);
        if (text.length >= 60 && !NOISE.test(text)) paragraphs.push(text);
        if (paragraphs.join(' ').length > 2200) break;
      }
    }
  } catch {
    // Repli sur le résumé du flux.
  }

  let sentences = [];
  const seen = new Set();

  for (const sentence of sentencesOf(paragraphs.join(' '))) {
    const key = sentence.toLowerCase().slice(0, 50);
    if (seen.has(key)) continue;
    seen.add(key);
    sentences.push(sentence);
    if (sentences.length >= 6) break;
  }

  if (sentences.length < 2 && item.summary) sentences = sentencesOf(item.summary).slice(0, 6);
  if (!sentences.length && item.summary) sentences = [item.summary];

  const lines = item.lang === 'fr' ? sentences : await translateMany(sentences, 4);

  return {
    id: item.id,
    title: item.title,
    source: item.source,
    link: item.link,
    lines,
    translated: item.lang !== 'fr',
    partial: lines.length < 3,
  };
}

/* =========================================================
   SAUVEGARDE SIGNÉE DU COMPTE
   Le navigateur garde une copie signée. Si le serveur perd ses
   fichiers et recrée un compte vide, cette copie peut être
   restaurée (compte vide et créé depuis moins de 30 min seulement),
   et personne ne peut la modifier sans casser la signature.
   ========================================================= */

const RESTORE_WINDOW_MS = 30 * 60_000;

const secret = () => process.env.BACKUP_SECRET || process.env.ALPACA_SECRET_KEY || '';
const sign = (text) => crypto.createHmac('sha256', secret()).update(text).digest('hex');

function downsample(list, max) {
  if (list.length <= max) return list;
  const step = Math.ceil(list.length / max);
  return list.filter((_, index) => index % step === 0 || index === list.length - 1);
}

function buildBackup(account) {
  const p = account.portfolio;

  const payload = JSON.stringify({
    v: 1,
    pseudo: account.pseudo,
    createdAt: account.createdAt,
    savedAt: Date.now(),
    portfolio: { ...p, orders: p.orders.slice(0, 120), trades: p.trades.slice(0, 250) },
    favorites: account.favorites,
    levels: account.levels,
    settings: account.settings,
    equity: downsample(account.equity, 300),
    monthStart: account.monthStart ?? null,
    peakEquity: account.peakEquity,
    tainted: Boolean(account.tainted),
  });

  return { payload, sig: sign(payload) };
}

function validSignature(payload, sig) {
  const expected = Buffer.from(sign(payload), 'hex');
  const given = Buffer.from(typeof sig === 'string' ? sig : '', 'hex');
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/* =========================================================
   ENREGISTREMENT DES ROUTES
   ========================================================= */

export function registerExtras(app, { symbolSet, accounts, dirty, auth } = {}) {
  warmNews();
  app.get('/api/company', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    const symbol = String(req.query.symbol || '').toUpperCase();
    if (!symbolSet?.has(symbol)) return res.status(400).json({ error: 'Instrument inconnu.' });

    if (!apiKey()) {
      return res.json({
        symbol,
        available: false,
        message:
          'Fiche entreprise indisponible : ajoute FMP_API_KEY dans le .env du serveur (clé gratuite sur financialmodelingprep.com).',
      });
    }

    try {
      res.json(await loadCompany(symbol));
    } catch (error) {
      console.warn(`Fiche ${symbol} :`, error.message);
      res.json({ symbol, available: false, message: `Fiche indisponible : ${error.message}` });
    }
  });

  app.get('/api/news', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    const scope = String(req.query.scope || 'top');

    try {
      let symbol = '';
      if (scope === 'symbol') {
        symbol = String(req.query.symbol || '').toUpperCase();
        if (!symbolSet?.has(symbol)) return res.status(400).json({ error: 'Instrument inconnu.' });
      }

      const { items: all, updatedAt } = await getScope(scope, symbol);

      // Filtres (sur la liste complète, avant pagination)
      const q = String(req.query.q || '').trim().toLowerCase();
      const fCompany = String(req.query.company || '').toUpperCase();
      const fSector = String(req.query.sector || '');
      const fCountry = String(req.query.country || '').toUpperCase();
      const filtered = all.filter((item) => {
        if (fCompany && !item.symbols?.includes(fCompany)) return false;
        if (fSector && item.sector !== fSector) return false;
        if (fCountry && !item.countries?.includes(fCountry)) return false;
        if (q) {
          const hay = `${item.title} ${trCache.get(item.title) ?? ''} ${item.source} ${(item.symbols ?? []).join(' ')} ${item.sector ?? ''}`.toLowerCase();
          if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
        }
        return true;
      });

      const offset = Math.max(0, Number(req.query.offset) || 0);
      const limit = Math.min(120, Math.max(10, Number(req.query.limit) || 30));
      const page = filtered.slice(offset, offset + limit);

      const count = (pick) => {
        const m = new Map();
        for (const item of all) for (const v of [].concat(pick(item) ?? [])) m.set(v, (m.get(v) ?? 0) + 1);
        return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([value, n]) => ({ value, n }));
      };

      res.json({
        scope,
        updatedAt,
        total: filtered.length,
        offset,
        hasMore: offset + limit < filtered.length,
        facets: { companies: count((i) => i.symbols), sectors: count((i) => i.sector), countries: count((i) => i.countries) },
        items: req.query.lang === 'orig' ? page : await frenchItems(page),
      });
    } catch (error) {
      res.status(502).json({ error: `Actualités indisponibles : ${error.message}` });
    }
  });

  app.get('/api/news/article', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    const id = String(req.query.id || '');
    const item = findItem(id);
    if (!item) return res.status(404).json({ error: 'Article introuvable : rafraîchis la liste.' });

    const hit = articleCache.get(id);
    if (hit && Date.now() - hit.at < ARTICLE_TTL_MS) return res.json(hit.body);

    try {
      const body = await buildArticle(item);
      articleCache.set(id, { at: Date.now(), body });
      if (articleCache.size > 300) articleCache.delete(articleCache.keys().next().value);
      res.json(body);
    } catch (error) {
      res.status(502).json({ error: `Résumé indisponible : ${error.message}` });
    }
  });

  if (!accounts || !dirty || !auth) return;

  app.get('/api/backup', auth, (req, res) => {
    res.set('Cache-Control', 'no-store');

    if (!secret()) return res.status(501).json({ error: 'Sauvegarde non configurée (BACKUP_SECRET).' });

    res.json(buildBackup(req.account));
  });

  app.post('/api/restore', auth, (req, res) => {
    const fail = (message, status = 400) => res.status(status).json({ error: message });
    const account = req.account;
    const backup = req.body?.backup;

    if (!secret()) return fail('Sauvegarde non configurée.', 501);
    if (!backup || typeof backup.payload !== 'string') return fail('Fichier de sauvegarde invalide.');
    if (!validSignature(backup.payload, backup.sig)) return fail('Signature invalide : sauvegarde modifiée ou d’un autre serveur.');

    let data;
    try {
      data = JSON.parse(backup.payload);
    } catch {
      return fail('Sauvegarde illisible.');
    }

    if (data.pseudo !== account.pseudo) return fail('Cette sauvegarde appartient à un autre pseudo.');

    const p = data.portfolio;
    if (
      !p ||
      !Number.isFinite(p.cashEUR) ||
      !Array.isArray(p.positions) ||
      !Array.isArray(p.orders) ||
      !Array.isArray(p.trades)
    ) {
      return fail('Sauvegarde incomplète.');
    }

    const current = account.portfolio;
    const pristine =
      current.positions.length === 0 && current.orders.length === 0 && current.trades.length === 0;
    const recent = Date.now() - account.createdAt < RESTORE_WINDOW_MS;

    if (!pristine || !recent || !(data.createdAt < account.createdAt)) {
      return fail(
        'Restauration refusée : elle n’est possible que sur un compte vide, recréé il y a moins de 30 minutes.',
        403,
      );
    }

    const now = Date.now();

    account.portfolio = {
      ...p,
      positions: p.positions.map((position) => ({ ...position, financedAt: now })),
    };
    account.createdAt = data.createdAt;
    account.favorites = Array.isArray(data.favorites) ? data.favorites.filter((s) => symbolSet?.has(s)) : account.favorites;
    account.levels = data.levels && typeof data.levels === 'object' ? data.levels : account.levels;
    account.settings = {
      afterHours: Boolean(data.settings?.afterHours),
      showInRanking: data.settings?.showInRanking !== false,
    };
    account.equity = Array.isArray(data.equity) ? data.equity : [];
    account.monthStart = data.monthStart ?? null;
    account.peakEquity = Number.isFinite(data.peakEquity) ? data.peakEquity : account.peakEquity;
    account.tainted = Boolean(data.tainted);
    account.notices = [];

    dirty.add(account.pseudo);
    res.json({ ok: true });
  });
}


/** Titres d'actualité bruts (anglais) pour le robot : scope 'markets' | 'world' | symbole. */
export async function getHeadlines(scope = 'markets', symbol = '') {
  return loadScope(scope === 'symbol' && symbol ? 'symbol' : scope, symbol);
}
