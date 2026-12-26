// What a death does to the world's picture: its colours and its light go, but not those of
// your robot, of its pieces and of the shots.
//
// One flat picture drawn into the scene, after the world and before the effects (they draw
// last for as long as it is up). The solid pieces are in the picture by then: they leave
// a mark in the stencil buffer, and it goes round them.
import * as THREE from 'three';
import { getFxContext } from './fx-pool';

const LAST = 1e4; // of everything one can see through in the world
const MARK = 1;

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// How bright it stays here: a dark edge while the camera flies, everything a little less.
const LIGHT = `
uniform float fly; varying vec2 vUv;
float light() {
  float r = length((vUv - 0.5) / vec2(0.62, 0.68));
  return (1.0 - 0.28 * fly) * (1.0 - 0.75 * fly * clamp((r - 0.3) / 0.7, 0.0, 1.0));
}`;
// `linear`: the picture still is light, tone and sRGB come after (the post chain).
const RICH = `${LIGHT}
uniform sampler2D map; uniform float gone; uniform float linear;
void main() {
  vec3 c = texture2D(map, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, vec3(l), 0.85 * gone);
  c *= mix(1.0, pow(clamp(l / mix(0.5, 0.18, linear), 0.05, 4.0), 0.15), gone);
  gl_FragColor = vec4(c * pow(light(), mix(1.0, 2.2, linear)), 1.0);
}`;
// The cheap one takes light only and never reads the picture.
const PLAIN = `${LIGHT}
void main() { gl_FragColor = vec4(vec3(light()), 1.0); }`;

export class DeathGrade {
  private readonly gone = { value: 0 };
  private readonly fly = { value: 0 };
  private readonly linear = { value: 0 };
  private readonly map: { value: THREE.Texture | null } = { value: null };
  private readonly rich = this.make(RICH, { map: this.map, gone: this.gone, fly: this.fly, linear: this.linear }, {});
  private readonly plain = this.make(PLAIN, { fly: this.fly }, {
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.rich);
  private readonly size = new THREE.Vector2();
  private undo: (() => void)[] | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly low: () => boolean) {
    const { quad } = this;
    if (low()) quad.material = this.plain;
    quad.name = 'death-grade';
    quad.frustumCulled = false;
    quad.renderOrder = LAST;
    quad.visible = false;
    quad.userData.shared = true; // (freed in here)
    quad.userData.noShadow = true;
    quad.onBeforeRender = (r) => { if (quad.material === this.rich) this.take(r); };
    scene.add(quad);
  }

  private make(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader, transparent: true, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
      stencilWrite: true, stencilRef: MARK, stencilFunc: THREE.NotEqualStencilFunc, ...more,
    });
  }

  // The world as it is drawn so far.
  private take(r: THREE.WebGLRenderer) {
    const to = r.getRenderTarget();
    const { x: w, y: h } = to ? this.size.set(to.width, to.height) : r.getDrawingBufferSize(this.size);
    const type = to ? to.texture.type : THREE.UnsignedByteType;
    let t = this.map.value as THREE.FramebufferTexture | null;
    if (!t || t.image.width !== w || t.image.height !== h || t.type !== type) {
      t?.dispose();
      t = this.map.value = new THREE.FramebufferTexture(w, h);
      t.type = type;
    }
    this.linear.value = to ? 1 : 0;
    r.copyFramebufferToTexture(t);
  }

  // For one picture. `gone`: the colours, `fly`: the light, both 0 to 1. `you`: your own robot.
  set(gone: number, fly: number, you: THREE.Object3D | null) {
    const on = gone > 0.005 || fly > 0.005;
    this.quad.visible = on;
    if (!on) return this.clear();
    this.quad.material = this.low() ? this.plain : this.rich;
    this.gone.value = gone;
    this.fly.value = fly;
    this.undo ??= [...this.spareShots(), ...(you ? this.spareBody(you) : [])];
  }

  private spareShots(): (() => void)[] {
    const { group, pool } = getFxContext(this.scene);
    const undo = [this.last(group), ...group.children.flatMap((g) => ((g as THREE.Group).isGroup ? [this.last(g)] : []))];
    for (const m of pool.group.children as THREE.InstancedMesh[]) {
      const mat = m.material as THREE.Material;
      if (mat.colorWrite !== false) continue; // (what is solid of a piece is drawn once more, for its depth)
      stamp(mat, true);
      undo.push(() => stamp(mat, false));
    }
    return undo;
  }

  // Its materials may be on others too, so they are marked only while this one is drawn.
  private spareBody(you: THREE.Object3D): (() => void)[] {
    const undo: (() => void)[] = [];
    you.traverse((o) => {
      if ((o as THREE.Group).isGroup) undo.push(this.last(o));
      if (!(o as THREE.Mesh).isMesh) return;
      const { onBeforeRender, onAfterRender } = o;
      o.onBeforeRender = function (...a) { stamp(a[4], true); onBeforeRender.apply(this, a); };
      o.onAfterRender = function (...a) { onAfterRender.apply(this, a); stamp(a[4], false); };
      undo.push(() => { o.onBeforeRender = onBeforeRender; o.onAfterRender = onAfterRender; });
    });
    return undo;
  }

  private last(o: THREE.Object3D): () => void {
    const was = o.renderOrder;
    o.renderOrder = 1; // (a group's goes before everything inside it)
    return () => { o.renderOrder = was; };
  }

  clear() {
    this.quad.visible = false;
    for (const f of this.undo ?? []) f();
    this.undo = null;
  }

  dispose() {
    this.clear();
    this.quad.removeFromParent();
    this.quad.geometry.dispose();
    this.map.value?.dispose();
    this.rich.dispose();
    this.plain.dispose();
  }
}

function stamp(m: THREE.Material, on: boolean) {
  m.stencilWrite = on;
  m.stencilRef = on ? MARK : 0;
  m.stencilZPass = on ? THREE.ReplaceStencilOp : THREE.KeepStencilOp;
}
