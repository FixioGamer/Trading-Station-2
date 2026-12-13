/* =========================================================
   CALENDRIER ÉCONOMIQUE + CALENDRIER DES RÉSULTATS
   - Événements macro (NFP, CPI, Fed, BCE…) avec précédent, prévision, actuel,
     jour et heure (heure de Paris côté interface).
   - Sources : Financial Modeling Prep si FMP_API_KEY (donne aussi l'« actuel »),
     sinon le calendrier hebdomadaire public de Faire Economy (précédent + prévision).
     Dernier recours : horaires récurrents des grandes publications US (sans chiffres).
   - Résultats d'entreprises (FMP uniquement) pour les valeurs du site.
   - Fournit aussi un « biais macro » utilisé par le robot de trading.
   ========================================================= */

import { warrenDb } from './warrenstore.mjs';

const UA = 'Mozilla/5.0 (compatible; TradingStation/1.0)';
const TTL_MS = 5 * 60_000;

const TITLES = [
  [/non[- ]?farm.*(payroll|employment)|nfp/i, 'Créations d’emplois non agricoles (NFP)'],
  [/adp.*employment/i, 'Emplois privés ADP'],
  [/unemployment rate/i, 'Taux de chômage'],
  [/unemployment claims|jobless claims/i, 'Inscriptions hebdomadaires au chômage'],
  [/core cpi/i, 'Inflation CPI hors énergie et alimentation'],
  [/\bcpi\b/i, 'Inflation (CPI)'],
  [/core ppi/i, 'PPI de base'],
  [/\bppi\b/i, 'Prix à la production (PPI)'],
  [/core pce/i, 'Inflation PCE de base'],
  [/pce/i, 'Inflation PCE'],
  [/fomc.*(statement|minutes)|fed.*minutes/i, 'Fed : communiqué / minutes'],
  [/fomc.*press|fed chair/i, 'Fed : conférence de presse'],
  [/federal funds rate|fed.*interest rate|interest rate decision/i, 'Décision de taux'],
  [/main refinancing|ecb.*rate/i, 'BCE : décision de taux'],
  [/ecb.*press|lagarde/i, 'BCE : conférence de presse'],
  [/retail sales/i, 'Ventes au détail'],
  [/\bgdp\b/i, 'PIB'],
  [/ism manufacturing/i, 'ISM manufacturier'],
  [/ism services|non-manufacturing/i, 'ISM services'],
  [/pmi/i, 'Indice PMI'],
  [/consumer (confidence|sentiment)/i, 'Confiance des consommateurs'],
  [/crude oil inventories/i, 'Stocks de pétrole brut'],
  [/durable goods/i, 'Commandes de biens durables'],
  [/housing starts|building permits/i, 'Mises en chantier / permis de construire'],
  [/jolts|job openings/i, 'Offres d’emploi (JOLTS)'],
  [/trade balance/i, 'Balance commerciale'],
  [/industrial production/i, 'Production industrielle'],
  [/average hourly earnings/i, 'Salaire horaire moyen'],
];

function frTitle(title) {
  for (const [re, fr] of TITLES) {
    if (re.test(title)) {
      const period = /\b(m\/m|q\/q|y\/y)\b/i.exec(title);
      return period ? `${fr} (${period[1].toLowerCase()})` : fr;
    }
  }
  return title;
}

/** Sens d'une publication pour les actions : +1 = un chiffre plus haut que prévu est favorable. */
function polarity(title) {
  if (/unemployment|jobless|claims/i.test(title)) return -1;
  if (/cpi|ppi|pce|inflation|hourly earnings|interest rate|federal funds|refinancing/i.test(title)) return -1;
  if (/payroll|employment|gdp|retail|ism|pmi|confidence|sentiment|production|durable|housing|jolts/i.test(title)) return 1;
  return 0;
}

const toNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(value).replace(/\s/g, ''));
  if (!m) return null;
  let n = Number(m[0].replace(',', '.'));
  if (/k/i.test(String(value))) n *= 1e3;
  if (/m/i.test(String(value)) && !/%/.test(String(value))) n *= 1e6;
  if (/b/i.test(String(value))) n *= 1e9;
  return Number.isFinite(n) ? n : null;
};

