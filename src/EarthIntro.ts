// @ts-nocheck
/* Terre 3D de l'intro (chargée à la demande, le chargement du site ne l'attend jamais).
   Vraies textures satellite (NASA, via le dépôt three.js) : jour, nuit avec lumières des villes, relief, océans brillants, nuages.
   Si les textures ne se chargent pas dans les 12 s, on garde le globe en points de l'intro d'origine. */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const T = 'planets/';
const HD = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/';
const HD2 = 'https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/planets/';
const SOURCES: Record<'day' | 'night' | 'clouds' | 'pack' | 'normal' | 'spec', string[]> = {
  pack: [HD + 'earth_bump_roughness_clouds_4096.jpg', HD2 + 'earth_bump_roughness_clouds_4096.jpg'],
  normal: [HD + 'earth_normal_2048.jpg', HD2 + 'earth_normal_2048.jpg'],
  spec: [HD + 'earth_specular_2048.jpg', HD2 + 'earth_specular_2048.jpg'],
  day: [
    HD + 'earth_day_4096.jpg',
    HD2 + 'earth_day_4096.jpg',
    'https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg',
    'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg',
    'https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_atmos_2048.jpg',
    'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/earth_atmos_2048.jpg',
  ],
  night: [
    HD + 'earth_night_4096.jpg',
    HD2 + 'earth_night_4096.jpg',
    'https://unpkg.com/three-globe/example/img/earth-night.jpg',
    'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg',
    'https://threejs.org/examples/textures/planets/earth_lights_2048.png',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_lights_2048.png',
  ],
  clouds: [
    'https://threejs.org/examples/textures/planets/earth_clouds_1024.png',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_clouds_1024.png',
    'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/earth_clouds_1024.png',
  ],
};

function loadTex(kind: keyof typeof SOURCES, loader: any, timeout = 9000): Promise<any> {
  const urls = SOURCES[kind];
  const tryAt = (i: number): Promise<any> => {
    if (i >= urls.length) return Promise.reject(new Error('texture introuvable : ' + kind));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('délai')), timeout);
      loader.load(urls[i], (t: any) => { clearTimeout(timer); resolve(t); }, undefined, () => { clearTimeout(timer); reject(new Error('échec')); });
    }).catch(() => tryAt(i + 1));
  };
  return tryAt(0);
}

const ll2v = (lon: number, lat: number, r = 1) => {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, -Math.cos(la) * Math.sin(lo) * r);
};

