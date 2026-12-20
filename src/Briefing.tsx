// @ts-nocheck
/* Briefing du matin + Score de santé du marché.
   Tout est calculé dans le navigateur à partir des données déjà publiques du site (cours, calendrier, actualités, Warren).
   Le score est un indicateur maison de LECTURE du climat, pas une prévision. */
import { useEffect, useMemo, useState } from 'react';
import { ASSETS } from './shared';

const INDICES = [['SPY', 'S&P 500'], ['QQQ', 'Nasdaq 100'], ['DIA', 'Dow Jones'], ['IWM', 'Petites valeurs']];
const REFUGES = [['TLT', 'Obligations longues'], ['GLD', 'Or'], ['UUP', 'Dollar'], ['USO', 'Pétrole'], ['VXX', 'Volatilité (peur)']];
const SECTORS = [['XLK', 'Technologie'], ['SMH', 'Semi-conducteurs'], ['XLF', 'Finance'], ['XLE', 'Énergie'], ['XLV', 'Santé'], ['XLY', 'Conso. discrétionnaire'], ['XLP', 'Conso. de base'], ['XLI', 'Industrie'], ['XLB', 'Matériaux'], ['XLU', 'Services publics'], ['XLRE', 'Immobilier'], ['XLC', 'Communication']];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pc = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')} %`);
const hhmm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const sameDay = (a: number, b: number) => new Date(a).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) === new Date(b).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const cls = (v: number | null | undefined) => (v == null ? '' : v > 0.0001 ? 'up' : v < -0.0001 ? 'down' : '');

