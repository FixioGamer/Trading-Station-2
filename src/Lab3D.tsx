// @ts-nocheck
/* Lab 3D de Meridian : 4 scènes Three.js, chargées à la demande (React.lazy).
   1. Cerveau de Warren  2. Market City  3. Éventail de risque Monte-Carlo  4. Machine à remonter le temps
   Les données viennent du site (cotations, courbe, /api/bot, /api/history). Rien n'est inventé :
   les parties de simple décor ou de modèle sont étiquetées comme telles à l'écran. */
import { Component, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ASSETS } from './shared';
import { CityAudio, buildCity } from './CityPro';
import { buildBrain3D } from './BrainPro';
import {
  WINDOWS, buildBrain, changeColor, dailyReturns, estimateDrift, layoutCity, replayStrategy, simulatePaths, windowRange,
  type Candle,
} from './Lab3DMath';

type SceneId = 'brain' | 'city' | 'risk' | 'time';
const SCENES: { id: SceneId; label: string; sub: string }[] = [
  { id: 'city', label: 'Market City', sub: 'Le marché en ville : hauteur = volume échangé' },
  { id: 'risk', label: 'Surface de risque', sub: 'Éventail Monte-Carlo de ton portefeuille' },
  { id: 'time', label: 'Machine à remonter le temps', sub: 'Rejouer 2020 ou 2022 en 3D' },
];

const money = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const pct = (n: number, d = 1) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(d).replace('.', ',')} %`;

/* ---------- Garde-fou : si WebGL ou la scène plante, le reste du site continue ---------- */
class Guard extends Component<{ children: any; onFail?: () => void }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: any) { return { err: String(e?.message ?? e) }; }
  render() {
    if (this.state.err) {
      return (
        <div className="lab-fallback">
          <strong>La 3D n'a pas pu démarrer sur cet appareil.</strong>
          <p>Le reste du site n'est pas touché. Cause technique : {this.state.err}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function webglOk() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

/* ---------- Socle commun : renderer, caméra, contrôles, boucle, nettoyage ---------- */
type Ctx = { scene: any; camera: any; controls: any; renderer: any; el: HTMLElement; low: boolean };
type Built = { render?: () => void; resize?: (w: number, h: number) => void; tick?: (t: number, dt: number) => void; dispose?: () => void; onMove?: (x: number, y: number, rect: DOMRect) => void; onClick?: () => void; onLeave?: () => void };

function Stage({ build, low, camPos = [0, 18, 34], height = 560, autoRotate = false, deps = [] }: {
  build: (ctx: Ctx, setTip: (t: any) => void) => Built; low: boolean; camPos?: number[]; height?: number; autoRotate?: boolean; deps?: any[];
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<any>(null);

  useEffect(() => {
    const el = host.current!;
    const w = el.clientWidth || 800;
    const h = el.clientHeight || height;
    const renderer = new THREE.WebGLRenderer({ antialias: !low, alpha: false, powerPreference: low ? 'low-power' : 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x070b14, 1);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x070b14, low ? 0.012 : 0.008);
    const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 600);
    camera.position.set(camPos[0], camPos[1], camPos[2]);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.6;
    controls.maxDistance = 140;
    controls.minDistance = 4;

    const ctx: Ctx = { scene, camera, controls, renderer, el, low };
    const built = build(ctx, setTip);

    let raf = 0;
    let last = performance.now();
    let visible = true;
    const io = new IntersectionObserver((e) => { visible = e[0]?.isIntersecting ?? true; });
    io.observe(el);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) { last = now; return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      controls.update();
      built.tick?.(now / 1000, dt);
      if (built.render) built.render(); else renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    const resize = () => {
      const nw = el.clientWidth;
      const nh = el.clientHeight;
      if (!nw || !nh) return;
      renderer.setSize(nw, nh);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      built.resize?.(nw, nh);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const dom = renderer.domElement;
    const move = (e: PointerEvent) => { const r = dom.getBoundingClientRect(); built.onMove?.(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, r); };
    let downAt = [0, 0];
    const down = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
    const up = (e: PointerEvent) => { if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 5) { move(e); built.onClick?.(); } };
    const leave = () => { built.onLeave?.(); setTip(null); };
    dom.addEventListener('pointermove', move);
    dom.addEventListener('pointerdown', down);
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointerleave', leave);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      dom.removeEventListener('pointermove', move);
      dom.removeEventListener('pointerdown', down);
      dom.removeEventListener('pointerup', up);
      dom.removeEventListener('pointerleave', leave);
      built.dispose?.();
      scene.traverse((o: any) => {
        o.geometry?.dispose?.();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => { x.map?.dispose?.(); x.dispose?.(); });
        else { m?.map?.dispose?.(); m?.dispose?.(); }
      });
      controls.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      if (dom.parentNode === el) el.removeChild(dom);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [low, ...deps]);

  return (
    <div className="lab-stage" style={{ height }}>
      <div ref={host} className="lab-canvas" />
      {tip && (
        <div className="lab-tip" style={{ left: Math.min(tip.x + 14, (host.current?.clientWidth ?? 600) - 190), top: tip.y + 14 }}>
          {tip.html}
        </div>
      )}
    </div>
  );
}

function textSprite(text: string, color = '#cfe3ff', size = 64, scale = 5) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  g.font = `600 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(scale, scale / 4, 1);
  return sp;
}

