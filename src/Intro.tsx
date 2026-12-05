import { useCallback, useEffect, useRef, useState } from 'react';

/* =========================================================
   INTRO : globe terrestre en points, places financières reliées
   par des arcs, titre et chargement. Aucun fichier externe :
   les continents sont dessinés une fois dans un masque caché,
   puis échantillonnés pour fabriquer le globe en points.
   Clic, Entrée, Espace ou Échap pour passer.
   ========================================================= */

type LL = [number, number]; // [longitude, latitude]

const LAND: LL[][] = [
  // Amérique du Nord
  [[-168, 66], [-162, 70], [-140, 70], [-125, 70], [-95, 72], [-82, 68], [-62, 60], [-56, 52], [-66, 45], [-70, 42], [-76, 35], [-81, 31], [-80, 25], [-83, 29], [-90, 30], [-97, 27], [-97, 21], [-90, 21], [-87, 21], [-88, 16], [-83, 10], [-77, 8], [-80, 7], [-86, 10], [-92, 14], [-97, 16], [-105, 20], [-110, 23], [-115, 30], [-117, 33], [-121, 35], [-124, 40], [-124, 48], [-130, 54], [-137, 58], [-148, 60], [-152, 58], [-158, 56], [-165, 60], [-166, 64]],
  // Amérique du Sud
  [[-77, 8], [-72, 12], [-62, 10], [-52, 5], [-50, 0], [-44, -2], [-35, -6], [-39, -14], [-41, -22], [-48, -26], [-53, -34], [-58, -38], [-65, -41], [-66, -47], [-69, -52], [-72, -54], [-75, -48], [-73, -38], [-71, -30], [-70, -18], [-76, -14], [-81, -6], [-80, -1], [-77, 4]],
  // Groenland
  [[-55, 60], [-45, 60], [-20, 70], [-18, 78], [-30, 83], [-60, 82], [-70, 77], [-55, 70]],
  // Eurasie
  [[-9, 37], [-9, 43], [-1, 46], [-4, 48], [2, 51], [8, 54], [10, 57], [11, 54], [20, 54], [24, 60], [30, 60], [28, 70], [40, 68], [60, 70], [80, 73], [100, 77], [115, 74], [140, 72], [160, 70], [180, 68], [180, 65], [170, 60], [160, 62], [157, 52], [150, 59], [142, 54], [135, 45], [130, 42], [128, 35], [126, 38], [122, 40], [121, 32], [120, 25], [110, 20], [108, 15], [106, 9], [100, 13], [100, 5], [103, 1], [98, 8], [98, 16], [94, 17], [90, 22], [87, 21], [80, 15], [77, 8], [73, 18], [72, 22], [67, 25], [58, 25], [56, 27], [50, 30], [48, 29], [52, 24], [56, 25], [59, 22], [52, 16], [44, 13], [39, 21], [35, 28], [34, 31], [36, 36], [30, 36], [27, 37], [26, 40], [23, 40], [22, 37], [19, 41], [14, 45], [13, 45], [18, 40], [16, 38], [12, 42], [8, 44], [3, 43], [0, 39], [-5, 36]],
  // Scandinavie
  [[5, 59], [5, 62], [14, 68], [25, 71], [30, 70], [28, 66], [22, 66], [17, 61], [12, 56], [8, 58]],
  // Afrique
  [[-17, 21], [-10, 30], [-6, 36], [10, 37], [11, 33], [20, 31], [32, 31], [34, 28], [38, 20], [43, 12], [51, 12], [45, 2], [40, -5], [40, -15], [35, -24], [32, -29], [26, -34], [19, -34], [15, -27], [12, -17], [13, -8], [9, -1], [9, 4], [4, 6], [-8, 4], [-13, 8], [-17, 14]],
  // Australie
  [[114, -22], [122, -18], [130, -12], [137, -12], [142, -11], [146, -19], [153, -26], [150, -37], [141, -38], [135, -35], [130, -31], [115, -34]],
  // Îles
  [[-5, 50], [1, 51], [-2, 56], [-5, 58], [-6, 55]],
  [[130, 32], [135, 34], [140, 36], [142, 40], [140, 43], [136, 37]],
  [[109, 1], [117, 7], [119, 1], [116, -4], [110, -3]],
  [[95, 5], [98, 4], [105, -3], [106, -6], [101, -3]],
  [[172, -34], [178, -38], [174, -41], [167, -46]],
  [[44, -25], [50, -15], [49, -12], [44, -17]],
  [[-24, 65], [-14, 66], [-14, 64]],
  // Antarctique
  [[-180, -72], [-120, -75], [-60, -73], [0, -70], [60, -68], [120, -66], [180, -72], [180, -90], [-180, -90]],
];

