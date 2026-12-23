import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { HIP, rig, tracks, type Sway } from './cameras.ts';
import { createGrade, SceneMixPass, type Shot } from './composite.ts';
import { createData, PLATE_Z } from './data.ts';
import { createGround } from './ground.ts';
import { createOrbit } from './orbit.ts';
import { clamp01, ss, type GbtPlate, type SurfaceTextures } from './shared.ts';
import { createSky } from './sky.ts';

const ASSETS = '/landing';
/** Smallest gap between a label and the side of the screen, in pixels. */
const EDGE = 18;
const SURFACES = ['rock', 'grit', 'cracked', 'concrete', 'corrugated', 'fine', 'streaks'] as const;

/** 6 bytes per star: uint16 galactic l, uint16 b, uint8 magnitude, uint8 B-V. */
function decodeStars(buffer: ArrayBuffer) {
  const bytes = new DataView(buffer);
  const n = Math.floor(buffer.byteLength / 6);
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    out[i * 4] = (bytes.getUint16(o, true) / 65535) * Math.PI * 2;
    out[i * 4 + 1] = (bytes.getUint16(o + 2, true) / 65535) * Math.PI - Math.PI / 2;
    out[i * 4 + 2] = (bytes.getUint8(o + 4) / 255) * 10 - 1.5;
    out[i * 4 + 3] = (bytes.getUint8(o + 5) / 255) * 2.4 - 0.4;
  }
  return out;
}

async function loadAssets(mobile: boolean, onProgress: (percent: number) => void) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, done, total) => onProgress(Math.round((done / total) * 100));
  const textures = new THREE.TextureLoader(manager);
  const files = new THREE.FileLoader(manager).setResponseType('arraybuffer');
  const texture = async (name: string, srgb = false) => {
    const t = await textures.loadAsync(`${ASSETS}/${name}.webp`);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const file = async (name: string) => (await files.loadAsync(`${ASSETS}/${name}`)) as ArrayBuffer;

  const [milkyWay, day, night, clouds, spec, stars, gbt, ...surfaces] = await Promise.all([
    texture(mobile ? 'milky-way-2048' : 'milky-way-3840', true),
    texture('earth-day', true),
    texture('earth-night'),
    texture('earth-clouds'),
    texture('earth-spec'),
    file('stars-hip.bin'),
    file('gbt-hip35136.json'),
    ...SURFACES.map((name) => texture(`tex/n-${name}`)),
    // The candidate plate draws its captions on a canvas, which needs the font first.
    document.fonts.load('18px "IBM Plex Mono"'),
  ]);
  milkyWay.anisotropy = 4;
  day.anisotropy = 8;
  return {
    milkyWay,
    earth: { day, night, clouds, spec },
    stars: decodeStars(stars),
    gbt: JSON.parse(new TextDecoder().decode(gbt)) as GbtPlate,
    surfaces: Object.fromEntries(SURFACES.map((name, i) => [name, surfaces[i]])) as SurfaceTextures,
  };
}

export interface Film {
  /** Draws film position p. `dt` and `time` are in seconds. */
  render(p: number, dt: number, time: number, sway: Sway): void;
  resize(): void;
  dispose(): void;
}

/**
 * Builds the four sets (dish site, Earth, signal plain, candidate) and draws them
 * into a new canvas inside `stage`. `label` finds the overlay element for a name.
 */
