// Set 2: Earth at night from orbit (NASA imagery). City lights mark where
// people transmit; satellite shells and the geostationary belt are drawn as
// illustrative populations of known emitters.
import * as THREE from 'three';
import { canvas2d } from './shared.ts';

const EARTH_VS = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const EARTH_FS = /* glsl */ `
uniform sampler2D uDay, uNight, uSpec, uClouds;
uniform vec3 uSun; uniform float uCityGain;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  float ndl = dot(N, uSun);
  float day = smoothstep(-0.06, 0.25, ndl);
  vec3 dayCol = texture2D(uDay, vUv).rgb * (0.08 + 1.25*max(ndl,0.0));
  float city = texture2D(uNight, vUv).r;
  city = pow(city, 1.35);
  float cloudShadow = texture2D(uClouds, vUv + vec2(0.0008, 0.0)).r;
  vec3 cityCol = vec3(1.0, 0.66, 0.32) * city * uCityGain * (1.0 - day) * (1.0 - 0.6*cloudShadow);
  float spec = texture2D(uSpec, vUv).r;
  vec3 H = normalize(uSun + V);
  float glint = pow(max(dot(N,H),0.0), 60.0) * spec * day * 1.6;
  vec3 col = dayCol * day + cityCol + vec3(1.0,0.86,0.66)*glint;
  // moonlit night side, very faint
  col += texture2D(uDay, vUv).rgb * 0.012 * (1.0-day);
  float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
  vec3 rim = mix(vec3(1.0,0.45,0.2), vec3(0.3,0.55,1.0), smoothstep(-0.1,0.4,ndl));
  col += rim * fres * smoothstep(-0.35, 0.3, ndl) * 0.9;
  gl_FragColor = vec4(col, 1.0);
}`;
const CLOUD_FS = /* glsl */ `
uniform sampler2D uClouds; uniform vec3 uSun;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vec3 N=normalize(vN); float ndl=dot(N,uSun); float c=texture2D(uClouds,vUv).r;
  float lit = smoothstep(-0.08,0.35,ndl);
  vec3 col = mix(vec3(0.03,0.04,0.06), vec3(1.0,0.97,0.94), lit) * c;
  gl_FragColor = vec4(col, c*(0.25+0.7*lit)); }`;
const ATMO_FS = /* glsl */ `
uniform vec3 uSun; uniform vec3 uC; uniform float uR, uRa; varying vec3 vN; varying vec3 vW;
void main(){
  // closest approach of the view ray to the planet centre: a thin limb glow
  vec3 rd = normalize(vW - cameraPosition);
  float tc = dot(uC - cameraPosition, rd);
  vec3 cp = cameraPosition + rd*tc;
  float d = length(cp - uC);
  if (d < uR) discard;
  float h = clamp((d - uR) / (uRa - uR), 0.0, 1.0);
  float f = pow(1.0 - h, 3.2);
  float lit = dot(normalize(cp - uC), uSun);
  float day = smoothstep(-0.35, 0.45, lit);
  vec3 col = mix(vec3(1.0,0.42,0.16), vec3(0.28,0.58,1.0), day) * f * (0.08 + 1.9*day);
  gl_FragColor = vec4(col, 1.0); }`;

const SAT_VS = /* glsl */ `
attribute vec4 aOrb;   // radius, inclination, raan, phase
attribute vec2 aTrail; // trail index 0..1, speed
attribute float aKind;
uniform float uTime, uAmp, uScale;
varying float vA; varying float vKind;
void main(){
  float r = aOrb.x; float inc = aOrb.y; float raan = aOrb.z;
  float M = aOrb.w + uTime*aTrail.y - aTrail.x*0.22*aTrail.y*6.0;
  vec3 p = vec3(cos(M)*r, 0.0, sin(M)*r);
  // inclination about X, then node rotation about Y
  p = vec3(p.x, -p.z*sin(inc), p.z*cos(inc));
  p = vec3(p.x*cos(raan) + p.z*sin(raan), p.y, -p.x*sin(raan) + p.z*cos(raan));
  vec4 mv = modelViewMatrix*vec4(p,1.0);
  gl_Position = projectionMatrix*mv;
  float head = 1.0 - aTrail.x;
  gl_PointSize = uScale * (aTrail.x < 0.01 ? 5.0 : 2.8) * (26.0 / -mv.z);
  vA = pow(head, 1.6) * uAmp * 1.3;
  vKind = aKind;
}`;
const SAT_FS = /* glsl */ `
varying float vA; varying float vKind;
void main(){ vec2 p = gl_PointCoord-0.5; float a = exp(-dot(p,p)*14.0)*vA; if(a<0.004) discard;
  vec3 c = mix(vec3(0.55,0.78,1.0), vec3(0.75,0.9,1.0), vKind);
  gl_FragColor = vec4(c*a*1.4, a); }`;

