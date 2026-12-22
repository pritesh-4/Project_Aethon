import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const MIX_FS = /* glsl */ `
uniform sampler2D tA, tB; uniform float uMix, uTime, uKind; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec4 a = texture2D(tA, vUv);
  if (uMix <= 0.0) { gl_FragColor = a; return; }
  vec4 b = texture2D(tB, vUv);
  vec3 col;
  if (uKind < 0.5) {
    float field = 0.65*n(vUv*vec2(3.0,2.0) + uTime*0.05) + 0.35*n(vUv*14.0);
    float e = uMix*1.25 - 0.12;
    float m = smoothstep(field - 0.07, field + 0.07, e);
    float edge = exp(-pow((field - e)*14.0, 2.0)) * (1.0 - abs(uMix*2.0-1.0));
    col = mix(a.rgb, b.rgb, m) + vec3(0.45,0.65,1.0)*edge*0.5;
  } else {
    // luma-keyed dissolve: the brightest parts of the next shot arrive first,
    // like light burning through as the camera drops out of orbit
    float lb = dot(b.rgb, vec3(0.2126,0.7152,0.0722));
    float m = smoothstep(0.0, 1.0, uMix*1.5 - 0.35 + clamp(lb,0.0,1.0)*0.5 + (n(vUv*5.0)-0.5)*0.12);
    col = mix(a.rgb, b.rgb, m) * (1.0 + 0.25*sin(3.14159*uMix));
  }
  gl_FragColor = vec4(col, 1.0);
}`;
export interface Shot {
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
}

/** Renders one shot, or two while one dissolves into the next. */
export class SceneMixPass extends Pass {
  a: Shot | null = null;
  b: Shot | null = null;
  mix = 0;
  readonly mat: THREE.ShaderMaterial;
  readonly rtA: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  private readonly quad: FullScreenQuad;

  constructor(mobile: boolean) {
    super();
    const opts = { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, opts);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tA: { value: this.rtA.texture },
        tB: { value: this.rtB.texture },
        uMix: { value: 0 },
        uTime: { value: 0 },
        uKind: { value: 0 },
      },
      vertexShader:
        'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: MIX_FS,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  override setSize(w: number, h: number) {
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget) {
    if (!this.a) return;
    renderer.setRenderTarget(this.rtA);
    renderer.clear();
    renderer.render(this.a.scene, this.a.cam);
    if (this.mix > 0 && this.b) {
      renderer.setRenderTarget(this.rtB);
      renderer.clear();
      renderer.render(this.b.scene, this.b.cam);
    }
    this.mat.uniforms.uMix.value = this.mix;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

/** Final look: slight colour fringe, vignette, grain and the fade-in. */
export const createGrade = (mobile: boolean) => ({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.045 },
    uCA: { value: mobile ? 0 : 1 },
    uVig: { value: 0.55 },
    uFade: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader:
    'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uCA, uVig, uFade; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c,c);
      vec2 off = c * r2 * 0.012 * uCA;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= mix(1.0, smoothstep(0.85, 0.15, r2*1.6), uVig);
      float g = h(vUv*uRes + fract(uTime*7.3)*91.7) - 0.5;
      col += g * uGrain * (1.0 - dot(col, vec3(0.33))*0.6);
      col *= uFade;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