export async function createFilm(
  stage: HTMLElement,
  label: (name: string) => HTMLElement,
  mobile: boolean,
  onProgress: (percent: number) => void
): Promise<Film> {
  // Created first, so a browser without WebGL 2 fails before anything is downloaded.
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
  });
  const release = () => {
    renderer.dispose();
    renderer.forceContextLoss(); // frees every texture, buffer and shader at once
    renderer.domElement.remove();
  };
  // Without a graphics card the browser draws on the processor, at under 1 frame per second.
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const device = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|softpipe|basic render/i.test(device)) {
    release();
    throw new Error(`No graphics hardware (${device})`);
  }
  let assets: Awaited<ReturnType<typeof loadAssets>>;
  try {
    assets = await loadAssets(mobile, onProgress);
  } catch (error) {
    release();
    throw error;
  }
  let dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // the check blocks until compiled
  stage.append(renderer.domElement);

  // Sky reflections for the dish: prefilter the Milky Way into an environment map.
  const { milkyWay, stars, gbt, surfaces } = assets;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(milkyWay).texture;
  pmrem.dispose();

  const sky = (exposure: number, glow: number, stars_ = 1) => {
    const s = createSky({ texture: milkyWay, stars, mobile });
    s.skyMat.uniforms.uExposure.value = exposure;
    s.skyMat.uniforms.uGlow.value = glow;
    s.starMat.uniforms.uBright.value = stars_;
    return s;
  };
  const ground = createGround({ envMap, tex: surfaces, mobile });
  const orbit = createOrbit({ tex: assets.earth, mobile });
  const data = createData({ gbt, mobile, tex: surfaces, envMap });
  const shot = (scene: THREE.Scene, near: number, s: ReturnType<typeof createSky>) => {
    scene.add(s.group);
    return { scene, cam: new THREE.PerspectiveCamera(45, 1, near, 5000), sky: s };
  };
  const G = shot(ground.scene, 0.1, sky(0.52, 0.12));
  const O = shot(orbit.scene, 0.05, sky(0.34, 0.25));
  const D = shot(data.scene, 0.1, sky(0.34, 0.12, 0.85));

  const { outAvg, innerAvg } = data.forest.f;
  label('forestText').textContent =
    `Isolation Forest, one of three detectors, on toy points: the outlier is cut off after about ` +
    `${Math.round(outAvg)} splits, a point in the crowd after about ${Math.round(innerAvg)}.`;

  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  );
  const mixPass = new SceneMixPass(mobile);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.72, 0.55, 0.82);
  const grade = new ShaderPass(createGrade(mobile));
  for (const pass of [mixPass, bloom, new OutputPass(), grade]) composer.addPass(pass);

  const labelled = (name: string) => {
    const el = label(name);
    return { el, text: el.querySelector<HTMLElement>('.text'), left: 0, width: 0 };
  };
  const labels = {
    star: labelled('star'),
    leo: labelled('leo'),
    geo: labelled('geo'),
    ground: labelled('ground'),
    plate: labelled('plate'),
    forest: labelled('forest'),
    lock: labelled('lock'),
  };
  let width = 1;
  let height = 1;
  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    for (const { cam } of [G, O, D]) {
      cam.aspect = width / height;
      cam.updateProjectionMatrix();
    }
    data.layout(width < height);
    grade.uniforms.uRes.value.set(width * dpr, height * dpr);
    for (const l of Object.values(labels)) {
      l.left = l.text?.offsetLeft ?? 0;
      l.width = l.text?.offsetWidth ?? 0;
    }
  }

  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  /** Screen position of a point in the scene, or null when it is out of view. */
  function project(world: THREE.Vector3, cam: THREE.Camera) {
    _v.copy(world).project(cam);
    if (_v.z >= 1 || Math.abs(_v.x) >= 1.2 || Math.abs(_v.y) >= 1.2) return null;
    return [(_v.x * 0.5 + 0.5) * width, (-_v.y * 0.5 + 0.5) * height];
  }
  /** Puts a label on a point in the scene and keeps its text inside the screen. */
  function place(
    name: keyof typeof labels,
    world: THREE.Vector3,
    cam: THREE.Camera,
    alpha: number
  ) {
    const { el, text, left, width: textWidth } = labels[name];
    const at = alpha > 0.01 ? project(world, cam) : null;
    el.style.opacity = at ? alpha.toFixed(3) : '0';
    if (!at) return null;
    el.style.transform = `translate3d(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px, 0)`;
    if (text) {
      const x = at[0] + left;
      const inside = Math.max(EDGE, Math.min(width - EDGE - textWidth, x));
      text.style.translate = `${(inside - x).toFixed(1)}px`;
    }
    return at;
  }
  const lockBox = label('lockBox');
  const plateCorner = new THREE.Vector3(-15.3, 2.2, PLATE_Z);

  const hipAz = Math.atan2(HIP.x, -HIP.z);
  const hipEl = Math.asin(HIP.y);
  let frames = 0;
  let slowFrames = 0;
  resize();

  function render(p: number, dt: number, time: number, sway: Sway) {
    // Lower the resolution if the device struggles during the first seconds.
    if (++frames > 90 && frames < 400) {
      if (dt > 0.034) slowFrames++;
      if (slowFrames > 60 && dpr > 1) {
        dpr = Math.max(1, dpr - 0.5);
        slowFrames = 0;
        resize();
      }
    }

    // Which sets are on screen, and how far one has dissolved into the next.
    let a: Shot = G;
    let b: Shot | null = null;
    let mix = 0;
    if (p >= 0.978) a = G;
    else if (p >= 0.94) [a, b, mix] = [D, G, ss(0.94, 0.978, p)];
    else if (p >= 0.38) a = D;
    else if (p >= 0.328) [a, b, mix] = [O, D, ss(0.328, 0.38, p)];
    else if (p >= 0.222) a = O;
    else if (p >= 0.178) [a, b, mix] = [G, O, ss(0.178, 0.222, p)];
    mixPass.a = a;
    mixPass.b = b;
    mixPass.mix = mix;
    mixPass.mat.uniforms.uKind.value = b === D ? 1 : 0;
    mixPass.mat.uniforms.uTime.value = time;

    const film = (s: typeof G, track: Parameters<typeof rig>[1]) => {
      rig(s.cam, track, p, sway);
      s.sky.follow(s.cam.position);
      s.sky.update(time, dpr);
    };
    if (a === G || b === G) {
      const end = p > 0.9;
      const slew = end ? 0 : ss(0.085, 0.165, p);
      const parkAz = THREE.MathUtils.degToRad(-22 + 3 * Math.sin(time * 0.05));
      const parkEl = THREE.MathUtils.degToRad(44);
      const turn = Math.atan2(Math.sin(hipAz - parkAz), Math.cos(hipAz - parkAz));
      ground.point(parkAz + turn * slew, parkEl + (hipEl - parkEl) * slew, dt, !sway);
      film(G, end ? tracks.groundEnd : tracks.groundOpen);
      ground.update(time, end ? 0.25 * ss(0.97, 1, p) : ss(0.05, 0.1, p) * (1 - ss(0.175, 0.2, p)));
    }
    if (a === O || b === O) {
      film(O, tracks.orbit);
      orbit.update(time, { pingAmp: ss(0.205, 0.245, p), dpr });
    }
    if (a === D || b === D) {
      film(D, tracks.data);
      const quiet = ss(0.6, 0.71, p);
      data.update(time, {
        known: ss(0.335, 0.4, p) * (1 - 0.95 * quiet),
        noise: (0.35 + 0.65 * ss(0.4, 0.47, p)) * (1 - 0.88 * quiet),
        hero: ss(0.56, 0.66, p),
        heroTube: ss(0.6, 0.68, p) * (1 - ss(0.84, 0.9, p)),
        camZ: D.cam.position.z,
        dust: ss(0.38, 0.43, p) * (1 - ss(0.56, 0.64, p)),
        plate: ss(0.445, 0.485, p) * (1 - ss(0.56, 0.595, p)),
        forest: ss(0.745, 0.77, p) * (1 - ss(0.82, 0.838, p)),
        forestP: clamp01((p - 0.768) / 0.05),
        cand: ss(0.835, 0.865, p),
        dpr,
      });
    }

    // Labels that follow things in the scene.
    const starAlpha = b ? 0 : ss(0.15, 0.17, p) * (1 - ss(0.185, 0.2, p));
    place('star', _w.copy(G.cam.position).addScaledVector(HIP, 600), G.cam, starAlpha);
    const orbitAlpha = a === O ? ss(0.225, 0.25, p) * (1 - ss(0.315, 0.33, p)) : 0;
    for (const name of ['leo', 'geo', 'ground'] as const) {
      place(name, orbit.anchors[name].getWorldPosition(_w), O.cam, orbitAlpha);
    }
    const inData = (alpha: number) => (a === D ? alpha : 0);
    const plateAlpha = inData(ss(0.485, 0.505, p) * (1 - ss(0.555, 0.575, p)));
    place('plate', plateCorner, D.cam, plateAlpha);
    const forestAlpha = inData(ss(0.79, 0.8, p) * (1 - ss(0.82, 0.832, p)));
    place('forest', data.forest.group.localToWorld(_w.set(0, -7.9, 0)), D.cam, forestAlpha);
    // Corner marks around the simulated trace on the candidate display.
    const centre = data.cand.group.position;
    const topLeft = place(
      'lock',
      _w.set(centre.x - 1.9, centre.y + 3.9, centre.z),
      D.cam,
      inData(ss(0.88, 0.9, p))
    );
    const bottomRight = project(_w.set(centre.x + 1.9, centre.y - 3.9, centre.z), D.cam);
    if (topLeft && bottomRight) {
      const pulse = sway ? Math.sin(time * 3) * 3 : 0;
      lockBox.style.inset = `${-pulse}px auto auto ${-pulse}px`;
      lockBox.style.width = `${bottomRight[0] - topLeft[0] + pulse * 2}px`;
      lockBox.style.height = `${bottomRight[1] - topLeft[1] + pulse * 2}px`;
    }

    grade.uniforms.uTime.value = time;
    grade.uniforms.uGrain.value = sway ? 0.045 : 0.02;
    grade.uniforms.uFade.value = sway ? Math.min(1, grade.uniforms.uFade.value + dt / 2.2) : 1;
    composer.render(dt);
  }

  // Prepare everything behind the loading screen, or the film would freeze on the first
  // look at each set. Shaders compile in parallel, for the target they will draw into.
  renderer.setRenderTarget(mixPass.rtA);
  await Promise.all([G, O, D].map(({ scene, cam }) => renderer.compileAsync(scene, cam)));
  for (const p of [0.26, 0.36, 0.5, 0.68, 0.79, 0.89, 0]) render(p, 0, 0, null);
  grade.uniforms.uFade.value = 0;
  frames = 0;

  return {
    render,
    resize,
    dispose() {
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
      release();
    },
  };
}
