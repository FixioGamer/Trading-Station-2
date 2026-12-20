// @ts-nocheck
/* Recherche rapide (Ctrl+K ou Cmd+K) : ouvrir un onglet ou n'importe quelle valeur au clavier. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSETS } from './shared';

type Item = { kind: 'tab' | 'asset'; id: string; label: string; sub: string };

export default function Palette({ tabs, onTab, onAsset }: { tabs: { id: string; label: string; group: string }[]; onTab: (id: string) => void; onAsset: (symbol: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); setQ(''); setI(0); }
      else if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 20); }, [open]);

  const items: Item[] = useMemo(() => {
    const n = q.trim().toLowerCase();
    const t = tabs.filter((x) => !n || x.label.toLowerCase().includes(n) || x.group.toLowerCase().includes(n)).map((x) => ({ kind: 'tab' as const, id: x.id, label: x.label, sub: x.group }));
    const a = n ? ASSETS.filter((x: any) => x.symbol.toLowerCase().startsWith(n) || x.name.toLowerCase().includes(n)).sort((x: any, y: any) => (x.symbol.toLowerCase() === n ? -1 : 0) - (y.symbol.toLowerCase() === n ? -1 : 0) || x.symbol.length - y.symbol.length).slice(0, 8).map((x: any) => ({ kind: 'asset' as const, id: x.symbol, label: `${x.symbol} · ${x.name}`, sub: x.sector })) : [];
    return [...a, ...t].slice(0, 12);
  }, [q, tabs]);
  useEffect(() => setI(0), [q]);

  const pick = (it: Item | undefined) => { if (!it) return; setOpen(false); if (it.kind === 'tab') onTab(it.id); else onAsset(it.id); };
  return (
    <>
      <button className="pal-hint" onClick={() => setOpen(true)} aria-label="Recherche rapide">Rechercher <kbd>Ctrl</kbd><kbd>K</kbd></button>
      {open && (
        <div className="pal-back" onMouseDown={() => setOpen(false)}>
          <div className="pal" role="dialog" aria-label="Recherche rapide" onMouseDown={(e) => e.stopPropagation()}>
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Un symbole, une entreprise ou un onglet…"
              onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } else if (e.key === 'Enter') pick(items[i]); }} />
            <ul>
              {items.map((it, k) => (
                <li key={it.kind + it.id}><button className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => pick(it)}><span className={`pal-k ${it.kind}`}>{it.kind === 'tab' ? 'Onglet' : 'Valeur'}</span><b>{it.label}</b><small>{it.sub}</small></button></li>
              ))}
              {items.length === 0 && <li className="muted pal-none">Aucun résultat</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}