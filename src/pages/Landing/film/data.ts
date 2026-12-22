// Set 3: signal space, staged as a physical night landscape under the same sky as
// the dish. Frequency runs across the plain, time along the flight path, power
// rises as luminous ridges that light the ground around them. Displays stand on
// the plain like instruments in a field. The known population, the gold drifting
// trace and the candidate are synthetic illustrations. The first display shows
// real Green Bank Telescope data of HIP 35136.
import * as THREE from 'three';
import { canvas2d, type GbtPlate, type SurfaceTextures } from './shared.ts';

type Mats = Record<'frame' | 'trim', THREE.MeshStandardMaterial>;
type Point = [number, number];
interface Cell {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
interface Cut {
  ax: 0 | 1;
  th: number;
  cell: Cell;
}

/** How far each part of the set is switched on, from 0 to 1. */
export interface DataState {
  known: number;
  noise: number;
  hero: number;
  heroTube: number;
  camZ: number;
  dust: number;
  plate: number;
  forest: number;
  forestP: number;
  cand: number;
  dpr: number;
}

export const FIELD = { x0: -60, x1: 60, z0: 20, z1: -940 };
export const HERO = { z0: -470, z1: -800, xa: 4.2, xb: -2.6 };
export const PLATE_Z = -432;
export const IFOREST_Z = -790;
export const IFOREST_X = -16;
export const CAND_Z = -890;
export const MOON_DIR = new THREE.Vector3(0.62, 0.55, 0.3).normalize();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function buildWaterfall(W: number, H: number) {
  const r = rng(7);
  const data = new Uint8Array(W * H * 4);
  const carriers = Array.from({ length: 34 }, () => ({
    x: -56 + r() * 112,
    w: 0.14 + r() * 0.32,
    a: 0.45 + r() * 0.55,
    k: 0.004 + r() * 0.02,
    ph: r(),
    duty: 0.45 + r() * 0.55,
  })).filter((c) => Math.abs(c.x) > 3);
  const sweeps = Array.from({ length: 6 }, () => ({
    c: -45 + r() * 90,
    a: 4 + r() * 12,
    w: 0.012 + r() * 0.03,
    ph: r() * 6.28,
    amp: 0.5 + r() * 0.4,
    z0: -r() * 500,
    len: 140 + r() * 260,
  }));
  const pulsars = [{ z0: -60, P: 58, D: 26000, amp: 0.55, end: -380 }];
  const bursts = [-150, -318];
  for (let j = 0; j < H; j++) {
    const z = FIELD.z0 + (FIELD.z1 - FIELD.z0) * (j / (H - 1));
    for (let i = 0; i < W; i++) {
      const x = FIELD.x0 + (FIELD.x1 - FIELD.x0) * (i / (W - 1));
      let k = 0;
      for (const c of carriers) {
        const dx = (x - c.x) / c.w;
        if (dx * dx > 30) continue;
        const on = (((z * c.k + c.ph) % 1) + 1) % 1 < c.duty ? 1 : 0.08;
        k += c.a * Math.exp(-dx * dx) * on;
      }
      for (const s of sweeps) {
        if (z > s.z0 || z < s.z0 - s.len) continue;
        const xc = s.c + s.a * Math.sin(z * s.w + s.ph);
        const dx = (x - xc) / 0.45;
        if (dx * dx < 30)
          k += s.amp * Math.exp(-dx * dx) * Math.sin((Math.PI * (s.z0 - z)) / s.len);
      }
      for (const p of pulsars) {
        if (z > p.z0 || z < p.end) continue;
        // dispersed pulse: arrival delayed at low frequency, ~1/f^2
        const f = x + 75; // pseudo frequency, > 0
        const delay = p.D * (1 / (f * f) - 1 / (135 * 135));
        const ph = ((((p.z0 - z - delay) / p.P) % 1) + 1) % 1;
        const d = Math.min(ph, 1 - ph) * p.P;
        k += p.amp * Math.exp(-d * d * 1.6) * 0.8;
      }
      for (const bz of bursts) {
        const d = (z - bz) / 0.7;
        if (d * d < 20) k += 0.3 * Math.exp(-d * d) * (0.6 + 0.4 * Math.sin(x * 0.7));
      }
      // noise floor: chi-square like speckle
      const n1 = r(),
        n2 = r();
      const noise = Math.min(1, (n1 * n1 + n2 * n2) * 0.55);
      // hero drift trace
      let hero = 0;
      if (z <= HERO.z0 && z >= HERO.z1) {
        const t = (HERO.z0 - z) / (HERO.z0 - HERO.z1);
        const xc = HERO.xa + (HERO.xb - HERO.xa) * t;
        const dx = (x - xc) / 0.32;
        hero = Math.exp(-dx * dx) * Math.min(1, Math.sin(Math.PI * t) * 3);
      }
      const o = (j * W + i) * 4;
      data[o] = Math.min(255, k * 255);
      data[o + 1] = noise * 255;
      data[o + 2] = Math.min(255, hero * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function frameLines(w: number, h: number, ticks: number) {
  const pts: number[] = [];
  const hw = w / 2,
    hh = h / 2;
  const seg = (a: Point, b: Point) => pts.push(a[0], a[1], 0, b[0], b[1], 0);
  seg([-hw, -hh], [hw, -hh]);
  seg([hw, -hh], [hw, hh]);
  seg([hw, hh], [-hw, hh]);
  seg([-hw, hh], [-hw, -hh]);
  for (let i = 0; ticks > 0 && i <= ticks; i++) {
    const x = -hw + (w * i) / ticks;
    seg([x, -hh], [x, -hh - 0.45]);
  }
  for (let i = 0; ticks > 0 && i <= 4; i++) {
    const y = -hh + (h * i) / 4;
    seg([-hw, y], [-hw - 0.45, y]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
  return g;
}

function buildHero() {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    const z = HERO.z0 + (HERO.z1 - HERO.z0) * t;
    const x = HERO.xa + (HERO.xb - HERO.xa) * t;
    pts.push(new THREE.Vector3(x, 0.95 + 0.15 * Math.sin(t * 9), z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const mk = (radius: number, glow: number) =>
    new THREE.Mesh(
      new THREE.TubeGeometry(curve, 400, radius, 12),
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uAmp: { value: 0 }, uGlow: { value: glow } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform float uTime,uAmp,uGlow; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ float f = abs(dot(normalize(vN), vV));
          float body = uGlow > 0.5 ? pow(f, 3.0)*0.12 : 0.45 + 0.35*f;
          float pulse = exp(-pow((fract(vUv.x*3.0 - uTime*0.22)-0.5)*14.0,2.0));
          float ends = smoothstep(0.0,0.06,vUv.x)*smoothstep(1.0,0.94,vUv.x);
          float a = (body + pulse*(uGlow>0.5?0.08:0.9)) * uAmp * ends;
          gl_FragColor = vec4(vec3(2.4,1.45,0.5)*a, a); }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
  const core = mk(0.07, 0),
    glow = mk(0.45, 1);
  const group = new THREE.Group();
  group.add(core, glow);
  return { group, mats: [core.material, glow.material], curve };
}

// --- Isolation Forest toy example (computed, not faked) ----------------------
function buildForest() {
  const r = rng(42);
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
  const pts: Point[] = [];
  for (let i = 0; i < 300; i++) pts.push([gauss() * 2.4 - 1.2, gauss() * 1.5 - 0.4]);
  const outlier: Point = [8.1, 4.4];
  pts.push(outlier);
  const B: Cell = { x0: -12, x1: 12, y0: -6.5, y1: 6.5 };

  function isolate(target: Point, seedFn: () => number, maxDepth = 40) {
    const cell = { ...B };
    let inCell = pts.slice();
    const cuts: Cut[] = [];
    while (inCell.length > 1 && cuts.length < maxDepth) {
      const ax = seedFn() < 0.5 ? 0 : 1;
      let lo = Infinity,
        hi = -Infinity;
      for (const p of inCell) {
        lo = Math.min(lo, p[ax]);
        hi = Math.max(hi, p[ax]);
      }
      if (hi - lo < 1e-6) break;
      const th = lo + seedFn() * (hi - lo);
      cuts.push({ ax, th, cell: { ...cell } });
      const left = target[ax] < th;
      inCell = inCell.filter((p) => p[ax] < th === left);
      if (ax === 0) {
        if (left) cell.x1 = th;
        else cell.x0 = th;
      } else {
        if (left) cell.y1 = th;
        else cell.y0 = th;
      }
    }
    return { cuts, cell };
  }
  // Average path lengths over 60 random trees, to caption honestly.
  const avg = (target: Point) => {
    let s = 0;
    for (let k = 0; k < 60; k++) s += isolate(target, rng(1000 + k)).cuts.length;
    return s / 60;
  };
  const outAvg = avg(outlier);
  const inner = pts[7];
  const innerAvg = avg(inner);
  // Pick a representative tree for the animation (outlier path close to its average)
  let best = isolate(outlier, rng(500));
  for (let k = 1; k < 40; k++) {
    const res = isolate(outlier, rng(500 + k));
    if (Math.abs(res.cuts.length - outAvg) < Math.abs(best.cuts.length - outAvg)) best = res;
  }
  const innerPath = isolate(inner, rng(77));
  return {
    pts,
    outCuts: best.cuts,
    outCell: best.cell,
    innerCuts: innerPath.cuts,
    outAvg,
    innerAvg,
  };
}

function candidateTexture() {
  const w = 1024,
    h = 640;
  const c = canvas2d(w, h);
  const img = c.createImageData(w, h);
  const r = rng(9);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const n = (r() * r() + r() * 0.15) * 60;
      const o = (y * w + x) * 4;
      img.data[o] = 6 + n * 0.35;
      img.data[o + 1] = 12 + n * 0.6;
      img.data[o + 2] = 22 + n;
      img.data[o + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  // channel grid
  c.strokeStyle = 'rgba(92,137,183,0.10)';
  for (let x = 0; x < w; x += 32) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, h);
    c.stroke();
  }
  // drifting narrowband trace (synthetic)
  const x0 = w * 0.58,
    x1 = w * 0.42;
  for (let pass = 0; pass < 3; pass++) {
    c.strokeStyle = ['rgba(212,163,89,0.10)', 'rgba(230,185,110,0.35)', 'rgba(255,236,200,0.95)'][
      pass
    ];
    c.lineWidth = [26, 9, 2.2][pass];
    c.beginPath();
    c.moveTo(x0, h * 0.06);
    c.lineTo(x1, h * 0.94);
    c.stroke();
  }
  c.fillStyle = 'rgba(140,160,178,0.85)';
  c.font = '400 18px "IBM Plex Mono", monospace';
  c.fillText('Synthetic illustration · not a detection', 28, 38);
  c.fillText('Frequency', w / 2 - 44, h - 18);
  c.save();
  c.translate(22, h / 2 + 30);
  c.rotate(-Math.PI / 2);
  c.fillText('Time', 0, 0);
  c.restore();
  const tex = new THREE.CanvasTexture(c.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildDust(count: number) {
  const pos = new Float32Array(count * 3),
    seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([-70 + Math.random() * 140, 1 + Math.random() * 34, 20 - Math.random() * 620], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmp: { value: 0 }, uScale: { value: 1 } },
    vertexShader: `attribute float aSeed; uniform float uTime,uScale; varying float vA;
      void main(){ vec3 p = position; p.y += sin(uTime*0.3 + aSeed*30.0)*0.8; p.x += sin(uTime*0.2+aSeed*12.0)*0.6;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
        gl_PointSize = uScale*(1.0+3.0*aSeed)*(40.0/-mv.z); vA = 0.35+0.65*fract(aSeed*7.0); }`,
    fragmentShader: `uniform float uAmp; varying float vA; void main(){ vec2 p=gl_PointCoord-0.5; float a=exp(-dot(p,p)*18.0)*vA*uAmp; if(a<0.004) discard; gl_FragColor=vec4(vec3(0.5,0.7,1.0)*a,a);} `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return { pts, mat };
}

const FLOOR_VS = /* glsl */ `
uniform sampler2D uField; uniform vec4 uW; uniform float uHeight;
varying vec2 vUv; varying vec3 vW;
void main(){
  vUv = uv;
  float inb = smoothstep(0.0,0.01,uv.x)*smoothstep(1.0,0.99,uv.x)*smoothstep(-0.01,0.0,uv.y)*smoothstep(1.0,0.99,uv.y);
  vec4 s = texture2D(uField, uv) * inb;
  float h = (s.r*uW.x*0.8 + s.g*uW.y*0.12 + s.b*uW.z*1.1) * uHeight;
  vec3 p = position; p.y += h;
  vec4 w = modelMatrix*vec4(p,1.0); vW = w.xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const FLOOR_FS = /* glsl */ `
uniform sampler2D uField, uNrm; uniform vec4 uW; uniform float uTime;
uniform vec3 uMoon; uniform vec4 uL[3]; uniform vec3 uLC[3]; uniform vec3 uFog;
varying vec2 vUv; varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){
  float inb = smoothstep(0.0,0.01,vUv.x)*smoothstep(1.0,0.99,vUv.x)*smoothstep(-0.01,0.0,vUv.y)*smoothstep(1.0,0.99,vUv.y);
  vec4 s = texture2D(uField, vUv) * inb;
  vec4 blur = textureLod(uField, vUv, 4.5) * inb;
  vec4 wide = textureLod(uField, vUv, 6.5) * inb;
  float known = s.r*uW.x, noise = s.g*uW.y, hero = s.b*uW.z;
  // surface normal from the displaced relief plus a tiled ground normal map
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  if (N.y < 0.0) N = -N;
  vec3 tn = texture2D(uNrm, vW.xz*0.11).xyz*2.0 - 1.0;
  N = normalize(N + vec3(tn.x, 0.0, tn.y)*0.55);
  vec3 V = normalize(cameraPosition - vW);
  // dark basalt-like ground with patchy tone
  float tone = n(vW.xz*0.035)*0.6 + n(vW.xz*0.14)*0.4;
  vec3 albedo = vec3(0.05,0.052,0.056) * (0.65 + 0.7*tone);
  vec3 light = vec3(0.32,0.4,0.55) * max(dot(N, uMoon), 0.0) * 0.55;   // moonlight
  light += vec3(0.05,0.07,0.11) * (0.5 + 0.5*N.y);                     // sky fill
  // light spilled by the signals onto the ground around them
  vec3 spill = vec3(0.18,0.42,1.0) * (blur.r*1.6 + wide.r*1.2) * uW.x
             + vec3(1.0,0.62,0.22) * (blur.b*7.0 + wide.b*5.0) * uW.z;
  light += spill * 1.6;
  // displays light a pool on the ground in front of them
  for (int i = 0; i < 3; i++) {
    vec3 L = uL[i].xyz - vW; float d2 = dot(L,L);
    light += uLC[i] * uL[i].w * max(dot(N, normalize(L)), 0.0) * 26.0 / (d2 + 60.0);
  }
  vec3 col = albedo * light;
  // wet sheen: faint sky reflection at grazing angles
  float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += vec3(0.05,0.07,0.1) * fres * 0.12;
  // the signals themselves: emissive filaments
  col += mix(vec3(0.04,0.13,0.42), vec3(0.22,0.52,1.0), clamp(known,0.0,1.0)) * known * 0.7;
  col += vec3(0.65,0.85,1.0) * pow(clamp(known,0.0,1.0), 6.0) * 0.6;
  col += vec3(0.08,0.13,0.22) * noise * 0.22;
  col += vec3(2.6,1.55,0.55) * hero * (0.9 + 0.25*sin(uTime*2.0 + vW.z*0.08));
  float dist = length(vW - cameraPosition);
  col = mix(col, uFog, 1.0 - exp(-dist*0.0032));
  gl_FragColor = vec4(col, 1.0);
}`;

const PLATE_VS = /* glsl */ `
uniform sampler2D uData; uniform float uRelief, uPower;
varying vec2 vUv; varying float vZ;
void main(){ vUv = uv; float z = texture2D(uData, vec2(1.0-uv.x, 1.0-uv.y)).r * 6.0 - 3.0; vZ = z;
  float edge = smoothstep(0.0,0.04,uv.x)*smoothstep(1.0,0.96,uv.x)*smoothstep(0.0,0.06,uv.y)*smoothstep(1.0,0.94,uv.y);
  vec3 p = position + vec3(0.0,0.0, 0.34 + max(z,-1.0)*uRelief*edge*uPower);
  gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
const PLATE_FS = /* glsl */ `
uniform float uPower, uTime; varying vec2 vUv; varying float vZ;
vec3 ramp(float t){ t = clamp(t,0.0,1.0);
  vec3 a = vec3(0.02,0.04,0.1), b = vec3(0.07,0.26,0.55), c = vec3(0.45,0.78,0.98), d = vec3(1.0,0.98,0.92);
  return t<0.45 ? mix(a,b,t/0.45) : (t<0.8 ? mix(b,c,(t-0.45)/0.35) : mix(c,d,(t-0.8)/0.2)); }
void main(){ float t = (vZ + 3.0)/6.0; vec3 col = ramp(t)*0.36;
  float cellx = abs(fract(vUv.x*70.0)-0.5); float celly = abs(fract(vUv.y*32.0)-0.5);
  col *= 0.86 + 0.14*smoothstep(0.5,0.42,max(cellx,celly));
  float sweep = exp(-pow((vUv.y - fract(uTime*0.12))*30.0,2.0));
  col += vec3(0.3,0.55,0.9)*sweep*0.3;
  // power-on: the panel lights from the centre line outward, like a CRT
  float on = smoothstep(0.0, 0.08, uPower - abs(vUv.y-0.5)*1.6*(1.0-uPower));
  vec3 glass = vec3(0.004,0.006,0.009) + vec3(0.006,0.009,0.014)*vUv.y;
  gl_FragColor = vec4(glass + col*on*uPower, 1.0); }`;

const SCREEN_FS = /* glsl */ `
uniform sampler2D uMap; uniform float uPower, uTime; uniform float uHasMap; varying vec2 vUv;
void main(){
  vec3 glass = vec3(0.004,0.006,0.009) + vec3(0.006,0.009,0.014)*vUv.y;
  vec3 img = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb * 0.9 : vec3(0.006,0.014,0.026);
  float scan = 0.94 + 0.06*sin(vUv.y*900.0);
  float on = smoothstep(0.0, 0.08, uPower - abs(vUv.y-0.5)*1.6*(1.0-uPower));
  gl_FragColor = vec4(glass + img*scan*on*uPower, 1.0);
}`;

// A free-standing display: brushed dark steel case on two legs and foot plates.
function monolith(w: number, h: number, lift: number, mats: Mats, screenMat: THREE.ShaderMaterial) {
  const g = new THREE.Group();
  const caseM = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, h + 1.1, 0.7), mats.frame);
  caseM.position.z = -0.37;
  g.add(caseM);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 1.3, 0.18, 0.9), mats.trim);
  lip.position.set(0, -(h / 2 + 0.62), -0.3);
  g.add(lip);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(
      w,
      h,
      screenMat.uniforms.uData ? 280 : 1,
      screenMat.uniforms.uData ? 128 : 1
    ),
    screenMat
  );
  screen.position.z = 0.01;
  g.add(screen);
  const legH = lift + 0.4;
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, legH, 0.7), mats.frame);
    leg.position.set(s * (w / 2 - 2.5), -(h / 2 + 0.55) - legH / 2 + 0.2, -0.37);
    g.add(leg);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 2.4), mats.trim);
    foot.position.set(s * (w / 2 - 2.5), -(h / 2 + 0.55) - legH + 0.32, -0.37);
    g.add(foot);
  }
  // status lamp on the case
  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.08, 0.05),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.3, 0.6) })
  );
  lamp.position.set(w / 2 - 0.4, -(h / 2 + 0.3), 0.01);
  g.add(lamp);
  return { group: g, lamp };
}

