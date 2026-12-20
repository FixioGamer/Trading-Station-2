// @ts-nocheck
/* Onglet Académie : cours interactif (modules, quiz, calculateurs, cas historiques avec vrais graphiques). */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createChart, LineSeries, createSeriesMarkers } from 'lightweight-charts';
import { Compound, Recovery, Payoff, Valuation, PatternTrainer, Earnings, TaylorTool, FxTool, DebtTool, NpvTool, DcfTool, LboTool, BondTool, OptionTool, PortfolioTool, VarTool } from './AcademyTools';
import { MODULES, type CaseStudy, type Lesson, type Module } from './academyData';
import { dailyReturns } from './Lab3DMath';

const PART_ORDER = ['Bourse et trading', 'Finance de marché', 'Finance d’entreprise', 'Macro et géopolitique', 'Analyse d’entreprise', 'Macroéconomie', 'Microéconomie', 'Portefeuille et produits', 'Trading algorithmique'];
const MODS = [...MODULES].sort((a, b) => PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part));

const KEY = 'meridian.academy.v1';
type Progress = { lessons: Record<string, boolean>; quiz: Record<string, number>; exam: Record<string, number> };

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const p = JSON.parse(raw); return { lessons: p.lessons ?? {}, quiz: p.quiz ?? {}, exam: p.exam ?? {} }; }
  } catch {}
  return { lessons: {}, quiz: {}, exam: {} };
}

/** **gras** et `code` */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong>
          : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code>
          : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

const toSec = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000);
const fmtPct = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')} %`;
const num = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');

