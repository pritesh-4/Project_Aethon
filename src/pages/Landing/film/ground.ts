// Set 1: a radio dish on a high, dry plateau under the real sky.
// The dish is an illustrative model (not a specific telescope): a true paraboloid
// with bolted panels, a braced backing structure, a quadripod feed, a wheel-and-
// track mount with ladders, railings and cable trays. Moonlight casts real
// shadows; sodium floodlights at the base give the warm practical light.
import * as THREE from 'three';
import { canvas2d, type SurfaceTextures } from './shared.ts';

type Mats = Record<
  'steel' | 'darkSteel' | 'paint' | 'concrete' | 'house' | 'yellow' | 'cable',
  THREE.MeshStandardMaterial
>;
type Noise = (x: number, y: number) => number;
type Strut = [THREE.Vector3, THREE.Vector3];

const F = 4.6; // focal length
const RIM = 11; // aperture radius
const depthAt = (r: number) => (r * r) / (4 * F);
const UP = new THREE.Vector3(0, 1, 0);

function valueNoise(seed: number): Noise {
  const h: Noise = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453;
    return s - Math.floor(s);
  };
  return (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi;
    const u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi),
      b = h(xi + 1, yi),
      c = h(xi, yi + 1),
      d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
const noiseA = valueNoise(3.1),
  noiseB = valueNoise(8.7);