const COUNTRY_TO_CCY = { US: 'USD', EU: 'EUR', EA: 'EUR', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', GB: 'GBP', UK: 'GBP', JP: 'JPY', CN: 'CNY', CA: 'CAD', CH: 'CHF', AU: 'AUD', NZ: 'NZD' };

function impactOf(value) {
  const v = String(value || '').toLowerCase();
  if (v.startsWith('high')) return 'high';
  if (v.startsWith('med')) return 'medium';
  if (v.startsWith('low')) return 'low';
  return 'low';
}

/* ---------------------------------------------------------
   SOURCES
   --------------------------------------------------------- */

async function getJson(url, timeout = 9000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const ymd = (d) => d.toISOString().slice(0, 10);

const dead = new Map(); // source -> timestamp jusqu'auquel on ne réessaie pas (plan payant, 404 durable…)
const isDead = (k) => (dead.get(k) ?? 0) > Date.now();
const kill = (k, hours, why) => {
  if (!isDead(k)) console.warn(`Calendrier : ${k} indisponible (${why}). Prochain essai dans ${hours} h.`);
  dead.set(k, Date.now() + hours * 3600_000);
};

async function fromFmp(from, to) {
  const key = process.env.FMP_API_KEY;
  if (!key || isDead('FMP')) return [];
  const data = await getJson(
    `https://financialmodelingprep.com/stable/economic-calendar?from=${from}&to=${to}&apikey=${key}`,
  );
  if (!Array.isArray(data)) return [];
  return data
    .map((e) => {
      const t = Date.parse(`${String(e.date).replace(' ', 'T')}Z`);
      const impact = impactOf(e.impact);
      if (!Number.isFinite(t)) return null;
      const currency = e.currency || COUNTRY_TO_CCY[e.country] || e.country || '';
      return {
        id: `fmp|${e.date}|${e.event}|${e.country}`,
        time: t,
        currency,
        country: e.country || null,
        title: String(e.event),
        raw: String(e.event),
        impact,
        previous: e.previous ?? null,
        forecast: e.estimate ?? null,
        actual: e.actual ?? null,
      };
    })
    .filter(Boolean);
}

async function fromFaire() {
  const out = [];
  for (const week of ['lastweek', 'thisweek', 'nextweek']) {
    if (isDead(`faire:${week}`)) continue;
    try {
      const data = await getJson(`https://nfs.faireconomy.media/ff_calendar_${week}.json`);
      if (!Array.isArray(data)) continue;
      for (const e of data) {
        const t = Date.parse(e.date);
        const impact = impactOf(e.impact);
        if (!Number.isFinite(t) || /holiday/i.test(e.impact || '')) continue;
        out.push({
          id: `ff|${e.date}|${e.title}|${e.country}`,
          time: t,
          currency: e.country || '',
          title: String(e.title),
          raw: String(e.title),
          impact,
          previous: e.previous || null,
          forecast: e.forecast || null,
          actual: e.actual || null,
        });
      }
    } catch (error) {
      kill(`faire:${week}`, /404/.test(error.message) ? 12 : 0.25, error.message);
    }
  }
  return out;
}

/* ---------------------------------------------------------
   CALENDRIER OFFICIEL DU BLS (emploi, chômage, inflation, salaires) : dates et heures exactes, sans clé.
   Complète les semaines que la source principale ne fournit pas ; « précédent » / « actuel » viennent des séries BLS / FRED.
   --------------------------------------------------------- */

function etToUtcMs(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute));
  return guess - (asUtc - guess);
}

const BLS_MAP = [
  [/employment situation/i, [['Non-Farm Employment Change', 'high'], ['Unemployment Rate', 'high'], ['Average Hourly Earnings m/m', 'medium']]],
  [/consumer price index/i, [['CPI m/m', 'high'], ['Core CPI m/m', 'high'], ['CPI y/y', 'high']]],
  [/producer price index/i, [['PPI m/m', 'medium'], ['Core PPI m/m', 'medium']]],
  [/job openings/i, [['JOLTS Job Openings', 'medium']]],
  [/employment cost index/i, [['Employment Cost Index q/q', 'medium']]],
  [/import and export price|import prices/i, [['Import Prices m/m', 'low']]],
  [/productivity and costs/i, [['Prelim Nonfarm Productivity q/q', 'low']]],
];