/* ---------------- graphique de cas historique ---------------- */
function CaseChart({ study }: { study: CaseStudy }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'load' | 'ok' | 'err'>('load');
  const [ends, setEnds] = useState<{ label: string; color: string; pct: number | null }[]>([]);

  useEffect(() => {
    let live = true;
    const el = box.current!;
    const chart = createChart(el, {
      width: el.clientWidth, height: 320,
      layout: { background: { color: 'transparent' }, textColor: '#8a8c94' },
      grid: { vertLines: { color: 'rgba(255,255,255,.05)' }, horzLines: { color: 'rgba(255,255,255,.05)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,.1)' },
      timeScale: { borderColor: 'rgba(255,255,255,.1)' },
      leftPriceScale: { visible: study.series.some((x) => x.axis === 'left'), borderColor: 'rgba(255,255,255,.1)' },
    });
    const ro = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth }));
    ro.observe(el);
    const t0 = toSec(study.from), t1 = toSec(study.to) + 86400;

    (async () => {
      const out: { label: string; color: string; pct: number | null }[] = [];
      let any = false;
      for (const s of study.series) {
        let pts: { time: number; value: number }[] = [];
        let all: { time: number; value: number }[] = [];
        try {
          if (s.points) pts = s.points.map(([d, v]) => ({ time: toSec(d), value: v }));
          else {
            const r = await fetch(`/api/history?symbol=${s.symbol}&interval=1day`, { headers: { Accept: 'application/json' } });
            const d = await r.json();
            all = (d.candles ?? []).map((c: any) => ({ time: typeof c.time === 'number' ? c.time : toSec(String(c.time).slice(0, 10)), value: c.close })).sort((a: any, b: any) => a.time - b.time);
            pts = all.filter((p: any) => p.time >= t0 && p.time <= t1);
          }
        } catch {}
        pts.sort((a, b) => a.time - b.time);
        if (pts.length < 2) { out.push({ label: s.label, color: s.color, pct: null }); continue; }
        const base = pts[0].value;
        const raw = s.raw || s.axis === 'left';
        const data = pts.map((p) => ({ time: p.time, value: raw ? p.value : (p.value / base) * 100 }));
        if (!live) return;
        const line = chart.addSeries(LineSeries, { color: s.color, lineWidth: 2, priceLineVisible: false, title: '', ...(s.axis === 'left' ? { priceScaleId: 'left' } : {}) });
        line.setData(data);
        if (s.ma && all.length > s.ma) {
          const sma: { time: number; value: number }[] = [];
          let sum = 0;
          all.forEach((p, i) => { sum += p.value; if (i >= s.ma) sum -= all[i - s.ma].value; if (i >= s.ma - 1) sma.push({ time: p.time, value: sum / s.ma }); });
          const maWin = sma.filter((p) => p.time >= t0 && p.time <= t1);
          const ml = chart.addSeries(LineSeries, { color: '#f0c35a', lineWidth: 2, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, title: `MM ${s.ma}` });
          ml.setData(maWin.map((p) => ({ time: p.time, value: raw ? p.value : (p.value / base) * 100 })));
          if (s.markCross) {
            const m = new Map(sma.map((p) => [p.time, p.value]));
            const marks: any[] = []; let prev: boolean | null = null; let lastT = 0;
            pts.forEach((p) => { const v = m.get(p.time); if (v == null) return; const above = p.value > v; if (prev != null && above !== prev && p.time - lastT > 86400 * 5) { marks.push({ time: p.time, position: above ? 'belowBar' : 'aboveBar', color: above ? '#2ebd85' : '#f6465d', shape: above ? 'arrowUp' : 'arrowDown', text: above ? 'Repasse au-dessus' : 'Casse la MM ' + s.ma }); lastT = p.time; } prev = above; });
            try { createSeriesMarkers(line, marks); } catch {}
          }
        }
        out.push({ label: s.label, color: s.color, pct: raw ? null : data[data.length - 1].value - 100 });
        any = true;
      }
      if (!live) return;
      chart.timeScale().fitContent();
      setEnds(out);
      setStatus(any ? 'ok' : 'err');
    })();

    return () => { live = false; ro.disconnect(); chart.remove(); };
  }, [study]);

  return (
    <div className="ac-case">
      <h4>{study.title}</h4>
      {status === 'load' && <p className="muted">Chargement des données…</p>}
      {status === 'err' && <p className="muted">Données indisponibles pour le moment (le serveur est peut-être en train de se réveiller). Réessaie dans une minute.</p>}
      <div ref={box} className="ac-chart" style={{ display: status === 'err' ? 'none' : 'block' }} />
      <div className="ac-legend">
        {ends.map((e) => (
          <span key={e.label}><i style={{ background: e.color }} />{e.label}{e.pct != null && <b> {fmtPct(e.pct)}</b>}</span>
        ))}
      </div>
      {study.approx && <p className="ac-warn">Repères approximatifs écrits à la main : la source gratuite ne remonte pas avant 2016. Sert à comprendre la dynamique, pas à mesurer au point près.</p>}
      {study.read.map((r, i) => <p key={i} className="ac-read"><Rich text={r} /></p>)}
    </div>
  );
}

/* ---------------- calculateurs ---------------- */
function Field({ label, value, onChange, step = 'any' }: any) {
  return (
    <label className="ac-field">{label}
      <input type="number" step={step} value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
    </label>
  );
}

function Sizer() {
  const [cap, setCap] = useState(10000);
  const [risk, setRisk] = useState(1);
  const [entry, setEntry] = useState(50);
  const [stop, setStop] = useState(48);
  const perShare = Math.abs(entry - stop);
  const budget = (cap * risk) / 100;
  const qty = perShare > 0 ? Math.floor(budget / perShare) : 0;
  const notional = qty * entry;
  return (
    <div className="ac-tool">
      <h4>Calculateur : taille de position</h4>
      <div className="ac-grid">
        <Field label="Capital" value={cap} onChange={setCap} />
        <Field label="Risque par trade (%)" value={risk} onChange={setRisk} />
        <Field label="Prix d’entrée" value={entry} onChange={setEntry} />
        <Field label="Prix du stop" value={stop} onChange={setStop} />
      </div>
      <div className="ac-out">
        <div><span>Perte maximale</span><strong>{num(budget)}</strong></div>
        <div><span>Risque par action</span><strong>{num(perShare)}</strong></div>
        <div><span>Nombre d’actions</span><strong>{qty}</strong></div>
        <div><span>Taille de la position</span><strong>{num(notional, 0)} ({cap ? num((notional / cap) * 100, 0) : '0'} % du capital)</strong></div>
      </div>
      {notional > cap && <p className="ac-warn">Cette position dépasse ton capital : cela supposerait un levier. Réduis le risque ou éloigne le stop.</p>}
      {entry === stop && <p className="ac-warn">Le stop doit être différent du prix d’entrée.</p>}
    </div>
  );
}

