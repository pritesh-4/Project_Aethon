// Real sky: Gaia EDR3 Milky Way render (equirectangular, galactic coordinates)
// plus the Hipparcos catalogue stars, both placed with the same galactic mapping.
import * as THREE from 'three';

// Galactic (l, b) -> unrotated world direction. The sky group rotation then
// places the galactic centre low on the left-front horizon for the hero shot.
export function galDir(l: number, b: number, out = new THREE.Vector3()) {
  const cb = Math.cos(b);
  return out.set(cb * Math.cos(l), Math.sin(b), -cb * Math.sin(l));
}

// Rotation chosen offline so the Milky Way arches diagonally over the dish
// and HIP 35136 sits ~16 deg above the horizon behind it.
const R = [
  -0.420303, 0.741378, 0.523168, 0.104528, 0.612289, -0.783694, -0.901343, -0.274703, -0.334842,
];
export const SKY_ROTATION = new THREE.Matrix4().set(
  R[0],
  R[1],
  R[2],
  0,
  R[3],
  R[4],
  R[5],
  0,
  R[6],
  R[7],
  R[8],
  0,
  0,
  0,
  0,
  1
);

const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FS = /* glsl */ `
uniform sampler2D uMap;
uniform float uExposure, uSat, uGlow;
uniform vec3 uTint;
varying vec3 vDir;
const float PI = 3.141592653589793;
void main(){
  vec3 d = normalize(vDir);
  vec3 g = vec3(d.x, -d.z, d.y);
  float l = atan(g.y, g.x);
  float b = asin(clamp(g.z, -1.0, 1.0));
  vec2 uv = vec2(0.5 - l / (2.0 * PI), 0.5 + b / PI);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= sign(dx.x) * step(0.5, abs(dx.x));
  dy.x -= sign(dy.x) * step(0.5, abs(dy.x));
  vec3 c = textureGrad(uMap, uv, dx, dy).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(lum), c, uSat) * uTint;
  // lift the faint disk light a touch so the band reads as a volume
  c += uGlow * pow(lum, 1.6) * vec3(0.55, 0.62, 0.8);
  gl_FragColor = vec4(c * uExposure, 1.0);
}`;

const STAR_VS = /* glsl */ `
attribute vec2 aLB;
attribute float aMag;
attribute float aBV;
uniform float uScale, uTime, uLimit, uBright;
varying vec3 vCol;
varying float vA;
varying float vCross;
vec3 bvColor(float bv){
  vec3 c1 = vec3(0.62, 0.73, 1.0);
  vec3 c2 = vec3(0.95, 0.96, 1.0);
  vec3 c3 = vec3(1.0, 0.89, 0.72);
  vec3 c4 = vec3(1.0, 0.68, 0.42);
  if (bv < 0.0) return mix(c1, c2, clamp(bv + 0.35, 0.0, 0.35) / 0.35);
  if (bv < 0.65) return mix(c2, c3, bv / 0.65);
  return mix(c3, c4, clamp((bv - 0.65) / 1.0, 0.0, 1.0));
}
void main(){
  float cb = cos(aLB.y);
  vec3 dir = vec3(cb * cos(aLB.x), sin(aLB.y), -cb * sin(aLB.x));
  vec4 mv = modelViewMatrix * vec4(dir * 800.0, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 0.99999;
  float flux = pow(10.0, -0.4 * (aMag - 1.0));
  float vis = step(aMag, uLimit);
  float h = fract(sin(dot(aLB, vec2(12.9898, 78.233))) * 43758.5453);
  float tw = 0.82 + 0.18 * sin(uTime * (1.2 + 2.5 * h) + h * 40.0);
  gl_PointSize = clamp(uScale * (1.6 + 5.5 * sqrt(flux)), 1.0, 26.0 * uScale) * vis;
  vA = clamp(0.25 + 1.3 * sqrt(flux), 0.0, 1.6) * tw * vis * uBright;
  vCross = smoothstep(2.2, 0.0, aMag);
  vCol = bvColor(aBV);
}`;
const STAR_FS = /* glsl */ `
varying vec3 vCol;
varying float vA;
varying float vCross;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p);
  float core = exp(-r * r * 160.0);
  float halo = exp(-r * r * 22.0) * 0.35;
  float spikes = vCross * (exp(-abs(p.x) * 90.0) + exp(-abs(p.y) * 90.0)) * smoothstep(0.5, 0.0, r) * 0.45;
  float a = (core + halo + spikes) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol * a, a);
}`;

export function createSky({
  texture,
  stars: all,
  mobile,
}: {
  texture: THREE.Texture;
  /** l, b, magnitude and B-V for each star, brightest first. */
  stars: Float32Array;
  mobile: boolean;
}) {
  const group = new THREE.Group();
  group.setRotationFromMatrix(SKY_ROTATION);

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VS,
    fragmentShader: SKY_FS,
    uniforms: {
      uMap: { value: texture },
      uExposure: { value: 0.9 },
      uSat: { value: 0.92 },
      uGlow: { value: 0.25 },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 32), skyMat);
  sphere.frustumCulled = false;
  sphere.renderOrder = -10;
  group.add(sphere);

  const n = all.length / 4;
  const count = mobile ? Math.min(n, 14000) : n;
  const lb = new Float32Array(count * 2),
    mag = new Float32Array(count),
    bv = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    lb[i * 2] = all[i * 4];
    lb[i * 2 + 1] = all[i * 4 + 1];
    mag[i] = all[i * 4 + 2];
    bv[i] = all[i * 4 + 3];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aLB', new THREE.BufferAttribute(lb, 2));
  geo.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  geo.setAttribute('aBV', new THREE.BufferAttribute(bv, 1));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VS,
    fragmentShader: STAR_FS,
    uniforms: {
      uScale: { value: 1 },
      uTime: { value: 0 },
      uLimit: { value: mobile ? 7.0 : 8.0 },
      uBright: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(geo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  return {
    group,
    skyMat,
    starMat,
    /** Keeps the sky centred on the camera, so it never gets closer. */
    follow(position: THREE.Vector3) {
      group.position.copy(position);
    },
    update(t: number, dpr: number) {
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uScale.value = dpr;
    },
  };
}

// World direction of a catalogue position after the sky rotation.
export function skyWorldDir(lDeg: number, bDeg: number) {
  return galDir(THREE.MathUtils.degToRad(lDeg), THREE.MathUtils.degToRad(bDeg))
    .applyMatrix4(SKY_ROTATION)
    .normalize();
}
