// The intros' lens. What is far away is drawn on its own, half as large, and goes soft in one
// step; the robot and what is near it are drawn sharp in front. That is the depth of a real
// lens for the price of one small picture. Then the glow of what is really bright, and the
// colors. `low`: straight onto the canvas, without any of it.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ArenaBloomPass } from '../renderer';
import { canvasLike } from '../replay-solo';
import { large } from '../shine';
import { compiled, compiledFor, fullScreen, painted } from '../warm';
import type { Grade } from './types';

const AT_ONCE = 3;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const PLAIN = { depthTest: false, depthWrite: false, toneMapped: false } as const;
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, ...PLAIN, ...more }));
const uniforms = (q: FullScreenQuad) => (q.material as THREE.ShaderMaterial).uniforms;

export const GRADE: Grade = { exposure: 1, contrast: 1.12, sat: 1.06, shadows: '#000000', lights: '#ffffff', corners: 0.35, bloom: 0.6 };

export type Drawn = {
  back: THREE.Scene;
  front: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  blur: number;
  grade: Grade;
  flash: THREE.Color; // added to everything
  fade: number; // 0 = black
  ink: number; // 1 = drawn: ink lines, a few tones, dots in the shade
  mirror: { map: { value: THREE.Texture | null }; matrix: { value: THREE.Matrix4 }; hide: THREE.Object3D[] } | null;
};