function addLights(scene: any) {
  scene.add(new THREE.AmbientLight(0x8899bb, 0.7));
  const d = new THREE.DirectionalLight(0xffffff, 1.0);
  d.position.set(20, 40, 15);
  scene.add(d);
}

/* =========================================================
   1. CERVEAU DE WARREN
   ========================================================= */
const FAMILY = [0x5aa9ff, 0x2fbf94, 0xf0c35a, 0xc084fc, 0xff6b81, 0x7dd3fc];

function BrainScene({ bot, low }: { bot: any; low: boolean }) {
  const L = bot?.learning ?? {};
  const conditions = L.conditions ?? 172;
  const library = L.library ?? 0;
  const brain = useMemo(() => buildBrain(conditions, library), [conditions, library]);
  const positions = bot?.positions ?? [];

  return (
    <>
      <Stage
        low={low}
        camPos={[0, 8, 34]}
        deps={[conditions, library, positions.length]}
        build={(ctx) => buildBrain3D(ctx, { conditions, library, activity: Math.log10(1 + Number(L.genomesTested ?? 0)) / 5, positions })}
      />
      <div className="lab-legend">
        <span><i style={{ background: '#5aa9ff' }} /> neurones = conditions de marché ({conditions})</span>
        <span>Zones, de l'avant vers l'arrière : <b style={{ color: '#4aa3ff' }}>prix</b> · <b style={{ color: '#2fe0a5' }}>volume</b> · <b style={{ color: '#ffc857' }}>volatilité</b> · <b style={{ color: '#c084fc' }}>actualités</b> · <b style={{ color: '#ff6b9a' }}>macro</b> · <b style={{ color: '#7de3ff' }}>risque</b></span>
        <span><i style={{ background: '#ffd36e' }} /> noyaux dorés = stratégies en bibliothèque ({library})</span>
        <span><i style={{ background: '#2fbf94' }} /> satellites = positions ouvertes ({positions.length})</span>
      </div>
      <p className="lab-note">
        Les <b>nombres</b> sont réels (envoyés par Warren). Le <b>placement</b> des points est une représentation artistique : les liens
        stratégie → conditions sont tirés au hasard, ce n'est pas la vraie structure interne.
        {L.genomesTested != null && <> Warren a testé {Number(L.genomesTested).toLocaleString('fr-FR')} stratégies candidates.</>}
        {L.crisisWindows != null && <> {L.crisisWindows} fenêtres de crise étudiées.</>}
      </p>
    </>
  );
}

/* =========================================================
   2. MARKET CITY
   ========================================================= */