async function getJson(url: string, ms = 25000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** Score 0–100 : 0 = peur panique, 50 = neutre, 100 = euphorie. Formule affichée à l'écran. */
export function healthScore(ch: Record<string, number | null>, stocks: number[]) {
  const spyQ = ['SPY', 'QQQ', 'IWM'].map((s) => ch[s]).filter((v) => v != null) as number[];
  const refuge = ['TLT', 'GLD', 'UUP'].map((s) => ch[s]).filter((v) => v != null) as number[];
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const up = stocks.length ? (stocks.filter((v) => v > 0).length / stocks.length) * 100 : 50;
  const parts = [
    { key: 'Largeur', detail: `${up.toFixed(0)} % des actions montent`, pts: clamp((up - 50) * 0.5, -25, 25), max: 25 },
    { key: 'Indices', detail: `S&P, Nasdaq, petites valeurs : ${pc(avg(spyQ))} en moyenne`, pts: clamp(avg(spyQ) * 10, -20, 20), max: 20 },
    { key: 'Peur', detail: ch.VXX != null ? `Volatilité (VXX) : ${pc(ch.VXX)}` : 'Volatilité indisponible', pts: ch.VXX != null ? -clamp(ch.VXX * 1.5, -15, 15) : 0, max: 15 },
    { key: 'Appétit pour le risque', detail: `Actions ${pc(avg(spyQ))} contre refuges (obligations, or, dollar) ${pc(avg(refuge))}`, pts: clamp((avg(spyQ) - avg(refuge)) * 6, -15, 15), max: 15 },
  ];
  const score = Math.round(clamp(50 + parts.reduce((a, p) => a + p.pts, 0), 0, 100));
  const label = score < 25 ? 'Peur' : score < 42 ? 'Prudence' : score < 58 ? 'Neutre' : score < 75 ? 'Confiance' : 'Euphorie';
  return { score, label, parts, up };
}

function Gauge({ score, label }: { score: number; label: string }) {
  const a = Math.PI * (1 - score / 100); // 0 → gauche, 100 → droite
  const cx = 110, cy = 105, r = 85;
  const x = cx + Math.cos(a) * (r - 12), y = cy - Math.sin(a) * (r - 12);
  const arc = (from: number, to: number, color: string) => {
    const p = (s: number) => { const t = Math.PI * (1 - s / 100); return [cx + Math.cos(t) * r, cy - Math.sin(t) * r]; };
    const [x1, y1] = p(from), [x2, y2] = p(to);
    return <path d={`M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`} stroke={color} strokeWidth="14" fill="none" />;
  };
  return (
    <svg viewBox="0 0 220 130" className="bf-gauge" role="img" aria-label={`Score de santé du marché : ${score} sur 100, ${label}`}>
      {arc(0, 25, '#ff6b81')}{arc(25, 42, '#ff9a5c')}{arc(42, 58, '#9aa3b8')}{arc(58, 75, '#7ddc9a')}{arc(75, 100, '#2fbf94')}
      <line x1={cx} y1={cy} x2={x} y2={y} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="6" fill="#fff" />
    </svg>
  );
}

export default function Briefing({ onOpen }: { onOpen?: (s: string) => void }) {
  const [snap, setSnap] = useState<any>(null);
  const [cal, setCal] = useState<any>(null);
  const [earn, setEarn] = useState<any>(null);
  const [news, setNews] = useState<any>(null);
  const [bot, setBot] = useState<any>(null);
  const [ipo, setIpo] = useState<any>(null);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(0);

  const nameOf = useMemo(() => { const m: Record<string, string> = {}; ASSETS.forEach((a: any) => { m[a.symbol] = a.name; }); return m; }, []);

  useEffect(() => {
    fetch('/api/ipo').then((r) => (r.ok ? r.json() : null)).then(setIpo).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true;
    const run = async () => {
      const syms = [...new Set([...ASSETS.map((a: any) => a.symbol), ...INDICES.map((x) => x[0]), ...REFUGES.map((x) => x[0]), ...SECTORS.map((x) => x[0])])].slice(0, 890);
      const [s, c, e, n, b] = await Promise.allSettled([
        getJson(`/api/snapshots?symbols=${syms.join(',')}`, 40000), getJson('/api/calendar'), getJson('/api/earnings'), getJson('/api/news?scope=top&limit=30'), getJson('/api/bot', 30000),
      ]);
      if (!live) return;
      if (s.status === 'fulfilled') { setSnap(s.value.snapshots ?? {}); setErr(''); } else setErr('Cours indisponibles pour le moment (le serveur se réveille peut-être). Réessaie dans une minute.');
      if (c.status === 'fulfilled') setCal(c.value);
      if (e.status === 'fulfilled') setEarn(e.value);
      if (n.status === 'fulfilled') setNews(n.value);
      if (b.status === 'fulfilled') setBot(b.value);
      setAt(Date.now());
    };
    void run();
    const id = setInterval(run, 90_000);
    return () => { live = false; clearInterval(id); };
  }, []);

  const ch = useMemo(() => {
    const o: Record<string, number | null> = {};
    Object.entries(snap ?? {}).forEach(([k, v]: any) => { o[k] = v?.price && v?.prevClose ? (v.price / v.prevClose - 1) * 100 : null; });
    return o;
  }, [snap]);

  const stocks = useMemo(() => ASSETS.filter((a: any) => !/ETF|Indices|Matières premières|Obligations/i.test(a.sector ?? '')).map((a: any) => ch[a.symbol]).filter((v) => v != null) as number[], [ch]);
  const H = useMemo(() => (snap ? healthScore(ch, stocks) : null), [snap, ch, stocks]);

  const movers = useMemo(() => {
    const rows = ASSETS.filter((a: any) => !/ETF|Indices|Matières premières|Obligations/i.test(a.sector ?? '')).map((a: any) => {
      const s = snap?.[a.symbol]; return s && ch[a.symbol] != null ? { symbol: a.symbol, name: a.name, ch: ch[a.symbol] as number, dollars: (s.price ?? 0) * (s.volume ?? 0) } : null;
    }).filter(Boolean) as any[];
    const liquid = rows.filter((r) => r.dollars > 2e7); // évite les valeurs peu échangées
    const sorted = [...liquid].sort((a, b) => b.ch - a.ch);
    return { up: sorted.slice(0, 5), down: sorted.slice(-5).reverse() };
  }, [snap, ch]);

  const now = Date.now();
  const events = useMemo(() => (cal?.events ?? []).filter((e: any) => sameDay(e.time, now) && e.impact !== 'low').sort((a: any, b: any) => a.time - b.time).slice(0, 10), [cal]);
  const earnList = useMemo(() => (earn?.earnings ?? []).filter((e: any) => e.time > now - 6 * 3600_000 && e.time < now + 36 * 3600_000).slice(0, 12), [earn]);
  const sectors = useMemo(() => SECTORS.map(([s, n]) => ({ s, n, v: ch[s] })).filter((x) => x.v != null).sort((a, b) => (b.v as number) - (a.v as number)), [ch]);

  // « Ce qu'il faut surveiller » : phrases fabriquées à partir des données ci-dessus, jamais inventées
  const watch = useMemo(() => {
    const out: string[] = [];
    if (H) out.push(`Climat : **${H.label.toLowerCase()}** (score ${H.score}/100). ${H.up >= 60 ? 'Plus de la moitié des actions progressent.' : H.up <= 40 ? 'La majorité des actions reculent.' : 'Le marché est partagé.'}`);
    if (sectors.length) out.push(`Secteur le plus fort : **${sectors[0].n}** (${pc(sectors[0].v)}). Le plus faible : **${sectors[sectors.length - 1].n}** (${pc(sectors[sectors.length - 1].v)}).`);
    const next = events.find((e: any) => e.time > now && e.impact === 'high');
    if (next) out.push(`Prochain événement à fort impact : **${next.title}** à ${hhmm(next.time)} (heure de Paris)${next.forecast ? `, prévu ${next.forecast}` : ''}. Les prix peuvent bouger vite autour de l’annonce.`);
    if (earnList.length) out.push(`Résultats d’entreprises attendus : ${earnList.slice(0, 5).map((e: any) => `**${e.symbol}**`).join(', ')}.`);
    return out;
  }, [H, sectors, events, earnList]);

  // état de la séance américaine (heure de New York)
  const session = useMemo(() => {
    const ny = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const mins = ny.getHours() * 60 + ny.getMinutes(); const wd = ny.getDay();
    if (wd === 0 || wd === 6) return 'weekend';
    return mins < 570 ? 'avant' : mins < 960 ? 'ouvert' : 'clos';
  }, [snap]);
  const THEMES: [RegExp, string][] = [
    [/fed|powell|rate cut|rate hike|taux|inflation|cpi|ppi|treasury|yield|fomc/i, 'la politique monétaire, les taux et l’inflation'],
    [/earnings|results|revenue|guidance|profit|bénéfice|résultats/i, 'les résultats d’entreprises'],
    [/oil|crude|opec|pétrole|energy/i, 'le pétrole et l’énergie'],
    [/tariff|trade war|douane|china|chine|sanction/i, 'le commerce international et les droits de douane'],
    [/war|iran|israel|ukraine|russia|gaza|missile|attack|guerre/i, 'les tensions géopolitiques'],
    [/\bai\b|nvidia|openai|chip|semiconductor|intelligence artificielle/i, 'l’intelligence artificielle et les semi-conducteurs'],
    [/jobs|payroll|unemployment|employment|emploi|chômage/i, 'l’emploi'],
    [/bank|credit|banque|crédit|default/i, 'le secteur bancaire et le crédit'],
  ];
  const recap = useMemo(() => {
    if (!snap) return null;
    const lines: string[] = [];
    const idx = INDICES.map(([k, n]) => ({ n, v: ch[k] })).filter((x) => x.v != null) as any[];
    if (idx.length) {
      const best = [...idx].sort((a, b) => b.v - a.v)[0];
      const avg = idx.reduce((a, x) => a + x.v, 0) / idx.length;
      const tone = avg > 0.8 ? 'nettement positive' : avg > 0.15 ? 'positive' : avg < -0.8 ? 'nettement négative' : avg < -0.15 ? 'négative' : 'plutôt calme';
      lines.push(`Séance ${tone} : ${idx.map((x) => `${x.n} ${pc(x.v)}`).join(', ')}. Le mieux orienté : **${best.n}**.`);
    }
    if (H) lines.push(`Sur ${stocks.length} actions suivies, **${H.up.toFixed(0)} %** progressent.`);
    if (sectors.length >= 2) lines.push(`Les secteurs en tête : **${sectors[0].n}** (${pc(sectors[0].v)}) et **${sectors[1].n}** (${pc(sectors[1].v)}) ; en retrait : **${sectors[sectors.length - 1].n}** (${pc(sectors[sectors.length - 1].v)}).`);
    if (movers.up[0] && movers.down[0]) lines.push(`Plus forte hausse parmi les valeurs liquides : **${movers.up[0].name}** (${pc(movers.up[0].ch)}) ; plus forte baisse : **${movers.down[0].name}** (${pc(movers.down[0].ch)}).`);
    const titles: string[] = (news?.items ?? []).map((n: any) => String(n.title ?? ''));
    const found = THEMES.map(([re, label]) => ({ label, n: titles.filter((t) => re.test(t)).length })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 3);
    if (found.length) lines.push(`Dans l’actualité, les sujets qui reviennent le plus : ${found.map((f) => `**${f.label}** (${f.n} titres)`).join(', ')}.`);
    const pub = events.filter((e: any) => e.actual);
    if (pub.length) lines.push(`Publiés aujourd’hui : ${pub.slice(0, 3).map((e: any) => `**${e.title}** ${e.actual}${e.forecast ? ` (prévu ${e.forecast})` : ''}`).join(' ; ')}.`);
    return lines;
  }, [snap, ch, H, sectors, movers, news, events, stocks]);

  const rich = (t: string) => t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>));
  const Row = ({ s, n }: any) => (
    <button className={`bf-row ${cls(ch[s])}`} onClick={() => onOpen?.(s)}><span>{n}<small>{s}</small></span><b>{pc(ch[s])}</b></button>
  );

  return (
    <section className="bf">
      <header className="bf-head">
        <div>
          <h2>Briefing du jour</h2>
          <p className="muted">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })} · mis à jour {at ? hhmm(at) : '…'} · variations par rapport à la clôture précédente (cours différés en mode gratuit)</p>
        </div>
      </header>
      {err && <p className="ac-warn">{err}</p>}
      {!snap && !err && <p className="muted">Préparation du briefing…</p>}

      {ipo && (
        <div className="bf-card">
          <h4>Introductions en bourse à venir</h4>
          {ipo.available && (ipo.ipos ?? []).length > 0 ? (
            <ul className="bf-watch">{ipo.ipos.slice(0, 8).map((x: any, i: number) => <li key={i}><b>{x.symbol || '—'}</b> · {x.name} <span className="muted">· {new Date(x.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}{x.price ? ` · ${x.price} $` : ''}{x.exchange ? ` · ${x.exchange}` : ''}</span></li>)}</ul>
          ) : (
            <p className="muted">{ipo.available ? 'Aucune introduction annoncée dans les 30 prochains jours.' : 'Indisponible : ajoute la clé gratuite FINNHUB_API_KEY sur le serveur pour activer cette carte.'}</p>
          )}
        </div>
      )}

      {recap && recap.length > 0 && (
        <div className="bf-card bf-recap">
          <h4>{session === 'clos' ? 'Bilan de la séance' : session === 'ouvert' ? 'La séance en cours' : session === 'avant' ? 'Avant l’ouverture (variations de la veille)' : 'Dernière séance'}</h4>
          <ul className="bf-watch">{recap.map((w, i) => <li key={i}>{rich(w)}</li>)}</ul>
          {(news?.items ?? []).length > 0 && (<>
            <h4>Les titres qui ont marqué la journée</h4>
            <ul className="bf-news">{(news.items as any[]).slice(0, 8).map((n, i) => <li key={i}>{n.title}<small> · {n.source}</small></li>)}</ul>
          </>)}
          <p className="muted bf-note">Résumé généré automatiquement à partir des cours et des titres de presse disponibles : il n’interprète pas les causes à ta place.</p>
        </div>
      )}

      {H && (
        <div className="bf-grid">
          <div className="bf-card bf-score">
            <div className="bf-score-head"><h4>Santé du marché</h4><span className={`bf-badge ${H.score < 42 ? 'down' : H.score >= 58 ? 'up' : ''}`}>{H.label}</span></div>
            <Gauge score={H.score} label={H.label} />
            <div className="bf-scoreval"><b>{H.score}</b><span>/ 100</span></div>
            <ul className="bf-parts">
              {H.parts.map((p) => (
                <li key={p.key}><span>{p.key}</span><i><u style={{ width: `${Math.abs(p.pts) / p.max * 100}%`, marginLeft: p.pts >= 0 ? '50%' : `${50 - Math.abs(p.pts) / p.max * 50}%`, background: p.pts >= 0 ? '#2fbf94' : '#ff6b81' }} /></i><small>{p.detail}</small></li>
              ))}
            </ul>
            <p className="muted bf-note">Indicateur maison : 50 + largeur du marché + indices + peur (volatilité) + appétit pour le risque, borné entre 0 et 100. Il décrit le climat du moment, il ne prédit rien.</p>
          </div>

          <div className="bf-card">
            <h4>À surveiller</h4>
            <ul className="bf-watch">{watch.map((w, i) => <li key={i}>{rich(w)}</li>)}</ul>
            <h4>Indices</h4>
            <div className="bf-rows">{INDICES.map(([s, n]) => <Row key={s} s={s} n={n} />)}</div>
            <h4>Valeurs refuges et matières premières</h4>
            <div className="bf-rows">{REFUGES.map(([s, n]) => <Row key={s} s={s} n={n} />)}</div>
          </div>
        </div>
      )}

      {sectors.length > 0 && (
        <div className="bf-card">
          <h4>Secteurs, du plus fort au plus faible</h4>
          <div className="bf-sectors">
            {sectors.map((x) => (
              <button key={x.s} className={`bf-tile ${cls(x.v)}`} style={{ opacity: 0.55 + Math.min(0.45, Math.abs(x.v as number) / 3) }} onClick={() => onOpen?.(x.s)}>
                <b>{x.n}</b><span>{pc(x.v)}</span><small>{x.s}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {(movers.up.length > 0) && (
        <div className="bf-grid">
          <div className="bf-card"><h4>Plus fortes hausses (valeurs liquides)</h4><div className="bf-rows">{movers.up.map((m: any) => <Row key={m.symbol} s={m.symbol} n={m.name} />)}</div></div>
          <div className="bf-card"><h4>Plus fortes baisses (valeurs liquides)</h4><div className="bf-rows">{movers.down.map((m: any) => <Row key={m.symbol} s={m.symbol} n={m.name} />)}</div></div>
        </div>
      )}

      <div className="bf-grid">
        <div className="bf-card">
          <h4>Calendrier économique du jour</h4>
          {!cal && <p className="muted">Chargement…</p>}
          {cal && events.length === 0 && <p className="muted">Aucun événement important enregistré aujourd’hui (ou source momentanément limitée).</p>}
          <ul className="bf-events">
            {events.map((e: any) => (
              <li key={e.id} className={e.time < now ? 'past' : ''}>
                <time>{hhmm(e.time)}</time>
                <span>{e.currency} · {e.title}{e.impact === 'high' && <em> fort impact</em>}</span>
                <small>{e.actual ? `publié ${e.actual}` : e.forecast ? `prévu ${e.forecast}` : ''}</small>
              </li>
            ))}
          </ul>
          <h4>Résultats d’entreprises (prochaines heures)</h4>
          {earn && earnList.length === 0 && <p className="muted">{earn.source?.startsWith('Aucune clé') ? 'Source non configurée (clé FINNHUB_API_KEY manquante sur le serveur).' : 'Rien d’attendu dans les 36 prochaines heures.'}</p>}
          <div className="bf-chips">{earnList.map((e: any) => <button key={e.symbol + e.time} onClick={() => onOpen?.(e.symbol)}>{e.symbol} <small>{hhmm(e.time)}</small></button>)}</div>
        </div>

        <div className="bf-card">
          <h4>À la une</h4>
          {!news && <p className="muted">Chargement…</p>}
          <ul className="bf-news">{(news?.items ?? []).slice(0, 6).map((n: any, i: number) => <li key={i}>{n.title}<small> · {n.source}</small></li>)}</ul>
          <h4>Warren aujourd’hui</h4>
          {!bot && <p className="muted">Warren injoignable pour le moment.</p>}
          {bot && (
            <div className="bf-warren">
              <div>Capital <b>{Math.round(bot.equity ?? 0).toLocaleString('fr-FR')} €</b> ({pc(bot.returnPct)}) · {(bot.positions ?? []).length} position(s)</div>
              {bot.regime && <div className="muted">Régime détecté : {typeof bot.regime === 'string' ? bot.regime : JSON.stringify(bot.regime)}</div>}
              {bot.note && <div className="muted">{bot.note}</div>}
              <div className="bf-chips">{(bot.positions ?? []).slice(0, 8).map((p: any) => <button key={p.symbol} onClick={() => onOpen?.(p.symbol)}>{p.symbol} <small>{p.quantity < 0 ? 'short' : 'long'}</small></button>)}</div>
            </div>
          )}
        </div>
      </div>
      <p className="muted bf-note">Informations indicatives, sans valeur de conseil en investissement. Cours différés et sources gratuites : des écarts avec les plateformes professionnelles sont normaux.</p>
    </section>
  );
}