let blsIcs = { at: 0, events: [] };
async function fromBlsSchedule(now) {
  if (isDead('BLS-ICS')) return blsIcs.events;
  if (now - blsIcs.at < 12 * 3600_000 && blsIcs.events.length) return blsIcs.events;
  try {
    const response = await fetch('https://www.bls.gov/schedule/news_release/bls.ics', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Meridian/1.0; contact: admin@localhost)', Accept: 'text/calendar,*/*' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = (await response.text()).replace(/\r?\n[ \t]/g, '');
    const out = [];
    for (const block of text.split('BEGIN:VEVENT').slice(1)) {
      const summary = block.match(/SUMMARY[^:]*:(.*)/)?.[1]?.trim() ?? '';
      const dt = block.match(/DTSTART([^:]*):(\d{8})(?:T(\d{6}))?(Z?)/);
      if (!summary || !dt) continue;
      const rule = BLS_MAP.find(([re]) => re.test(summary));
      if (!rule) continue;
      const [y, mo, d] = [Number(dt[2].slice(0, 4)), Number(dt[2].slice(4, 6)), Number(dt[2].slice(6, 8))];
      const [h, mi] = dt[3] ? [Number(dt[3].slice(0, 2)), Number(dt[3].slice(2, 4))] : [8, 30];
      const t = dt[4] === 'Z' ? Date.UTC(y, mo - 1, d, h, mi) : etToUtcMs(y, mo, d, h, mi);
      if (t < now - 20 * 86400_000 || t > now + 21 * 86400_000) continue;
      for (const [title, impact] of rule[1]) {
        out.push({ id: `bls|${t}|${title}`, time: t, currency: 'USD', country: 'US', title, raw: title, impact, previous: null, forecast: null, actual: null, officialSchedule: true });
      }
    }
    blsIcs = { at: now, events: out };
    if (!out.length) kill('BLS-ICS', 6, 'aucun événement lisible');
    return out;
  } catch (error) {
    kill('BLS-ICS', /40[34]/.test(error.message) ? 12 : 1, error.message);
    return blsIcs.events;
  }
}

/** Famille d'indicateur, pour ne pas afficher deux fois la même publication venant de deux sources. */
function familyOf(e) {
  const t = e.raw.toLowerCase();
  const day = new Date(e.time).toISOString().slice(0, 10);
  const fam = /adp/.test(t) ? 'adp' : /non-?farm.*(payroll|employment)/.test(t) ? 'nfp' : /^unemployment rate/.test(t) ? 'unemp' : /core cpi/.test(t) ? `corecpi${/y\/y/.test(t) ? 'y' : 'm'}` : /\bcpi\b/.test(t) ? `cpi${/y\/y/.test(t) ? 'y' : 'm'}` : /core ppi/.test(t) ? 'coreppi' : /\bppi\b/.test(t) ? 'ppi' : /average hourly/.test(t) ? 'ahe' : /jolts|job openings/.test(t) ? 'jolts' : /claims/.test(t) ? 'claims' : null;
  return fam ? `${e.currency}|${fam}|${day}` : null;
}

function mergeSources(primary, extras) {
  const seen = new Set(primary.map(familyOf).filter(Boolean));
  const ids = new Set(primary.map((e) => e.id));
  const out = [...primary];
  for (const e of extras) {
    const f = familyOf(e);
    if (ids.has(e.id) || (f && seen.has(f))) continue;
    if (f) seen.add(f);
    out.push(e);
  }
  return out;
}

/** Dernier recours : horaires récurrents, sans chiffres. */
function recurring(now) {
  const out = [];
  const base = new Date(now);
  base.setUTCHours(0, 0, 0, 0);
  for (let i = -15; i < 15; i++) {
    const d = new Date(base.getTime() + i * 86400_000);
    const dow = d.getUTCDay();
    const mk = (hhmmUtc, title, impact) => {
      const [h, m] = hhmmUtc.split(':').map(Number);
      const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m);
      out.push({ id: `rec|${t}|${title}`, time: t, currency: 'USD', title, raw: title, impact, previous: null, forecast: null, actual: null, estimated: true });
    };
    if (dow === 4) mk('13:30', 'Unemployment Claims', 'medium');
    if (dow === 5 && d.getUTCDate() <= 7) mk('13:30', 'Non-Farm Employment Change (NFP)', 'high');
  }
  return out;
}


/* ---------------------------------------------------------
   VALEURS « ACTUEL » MANQUANTES : FRED (Réserve fédérale de St. Louis)
   Clé gratuite : https://fred.stlouisfed.org/docs/api/api_key.html
   puis FRED_API_KEY dans le .env. Sans clé, rien ne change.
   Les valeurs sont ajoutées automatiquement quelques minutes après la
   publication, même si personne n'est connecté.
   --------------------------------------------------------- */

const fredCache = new Map(); // série -> { at, obs }

/* BLS (Bureau of Labor Statistics) : API publique sans clé (v1, 25 requêtes/jour). Sert de source de secours
   pour l'emploi, le chômage, l'inflation et les salaires quand FRED_API_KEY n'est pas renseignée. */
async function blsObs(id) {
  const k = `bls:${id}`;
  const hit = fredCache.get(k);
  if (hit && Date.now() - hit.at < 20 * 60_000) return hit.obs;
  try {
    const data = await getJson(`https://api.bls.gov/publicAPI/v1/timeseries/data/${id}`);
    const rows = data?.Results?.series?.[0]?.data ?? [];
    const obs = rows
      .filter((r) => /^M(0[1-9]|1[0-2])$/.test(r.period))
      .map((r) => ({ date: `${r.year}-${r.period.slice(1)}-01`, value: Number(r.value) }))
      .filter((o) => Number.isFinite(o.value))
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 16);
    fredCache.set(k, { at: Date.now(), obs });
    return obs;
  } catch (error) {
    console.warn(`BLS ${id} indisponible :`, error.message);
    fredCache.set(k, { at: Date.now() - 15 * 60_000, obs: hit?.obs ?? [] }); // nouvel essai dans 5 minutes
    return hit?.obs ?? [];
  }
}