const fbm = (n: Noise, x: number, y: number, o = 5) => {
  let a = 0,
    amp = 1,
    f = 1,
    t = 0;
  for (let i = 0; i < o; i++) {
    a += amp * n(x * f, y * f);
    t += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return a / t;
};

// Access road: from the pad out past the control hut toward the far valley.
const ROAD = [
  [0, 0],
  [14, -10],
  [30, -36],
  [44, -90],
  [40, -180],
  [70, -320],
  [120, -520],
];
function roadDist(x: number, z: number) {
  let best = 1e9;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const [ax, az] = ROAD[i],
      [bx, bz] = ROAD[i + 1];
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function heightAt(x: number, z: number) {
  const d = Math.hypot(x, z);
  const ridge = fbm(noiseA, x * 0.0035 + 7, z * 0.0035 - 3);
  const hills = Math.pow(ridge, 1.6) * 260 * THREE.MathUtils.smoothstep(d, 140, 1400);
  const near =
    (fbm(noiseA, x * 0.04, z * 0.04) - 0.5) * 1.4 * THREE.MathUtils.smoothstep(d, 14, 44);
  const road = THREE.MathUtils.smoothstep(roadDist(x, z), 6, 2.5);
  return hills + near * (1 - road * 0.85) - 0.02;
}

// ---------------------------------------------------------------- textures
function panelMaps(hi: boolean) {
  // Height map of the reflector: panel seams as grooves, bolt heads along them,
  // per-panel tone and roughness variation, faint weathering streaks.
  const w = hi ? 2048 : 1024,
    h = hi ? 512 : 256;
  const k = w / 2048;
  const c = canvas2d(w, h),
    g = canvas2d(w, h, { willReadFrequently: true }),
    r = canvas2d(w, h);
  const lines: [CanvasRenderingContext2D, number][] = [
    [g, 3.2 * k + 1],
    [c, 1.8 * k + 0.6],
    [r, 3 * k + 1],
  ];
  c.fillStyle = '#dfe3e7';
  c.fillRect(0, 0, w, h);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, w, h);
  r.fillStyle = '#6a6a6a';
  r.fillRect(0, 0, w, h);
  const rings = 9;
  for (let ri = 0; ri < rings; ri++) {
    const spokes = 24 + ri * 8;
    const y0 = (ri / rings) * h,
      y1 = ((ri + 1) / rings) * h;
    for (let s = 0; s < spokes; s++) {
      const x0 = (s / spokes) * w,
        x1 = ((s + 1) / spokes) * w;
      const t = 208 + Math.floor(Math.random() * 34);
      c.fillStyle = `rgb(${t},${t + 2},${t + 6})`;
      c.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      const rr = 80 + Math.floor(Math.random() * 60);
      r.fillStyle = `rgb(${rr},${rr},${rr})`;
      r.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      // slight pillow shape in each panel
      const grd = g.createRadialGradient(
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        2,
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        Math.max(x1 - x0, y1 - y0) * 0.7
      );
      grd.addColorStop(0, 'rgba(255,255,255,0.10)');
      grd.addColorStop(1, 'rgba(0,0,0,0.06)');
      g.fillStyle = grd;
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      // bolts along the panel's top edge
      const nb = Math.max(2, Math.round((x1 - x0) / (22 * k)));
      for (let b = 1; b < nb; b++) {
        const bx = x0 + ((x1 - x0) * b) / nb;
        g.fillStyle = '#c8c8c8';
        g.beginPath();
        g.arc(bx, y0 + 3 * k, 1.7 * k + 0.6, 0, 6.3);
        g.fill();
        c.fillStyle = 'rgba(70,74,80,0.55)';
        c.beginPath();
        c.arc(bx, y0 + 3 * k, 1.5 * k + 0.5, 0, 6.3);
        c.fill();
      }
    }
  }
  // seams
  g.strokeStyle = '#282828';
  c.strokeStyle = 'rgba(30,34,40,0.75)';
  r.strokeStyle = '#d0d0d0';
  for (let ri = 0; ri <= rings; ri++) {
    const y = (ri / rings) * h;
    for (const [ctx, lw] of lines) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    if (ri === rings) break;
    const spokes = 24 + ri * 8,
      y0 = y,
      y1 = ((ri + 1) / rings) * h;
    for (let s = 0; s <= spokes; s++) {
      const x = (s / spokes) * w;
      for (const [ctx, lw] of lines) {
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x, y1);
        ctx.stroke();
      }
    }
  }
  // weathering: rain streaks down the bowl and grime toward the vertex
  for (let i = 0; i < 900 * k; i++) {
    const x = Math.random() * w,
      y = Math.random() * h,
      len = (12 + Math.random() * 70) * k;
    c.fillStyle = `rgba(92,98,106,${Math.random() * 0.07})`;
    c.fillRect(x, y, 1 + Math.random() * 2, len);
    r.fillStyle = `rgba(200,200,200,${Math.random() * 0.25})`;
    r.fillRect(x, y, 2, len);
  }
  const grime = c.createLinearGradient(0, 0, 0, h);
  grime.addColorStop(0, 'rgba(60,64,70,0.28)');
  grime.addColorStop(0.35, 'rgba(60,64,70,0)');
  c.fillStyle = grime;
  c.fillRect(0, 0, w, h);

  // height -> tangent-space normal map
  const src = g.getImageData(0, 0, w, h).data;
  const nc = canvas2d(w, h);
  const out = nc.createImageData(w, h);
  const H = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  const s = 3.2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * s,
        dy = (H(x, y + 1) - H(x, y - 1)) * s;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * w + x) * 4;
      out.data[o] = ((-dx / l) * 0.5 + 0.5) * 255;
      out.data[o + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      out.data[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[o + 3] = 255;
    }
  nc.putImageData(out, 0, 0);
  const mk = (ctx: CanvasRenderingContext2D, srgb = false) => {
    const t = new THREE.CanvasTexture(ctx.canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = THREE.RepeatWrapping;
    return t;
  };
  return { map: mk(c, true), normalMap: mk(nc), roughnessMap: mk(r) };
}

function tiled(tex: THREE.Texture, rx: number, ry: number) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- struts
function struts(pairs: Strut[], radius: number, mat: THREE.Material) {
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0),
    mat,
    pairs.length
  );
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    d = new THREE.Vector3(),
    sc = new THREE.Vector3();
  pairs.forEach(([a, b], i) => {
    d.subVectors(b, a);
    const len = d.length();
    q.setFromUnitVectors(UP, d.normalize());
    sc.set(radius, len, radius);
    m.compose(a, q, sc);
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildDish(envMap: THREE.Texture, mats: Mats, hi: boolean) {
  const dish = new THREE.Group();
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 72; i++) {
    const r = 1.1 + (RIM - 1.1) * (i / 72);
    prof.push(new THREE.Vector2(r, depthAt(r)));
  }
  const surfGeo = new THREE.LatheGeometry(prof, hi ? 192 : 128);
  const pm = panelMaps(hi);
  const surfMat = new THREE.MeshStandardMaterial({
    ...pm,
    color: 0xffffff,
    metalness: 0.35,
    roughness: 0.55,
    normalScale: new THREE.Vector2(0.9, 0.9),
    envMap,
    envMapIntensity: 0.5,
    side: THREE.FrontSide,
  });
  const surface = new THREE.Mesh(surfGeo, surfMat);
  surface.castShadow = true;
  surface.receiveShadow = true;
  dish.add(surface);
  const backMat = new THREE.MeshStandardMaterial({
    map: pm.map,
    normalMap: pm.normalMap,
    roughnessMap: pm.roughnessMap,
    color: 0x6a717a,
    metalness: 0.45,
    roughness: 0.7,
    envMap,
    envMapIntensity: 0.25,
    side: THREE.BackSide,
  });
  const back = new THREE.Mesh(surfGeo, backMat);
  back.castShadow = true;
  back.receiveShadow = true;
  dish.add(back);

  // faint focusing ripples, only while signals pour in
  const rippleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmp: { value: 0 } },
    vertexShader: `varying float vR; void main(){ vR = length(position.xz); gl_Position = projectionMatrix*modelViewMatrix*vec4(position + normal*0.04,1.0);} `,
    fragmentShader: `uniform float uTime,uAmp; varying float vR;
      void main(){ float k = fract(vR*0.14 + uTime*0.35); float ring = exp(-pow((k-0.5)*12.0,2.0));
      float a = ring*uAmp*smoothstep(11.0,5.0,vR)*0.22; gl_FragColor = vec4(vec3(0.45,0.66,1.0)*a, a);} `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  dish.add(new THREE.Mesh(surfGeo, rippleMat));

  const { steel, darkSteel } = mats;
  // rim girder
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RIM, 0.14, 10, 192), steel);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = depthAt(RIM);
  rim.castShadow = true;
  dish.add(rim);

  // backup structure: radial ribs, hoops and cross bracing as one strut set
  const nR = 32,
    radii = [1.4, 3.5, 6.2, 8.8, RIM * 0.98];
  const node = (ri: number, k: number) => {
    const r = radii[ri],
      a = (k / nR) * Math.PI * 2;
    const depth = depthAt(r) - 0.25 - 1.6 * Math.sin((Math.PI * (r - 1.1)) / (RIM - 1.1)) * 0.9;
    return new THREE.Vector3(Math.cos(a) * r, depth, Math.sin(a) * r);
  };
  const skin = (ri: number, k: number) => {
    const r = radii[ri],
      a = (k / nR) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, depthAt(r) - 0.06, Math.sin(a) * r);
  };
  const pairs: Strut[] = [],
    light: Strut[] = [];
  for (let k = 0; k < nR; k++) {
    for (let ri = 0; ri < radii.length - 1; ri++) {
      pairs.push([node(ri, k), node(ri + 1, k)]); // rib chord
      pairs.push([skin(ri + 1, k), node(ri + 1, k)]); // vertical post
      light.push([node(ri, k), skin(ri + 1, k)]); // diagonal
      light.push([node(ri + 1, k), node(ri + 1, (k + 1) % nR)]); // hoop
      if ((k + ri) % 2 === 0) light.push([node(ri, k), node(ri + 1, (k + 1) % nR)]); // cross brace
    }
  }
  dish.add(struts(pairs, 0.08, darkSteel));
  dish.add(struts(light, 0.04, darkSteel));
  // hub and counterweight
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.3, 2.4, 28), darkSteel);
  hub.position.y = -0.7;
  hub.castShadow = true;
  dish.add(hub);

  // quadripod and feed cabin
  const focus = new THREE.Vector3(0, F, 0);
  const legs: Strut[] = [];
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const base = new THREE.Vector3(
      Math.cos(a) * RIM * 0.86,
      depthAt(RIM * 0.86),
      Math.sin(a) * RIM * 0.86
    );
    legs.push([
      base,
      focus.clone().add(new THREE.Vector3(Math.cos(a) * 0.5, -0.2, Math.sin(a) * 0.5)),
    ]);
    // tension bracing between legs
    const mid = base.clone().lerp(focus, 0.45);
    const a2 = Math.PI / 4 + (((k + 1) % 4) * Math.PI) / 2;
    const base2 = new THREE.Vector3(
      Math.cos(a2) * RIM * 0.86,
      depthAt(RIM * 0.86),
      Math.sin(a2) * RIM * 0.86
    );
    dish.add(struts([[mid, base2.clone().lerp(focus, 0.45)]], 0.03, darkSteel));
  }
  dish.add(struts(legs, 0.13, steel));
  const cabin = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.8, 24), steel);
  cabin.position.copy(focus).add(new THREE.Vector3(0, 0.55, 0));
  cabin.castShadow = true;
  dish.add(cabin);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.75, 0.25, 24), darkSteel);
  cap.position.copy(focus).add(new THREE.Vector3(0, 1.55, 0));
  dish.add(cap);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.18, 0.8, 24, 1, true), darkSteel);
  horn.position.copy(focus).add(new THREE.Vector3(0, -0.55, 0));
  dish.add(horn);

  // aviation beacon
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.15) });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), beaconMat);
  beacon.position.copy(focus).add(new THREE.Vector3(0, 1.75, 0));
  dish.add(beacon);
  return { dish, rippleMat, beaconMat };
}