function Expectancy() {
  const [win, setWin] = useState(40);
  const [gain, setGain] = useState(3);
  const [loss, setLoss] = useState(1);
  const e = (win / 100) * gain - (1 - win / 100) * loss;
  const be = loss / (gain + loss) * 100;
  return (
    <div className="ac-tool">
      <h4>Calculateur : espérance d’une stratégie</h4>
      <div className="ac-grid">
        <Field label="Trades gagnants (%)" value={win} onChange={setWin} />
        <Field label="Gain moyen (en R)" value={gain} onChange={setGain} />
        <Field label="Perte moyenne (en R)" value={loss} onChange={setLoss} />
      </div>
      <div className="ac-out">
        <div><span>Espérance par trade</span><strong className={e >= 0 ? 'pos' : 'neg'}>{e >= 0 ? '+' : ''}{num(e)} R</strong></div>
        <div><span>Taux de réussite minimal pour ne rien perdre</span><strong>{num(be, 0)} %</strong></div>
        <div><span>Sur 100 trades</span><strong className={e >= 0 ? 'pos' : 'neg'}>{e >= 0 ? '+' : ''}{num(e * 100, 0)} R</strong></div>
      </div>
      <p className="muted">1R = ce que tu risques sur un trade. Teste : 80 % de réussite avec +0,3R et −2R donne une espérance négative.</p>
    </div>
  );
}

function PerfTool({ equity }: { equity: { t: number; v: number }[] }) {
  const stats = useMemo(() => {
    const pts = (equity ?? []).filter((p) => p.v > 0);
    const r = dailyReturns(pts);
    if (r.length < 8) return null;
    const n = r.length;
    const mean = r.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
    const dd = Math.sqrt(r.reduce((a, b) => a + Math.min(b, 0) ** 2, 0) / n);
    const k = Math.sqrt(252);
    const byDay = new Map<string, number>();
    pts.forEach((p) => byDay.set(new Date(p.t).toISOString().slice(0, 10), p.v));
    const vals = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((e) => e[1]);
    let peak = vals[0], maxDD = 0;
    vals.forEach((v) => { peak = Math.max(peak, v); maxDD = Math.max(maxDD, 1 - v / peak); });
    const total = vals[vals.length - 1] / vals[0] - 1;
    return { n, sharpe: sd > 0 ? (mean / sd) * k : NaN, sortino: dd > 0 ? (mean / dd) * k : NaN, vol: sd * k * 100, maxDD: maxDD * 100, total: total * 100 };
  }, [equity]);

  return (
    <div className="ac-tool">
      <h4>Tes propres statistiques (courbe de capital de ton compte)</h4>
      {!stats ? (
        <p className="muted">Pas encore assez de jours de données sur ton compte (il en faut au moins une dizaine). Reviens après quelques jours de trading.</p>
      ) : (
        <>
          <div className="ac-out">
            <div><span>Rendement total</span><strong className={stats.total >= 0 ? 'pos' : 'neg'}>{fmtPct(stats.total)}</strong></div>
            <div><span>Volatilité annualisée</span><strong>{num(stats.vol, 1)} %</strong></div>
            <div><span>Ratio de Sharpe</span><strong>{num(stats.sharpe)}</strong></div>
            <div><span>Ratio de Sortino</span><strong>{num(stats.sortino)}</strong></div>
            <div><span>Drawdown maximal</span><strong className="neg">−{num(stats.maxDD, 1)} %</strong></div>
            <div><span>Jours analysés</span><strong>{stats.n}</strong></div>
          </div>
          <p className="muted">Calculé sur les rendements quotidiens, taux sans risque = 0, annualisé par √252. Sur quelques semaines, ces chiffres bougent beaucoup : ils ne prouvent rien tant que l’historique est court.</p>
        </>
      )}
    </div>
  );
}