async function seriesObs(rule) {
  if (process.env.FRED_API_KEY) {
    const o = await fredObs(rule.series);
    if (o.length >= 3) return { obs: o, source: 'FRED' };
  }
  if (rule.bls) {
    const o = await blsObs(rule.bls);
    if (o.length >= 3) return { obs: o, source: 'BLS' };
  }
  return { obs: [], source: '' };
}

async function fredObs(series) {
  const key = process.env.FRED_API_KEY;
  if (!key) return [];
  const hit = fredCache.get(series);
  if (hit && Date.now() - hit.at < 8 * 60_000) return hit.obs;

  try {
    const data = await getJson(
      `https://api.stlouisfed.org/fred/series/observations?series_id=${series}&api_key=${encodeURIComponent(key)}&file_type=json&sort_order=desc&limit=16`,
    );
    const obs = (data.observations ?? [])
      .map((o) => ({ date: o.date, value: Number(o.value) }))
      .filter((o) => Number.isFinite(o.value));
    fredCache.set(series, { at: Date.now(), obs });
    return obs;
  } catch (error) {
    console.warn(`FRED ${series} indisponible :`, error.message);
    return hit?.obs ?? [];
  }
}

const fmtPct = (v) => `${(Math.round(v * 10) / 10).toFixed(1)}%`;
const monthIndex = (iso) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

/** Règles : série FRED, transformation, et contrôle de fraîcheur de la dernière observation. */
const FRED_RULES = [
  { re: /non-?farm.*(payroll|employment)/i, notRe: /adp/i, series: 'PAYEMS', bls: 'CES0000000001', kind: 'diffK', monthly: true },
  { re: /^unemployment rate/i, series: 'UNRATE', bls: 'LNS14000000', kind: 'level%', monthly: true },
  { re: /unemployment claims|jobless claims/i, series: 'ICSA', kind: 'levelK', weekly: true },
  { re: /core cpi/i, series: 'CPILFESL', bls: 'CUSR0000SA0L1E', kind: 'pct', monthly: true },
  { re: /\bcpi\b/i, series: 'CPIAUCSL', bls: 'CUSR0000SA0', kind: 'pct', monthly: true },
  { re: /average hourly earnings/i, series: 'CES0500000003', bls: 'CES0500000003', kind: 'pct', monthly: true },
  { re: /retail sales/i, series: 'RSAFS', kind: 'pct', monthly: true, notRe: /core|ex /i },
  { re: /\bgdp\b/i, series: 'A191RL1Q225SBEA', kind: 'level%', quarterly: true },
];