const CITIES: { name: string; ll: LL; tag: string }[] = [
  { name: 'New York', ll: [-74, 40.7], tag: 'NYSE · NASDAQ' },
  { name: 'Londres', ll: [-0.1, 51.5], tag: 'LSE' },
  { name: 'Paris', ll: [2.35, 48.85], tag: 'EURONEXT' },
  { name: 'Francfort', ll: [8.7, 50.1], tag: 'XETRA' },
  { name: 'Dubaï', ll: [55.3, 25.2], tag: 'DFM' },
  { name: 'Mumbai', ll: [72.9, 19.1], tag: 'NSE' },
  { name: 'Singapour', ll: [103.8, 1.35], tag: 'SGX' },
  { name: 'Hong Kong', ll: [114.2, 22.3], tag: 'HKEX' },
  { name: 'Tokyo', ll: [139.7, 35.7], tag: 'TSE' },
  { name: 'Sydney', ll: [151.2, -33.9], tag: 'ASX' },
  { name: 'São Paulo', ll: [-46.6, -23.5], tag: 'B3' },
  { name: 'Johannesburg', ll: [28, -26.2], tag: 'JSE' },
  { name: 'Chicago', ll: [-87.6, 41.9], tag: 'CME' },
];

const ROUTES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [0, 10], [3, 11], [0, 12], [12, 8], [10, 11], [2, 7],
];

const STEPS = [
  'Ouverture des places financières',
  'Synchronisation des cours',
  'Chargement du carnet d’ordres',
  'Calcul des indicateurs',
  'Prêt',
];

const DURATION = 5200;
const D2R = Math.PI / 180;

type Vec = [number, number, number];