/* ---------------- quiz ---------------- */
function QuizBlock({ mod, onScore, best }: { mod: Module; onScore: (n: number) => void; best: number | undefined }) {
  const [ans, setAns] = useState<Record<number, number>>({});
  const [done, setDone] = useState(false);
  const score = mod.quiz.reduce((a, q, i) => a + (ans[i] === q.answer ? 1 : 0), 0);
  const all = Object.keys(ans).length === mod.quiz.length;
  return (
    <div className="ac-quiz">
      <h3>Quiz du module{best != null ? ` · meilleur score : ${best}/${mod.quiz.length}` : ''}</h3>
      {mod.quiz.map((q, i) => (
        <div key={i} className="ac-q">
          <p><b>{i + 1}.</b> <Rich text={q.q} /></p>
          {q.options.map((o, k) => {
            const chosen = ans[i] === k;
            const cls = done ? (k === q.answer ? 'good' : chosen ? 'bad' : '') : chosen ? 'sel' : '';
            return <button key={k} className={`ac-opt ${cls}`} disabled={done} onClick={() => setAns((a) => ({ ...a, [i]: k }))}>{o}</button>;
          })}
          {done && <p className="ac-why"><Rich text={q.why} /></p>}
        </div>
      ))}
      {!done ? (
        <button className="lab-btn" disabled={!all} onClick={() => { setDone(true); onScore(score); }}>{all ? 'Valider mes réponses' : `Réponds à toutes les questions (${Object.keys(ans).length}/${mod.quiz.length})`}</button>
      ) : (
        <div className="ac-score">
          <strong>Score : {score} / {mod.quiz.length}</strong>
          <span>{score === mod.quiz.length ? ' Parfait.' : score >= mod.quiz.length * 0.6 ? ' Bien, relis les explications des erreurs.' : ' Relis le module puis recommence.'}</span>
          <button className="lab-btn" onClick={() => { setAns({}); setDone(false); }}>Recommencer</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- examen par partie ---------------- */
function ExamBlock({ part, best, onScore }: { part: string; best: number | undefined; onScore: (pct: number) => void }) {
  const [attempt, setAttempt] = useState(0);
  const pool = useMemo(() => MODS.filter((m) => m.part === part).flatMap((m) => m.quiz.map((q) => ({ ...q, from: m.title }))), [part]);
  const qs = useMemo(() => {
    const arr = [...pool];
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr.slice(0, Math.min(12, arr.length));
  }, [pool, attempt]);
  const [ans, setAns] = useState<Record<number, number>>({});
  const [done, setDone] = useState(false);
  const score = qs.reduce((s, q, i) => s + (ans[i] === q.answer ? 1 : 0), 0);
  const pct = Math.round((score / qs.length) * 100);
  const all = Object.keys(ans).length === qs.length;
  const verdict = pct >= 80 ? 'Excellent : la partie est maîtrisée.' : pct >= 60 ? 'Validé. Relis les explications des erreurs.' : 'À retravailler : reprends les modules où tu as perdu des points.';
  return (
    <div className="ac-quiz">
      <h3>Examen · {part}{best != null ? ` · meilleur résultat : ${best} %` : ''}</h3>
      <p className="muted">{qs.length} questions tirées au hasard dans tous les quiz de cette partie. À chaque tentative, le tirage change. Aucune limite de temps, aucune note enregistrée ailleurs que dans ce navigateur.</p>
      {qs.map((q, i) => (
        <div key={`${attempt}-${i}`} className="ac-q">
          <p><b>{i + 1}.</b> <Rich text={q.q} /> <small className="muted">({q.from})</small></p>
          {q.options.map((o, k) => {
            const chosen = ans[i] === k;
            const cls = done ? (k === q.answer ? 'good' : chosen ? 'bad' : '') : chosen ? 'sel' : '';
            return <button key={k} className={`ac-opt ${cls}`} disabled={done} onClick={() => setAns((x) => ({ ...x, [i]: k }))}>{o}</button>;
          })}
          {done && <p className="ac-why"><Rich text={q.why} /></p>}
        </div>
      ))}
      {!done ? (
        <button className="lab-btn" disabled={!all} onClick={() => { setDone(true); onScore(pct); }}>{all ? 'Valider l’examen' : `Réponds à toutes les questions (${Object.keys(ans).length}/${qs.length})`}</button>
      ) : (
        <div className="ac-score">
          <strong>Résultat : {score} / {qs.length} ({pct} %)</strong> <span>{verdict}</span>
          <button className="lab-btn" onClick={() => { setAns({}); setDone(false); setAttempt((n) => n + 1); }}>Nouvel examen</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- page ---------------- */
export default function Academy({ equity }: { equity: { t: number; v: number }[] }) {
  const [prog, setProg] = useState<Progress>(loadProgress);
  const [modId, setModId] = useState(MODS[0].id);
  const [lessonId, setLessonId] = useState<string>(MODS[0].lessons[0].id);
  const [examPart, setExamPart] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch {} }, [prog]);

  const mod = MODS.find((m) => m.id === modId)!;
  const lesson: Lesson | 'quiz' = lessonId === 'quiz' ? 'quiz' : mod.lessons.find((l) => l.id === lessonId) ?? mod.lessons[0];
  const doneCount = (m: Module) => m.lessons.filter((l) => prog.lessons[`${m.id}:${l.id}`]).length;
  const totalLessons = MODS.reduce((a, m) => a + m.lessons.length, 0);
  const totalDone = MODS.reduce((a, m) => a + doneCount(m), 0);

  const go = (m: string, l: string) => { setExamPart(null); setModId(m); setLessonId(l); setTimeout(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); };
  const nextOf = () => {
    if (lesson === 'quiz') { const i = MODS.findIndex((m) => m.id === modId); const n = MODS[i + 1]; return n ? () => go(n.id, n.lessons[0].id) : null; }
    const i = mod.lessons.findIndex((l) => l.id === lesson.id);
    return i < mod.lessons.length - 1 ? () => go(mod.id, mod.lessons[i + 1].id) : () => go(mod.id, 'quiz');
  };
  const resume = () => { for (const m of MODS) { const l = m.lessons.find((x) => !prog.lessons[`${m.id}:${x.id}`]); if (l) { go(m.id, l.id); return; } } };
  const partStats = (p: string) => { const ms = MODS.filter((m) => m.part === p); const t = ms.reduce((s, m) => s + m.lessons.length, 0); const d = ms.reduce((s, m) => s + doneCount(m), 0); return { t, d }; };
  const markDone = () => { if (lesson !== 'quiz') setProg((p) => ({ ...p, lessons: { ...p.lessons, [`${mod.id}:${lesson.id}`]: true } })); const n = nextOf(); n?.(); };

  return (
    <section className="ac">
      <header className="ac-head" ref={topRef}>
        <div>
          <h2>Académie</h2>
          <p className="muted">Un cursus en neuf parties, de la bourse aux options, de la finance d’entreprise à la macro et la géopolitique, avec des simulateurs, des exemples réels sur graphique (1973, 2008, 2020, 2022) et un examen par partie. Contenu pédagogique, pas un conseil d’investissement.</p>
        </div>
        <div className="ac-total"><strong>{totalDone}</strong> / {totalLessons} leçons<div className="ac-bar"><i style={{ width: `${(totalDone / totalLessons) * 100}%` }} /></div>{totalDone < totalLessons && <button className="lab-btn" onClick={resume}>{totalDone === 0 ? 'Commencer' : 'Reprendre'}</button>}</div>
      </header>

      <div className="ac-layout">
        <nav className="ac-nav">
          {MODS.map((m, k) => (
            <div key={m.id} className={`ac-mod ${m.id === modId ? 'on' : ''}`}>
              {(k === 0 || MODS[k - 1].part !== m.part) && (<div className="ac-part">{m.part} <small>{partStats(m.part).d}/{partStats(m.part).t}</small><button className={`ac-examlink ${examPart === m.part ? 'on' : ''}`} onClick={() => setExamPart(m.part)}>Examen{prog.exam[m.part] != null ? ` · ${prog.exam[m.part]} %` : ''}</button></div>)}
              <button className="ac-modbtn" onClick={() => go(m.id, m.lessons[0].id)}>
                <span className="ac-n">{k + 1}</span>
                <span><b>{m.title}</b><small>{m.level} · {m.minutes} min · {doneCount(m)}/{m.lessons.length}{prog.quiz[m.id] != null ? ` · quiz ${prog.quiz[m.id]}/${m.quiz.length}` : ''}</small></span>
              </button>
              {m.id === modId && (
                <ul>
                  {m.lessons.map((l) => (
                    <li key={l.id}><button className={lessonId === l.id ? 'on' : ''} onClick={() => go(m.id, l.id)}>{prog.lessons[`${m.id}:${l.id}`] ? '✓ ' : ''}{l.title}</button></li>
                  ))}
                  <li><button className={lessonId === 'quiz' ? 'on' : ''} onClick={() => go(m.id, 'quiz')}>🎯 Quiz du module</button></li>
                </ul>
              )}
            </div>
          ))}
        </nav>

        <article className="ac-main">
          {examPart ? (
            <ExamBlock key={examPart} part={examPart} best={prog.exam[examPart]} onScore={(pct) => setProg((p) => ({ ...p, exam: { ...p.exam, [examPart]: Math.max(p.exam[examPart] ?? 0, pct) } }))} />
          ) : lesson === 'quiz' ? (
            <QuizBlock key={mod.id} mod={mod} best={prog.quiz[mod.id]} onScore={(n) => setProg((p) => ({ ...p, quiz: { ...p.quiz, [mod.id]: Math.max(p.quiz[mod.id] ?? 0, n) } }))} />
          ) : (
            <>
              <p className="ac-crumb">Module {MODS.indexOf(mod) + 1} · {mod.title}</p>
              <h3>{lesson.title}</h3>
              {lesson.id === mod.lessons[0].id && <p className="ac-intro"><Rich text={mod.intro} /></p>}
              {lesson.body.map((p, i) => <p key={i}><Rich text={p} /></p>)}
              {lesson.key && (
                <div className="ac-key"><b>À retenir</b><ul>{lesson.key.map((k, i) => <li key={i}><Rich text={k} /></li>)}</ul></div>
              )}
              {lesson.tool === 'sizer' && <Sizer />}
              {lesson.tool === 'expectancy' && <Expectancy />}
              {lesson.tool === 'perf' && <PerfTool equity={equity} />}
              {lesson.tool === 'compound' && <Compound />}
              {lesson.tool === 'recovery' && <Recovery />}
              {lesson.tool === 'payoff' && <Payoff />}
              {lesson.tool === 'valuation' && <Valuation />}
              {lesson.tool === 'trainer' && <PatternTrainer />}
              {lesson.tool === 'earnings' && <Earnings />}
              {lesson.tool === 'taylor' && <TaylorTool />}
              {lesson.tool === 'fx' && <FxTool />}
              {lesson.tool === 'debt' && <DebtTool />}
              {lesson.tool === 'npv' && <NpvTool />}
              {lesson.tool === 'dcf' && <DcfTool />}
              {lesson.tool === 'lbo' && <LboTool />}
              {lesson.tool === 'bond' && <BondTool />}
              {lesson.tool === 'option' && <OptionTool />}
              {lesson.tool === 'portfolio' && <PortfolioTool />}
              {lesson.tool === 'var' && <VarTool />}
              {lesson.study && <CaseChart key={lesson.id} study={lesson.study} />}
              <div className="ac-actions">
                <button className="lab-btn" onClick={markDone}>{prog.lessons[`${mod.id}:${lesson.id}`] ? 'Leçon suivante →' : 'J’ai compris · leçon suivante →'}</button>
              </div>
            </>
          )}
        </article>
      </div>
    </section>
  );
}