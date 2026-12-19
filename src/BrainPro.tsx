// @ts-nocheck
/* Cerveau de Warren Pro : deux hémisphères de neurones lumineux, synapses, impulsions qui voyagent,
   noyaux dorés (stratégies en bibliothèque), halo (bloom) et respiration.
   Les NOMBRES sont ceux de Warren ; le placement des neurones est artistique (écrit à l'écran). */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mulberry32 } from './Lab3DMath';

const ZONES = [0x4aa3ff, 0x2fe0a5, 0xffc857, 0xc084fc, 0xff6b9a, 0x7de3ff]; // prix, volume, volatilité, actualités, macro, risque

const POINT_VS = `attribute float aSize; attribute float aPh; attribute vec3 aCol; varying vec3 vC; varying float vA;
uniform float uTime; uniform float uPx;
void main(){ vC=aCol; vA=0.65+0.35*sin(uTime*1.6+aPh*6.28);
  vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=aSize*uPx*(60./-mv.z)*(0.85+0.3*sin(uTime*2.+aPh*9.));
  gl_Position=projectionMatrix*mv; }`;
const POINT_FS = `varying vec3 vC; varying float vA;
void main(){ vec2 p=gl_PointCoord-.5; float d=length(p); if(d>.5) discard;
  float core=smoothstep(.5,.0,d); float a=pow(core,2.2)*vA;
  gl_FragColor=vec4(vC*(0.6+1.4*core*core),a); }`;

