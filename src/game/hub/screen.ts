// The big screen: a short film that runs in a loop, and across it the shadows of whoever
// stands in the light. The shadows are cast for real: the same bodies and hats are drawn
// once more, black, as the projector sees them, into a small picture the screen lays over
// the film. Without a film (low graphics, reduced effects) one still of it hangs there.
//
// Belongs to no map: `ScreenPlace` says where it is. Nothing solid may stand in the light.
import * as THREE from 'three';
import type { Character } from '../character/character';
import { AttachedRailgun } from '../character/gun';
import { B } from '../character/rig';
import type { Vec3 } from '../types';

export type ScreenPlace = {
  at: Vec3; // the middle of the picture
  yaw: number; // where it looks: 0 to -z, a quarter turn (PI / 2) to -x
  w: number;
  h: number;
  lens: Vec3; // where the light comes from
};

export type ScreenQuality = {
  film: boolean; // false: the still, and the film is never downloaded
  shadows: boolean;
  width: number; // of the shadow picture, in pixels
  smooth: number; // its samples per pixel
  rate: number; // times a second it is drawn, at most
  most: number; // shadows at once. On a slow machine (6x) each costs about 0.4 ms a picture
};
export const SCREEN_DEFAULT: ScreenQuality = { film: true, shadows: true, width: 768, smooth: 4, rate: 60, most: 16 };
export const SCREEN_LOW: ScreenQuality = { film: false, shadows: true, width: 384, smooth: 0, rate: 20, most: 8 };

const LIGHT = 1.1; // how much brighter than white paint
const DARK = 0.88; // a shadow lets this much of the film's light go missing
// Close to the lens a shadow grows without end: from CLOSE on it fades, at TOO_CLOSE it is gone.
const CLOSE = 5;
const TOO_CLOSE = 3.8;
// Whoever only stands there for STILL seconds stops being in the way.
const STILL = 15;
const STILL_DARK = 0.3;
const STIR = 0.06; // m the head has to move to count as stirring
const GEAR_EVERY = 0.4; // s between looks at what somebody wears
const UNSEEN = 0.5; // s without being drawn, then film and shadows rest

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uFilm;
uniform sampler2D uShade;
uniform vec2 uTexel;
uniform float uDark;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uFilm, vec2(vUv.x, 1.0 - vUv.y)).rgb;
  c = mix(pow(c * 0.9478672986 + 0.0521327014, vec3(2.4)), c * 0.0773993808, vec3(lessThanEqual(c, vec3(0.04045))));
  float s = 0.0;
  if (uDark > 0.0) {
    s = texture2D(uShade, vUv + uTexel * vec2(0.9, 0.35)).r + texture2D(uShade, vUv + uTexel * vec2(-0.35, 0.9)).r
      + texture2D(uShade, vUv + uTexel * vec2(-0.9, -0.35)).r + texture2D(uShade, vUv + uTexel * vec2(0.35, -0.9)).r;
  }
  gl_FragColor = vec4(c * ${LIGHT.toFixed(2)} * (1.0 - uDark * 0.25 * s), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// How dark somebody's shadow is, 0 to 1. `far`: metres from the lens, `idle`: seconds they stood still.
export function shadeOf(far: number, idle: number): number {
  const near = THREE.MathUtils.clamp((far - TOO_CLOSE) / (CLOSE - TOO_CLOSE), 0, 1);
  const rest = THREE.MathUtils.clamp((idle - STILL) / 2, 0, 1);
  return near * (1 - rest * (1 - STILL_DARK));
}

// More people in the light than may cast: yourself first, then who has a shadow and moves (it
// never jumps from one to the other), who only moves, and last who stands there.
export const turnOf = (self: boolean, idle: number, casts: boolean): number => (self ? 0 : idle > STILL ? 3 : casts ? 1 : 2);

// The projector's view: the picture fills it exactly, wherever the lens is.
export function lensFor(place: ScreenPlace): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(place.lens.x, place.lens.y, place.lens.z);
  cam.rotation.set(0, place.yaw + Math.PI, 0); // against the way the picture looks
  cam.updateMatrixWorld(true);
  const mid = new THREE.Vector3(place.at.x, place.at.y, place.at.z).applyMatrix4(cam.matrixWorldInverse);
  const near = 0.5;
  const k = near / -mid.z;
  cam.projectionMatrix.makePerspective((mid.x - place.w / 2) * k, (mid.x + place.w / 2) * k, (mid.y + place.h / 2) * k, (mid.y - place.h / 2) * k, near, -mid.z);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  return cam;
}