function buildRealPlate(gbt: GbtPlate, mats: Mats) {
  const rows = gbt.z.length,
    cols = gbt.z[0].length;
  const arr = new Uint8Array(rows * cols);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      arr[j * cols + i] = Math.round(THREE.MathUtils.clamp((gbt.z[j][i] + 3) / 6, 0, 1) * 255);
  const tex = new THREE.DataTexture(arr, cols, rows, THREE.RedFormat, THREE.UnsignedByteType);
  tex.unpackAlignment = 1;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const W = 30,
    H = 14;
  const mat = new THREE.ShaderMaterial({
    vertexShader: PLATE_VS,
    fragmentShader: PLATE_FS,
    uniforms: {
      uData: { value: tex },
      uRelief: { value: 0.3 },
      uPower: { value: 0 },
      uTime: { value: 0 },
    },
  });
  const m = monolith(W, H, 2.0, mats, mat);
  m.group.position.set(0, 9.5, PLATE_Z);
  return { group: m.group, lamp: m.lamp, mat };
}

function buildForestVis(mats: Mats) {
  const f = buildForest();
  const screenMat = new THREE.ShaderMaterial({
    vertexShader:
      'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: SCREEN_FS,
    uniforms: {
      uMap: { value: null },
      uHasMap: { value: 0 },
      uPower: { value: 0 },
      uTime: { value: 0 },
    },
  });
  const m = monolith(26, 15, 1.6, mats, screenMat);
  const group = m.group;
  group.position.set(IFOREST_X, 9.5, IFOREST_Z);
  group.rotation.y = 0.28;
  const plot = new THREE.Group();
  plot.position.z = 0.05;
  group.add(plot);
  const frameMat = new THREE.LineBasicMaterial({
    color: 0x376a9b,
    transparent: true,
    opacity: 0.6,
  });
  plot.add(new THREE.LineSegments(frameLines(24.4, 13.4, 12), frameMat));

  const n = f.pts.length;
  const pos = new Float32Array(n * 3),
    kind = new Float32Array(n);
  f.pts.forEach((p, i) => {
    pos.set([p[0], p[1], 0.05], i * 3);
    kind[i] = i === n - 1 ? 1 : 0;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  const ptMat = new THREE.ShaderMaterial({
    uniforms: { uAmp: { value: 0 }, uScale: { value: 1 }, uTime: { value: 0 } },
    vertexShader: `attribute float aKind; uniform float uScale,uTime; varying float vK; void main(){ vK=aKind; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize = uScale*(aKind>0.5? 22.0+4.0*sin(uTime*3.0) : 7.0)*(30.0/-mv.z); }`,
    fragmentShader: `uniform float uAmp; varying float vK; void main(){ vec2 p=gl_PointCoord-0.5; float r=length(p); float a=(exp(-r*r*60.0)+exp(-r*r*10.0)*0.25)*uAmp; if(a<0.004) discard;
      vec3 c = vK>0.5 ? vec3(2.6,1.6,0.6) : vec3(0.45,0.7,1.0); gl_FragColor=vec4(c*a,a);} `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  plot.add(new THREE.Points(g, ptMat));

  const cutMeshes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  const addCut = (c: Cut, color: THREE.Color, thick: number) => {
    const len = c.ax === 0 ? c.cell.y1 - c.cell.y0 : c.cell.x1 - c.cell.x0;
    const geo = new THREE.PlaneGeometry(c.ax === 0 ? thick : len, c.ax === 0 ? len : thick);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mm = new THREE.Mesh(geo, mat);
    if (c.ax === 0) mm.position.set(c.th, (c.cell.y0 + c.cell.y1) / 2, 0.03);
    else mm.position.set((c.cell.x0 + c.cell.x1) / 2, c.th, 0.03);
    mm.userData.ax = c.ax;
    plot.add(mm);
    cutMeshes.push(mm);
  };
  f.outCuts.forEach((c) => addCut(c, new THREE.Color(1.9, 1.15, 0.45), 0.08));
  const nOut = f.outCuts.length;
  f.innerCuts.forEach((c) => addCut(c, new THREE.Color(0.3, 0.52, 0.95), 0.04));
  const cellMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(2.2, 1.4, 0.5),
    transparent: true,
    opacity: 0,
  });
  const cw = f.outCell.x1 - f.outCell.x0,
    ch = f.outCell.y1 - f.outCell.y0;
  const cell = new THREE.LineSegments(frameLines(cw, ch, 0), cellMat);
  cell.position.set((f.outCell.x0 + f.outCell.x1) / 2, (f.outCell.y0 + f.outCell.y1) / 2, 0.04);
  plot.add(cell);

  return {
    group,
    f,
    lamp: m.lamp,
    update(p: number, t: number, amp: number, dpr: number) {
      screenMat.uniforms.uPower.value = amp;
      ptMat.uniforms.uAmp.value = amp;
      ptMat.uniforms.uScale.value = dpr;
      ptMat.uniforms.uTime.value = t;
      frameMat.opacity = 0.6 * amp;
      plot.visible = amp > 0.002;
      const total = cutMeshes.length;
      cutMeshes.forEach((mm, i) => {
        let k: number;
        if (i < nOut) k = THREE.MathUtils.clamp((p - 0.05 - i * 0.09) / 0.08, 0, 1);
        else
          k = THREE.MathUtils.clamp(
            (p - 0.5 - (i - nOut) * (0.42 / Math.max(1, total - nOut))) / 0.05,
            0,
            1
          );
        const e = 1 - Math.pow(1 - k, 3);
        if (mm.userData.ax === 0) mm.scale.set(1, Math.max(0.0001, e), 1);
        else mm.scale.set(Math.max(0.0001, e), 1, 1);
        mm.material.opacity = (i < nOut ? 1 : 0.7) * amp * (k > 0 ? 1 : 0);
      });
      cellMat.opacity = amp * THREE.MathUtils.smoothstep(p, 0.05 + nOut * 0.09, 0.15 + nOut * 0.09);
    },
  };
}

function buildCandidate(mats: Mats) {
  const mat = new THREE.ShaderMaterial({
    vertexShader:
      'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: SCREEN_FS,
    uniforms: {
      uMap: { value: candidateTexture() },
      uHasMap: { value: 1 },
      uPower: { value: 0 },
      uTime: { value: 0 },
    },
  });
  const m = monolith(30, 18.75, 1.4, mats, mat);
  m.group.position.set(0, 10.8, CAND_Z);
  return { group: m.group, mat, lamp: m.lamp };
}

function hillNoise(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function buildHills() {
  const vn = (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi;
    const u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf);
    const a = hillNoise(xi, yi),
      b = hillNoise(xi + 1, yi),
      c = hillNoise(xi, yi + 1),
      d = hillNoise(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x: number, y: number) => {
    let a = 0,
      amp = 1,
      f = 1,
      t = 0;
    for (let i = 0; i < 5; i++) {
      a += amp * vn(x * f, y * f);
      t += amp;
      amp *= 0.5;
      f *= 2.03;
    }
    return a / t;
  };
  const geo = new THREE.PlaneGeometry(4200, 4200, 180, 180);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i);
    const dx = Math.max(0, Math.abs(x) - 90),
      dz = Math.max(0, Math.abs(z) - 560);
    const d = Math.hypot(dx, dz);
    p.setY(
      i,
      Math.pow(fbm(x * 0.003 + 2, z * 0.003 + 5), 1.6) *
        240 *
        THREE.MathUtils.smoothstep(d, 30, 900) -
        0.3
    );
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 1 })
  );
  mesh.position.z = -460;
  return mesh;
}

