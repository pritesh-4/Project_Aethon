import * as THREE from 'three';
import { CAND_Z, IFOREST_X, IFOREST_Z, PLATE_Z } from './data.ts';
import { clamp01 } from './shared.ts';
import { skyWorldDir } from './sky.ts';

/** A camera position: film time, place, point to look at, field of view. */
interface Key {
  t: number;
  p: THREE.Vector3;
  l: THREE.Vector3;
  fov: number;
}

/** Direction of HIP 35136 in the film's sky. */
export const HIP = skyWorldDir(170.3427, 23.5149);

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hipH = V(HIP.x, 0, HIP.z).normalize();
const dishC = V(0, 15, 0);
const hipLook = dishC.clone().addScaledVector(HIP, 90);
const behind = hipH.clone().multiplyScalar(-1);
const side = V(-hipH.z, 0, hipH.x);

export const tracks = {
  groundOpen: [
    { t: 0.0, p: V(15, 2.4, 40), l: V(-7, 17, -34), fov: 38 },
    { t: 0.065, p: V(9.5, 3.2, 28), l: V(-4, 18, -26), fov: 40 },
    { t: 0.11, p: V(-20, 5, 20), l: V(2, 15, 2), fov: 42 },
    {
      t: 0.15,
      p: dishC.clone().addScaledVector(behind, 22).addScaledVector(side, 20).setY(3.5),
      l: dishC.clone().addScaledVector(HIP, 40),
      fov: 44,
    },
    {
      t: 0.19,
      p: dishC.clone().addScaledVector(behind, 25).addScaledVector(side, 15).setY(3),
      l: hipLook,
      fov: 42,
    },
    {
      t: 0.22,
      p: dishC.clone().addScaledVector(behind, 27).addScaledVector(side, 14).setY(3.2),
      l: hipLook.clone().add(V(0, 4, 0)),
      fov: 40,
    },
  ],
  groundEnd: [
    { t: 0.94, p: V(0, 4.5, 92), l: V(-6, 31, -60), fov: 48 },
    { t: 1.0, p: V(0, 5.5, 70), l: V(-6, 30, -60), fov: 46 },
  ],
  orbit: [
    { t: 0.17, p: V(2.6, 4.6, 11.4), l: V(-3, 1.5, 0), fov: 52 },
    { t: 0.215, p: V(3.6, 4.2, 12.8), l: V(-2.5, 1.2, 0), fov: 50 },
    { t: 0.26, p: V(12, 6.5, 24), l: V(0, 0.5, 0), fov: 44 },
    { t: 0.31, p: V(24, 9, 36), l: V(3, 1, 0), fov: 40 },
    { t: 0.38, p: V(30, 11, 42), l: V(4, 1, 0), fov: 38 },
  ],
  data: [
    { t: 0.33, p: V(0, 52, 80), l: V(0, 0, -160), fov: 50 },
    { t: 0.38, p: V(0, 30, 16), l: V(0, 2, -170), fov: 50 },
    { t: 0.43, p: V(7, 10, -170), l: V(0, 4, -330), fov: 56 },
    { t: 0.48, p: V(-7, 10, -375), l: V(0, 9.5, PLATE_Z), fov: 46 },
    { t: 0.535, p: V(-3, 10.5, PLATE_Z + 36), l: V(0, 9.8, PLATE_Z), fov: 40 },
    { t: 0.58, p: V(17, 7.5, PLATE_Z - 10), l: V(4, 2, PLATE_Z - 100), fov: 46 },
    { t: 0.63, p: V(9, 5, -478), l: V(2, 1.5, -570), fov: 46 },
    { t: 0.69, p: V(4, 3.4, -540), l: V(0.8, 1.2, -660), fov: 44 },
    { t: 0.745, p: V(1.5, 8, -690), l: V(IFOREST_X * 0.6, 13, IFOREST_Z), fov: 44 },
    {
      t: 0.775,
      p: V(IFOREST_X + 16.8, 10.5, IFOREST_Z + 58.5),
      l: V(IFOREST_X, 19.6, IFOREST_Z),
      fov: 44,
    },
    {
      t: 0.82,
      p: V(IFOREST_X + 16.0, 10.5, IFOREST_Z + 55.7),
      l: V(IFOREST_X, 19.4, IFOREST_Z),
      fov: 43,
    },
    { t: 0.838, p: V(6, 10, -772), l: V(2, 10.5, CAND_Z), fov: 42 },
    { t: 0.855, p: V(0, 10, CAND_Z + 46), l: V(0, 10, CAND_Z), fov: 42 },
    { t: 0.93, p: V(0.4, 10, CAND_Z + 40), l: V(0, 10, CAND_Z), fov: 40 },
    { t: 0.98, p: V(0.4, 10.2, CAND_Z + 36), l: V(0, 10, CAND_Z), fov: 38 },
  ],
} satisfies Record<string, Key[]>;

const _p = new THREE.Vector3();
const _l = new THREE.Vector3();

function catmull(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  t: number,
  out: THREE.Vector3
) {
  const t2 = t * t;
  const t3 = t2 * t;
  const at = (i: 0 | 1 | 2) => {
    const [w, x, y, z] = [a, b, c, d].map((v) => v.getComponent(i));
    return (
      0.5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t2 + (3 * x - w - 3 * y + z) * t3)
    );
  };
  return out.set(at(0), at(1), at(2));
}

/** Slow drift and pointer parallax; null keeps the camera still. */
export type Sway = { x: number; y: number; time: number } | null;

export function rig(cam: THREE.PerspectiveCamera, track: Key[], p: number, sway: Sway) {
  let i = 0;
  while (i < track.length - 2 && track[i + 1].t <= p) i++;
  const k0 = track[Math.max(0, i - 1)];
  const k1 = track[i];
  const k2 = track[i + 1];
  const k3 = track[Math.min(track.length - 1, i + 2)];
  let u = clamp01((p - k1.t) / (k2.t - k1.t));
  u = 0.55 * u + 0.45 * u * u * (3 - 2 * u);
  catmull(k0.p, k1.p, k2.p, k3.p, u, _p);
  catmull(k0.l, k1.l, k2.l, k3.l, u, _l);
  let fov = k1.fov + (k2.fov - k1.fov) * u;
  if (cam.aspect < 1) {
    // Portrait phones: keep most of the landscape framing's width.
    if (track === tracks.data) _p.sub(_l).multiplyScalar(1.3).add(_l);
    const h = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (16 / 9)) * 0.62;
    fov = Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h) / cam.aspect)));
  }
  if (sway) {
    const d = _p.distanceTo(_l);
    _p.x += (sway.x * 0.012 + Math.sin(sway.time * 0.21) * 0.004) * d;
    _p.y += (-sway.y * 0.008 + Math.sin(sway.time * 0.17 + 1) * 0.003) * d;
  }
  cam.position.copy(_p);
  cam.lookAt(_l);
  if (Math.abs(cam.fov - fov) > 0.01) {
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
}