export class IntroLens {
  private a: THREE.WebGLRenderTarget | null = null;
  private b: THREE.WebGLRenderTarget | null = null;
  private front: THREE.WebGLRenderTarget | null = null;
  private wet: THREE.WebGLRenderTarget | null = null;
  private bloom: ArenaBloomPass | null = null;
  private w = 0;
  private h = 0;
  // Two turns of a disc: the second one, smaller, fills what the first left open.
  private readonly soft = pass(
    { t: { value: null }, r: { value: new THREE.Vector2() }, turn: { value: 0 } },
    `uniform sampler2D t; uniform vec2 r; uniform float turn; varying vec2 vUv;
    void main() {
      vec3 c = vec3(0.0); float n = 0.0;
      for (int i = 0; i < 24; i++) {
        float q = sqrt((float(i) + 0.5) / 24.0), a = float(i) * 2.399963 + turn;
        vec3 s = min(texture2D(t, vUv + r * q * vec2(cos(a), sin(a))).rgb, vec3(12.0));
        float w = 1.0 + 0.6 * max(s.r, max(s.g, s.b)); // lights win over what is between them
        c += s * w; n += w;
      }
      gl_FragColor = vec4(c / n, 1.0);
    }`,
  );
  private readonly copy = pass({ t: { value: null } }, 'uniform sampler2D t; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }');
  private readonly finish = pass(
    {
      t: { value: null }, exposure: { value: 1 }, contrast: { value: 1 }, sat: { value: 1 }, corners: { value: 0 }, fade: { value: 1 }, aspect: { value: 1 }, seed: { value: 0 }, ink: { value: 0 }, px: { value: new THREE.Vector2() },
      shadows: { value: new THREE.Color() }, lights: { value: new THREE.Color() }, flash: { value: new THREE.Color() },
    },
    `uniform sampler2D t; uniform float exposure, contrast, sat, corners, fade, aspect, seed, ink; uniform vec2 px; uniform vec3 shadows, lights, flash; varying vec2 vUv;
    vec3 fit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c) { // three's own curve (tonemapping_pars_fragment), as in the match
      const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      return clamp(o * fit(i * (c / 0.6)), 0.0, 1.0);
    }
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float lum(vec2 o) { vec3 c = texture2D(t, vUv + o * px).rgb * exposure; return sqrt(clamp(dot(c, vec3(0.3, 0.55, 0.15)), 0.0, 1.0)); }
    vec3 drawn(vec3 c) {
      float w = max(1.0, 1.0 / px.y / 760.0);
      float l = lum(vec2(0.0)), a = lum(vec2(w, 0.0)) - lum(vec2(-w, 0.0)), b = lum(vec2(0.0, w)) - lum(vec2(0.0, -w)), d = lum(vec2(w)) - lum(vec2(-w)), e = lum(vec2(w, -w)) - lum(vec2(-w, w));
      float line = smoothstep(0.16, 0.3, sqrt(a * a + b * b + 0.5 * (d * d + e * e)));
      vec2 q = mat2(0.7071, 0.7071, -0.7071, 0.7071) * gl_FragCoord.xy / (w * 6.4);
      float dot0 = length(fract(q) - 0.5) * 1.35;
      vec3 full = c / max(l, 0.02); // the color without its shade
      float shade = l < 0.17 ? 0.0 : l < 0.62 ? mix(0.42, 0.8, step(dot0, 0.95 - (0.62 - l) * 1.7)) : l < 0.9 ? 0.86 : 1.0;
      return mix(full * shade * shade * 0.95 * step(0.17, l), vec3(0.0), line);
    }
    void main() {
      vec3 c = texture2D(t, vUv).rgb + flash;
      if (ink > 0.5) c = drawn(c);
      c = aces(c * exposure);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, sat) * lights + shadows * (1.0 - l) * (1.0 - l);
      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast - 1.0);
      vec2 p = (vUv - 0.5) * vec2(min(1.0, aspect), min(1.0, 1.0 / aspect)) * 2.0;
      c *= 1.0 - corners * smoothstep(0.35, 1.45, length(p));
      c += (h(gl_FragCoord.xy + seed * 61.7) - 0.5) * 0.016; // dark walls don't show steps
      gl_FragColor = vec4(c * fade, 1.0);
    }`,
  );
  private readonly look = new THREE.PerspectiveCamera();
  private readonly size = new THREE.Vector2();
  private frame = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, readonly low = false, private readonly samples = 4) {}

  private fit(tiny = false): void {
    if (tiny) this.size.set(64, 36);
    else this.renderer.getDrawingBufferSize(this.size);
    const [w, h] = [Math.max(2, this.size.x), Math.max(2, this.size.y)];
    if (w === this.w && h === this.h) return;
    this.free();
    this.w = w;
    this.h = h;
    const make = (k: number, o: THREE.RenderTargetOptions) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), { type: THREE.HalfFloatType, ...o });
    this.a = make(0.5, { samples: this.samples });
    this.b = make(0.5, { depthBuffer: false });
    this.front = make(1, { samples: this.samples });
    this.wet = make(0.5, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.bloom = new ArenaBloomPass(new THREE.Vector2(w, h), 1, 0.55, 1.15, 1);
  }

  // Every program these scenes and the lens need; then one tiny drawing of each kind of thing into
  // the very buffers it will be drawn into, a few a frame: a driver may finish a program only there.
  // `within` runs what it gets inside a frame, right before that is drawn (this uses the canvas).
  async ready(d: Drawn, within: (draw: () => void) => Promise<void>, alive: () => boolean): Promise<void> {
    const { renderer: r } = this;
    const like = this.low ? canvasLike(16, 9) : new THREE.WebGLRenderTarget(16, 9, { type: THREE.HalfFloatType });
    const g = fullScreen();
    const quads = (ms: readonly THREE.Material[]) => new THREE.Group().add(...ms.map((m) => new THREE.Mesh(g, m)));
    if (!this.low) {
      this.fit(true);
      const glow = Object.values(this.bloom!).flat().filter((v): v is THREE.ShaderMaterial => (v as THREE.ShaderMaterial | null)?.isShaderMaterial === true);
      await compiledFor(r, like, quads([this.soft.material as THREE.Material, this.copy.material as THREE.Material, ...glow]), d.camera, alive);
      if (alive()) await compiled(r, quads([this.finish.material as THREE.Material]), d.camera, null, alive);
    }
    for (const scene of [d.back, d.front]) if (alive()) await compiledFor(r, like, scene, d.camera, alive);
    like.dispose();
    g.dispose();
    if (!alive()) return;
    const things: THREE.Mesh[] = [];
    for (const scene of [d.back, d.front]) scene.traverse((o) => void ((o as THREE.Mesh).material && things.push(o as THREE.Mesh)));
    // One of each kind
    const kinds = new Map<string, THREE.Object3D>();
    for (const o of things)
      for (const m of [o.material].flat()) {
        const program = (r.properties.get(m) as { currentProgram?: { id: number } }).currentProgram?.id;
        const kind = [program, m.blending, m.side, m.depthWrite, m.depthTest, o.castShadow, (o as THREE.SkinnedMesh).isSkinnedMesh, (o as THREE.InstancedMesh).isInstancedMesh, ...Object.keys(o.geometry.attributes)].join();
        if (!kinds.has(kind)) kinds.set(kind, o);
      }
    const first = [...new Set(kinds.values())];
    const all = new Set<THREE.Object3D>(things);
    const steps = Array.from({ length: Math.ceil(first.length / AT_ONCE) }, (_, i) => new Set(first.slice(i * AT_ONCE, (i + 1) * AT_ONCE)));
    for (const now of [...steps, all]) {
      if (!alive()) return;
      await within(() => {
        if (!alive()) return;
        // What only comes later in the intro as well
        const hidden: THREE.Object3D[] = [];
        for (const scene of [d.back, d.front]) scene.traverse((o) => void (!o.visible && hidden.push(o)));
        const masks = things.map((o) => o.layers.mask);
        for (const o of hidden) o.visible = true;
        for (const o of things) o.layers.mask = now.has(o) ? 1 : 0;
        this.draw(d, true);
        things.forEach((o, k) => (o.layers.mask = masks[k]));
        for (const o of hidden) o.visible = false;
        if (now === all) this.draw(d, true); // and as it begins: which shadow program three takes depends on the order
      });
    }
    if (!this.low && alive()) this.fit();
  }

  // `tiny`: one point in the canvas' corner, the rest of it stays as it is.
  draw(d: Drawn, tiny = false): void {
    const { renderer: r } = this;
    if (tiny) {
      const [view, cut, on] = [r.getViewport(new THREE.Vector4()), r.getScissor(new THREE.Vector4()), r.getScissorTest()];
      r.setViewport(0, 0, 1, 1);
      r.setScissor(0, 0, 1, 1);
      r.setScissorTest(true);
      this.paint(d, true);
      r.setViewport(view);
      r.setScissor(cut);
      r.setScissorTest(on);
    } else this.paint(d, false);
  }
  private paint(d: Drawn, tiny: boolean): void {
    const { renderer: r } = this;
    const auto = r.autoClear;
    r.autoClear = false;
    if (this.low) {
      r.setRenderTarget(null);
      r.clear();
      large(() => {
        r.render(d.back, d.camera);
        r.clearDepth();
        r.render(d.front, d.camera);
      });
      r.autoClear = auto;
      return;
    }
    this.fit(tiny);
    const { a, b, front, wet, bloom } = this as { [K in 'a' | 'b' | 'front' | 'wet']: THREE.WebGLRenderTarget } & { bloom: ArenaBloomPass };
    if (d.blur > 0) {
      r.setRenderTarget(a);
      r.clear();
      r.render(d.back, d.camera);
      const u = uniforms(this.soft);
      const run = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, k: number, turn: number) => {
        u.t.value = from.texture;
        u.r.value.set((d.blur * k * this.h) / this.w, d.blur * k);
        u.turn.value = turn;
        r.setRenderTarget(to);
        this.soft.render(r);
      };
      run(a, b, 1, 0);
      run(b, a, 0.32, 1.7);
    }
    const put = (t: THREE.WebGLRenderTarget) => {
      uniforms(this.copy).t.value = t.texture;
      this.copy.render(r);
    };
    if (d.mirror) {
      const { mirror } = d;
      this.under(d.camera, mirror.matrix.value);
      mirror.map.value = null;
      const shown = mirror.hide.map((o) => o.visible);
      for (const o of mirror.hide) o.visible = false;
      r.setRenderTarget(wet);
      r.clear();
      large(() => {
        r.render(d.back, this.look);
        r.clearDepth();
        r.render(d.front, this.look);
      });
      mirror.hide.forEach((o, i) => (o.visible = shown[i]));
      mirror.map.value = wet.texture;
    }
    r.setRenderTarget(front);
    r.clear();
    if (d.blur > 0) put(a);
    else {
      r.render(d.back, d.camera);
      r.clearDepth();
    }
    large(() => r.render(d.front, d.camera));
    bloom.strength = d.grade.bloom;
    bloom.render(r, front, front, 0, false);
    const u = uniforms(this.finish);
    u.t.value = front.texture;
    for (const k of ['exposure', 'contrast', 'sat', 'corners'] as const) u[k].value = d.grade[k];
    u.shadows.value.set(d.grade.shadows).convertLinearToSRGB();
    u.lights.value.set(d.grade.lights).convertLinearToSRGB();
    u.flash.value.copy(d.flash);
    u.fade.value = d.fade;
    u.ink.value = d.ink;
    u.px.value.set(1 / this.w, 1 / this.h);
    u.aspect.value = this.w / this.h;
    u.seed.value = this.frame++ % 97;
    r.setRenderTarget(null);
    this.finish.render(r);
    r.autoClear = auto;
  }

  // The same view from below the floor (y = 0), upside down.
  private under(c: THREE.PerspectiveCamera, matrix: THREE.Matrix4): void {
    const m = this.look;
    c.updateMatrixWorld();
    m.projectionMatrix.copy(c.projectionMatrix);
    m.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
    // Upside down on both sides: mirrored in the floor, then in the picture, so front stays front.
    m.matrixWorld.makeScale(1, -1, 1).multiply(c.matrixWorld).multiply(FLIP);
    m.matrixWorldInverse.copy(m.matrixWorld).invert();
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
  }

  free(): void {
    for (const t of [this.a, this.b, this.front, this.wet]) t?.dispose();
    this.bloom?.dispose();
    this.a = this.b = this.front = this.wet = this.bloom = null;
    this.w = this.h = 0;
  }

  dispose(): void {
    this.free();
    for (const q of [this.soft, this.copy, this.finish]) {
      (q.material as THREE.Material).dispose();
      q.dispose();
    }
  }
}
const FLIP = new THREE.Matrix4().makeScale(1, -1, 1);
