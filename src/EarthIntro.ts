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
const SOURCES: Record<'day' | 'night' | 'clouds', string[]> = {
  day: [
    'https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg',
    'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg',
    'https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_atmos_2048.jpg',
    'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/earth_atmos_2048.jpg',
  ],
  night: [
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

function loadTex(kind: 'day' | 'night' | 'clouds', loader: any, timeout = 9000): Promise<any> {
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
  const [day, night, clouds] = await Promise.all([
    loadTex('day', loader),
    loadTex('night', loader).catch(() => null),
    loadTex('clouds', loader).catch(() => null),
  ]);
  const spec = null; // les océans sont détectés par leur couleur dans le shader
  [day, night, clouds].forEach((t) => { if (t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; } });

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

  // ---- planète : jour / nuit / océans brillants ----
  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: day }, uNight: { value: night ?? day }, uSpec: { value: spec ?? day },
      uHasNight: { value: night ? 1 : 0 }, uHasSpec: { value: spec ? 1 : 0 }, uSun: { value: sunDir },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform sampler2D uDay,uNight,uSpec; uniform float uHasNight,uHasSpec; uniform vec3 uSun; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 n=normalize(vN); vec3 v=normalize(cameraPosition-vW);
        float ndl=dot(n,uSun);
        float k=smoothstep(-0.12,0.22,ndl);
        vec3 d=texture2D(uDay,vUv).rgb;
        vec3 nt=texture2D(uNight,vUv).rgb;
        float sp=clamp((d.b-d.r)*3.2,0.,1.);
        vec3 lit=d*(0.22+1.18*max(ndl,0.));
        vec3 dark=d*0.05+nt*vec3(1.,.78,.45)*1.7*uHasNight;
        vec3 col=mix(dark,lit,k);
        vec3 r=reflect(-uSun,n);
        col+=vec3(.9,.95,1.)*pow(max(dot(r,v),0.),55.)*sp*0.7*k;
        float tw=smoothstep(-0.12,0.1,ndl)*(1.-smoothstep(0.1,0.35,ndl)); col+=vec3(1.,.45,.2)*tw*0.22;
        float fr=pow(1.-max(dot(n,v),0.),3.);
        col+=vec3(.25,.5,1.)*fr*0.55*(0.35+0.65*k);
        gl_FragColor=vec4(col,1.);
#include <colorspace_fragment>

      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), earthMat);
  root.add(earth);

  // ---- nuages ----
  let cloudMesh: any = null;
  if (clouds) {
    cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.012, 96, 72),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uC: { value: clouds }, uSun: { value: sunDir } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D uC; uniform vec3 uSun; varying vec2 vUv; varying vec3 vN;
          void main(){ vec4 c=texture2D(uC,vUv); float a=max(c.a,c.r)*0.85; float l=smoothstep(-0.1,0.3,dot(normalize(vN),uSun)); a*=0.15+0.85*l;
            gl_FragColor=vec4(vec3(1.)*(0.12+0.9*l),a);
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
        void main(){ vec3 v=normalize(cameraPosition-vW); float d=clamp(abs(dot(vN,v))/0.42,0.,1.); float i=pow(d,1.8)*1.15; float l=0.35+0.65*smoothstep(-0.4,0.5,dot(vN,uSun));
          gl_FragColor=vec4(vec3(.25,.55,1.)*i*l,i*l);
#include <colorspace_fragment>
 }`,
    }),
  );
  scene.add(atmos);
  atmos.position.copy(root.position);

  // ---- étoiles ----
  const SN = 1800, sp = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) { const r = 30 + Math.random() * 40, a = Math.random() * Math.PI * 2, b = Math.acos(1 - 2 * Math.random()); sp.set([r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a)], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.09, sizeAttenuation: true, transparent: true, opacity: 0.8, depthWrite: false })));

  // ---- places financières + arcs ----
  const cv = cities.map((c) => ll2v(c.ll[0], c.ll[1], 1.004));
  const markGeo = new THREE.SphereGeometry(0.011, 12, 12);
  const marks = cv.map((p) => { const m = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); m.position.copy(p); root.add(m); return m; });
  const halos = cv.map((p) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.019, 32), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.copy(p.clone().multiplyScalar(1.001)); m.lookAt(p.clone().multiplyScalar(2)); root.add(m); return m;
  });
  const arcs = routes.map(([a, b]) => {
    const p0 = cv[a].clone().normalize(), p1 = cv[b].clone().normalize();
    const ang = p0.angleTo(p1);
    const mid = p0.clone().add(p1).normalize().multiplyScalar(1 + 0.28 * ang);
    const curve = new THREE.QuadraticBezierCurve3(p0.clone().multiplyScalar(1.004), mid, p1.clone().multiplyScalar(1.004));
    const pts = curve.getPoints(64);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xe6c07a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    root.add(line);
    return { curve, t: Math.random(), sp: 0.12 + Math.random() * 0.12 };
  });
  const pulseGeo = new THREE.BufferGeometry(); pulseGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arcs.length * 3), 3));
  const pulses = new THREE.Points(pulseGeo, new THREE.PointsMaterial({ color: 0xfff1c9, size: 0.03, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  root.add(pulses);

  // ---- halo lumineux ----
  let composer: any = null;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.6, 0.78));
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
    arcs.forEach((a, i) => { a.t = (a.t + dt * a.sp) % 1; a.curve.getPoint(a.t, tmp); arr[i * 3] = tmp.x; arr[i * 3 + 1] = tmp.y; arr[i * 3 + 2] = tmp.z; });
    pulseGeo.attributes.position.needsUpdate = true;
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
    [day, night, clouds].forEach((t) => t?.dispose?.());
    composer?.dispose?.(); renderer.dispose();
    if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
  };
}