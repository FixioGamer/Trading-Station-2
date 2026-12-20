// @ts-nocheck
/* Journal de trading : note pourquoi tu prends une position, comment tu te sentais, et apprends de tes erreurs répétées. Enregistré dans ce navigateur. */
import { useEffect, useMemo, useState } from 'react';
import { ASSETS } from './shared';

const KEY = 'meridian.journal.v1';
const EMOTIONS = ['Serein', 'Confiant', 'Impatient (peur de rater)', 'Peur', 'Revanche (récupérer une perte)', 'Ennui'];
const MISTAKES = ['Sans stop-loss', 'Contre la tendance', 'Position trop grosse', 'Trop de trades', 'Suivi d’une rumeur', 'Sorti trop tôt', 'Sorti trop tard'];
type Entry = { id: string; date: string; symbol: string; side: 'Achat' | 'Vente'; why: string; emotion: string; mistakes: string[]; result: number | null; lesson: string };

const load = (): Entry[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const pf = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} %`;

export default function Journal({ equity }: { equity?: any }) {
  const [list, setList] = useState<Entry[]>(load);
  const [f, setF] = useState({ symbol: '', side: 'Achat', why: '', emotion: EMOTIONS[0], mistakes: [] as string[], result: '', lesson: '' });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 500))); } catch {} }, [list]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = f.symbol.trim().toUpperCase();
    if (!sym || f.why.trim().length < 3) return;
    const r = f.result.trim() === '' ? null : Number(f.result.replace(',', '.'));
    setList([{ id: Math.random().toString(36).slice(2, 9), date: new Date().toISOString(), symbol: sym, side: f.side as any, why: f.why.trim().slice(0, 500), emotion: f.emotion, mistakes: f.mistakes, result: Number.isFinite(r as number) ? (r as number) : null, lesson: f.lesson.trim().slice(0, 500) }, ...list]);
    setF({ ...f, symbol: '', why: '', mistakes: [], result: '', lesson: '' });
  };

  const stats = useMemo(() => {
    const closed = list.filter((x) => x.result != null);
    const byEmo = EMOTIONS.map((e) => { const r = closed.filter((x) => x.emotion === e); return { e, n: r.length, avg: r.length ? r.reduce((a, b) => a + (b.result as number), 0) / r.length : null, win: r.length ? r.filter((x) => (x.result as number) > 0).length / r.length : null }; }).filter((x) => x.n > 0);
    const byMis = MISTAKES.map((m) => { const r = list.filter((x) => x.mistakes.includes(m)); const rc = r.filter((x) => x.result != null); return { m, n: r.length, avg: rc.length ? rc.reduce((a, b) => a + (b.result as number), 0) / rc.length : null }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    return { closed: closed.length, win: closed.length ? closed.filter((x) => (x.result as number) > 0).length / closed.length : null, avg: closed.length ? closed.reduce((a, b) => a + (b.result as number), 0) / closed.length : null, byEmo, byMis };
  }, [list]);

  const exportCsv = () => {
    const q = (s: any) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const csv = ['Date;Symbole;Sens;Raison;Etat;Erreurs;Resultat %;Lecon', ...list.map((x) => [x.date.slice(0, 10), x.symbol, x.side, q(x.why), q(x.emotion), q(x.mistakes.join(' | ')), x.result ?? '', q(x.lesson)].join(';'))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'journal-meridian.csv'; a.click();
  };
  const worst = stats.byMis.find((x) => x.n >= 2 && x.avg != null && x.avg < 0);

  return (
    <section className="tl">
      <header className="tl-head"><div><h2>Journal de trading</h2><p className="muted">Note <b>pourquoi</b> tu prends une position et dans quel état d’esprit. Avec le temps, tes statistiques montrent tes erreurs qui reviennent. Les données restent dans ce navigateur ; exporte-les en CSV pour les garder.</p></div>
        {list.length > 0 && <button className="lab-btn" onClick={exportCsv}>Exporter en CSV</button>}</header>

      <form className="jr-form" onSubmit={add}>
        <div className="jr-row">
          <label className="f">Symbole<input list="jr-list" value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value })} placeholder="AAPL" /></label>
          <datalist id="jr-list">{ASSETS.map((a: any) => <option key={a.symbol} value={a.symbol}>{a.name}</option>)}</datalist>
          <label className="f">Sens<select value={f.side} onChange={(e) => setF({ ...f, side: e.target.value })}><option>Achat</option><option>Vente</option></select></label>
          <label className="f">Comment tu te sens<select value={f.emotion} onChange={(e) => setF({ ...f, emotion: e.target.value })}>{EMOTIONS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="f">Résultat (%) si clôturé<input value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })} placeholder="ex. −3,5 ou 8" /></label>
        </div>
        <label className="f">Pourquoi cette position ?<textarea value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} rows={2} maxLength={500} placeholder="Ex. : cassure au-dessus de la MM 50 avec volume, objectif 5 %, stop sous le dernier creux." /></label>
        <div className="jr-chips"><span className="muted">Erreurs commises :</span>{MISTAKES.map((m) => <button type="button" key={m} className={`chip ${f.mistakes.includes(m) ? 'on' : ''}`} onClick={() => setF({ ...f, mistakes: f.mistakes.includes(m) ? f.mistakes.filter((x) => x !== m) : [...f.mistakes, m] })}>{m}</button>)}</div>
        <label className="f">Ce que j’ai appris (facultatif)<input value={f.lesson} onChange={(e) => setF({ ...f, lesson: e.target.value })} maxLength={500} /></label>
        <button className="lab-btn jr-save" type="submit" disabled={!f.symbol.trim() || f.why.trim().length < 3}>Ajouter au journal</button>
      </form>

      {list.length > 0 && (
        <div className="jr-stats">
          <div className="fc-scores"><div><span>Entrées</span><strong>{list.length}</strong></div><div><span>Clôturées avec résultat</span><strong>{stats.closed}</strong></div>
            <div><span>Taux de réussite</span><strong style={{ color: stats.win != null ? (stats.win >= 0.5 ? 'var(--up)' : 'var(--down)') : undefined }}>{stats.win != null ? `${Math.round(stats.win * 100)} %` : '—'}</strong></div>
            <div><span>Résultat moyen</span><strong style={{ color: (stats.avg ?? 0) >= 0 ? 'var(--up)' : 'var(--down)' }}>{stats.avg != null ? pf(stats.avg) : '—'}</strong></div></div>
          {worst && <p className="jr-alert">Ton erreur la plus coûteuse jusqu’ici : <b>{worst.m}</b> ({worst.n} fois, résultat moyen {pf(worst.avg as number)}). Avant ton prochain ordre, demande-toi si tu es en train de la refaire.</p>}
          {stats.byEmo.length > 0 && <div className="table-wrap"><table className="data-table"><thead><tr><th>État d’esprit</th><th className="num">Trades</th><th className="num">Réussite</th><th className="num">Résultat moyen</th></tr></thead>
            <tbody>{stats.byEmo.map((x) => <tr key={x.e}><td>{x.e}</td><td className="num">{x.n}</td><td className="num">{x.win != null ? Math.round(x.win * 100) + ' %' : '—'}</td><td className={`num ${(x.avg ?? 0) >= 0 ? 'up' : 'down'}`}>{x.avg != null ? pf(x.avg) : '—'}</td></tr>)}</tbody></table></div>}
          {stats.closed < 5 && <p className="muted">Les statistiques deviennent parlantes à partir d’une dizaine d’entrées avec résultat.</p>}
        </div>
      )}

      <div className="jr-list">
        {list.map((x) => (
          <article key={x.id} className="jr-entry">
            <div className="jr-top"><b>{x.symbol}</b><span className={`tag ${x.side === 'Achat' ? 'up' : 'down'}`}>{x.side}</span><span className="muted">{new Date(x.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })} · {x.emotion}</span>
              {x.result != null && <strong className={x.result >= 0 ? 'up' : 'down'}>{pf(x.result)}</strong>}
              <button className="sl-x" aria-label="Supprimer" onClick={() => { if (confirm('Supprimer cette entrée ?')) setList(list.filter((y) => y.id !== x.id)); }}>✕</button></div>
            <p>{x.why}</p>
            {x.mistakes.length > 0 && <p className="muted">Erreurs : {x.mistakes.join(', ')}</p>}
            {x.lesson && <p className="muted">Leçon : {x.lesson}</p>}
          </article>
        ))}
        {list.length === 0 && <p className="muted">Ton journal est vide. Ajoute ta première entrée ci-dessus, même pour une position fictive.</p>}
      </div>
    </section>
  );
}