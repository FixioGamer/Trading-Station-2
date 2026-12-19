// @ts-nocheck
/* Market City Pro : ville procédurale détaillée.
   - 6 styles d'architecture selon le secteur (tour de verre, banque en gradins, raffinerie, hôpital, centre commercial, ziggurat)
   - fenêtres calculées dans un shader : plus une action s'échange, plus ses étages sont allumés
   - circulation (nombre de voitures = activité du marché, sens = hausse/baisse), lampadaires
   - météo : ciel dégagé si le marché monte, orage et pluie s'il chute
   - bloom (halo lumineux), jour/nuit, vol à hauteur de rue, son génératif (WebAudio)
   Tout est dessiné par code : aucune image ni modèle à télécharger. */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { changeColor, mulberry32 } from './Lab3DMath';

export type CityCtl = { day: number; fly: boolean; stats: { avg: number; vol: number } };

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/* ---------- styles d'architecture ---------- */
const STYLE_RX: [string, RegExp][] = [
  ['tech', /tech|semi|logiciel|inform|cloud|internet/i],
  ['fin', /fin|banq|bank|assur|crypto|paiement/i],
  ['energy', /ener|énerg|pétrol|petrol|oil|gaz|utilit|mati/i],
  ['health', /sant|health|pharma|bio|médic|medic/i],
  ['consumer', /consom|consumer|commerce|retail|auto|restau|média|media|comm|lux/i],
];
const FALLBACK = ['tech', 'fin', 'energy', 'health', 'consumer', 'zig'];
export function styleOf(sector: string) {
  for (const [k, rx] of STYLE_RX) if (rx.test(sector)) return k;
  return FALLBACK[hashStr(sector) % FALLBACK.length];
}
export const STYLE_LABEL: Record<string, string> = {
  tech: 'tour de verre', fin: 'siège de banque', energy: 'complexe industriel', health: 'centre hospitalier', consumer: 'centre commercial', zig: 'tour à gradins',
};
const TINT: Record<string, number[]> = {
  tech: [0.3, 0.42, 0.58], fin: [0.56, 0.52, 0.46], energy: [0.42, 0.4, 0.38], health: [0.8, 0.84, 0.88], consumer: [0.5, 0.38, 0.46], zig: [0.38, 0.4, 0.5],
};

/* ---------- accumulateur de géométrie (une seule draw-call pour toute la ville) ---------- */
function makeAcc() {
  return { pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[], win: [] as number[], glow: [] as number[], id: [] as number[], lit: [] as number[], idx: [] as number[], nv: 0 };
}
type Acc = ReturnType<typeof makeAcc>;
type Opt = { color: number[]; win?: number; glow?: number; id: number; lit: number };

function quad(a: Acc, v: number[][], n: number[], uvs: number[][], o: Opt) {
  for (let k = 0; k < 4; k++) {
    a.pos.push(v[k][0], v[k][1], v[k][2]);
    a.nor.push(n[0], n[1], n[2]);
    a.uv.push(uvs[k][0], uvs[k][1]);
    a.col.push(o.color[0], o.color[1], o.color[2]);
    a.win.push(o.win ?? 0); a.glow.push(o.glow ?? 0); a.id.push(o.id); a.lit.push(o.lit);
  }
  a.idx.push(a.nv, a.nv + 1, a.nv + 2, a.nv, a.nv + 2, a.nv + 3);
  a.nv += 4;
}

function addBox(a: Acc, cx: number, y0: number, cz: number, w: number, h: number, d: number, o: Opt) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
  const wn = o.win ?? 0;
  quad(a, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[z1, y0], [z0, y0], [z0, y1], [z1, y1]], o);
  quad(a, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], o);
  quad(a, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], o);
  quad(a, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[x1, y0], [x0, y0], [x0, y1], [x1, y1]], o);
  quad(a, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], { ...o, win: 0 });
  void wn;
}