function toVec(lon: number, lat: number): Vec {
  const la = lat * D2R;
  const lo = lon * D2R;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

function slerp(a: Vec, b: Vec, t: number): Vec {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const om = Math.acos(dot);
  if (om < 1e-4) return a;
  const s = Math.sin(om);
  const k1 = Math.sin((1 - t) * om) / s;
  const k2 = Math.sin(t * om) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}

function buildLandMask() {
  const w = 720;
  const h = 360;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#fff';
  for (const poly of LAND) {
    g.beginPath();
    poly.forEach(([lo, la], i) => {
      const x = ((lo + 180) / 360) * w;
      const y = ((90 - la) / 180) * h;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
    g.fill();
  }
  const data = g.getImageData(0, 0, w, h).data;
  return (lon: number, lat: number) => {
    const x = Math.min(w - 1, Math.max(0, Math.floor(((lon + 180) / 360) * w)));
    const y = Math.min(h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * h)));
    return data[(y * w + x) * 4 + 3] > 100;
  };
}

export default function Intro({ onDone }: { onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leavingRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [city, setCity] = useState(CITIES[0]);

  const reduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const finish = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    window.setTimeout(onDone, 650);
  }, [onDone]);

  useEffect(() => {
    const timer = window.setTimeout(finish, reduced ? 1400 : DURATION);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [finish, reduced]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const isLand = buildLandMask();

    // Points de terre (sphère de Fibonacci) et points d'océan épars.
    const land: Vec[] = [];
    const sea: Vec[] = [];
    const N = 9000;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      const v: Vec = [Math.cos(th) * r, y, Math.sin(th) * r];
      const lat = Math.asin(y) / D2R;
      const lon = Math.atan2(v[0], v[2]) / D2R;
      if (isLand && isLand(lon, lat)) land.push(v);
      else if (i % 5 === 0) sea.push(v);
    }

    const stars = Array.from({ length: 160 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.1 + 0.2,
      p: Math.random() * 6.28,
    }));

    const cityVec = CITIES.map((c) => toVec(c.ll[0], c.ll[1]));

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    const tilt = 20 * D2R;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const startRot = -100 * D2R;

    const start = performance.now();
    let raf = 0;
    let lastCity = 0;
    let lastProgress = -1;

    const frame = (now: number) => {
      const t = now - start;
      const k = Math.min(1, t / DURATION);
      const ease = 1 - Math.pow(1 - Math.min(1, t / 2400), 3);
      const rot = startRot + (reduced ? 0 : t * 0.00032) + (1 - ease) * 0.9;

      const R = Math.min(w, h) * (0.3 + 0.05 * ease) * (w < 700 ? 1.25 : 1);
      const cx = w / 2;
      const cy = h * (w < 700 ? 0.38 : 0.45);
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Fond
      const bg = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, Math.max(w, h) * 0.8);
      bg.addColorStop(0, '#0b1220');
      bg.addColorStop(1, '#05070b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Étoiles
      for (const s of stars) {
        const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.0012 + s.p));
        ctx.fillStyle = `rgba(200,215,240,${a * Math.min(1, t / 800)})`;
        ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
      }

      // Halo atmosphérique
      const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.28);
      halo.addColorStop(0, `rgba(41,98,255,${0.28 * ease})`);
      halo.addColorStop(0.4, `rgba(41,98,255,${0.07 * ease})`);
      halo.addColorStop(1, 'rgba(41,98,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.3, 0, 6.2832);
      ctx.fill();

      // Disque de la planète
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      body.addColorStop(0, '#12203a');
      body.addColorStop(1, '#070c16');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, 6.2832);
      ctx.fill();
      ctx.strokeStyle = `rgba(110,150,255,${0.35 * ease})`;
      ctx.lineWidth = 1;
      ctx.stroke();

      const project = (v: Vec, lift = 1): [number, number, number] => {
        const x1 = v[0] * cr - v[2] * sr;
        const z1 = v[0] * sr + v[2] * cr;
        const y2 = v[1] * ct - z1 * st;
        const z2 = v[1] * st + z1 * ct;
        return [cx + x1 * R * lift, cy - y2 * R * lift, z2];
      };

      // Méridiens et parallèles discrets
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = 'rgba(120,160,255,0.07)';
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const [x, y, z] = project(toVec(lon, lat));
          if (z > 0) {
            if (!pen) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            pen = true;
          } else pen = false;
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lat = -90; lat <= 90; lat += 6) {
          const [x, y, z] = project(toVec(lon, lat));
          if (z > 0) {
            if (!pen) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            pen = true;
          } else pen = false;
        }
        ctx.stroke();
      }

      // Océan : points très discrets
      ctx.fillStyle = 'rgba(120,160,255,0.16)';
      for (const v of sea) {
        const [x, y, z] = project(v);
        if (z > 0) ctx.fillRect(x, y, 1, 1);
      }

      // Terres : points dont l'intensité suit l'éclairage
      const reveal = Math.min(1, t / 1500);
      const count = Math.floor(land.length * reveal);
      for (let i = 0; i < count; i++) {
        const [x, y, z] = project(land[i]);
        if (z <= 0) continue;
        const a = 0.25 + 0.7 * Math.pow(z, 0.8);
        ctx.fillStyle = `rgba(${150 + 60 * z | 0},${190 + 40 * z | 0},255,${a})`;
        const s = 1 + z * 0.9;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }

      // Arcs entre places financières
      const arcT = Math.max(0, (t - 1400) / 1000);
      ROUTES.forEach(([ai, bi], idx) => {
        const delay = idx * 0.09;
        const prog = Math.min(1, Math.max(0, arcT - delay));
        if (prog <= 0) return;
        const a = cityVec[ai];
        const b = cityVec[bi];
        const steps = 36;
        ctx.beginPath();
        let pen = false;
        for (let s = 0; s <= steps * prog; s++) {
          const u = s / steps;
          const p = slerp(a, b, u);
          const lift = 1 + Math.sin(Math.PI * u) * 0.18;
          const [x, y, z] = project(p, lift);
          if (z > 0.02) {
            if (!pen) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            pen = true;
          } else pen = false;
        }
        ctx.strokeStyle = 'rgba(95,140,255,0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // particule qui voyage
        const u = ((t * 0.0004 + idx * 0.17) % 1);
        if (u <= prog) {
          const p = slerp(a, b, u);
          const [x, y, z] = project(p, 1 + Math.sin(Math.PI * u) * 0.18);
          if (z > 0.02) {
            ctx.fillStyle = '#d6e2ff';
            ctx.beginPath();
            ctx.arc(x, y, 1.8, 0, 6.2832);
            ctx.fill();
          }
        }
      });

      // Villes
      const labelT = Math.max(0, (t - 1100) / 700);
      cityVec.forEach((v, i) => {
        const [x, y, z] = project(v);
        if (z <= 0.05) return;
        const pulse = ((t * 0.0011 + i * 0.37) % 1);
        ctx.strokeStyle = `rgba(110,160,255,${(1 - pulse) * 0.7 * labelT})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 3 + pulse * 14, 0, 6.2832);
        ctx.stroke();
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, labelT)})`;
        ctx.beginPath();
        ctx.arc(x, y, 2.4, 0, 6.2832);
        ctx.fill();
        if (z > 0.55 && labelT > 0.6) {
          ctx.font = '600 10px Inter, system-ui, sans-serif';
          ctx.fillStyle = `rgba(190,208,245,${Math.min(1, labelT) * 0.9})`;
          ctx.fillText(CITIES[i].name.toUpperCase(), x + 8, y + 3);
        }
      });

      // Ville mise en avant (légende du bas)
      if (t - lastCity > 650) {
        lastCity = t;
        let best = 0;
        let bz = -2;
        cityVec.forEach((v, i) => {
          const z = project(v)[2];
          if (z > bz) {
            bz = z;
            best = i;
          }
        });
        setCity((prev) => (prev === CITIES[best] ? prev : CITIES[best]));
      }

      const p = Math.round(k * 100);
      if (p !== lastProgress) {
        lastProgress = p;
        setProgress(p);
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  const stepIndex = Math.min(STEPS.length - 1, Math.floor((progress / 100) * STEPS.length));

  return (
    <div
      className={`gx-intro${leaving ? ' leaving' : ''}`}
      role="dialog"
      aria-label="Chargement de Trading Station"
      onClick={finish}
    >
      <style>{INTRO_CSS}</style>
      <canvas ref={canvasRef} className="gx-canvas" />

      <div className="gx-top">
        <span className="gx-mark">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 17l5-6 4 3 8-9" fill="none" stroke="#2962ff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="20" cy="5" r="2" fill="#2962ff" />
          </svg>
          Trading Station
        </span>
        <span className="gx-skip">Passer · Entrée</span>
      </div>

      <div className="gx-center">
        <h1>
          Tous les marchés.
          <br />
          <em>Un seul poste de travail.</em>
        </h1>
        <p>Actions, ETF et cryptos en direct, graphiques professionnels, ordres simulés et analyse automatique.</p>
      </div>

      <div className="gx-bottom">
        <div className="gx-meta">
          <span>{STEPS[stepIndex]}…</span>
          <span className="gx-city">
            {city.name} <b>{city.tag}</b>
          </span>
          <span>{progress}%</span>
        </div>
        <div className="gx-bar">
          <i style={{ width: `${progress}%` }} />
        </div>
        <small>Simulation de trading : aucune opération réelle, aucun argent réel.</small>
      </div>
    </div>
  );
}