function compute(rule, obs, yoy, at = 0) {
  const o = obs.slice(at);
  if (rule.kind === 'diffK') return o.length >= 2 ? `${Math.round(o[0].value - o[1].value)}K` : null;
  if (rule.kind === 'level%') return o.length ? fmtPct(o[0].value) : null;
  if (rule.kind === 'levelK') return o.length ? `${Math.round(o[0].value / 1000)}K` : null;
  if (rule.kind === 'pct') {
    const back = yoy ? 12 : 1;
    return o.length > back ? fmtPct((o[0].value / o[back].value - 1) * 100) : null;
  }
  return null;
}

async function fillFromFred(events, now) {
  for (const e of events) {
    if (e.currency !== 'USD') continue;
    if (e.time > now - 90_000 || now - e.time > 16 * 86400_000) continue;
    if (e.actual) continue;

    const rule = FRED_RULES.find((r) => r.re.test(e.raw) && !(r.notRe && r.notRe.test(e.raw)));
    if (!rule) continue;

    const { obs, source: obsSource } = await seriesObs(rule);
    if (obs.length < 3) continue;

    // L'observation la plus récente doit correspondre à cette publication, sinon FRED n'est pas encore à jour.
    const latest = obs[0].date;
    const eventMonth = monthIndex(new Date(e.time).toISOString());
    const fresh = rule.monthly
      ? monthIndex(latest) === eventMonth - 1
      : rule.weekly
        ? e.time - Date.parse(latest) < 12 * 86400_000 && e.time > Date.parse(latest)
        : e.time - Date.parse(latest) > 25 * 86400_000 && e.time - Date.parse(latest) < 140 * 86400_000;
    if (!fresh) continue;

    const yoy = /y\/y/i.test(e.raw);
    const actual = compute(rule, obs, yoy, 0);
    if (!actual) continue;

    e.actual = actual;
    e.actualSource = obsSource;
    if (!e.previous) e.previous = compute(rule, obs, yoy, 1);
  }

  return events;
}

/** Événements à venir du calendrier officiel : « précédent » = dernière valeur publiée de la série. */
async function fillPrevious(events, now) {
  for (const e of events) {
    if (e.currency !== 'USD' || e.previous || e.time < now - 90_000) continue;
    const rule = FRED_RULES.find((r) => r.re.test(e.raw) && !(r.notRe && r.notRe.test(e.raw)));
    if (!rule || !rule.monthly) continue;
    const { obs } = await seriesObs(rule);
    if (obs.length < 3) continue;
    e.previous = compute(rule, obs, /y\/y/i.test(e.raw), 0);
    if (e.previous) e.previousSource = 'dernière valeur publiée (BLS / FRED)';
  }
}

/** Publication hebdomadaire sans valeur « actuel » : la publication suivante donne le « précédent » = cette valeur. */
function deduceActuals(events, now) {
  const byTitle = new Map();
  for (const e of events) {
    const k = `${e.currency}|${e.raw}`;
    if (!byTitle.has(k)) byTitle.set(k, []);
    byTitle.get(k).push(e);
  }
  for (const list of byTitle.values()) {
    list.sort((a, b) => a.time - b.time);
    for (let i = 0; i < list.length - 1; i++) {
      const e = list[i];
      const next = list[i + 1];
      if (e.time < now - 90_000 && !e.actual && next.previous && next.time - e.time < 9 * 86400_000) {
        e.actual = next.previous;
        e.actualSource = 'déduit de la publication suivante';
      }
    }
  }
}

let cache = { at: 0, events: [], source: '' };
let inflight = null;