function CityScene({ quotes, onOpen, low }: { quotes: any; onOpen: (s: string) => void; low: boolean }) {
  const items = useMemo(
    () => ASSETS.map((a: any) => ({ symbol: a.symbol, name: a.name, sector: a.sector ?? 'Autres', last: quotes?.[a.symbol]?.last, volume: quotes?.[a.symbol]?.volume, changePct: quotes?.[a.symbol]?.changePct })),
    [quotes],
  );
  const have = items.filter((i) => i.last).length;
  const key = items.map((i) => `${i.symbol}:${Math.round((i.changePct ?? 0) * 10)}`).join('|');
  const city = useMemo(() => layoutCity(items), [key]); // eslint-disable-line
  const volBySymbol = useMemo(() => {
    const o: Record<string, number> = {};
    items.forEach((i) => { if (i.last && i.volume) o[i.symbol] = i.last * i.volume; });
    return o;
  }, [key]); // eslint-disable-line

  const stats = useMemo(() => {
    const ch = items.map((i) => i.changePct).filter((v) => typeof v === 'number' && Number.isFinite(v)) as number[];
    const avg = ch.length ? ch.reduce((a, b) => a + b, 0) / ch.length : 0;
    const vol = ch.length ? Math.sqrt(ch.reduce((a, b) => a + (b - avg) ** 2, 0) / ch.length) : 0;
    return { avg, vol };
  }, [key]); // eslint-disable-line

  const [night, setNight] = useState(true);
  const [fly, setFly] = useState(false);
  const [sound, setSound] = useState(false);
  const ctl = useRef({ day: 0, fly: false, stats });
  ctl.current.day = night ? 0 : 1;
  ctl.current.fly = fly;
  ctl.current.stats = stats;

  const picksRef = useRef<any[]>([]);
  picksRef.current = city.buildings.map((b) => ({ w: Math.log10(1 + (volBySymbol[b.symbol] ?? 0)), ch: b.changePct ?? 0 }));
  const statsRef = useRef(stats);
  statsRef.current = stats;

  useEffect(() => {
    if (!sound) return;
    const eng = new CityAudio(() => ({ ...statsRef.current, picks: picksRef.current }));
    if (!eng.start()) { setSound(false); return; }
    return () => eng.stop();
  }, [sound]);

  const mood = stats.avg < -0.25 ? 'orage : le marché recule' : stats.avg > 0.25 ? 'ciel dégagé : le marché progresse' : 'temps calme : marché stable';

  return (
    <>
      <div className="lab-controls">
        <button className="lab-btn" onClick={() => setNight((v) => !v)}>{night ? '☀ Jour' : '🌙 Nuit'}</button>
        <button className="lab-btn" onClick={() => setFly((v) => !v)}>{fly ? '✋ Reprendre la main' : '🚁 Vol dans la ville'}</button>
        <button className="lab-btn" onClick={() => setSound((v) => !v)}>{sound ? '🔇 Couper le son' : '🔊 Activer le son'}</button>
        <span className="lab-mood">Météo : {mood}</span>
      </div>
      <Stage
        low={low}
        camPos={[city.extent * 1.0 + 6, city.extent * 0.55 + 7, city.extent * 1.2 + 10]}
        deps={[city]}
        build={(ctx, setTip) => buildCity(ctx, setTip, city, volBySymbol, ctl, onOpen)}
      />
      <div className="lab-legend">
        <span><i style={{ background: '#2fbf94' }} /> en hausse (anneau et balise de toit)</span>
        <span><i style={{ background: '#6b7080' }} /> stable</span>
        <span><i style={{ background: '#f54560' }} /> en baisse</span>
        <span><b>Couleur de l'immeuble et du socle = secteur</b> (le nom du quartier flotte au-dessus, de la même couleur) · hauteur = valeur échangée · fenêtres allumées = activité</span>
      </div>
      <p className="lab-note">
        {have === 0 ? 'Les cotations ne sont pas encore arrivées : ouvre l\'onglet Marchés une seconde puis reviens ici. ' : ''}
        Un immeuble = une action. Le style d'architecture dépend du secteur (tours de verre pour la tech, siège en gradins pour la finance, complexe industriel pour l'énergie,
        croix verte pour la santé…). Les <b>données</b> sont réelles (variation, volume), les <b>formes</b> sont générées par code et ne reproduisent pas les vrais bâtiments des entreprises.
        Le son est génératif : l'accord devient mineur quand le marché baisse, chaque note est une action tirée au hasard (plus échangée = plus souvent) et sa hauteur suit sa variation.
      </p>
    </>
  );
}

