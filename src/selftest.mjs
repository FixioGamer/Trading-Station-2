/* Contrôle avant ouverture : node selftest.mjs
   Teste avec tes vraies clés : Alpaca, base Neon, Yahoo (historique long), FMP, Finnhub, flux d'actualités, serveur local. */
import fs from 'node:fs';
try { for (const l of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch { /* pas de .env */ }

const rows = [];
const add = (ok, name, detail) => { rows.push({ ok, name, detail }); console.log(`${ok === true ? '✅' : ok === false ? '❌' : '⚠️ '} ${name} — ${detail}`); };
const get = async (url, headers = {}) => { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', ...headers }, signal: AbortSignal.timeout(15000) }); return { status: r.status, text: await r.text() }; };

const paper = (process.env.ALPACA_MODE || 'paper') !== 'live';
if (!process.env.ALPACA_API_KEY || !process.env.ALPACA_SECRET_KEY) add(false, 'Alpaca', 'clés absentes dans .env (ALPACA_API_KEY / ALPACA_SECRET_KEY)');
else {
  try {
    const h = { 'APCA-API-KEY-ID': process.env.ALPACA_API_KEY, 'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET_KEY };
    const q = await get('https://data.alpaca.markets/v2/stocks/snapshots?symbols=AAPL,SPY&feed=iex', h);
    const j = JSON.parse(q.text);
    if (q.status === 200 && j.AAPL) add(true, 'Alpaca (cours)', `AAPL dernier ${j.AAPL.latestTrade?.p} · bid ${j.AAPL.latestQuote?.bp} / ask ${j.AAPL.latestQuote?.ap}`);
    else add(false, 'Alpaca (cours)', `HTTP ${q.status} ${q.text.slice(0, 120)}`);
    const c = await get(`https://${paper ? 'paper-' : ''}api.alpaca.markets/v2/clock`, h);
    const cj = JSON.parse(c.text);
    add(c.status === 200, 'Alpaca (horloge)', c.status === 200 ? `marché ${cj.is_open ? 'OUVERT' : 'fermé'}, prochaine ouverture ${cj.next_open}` : `HTTP ${c.status}`);
  } catch (e) { add(false, 'Alpaca', e.message); }
}

if (!process.env.DATABASE_URL) add(false, 'Base Neon', 'DATABASE_URL absente : Warren ne gardera pas sa mémoire');
else {
  try {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false }, max: 1 });
    const r = await pool.query('select now() as t, (select count(*) from information_schema.tables where table_name like \'warren_%\') as n');
    add(true, 'Base Neon', `connectée, ${r.rows[0].n} table(s) Warren`);
    await pool.end();
  } catch (e) { add(false, 'Base Neon', e.message); }
}

try {
  const y = await get('https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=max&interval=1d');
  const j = JSON.parse(y.text);
  const n = j?.chart?.result?.[0]?.timestamp?.length ?? 0;
  add(n > 5000, 'Yahoo (historique long)', n ? `${n} séances SPY depuis ${new Date(j.chart.result[0].timestamp[0] * 1000).getUTCFullYear()}` : `HTTP ${y.status} : tests de crise impossibles`);
} catch (e) { add(false, 'Yahoo (historique long)', e.message); }

if (!process.env.FMP_API_KEY) add(null, 'FMP', 'pas de clé : estimations des bénéfices indisponibles (conseillé)');
else {
  try {
    const a = await get(`https://financialmodelingprep.com/stable/analyst-estimates?symbol=AAPL&period=annual&limit=3&apikey=${process.env.FMP_API_KEY}`);
    add(a.status === 200 && a.text.startsWith('['), 'FMP (estimations)', a.status === 200 ? 'estimations des analystes disponibles' : a.status === 402 ? 'non inclus dans ton offre (HTTP 402)' : `HTTP ${a.status}`);
  } catch (e) { add(false, 'FMP', e.message); }
}
if (!process.env.FINNHUB_API_KEY) add(null, 'Finnhub', 'pas de clé : avis des analystes et dernières publications indisponibles');
else {
  try {
    const a = await get(`https://finnhub.io/api/v1/stock/recommendation?symbol=AAPL&token=${process.env.FINNHUB_API_KEY}`);
    add(a.status === 200, 'Finnhub (analystes)', a.status === 200 ? 'ok' : `HTTP ${a.status}`);
  } catch (e) { add(false, 'Finnhub', e.message); }
}

try {
  const s = await get('http://localhost:3001/api/status');
  const j = JSON.parse(s.text);
  add(s.status === 200, 'Serveur local', `rôle ${j.role ?? '?'}, historique journalier ${j.dailyStore ? JSON.stringify(j.dailyStore).slice(0, 80) : '?'}`);
} catch { add(null, 'Serveur local', 'non démarré (lance node server.mjs)'); }

const bad = rows.filter((r) => r.ok === false).length;
console.log(`\n${bad ? `${bad} problème(s) à corriger avant l'ouverture.` : 'Tout est bon.'} Ouverture de Wall Street : 15h30 (Paris).`);