function addCyl(a: Acc, cx: number, y0: number, cz: number, r: number, h: number, sides: number, o: Opt) {
  for (let s = 0; s < sides; s++) {
    const a0 = (s / sides) * Math.PI * 2, a1 = ((s + 1) / sides) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    quad(a, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y0 + h, p1[1]], [p0[0], y0 + h, p0[1]]], [Math.cos(am), 0, Math.sin(am)],
      [[a0 * r, y0], [a1 * r, y0], [a1 * r, y0 + h], [a0 * r, y0 + h]], o);
    // couvercle
    a.pos.push(cx, y0 + h, cz, p0[0], y0 + h, p0[1], p1[0], y0 + h, p1[1]);
    for (let k = 0; k < 3; k++) { a.nor.push(0, 1, 0); a.uv.push(0, 0); a.col.push(o.color[0], o.color[1], o.color[2]); a.win.push(0); a.glow.push(o.glow ?? 0); a.id.push(o.id); a.lit.push(o.lit); }
    a.idx.push(a.nv, a.nv + 2, a.nv + 1);
    a.nv += 3;
  }
}

/* ---------- couleur propre à chaque secteur (pour lire la ville d'un coup d'œil) ---------- */
const SECTOR_PALETTE = ['#ff5d73', '#ffb020', '#2ee6a6', '#3da5ff', '#b36bff', '#ff7ac8', '#e8e84a', '#22d3ee', '#ff8a3d', '#7cf05b', '#6c7bff', '#ff4fd8', '#34d1bf', '#f26b3a'];
let SECTOR_COL = new Map<string, number[]>();
const hexToRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/* ---------- un bâtiment ---------- */
function buildTower(a: Acc, b: any, i: number, norm: number, beacons: number[][], litBoost: number) {
  const style = styleOf(b.sector);
  const rnd = mulberry32(hashStr(b.symbol));
  const H = b.h;
  const sc = SECTOR_COL.get(b.sector) ?? [0.6, 0.6, 0.6];
  const tint = TINT[style].map((v, k) => (v * 0.25 + sc[k] * 0.8) * (0.9 + rnd() * 0.2));
  const lit = Math.min(0.95, 0.22 + 0.7 * norm + litBoost);
  const base: Opt = { color: tint, win: 1, id: i, lit };
  const dark = { color: tint.map((v) => v * 0.55), win: 0, id: i, lit };
  const metal = { color: [0.62, 0.64, 0.7], win: 0, id: i, lit };
  const chg = changeColor(b.changePct);
  const ring = (y: number, w: number, d: number) => addBox(a, b.x, y, b.z, w + 0.05, 0.05, d + 0.05, { color: chg, glow: 0.9, id: i, lit });
  const x = b.x, z = b.z;
  const w = 0.74 + 0.22 * norm;
  let top = H;

  if (style === 'tech') {
    addBox(a, x, 0, z, w * 1.4, H * 0.07, w * 1.4, { ...base, color: tint.map((v) => v * 0.8) });
    addBox(a, x, H * 0.07, z, w, H * 0.6, w, base);
    addBox(a, x, H * 0.67, z, w * 0.8, H * 0.2, w * 0.8, base);
    addBox(a, x, H * 0.87, z, w * 0.55, H * 0.13, w * 0.55, base);
    ring(H, w * 0.55, w * 0.55);
    addBox(a, x, H, z, 0.05, H * 0.14, 0.05, metal);
    top = H * 1.14;
  } else if (style === 'fin') {
    const d = w * 0.8;
    addBox(a, x, 0, z, w * 1.2, H * 0.06, d * 1.3, dark);
    addBox(a, x, H * 0.06, z, w, H * 0.74, d, base);
    addBox(a, x, H * 0.8, z, w * 1.08, H * 0.03, d * 1.1, dark); // corniche
    addBox(a, x, H * 0.83, z, w * 0.8, H * 0.08, d * 0.8, base);
    addBox(a, x, H * 0.91, z, w * 0.55, H * 0.06, d * 0.55, base);
    addBox(a, x, H * 0.97, z, w * 0.3, H * 0.03, d * 0.3, dark);
    ring(H, w * 0.3, d * 0.3);
    addBox(a, x, H, z, 0.04, H * 0.08, 0.04, metal);
    top = H * 1.08;
  } else if (style === 'energy') {
    const bh = Math.max(0.5, H * 0.35);
    addBox(a, x - 0.1, 0, z, w, bh, w * 0.8, base);
    for (let k = 0; k < 3; k++) addCyl(a, x + 0.28 * (k - 1) + 0.15, 0, z + 0.42, 0.12, bh * (0.6 + rnd() * 0.5), 8, { color: [0.7, 0.72, 0.74], win: 0, id: i, lit });
    const ch = H * 0.95;
    for (let s = 0; s < 4; s++) addCyl(a, x + 0.3, (ch / 4) * s, z - 0.2, 0.07, ch / 4, 8, { color: s % 2 ? [0.9, 0.2, 0.2] : [0.92, 0.92, 0.92], win: 0, id: i, lit });
    addBox(a, x + 0.3, ch, z - 0.2, 0.1, 0.1, 0.1, { color: [1, 0.55, 0.15], glow: 1.2, id: i, lit }); // torchère
    beacons.push([x + 0.3, ch + 0.2, z - 0.2, 1, 0.3, 0.1]);
    top = ch + 0.2;
  } else if (style === 'health') {
    const hh = H * 0.8;
    addBox(a, x, 0, z, w, hh, w * 0.42, base);
    addBox(a, x, 0, z, w * 0.42, hh, w, base);
    addBox(a, x, hh, z, w * 0.6, 0.04, w * 0.14, { color: [0.2, 1, 0.55], glow: 1.4, id: i, lit });
    addBox(a, x, hh, z, w * 0.14, 0.04, w * 0.6, { color: [0.2, 1, 0.55], glow: 1.4, id: i, lit });
    top = hh;
  } else if (style === 'consumer') {
    const ph = Math.max(0.5, H * 0.35);
    addBox(a, x, 0, z, w * 1.35, ph, w * 1.1, base);
    const neon = rnd() > 0.5 ? [1, 0.2, 0.7] : [0.2, 0.9, 1];
    addBox(a, x, ph * 0.55, z + w * 0.56, w * 1.2, ph * 0.22, 0.03, { color: neon, glow: 1.3, id: i, lit });
    addBox(a, x + w * 0.35, ph, z, w * 0.5, H - ph, w * 0.5, base);
    addBox(a, x + w * 0.35, H, z, 0.04, 0.3, 0.04, metal);
    ring(H, w * 0.5, w * 0.5);
    beacons.push([x + w * 0.35, H + 0.3, z, chg[0], chg[1], chg[2]]);
    top = H + 0.3;
  } else {
    const steps = 3;
    for (let k = 0; k < steps; k++) {
      const f = 1 - k * 0.22;
      addBox(a, x, (H / steps) * k, z, w * f, H / steps, w * f, base);
    }
    ring(H, w * 0.56, w * 0.56);
  }
  beacons.push([x, top + 0.05, z, chg[0], chg[1], chg[2]]);
}

