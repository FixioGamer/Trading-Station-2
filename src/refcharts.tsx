import { useEffect, useRef, useState } from 'react';
import { CandlestickSeries, createChart, type IChartApi, type UTCTimestamp } from 'lightweight-charts';
import { THEME, chartOptions, PERIODS, INTRADAY, type Period } from './shared';
import { formatLevel, type IndexQuote } from './useIndices';

type Props = { quote: IndexQuote; onClose: () => void };
type Bar = { time: number; open: number; high: number; low: number; close: number };

/** Graphique en consultation seule d'un instrument de référence (indice, matière première, crypto, devise) : non négociable. */
export default function RefChart({ quote, onClose }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const [period, setPeriod] = useState<Period>('1day');
  const [bars, setBars] = useState<Bar[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    const load = async (first: boolean) => {
      if (first) setLoading(true);
      try {
        const r = await fetch(`/api/indices/history?symbol=${encodeURIComponent(quote.symbol)}&interval=${period}`, { signal: controller.signal });
        const j = (await r.json()) as { candles?: Bar[]; error?: string };
        if (!r.ok || !j.candles) throw new Error(j.error || `Erreur ${r.status}`);
        setBars(j.candles);
        setError('');
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Graphique indisponible.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load(true);
    timer = window.setInterval(() => void load(false), INTRADAY.includes(period) ? 30_000 : 120_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [quote.symbol, period]);

  useEffect(() => {
    const el = holder.current;
    if (!el || !bars.length) return;
    const chart: IChartApi = createChart(el, chartOptions(el, Math.max(el.clientHeight, 320), {
      rightPriceScale: { borderColor: THEME.border, minimumWidth: 70 },
      timeScale: { borderColor: THEME.border, timeVisible: INTRADAY.includes(period), secondsVisible: false, rightOffset: 4 },
    }));
    const series = chart.addSeries(CandlestickSeries, {
      upColor: THEME.up, downColor: THEME.down, borderUpColor: THEME.up, borderDownColor: THEME.down, wickUpColor: THEME.up, wickDownColor: THEME.down,
      priceFormat: { type: 'price', precision: quote.digits, minMove: Math.pow(10, -quote.digits) },
    });
    series.setData(bars.map((b) => ({ time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close })));
    chart.timeScale().fitContent();
    const onResize = () => chart.applyOptions({ width: Math.max(el.clientWidth, 280), height: Math.max(el.clientHeight, 320) });
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); chart.remove(); };
  }, [bars, period, quote.digits]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal ref-chart" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Graphique ${quote.name}`}>
        <div className="ref-head">
          <div>
            <h2>{quote.name}</h2>
            <div className="ref-sub">
              <b>{formatLevel(quote)}</b>
              <span className={quote.changePct == null ? '' : quote.changePct >= 0 ? 'up' : 'down'}>
                {quote.changePct == null ? '—' : `${quote.changePct >= 0 ? '+' : ''}${quote.changePct.toFixed(2)} % sur la journée`}
              </span>
              <span className="ref-badge">Instrument de référence · non négociable</span>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>Fermer</button>
        </div>
        <div className="ref-periods">
          {PERIODS.map((p) => (
            <button key={p.value} type="button" className={`btn btn-sm ${p.value === period ? 'active' : ''}`} onClick={() => setPeriod(p.value)}>{p.label}</button>
          ))}
        </div>
        {loading && !bars.length && <div className="empty">Chargement du graphique…</div>}
        {error && !bars.length && <div className="empty">{error}</div>}
        <div ref={holder} className="ref-holder" />
        <p className="muted ref-note">Source : {quote.source}{quote.delayed ? ' (cours différé)' : ''}. Consultation seule : cet instrument ne peut pas être acheté ni vendu dans le simulateur.</p>
      </div>
    </div>
  );
}