export async function mountEarth(
  host: HTMLElement,
  cities: { ll: [number, number] }[],
  routes: [number, number][],
  onCity: (i: number) => void,
) {
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const [day, night, clouds, pack, normalMap, spec] = await Promise.all([
    loadTex('day', loader),
    loadTex('night', loader).catch(() => null),
    loadTex('clouds', loader).catch(() => null),
    loadTex('pack', loader).catch(() => null),
    loadTex('normal', loader).catch(() => null),
    loadTex('spec', loader).catch(() => null),
  ]);
  [day, night, clouds].forEach((t) => { if (t) t.colorSpace = THREE.SRGBColorSpace; });
  [day, night, clouds, pack, normalMap, spec].forEach((t) => { if (t) t.anisotropy = 16; });

  const w = host.clientWidth || window.innerWidth, h = host.clientHeight || window.innerHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.setClearColor(0x04070d, 1);
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 100);
  const sunDir = new THREE.Vector3(-0.55, 0.38, 1.0).normalize();

  const root = new THREE.Group();
  root.position.y = 0.16;
  scene.add(root);

  // ---- planète : jour / nuit, relief, océans, nuages ombragés ----
  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: day }, uNight: { value: night ?? day }, uSpec: { value: spec ?? day }, uNorm: { value: normalMap ?? day }, uPack: { value: pack ?? day },
      uHasNight: { value: night ? 1 : 0 }, uHasSpec: { value: spec ? 1 : 0 }, uHasNorm: { value: normalMap ? 1 : 0 }, uHasPack: { value: pack ? 1 : 0 }, uSun: { value: sunDir },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform sampler2D uDay,uNight,uSpec,uNorm,uPack; uniform float uHasNight,uHasSpec,uHasNorm,uHasPack; uniform vec3 uSun; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      vec3 perturb(vec3 N, vec3 p, vec2 uv, vec3 m){
        vec3 q0=dFdx(p), q1=dFdy(p); vec2 s0=dFdx(uv), s1=dFdy(uv);
        vec3 q1p=cross(q1,N), q0p=cross(N,q0);
        vec3 T=q1p*s0.x+q0p*s1.x, B=q1p*s0.y+q0p*s1.y;
        float det=max(dot(T,T),dot(B,B)); float sc=det==0.?0.:inversesqrt(det);
        return normalize(T*(m.x*sc)+B*(m.y*sc)+N*m.z);
      }
      void main(){
        vec3 n0=normalize(vN); vec3 v=normalize(cameraPosition-vW);
        vec3 n=n0;
        if(uHasNorm>0.5){ vec3 m=texture2D(uNorm,vUv).xyz*2.-1.; m.xy*=1.15; n=perturb(n0,vW,vUv,normalize(m)); }
        float ndl0=dot(n0,uSun);
        float ndl=dot(n,uSun);
        float k=smoothstep(-0.10,0.18,ndl0);
        vec3 d=texture2D(uDay,vUv).rgb;
        float sp= uHasSpec>0.5 ? texture2D(uSpec,vUv).r : clamp((d.b-d.r)*3.2,0.,1.);
        // ombre portée des nuages sur le sol
        float cl = uHasPack>0.5 ? texture2D(uPack,vUv+vec2(-0.0016,0.0008)).b : 0.;
        float shadow = 1.-0.38*cl;
        // éclairage : diffus doux + léger éclat de relief
        float diff=max(ndl,0.);
        vec3 lit=d*(0.16+1.22*diff)*shadow;
        // les océans foncent légèrement, les terres gardent leur contraste
        lit=mix(lit, lit*vec3(0.82,0.92,1.0), sp*0.6);
        // nuit : lumières des villes, masquées par les nuages
        vec3 nt=texture2D(uNight,vUv).rgb;
        float ccover = uHasPack>0.5 ? texture2D(uPack,vUv).b : 0.;
        vec3 dark=d*0.035+nt*vec3(1.,.74,.40)*2.1*uHasNight*(1.-0.75*ccover);
        vec3 col=mix(dark,lit,k);
        // reflet du soleil sur les océans
        vec3 h=normalize(uSun+v);
        float glint=pow(max(dot(n0,h),0.),90.)*sp;
        col+=vec3(1.,.93,.80)*glint*1.4*k;
        col+=vec3(.55,.75,1.)*pow(max(dot(n0,h),0.),14.)*sp*0.10*k;
        // crépuscule orangé
        float tw=smoothstep(-0.14,0.08,ndl0)*(1.-smoothstep(0.08,0.32,ndl0)); col+=vec3(1.,.42,.16)*tw*0.30;
        // diffusion atmosphérique au limbe
        float fr=pow(1.-max(dot(n0,v),0.),3.2);
        col+=vec3(.28,.52,1.)*fr*0.75*(0.25+0.75*k);
        gl_FragColor=vec4(col,1.);
#include <colorspace_fragment>
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), earthMat);
  root.add(earth);

  // ---- nuages (canal bleu de la texture 4K si disponible, sinon texture classique) ----
  let cloudMesh: any = null;
  if (pack || clouds) {
    cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.010, 128, 96),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uC: { value: pack ?? clouds }, uPk: { value: pack ? 1 : 0 }, uSun: { value: sunDir } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vW; void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }',
        fragmentShader: `uniform sampler2D uC; uniform float uPk; uniform vec3 uSun; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
          void main(){
            vec4 c=texture2D(uC,vUv);
            float a = uPk>0.5 ? smoothstep(0.08,0.85,c.b) : max(c.a,c.r);
            vec3 n=normalize(vN); float nd=dot(n,uSun);
            float l=smoothstep(-0.12,0.30,nd);
            vec3 v=normalize(cameraPosition-vW);
            float rim=pow(1.-max(dot(n,v),0.),2.5);
            a=clamp(a*0.92,0.,1.)*(0.10+0.90*l);
            vec3 base=vec3(0.94,0.96,1.0)*(0.10+0.95*max(nd,0.))+vec3(1.,.55,.30)*0.12*(1.-l)*l*4.;
            gl_FragColor=vec4(base+rim*0.08,a);
#include <colorspace_fragment>
          }`,
      }),
    );
    root.add(cloudMesh);
  }

  // ---- atmosphère (halo bleu à la périphérie) ----
  const atmos = new THREE.Mesh(
    new THREE.SphereGeometry(1.09, 96, 72),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uSun: { value: sunDir } },
      vertexShader: 'varying vec3 vN; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }',
      fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vW;
        void main(){ vec3 v=normalize(cameraPosition-vW); float d=clamp(abs(dot(vN,v))/0.42,0.,1.); float i=pow(d,2.2)*1.35; float l=0.30+0.70*smoothstep(-0.45,0.55,dot(vN,uSun)); float tw=smoothstep(-0.2,0.25,dot(vN,uSun))*(1.-smoothstep(0.25,0.6,dot(vN,uSun)));
          vec3 c=mix(vec3(.22,.50,1.),vec3(.45,.75,1.),i)+vec3(1.,.45,.15)*tw*0.5;
          gl_FragColor=vec4(c*i*l,i*l);
#include <colorspace_fragment>
 }`,
    }),
  );
  scene.add(atmos);
  atmos.position.copy(root.position);

  // ---- espace : étoiles colorées qui scintillent + voie lactée + étoiles filantes ----
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uPx: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute float aS; attribute float aP; attribute vec3 aC; varying vec3 vC; varying float vA; uniform float uT; uniform float uPx;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
        float tw=0.72+0.28*sin(uT*(0.7+aP*2.2)+aP*40.); vC=aC; vA=tw; gl_PointSize=aS*uPx*(60./-mv.z)*(0.85+0.3*tw); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q); float core=smoothstep(.5,0.,d); float g=pow(core,2.6); gl_FragColor=vec4(vC*(g*1.5+core*0.2)*vA,g*vA+core*0.15); }`,
  });
  const mkStars = (n: number, rmin: number, rmax: number, pick: (i: number) => { v: THREE.Vector3; c: THREE.Color; s: number }) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) { const o = pick(i); const r = rmin + Math.random() * (rmax - rmin); pos.set([o.v.x * r, o.v.y * r, o.v.z * r], i * 3); col.set([o.c.r, o.c.g, o.c.b], i * 3); sz[i] = o.s; ph[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(col, 3)); g.setAttribute('aS', new THREE.BufferAttribute(sz, 1)); g.setAttribute('aP', new THREE.BufferAttribute(ph, 1));
    const pts = new THREE.Points(g, starMat); pts.frustumCulled = false; scene.add(pts); return pts;
  };
  const randDir = () => { const a = Math.random() * Math.PI * 2, b = Math.acos(1 - 2 * Math.random()); return new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); };
  const starTints = [0x9bb0ff, 0xcad7ff, 0xf8f7ff, 0xfff4e8, 0xffd9a8, 0xffb98a];
  const starsA = mkStars(5200, 40, 75, () => ({ v: randDir(), c: new THREE.Color(starTints[Math.floor(Math.random() ** 1.4 * starTints.length)]), s: Math.random() < 0.04 ? 3.2 + Math.random() * 2.4 : 0.9 + Math.random() * 1.5 }));
  // voie lactée : bande dense inclinée, teintes bleu-violet et or
  const mwN = new THREE.Vector3(0.35, 0.82, -0.45).normalize();
  const mwU = new THREE.Vector3().crossVectors(mwN, new THREE.Vector3(0, 0, 1)).normalize(), mwV = new THREE.Vector3().crossVectors(mwN, mwU);
  const milky = mkStars(7000, 55, 80, () => {
    const a = Math.random() * Math.PI * 2, g = (Math.random() + Math.random() + Math.random() - 1.5) * 0.22;
    const v = mwU.clone().multiplyScalar(Math.cos(a)).add(mwV.clone().multiplyScalar(Math.sin(a))).add(mwN.clone().multiplyScalar(g)).normalize();
    const warm = Math.random() < 0.35; const c = new THREE.Color(warm ? 0xffc79a : Math.random() < 0.5 ? 0x7f8dff : 0xb59bff).multiplyScalar(0.38 + Math.random() * 0.3);
    return { v, c, s: 0.7 + Math.random() * 1.6 };
  });
  // nébuleuses : grands halos diffus derrière la planète
  const nebTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const nebs = [[0x3a2a8c, -22, 12, -60, 38], [0x0f4c81, 26, -8, -65, 44], [0x7a2a6a, 8, 22, -70, 30], [0x143a63, -30, -18, -62, 34]].map(([col, x, y, z, sc]: any) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebTex, color: col, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(x, y, z); sp.scale.setScalar(sc); scene.add(sp); return sp;
  });
  // étoiles filantes
  const shoot = Array.from({ length: 3 }, () => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    l.frustumCulled = false; scene.add(l); return { l, t: -Math.random() * 8, d: new THREE.Vector3(), p: new THREE.Vector3() };
  });

  // ---- places financières + arcs ----
  const cv = cities.map((c) => ll2v(c.ll[0], c.ll[1], 1.004));
  const markGeo = new THREE.SphereGeometry(0.011, 12, 12);
  const marks = cv.map((p) => { const m = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); m.position.copy(p); root.add(m); return m; });
  const halos = cv.map((p) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.019, 32), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.copy(p.clone().multiplyScalar(1.001)); m.lookAt(p.clone().multiplyScalar(2)); root.add(m); return m;
  });
  const PAL = [0xffc857, 0x4cc9f0, 0xf72585, 0x72efdd, 0xb388ff, 0xff9f43];
  const TRAIL = 14;
  const arcs = routes.map(([a, b], idx) => {
    const p0 = cv[a].clone().normalize(), p1 = cv[b].clone().normalize();
    const ang = p0.angleTo(p1);
    const mid = p0.clone().add(p1).normalize().multiplyScalar(1 + 0.30 * ang);
    const curve = new THREE.QuadraticBezierCurve3(p0.clone().multiplyScalar(1.004), mid, p1.clone().multiplyScalar(1.004));
    const col = new THREE.Color(PAL[idx % PAL.length]);
    const pts = curve.getPoints(96);
    const cols = new Float32Array(pts.length * 3);
    pts.forEach((_, i) => { const f = Math.sin((i / (pts.length - 1)) * Math.PI); const k = 0.12 + 0.55 * f; cols.set([col.r * k, col.g * k, col.b * k], i * 3); });
    const g = new THREE.BufferGeometry().setFromPoints(pts); g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    root.add(new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    return { curve, t: Math.random(), sp: 0.10 + Math.random() * 0.12, col };
  });
  // comètes : une tête brillante suivie d'une traînée qui s'estompe
  const NP = arcs.length * TRAIL;
  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP * 3), 3));
  const pcol = new Float32Array(NP * 3);
  arcs.forEach((a, i) => { for (let j = 0; j < TRAIL; j++) { const f = Math.pow(1 - j / TRAIL, 1.8); pcol.set([Math.min(1, a.col.r * 0.6 + 0.5) * f, Math.min(1, a.col.g * 0.6 + 0.5) * f, Math.min(1, a.col.b * 0.6 + 0.5) * f], (i * TRAIL + j) * 3); } });
  pulseGeo.setAttribute('color', new THREE.BufferAttribute(pcol, 3));
  const pulses = new THREE.Points(pulseGeo, new THREE.PointsMaterial({ vertexColors: true, size: 0.034, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pulses.frustumCulled = false;
  root.add(pulses);
  // teinte des villes selon leur première route
  marks.forEach((m, i) => { const r = routes.findIndex(([x, y]) => x === i || y === i); if (r >= 0) { m.material.color.setHex(PAL[r % PAL.length]); halos[i].material.color.setHex(PAL[r % PAL.length]); } });

  // ---- halo lumineux ----
  let composer: any = null;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.55, 0.82));
    composer.addPass(new OutputPass());
  } catch { composer = null; }

  const resize = () => {
    const nw = host.clientWidth, nh = host.clientHeight;
    if (!nw || !nh) return;
    renderer.setSize(nw, nh); camera.aspect = nw / nh; camera.fov = nw / nh < 0.8 ? 52 : 38; camera.updateProjectionMatrix(); composer?.setSize(nw, nh);
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const t0 = performance.now();
  let raf = 0, last = t0, lastCity = 0, hidden = false;
  const onVis = () => { hidden = document.hidden; };
  document.addEventListener('visibilitychange', onVis);
  root.rotation.y = -Math.PI / 2 + 0.35; // Atlantique vers la caméra

  const tmp = new THREE.Vector3();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const t = (now - t0) / 1000;
    root.rotation.y += dt * 0.07;
    if (cloudMesh) cloudMesh.rotation.y += dt * 0.012;
    // approche de la caméra au démarrage
    const e = 1 - Math.pow(1 - Math.min(1, t / 6), 3);
    camera.position.set(0, 0.3 - 0.18 * e, 6.0 - 2.9 * e);
    camera.lookAt(0, 0.14, 0);
    // pulsations
    halos.forEach((m, i) => { const s = 1 + ((t * 0.9 + i * 0.37) % 1) * 2.2; m.scale.setScalar(s); m.material.opacity = 0.8 * (1 - ((t * 0.9 + i * 0.37) % 1)); });
    const arr = pulseGeo.attributes.position.array as Float32Array;
    arcs.forEach((a, i) => { a.t = (a.t + dt * a.sp) % 1; for (let j = 0; j < TRAIL; j++) { const tt = (a.t - j * 0.006 + 1) % 1; a.curve.getPoint(tt, tmp); const o = (i * TRAIL + j) * 3; arr[o] = tmp.x; arr[o + 1] = tmp.y; arr[o + 2] = tmp.z; } });
    pulseGeo.attributes.position.needsUpdate = true;
    starMat.uniforms.uT.value = t;
    starsA.rotation.y = t * 0.002; milky.rotation.y = t * 0.0015;
    shoot.forEach((s) => {
      s.t += dt;
      if (s.t < 0) { s.l.material.opacity = 0; return; }
      if (s.t === dt || s.d.lengthSq() === 0 || s.t > 1.1) {
        if (s.t > 1.1 || s.d.lengthSq() === 0) { s.t = -(3 + Math.random() * 7); s.d.set((Math.random() - 0.5) * 2, -0.3 - Math.random() * 0.4, 0).normalize().multiplyScalar(26); s.p.set((Math.random() - 0.5) * 40, 6 + Math.random() * 12, -45 - Math.random() * 15); s.l.material.opacity = 0; return; }
      }
      const k = s.t / 1.1, hd = s.p.clone().addScaledVector(s.d, k), tl = hd.clone().addScaledVector(s.d, -0.18);
      const pos = s.l.geometry.attributes.position; pos.setXYZ(0, hd.x, hd.y, hd.z); pos.setXYZ(1, tl.x, tl.y, tl.z); pos.needsUpdate = true;
      s.l.material.opacity = Math.sin(Math.min(1, k) * Math.PI) * 0.9;
    });
    if (now - lastCity > 650) {
      lastCity = now;
      let best = 0, bz = -9;
      cv.forEach((v, i) => { tmp.copy(v).applyMatrix4(root.matrixWorld); if (tmp.z > bz) { bz = tmp.z; best = i; } });
      onCity(best);
    }
    if (composer) composer.render(); else renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
    scene.traverse((o: any) => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : [m]).forEach((x: any) => x?.dispose?.()); });
    [day, night, clouds, pack, normalMap, spec].forEach((t) => t?.dispose?.());
    composer?.dispose?.(); renderer.dispose();
    if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
  };
}