// Visible, with everything it hangs on up to `top` (null: up to the scene).
function shown(o: THREE.Object3D | null, top: THREE.Object3D | null): boolean {
  for (; o && o !== top; o = o.parent) if (!o.visible) return false;
  return true;
}

// What of a person casts besides the body: what they wear, as far as the sun sees it too.
// Never the gun. It is the one thing that points wherever its owner likes; without it the
// screen shows nothing but our own robots in our own moves.
export function wornBy(o: THREE.Object3D, out: THREE.Mesh[] = []): THREE.Mesh[] {
  if (o instanceof AttachedRailgun) return out;
  const m = o as THREE.Mesh;
  if (m.isMesh && (m.castShadow || m.userData.casts) && !(m as THREE.SkinnedMesh).isSkinnedMesh) out.push(m);
  for (const c of o.children) wornBy(c, out);
  return out;
}

// One person's black double.
class Double {
  readonly body: THREE.SkinnedMesh;
  worn: THREE.Mesh[] = [];
  readonly doubles: THREE.Mesh[] = [];
  readonly paint: THREE.MeshBasicMaterial;
  private readonly head = new THREE.Vector3(1e9, 0, 0);
  idle = 0;
  gearIn = 0;
  seen = 0;
  dark = 0;
  turn = 0;
  casts = false;

  constructor(readonly ch: Character) {
    this.paint = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide, fog: false, toneMapped: false, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.body = new THREE.SkinnedMesh(ch.mesh.geometry, this.paint);
    this.body.bindMode = THREE.DetachedBindMode; // the bones are in the world already
    this.body.bind(ch.rig.skeleton, new THREE.Matrix4());
    this.body.frustumCulled = false;
  }

  stir(dt: number): void {
    const e = this.ch.rig.bones[B.head].matrixWorld.elements;
    if (Math.abs(e[12] - this.head.x) + Math.abs(e[13] - this.head.y) + Math.abs(e[14] - this.head.z) > STIR) {
      this.head.set(e[12], e[13], e[14]);
      this.idle = 0;
    } else this.idle += dt;
  }

  addTo(scene: THREE.Scene, dark: number, dt: number): void {
    this.paint.color.setScalar(dark);
    this.body.geometry = this.ch.mesh.geometry; // (another robot, maybe)
    scene.children.push(this.body);
    this.gearIn -= dt;
    if (this.gearIn <= 0) {
      this.gearIn = GEAR_EVERY;
      this.worn = wornBy(this.ch.root);
    }
    for (let i = 0; i < this.worn.length; i++) {
      const src = this.worn[i];
      if (!shown(src, this.ch.root)) continue;
      let d = this.doubles[i];
      if (!d) {
        d = this.doubles[i] = new THREE.Mesh(src.geometry, this.paint);
        d.frustumCulled = false;
      }
      d.geometry = src.geometry;
      d.matrixWorld = src.matrixWorld; // the very same: it follows
      scene.children.push(d);
    }
  }
}

