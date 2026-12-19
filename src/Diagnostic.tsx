// @ts-nocheck
/* Diagnostic Meridian : enregistre les erreurs de la page et l'état des appels serveur, pour les copier en un clic.
   Ne stocke ni mots de passe, ni PIN, ni contenu des requêtes : seulement méthode, chemin (sans paramètres), statut et durée. */
import { useEffect, useState } from 'react';

const MAX = 60;
const errors: string[] = [];
const calls: string[] = [];
const slow: string[] = [];
let installed = false;
const listeners = new Set<() => void>();
const ping = () => listeners.forEach((f) => f());
const hhmm = () => new Date().toLocaleTimeString('fr-FR');
const push = (arr: string[], s: string) => { arr.push(s.slice(0, 400)); if (arr.length > MAX) arr.shift(); ping(); };
const cleanPath = (u: string) => { try { const x = new URL(u, location.href); return (x.origin === location.origin ? '' : x.host) + x.pathname; } catch { return String(u).split('?')[0]; } };
const fmt = (a: any) => { try { return a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(a); } catch { return String(a); } };

export function installDiagnostics() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => push(errors, `${hhmm()} ERREUR ${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => push(errors, `${hhmm()} PROMESSE REJETÉE ${fmt(e.reason)}`));
  const ce = console.error.bind(console);
  console.error = (...a) => { push(errors, `${hhmm()} console.error ${a.map(fmt).join(' ')}`); ce(...a); };
  const cw = console.warn.bind(console);
  console.warn = (...a) => { push(errors, `${hhmm()} console.warn ${a.map(fmt).join(' ')}`); cw(...a); };
  const of = window.fetch.bind(window);
  window.fetch = async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    const method = (init?.method || input?.method || 'GET').toUpperCase();
    const t0 = performance.now();
    try {
      const r = await of(input, init);
      const ms = Math.round(performance.now() - t0);
      const line = `${hhmm()} ${method} ${cleanPath(url)} → ${r.status} (${ms} ms)`;
      if (!r.ok) push(calls, line);
      else if (ms > 4000) push(slow, line);
      return r;
    } catch (e: any) {
      push(calls, `${hhmm()} ${method} ${cleanPath(url)} → ÉCHEC réseau (${e?.name ?? 'erreur'}) après ${Math.round(performance.now() - t0)} ms`);
      throw e;
    }
  };
}

function gpu() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return 'WebGL indisponible';
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    return `${gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}${c.getContext ? '' : ''}`;
  } catch { return 'inconnu'; }
}
function ver() {
  try { return `${document.querySelector('script[src*="index"]')?.getAttribute('src') ?? ''}`; } catch { return ''; }
}

function report(tab: string) {
  const mem = (performance as any).memory;
  const nav = performance.getEntriesByType('navigation')[0] as any;
  return [
    '=== DIAGNOSTIC MERIDIAN ===',
    `Date : ${new Date().toLocaleString('fr-FR')}`,
    `Onglet ouvert : ${tab}`,
    `Page : ${location.origin}${location.pathname}`,
    `Navigateur : ${navigator.userAgent}`,
    `Écran : ${innerWidth}×${innerHeight} (pixel ratio ${devicePixelRatio})`,
    `Carte graphique : ${gpu()}`,
    `CPU logiques : ${navigator.hardwareConcurrency ?? '?'} · RAM approx. : ${(navigator as any).deviceMemory ?? '?'} Go${mem ? ` · mémoire JS : ${Math.round(mem.usedJSHeapSize / 1e6)} Mo` : ''}`,
    `Réseau : ${(navigator as any).connection?.effectiveType ?? '?'} · en ligne : ${navigator.onLine}`,
    `Chargement de la page : ${nav ? Math.round(nav.loadEventEnd || nav.domContentLoadedEventEnd) + ' ms' : '?'}`,
    `Script principal : ${ver()}`,
    `Connecté : ${(() => { try { return JSON.parse(localStorage.getItem('trading-station-session') || 'null')?.pseudo ? 'oui' : 'non'; } catch { return '?'; } })()}`,
    '',
    `--- Erreurs et avertissements (${errors.length}) ---`,
    errors.length ? errors.join('\n') : 'aucune',
    '',
    `--- Appels serveur en échec (${calls.length}) ---`,
    calls.length ? calls.join('\n') : 'aucun',
    '',
    `--- Appels lents > 4 s (${slow.length}) ---`,
    slow.length ? slow.join('\n') : 'aucun',
  ].join('\n');
}

export default function Diagnostic({ tab }: { tab: string }) {
  const [, setN] = useState(0);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState('');
  useEffect(() => { installDiagnostics(); const f = () => setN((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const n = errors.length + calls.length;
  const copy = async () => {
    const t = report(tab);
    try { await navigator.clipboard.writeText(t); setDone('Copié ! Colle-le dans le chat.'); }
    catch { const ta = document.getElementById('dg-text') as HTMLTextAreaElement | null; ta?.select(); setDone('Sélectionne le texte et copie-le (Ctrl+C).'); }
  };
  return (
    <div className="dg">
      {open && (
        <div className="dg-panel">
          <b>Diagnostic</b>
          <p>{n === 0 ? 'Rien d’anormal enregistré depuis le chargement.' : `${errors.length} erreur(s)/avertissement(s), ${calls.length} appel(s) en échec.`} Le rapport ne contient ni mot de passe ni PIN.</p>
          <textarea id="dg-text" readOnly value={report(tab)} rows={9} />
          <div className="dg-row"><button onClick={copy}>Copier le rapport</button><button onClick={() => { errors.length = 0; calls.length = 0; slow.length = 0; ping(); setDone('Vidé.'); }}>Vider</button></div>
          {done && <span className="dg-done">{done}</span>}
        </div>
      )}
      <button className={`dg-fab ${n ? 'bad' : ''}`} onClick={() => { setOpen((o) => !o); setDone(''); }} aria-label="Diagnostic" title="Diagnostic (copier un rapport pour Claude)">{n ? `⚠ ${n}` : '🛠'}</button>
    </div>
  );
}