/* ---------- construction de la ville ---------- */
export function buildCity(ctx: any, setTip: (t: any) => void, city: any, volBySymbol: Record<string, number>, ctl: { current: CityCtl }, onOpen: (s: string) => void) {
  const { scene, camera, controls, renderer, el, low } = ctx;
  scene.fog = new THREE.Fog(0x0b1220, 30, 160);

  // lumières classiques pour le sol et les voitures
  const amb = new THREE.AmbientLight(0x8899bb, 0.6);
  const sun = new THREE.DirectionalLight(0xffffff, 0.2);
  sun.position.set(30, 50, 20);
  scene.add(amb, sun);

  // ---- ciel ----
  const domeU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uDay: { value: 0 }, uSun: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() } };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: domeU,
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 uTop,uHor,uSun; uniform float uDay; varying vec3 vD;
        float h(vec3 p){ p=fract(p*vec3(443.8,441.4,437.2)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
        void main(){ float t=clamp(vD.y*1.4,0.,1.); vec3 c=mix(uHor,uTop,pow(t,0.6));
          float s=pow(max(dot(normalize(vD),uSun),0.),600.)*uDay*3.; c+=vec3(1.,.92,.7)*s;
          vec3 q=floor(vD*160.); float st=step(0.9975,h(q))*(1.-uDay)*step(0.05,vD.y); c+=vec3(st);
          gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
 }`,
    }),
  );
  scene.add(dome);

  // ---- sol, trottoirs, routes ----
  const ext = city.extent;
  const pad = 8;
  const gsz = ext * 6 + 80;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(gsz, gsz), new THREE.MeshStandardMaterial({ color: 0x0a0f1a, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  SECTOR_COL = new Map(); [...new Set(city.districts.map((d: any) => d.name))].sort().forEach((n: any, k: number) => SECTOR_COL.set(n, hexToRgb(SECTOR_PALETTE[k % SECTOR_PALETTE.length])));
  const xs = [...new Set(city.districts.map((d: any) => Math.round(d.x * 10) / 10))].sort((p: any, q: any) => p - q) as number[];
  const zs = [...new Set(city.districts.map((d: any) => Math.round(d.z * 10) / 10))].sort((p: any, q: any) => p - q) as number[];
  const halfW = Math.max(...city.districts.map((d: any) => d.width), 2) / 2 + 0.7;
  const lanesX = [xs[0] - halfW - 2, ...xs.slice(1).map((v, k) => (v + xs[k]) / 2), xs[xs.length - 1] + halfW + 2]; // routes parallèles à Z
  const lanesZ = [zs[0] - halfW - 2, ...zs.slice(1).map((v, k) => (v + zs[k]) / 2), zs[zs.length - 1] + halfW + 2];
  const minX = lanesX[0] - pad, maxX = lanesX[lanesX.length - 1] + pad, minZ = lanesZ[0] - pad, maxZ = lanesZ[lanesZ.length - 1] + pad;

  const roadMat = new THREE.MeshBasicMaterial({ color: 0x05080f });
  const lanes: { ax: 'x' | 'z'; f: number }[] = [];
  lanesX.forEach((x) => { const r = new THREE.Mesh(new THREE.PlaneGeometry(1.3, maxZ - minZ), roadMat); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.02, (minZ + maxZ) / 2); scene.add(r); lanes.push({ ax: 'z', f: x }); });
  lanesZ.forEach((z) => { const r = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, 1.3), roadMat); r.rotation.x = -Math.PI / 2; r.position.set((minX + maxX) / 2, 0.021, z); scene.add(r); lanes.push({ ax: 'x', f: z }); });
  city.districts.forEach((d: any) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(d.width + 0.9, 0.08, d.width + 0.9), new THREE.MeshStandardMaterial({ color: new THREE.Color(...(SECTOR_COL.get(d.name) ?? [0.1, 0.12, 0.2]).map((v: number) => v * 0.35)), emissive: new THREE.Color(...(SECTOR_COL.get(d.name) ?? [0, 0, 0])), emissiveIntensity: 0.22, roughness: 0.8 }));
    p.position.set(d.x, 0.04, d.z);
    scene.add(p);
  });

  // marquages + lampadaires
  const dashes: number[] = [];
  const lamps: number[] = [];
  lanes.forEach((l) => {
    const lo = l.ax === 'z' ? minZ : minX, hi = l.ax === 'z' ? maxZ : maxX;
    for (let t = lo; t < hi; t += 1.6) {
      if (l.ax === 'z') dashes.push(l.f, 0.03, t, l.f, 0.03, t + 0.7);
      else dashes.push(t, 0.03, l.f, t + 0.7, 0.03, l.f);
    }
    for (let t = lo; t < hi; t += 4.2) {
      if (l.ax === 'z') lamps.push(l.f + 0.75, 0.9, t, l.f - 0.75, 0.9, t + 2.1);
      else lamps.push(t, 0.9, l.f + 0.75, t + 2.1, 0.9, l.f - 0.75);
    }
  });
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dashes, 3));
  scene.add(new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: 0x6b5b2a })));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const lampMat = new THREE.PointsMaterial({ color: 0xffd9a0, size: low ? 0.35 : 0.28, sizeAttenuation: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Points(lg, lampMat));

  // ---- immeubles (une seule géométrie) ----
  const acc = makeAcc();
  const beacons: number[][] = [];
  const ranges: { end: number; b: number }[] = [];
  const maxH = Math.max(...city.buildings.map((b: any) => b.h), 1);
  const vols = city.buildings.map((b: any) => volBySymbol[b.symbol] ?? 0);
  const vmax = Math.max(...vols, 1);
  city.buildings.forEach((b: any, i: number) => {
    const norm = Math.max(0, Math.min(1, (b.h - 0.5) / Math.max(0.01, maxH - 0.5)));
    const boost = Math.min(0.15, (vols[i] / vmax) * 0.15);
    buildTower(acc, b, i, norm, beacons, boost);
    ranges.push({ end: acc.idx.length / 3, b: i });
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setAttribute('aCol', new THREE.Float32BufferAttribute(acc.col, 3));
  geo.setAttribute('aWin', new THREE.Float32BufferAttribute(acc.win, 1));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(acc.glow, 1));
  geo.setAttribute('aId', new THREE.Float32BufferAttribute(acc.id, 1));
  geo.setAttribute('aLit', new THREE.Float32BufferAttribute(acc.lit, 1));
  geo.setIndex(acc.idx);
  geo.computeBoundingSphere();

  const U = { uTime: { value: 0 }, uDay: { value: 0 }, uHover: { value: -1 }, uSky: { value: new THREE.Color(0x0b1220) }, uFog: { value: 0.0065 }, uSun: { value: new THREE.Vector3(0.5, 0.8, 0.3).normalize() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aCol; attribute float aWin,aGlow,aId,aLit;
      varying vec3 vCol,vN; varying vec2 vUv; varying float vWin,vGlow,vId,vLit,vDist,vH;
      void main(){ vCol=aCol; vWin=aWin; vGlow=aGlow; vId=aId; vLit=aLit; vUv=uv; vH=position.y;
        vN=normalize(mat3(modelMatrix)*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vDist=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime,uDay,uHover,uFog; uniform vec3 uSky,uSun;
      varying vec3 vCol,vN; varying vec2 vUv; varying float vWin,vGlow,vId,vLit,vDist,vH;
      float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      void main(){
        vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
        float diff=max(dot(n,uSun),0.);
        vec3 light=vec3(mix(0.20,0.5,uDay))+vec3(1.,.95,.85)*diff*uDay*0.75+vec3(.22,.3,.5)*max(n.y,0.)*0.3*(1.-uDay);
        vec3 col=vCol*light;
        if(vWin>0.5){
          vec2 g=vec2(vUv.x/0.14,vUv.y/0.18); vec2 cell=floor(g); vec2 f=fract(g);
          float inside=step(0.18,f.x)*step(f.x,0.82)*step(0.2,f.y)*step(f.y,0.78);
          float r=h21(cell+vId*13.7);
          float slow=h21(cell+vec2(floor(uTime*0.08+r*5.),vId));
          float on=step(1.-vLit,mix(r,slow,0.25));
          vec3 wc=mix(vec3(1.,.78,.45),vec3(.65,.85,1.),step(0.7,h21(cell.yx+3.1)));
          vec3 glass=mix(vec3(.02,.03,.05),mix(vec3(.08,.12,.18),uSky*.9,.45+.3*f.y),uDay);
          vec3 wcol=on>0.5? wc*mix(1.7,.35,uDay) : glass;
          col=mix(col,wcol,inside*0.92);
        }
        col*=mix(0.55,1.,smoothstep(0.,1.2,vH));
        col+=vCol*vGlow*1.8;
        float hv=1.-step(0.5,abs(vId-uHover));
        col+=hv*vec3(.12,.22,.4)*(.7+.3*sin(uTime*5.));
        float fogF=1.-exp(-vDist*vDist*uFog*uFog);
        col=mix(col,uSky,fogF);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const towers = new THREE.Mesh(geo, mat);
  scene.add(towers);

  // balises de toit : clignotent, couleur = variation
  const bp: number[] = [], bc: number[] = [];
  beacons.forEach((p) => { bp.push(p[0], p[1], p[2]); bc.push(p[3], p[4], p[5]); });
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  const beaconMat = new THREE.PointsMaterial({ size: 0.5, vertexColors: true, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Points(bg, beaconMat));

  // noms de quartiers
  city.districts.forEach((d: any) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d')!; g.font = '600 56px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#' + (SECTOR_COL.get(d.name) ?? [0.7, 0.8, 0.95]).map((v: number) => Math.round(Math.min(1, v * 0.7 + 0.3) * 255).toString(16).padStart(2, '0')).join(''); g.shadowColor = '#000'; g.shadowBlur = 10; g.fillText(d.name, 256, 64);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sp.scale.set(7, 1.75, 1); sp.position.set(d.x, 13.5, d.z);
    scene.add(sp);
  });

  // ---- circulation ----
  const nCars = Math.round((low ? 70 : 170) * (0.45 + 0.55 * Math.min(1, vmax > 0 ? 1 : 0.3)));
  const carGeo = new THREE.BoxGeometry(0.34, 0.1, 0.16);
  const cars = new THREE.InstancedMesh(carGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), nCars);
  const car: { lane: number; t: number; sp: number; side: number }[] = [];
  const cc = new THREE.Color();
  for (let i = 0; i < nCars; i++) {
    const lane = Math.floor(Math.random() * lanes.length);
    const dir = Math.random() > 0.5 ? 1 : -1;
    car.push({ lane, t: Math.random(), sp: (0.5 + Math.random() * 0.8) * dir, side: dir * 0.2 });
    cars.setColorAt(i, cc.setHex(dir > 0 ? 0xffe9b0 : 0xff3b3b));
  }
  scene.add(cars);
  const cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), cs = new THREE.Vector3(1, 1, 1), cp = new THREE.Vector3(), qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

  // ---- pluie ----
  const NR = low ? 500 : 1600;
  const rp = new Float32Array(NR * 6);
  const R = ext * 1.6 + 20;
  for (let i = 0; i < NR; i++) { const x = (Math.random() - 0.5) * 2 * R, y = Math.random() * 30, z = (Math.random() - 0.5) * 2 * R; rp.set([x, y, z, x, y - 0.7, z], i * 6); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0x9db8e0, transparent: true, opacity: 0 });
  const rain = new THREE.LineSegments(rg, rainMat);
  rain.frustumCulled = false;
  scene.add(rain);

  // ---- post-traitement (halo lumineux) ----
  let composer: any = null;
  if (!low) {
    try {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(el.clientWidth, el.clientHeight), 0.85, 0.55, 0.82));
      composer.addPass(new OutputPass());
    } catch { composer = null; }
  }

  // ---- interaction ----
  const ray = new THREE.Raycaster();
  let hover = -1;
  const find = (x: number, y: number) => {
    ray.setFromCamera({ x, y }, camera);
    const hit = ray.intersectObject(towers)[0];
    if (!hit || hit.faceIndex == null) return -1;
    let lo = 0, hi = ranges.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ranges[m].end > hit.faceIndex) hi = m; else lo = m + 1; }
    return ranges[lo].b;
  };

  // ---- animation ----
  const tmpTop = new THREE.Color(), tmpHor = new THREE.Color();
  const NIGHT = [new THREE.Color(0x050914), new THREE.Color(0x15223f)];
  const NIGHT_STORM = [new THREE.Color(0x0b0709), new THREE.Color(0x2a1a22)];
  const DAY = [new THREE.Color(0x3f7fd8), new THREE.Color(0xcfe4ff)];
  const DAY_STORM = [new THREE.Color(0x4a4f5c), new THREE.Color(0x9aa1ae)];
  let day = 0;
  let storm = 0;
  const rd = rp;

  return {
    render: composer ? () => composer.render() : undefined,
    resize: (w: number, h: number) => composer?.setSize(w, h),
    tick: (t: number, dt: number) => {
      const c = ctl.current;
      day += (c.day - day) * Math.min(1, dt * 1.8);
      const avg = c.stats.avg;
      const stormT = Math.max(0, Math.min(1, (-avg - 0.25) / 1.0));
      storm += (stormT - storm) * Math.min(1, dt * 0.8);
      const calm = 1 - storm;
      tmpTop.copy(NIGHT[0]).lerp(NIGHT_STORM[0], storm).lerp(tmpHor.copy(DAY[0]).lerp(DAY_STORM[0], storm), day);
      const hor = new THREE.Color().copy(NIGHT[1]).lerp(NIGHT_STORM[1], storm).lerp(tmpHor.copy(DAY[1]).lerp(DAY_STORM[1], storm), day);
      domeU.uTop.value.copy(tmpTop); domeU.uHor.value.copy(hor); domeU.uDay.value = day * calm;
      U.uSky.value.copy(hor); U.uDay.value = day; U.uTime.value = t;
      U.uFog.value = 0.0065 + storm * 0.006;
      scene.fog.color.copy(hor);
      amb.intensity = 0.35 + day * 0.55; sun.intensity = 0.1 + day * 0.9 * calm;
      lampMat.opacity = 0.95 - day * 0.7;
      beaconMat.opacity = Math.sin(t * 4) > -0.2 ? 1 : 0.15;

      // circulation
      const speed = 0.5 + Math.min(2.2, Math.abs(avg) * 0.7 + c.stats.vol * 0.25);
      for (let i = 0; i < nCars; i++) {
        const o = car[i], ln = lanes[o.lane];
        o.t += (o.sp * speed * dt) / 40;
        if (o.t > 1) o.t -= 1; if (o.t < 0) o.t += 1;
        const along = o.t * ((ln.ax === 'z' ? maxZ - minZ : maxX - minX));
        if (ln.ax === 'z') { cp.set(ln.f + o.side, 0.07, minZ + along); cm.compose(cp, qz, cs); }
        else { cp.set(minX + along, 0.07, ln.f + o.side); cm.compose(cp, cq, cs); }
        cars.setMatrixAt(i, cm);
      }
      cars.instanceMatrix.needsUpdate = true;

      // pluie
      rainMat.opacity = storm * 0.45;
      rain.visible = storm > 0.05;
      if (rain.visible) {
        const fall = 22 * dt;
        for (let i = 0; i < NR; i++) {
          let y = rd[i * 6 + 1] - fall;
          if (y < 0) y += 30;
          rd[i * 6 + 1] = y; rd[i * 6 + 4] = y - 0.7;
        }
        rg.attributes.position.needsUpdate = true;
      }

      // vol à hauteur de rue
      if (c.fly) {
        controls.enabled = false;
        const a = t * 0.07, Rr = ext * 0.55 + 4;
        camera.position.set(Math.cos(a) * Rr, 2.6 + Math.sin(t * 0.3) * 0.5, Math.sin(a) * Rr);
        camera.lookAt(Math.cos(a + 0.7) * Rr * 0.3, 3.5, Math.sin(a + 0.7) * Rr * 0.3);
      } else controls.enabled = true;
    },
    onMove: (x: number, y: number, rect: DOMRect) => {
      if (ctl.current.fly) return;
      hover = find(x, y);
      U.uHover.value = hover;
      if (hover < 0) { setTip(null); el.style.cursor = 'grab'; return; }
      el.style.cursor = 'pointer';
      const b = city.buildings[hover];
      const v = volBySymbol[b.symbol] ?? 0;
      setTip({
        x: ((x + 1) / 2) * rect.width, y: ((1 - y) / 2) * rect.height,
        html: (<><strong>{b.symbol}</strong> · {b.name}<br />{b.sector} · {STYLE_LABEL[styleOf(b.sector)]}<br />
          {b.last ? `${b.last.toFixed(2)} $` : '—'} · {b.changePct != null ? `${b.changePct >= 0 ? '+' : ''}${b.changePct.toFixed(2)} %` : '—'}<br />
          ≈ {Math.round(b.h * 6.5)} étages · {v ? `${(v / 1e6).toFixed(v > 1e8 ? 0 : 1)} M$ échangés` : 'volume n.d.'}<br /><em>Clic : ouvrir le graphique</em></>),
      });
    },
    onClick: () => { if (hover >= 0) onOpen(city.buildings[hover].symbol); },
    onLeave: () => { hover = -1; U.uHover.value = -1; },
    dispose: () => { composer?.dispose?.(); },
  };
}

/* ---------- son génératif ---------- */
const PENTA = [0, 2, 4, 7, 9];
export class CityAudio {
  ac: AudioContext | null = null;
  master: GainNode | null = null;
  drone: OscillatorNode[] = [];
  filt: BiquadFilterNode | null = null;
  rainGain: GainNode | null = null;
  timer: any = null;
  getState: () => { avg: number; vol: number; picks: { w: number; ch: number }[] };

  constructor(getState: () => any) { this.getState = getState; }

  start() {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return false;
    const ac = (this.ac = new AC());
    const master = (this.master = ac.createGain());
    master.gain.value = 0; master.connect(ac.destination);
    master.gain.linearRampToValueAtTime(0.5, ac.currentTime + 2);

    const filt = (this.filt = ac.createBiquadFilter());
    filt.type = 'lowpass'; filt.frequency.value = 400; filt.Q.value = 3; filt.connect(master);
    [1, 1.5, 2.002].forEach((m, k) => {
      const o = ac.createOscillator(); o.type = k === 1 ? 'triangle' : 'sawtooth'; o.frequency.value = 55 * m;
      const g = ac.createGain(); g.gain.value = k === 1 ? 0.05 : 0.04; o.connect(g); g.connect(filt); o.start(); this.drone.push(o);
    });
    // bruit : pluie + souffle de ville
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mk = (type: BiquadFilterType, f: number, gain: number) => {
      const s = ac.createBufferSource(); s.buffer = buf; s.loop = true;
      const bf = ac.createBiquadFilter(); bf.type = type; bf.frequency.value = f;
      const g = ac.createGain(); g.gain.value = gain; s.connect(bf); bf.connect(g); g.connect(master); s.start(); return g;
    };
    this.rainGain = mk('highpass', 2200, 0);
    mk('lowpass', 260, 0.05);

    this.timer = setInterval(() => this.step(), 260);
    return true;
  }

  step() {
    const ac = this.ac; if (!ac || !this.master) return;
    const s = this.getState();
    const now = ac.currentTime;
    // accord : majeur si le marché monte, mineur s'il baisse
    const root = 55 * (s.avg < -0.3 ? 0.89 : 1);
    const third = s.avg < 0 ? 1.1892 : 1.2599;
    this.drone[0].frequency.setTargetAtTime(root, now, 1.5);
    this.drone[1].frequency.setTargetAtTime(root * 1.5, now, 1.5);
    this.drone[2].frequency.setTargetAtTime(root * 2 * third, now, 1.5);
    this.filt!.frequency.setTargetAtTime(260 + Math.min(1400, s.vol * 500 + Math.max(0, s.avg) * 300), now, 0.8);
    this.rainGain!.gain.setTargetAtTime(Math.max(0, Math.min(0.12, (-s.avg - 0.25) * 0.12)), now, 1);
    // notes : une action tirée au hasard (plus de volume = plus de chances), hauteur = variation
    if (!s.picks.length) return;
    const total = s.picks.reduce((a, p) => a + p.w, 0) || 1;
    const n = 1 + Math.floor(Math.min(3, s.vol * 0.6 + 0.5));
    for (let k = 0; k < n; k++) {
      let r = Math.random() * total, pick = s.picks[0];
      for (const p of s.picks) { r -= p.w; if (r <= 0) { pick = p; break; } }
      const deg = Math.max(0, Math.min(9, Math.round(5 + pick.ch * 1.4)));
      const semi = PENTA[deg % 5] + 12 * Math.floor(deg / 5);
      const f = 220 * Math.pow(2, semi / 12) * (s.avg < -0.3 ? 0.9 : 1);
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ac.createGain(); const t0 = now + Math.random() * 0.2;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.08, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.9);
      const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (pan) { pan.pan.value = Math.random() * 2 - 1; o.connect(g); g.connect(pan); pan.connect(this.master!); } else { o.connect(g); g.connect(this.master!); }
      o.start(t0); o.stop(t0 + 1);
    }
  }

  stop() {
    clearInterval(this.timer);
    try { this.master?.gain.linearRampToValueAtTime(0, (this.ac?.currentTime ?? 0) + 0.4); } catch {}
    const ac = this.ac; this.ac = null;
    setTimeout(() => { try { ac?.close(); } catch {} }, 500);
  }
}