export function buildBrain3D(ctx: any, params: { conditions: number; library: number; activity: number; positions: any[] }) {
  const { scene, camera, renderer, el, low } = ctx;
  const rnd = mulberry32(1234 + params.conditions * 7 + params.library);
  scene.fog = null;
  const root = new THREE.Group();
  scene.add(root);

  // ---- neurones : deux hémisphères à surface plissée ----
  const N = Math.max(220, Math.min(low ? 380 : 900, Math.round(params.conditions * 4.5)));
  const pos: number[][] = [];
  const zone: number[] = [];
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 1 : -1;
    const th = Math.acos(1 - 2 * rnd());
    const ph = rnd() * Math.PI * 2;
    const fold = 1 + 0.09 * Math.sin(6 * th + 2 * ph) * Math.sin(5 * ph) + 0.05 * Math.sin(11 * ph + th * 3);
    const inner = rnd() < 0.78 ? 0.9 + rnd() * 0.12 : 0.35 + rnd() * 0.5; // surtout le cortex, un peu de matière interne
    const rx = 8.2, ry = 9.4, rz = 12.5;
    let x = Math.sin(th) * Math.cos(ph) * rx * fold * inner;
    const y = Math.cos(th) * ry * fold * inner * (Math.cos(th) < -0.4 ? 0.75 : 1);
    const z = Math.sin(th) * Math.sin(ph) * rz * fold * inner;
    x = side * (Math.abs(x) * 0.9 + 1.1); // fissure centrale
    pos.push([x, y, z]);
    zone.push(Math.min(5, Math.max(0, Math.floor(((z / rz + 1) / 2) * 6))));
  }

  const cols = new Float32Array(N * 3), sizes = new Float32Array(N), phs = new Float32Array(N), pp = new Float32Array(N * 3);
  const c = new THREE.Color();
  pos.forEach((p, i) => {
    pp.set(p, i * 3);
    c.setHex(ZONES[zone[i]]);
    cols.set([c.r, c.g, c.b], i * 3);
    sizes[i] = 0.5 + rnd() * 0.7;
    phs[i] = rnd();
  });
  const U = { uTime: { value: 0 }, uPx: { value: Math.min(window.devicePixelRatio || 1, 2) } };
  const mkPoints = (P: Float32Array, C: Float32Array, S: Float32Array, PH: Float32Array) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(S, 1));
    g.setAttribute('aPh', new THREE.BufferAttribute(PH, 1));
    return new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: POINT_VS, fragmentShader: POINT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  };
  root.add(mkPoints(pp, cols, sizes, phs));

  // ---- synapses : chaque neurone relié à ses voisins proches ----
  const edges: number[][] = [];
  const edgeKey = new Set<string>();
  for (let i = 0; i < N; i++) {
    const near: [number, number][] = [];
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1], dz = pos[i][2] - pos[j][2];
      near.push([dx * dx + dy * dy + dz * dz, j]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const k = 2 + (rnd() < 0.4 ? 1 : 0);
    for (let m = 0; m < k; m++) {
      const j = near[m][1];
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (!edgeKey.has(key)) { edgeKey.add(key); edges.push([i, j]); }
    }
    if (rnd() < 0.05) { const j = Math.floor(rnd() * N); edges.push([i, j]); } // quelques liaisons longues
  }
  const lv: number[] = [], lc: number[] = [];
  edges.forEach(([i, j]) => {
    lv.push(...pos[i], ...pos[j]);
    const a = new THREE.Color(ZONES[zone[i]]), b = new THREE.Color(ZONES[zone[j]]);
    lc.push(a.r * 0.5, a.g * 0.5, a.b * 0.5, b.r * 0.5, b.g * 0.5, b.b * 0.5);
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lv, 3));
  lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  root.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })));

  // ---- noyaux dorés : stratégies de la bibliothèque, au cœur du cerveau ----
  const H = Math.max(0, Math.min(60, Math.round(params.library)));
  const hubPos: number[][] = [];
  if (H) {
    const hp = new Float32Array(H * 3), hc = new Float32Array(H * 3), hs = new Float32Array(H), hh = new Float32Array(H);
    const hl: number[] = [];
    for (let h = 0; h < H; h++) {
      const a = rnd() * Math.PI * 2, r = 1.5 + rnd() * 4.2, y = (rnd() - 0.5) * 6;
      const p = [Math.cos(a) * r * 0.7, y, Math.sin(a) * r * 1.4];
      hubPos.push(p); hp.set(p, h * 3); hc.set([1, 0.8, 0.35], h * 3); hs[h] = 2.1 + rnd() * 0.9; hh[h] = rnd();
      for (let m = 0; m < 3; m++) { const j = Math.floor(rnd() * N); hl.push(...p, ...pos[j]); }
    }
    root.add(mkPoints(hp, hc, hs, hh));
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hl, 3));
    root.add(new THREE.LineSegments(hg, new THREE.LineBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  // ---- impulsions : de petites lumières qui parcourent les synapses ----
  const M = low ? 50 : 170;
  const pulse = Array.from({ length: M }, () => ({ e: Math.floor(rnd() * edges.length), t: rnd(), sp: 0.4 + rnd() * 0.9 }));
  const pPos = new Float32Array(M * 3), pCol = new Float32Array(M * 3), pSz = new Float32Array(M).fill(1.6), pPh = new Float32Array(M);
  pulse.forEach((p, i) => { const cc = new THREE.Color(ZONES[zone[edges[p.e][0]]]).lerp(new THREE.Color(0xffffff), 0.55); pCol.set([cc.r, cc.g, cc.b], i * 3); pPh[i] = rnd(); });
  const pulses = mkPoints(pPos, pCol, pSz, pPh);
  root.add(pulses);

  // ---- positions ouvertes : satellites qui orbitent ----
  const sats: any[] = [];
  (params.positions ?? []).slice(0, 10).forEach((p: any, i: number) => {
    const col = p.side === 'short' || p.dir < 0 ? 0xff6b81 : 0x38f0a8;
    const arr = new Float32Array([0, 0, 0]);
    const pt = mkPoints(arr, new Float32Array(new THREE.Color(col).toArray()), new Float32Array([3.2]), new Float32Array([rnd()]));
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const g = cv.getContext('2d')!; g.font = '600 34px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(p.symbol ?? ''), 128, 32);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    sp.scale.set(3.2, 0.8, 1);
    const grp = new THREE.Group(); grp.add(pt, sp); sp.position.y = 1.1;
    scene.add(grp);
    sats.push({ grp, a: (i / 10) * Math.PI * 2, r: 19 + (i % 3) * 2.2, sp: 0.12 + (i % 4) * 0.03, y: (i % 5 - 2) * 2.4 });
  });

  // ---- étiquettes des six zones : pour que le cerveau soit lisible ----
  const NAMES = ['Prix', 'Volume', 'Volatilité', 'Actualités', 'Macro', 'Risque'];
  NAMES.forEach((nm, k) => {
    const z = ((k + 0.5) / 6 * 2 - 1) * 12.5;
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 96;
    const g = cv.getContext('2d')!; g.font = '700 46px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#' + ZONES[k].toString(16).padStart(6, '0'); g.fillText(nm, 192, 48);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, depthTest: false }));
    sp.scale.set(6, 1.5, 1); sp.position.set(0, 13.5, z);
    root.add(sp);
  });

  // ---- poussière d'étoiles autour ----
  const SN = low ? 300 : 900;
  const sp2 = new Float32Array(SN * 3), sc = new Float32Array(SN * 3).fill(0.55), ss = new Float32Array(SN), sph = new Float32Array(SN);
  for (let i = 0; i < SN; i++) { const r = 40 + rnd() * 60, a = rnd() * Math.PI * 2, b = Math.acos(1 - 2 * rnd()); sp2.set([r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a)], i * 3); ss[i] = 0.25 + rnd() * 0.5; sph[i] = rnd(); }
  scene.add(mkPoints(sp2, sc, ss, sph));

  // ---- halo ----
  let composer: any = null;
  if (!low) {
    try {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(el.clientWidth, el.clientHeight), 1.05, 0.7, 0.05));
      composer.addPass(new OutputPass());
    } catch { composer = null; }
  }

  const speedK = 0.6 + Math.min(1.6, params.activity);
  const a3 = new THREE.Vector3(), b3 = new THREE.Vector3();
  return {
    render: composer ? () => composer.render() : undefined,
    resize: (w: number, h: number) => composer?.setSize(w, h),
    tick: (t: number, dt: number) => {
      U.uTime.value = t;
      root.rotation.y = t * 0.05;
      const br = 1 + Math.sin(t * 0.9) * 0.012;
      root.scale.setScalar(br);
      for (let i = 0; i < M; i++) {
        const p = pulse[i];
        p.t += p.sp * speedK * dt * 0.6;
        if (p.t >= 1) {
          // l'impulsion saute vers une synapse voisine : le signal « se propage »
          const end = edges[p.e][1];
          const nexts = [];
          for (let k = 0; k < 6; k++) { const e = Math.floor(Math.random() * edges.length); if (edges[e][0] === end || edges[e][1] === end) { nexts.push(e); break; } }
          p.e = nexts.length ? nexts[0] : Math.floor(Math.random() * edges.length);
          p.t = 0;
        }
        const [i0, i1] = edges[p.e];
        a3.fromArray(pos[i0]); b3.fromArray(pos[i1]);
        pPos[i * 3] = a3.x + (b3.x - a3.x) * p.t; pPos[i * 3 + 1] = a3.y + (b3.y - a3.y) * p.t; pPos[i * 3 + 2] = a3.z + (b3.z - a3.z) * p.t;
      }
      pulses.geometry.attributes.position.needsUpdate = true;
      sats.forEach((s) => {
        s.a += s.sp * dt;
        s.grp.position.set(Math.cos(s.a) * s.r, s.y + Math.sin(t + s.a) * 0.6, Math.sin(s.a) * s.r);
      });
    },
    dispose: () => composer?.dispose?.(),
  };
}