function buildMountAndTurret(mats: Mats) {
  const { steel, darkSteel, concrete, paint } = mats;
  const mount = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.8, 1.0, 72), concrete);
  pad.position.y = 0.35;
  pad.receiveShadow = true;
  pad.castShadow = true;
  mount.add(pad);
  const track = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.2, 10, 128), steel);
  track.rotation.x = Math.PI / 2;
  track.position.y = 0.9;
  track.receiveShadow = true;
  mount.add(track);

  const turret = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(10, 1.6, 7), paint);
  deck.position.y = 1.9;
  deck.castShadow = true;
  deck.receiveShadow = true;
  turret.add(deck);
  const house = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 4.6), mats.house);
  house.position.set(0, 4.0, -0.6);
  house.castShadow = true;
  house.receiveShadow = true;
  turret.add(house);
  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x23272c, roughness: 0.6, metalness: 0.4 })
  );
  door.position.set(1.2, 3.6, 1.71);
  turret.add(door);
  const doorLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.12, 0.12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.7) })
  );
  doorLamp.position.set(1.2, 4.75, 1.76);
  turret.add(doorLamp);

  // yoke: two tapered arms built from plate boxes, with ladders and cable trays
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 11, 1.8), steel);
    arm.position.set(s * 4.25, 7.8, 0);
    arm.rotation.z = s * 0.07;
    arm.castShadow = true;
    arm.receiveShadow = true;
    turret.add(arm);
    const brace: Strut[] = [];
    for (const z of [-2.4, 2.4])
      brace.push([new THREE.Vector3(s * 4.4, 2.6, z), new THREE.Vector3(s * 4.1, 11.5, 0)]);
    turret.add(struts(brace, 0.2, darkSteel));
    const top = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 0.2, 0.1) })
    );
    top.position.set(s * 3.9, 13.6, 0);
    top.userData.warn = true;
    turret.add(top);
  }
  // ladder on the +x arm
  const rungs: Strut[] = [],
    rails: Strut[] = [];
  const lx = 4.85,
    lz = 0.95;
  rails.push([new THREE.Vector3(lx, 2.7, lz - 0.25), new THREE.Vector3(lx - 0.7, 12.4, lz - 0.25)]);
  rails.push([new THREE.Vector3(lx, 2.7, lz + 0.25), new THREE.Vector3(lx - 0.7, 12.4, lz + 0.25)]);
  for (let i = 0; i < 26; i++) {
    const t = i / 25,
      x = lx - 0.7 * t,
      y = 2.9 + 9.3 * t;
    rungs.push([new THREE.Vector3(x, y, lz - 0.25), new THREE.Vector3(x, y, lz + 0.25)]);
  }
  turret.add(struts(rails, 0.035, steel), struts(rungs, 0.025, steel));
  // cable trays running up the -x arm
  turret.add(
    struts(
      [
        [new THREE.Vector3(-4.95, 2.7, -0.5), new THREE.Vector3(-4.2, 12.6, -0.5)],
        [new THREE.Vector3(-4.95, 2.7, -0.25), new THREE.Vector3(-4.2, 12.6, -0.25)],
      ],
      0.07,
      mats.cable
    )
  );
  // deck railing
  const posts: Strut[] = [],
    hand: Strut[] = [];
  const corners = [
    [-5, -3.5],
    [5, -3.5],
    [5, 3.5],
    [-5, 3.5],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i],
      [bx, bz] = corners[(i + 1) % 4];
    const n = 7;
    for (let j = 0; j < n; j++) {
      const x = ax + ((bx - ax) * j) / n,
        z = az + ((bz - az) * j) / n;
      posts.push([new THREE.Vector3(x, 2.7, z), new THREE.Vector3(x, 3.75, z)]);
    }
    for (const y of [3.25, 3.75])
      hand.push([new THREE.Vector3(ax, y, az), new THREE.Vector3(bx, y, bz)]);
  }
  turret.add(struts(posts, 0.03, mats.yellow), struts(hand, 0.03, mats.yellow));
  // bogies on the track
  for (let k = 0; k < 4; k++) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 1.6), darkSteel);
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    bogie.position.set(Math.cos(a) * 7.2, 1.35, Math.sin(a) * 7.2);
    bogie.castShadow = true;
    turret.add(bogie);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 9.8, 20), steel);
  axle.rotation.z = Math.PI / 2;
  axle.position.y = 13;
  axle.castShadow = true;
  turret.add(axle);
  return { mount, turret };
}