/* =========================================================
   3. SURFACE DE RISQUE (Monte-Carlo)
   ========================================================= */
function RiskScene({ equity, bot, low }: { equity: { t: number; v: number }[]; bot: any; low: boolean }) {
  const [source, setSource] = useState<'moi' | 'warren'>('moi');
  const [days, setDays] = useState(60);
  const [amp, setAmp] = useState(1);

  const series = useMemo(() => {
    if (source === 'warren') return (bot?.curve ?? []).map((p: any) => ({ t: p.t, v: p.e })).filter((p: any) => p.v > 0);
    return (equity ?? []).filter((p) => p.v > 0);
  }, [source, equity, bot]);

  const base = series.length ? series[series.length - 1].v : 100000;
  const est = useMemo(() => estimateDrift(dailyReturns(series)), [series]);
  const sigma = est.sigma * amp;
  const sim = useMemo(() => simulatePaths(base, 0, sigma, low ? 120 : 260, days), [base, sigma, days, low]);

  return (
    <>
      <div className="lab-controls">
        <label>Portefeuille
          <select value={source} onChange={(e) => setSource(e.target.value as any)}>
            <option value="moi">Le mien</option>
            <option value="warren">Warren</option>
          </select>
        </label>
        <label>Horizon : {days} jours
          <input type="range" min={10} max={120} step={5} value={days} onChange={(e) => setDays(+e.target.value)} />
        </label>
        <label>Stress de volatilité : ×{amp.toFixed(1)}
          <input type="range" min={0.5} max={3} step={0.1} value={amp} onChange={(e) => setAmp(+e.target.value)} />
        </label>
      </div>
      <Stage
        low={low}
        camPos={[-34, 22, 40]}
        deps={[sim]}
        build={({ scene }) => {
          addLights(scene);
          const W = 60; // largeur de l'axe temps
          const lo = Math.min(sim.worst, base * 0.7);
          const hi = Math.max(...sim.p95, base * 1.15);
          const Y = (v: number) => ((v - lo) / (hi - lo)) * 20;
          const X = (d: number) => (d / sim.days) * W - W / 2;

          scene.add(new THREE.GridHelper(W + 10, 12, 0x1a2740, 0x101a2c));

          // ligne du capital de départ
          const baseLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-W / 2, Y(base), 0), new THREE.Vector3(W / 2, Y(base), 0)]),
            new THREE.LineBasicMaterial({ color: 0xf0c35a }),
          );
          scene.add(baseLine);

          // chemins simulés, profondeur aléatoire pour donner du volume
          const pos: number[] = [];
          const colr: number[] = [];
          const c = new THREE.Color();
          sim.data.forEach((arr, pIdx) => {
            const z = ((pIdx * 2654435761) % 1000) / 1000 * 14 - 7;
            for (let d = 0; d < sim.days; d++) {
              pos.push(X(d), Y(arr[d]), z, X(d + 1), Y(arr[d + 1]), z);
              const up = arr[d + 1] >= base;
              c.setHex(up ? 0x2fbf94 : 0xff6b81);
              colr.push(c.r, c.g, c.b, c.r, c.g, c.b);
            }
          });
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
          scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35 })));

          // rubans 5 % / médiane / 95 %
          const ribbon = (arr: number[], color: number, w: number) => {
            const pts = arr.map((v, d) => new THREE.Vector3(X(d), Y(v), 8));
            const geo = new THREE.BufferGeometry().setFromPoints(pts);
            scene.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color, linewidth: w })));
          };
          ribbon(sim.p95, 0x7dd3fc, 2); ribbon(sim.p50, 0xffffff, 2); ribbon(sim.p5, 0xff9aa8, 2);

          const t1 = textSprite('95 %', '#7dd3fc', 64, 3); t1.position.set(W / 2 + 2, Y(sim.p95[sim.days]), 8);
          const t2 = textSprite('médiane', '#ffffff', 56, 4); t2.position.set(W / 2 + 3, Y(sim.p50[sim.days]), 8);
          const t3 = textSprite('5 %', '#ff9aa8', 64, 3); t3.position.set(W / 2 + 2, Y(sim.p5[sim.days]), 8);
          const t4 = textSprite('capital actuel', '#f0c35a', 52, 5); t4.position.set(-W / 2 - 3, Y(base) + 1, 0);
          scene.add(t1, t2, t3, t4);
          return {};
        }}
      />
      <div className="lab-kpis">
        <div><span>Capital actuel</span><strong>{money(base)}</strong></div>
        <div><span>Médiane dans {days} j</span><strong>{money(sim.p50[sim.days])}</strong></div>
        <div><span>Cas défavorable (5 %)</span><strong className="neg">{money(sim.p5[sim.days])}</strong></div>
        <div><span>Cas favorable (95 %)</span><strong className="pos">{money(sim.p95[sim.days])}</strong></div>
        <div><span>Probabilité d'être en perte</span><strong>{(sim.probLoss * 100).toFixed(0)} %</strong></div>
      </div>
      <p className="lab-note">
        <b>Modèle simple et honnête :</b> {est.estimated
          ? `la volatilité (${(est.sigma * 100).toFixed(2).replace('.', ',')} % par jour) est mesurée sur ${est.n} jours de ta courbe réelle`
          : 'ta courbe est encore trop courte (moins de 8 jours de variations) : volatilité par défaut de 1 % par jour'}
        , la tendance est supposée nulle, et chaque jour est tiré au hasard indépendamment. Les vrais marchés ont des krachs plus brutaux que ce modèle :
        c'est une <b>illustration du risque</b>, pas une prévision. Bouge le curseur « stress » pour voir ce qui arrive quand le marché devient plus nerveux.
      </p>
    </>
  );
}