const INTRO_CSS = `
.gx-intro{position:fixed;inset:0;z-index:1000;background:#05070b;color:#d1d4dc;font-family:Inter,-apple-system,'Segoe UI',system-ui,sans-serif;cursor:pointer;transition:opacity .6s ease,transform .6s ease}
.gx-intro.leaving{opacity:0;transform:scale(1.04);pointer-events:none}
.gx-canvas{position:absolute;inset:0;display:block}
.gx-top{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:22px 32px;animation:gxFade .8s .2s both}
.gx-mark{display:flex;align-items:center;gap:10px;font-weight:700;font-size:16px;letter-spacing:-.01em;color:#fff}
.gx-skip{font-size:12px;color:#787b86;border:1px solid #2a2e39;border-radius:4px;padding:5px 10px}
.gx-center{position:absolute;left:0;right:0;bottom:22%;text-align:center;padding:0 24px;animation:gxUp .9s 1.2s both}
.gx-center h1{margin:0 0 12px;font-size:clamp(26px,4.2vw,54px);line-height:1.08;font-weight:700;letter-spacing:-.03em;color:#fff;text-shadow:0 2px 30px #05070b}
.gx-center h1 em{font-style:normal;color:#6c93ff}
.gx-center p{margin:0 auto;max-width:560px;font-size:clamp(13px,1.3vw,16px);line-height:1.5;color:#9db2d6}
.gx-bottom{position:absolute;left:50%;bottom:28px;width:min(560px,calc(100% - 48px));transform:translateX(-50%);animation:gxFade .8s .6s both}
.gx-meta{display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#787b86}
.gx-city b{margin-left:6px;color:#6c93ff;font-weight:600}
.gx-bar{height:2px;background:#1c2030;border-radius:2px;overflow:hidden}
.gx-bar i{display:block;height:100%;background:#2962ff;transition:width .12s linear}
.gx-bottom small{display:block;margin-top:12px;text-align:center;font-size:11px;color:#4c525e}
@keyframes gxFade{from{opacity:0}to{opacity:1}}
@keyframes gxUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.gx-center,.gx-top,.gx-bottom{animation:none}}
@media (max-width:700px){.gx-center{bottom:26%}.gx-top{padding:16px}}
`;