function buildTerrain(tex: SurfaceTextures, hi: boolean) {
  const size = 3200,
    seg = hi ? 300 : 200;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cA = new THREE.Color(0x2b2722),
    cB = new THREE.Color(0x1a1c1d),
    cRoad = new THREE.Color(0x4a443c),
    cT = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
    const patch = fbm(noiseB, x * 0.02, z * 0.02, 4);
    cT.copy(cB).lerp(cA, THREE.MathUtils.smoothstep(patch, 0.35, 0.7));
    const road = THREE.MathUtils.smoothstep(roadDist(x, z), 4.5, 2.2);
    cT.lerp(cRoad, road * 0.9);
    colors.set([cT.r, cT.g, cT.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.97,
    metalness: 0,
    normalMap: tiled(tex.grit, 420, 420),
    normalScale: new THREE.Vector2(1.4, 1.4),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildRocks(tex: SurfaceTextures, count: number) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position,
    v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(noiseB, v.x * 1.7 + 3, v.y * 1.7 + v.z * 1.3, 3);
    v.multiplyScalar(0.7 + n * 0.6);
    v.y *= 0.62;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3a3733,
    roughness: 0.95,
    normalMap: tiled(tex.rock, 2, 2),
    normalScale: new THREE.Vector2(1.5, 1.5),
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3(),
    t = new THREE.Vector3(),
    e = new THREE.Euler();
  let placed = 0,
    tries = 0;
  while (placed < count && tries < count * 20) {
    tries++;
    const a = Math.random() * Math.PI * 2,
      d = 13 + Math.pow(Math.random(), 1.7) * 180;
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    if (roadDist(x, z) < 5) continue;
    const sz = (0.15 + Math.pow(Math.random(), 3) * 1.6) * (1 + d / 120);
    e.set(Math.random() * 0.4, Math.random() * 6.3, Math.random() * 0.4);
    q.setFromEuler(e);
    s.set(sz * (0.8 + Math.random() * 0.6), sz, sz * (0.8 + Math.random() * 0.6));
    t.set(x, heightAt(x, z) + sz * 0.12, z);
    m.compose(t, q, s);
    mesh.setMatrixAt(placed++, m);
  }
  mesh.count = placed;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildAirglow() {
  const geo = new THREE.CylinderGeometry(1500, 1500, 420, 96, 1, true);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAmp: { value: 1 } },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `uniform float uAmp; varying vec3 vP;
      void main(){ float h = (vP.y + 210.0) / 420.0; float az = atan(vP.x, -vP.z);
        float band = exp(-pow((h-0.37)*6.0,2.0));
        vec3 c = vec3(0.07,0.17,0.13)*band*0.5;
        float town = exp(-pow((az-2.35)*2.0,2.0)) * exp(-pow((h-0.32)*5.0,2.0));
        c += vec3(0.5,0.3,0.12)*town*0.45;
        gl_FragColor = vec4(c*uAmp, 1.0);} `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 60;
  return m;
}

function buildGroundFog(layers: number) {
  // Thin drifting ground haze in the valley, lit cool by the moon and warm near
  // the floodlights. Fades near the lens so the camera never sees a card edge.
  const group = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  for (let i = 0; i < layers; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmp: { value: 1 }, uSeed: { value: i * 13.1 } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime, uAmp, uSeed; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vW.xz*0.018 + vec2(uTime*0.012, uTime*0.004) + uSeed;
          float d = n(p)*0.55 + n(p*2.3)*0.3 + n(p*5.1)*0.15;
          d = smoothstep(0.38, 0.85, d);
          float cam = smoothstep(6.0, 34.0, length(vW - cameraPosition));
          float far = 1.0 - smoothstep(260.0, 520.0, length(vW.xz));
          float warm = exp(-length(vW.xz - vec2(0.0, 6.0))*0.06);
          vec3 col = mix(vec3(0.12,0.15,0.2), vec3(0.6,0.36,0.16), warm*0.7);
          float a = d * cam * far * 0.16 * uAmp;
          gl_FragColor = vec4(col*a, a);
        }`,
      transparent: true,
      depthWrite: false,
    });
    mats.push(mat);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 1.2 + i * 1.7;
    plane.renderOrder = 5;
    group.add(plane);
  }
  return { group, mats };
}

function buildStreaks(count: number) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 2 * 3),
    dir = new Float32Array(count * 2 * 3);
  const seed = new Float32Array(count * 2),
    end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const u = Math.random(),
      v = Math.random();
    const th = u * Math.PI * 2,
      ph = Math.acos(1 - v * 0.9);
    const d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
    const s = Math.random();
    for (let k = 0; k < 2; k++) {
      dir.set(d, (i * 2 + k) * 3);
      seed[i * 2 + k] = s;
      end[i * 2 + k] = k;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmp: { value: 0 },
      uFocus: { value: new THREE.Vector3() },
      uAxis: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: `attribute vec3 aDir; attribute float aSeed; attribute float aEnd;
      uniform float uTime; uniform vec3 uFocus; uniform vec3 uAxis; varying float vA;
      void main(){
        vec3 d = normalize(mix(aDir, uAxis, 0.62));
        float t = fract(uTime*0.18 + aSeed);
        float dist = mix(260.0, 0.0, t);
        float len = 6.0 + 22.0*t;
        vec3 p = uFocus + d*(dist + len*aEnd);
        vA = (1.0 - aEnd) * smoothstep(0.0,0.15,t) * smoothstep(1.0,0.75,t);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);
      }`,
    fragmentShader: `uniform float uAmp; varying float vA; void main(){ float a = vA*uAmp; gl_FragColor = vec4(vec3(0.55,0.75,1.0)*a*1.2, a);} `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  return { lines, mat };
}

export function createGround({
  envMap,
  tex,
  mobile,
}: {
  envMap: THREE.Texture;
  tex: SurfaceTextures;
  mobile: boolean;
}) {
  const hi = !mobile;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x070a10, 0.00095);

  const hemi = new THREE.HemisphereLight(0x2e4060, 0x060504, 0.45);
  scene.add(hemi);
  // Moonlight from high right: casts the long shadow of the dish
  const moon = new THREE.DirectionalLight(0xbcd0ee, 1.7);
  moon.position.set(58, 52, 30);
  moon.castShadow = true;
  moon.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
  const sc = moon.shadow.camera;
  sc.left = -48;
  sc.right = 48;
  sc.top = 48;
  sc.bottom = -48;
  sc.near = 10;
  sc.far = 220;
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.04;
  moon.shadow.radius = 3;
  scene.add(moon, moon.target);
  const rimLight = new THREE.DirectionalLight(0x7f9fe0, 0.6);
  rimLight.position.set(-50, 30, -80);
  scene.add(rimLight);
  // sodium floodlights on the pad, aimed up into the dish
  for (const [x, z] of [
    [6.5, 6.5],
    [-6.5, 5.5],
  ]) {
    const sp = new THREE.SpotLight(0xffa24a, hi ? 260 : 220, 60, 0.55, 0.8, 2);
    sp.position.set(x, 1.3, z);
    sp.target.position.set(0, 16, -2);
    scene.add(sp, sp.target);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.4, 0.5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.0, 0.5) })
    );
    head.position.set(x, 1.15, z);
    head.lookAt(0, 16, -2);
    scene.add(head);
  }
  const hutLamp = new THREE.PointLight(0xffa64d, 30, 26, 2);
  hutLamp.position.set(28, 3.6, -31);
  scene.add(hutLamp);
  const beaconLight = new THREE.PointLight(0xff3020, 0, 14, 2);
  scene.add(beaconLight);

  const mats = {
    steel: new THREE.MeshStandardMaterial({
      color: 0x9aa1a9,
      metalness: 0.7,
      roughness: 0.45,
      envMap,
      envMapIntensity: 0.45,
      normalMap: tiled(tex.fine, 3, 3),
      normalScale: new THREE.Vector2(0.4, 0.4),
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: 0x40464e,
      metalness: 0.6,
      roughness: 0.6,
      envMap,
      envMapIntensity: 0.3,
    }),
    paint: new THREE.MeshStandardMaterial({
      color: 0x8a9096,
      metalness: 0.2,
      roughness: 0.7,
      envMap,
      envMapIntensity: 0.25,
      normalMap: tiled(tex.corrugated, 2, 1),
      normalScale: new THREE.Vector2(0.6, 0.6),
    }),
    concrete: new THREE.MeshStandardMaterial({
      color: 0x55575a,
      roughness: 0.95,
      normalMap: tiled(tex.concrete, 4, 4),
      normalScale: new THREE.Vector2(0.8, 0.8),
    }),
    house: new THREE.MeshStandardMaterial({
      color: 0x4e545b,
      metalness: 0.3,
      roughness: 0.75,
      normalMap: tiled(tex.corrugated, 2, 1),
      normalScale: new THREE.Vector2(0.6, 0.6),
    }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.55, metalness: 0.3 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.8 }),
  };

  const terrain = buildTerrain(tex, hi);
  scene.add(terrain);
  scene.add(buildRocks(tex, hi ? 420 : 160));
  scene.add(buildAirglow());
  const fog = buildGroundFog(hi ? 3 : 2);
  scene.add(fog.group);

  const { dish, rippleMat, beaconMat } = buildDish(envMap, mats, hi);
  const { mount, turret } = buildMountAndTurret(mats);
  const tilt = new THREE.Group();
  tilt.position.y = 13;
  dish.position.y = 1.6;
  tilt.add(dish);
  turret.add(tilt);
  mount.add(turret);
  scene.add(mount);
  const warns: THREE.MeshBasicMaterial[] = [];
  turret.traverse((o) => {
    if (o.userData.warn)
      warns.push((o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material);
  });

  // Control building by the road, with lit windows
  const hut = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(8, 3.4, 5), mats.paint);
  body.position.y = 1.7;
  body.castShadow = true;
  body.receiveShadow = true;
  hut.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.3, 5.6), mats.darkSteel);
  roof.position.y = 3.55;
  roof.castShadow = true;
  hut.add(roof);
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.95, 0.42) });
  for (const x of [-2.4, -0.6, 2.2]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), winMat);
    w.position.set(x, 2.1, 2.51);
    hut.add(w);
  }
  const mast = struts(
    [[new THREE.Vector3(3.4, 3.6, -1.6), new THREE.Vector3(3.4, 9.5, -1.6)]],
    0.06,
    mats.steel
  );
  hut.add(mast);
  hut.position.set(30, heightAt(30, -36), -36);
  hut.rotation.y = -0.5;
  scene.add(hut);

  const streaks = buildStreaks(mobile ? 220 : 600);
  scene.add(streaks.lines);

  const focusWorld = new THREE.Vector3(),
    axisWorld = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  let aim: { az: number; el: number } | null = null;

  return {
    scene,
    // aim: azimuth/elevation in radians (az measured from -Z toward +X).
    // A 700-tonne dish does not snap: the drive follows its command with lag.
    point(az: number, el: number, dt: number, instant: boolean) {
      if (!aim || instant) aim = { az, el };
      else {
        const k = 1 - Math.exp(-dt * 1.3);
        aim.az += (az - aim.az) * k;
        aim.el += (el - aim.el) * k;
      }
      turret.rotation.y = -aim.az;
      tilt.rotation.x = -(Math.PI / 2 - aim.el);
    },
    update(t: number, beam: number) {
      rippleMat.uniforms.uTime.value = t;
      rippleMat.uniforms.uAmp.value = beam;
      streaks.mat.uniforms.uTime.value = t;
      streaks.mat.uniforms.uAmp.value = beam;
      fog.mats.forEach((m) => {
        m.uniforms.uTime.value = t;
      });
      dish.updateWorldMatrix(true, false);
      focusWorld.set(0, F, 0).applyMatrix4(dish.matrixWorld);
      dish.getWorldQuaternion(tmpQ);
      axisWorld.set(0, 1, 0).applyQuaternion(tmpQ);
      streaks.mat.uniforms.uFocus.value.copy(focusWorld);
      streaks.mat.uniforms.uAxis.value.copy(axisWorld);
      const blink = Math.pow(Math.max(0, Math.sin(t * 2.4)), 24);
      beaconMat.color.setRGB(0.3 + 5 * blink, 0.04 + 0.3 * blink, 0.03 + 0.2 * blink);
      const blink2 = Math.pow(Math.max(0, Math.sin(t * 2.4 + 1.6)), 24);
      warns.forEach((m) =>
        m.color.setRGB(0.25 + 3.5 * blink2, 0.03 + 0.2 * blink2, 0.02 + 0.1 * blink2)
      );
      beaconLight.intensity = 6 * blink;
      beaconLight.position.copy(focusWorld).addScaledVector(axisWorld, 1.8);
    },
  };
}