const PING_VS = /* glsl */ `
attribute vec3 aPos; attribute float aSeed;
uniform float uTime, uAmp, uScale; varying float vA; varying float vPh;
void main(){ vec4 mv = modelViewMatrix*vec4(aPos,1.0); gl_Position = projectionMatrix*mv;
  float ph = fract(uTime*0.35 + aSeed); vPh = ph;
  gl_PointSize = uScale * (4.0 + 70.0*ph) * (14.0/ -mv.z);
  vA = uAmp * (1.0-ph); }`;
const PING_FS = /* glsl */ `
varying float vA; varying float vPh;
void main(){ vec2 p = gl_PointCoord-0.5; float r = length(p)*2.0; float ring = exp(-pow((r-0.85)*12.0,2.0)) + exp(-r*r*40.0)*0.8;
  float a = ring*vA; if(a<0.004) discard; gl_FragColor = vec4(vec3(1.0,0.72,0.38)*a*1.5, a); }`;

function cityPoints(image: CanvasImageSource, n: number) {
  // Sample real bright city pixels from the NASA night-lights map.
  const w = 512,
    h = 256;
  const c = canvas2d(w, h, { willReadFrequently: true });
  c.drawImage(image, 0, 0, w, h);
  const d = c.getImageData(0, 0, w, h).data;
  const cand: [number, number, number][] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = d[(y * w + x) * 4];
      if (v > 150) cand.push([x, y, v]);
    }
  cand.sort(() => Math.random() - 0.5);
  return cand.slice(0, n).map(([x, y]) => {
    const lon = (x / w) * Math.PI * 2 - Math.PI,
      lat = Math.PI / 2 - (y / h) * Math.PI;
    return [lon, lat];
  });
}

