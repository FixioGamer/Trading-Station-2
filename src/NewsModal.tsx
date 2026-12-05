import { useEffect, useMemo, useState } from 'react';

type NewsItem = {
  id: string;
  title: string;
  link: string;
  summary: string;
  time: number;
  source: string;
  lang: string;
  category?: 'geo' | 'macro' | 'micro';
  score?: number;
  translated?: boolean;
  titleOriginal?: string;
};

type Article = { lines: string[]; link: string; source: string; translated: boolean; partial: boolean; note?: string };

type Scope = 'top' | 'macro' | 'micro' | 'geo' | 'symbol';

const CAT_LABEL: Record<string, string> = { geo: 'Géopolitique', macro: 'Macro', micro: 'Entreprise' };

const hourFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
const dayKey = (t: number) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(t);

function ago(time: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - time) / 1000));
  if (seconds < 60) return 'à l’instant';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

export default function NewsModal({ symbol, onClose }: { symbol: string; onClose: () => void }) {
  const [scope, setScope] = useState<Scope>('top');
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [articles, setArticles] = useState<Record<string, Article | 'loading' | 'error'>>({});
  const [data, setData] = useState<{ key: string; items: NewsItem[]; error: string; at: number } | null>(null);

  const key = scope === 'symbol' ? `symbol:${symbol}` : scope;

  function fetchArticle(item: NewsItem) {
    if (articles[item.id]) return;
    setArticles((current) => ({ ...current, [item.id]: 'loading' }));
    fetch(`/api/news/article?id=${encodeURIComponent(item.id)}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Erreur');
        setArticles((current) => ({ ...current, [item.id]: body as Article }));
      })
      .catch(() => setArticles((current) => ({ ...current, [item.id]: 'error' })));
  }

  function toggle(item: NewsItem) {
    const closing = openId === item.id;
    setOpenId(closing ? null : item.id);
    if (!closing) {
      if (articles[item.id] === 'error') setArticles((current) => { const next = { ...current }; delete next[item.id]; return next; });
      fetchArticle(item);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    const load = async () => {
      const query = scope === 'symbol' ? `scope=symbol&symbol=${encodeURIComponent(symbol)}` : `scope=${scope}`;

      try {
        const response = await fetch(`/api/news?${query}`, { signal: controller.signal });
        const body = (await response.json()) as { items?: NewsItem[]; error?: string; updatedAt?: number };
        if (!response.ok || !body.items) throw new Error(body.error || `Erreur ${response.status}`);
        if (!controller.signal.aborted) setData({ key, items: body.items, error: '', at: body.updatedAt ?? Date.now() });
      } catch (error) {
        if (controller.signal.aborted) return;
        setData((current) => ({
          key,
          at: Date.now(),
          items: current?.key === key ? current.items : [],
          error: error instanceof SyntaxError ? 'Le serveur ne propose pas encore ces actualités (mets à jour extras.mjs et relance).' : error instanceof Error ? error.message : 'Actualités indisponibles.',
        }));
      }

      if (!controller.signal.aborted) timer = window.setTimeout(load, 45_000);
    };

    void load();

    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [scope, symbol, key]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const ready = data?.key === key;
  const items = ready ? data.items : [];

  // Regroupement par jour (comme les fils d'actualité des sites boursiers).
  const groups = useMemo(() => {
    if (scope === 'top') return [{ label: 'Les plus importantes', items }];
    const out: { label: string; items: NewsItem[] }[] = [];
    for (const item of items) {
      const k = dayKey(item.time);
      const last = out[out.length - 1];
      if (last && (last as { k?: string }).k === k) last.items.push(item);
      else out.push(Object.assign({ label: dayFmt.format(item.time), items: [item] }, { k }));
    }
    return out;
  }, [items, scope]);

  const scopes: { id: Scope; label: string; hint: string }[] = [
    { id: 'top', label: 'À la une', hint: 'Les infos les plus importantes pour la bourse' },
    { id: 'macro', label: 'Macroéconomie', hint: 'Banques centrales, inflation, emploi, croissance, pétrole' },
    { id: 'micro', label: 'Entreprises', hint: 'Résultats, fusions, direction, produits, justice' },
    { id: 'geo', label: 'Géopolitique', hint: 'Guerres, sanctions, élections, énergie' },
    { id: 'symbol', label: symbol, hint: `Actualités de ${symbol} (2 derniers jours, presse financière)` },
  ];
  const hint = scopes.find((s) => s.id === scope)?.hint ?? '';

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />

      <section className="news-modal zb-news" role="dialog" aria-label="Actualités">
        <header className="news-head">
          <div>
            <h2>Actualités</h2>
            <span className="muted">
              {hint} · mise à jour toutes les 45 s{ready && data.at ? ` · dernière : ${hourFmt.format(data.at)}` : ''}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Fermer
          </button>
        </header>

        <nav className="zb-tabs" role="tablist">
          {scopes.map((item) => (
            <button
              type="button"
              key={item.id}
              role="tab"
              aria-selected={scope === item.id}
              className={scope === item.id ? 'on' : ''}
              onClick={() => {
                setScope(item.id);
                setOpenId(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="news-list">
          {!ready && <div className="empty">Chargement des actualités…</div>}
          {ready && data.error && <div className="alert warn">{data.error}</div>}
          {ready && !data.error && items.length === 0 && <div className="empty">Aucune actualité importante pour le moment.</div>}

          {groups.map((group) => (
            <div className="zb-group" key={group.label}>
              <h3 className="zb-day">{group.label}</h3>

              {group.items.map((item) => {
                const open = openId === item.id;
                const fresh = now - item.time < 15 * 60_000;
                const art = articles[item.id];

                return (
                  <article key={item.id} className={`news-item zb-item ${open ? 'open' : ''}`}>
                    <button type="button" className="zb-row" aria-expanded={open} onClick={() => toggle(item)} onMouseEnter={() => fetchArticle(item)}>
                      <span className={`zb-time ${fresh ? 'fresh' : ''}`}>
                        <b>{hourFmt.format(item.time)}</b>
                        <small>{ago(item.time, now)}</small>
                      </span>
                      <span className="zb-title">{item.title}</span>
                      <span className="zb-meta">
                        {item.category && scope !== 'symbol' && <span className={`zb-cat ${item.category}`}>{CAT_LABEL[item.category]}</span>}
                        <span className="tag">{item.source}</span>
                      </span>
                    </button>

                    {open && (
                      <div className="news-body">
                        {(art === undefined || art === 'loading') && <p className="muted">Lecture de l’article et traduction en français…</p>}
                        {art === 'error' && <p>{item.summary || 'Résumé indisponible pour le moment : ouvre l’article avec le lien ci-dessous.'}</p>}
                        {typeof art === 'object' && art.note && <p className="muted">{art.note}</p>}
                        {typeof art === 'object' && art.lines.length > 0 && (
                          <ul className="news-lines">
                            {art.lines.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ul>
                        )}
                        <div className="news-foot">
                          <a href={item.link} target="_blank" rel="noopener noreferrer">
                            Lire l’article complet sur {item.source} ↗
                          </a>
                          {item.translated && <small className="muted"> · traduit automatiquement de l’anglais</small>}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}