export function createData({
  gbt,
  mobile,
  tex,
  envMap,
}: {
  gbt: GbtPlate;
  mobile: boolean;
  tex: SurfaceTextures;
  envMap: THREE.Texture;
}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04070b);
  const FOG = new THREE.Color(0x0a0f17);
  scene.fog = new THREE.FogExp2(FOG, 0.0011);
  scene.add(new THREE.HemisphereLight(0x2e4060, 0x050608, 0.5));
  const moon = new THREE.DirectionalLight(0xbcd0ee, 1.2);
  moon.position.copy(MOON_DIR).multiplyScalar(100);
  scene.add(moon);

  const mats = {
    frame: new THREE.MeshStandardMaterial({
      color: 0x22272e,
      metalness: 0.85,
      roughness: 0.38,
      envMap,
      envMapIntensity: 0.6,
      normalMap: tex.streaks,
      normalScale: new THREE.Vector2(0.25, 0.25),
    }),
    trim: new THREE.MeshStandardMaterial({ color: 0x0f1215, metalness: 0.6, roughness: 0.6 }),
  };

  const W = mobile ? 320 : 640,
    H = mobile ? 1280 : 2560;
  const field = buildWaterfall(W, H);
  const sx = mobile ? 180 : 320,
    sz = mobile ? 700 : 1300;
  const floorGeo = new THREE.PlaneGeometry(
    FIELD.x1 - FIELD.x0 + 260,
    FIELD.z0 - FIELD.z1 + 120,
    sx + 120,
    sz
  );
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.translate(0, 0, (FIELD.z0 + FIELD.z1) / 2);
  const uv = floorGeo.attributes.uv,
    pos = floorGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const z = pos.getZ(i),
      x = pos.getX(i);
    uv.setXY(i, (x - FIELD.x0) / (FIELD.x1 - FIELD.x0), (z - FIELD.z0) / (FIELD.z1 - FIELD.z0));
  }
  field.wrapS = field.wrapT = THREE.ClampToEdgeWrapping;
  const nrm = tex.cracked.clone();
  nrm.needsUpdate = true;
  nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
  const lightsU = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
  const lightsC = [
    new THREE.Color(0.25, 0.5, 1.0),
    new THREE.Color(0.35, 0.55, 1.0),
    new THREE.Color(0.55, 0.6, 0.85),
  ];
  const floorMat = new THREE.ShaderMaterial({
    vertexShader: FLOOR_VS,
    fragmentShader: FLOOR_FS,
    uniforms: {
      uField: { value: field },
      uNrm: { value: nrm },
      uW: { value: new THREE.Vector4() },
      uHeight: { value: 1.3 },
      uTime: { value: 0 },
      uMoon: { value: MOON_DIR },
      uL: { value: lightsU },
      uLC: { value: lightsC },
      uFog: { value: FOG },
    },
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.frustumCulled = false;
  scene.add(floor);
  scene.add(buildHills());

  const plate = buildRealPlate(gbt, mats);
  scene.add(plate.group);
  const hero = buildHero();
  scene.add(hero.group);
  const forest = buildForestVis(mats);
  scene.add(forest.group);
  const cand = buildCandidate(mats);
  scene.add(cand.group);
  const dust = buildDust(mobile ? 1500 : 4000);
  scene.add(dust.pts);
  // display spill on the steel cases and legs
  const spills = [0, 1, 2].map(() => {
    const l = new THREE.PointLight(0x5c89b7, 0, 40, 2);
    scene.add(l);
    return l;
  });
  const heroLight = new THREE.PointLight(0xffa850, 0, 60, 2);
  scene.add(heroLight);
  const _p = new THREE.Vector3();

  return {
    scene,
    forest,
    cand,
    layout(portrait: boolean) {
      cand.group.position.set(portrait ? 0 : 9.5, portrait ? 14.3 : 10.8, CAND_Z);
    },
    update(t: number, s: DataState) {
      floorMat.uniforms.uTime.value = t;
      floorMat.uniforms.uW.value.set(s.known, s.noise, s.hero, 0);
      plate.mat.uniforms.uPower.value = s.plate;
      plate.mat.uniforms.uTime.value = t;
      hero.mats.forEach((m) => {
        m.uniforms.uTime.value = t;
        m.uniforms.uAmp.value = s.heroTube;
      });
      forest.update(s.forestP, t, s.forest, s.dpr);
      cand.mat.uniforms.uPower.value = s.cand;
      const powers = [s.plate, s.forest, s.cand];
      [plate.group, forest.group, cand.group].forEach((g, i) => {
        _p.set(0, -2, 6).applyMatrix4(g.matrixWorld);
        lightsU[i].set(_p.x, _p.y, _p.z, powers[i]);
        spills[i].position.copy(_p).setY(g.position.y);
        spills[i].intensity = 160 * powers[i];
      });
      [plate.lamp, forest.lamp, cand.lamp].forEach((l, i) =>
        l.material.color.setRGB(0.1 + powers[i] * 0.4, 0.3 + powers[i] * 0.9, 0.6 + powers[i] * 2)
      );
      heroLight.position.set(HERO.xa * 0.6, 2.5, s.camZ - 40);
      heroLight.intensity = 90 * s.heroTube;
      dust.mat.uniforms.uTime.value = t;
      dust.mat.uniforms.uAmp.value = s.dust;
      dust.mat.uniforms.uScale.value = s.dpr;
    },
  };
}