export async function loadCalendar() {
  if (Date.now() - cache.at < TTL_MS && cache.events.length) return cache;
  if (inflight) return inflight;

  inflight = (async () => {
    const now = Date.now();
    const from = ymd(new Date(now - 15 * 86400_000));
    const to = ymd(new Date(now + 14 * 86400_000));
    let events = [];
    let source = '';

    try {
      events = await fromFmp(from, to);
      if (events.length) source = 'Financial Modeling Prep';
    } catch (error) {
      kill('FMP', /40[123]/.test(error.message) ? 12 : 1, error.message);
    }

    if (!events.length) {
      events = await fromFaire();
      if (events.length) source = 'Faire Economy (précédent et prévision)';
    }

    // Calendrier officiel du BLS + historique déjà enregistré : couvrent les semaines que la source principale ne donne pas.
    const official = await fromBlsSchedule(now).catch(() => []);
    const stored = await warrenDb.calendarRange(now - 16 * 86400_000, now + 15 * 86400_000).catch(() => []);
    if (official.length) source = events.length ? `${source} + calendrier officiel BLS` : 'Calendrier officiel BLS (emploi, inflation) : prévisions indisponibles';
    events = mergeSources(events, official);
    events = mergeSources(events, stored);
    if (!events.length) {
      events = recurring(now);
      source = 'Horaires récurrents (chiffres indisponibles)';
    }

    await fillFromFred(events, now);
    await fillPrevious(events, now);
    deduceActuals(events, now);
    events.sort((a, b) => a.time - b.time);
    cache = { at: Date.now(), events: events.slice(0, 700), source, weeks: 3 };
    void warrenDb.calendar(events.filter((e) => !e.estimated)); // historique + révisions en base
    return cache;
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}

/* ---------------------------------------------------------
   RÉSULTATS D'ENTREPRISES
   --------------------------------------------------------- */

let earnCache = { at: 0, list: [], source: '' };

async function earningsFromFmp(symbolSet, from, to) {
  const key = process.env.FMP_API_KEY;
  if (!key) throw new Error('FMP_API_KEY absente');
  const data = await getJson(`https://financialmodelingprep.com/stable/earnings-calendar?from=${from}&to=${to}&apikey=${key}`, 15000);
  return (Array.isArray(data) ? data : [])
    .filter((e) => symbolSet.has(String(e.symbol).toUpperCase()))
    .map((e) => ({
      symbol: String(e.symbol).toUpperCase(),
      time: Date.parse(`${e.date}T12:00:00Z`),
      epsEstimated: e.epsEstimated ?? null,
      epsActual: e.epsActual ?? null,
      revenueEstimated: e.revenueEstimated ?? null,
      revenueActual: e.revenueActual ?? null,
    }));
}

/** Repli gratuit : Finnhub (60 appels/minute, clé gratuite sur finnhub.io). */
async function earningsFromFinnhub(symbolSet, from, to) {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) throw new Error('FINNHUB_API_KEY absente');
  const data = await getJson(`https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&token=${key}`, 15000);
  return (Array.isArray(data?.earningsCalendar) ? data.earningsCalendar : [])
    .filter((e) => symbolSet.has(String(e.symbol).toUpperCase()))
    .map((e) => ({
      symbol: String(e.symbol).toUpperCase(),
      time: Date.parse(`${e.date}T12:00:00Z`),
      epsEstimated: e.epsEstimate ?? null,
      epsActual: e.epsActual ?? null,
      revenueEstimated: e.revenueEstimate ?? null,
      revenueActual: e.revenueActual ?? null,
    }));
}

export async function loadEarnings(symbolSet) {
  if (Date.now() - earnCache.at < 30 * 60_000) return earnCache;
  const now = Date.now();
  const from = ymd(new Date(now - 4 * 86400_000));
  const to = ymd(new Date(now + 21 * 86400_000));
  const sources = [
    ['Financial Modeling Prep', earningsFromFmp, 'FMP_API_KEY'],
    ['Finnhub', earningsFromFinnhub, 'FINNHUB_API_KEY'],
  ].filter(([, , envKey]) => process.env[envKey]);
  if (!sources.length) {
    earnCache = { at: Date.now(), list: [], source: 'Aucune clé (FINNHUB_API_KEY ou FMP_API_KEY) : résultats indisponibles' };
    return earnCache;
  }
  const errors = [];
  for (const [label, fn] of sources) {
    try {
      const list = (await fn(symbolSet, from, to)).sort((a, b) => a.time - b.time);
      if (list.length || label === sources[sources.length - 1][0]) {
        earnCache = { at: Date.now(), list, source: label };
        return earnCache;
      }
      errors.push(`${label} : aucune donnée`);
    } catch (error) {
      errors.push(`${label} : ${error.message}`);
    }
  }
  console.warn('Résultats d’entreprises indisponibles :', errors.join(' · '));
  earnCache = { at: Date.now() - 25 * 60_000, list: earnCache.list, source: 'Indisponible (' + errors.join(' · ') + ')' };
  return earnCache;
}

/* ---------------------------------------------------------
   BIAIS UTILISÉS PAR LE ROBOT
   --------------------------------------------------------- */

/**
 * Biais macro entre -1 (défavorable aux actions) et +1 (favorable), issu des
 * publications US récentes (surprise = actuel − prévision, puis atténuation
 * sur 3 h), et drapeau « événement important imminent ».
 */
export function macroState(events, now = Date.now()) {
  let bias = 0;
  const reasons = [];
  let imminent = null;

  for (const e of events) {
    if (e.currency !== 'USD') continue;

    if (e.impact === 'high' && e.time > now && e.time - now <= 20 * 60_000) {
      imminent = e;
    }

    const age = now - e.time;
    if (age < 0 || age > 3 * 3600_000) continue;

    const actual = toNumber(e.actual);
    const forecast = toNumber(e.forecast);
    const pol = polarity(e.raw);
    if (actual === null || forecast === null || pol === 0) continue;

    const scale = Math.max(Math.abs(forecast), 1e-9);
    const surprise = (actual - forecast) / scale;
    if (Math.abs(surprise) < 0.01) continue;

    const decay = 1 - age / (3 * 3600_000);
    const weight = e.impact === 'high' ? 1 : 0.5;
    const contrib = Math.max(-1, Math.min(1, surprise * 8)) * pol * weight * decay;
    bias += contrib;
    reasons.push(
      `${e.title} : ${e.actual} vs ${e.forecast} prévu → ${contrib >= 0 ? 'favorable' : 'défavorable'} aux actions`,
    );
  }

  return { bias: Math.max(-1, Math.min(1, bias)), reasons, imminent };
}

/** Biais par valeur : surprise de BPA récente (±) et résultats imminents (à éviter). */
export function earningsState(list, symbol, now = Date.now()) {
  let bias = 0;
  let soon = null;
  const reasons = [];

  for (const e of list) {
    if (e.symbol !== symbol) continue;

    if (e.time > now && e.time - now < 36 * 3600_000) soon = e;

    const age = now - e.time;
    if (age >= 0 && age < 3 * 86400_000 && e.epsActual !== null && e.epsEstimated !== null) {
      const est = Math.abs(Number(e.epsEstimated)) || 0.01;
      const surprise = (Number(e.epsActual) - Number(e.epsEstimated)) / est;
      if (Math.abs(surprise) >= 0.03) {
        bias += Math.max(-1, Math.min(1, surprise * 4));
        reasons.push(`${symbol} : BPA ${e.epsActual} vs ${e.epsEstimated} attendu`);
      }
    }
  }

  return { bias: Math.max(-1, Math.min(1, bias)), soon, reasons };
}

export function registerCalendar(app, { symbolSet }) {
  // Préchauffage : le calendrier est déjà prêt quand la première personne ouvre l'onglet.
  setTimeout(() => void loadCalendar().catch(() => {}), 2000).unref();
  setInterval(() => void loadCalendar().catch(() => {}), 4 * 60_000).unref();
  app.get('/api/calendar', async (_req, res) => {
    try {
      const { events, source } = await loadCalendar();
      res.set('Cache-Control', 'no-store').json({ events, source, now: Date.now() });
    } catch (error) {
      res.status(502).json({ error: `Calendrier indisponible : ${error.message}` });
    }
  });

  app.get('/api/earnings', async (_req, res) => {
    const data = await loadEarnings(symbolSet);
    res.set('Cache-Control', 'no-store').json({ earnings: data.list, source: data.source, now: Date.now() });
  });
}