export class BigScreen {
  readonly group = new THREE.Group();
  // For measuring: how many shadows were drawn last, and how often there was something to draw.
  cast = 0;
  passes = 0;
  private readonly picture: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly lens: THREE.PerspectiveCamera;
  private readonly light = new THREE.Frustum();
  private readonly dark = new THREE.Scene();
  private readonly doubles = new Map<Character, Double>();
  private readonly lit: Double[] = [];
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.25);
  private readonly was = new THREE.Color();
  private readonly front: THREE.Vector3;
  private readonly still: THREE.Texture;
  private shade: THREE.WebGLRenderTarget;
  private video: HTMLVideoElement | null = null;
  private film: THREE.VideoTexture | null = null;
  private q: ScreenQuality;
  private sinceSeen = 0;
  private wait = 0;
  private tick = 0;
  private gone = false;

  constructor(private readonly place: ScreenPlace, private readonly files: { film: string; still: string }, q: ScreenQuality) {
    this.q = q;
    this.group.name = 'big-screen';
    this.lens = lensFor(place);
    this.light.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.lens.projectionMatrix, this.lens.matrixWorldInverse));
    this.front = new THREE.Vector3(-Math.sin(place.yaw), 0, -Math.cos(place.yaw));
    this.dark.matrixWorldAutoUpdate = false;
    this.still = new THREE.TextureLoader().load(files.still);
    this.still.flipY = false;
    this.still.generateMipmaps = false;
    this.still.minFilter = THREE.LinearFilter;
    this.shade = this.shadePicture();
    this.picture = new THREE.Mesh(
      new THREE.PlaneGeometry(place.w, place.h),
      new THREE.ShaderMaterial({
        uniforms: { uFilm: { value: this.still }, uShade: { value: this.shade.texture }, uTexel: { value: new THREE.Vector2(1 / this.shade.width, 1 / this.shade.height) }, uDark: { value: 0 } },
        vertexShader: VERT,
        fragmentShader: FRAG,
      }),
    );
    this.picture.name = 'big-screen';
    this.picture.position.set(place.at.x, place.at.y, place.at.z);
    this.picture.rotation.y = place.yaw + Math.PI;
    this.picture.onBeforeRender = (_r, _s, cam) => {
      const e = cam.matrixWorld.elements;
      const f = this.front;
      if ((e[12] - place.at.x) * f.x + (e[14] - place.at.z) * f.z > 0) this.sinceSeen = 0;
    };
    this.beam = beamOf(place);
    this.group.add(this.picture, this.beam);
    this.setQuality(q);
  }

  setQuality(q: ScreenQuality): void {
    const resize = q.width !== this.q.width || q.smooth !== this.q.smooth;
    this.q = q;
    if (resize) {
      this.shade.dispose();
      this.shade = this.shadePicture();
      const u = this.picture.material.uniforms;
      u.uShade.value = this.shade.texture;
      u.uTexel.value.set(1 / this.shade.width, 1 / this.shade.height);
    }
    if (q.film && !this.video) this.thread();
    else if (!q.film) this.unthread();
    if (!q.shadows) this.clear();
  }

  // Its picture of just now, for whatever it shines on or is mirrored in (encoded as in the file, upside down).
  get showing(): { value: THREE.Texture | null } {
    return this.picture.material.uniforms.uFilm as { value: THREE.Texture | null };
  }

  // Is there light on somebody whose feet are here? (Your own body has to be posed only then.)
  lights(x: number, y: number, z: number): boolean {
    this.ball.center.set(x, y + 0.95, z);
    return this.light.intersectsSphere(this.ball);
  }

  // Before the frame is drawn. `people`: everybody who may stand in the light. `self`: your
  // own body, which casts also while you look out of its eyes and it isn't drawn.
  update(dt: number, people: Iterable<Character>, renderer: THREE.WebGLRenderer, self: Character | null = null): void {
    this.sinceSeen += dt;
    const on = this.sinceSeen < UNSEEN;
    this.roll(on);
    if (!on || !this.q.shadows) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    const step = 1 / this.q.rate;
    const since = step - this.wait; // since the last picture, about
    this.wait = Math.max(-step, this.wait) + step - 0.002; // (a screen of just that rate never skips)
    this.castAll(since, people, renderer, self);
  }

  // What it draws with, compiled ahead. The still is asked for by the constructor.
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, one: Character): Promise<void> {
    const d = new Double(one);
    const stage = new THREE.Scene();
    stage.add(d.body, new THREE.Mesh(this.picture.geometry, d.paint));
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.shade);
    const a = renderer.compileAsync(stage, this.lens);
    renderer.setRenderTarget(before);
    await Promise.all([a, renderer.compileAsync(this.group, camera, scene)]);
    d.paint.dispose();
  }

  dispose(): void {
    this.gone = true;
    this.unthread();
    this.clear();
    this.shade.dispose();
    this.still.dispose();
    this.picture.geometry.dispose();
    this.picture.material.dispose();
    this.beam.geometry.dispose();
    this.beam.material.dispose();
    this.group.removeFromParent();
  }

  // ── The film ──────────────────────────────────────────────────────────────

  private thread(): void {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.disablePictureInPicture = true;
    v.preload = 'auto';
    v.src = this.files.film;
    const film = new THREE.VideoTexture(v);
    film.flipY = false;
    v.addEventListener('loadedmetadata', this.sync);
    v.addEventListener('playing', () => {
      if (this.film === film) this.picture.material.uniforms.uFilm.value = film;
    });
    // It can't be played here: the still stays.
    v.addEventListener('error', () => {
      if (this.film === film) this.picture.material.uniforms.uFilm.value = this.still;
    });
    document.addEventListener('visibilitychange', this.hidden);
    this.video = v;
    this.film = film;
  }

  private unthread(): void {
    const v = this.video;
    if (!v) return;
    document.removeEventListener('visibilitychange', this.hidden);
    this.picture.material.uniforms.uFilm.value = this.still;
    this.film?.dispose();
    this.video = this.film = null;
    v.pause();
    v.removeAttribute('src');
    v.load(); // lets go of the file
  }

  // Everybody sees the same moment of it.
  private readonly sync = () => {
    const v = this.video;
    if (v && v.duration > 0) v.currentTime = (Date.now() / 1000) % v.duration;
  };

  private readonly hidden = () => {
    if (document.hidden) this.video?.pause();
  };

  private roll(on: boolean): void {
    const v = this.video;
    if (!v || v.error) return;
    if (!on) {
      if (!v.paused) v.pause();
    } else if (v.paused && !document.hidden) {
      if (v.readyState > 0) this.sync();
      v.play().catch(() => undefined);
    }
  }

  // ── The shadows ───────────────────────────────────────────────────────────

  private shadePicture(): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(this.q.width, Math.round((this.q.width * this.place.h) / this.place.w), {
      format: THREE.RedFormat, depthBuffer: false, samples: this.q.smooth, generateMipmaps: false,
    });
  }

  private castAll(since: number, people: Iterable<Character>, renderer: THREE.WebGLRenderer, self: Character | null): void {
    const { lens, place, dark } = this;
    dark.children.length = 0;
    this.tick++;
    const lit = this.lit;
    lit.length = 0;
    for (const ch of people) {
      const e = ch.root.matrixWorld.elements;
      if (!this.lights(e[12], e[13], e[14]) || (ch !== self && !shown(ch.mesh, null))) continue;
      let d = this.doubles.get(ch);
      if (!d) this.doubles.set(ch, (d = new Double(ch)));
      d.seen = this.tick;
      d.stir(since);
      d.dark = shadeOf(Math.hypot(e[12] - place.lens.x, e[13] + 0.95 - place.lens.y, e[14] - place.lens.z), d.idle);
      d.turn = turnOf(ch === self, d.idle, d.casts);
      if (d.dark > 0.01) lit.push(d);
    }
    if (lit.length > this.q.most) lit.sort((a, b) => a.turn - b.turn);
    const n = Math.min(lit.length, this.q.most);
    lit.forEach((d, i) => {
      d.casts = i < n;
      if (d.casts) d.addTo(dark, d.dark, since);
    });
    for (const [ch, d] of this.doubles) if (d.seen !== this.tick) {
      d.paint.dispose();
      this.doubles.delete(ch);
    }
    if (n === 0 && this.cast === 0) return; // still nobody
    this.cast = n;
    this.picture.material.uniforms.uDark.value = n > 0 ? DARK : 0;
    if (n === 0) return;
    const target = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.was);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.shade);
    renderer.render(dark, lens);
    this.passes++;
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.was, alpha);
    dark.children.length = 0;
  }

  private clear(): void {
    for (const d of this.doubles.values()) d.paint.dispose();
    this.doubles.clear();
    this.dark.children.length = 0;
    this.cast = 0;
    this.picture.material.uniforms.uDark.value = 0;
  }
}

// The light from the lens to the picture: bright where it leaves, nothing left where it lands.
// Seen from outside only: from within, its edges would cut the sky in two.
function beamOf(place: ScreenPlace): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const { at, lens, w, h, yaw } = place;
  const rx = -Math.cos(yaw) * (w / 2);
  const rz = Math.sin(yaw) * (w / 2);
  const corner = (x: number, y: number) => [at.x + rx * x, at.y + (h / 2) * y, at.z + rz * x];
  const c = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < 4; i++) {
    pos.push(lens.x, lens.y, lens.z, ...c[i], ...c[(i + 1) % 4]);
    col.push(1, 1, 1, 0, 0, 0, 0, 0, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x8fa3c8, vertexColors: true, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, side: THREE.FrontSide, depthWrite: false, fog: false }));
  m.name = 'big-screen-beam';
  m.renderOrder = 3;
  return m;
}
