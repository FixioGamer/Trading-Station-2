// @ts-nocheck
/* Demande à Warren : questions en français, réponses construites UNIQUEMENT à partir de ses vraies données
   (journal de décisions, positions, trades clôturés, apprentissage, calendrier économique, actualités, cours).
   Ce n'est pas un modèle de langage : si l'information n'existe pas dans ces données, Warren le dit. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSETS } from './shared';

type Msg = { who: 'me' | 'warren'; text: string; chips?: string[] };

const EX = [
  'Comment s’est passée ta journée ?',
  'Qu’as-tu compris de la journée économique ?',
  'Quelles sont tes positions ?',
  'Pourquoi as-tu acheté NVDA ?',
  'Qu’as-tu appris ?',
  'Quel est ton risque actuel ?',
];

const eur = (n: number) => (n ?? 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const pct = (n: number, d = 1) => `${n >= 0 ? '+' : ''}${n.toFixed(d).replace('.', ',')} %`;
const hhmm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const day = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
const sameDay = (a: number, b: number) => new Date(a).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) === new Date(b).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

async function getJson(url: string, ms = 20000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function findSymbols(q: string): string[] {
  const out = new Set<string>();
  const up = q.toUpperCase();
  const words = up.match(/\b[A-Z][A-Z.\-]{0,5}\b/g) ?? [];
  const set = new Set(ASSETS.map((a: any) => a.symbol));
  words.forEach((w) => { if (set.has(w) && !['A', 'I', 'ET', 'ON', 'IT', 'ALL', 'ARE', 'FOR', 'NOW', 'SO', 'AI'].includes(w)) out.add(w); });
  const nq = ` ${norm(q)} `;
  ASSETS.forEach((a: any) => {
    const n = norm(a.name).replace(/[.,]|\binc\b|\bcorp\b|\bcorporation\b|\bltd\b|\bplc\b|\bco\b/g, '').trim();
    if (n.length >= 4 && nq.includes(` ${n} `)) out.add(a.symbol);
  });
  return [...out].slice(0, 3);
}

export default function WarrenChat({ quotes }: { quotes?: any }) {
  const [msgs, setMsgs] = useState<Msg[]>([
    { who: 'warren', text: 'Bonjour, je suis Warren. Demande-moi ce que j’ai fait, pourquoi, ce que j’ai compris de la journée économique ou ce que j’ai appris. Je réponds à partir de mes vraies données : journal, positions, calendrier, actualités.', chips: EX },
  ]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs, busy]);

  const nameOf = useMemo(() => { const m: Record<string, string> = {}; ASSETS.forEach((a: any) => { m[a.symbol] = a.name; }); return m; }, []);

  async function answer(question: string): Promise<string> {
    const nq = norm(question);
    const syms = findSymbols(question);
    const has = (...w: string[]) => w.some((x) => nq.includes(x));

    const bot = await getJson('/api/bot', 30000).catch(() => null);
    if (!bot) return 'Je n’arrive pas à joindre mon serveur pour le moment (il est peut-être en train de se réveiller). Réessaie dans une minute.';

    const lines: string[] = [];
    const now = Date.now();

    /* ---- pourquoi (achat / vente / trade) sur une valeur ---- */
    if (syms.length && has('pourquoi', 'raison', 'explique', 'achete', 'vendu', 'vends', 'trade', 'position', 'ouvert', 'clotur', 'short', 'decision')) {
      for (const s of syms) {
        const pos = (bot.positions ?? []).find((p: any) => p.symbol === s);
        const closed = (bot.closed ?? []).filter((t: any) => t.symbol === s).slice(0, 4);
        const logs = (bot.log ?? []).filter((l: any) => String(l.text).toUpperCase().includes(s)).slice(0, 5);
        lines.push(`**${s}** (${nameOf[s] ?? s})`);
        if (pos) {
          const side = pos.quantity < 0 ? 'vente à découvert' : 'achat';
          const pnlPct = pos.averagePriceUSD ? ((pos.lastPriceUSD - pos.averagePriceUSD) / pos.averagePriceUSD) * 100 * (pos.quantity < 0 ? -1 : 1) : 0;
          lines.push(`Position ouverte : ${side}${pos.leverage > 1 ? ` avec levier ×${pos.leverage}` : ''}, prix moyen ${pos.averagePriceUSD?.toFixed(2)} $, dernier prix ${pos.lastPriceUSD?.toFixed(2)} $ (${pct(pnlPct, 2)}).${pos.strategy ? ` Elle vient de ma stratégie « ${pos.strategy} ».` : ''}${pos.openedAt ? ` Ouverte à ${hhmm(pos.openedAt)} le ${day(pos.openedAt)}.` : ''}`);
        } else lines.push('Je n’ai aucune position ouverte sur cette valeur en ce moment.');
        if (logs.length) lines.push('Ce que mon journal dit :\n' + logs.map((l: any) => `• ${hhmm(l.t)} : ${l.text}`).join('\n'));
        else lines.push('Mon journal récent (40 dernières lignes) ne mentionne pas cette valeur : je ne peux pas t’expliquer une décision que je n’ai pas enregistrée.');
        if (closed.length) lines.push('Trades récemment clôturés : ' + closed.map((t: any) => `${t.direction === 'SHORT' ? 'short' : 'long'} ${t.entryUSD?.toFixed(2)} → ${t.exitUSD?.toFixed(2)} $ (${t.pnlEUR != null ? eur(t.pnlEUR) : '—'})`).join(' ; ') + '.');
      }
      const qt = quotes?.[syms[0]];
      if (qt?.last) lines.push(`Cours actuel de ${syms[0]} : ${qt.last.toFixed(2)} $${qt.changePct != null ? ` (${pct(qt.changePct, 2)} aujourd’hui)` : ''}.`);
      lines.push('Je ne sais expliquer que ce que mon journal contient. Je ne reconstitue pas de raisons après coup.');
      return lines.join('\n\n');
    }

    /* ---- journée économique ---- */
    if (has('econom', 'macro', 'calendrier', 'fed', 'bce', 'inflation', 'cpi', 'emploi', 'nfp', 'pib', 'taux', 'compris')) {
      const cal = await getJson('/api/calendar', 25000).catch(() => null);
      const ev = (cal?.events ?? []).filter((e: any) => sameDay(e.time, now));
      if (!ev.length) {
        lines.push('Je ne vois aucun événement économique enregistré pour aujourd’hui, ou le calendrier est indisponible pour l’instant (sa source gratuite est parfois limitée).');
      } else {
        const done = ev.filter((e: any) => e.actual != null && e.actual !== '');
        const todo = ev.filter((e: any) => e.actual == null || e.actual === '').filter((e: any) => e.time > now);
        const hi = (e: any) => e.impact === 'high' ? 0 : e.impact === 'medium' ? 1 : 2;
        lines.push(`Aujourd’hui, ${ev.length} événement(s) au calendrier, dont ${ev.filter((e: any) => e.impact === 'high').length} à fort impact.`);
        if (done.length) {
          lines.push('**Déjà publiés :**\n' + done.sort((a: any, b: any) => hi(a) - hi(b)).slice(0, 8).map((e: any) => {
            const a = parseFloat(String(e.actual).replace(',', '.')), f = parseFloat(String(e.forecast).replace(',', '.'));
            const sur = Number.isFinite(a) && Number.isFinite(f) ? (a > f ? ' → au-dessus des attentes' : a < f ? ' → en dessous des attentes' : ' → conforme aux attentes') : '';
            return `• ${hhmm(e.time)} ${e.currency ?? ''} ${e.title} : ${e.actual}${e.forecast ? ` (prévu ${e.forecast})` : ''}${sur}`;
          }).join('\n'));
        }
        if (todo.length) lines.push('**À venir :**\n' + todo.sort((a: any, b: any) => a.time - b.time).slice(0, 6).map((e: any) => `• ${hhmm(e.time)} ${e.currency ?? ''} ${e.title}${e.forecast ? ` (prévu ${e.forecast})` : ''}${e.impact === 'high' ? ' ⚠ fort impact' : ''}`).join('\n'));
      }
      if (bot.regime) lines.push(`Mon régime de marché détecté : **${typeof bot.regime === 'string' ? bot.regime : JSON.stringify(bot.regime)}**.`);
      if (bot.note) lines.push(`Ma dernière note : ${bot.note}`);
      lines.push('Limite honnête : je lis les chiffres publiés et leur écart avec les prévisions, mais je ne « comprends » pas l’économie comme un économiste. Je m’en sers comme contexte pour mes règles de prudence.');
      return lines.join('\n\n');
    }

    /* ---- actualités d'une valeur ---- */
    if (has('actu', 'news', 'nouvelle', 'info') ) {
      const url = syms.length ? `/api/news?scope=symbol&symbol=${syms[0]}&limit=10` : '/api/news?scope=top&limit=10';
      const d = await getJson(url, 25000).catch(() => null);
      const items = d?.items ?? [];
      if (!items.length) return 'Je ne trouve pas d’actualités pour le moment (flux indisponibles ou rien de récent).';
      lines.push(syms.length ? `Dernières actualités sur ${syms[0]} :` : 'À la une en ce moment :');
      lines.push(items.slice(0, 6).map((i: any) => `• ${i.title} (${i.source})`).join('\n'));
      lines.push('Je ne fais que lister les titres : je ne résume pas les articles et je n’en déduis pas de prévision.');
      return lines.join('\n\n');
    }

    /* ---- apprentissage ---- */
    if (has('appris', 'apprentissage', 'cerveau', 'entrain', 'simulation', 'genome', 'version')) {
      const L = bot.learning ?? {};
      lines.push(`Je suis en version **${bot.version ?? '?'}**. Mon apprentissage, en chiffres réels :`);
      lines.push(`• ${Number(L.genomesTested ?? 0).toLocaleString('fr-FR')} stratégies candidates testées\n• ${Number(L.simulations ?? 0).toLocaleString('fr-FR')} simulations, ${Number(L.mcPaths ?? 0).toLocaleString('fr-FR')} trajectoires Monte-Carlo\n• ${L.library ?? 0} stratégies gardées en bibliothèque\n• ${L.conditions ?? 0} conditions de marché surveillées\n• ${L.crisisWindows ?? 0} fenêtres de crise étudiées sur ${L.longSymbols ?? 0} valeurs`);
      lines.push('Une stratégie n’entre en bibliothèque qu’après avoir réussi plusieurs tests séparés. Cela ne garantit pas qu’elle gagnera demain : les marchés changent.');
      return lines.join('\n\n');
    }

    /* ---- risque ---- */
    if (has('risque', 'drawdown', 'levier', 'exposition', 'perte', 'securite')) {
      const st = bot.stats ?? {};
      lines.push(`Capital : **${eur(bot.equity)}** (${pct(bot.returnPct ?? 0, 2)} depuis 100 000 €). Exposition : ${st.exposurePct ?? '—'} % du capital investi.`);
      lines.push(`Baisse actuelle depuis mon plus haut : ${bot.drawdown ?? 0} %. Pire baisse historique : ${st.maxDrawdown ?? '—'} %.`);
      const lev = (bot.positions ?? []).filter((p: any) => (p.leverage ?? 1) > 1).length;
      lines.push(`${(bot.positions ?? []).length} position(s) ouverte(s), dont ${lev} avec levier.`);
      lines.push('Ces chiffres décrivent le passé récent, pas un plafond de perte futur.');
      return lines.join('\n\n');
    }

    /* ---- positions / portefeuille ---- */
    if (has('position', 'portefeuille', 'detiens', 'ouvert', 'en ce moment')) {
      const ps = bot.positions ?? [];
      if (!ps.length) return `Je n’ai aucune position ouverte. Capital : ${eur(bot.equity)}, dont ${eur(bot.cash)} en liquidités.`;
      lines.push(`J’ai ${ps.length} position(s) ouverte(s) :`);
      lines.push(ps.map((p: any) => {
        const pnl = p.averagePriceUSD ? ((p.lastPriceUSD - p.averagePriceUSD) / p.averagePriceUSD) * 100 * (p.quantity < 0 ? -1 : 1) : 0;
        return `• **${p.symbol}** ${p.quantity < 0 ? 'short' : 'long'}${p.leverage > 1 ? ` ×${p.leverage}` : ''} : entrée ${p.averagePriceUSD?.toFixed(2)} $, actuel ${p.lastPriceUSD?.toFixed(2)} $ (${pct(pnl, 2)})${p.strategy ? ` · ${p.strategy}` : ''}`;
      }).join('\n'));
      lines.push('Demande-moi « pourquoi as-tu acheté X ? » pour voir ce que mon journal en dit.');
      return lines.join('\n\n');
    }

    /* ---- journée / résumé (par défaut) ---- */
    if (has('journee', 'aujourd', 'resume', 'bilan', 'quoi de neuf', 'comment', 'ca va', 'perform', 'resultat', 'gagn')) {
      const todayClosed = (bot.closed ?? []).filter((t: any) => t.closedAt && sameDay(t.closedAt, now));
      const pnl = todayClosed.reduce((a: number, t: any) => a + (t.pnlEUR ?? 0), 0);
      const ret = bot.stats?.returns ?? {};
      lines.push(`Capital : **${eur(bot.equity)}**, soit ${pct(bot.returnPct ?? 0, 2)} depuis le départ.`);
      const r1 = ret.day ?? ret['1d'] ?? ret.today;
      if (typeof r1 === 'number') lines.push(`Variation sur la journée : ${pct(r1, 2)}.`);
      lines.push(todayClosed.length ? `Aujourd’hui j’ai clôturé ${todayClosed.length} trade(s) pour ${eur(pnl)} au total.` : 'Je n’ai clôturé aucun trade aujourd’hui.');
      lines.push(`Positions ouvertes : ${(bot.positions ?? []).length}.${bot.regime ? ` Régime de marché : ${typeof bot.regime === 'string' ? bot.regime : JSON.stringify(bot.regime)}.` : ''}`);
      const recent = (bot.log ?? []).slice(0, 5);
      if (recent.length) lines.push('Mes dernières lignes de journal :\n' + recent.map((l: any) => `• ${hhmm(l.t)} : ${l.text}`).join('\n'));
      if (bot.note) lines.push(`Note : ${bot.note}`);
      return lines.join('\n\n');
    }

    /* ---- inconnu ---- */
    if (syms.length) {
      const s = syms[0];
      const qt = quotes?.[s];
      return `Tu parles de ${s} (${nameOf[s] ?? s})${qt?.last ? `, qui cote ${qt.last.toFixed(2)} $` : ''}. Précise ta question : « pourquoi as-tu acheté ${s} ? », « actualités ${s} »… Je ne donne pas de prévision de prix.`;
    }
    return 'Je n’ai pas compris cette question. Je peux parler de : ma journée, mes positions, pourquoi j’ai pris un trade (cite le symbole), le calendrier économique du jour, les actualités, mon risque, ce que j’ai appris. Je ne donne pas de prévisions ni de conseils d’investissement.';
  }

  async function ask(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    setQ('');
    setMsgs((m) => [...m, { who: 'me', text: t }]);
    setBusy(true);
    try {
      const a = await answer(t);
      setMsgs((m) => [...m, { who: 'warren', text: a }]);
    } catch (e: any) {
      setMsgs((m) => [...m, { who: 'warren', text: `Je n’ai pas pu répondre : ${e?.message ?? 'erreur'}.` }]);
    } finally { setBusy(false); }
  }

  const render = (text: string) => text.split('\n').map((ln, i) => {
    const parts = ln.split(/(\*\*[^*]+\*\*)/g);
    return <div key={i} className="wc-line">{parts.map((p, k) => (p.startsWith('**') ? <strong key={k}>{p.slice(2, -2)}</strong> : <span key={k}>{p}</span>))}{ln === '' && <br />}</div>;
  });

  return (
    <section className="wc">
      <header className="wc-head">
        <div><h3>Demande à Warren</h3>
          <p className="muted">Pose-lui une question en français. Il répond avec ses vraies données, pas avec des suppositions. Ce n’est pas un chatbot généraliste, et il ne donne ni prévision ni conseil.</p></div>
      </header>
      <div className="wc-box" ref={box}>
        {msgs.map((m, i) => (
          <div key={i} className={`wc-msg ${m.who}`}>
            <div className="wc-bubble">{render(m.text)}</div>
            {m.chips && <div className="wc-chips">{m.chips.map((c) => <button key={c} onClick={() => ask(c)}>{c}</button>)}</div>}
          </div>
        ))}
        {busy && <div className="wc-msg warren"><div className="wc-bubble wc-typing">Warren consulte ses données…</div></div>}
        <div ref={end} />
      </div>
      <form className="wc-form" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. : Pourquoi as-tu acheté NVDA ?" maxLength={200} aria-label="Question pour Warren" />
        <button type="submit" disabled={busy || !q.trim()}>Envoyer</button>
      </form>
      <div className="wc-chips wc-under">{EX.map((c) => <button key={c} onClick={() => ask(c)} disabled={busy}>{c}</button>)}</div>
    </section>
  );
}