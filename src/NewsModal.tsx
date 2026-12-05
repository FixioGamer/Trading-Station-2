import { useEffect, useState } from 'react';

type NewsScope = 'essential' | 'macro' | 'geopolitics' | 'business' | 'markets' | 'symbol';

type NewsItem = {
  id: string;
  title: string;
  link: string;
  summary: string;
  time: number;
  source: string;
  translated?: boolean;
};

type Article = {
  lines: string[];
  note?: string;
  translated: boolean;
};

type ArticleState = Article | 'loading' | { error: string };

const THEMES: { id: NewsScope; label: string }[] = [
  { id: 'essential', label: 'À la une' },
  { id: 'macro', label: 'Macroéconomie' },
  { id: 'geopolitics', label: 'Géopolitique' },
  { id: 'business', label: 'Entreprises' },
  { id: 'markets', label: 'Marchés & crypto' },
];

function relativeTime(timestamp: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

export default function NewsModal({ symbol, onClose }: { symbol: string; onClose: () => void }) {
  const [scope, setScope] = useState<NewsScope>('essential');
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedError, setFeedError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [articles, setArticles] = useState<Record<string, ArticleState>>({});
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let timer: number | undefined;
    const controller = new AbortController();

    async function load() {
      try {
        const query = new URLSearchParams({ scope });
        if (scope === 'symbol') query.set('symbol', symbol);
        const response = await fetch(`/api/news?${query}`, { signal: controller.signal });
        const body = (await response.json()) as { items?: NewsItem[]; error?: string };
        if (!response.ok || !body.items) throw new Error(body.error || 'Actualités indisponibles.');
        setItems(body.items.filter((item) => item.id && item.title).sort((a, b) => b.time - a.time));
        setFeedError('');
      } catch (error) {
        if (controller.signal.aborted) return;
        setFeedError(error instanceof Error ? error.message : 'Actualités indisponibles.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = window.setTimeout(load, 120_000);
        }
      }
    }

    setItems([]);
    setOpenId(null);
    setLoading(true);
    setFeedError('');
    void load();

    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [scope, symbol]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const scopes = [...THEMES, { id: 'symbol' as const, label: symbol }];

  async function toggle(item: NewsItem) {
    if (openId === item.id) {
      setOpenId(null);
      return;
    }
    setOpenId(item.id);
    const currentArticle = articles[item.id];
    if (currentArticle === 'loading') return;
    if (currentArticle && typeof currentArticle === 'object' && !('error' in currentArticle)) return;

    setArticles((current) => ({ ...current, [item.id]: 'loading' }));
    try {
      const response = await fetch(`/api/news/article?id=${encodeURIComponent(item.id)}`);
      const body = (await response.json()) as Article & { error?: string };
      if (!response.ok) throw new Error(body.error || `Erreur ${response.status}`);
      setArticles((current) => ({ ...current, [item.id]: body }));
    } catch (error) {
      setArticles((current) => ({
        ...current,
        [item.id]: { error: error instanceof Error ? error.message : 'Résumé indisponible.' },
      }));
    }
  }

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />
      <section className="news-modal" role="dialog" aria-modal="true" aria-label="Actualités">
        <header className="news-head">
          <div>
            <h2>Actualités</h2>
            <span className="muted">Mises à jour toutes les 2 minutes · clique sur un titre pour lire le résumé</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Fermer
          </button>
        </header>

        <nav className="segmented news-scopes" role="tablist" aria-label="Thèmes des actualités">
          {scopes.map((theme) => (
            <button
              type="button"
              key={theme.id}
              role="tab"
              aria-selected={scope === theme.id}
              className={scope === theme.id ? 'on' : ''}
              aria-pressed={scope === theme.id}
              onClick={() => {
                setScope(theme.id);
                setOpenId(null);
              }}
            >
              {theme.label}
            </button>
          ))}
        </nav>

        <div className="news-list" aria-live="polite">
          {loading && items.length === 0 && <div className="empty">Chargement des actualités…</div>}
          {feedError && <div className="alert warn">{feedError}</div>}
          {!loading && !feedError && items.length === 0 && (
            <div className="empty">Aucune actualité récente dans ce thème.</div>
          )}

          {items.map((item) => {
            const state = articles[item.id];
            const open = openId === item.id;

            return (
              <article className={`news-item ${open ? 'open' : ''}`} key={item.id}>
                <button
                  type="button"
                  className="news-row"
                  aria-expanded={open}
                  onClick={() => void toggle(item)}
                >
                  <time className="news-time" dateTime={new Date(item.time).toISOString()}>
                    {relativeTime(item.time, now)}
                  </time>
                  <span className="news-title">{item.title}</span>
                  <span className="tag">{item.source}</span>
                </button>

                {open && (
                  <div className="news-body">
                    {state === 'loading' && (
                      <>
                        <div className="news-summary-preview">
                          <span>{item.summary ? 'Extrait du flux' : 'Lecture de l’article'}</span>
                          <p>{item.summary || 'Lecture de la page éditeur et préparation du résumé…'}</p>
                        </div>
                        <p className="muted">Le résumé de l’article se prépare…</p>
                      </>
                    )}

                    {state && typeof state === 'object' && 'error' in state && (
                      item.summary ? (
                        <div className="news-summary-preview">
                          <span>Résumé du flux RSS</span>
                          <p>{item.summary}</p>
                        </div>
                      ) : (
                        <p className="alert error">{state.error}</p>
                      )
                    )}

                    {state && typeof state === 'object' && !('error' in state) && (
                      <>
                        {state.note && <p className="muted">{state.note}</p>}
                        {state.lines.length > 0 ? (
                          <ol className="news-lines">
                            {state.lines.map((line, index) => <li key={`${item.id}-${index}`}>{line}</li>)}
                          </ol>
                        ) : (
                          <div className="news-summary-preview">
                            <span>Extrait disponible</span>
                            <p>{item.summary || item.title}</p>
                          </div>
                        )}
                      </>
                    )}

                    <div className="news-foot">
                      <a href={item.link} target="_blank" rel="noopener noreferrer">
                        Lire l’article complet chez {item.source} ↗
                      </a>
                      {item.translated && <small className="muted"> · traduit automatiquement de l’anglais</small>}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
