// @ts-nocheck
/* Mode classe : créer ou rejoindre une classe, défis chronométrés, classement privé, progression dans l'Académie.
   Les classements sont calculés par le serveur. Utilise un pseudo, jamais ton vrai nom. */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { MODULES } from './academyData';

const TOTAL_LESSONS = MODULES.reduce((a, m) => a + m.lessons.length, 0);
const METRICS = [['return', 'Meilleur rendement'], ['sortino', 'Meilleur ratio de Sortino'], ['drawdown', 'Plus faible perte maximale']];
const eur = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('fr-FR')} €`);
const pc = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2).replace('.', ',')} %`;
const dateFr = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

function session() {
  try { const s = JSON.parse(localStorage.getItem('trading-station-session') || 'null'); return s?.pseudo ? s : null; } catch { return null; }
}
async function api(method: string, path: string, body?: any) {
  const s = session();
  if (!s) throw new Error('Connecte-toi à ton compte.');
  const r = await fetch(path, {
    method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Pseudo': s.pseudo, 'X-Pin': s.pin ?? '' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Erreur ${r.status}`);
  return d;
}
function localProgress() {
  try {
    const p = JSON.parse(localStorage.getItem('meridian.academy.v1') || '{}');
    return { lessons: Object.values(p.lessons ?? {}).filter(Boolean).length, quiz: p.quiz ?? {} };
  } catch { return { lessons: 0, quiz: {} }; }
}
const quizAvg = (q: any) => { const v = Object.entries(q ?? {}).map(([k, s]: any) => { const m = MODULES.find((x) => x.id === k); return m ? (s / m.quiz.length) * 100 : null; }).filter((x) => x != null) as number[]; return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };

function Detail({ id, onBack, onChanged }: { id: number; onBack: () => void; onChanged: () => void }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState('return');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('GET', `/api/class/${id}`).then((x) => { setD(x); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { void load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  const act = async (fn: () => Promise<any>, after?: () => void) => { setBusy(true); setErr(''); try { await fn(); await load(); after?.(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };

  if (!d) return <div className="cm-card">{err ? <p className="ac-warn">{err}</p> : <p className="muted">Chargement…</p>}<button className="lab-btn" onClick={onBack}>← Retour</button></div>;
  const teacher = d.role === 'teacher';
  return (
    <div className="cm-detail">
      <button className="sl-link" onClick={onBack}>← Mes classes</button>
      <div className="cm-card">
        <h3>{d.name}</h3>
        <p className="muted">Professeur : {d.teacher} · {d.members.length} élève(s) · tu es {teacher ? 'le professeur' : 'élève'}</p>
        {teacher && <p>Code à donner aux élèves : <b className="cm-code">{d.code}</b> <button className="sl-link" onClick={() => navigator.clipboard?.writeText(d.code)}>copier</button></p>}
      </div>
      {err && <p className="ac-warn">{err}</p>}

      <div className="cm-card">
        <h4>Défis</h4>
        {d.challenges.length === 0 && <p className="muted">Aucun défi pour l’instant.{teacher ? ' Lance le premier ci-dessous.' : ''}</p>}
        {d.challenges.map((c: any) => (
          <div key={c.id} className="cm-chal">
            <div className="cm-chal-head">
              <b>{c.title}</b>
              <span className={`cm-tag ${c.active ? 'on' : ''}`}>{c.active ? `en cours · fin le ${dateFr(c.end)}` : `terminé le ${dateFr(c.end)}`}</span>
              {teacher && <button className="sl-x" disabled={busy} onClick={() => act(() => api('DELETE', `/api/class/challenge/${c.id}`))} aria-label="Supprimer le défi">✕</button>}
            </div>
            <p className="muted">{c.metricLabel} · du {dateFr(c.start)} au {dateFr(c.end)} · {c.participants} participant(s) avec assez de données</p>
            {c.ranking.length === 0 ? <p className="muted">Pas encore de classement : il faut au moins deux points sur la courbe de capital pendant la période (passe quelques ordres).</p> : (
              <ol className="cm-rank">
                {c.ranking.map((r: any, i: number) => (
                  <li key={r.pseudo}><span>{i + 1}.</span><b>{r.pseudo}</b>
                    <em>{c.metric === 'sortino' ? r.value.toFixed(2).replace('.', ',') : c.metric === 'drawdown' ? `−${(r.value * 100).toFixed(2).replace('.', ',')} %` : pc(r.value)}</em></li>
                ))}
              </ol>
            )}
          </div>
        ))}
        {teacher && (
          <form className="cm-form" onSubmit={(e) => { e.preventDefault(); void act(() => api('POST', '/api/class/challenge', { classId: id, title, metric, days }), () => setTitle('')); }}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre du défi (ex. Meilleur Sortino en 2 semaines)" maxLength={60} />
            <select value={metric} onChange={(e) => setMetric(e.target.value)}>{METRICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label>Durée (jours)<input type="number" min={1} max={90} value={days} onChange={(e) => setDays(Number(e.target.value))} /></label>
            <button className="lab-btn" disabled={busy || title.trim().length < 3}>Lancer le défi</button>
          </form>
        )}
      </div>

      <div className="cm-card">
        <h4>Élèves</h4>
        {d.members.length === 0 ? <p className="muted">Personne n’a encore rejoint.</p> : (
          <div className="ex-scroll"><table className="sl-table">
            <thead><tr><th>Pseudo</th><th>Capital</th><th>Leçons (déclaré)</th><th>Quiz moyen (déclaré)</th>{teacher && <th></th>}</tr></thead>
            <tbody>
              {d.members.map((m: any) => (
                <Fragment key={m.pseudo}>
                  <tr>
                    <td>{m.pseudo}</td><td>{eur(m.equity)}</td>
                    <td>{m.progress?.lessons != null ? `${m.progress.lessons} / ${TOTAL_LESSONS}` : '—'}</td>
                    <td>{quizAvg(m.progress?.quiz) != null ? `${quizAvg(m.progress.quiz)} %` : '—'}</td>
                    {teacher && <td><button className="sl-x" disabled={busy} onClick={() => { if (confirm(`Retirer ${m.pseudo} de la classe ?`)) void act(() => api('POST', '/api/class/kick', { classId: id, pseudo: m.pseudo })); }} aria-label="Retirer">✕</button></td>}
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table></div>
        )}
        <p className="muted cm-note">La progression de l’Académie est envoyée par le navigateur de chaque élève : elle est indicative et ne doit pas servir à noter.</p>
      </div>

      <div className="cm-actions">
        {teacher
          ? <button className="lab-btn cm-danger" disabled={busy} onClick={() => { if (confirm('Supprimer définitivement cette classe et ses défis ?')) void act(() => api('DELETE', `/api/class/${id}`), () => { onChanged(); onBack(); }); }}>Supprimer la classe</button>
          : <button className="lab-btn cm-danger" disabled={busy} onClick={() => { if (confirm('Quitter cette classe ?')) void act(() => api('POST', '/api/class/leave', { id }), () => { onChanged(); onBack(); }); }}>Quitter la classe</button>}
      </div>
    </div>
  );
}

export default function ClassMode() {
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const logged = !!session();

  const load = useCallback(() => api('GET', '/api/class/mine').then((d) => { setList(d.classes); setErr(''); return d.classes; }).catch((e) => { setErr(e.message); setList([]); return []; }), []);
  useEffect(() => {
    if (!logged) return;
    load().then((cl: any[]) => { if (cl.some((c) => c.role === 'student')) { api('POST', '/api/class/progress', localProgress()).catch(() => {}); } });
  }, [load, logged]);

  if (!logged) return <section className="cm"><h2>Classe</h2><p className="muted">Connecte-toi à ton compte pour créer ou rejoindre une classe.</p></section>;
  if (open != null) return <section className="cm"><Detail id={open} onBack={() => setOpen(null)} onChanged={load} /></section>;

  const run = async (fn: () => Promise<any>, ok: string) => { setBusy(true); setMsg(''); try { const d = await fn(); setMsg(ok.replace('{code}', d?.code ?? '')); await load(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } };

  return (
    <section className="cm">
      <header>
        <h2>Classe</h2>
        <p className="muted">Un professeur crée une classe et donne le code aux élèves. Il lance des défis chronométrés (meilleur rendement, meilleur Sortino, plus faible perte), le classement est calculé par le serveur à partir de la vraie courbe de capital de chaque compte, et il suit la progression dans l’Académie. <b>Utilisez des pseudos, jamais vos vrais noms.</b></p>
      </header>
      {msg && <p className="cm-msg">{msg}</p>}
      {err && <p className="ac-warn">{err}</p>}

      <div className="cm-grid">
        <form className="cm-card" onSubmit={(e) => { e.preventDefault(); void run(() => api('POST', '/api/class/join', { code }), 'Classe rejointe.').then(() => setCode('')); }}>
          <h4>Rejoindre une classe</h4>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Code de la classe (6 caractères)" maxLength={8} />
          <button className="lab-btn" disabled={busy || code.trim().length < 4}>Rejoindre</button>
        </form>
        <form className="cm-card" onSubmit={(e) => { e.preventDefault(); void run(() => api('POST', '/api/class/create', { name }), 'Classe créée. Code à donner aux élèves : {code}').then(() => setName('')); }}>
          <h4>Créer une classe (professeur)</h4>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la classe (ex. NSI Terminale)" maxLength={40} />
          <button className="lab-btn" disabled={busy || name.trim().length < 2}>Créer</button>
        </form>
      </div>

      <div className="cm-card">
        <h4>Mes classes</h4>
        {list == null && <p className="muted">Chargement…</p>}
        {list && list.length === 0 && !err && <p className="muted">Tu n’as encore aucune classe.</p>}
        <ul className="cm-list">
          {(list ?? []).map((c) => (
            <li key={c.id}><button onClick={() => setOpen(c.id)}><b>{c.name}</b><span>{c.role === 'teacher' ? `professeur · code ${c.code}` : `élève · prof ${c.teacher}`} · {c.members} élève(s)</span></button></li>
          ))}
        </ul>
      </div>
    </section>
  );
}