/* =========================================================
   4. MACHINE À REMONTER LE TEMPS
   ========================================================= */
function TimeScene({ low }: { low: boolean }) {
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [win, setWin] = useState('covid');
  const [prog, setProg] = useState(100); // 0..100 : avancement du rejeu
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let live = true;
    fetch('/api/history?symbol=SPY&interval=1day', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { if (live) setCandles((d.candles ?? []).filter((c: any) => c.close > 0)); })
      .catch((e) => { if (live) setErr(e.message ?? 'erreur'); });
    return () => { live = false; };
  }, []);

  const range = useMemo(() => (candles ? windowRange(candles, win) : null), [candles, win]);
  const result = useMemo(() => (candles && range ? replayStrategy(candles, range[0], range[1]) : null), [candles, range]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setProg((p) => { if (p >= 100) { setPlaying(false); return 100; } return Math.min(100, p + 0.8); }), 40);
    return () => clearInterval(id);
  }, [playing]);

  const upRef = useRef(0);
  const upTo = result && range ? Math.max(1, Math.round(((range[1] - range[0]) * prog) / 100)) : 0;
  upRef.current = upTo;
  const cur = result && upTo ? { st: result.strategy, bh: result.buyHold } : null;
  const nowEq = result && upTo ? result.eq[Math.min(upTo, result.eq.length - 1)] - 1 : 0;
  const nowBh = result && upTo ? result.bh[Math.min(upTo, result.bh.length - 1)] - 1 : 0;
  const curDate = candles && range && upTo ? candles[range[0] + upTo]?.time : '';

  if (err) return <div className="lab-fallback"><strong>Historique indisponible.</strong><p>{err}. Le serveur est peut-être en train de se réveiller : réessaie dans une minute.</p></div>;
  if (!candles) return <div className="lab-fallback">Chargement de l'historique du S&amp;P 500 (SPY)…</div>;
  if (!range || !result) return <div className="lab-fallback">Pas assez d'historique pour cette période (la source gratuite ne remonte qu'à ~2016).</div>;

  return (
    <>
      <div className="lab-controls">
        <label>Période
          <select value={win} onChange={(e) => { setWin(e.target.value); setProg(100); setPlaying(false); }}>
            {WINDOWS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
          </select>
        </label>
        <button className="lab-btn" onClick={() => { if (prog >= 100) setProg(0); setPlaying((p) => !p); }}>{playing ? '⏸ Pause' : '▶ Rejouer'}</button>
        <label className="grow">{curDate || ''}
          <input type="range" min={0} max={100} step={0.5} value={prog} onChange={(e) => { setPlaying(false); setProg(+e.target.value); }} />
        </label>
      </div>
      <Stage
        low={low}
        camPos={[-26, 20, 34]}
        deps={[candles, range]}
        build={({ scene }) => {
          addLights(scene);
          const a = range[0];
          const slice = candles.slice(a, range[1] + 1);
          const total = slice.length;
          const lo = Math.min(...slice.map((c) => c.low));
          const hi = Math.max(...slice.map((c) => c.high));
          const W = 64;
          const X = (i: number) => (i / Math.max(1, total - 1)) * W - W / 2;
          const Y = (v: number) => ((v - lo) / Math.max(1e-6, hi - lo)) * 22;

          scene.add(new THREE.GridHelper(W + 10, 14, 0x1a2740, 0x101a2c));

          const body = new THREE.BoxGeometry(0.5, 1, 0.5); body.translate(0, 0.5, 0);
          const inst = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.5 }), total);
          const wickG = new THREE.BoxGeometry(0.08, 1, 0.08); wickG.translate(0, 0.5, 0);
          const wick = new THREE.InstancedMesh(wickG, new THREE.MeshBasicMaterial({ color: 0x8fa3c4 }), total);
          const m = new THREE.Matrix4(); const col = new THREE.Color();
          slice.forEach((c, i) => {
            const top = Math.max(c.open, c.close); const bot = Math.min(c.open, c.close);
            const h = Math.max(0.12, Y(top) - Y(bot));
            m.compose(new THREE.Vector3(X(i), Y(bot), 0), new THREE.Quaternion(), new THREE.Vector3(1, h, 1));
            inst.setMatrixAt(i, m);
            inst.setColorAt(i, col.setHex(c.close >= c.open ? 0x2fbf94 : 0xff5d73));
            const wh = Math.max(0.1, Y(c.high) - Y(c.low));
            m.compose(new THREE.Vector3(X(i), Y(c.low), 0), new THREE.Quaternion(), new THREE.Vector3(1, wh, 1));
            wick.setMatrixAt(i, m);
          });
          scene.add(inst, wick);

          // bande au sol : vert = la stratégie de démonstration est investie
          const strip: number[] = [];
          const stripCol: number[] = [];
          for (let i = 0; i < total; i++) {
            const c = new THREE.Color(result.state[i] ? 0x2fbf94 : 0x3a4560);
            const x0 = X(i) - 0.3; const x1 = X(i) + 0.3;
            strip.push(x0, 0.02, 3, x1, 0.02, 3, x1, 0.02, 4.4, x0, 0.02, 3, x1, 0.02, 4.4, x0, 0.02, 4.4);
            for (let k = 0; k < 6; k++) stripCol.push(c.r, c.g, c.b);
          }
          const sg = new THREE.BufferGeometry();
          sg.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3));
          sg.setAttribute('color', new THREE.Float32BufferAttribute(stripCol, 3));
          scene.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));

          const lines: any[] = [];
          const mk = (arr: number[], color: number, z: number) => {
            const pts = arr.slice(0, total).map((v, i) => new THREE.Vector3(X(i), 1 + (v - 0.6) * 12, z));
            const geo = new THREE.BufferGeometry().setFromPoints(pts);
            scene.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color })));
            lines.push(geo);
          };
          mk(result.bh, 0x7dd3fc, 6.5);
          mk(result.eq, 0xffd36e, 8);
          const l1 = textSprite('Acheter et garder', '#7dd3fc', 52, 7); l1.position.set(-W / 2, 20, 6.5);
          const l2 = textSprite('Stratégie démo', '#ffd36e', 52, 6); l2.position.set(-W / 2, 23, 8);
          scene.add(l1, l2);

          // le rejeu : on ne redessine rien, on révèle simplement plus ou moins de la scène
          return {
            tick: () => {
              const n = Math.max(1, upRef.current + 1);
              inst.count = Math.min(total, n);
              wick.count = Math.min(total, n);
              sg.setDrawRange(0, Math.min(total, n) * 6);
              lines.forEach((g) => g.setDrawRange(0, Math.min(total, n)));
            },
          };
        }}
      />
      <div className="lab-kpis">
        <div><span>Acheter et garder</span><strong className={nowBh >= 0 ? 'pos' : 'neg'}>{pct(nowBh)}</strong></div>
        <div><span>Stratégie démo</span><strong className={nowEq >= 0 ? 'pos' : 'neg'}>{pct(nowEq)}</strong></div>
        <div><span>Pire baisse (démo, période)</span><strong className="neg">−{(result.maxDD * 100).toFixed(1).replace('.', ',')} %</strong></div>
        <div><span>Trades (démo)</span><strong>{result.trades}</strong></div>
      </div>
      <p className="lab-note">
        <b>Important :</b> ce n'est <b>pas Warren</b>. Warren n'existait pas en 2020 et personne ne peut prouver ce qu'il aurait fait. La « stratégie démo » est une règle
        simple et connue (investi quand la moyenne 20 jours passe au-dessus de la moyenne 50 jours, sortie si −6 % depuis le plus haut) appliquée sur le S&amp;P 500 (SPY).
        Elle sert à voir <i>comment une règle de protection se comporte dans un krach</i>. Les résultats passés ne garantissent rien. Source gratuite : historique depuis ~2016 seulement.
      </p>
    </>
  );
}

