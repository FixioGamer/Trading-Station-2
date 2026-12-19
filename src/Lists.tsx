// @ts-nocheck
/* Listes personnelles de valeurs (comme des playlists). Enregistrées dans ce navigateur. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ASSETS } from './shared';

const KEY = 'meridian.lists.v1';
export type WList = { id: string; name: string; symbols: string[] };
const SYMS = new Set(ASSETS.map((a: any) => a.symbol));

function load(): WList[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((l) => l && typeof l.id === 'string' && Array.isArray(l.symbols)).slice(0, 30) : [];
  } catch { return []; }
}

export function useLists() {
  const [lists, setLists] = useState<WList[]>(load);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(lists)); } catch {} }, [lists]);
  const create = useCallback((name: string, symbols: string[] = []) => {
    const id = Math.random().toString(36).slice(2, 9);
    setLists((l) => (l.length >= 30 ? l : [...l, { id, name: name.trim().slice(0, 30) || 'Ma liste', symbols }]));
    return id;
  }, []);
  const rename = useCallback((id: string, name: string) => setLists((l) => l.map((x) => (x.id === id ? { ...x, name: name.trim().slice(0, 30) || x.name } : x))), []);
  const remove = useCallback((id: string) => setLists((l) => l.filter((x) => x.id !== id)), []);
  const toggle = useCallback((id: string, sym: string) => setLists((l) => l.map((x) => (x.id !== id ? x : x.symbols.includes(sym) ? { ...x, symbols: x.symbols.filter((s) => s !== sym) } : x.symbols.length >= 200 ? x : { ...x, symbols: [...x.symbols, sym] }))), []);
  const addMany = useCallback((id: string, syms: string[]) => setLists((l) => l.map((x) => (x.id !== id ? x : { ...x, symbols: [...new Set([...x.symbols, ...syms])].slice(0, 200) }))), []);
  return { lists, create, rename, remove, toggle, addMany };
}

/** barre de listes au-dessus du tableau des marchés */
export function ListBar({ api, activeId, onSelect }: { api: ReturnType<typeof useLists>; activeId: string | null; onSelect: (id: string | null) => void }) {
  const { lists, create, rename, remove, addMany } = api;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [sym, setSym] = useState('');
  const [msg, setMsg] = useState('');
  const active = lists.find((l) => l.id === activeId) ?? null;
  useEffect(() => { if (activeId && !active) onSelect(null); }, [activeId, active, onSelect]);

  const submitNew = (e: React.FormEvent) => { e.preventDefault(); if (!name.trim()) return; const id = create(name); setName(''); setAdding(false); onSelect(id); };
  const submitSym = (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const wanted = sym.toUpperCase().split(/[\s,;]+/).filter(Boolean);
    const ok = wanted.filter((s) => SYMS.has(s)), bad = wanted.filter((s) => !SYMS.has(s));
    if (ok.length) addMany(active.id, ok);
    setMsg(bad.length ? `Symbole(s) introuvable(s) : ${bad.join(', ')}` : ok.length ? `${ok.length} ajouté(s)` : '');
    setSym('');
  };

  return (
    <div className="ls">
      <div className="ls-row" role="tablist" aria-label="Listes de valeurs">
        <button className={`ls-pill ${activeId == null ? 'on' : ''}`} onClick={() => onSelect(null)}>Toutes les valeurs</button>
        {lists.map((l) => (
          <button key={l.id} className={`ls-pill ${activeId === l.id ? 'on' : ''}`} onClick={() => onSelect(l.id)}>{l.name}<small>{l.symbols.length}</small></button>
        ))}
        {adding ? (
          <form className="ls-new" onSubmit={submitNew}>
            <input autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Nom de la liste" aria-label="Nom de la nouvelle liste" />
            <button type="submit">Créer</button><button type="button" onClick={() => { setAdding(false); setName(''); }}>Annuler</button>
          </form>
        ) : (
          <button className="ls-pill ls-add" onClick={() => setAdding(true)} disabled={lists.length >= 30}>+ Nouvelle liste</button>
        )}
      </div>
      {active && (
        <div className="ls-tools">
          <form onSubmit={submitSym}>
            <input value={sym} onChange={(e) => setSym(e.target.value)} placeholder="Ajouter des symboles : AAPL, MSFT, NVDA" aria-label="Ajouter des symboles à la liste" />
            <button type="submit">Ajouter</button>
          </form>
          <button onClick={() => { const n = prompt('Nouveau nom de la liste', active.name); if (n) rename(active.id, n); }}>Renommer</button>
          <button className="ls-del" onClick={() => { if (confirm(`Supprimer la liste « ${active.name} » ? Les actions ne sont pas supprimées.`)) { remove(active.id); onSelect(null); } }}>Supprimer</button>
          {msg && <span className="muted">{msg}</span>}
          {active.symbols.length === 0 && <span className="muted">Liste vide : ajoute des symboles ci-contre, ou utilise le bouton « ＋ » sur chaque ligne.</span>}
        </div>
      )}
    </div>
  );
}

/** bouton « ＋ » d'une ligne : choisir dans quelles listes se trouve la valeur */
export function AddToList({ symbol, api }: { symbol: string; api: ReturnType<typeof useLists> }) {
  const { lists, toggle, create } = api;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [name, setName] = useState('');
  const btn = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const inAny = lists.some((l) => l.symbols.includes(symbol));
  return (
    <>
      <button ref={btn} type="button" className={`ls-plus ${inAny ? 'on' : ''}`} aria-label={`Listes de ${symbol}`} title="Ajouter à une liste"
        onClick={(e) => { e.stopPropagation(); const r = btn.current!.getBoundingClientRect(); setPos({ x: Math.min(r.left, window.innerWidth - 250), y: Math.min(r.bottom + 6, window.innerHeight - 280) }); setOpen((o) => !o); }}>
        {inAny ? '✓' : '＋'}
      </button>
      {open && (
        <div ref={box} className="ls-pop" style={{ left: pos.x, top: pos.y }} onClick={(e) => e.stopPropagation()}>
          <div className="ls-pop-h">Listes de <b>{symbol}</b></div>
          {lists.length === 0 && <p className="muted">Aucune liste pour l’instant.</p>}
          <ul>{lists.map((l) => (
            <li key={l.id}><label><input type="checkbox" checked={l.symbols.includes(symbol)} onChange={() => toggle(l.id, symbol)} /> {l.name}<small>{l.symbols.length}</small></label></li>
          ))}</ul>
          <form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; create(name, [symbol]); setName(''); }}>
            <input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Nouvelle liste avec cette valeur" />
            <button type="submit">Créer</button>
          </form>
        </div>
      )}
    </>
  );
}