export function createOrbit({
  tex,
  mobile,
}: {
  tex: Record<'day' | 'night' | 'spec' | 'clouds', THREE.Texture>;
  mobile: boolean;
}) {
  const scene = new THREE.Scene();
  const sun = new THREE.Vector3(-0.78, 0.2, -0.6).normalize();
  const earth = new THREE.Group();
  earth.rotation.z = 0.41;
  scene.add(earth);
  const spin = new THREE.Group();
  earth.add(spin);

  const R = 10;
  const sphereGeo = new THREE.SphereGeometry(R, mobile ? 96 : 160, mobile ? 64 : 100);
  const earthMat = new THREE.ShaderMaterial({
    vertexShader: EARTH_VS,
    fragmentShader: EARTH_FS,
    uniforms: {
      uDay: { value: tex.day },
      uNight: { value: tex.night },
      uSpec: { value: tex.spec },
      uClouds: { value: tex.clouds },
      uSun: { value: sun },
      uCityGain: { value: 2.4 },
    },
  });
  spin.add(new THREE.Mesh(sphereGeo, earthMat));
  const cloudMat = new THREE.ShaderMaterial({
    vertexShader: EARTH_VS,
    fragmentShader: CLOUD_FS,
    uniforms: { uClouds: { value: tex.clouds }, uSun: { value: sun } },
    transparent: true,
    depthWrite: false,
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.008, 96, 64), cloudMat);
  spin.add(clouds);
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.045, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: EARTH_VS,
      fragmentShader: ATMO_FS,
      uniforms: {
        uSun: { value: sun },
        uC: { value: new THREE.Vector3() },
        uR: { value: R },
        uRa: { value: R * 1.045 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    })
  );
  earth.add(atmo);

  // Satellite shells (illustrative) with short trails
  const shells = [
    { r: 10.75, inc: 0.93, planes: 22, per: 14, speed: 0.11, kind: 0 },
    { r: 11.1, inc: 1.69, planes: 12, per: 10, speed: 0.1, kind: 0 },
    { r: 11.6, inc: 1.2, planes: 8, per: 9, speed: 0.085, kind: 0 },
    { r: 17.2, inc: 0.0, planes: 1, per: 70, speed: 0.02, kind: 1 },
  ];
  const trail = mobile ? 5 : 9;
  const orb: number[] = [],
    tr: number[] = [],
    kind: number[] = [];
  for (const s of shells) {
    for (let p = 0; p < s.planes; p++) {
      const raan = (p / s.planes) * Math.PI * 2;
      for (let k = 0; k < s.per; k++) {
        const ph = (k / s.per) * Math.PI * 2 + p * 0.37;
        for (let j = 0; j < trail; j++) {
          orb.push(s.r, s.inc, raan, ph);
          tr.push(j / trail, s.speed);
          kind.push(s.kind);
        }
      }
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((orb.length / 4) * 3), 3));
  sg.setAttribute('aOrb', new THREE.BufferAttribute(new Float32Array(orb), 4));
  sg.setAttribute('aTrail', new THREE.BufferAttribute(new Float32Array(tr), 2));
  sg.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kind), 1));
  const satMat = new THREE.ShaderMaterial({
    vertexShader: SAT_VS,
    fragmentShader: SAT_FS,
    uniforms: { uTime: { value: 0 }, uAmp: { value: 1 }, uScale: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sats = new THREE.Points(sg, satMat);
  sats.frustumCulled = false;
  earth.add(sats);

  // Ground transmitter pings at real city-light locations
  const pts = cityPoints(tex.night.image as CanvasImageSource, mobile ? 60 : 140);
  const pp = new Float32Array(pts.length * 3),
    ps = new Float32Array(pts.length);
  pts.forEach(([lon, lat], i) => {
    // match SphereGeometry UV mapping (u=0 at -X going toward +Z)
    const phi = lon + Math.PI,
      th = Math.PI / 2 - lat;
    const x = -R * 1.002 * Math.cos(phi) * Math.sin(th);
    const y = R * 1.002 * Math.cos(th);
    const z = R * 1.002 * Math.sin(phi) * Math.sin(th);
    pp.set([x, y, z], i * 3);
    ps[i] = Math.random();
  });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp.slice(), 3));
  pg.setAttribute('aPos', new THREE.BufferAttribute(pp, 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(ps, 1));
  const pingMat = new THREE.ShaderMaterial({
    vertexShader: PING_VS,
    fragmentShader: PING_FS,
    uniforms: { uTime: { value: 0 }, uAmp: { value: 0 }, uScale: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pings = new THREE.Points(pg, pingMat);
  pings.frustumCulled = false;
  spin.add(pings);

  // Anchors for projected labels
  const anchors = {
    leo: new THREE.Object3D(),
    geo: new THREE.Object3D(),
    ground: new THREE.Object3D(),
  };
  anchors.leo.position.set(-7.6, 7.8, 2.5);
  anchors.geo.position.set(15.5, 4.8, 6.2);
  earth.add(anchors.leo, anchors.geo);
  anchors.ground.position.set(3.2, 2.4, 9.3);
  earth.add(anchors.ground);

  return {
    scene,
    anchors,
    update(t: number, { pingAmp, dpr }: { pingAmp: number; dpr: number }) {
      spin.rotation.y = -1.9 + t * 0.012;
      clouds.rotation.y = t * 0.002;
      satMat.uniforms.uTime.value = t;
      satMat.uniforms.uScale.value = dpr;
      pingMat.uniforms.uTime.value = t;
      pingMat.uniforms.uAmp.value = pingAmp;
      pingMat.uniforms.uScale.value = dpr;
    },
  };
}