/* =========================================================
   PAGE
   ========================================================= */
export default function Lab3D({ quotes, equity, onOpen }: { quotes: any; equity: any[]; onOpen: (s: string) => void }) {
  const [scene, setScene] = useState<SceneId>('city');
  const [low, setLow] = useState(() => {
    try {
      const saved = localStorage.getItem('meridian.lab.low');
      if (saved != null) return saved === '1';
    } catch {}
    return (navigator.hardwareConcurrency ?? 4) <= 4 || /Mobi|Android/i.test(navigator.userAgent);
  });
  const [bot, setBot] = useState<any>(null);
  const ok = useMemo(webglOk, []);

  useEffect(() => { try { localStorage.setItem('meridian.lab.low', low ? '1' : '0'); } catch {} }, [low]);
  useEffect(() => {
    let live = true;
    const load = () => fetch('/api/bot', { headers: { Accept: 'application/json' } }).then((r) => r.json()).then((d) => live && setBot(d)).catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    return () => { live = false; clearInterval(id); };
  }, []);

  const info = SCENES.find((s) => s.id === scene)!;

  return (
    <section className="lab">
      <header className="lab-head">
        <div>
          <h2>Lab 3D</h2>
          <p className="muted">{info.sub}. Glisse pour tourner, molette ou pincement pour zoomer.</p>
        </div>
        <label className="lab-low">
          <input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Mode économie (appareil lent)
        </label>
      </header>
      <div className="lab-tabs">
        {SCENES.map((s) => (
          <button key={s.id} className={scene === s.id ? 'on' : ''} onClick={() => setScene(s.id)}>{s.label}</button>
        ))}
      </div>
      {!ok ? (
        <div className="lab-fallback"><strong>WebGL n'est pas disponible sur ce navigateur.</strong><p>Essaie Chrome ou Edge à jour, ou active l'accélération matérielle.</p></div>
      ) : (
        <Guard key={scene + String(low)}>
          {scene === 'brain' && <BrainScene bot={bot} low={low} />}
          {scene === 'city' && <CityScene quotes={quotes} onOpen={onOpen} low={low} />}
          {scene === 'risk' && <RiskScene equity={equity} bot={bot} low={low} />}
          {scene === 'time' && <TimeScene low={low} />}
        </Guard>
      )}
    </section>
  );
}