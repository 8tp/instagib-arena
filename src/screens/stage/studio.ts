// Draws the small pictures with a renderer that is already running: into a
// target of its own, then out as a file the page can show like any image.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { emoteById, railColorById, railgunFinishById, spawnEffectById, type EmoteKind, type KillEffectStyle } from '../../game/cosmetics';
import { EffectsManager } from '../../game/effects';
import { emoteClip } from '../../game/emotes';
import { disposeFxContext, getFxContext, peekFxContext } from '../../game/fx-pool';
import { coilMarks } from '../../game/gun/coil-marks';
import { BARREL_Y, COIL_Z } from '../../game/gun/gun-geometry';
import { lightOnly } from '../../game/light-only';
import { large } from '../../game/shine';
import { compiledFor, fullScreen } from '../../game/warm';
import { buildRailgun } from '../../game/weapon-model';
import type { RobotLook } from '../look';
import type { Picture, PictureSpec } from '../pictures';
import { Crate, CrateShapes } from '../case/crate';
import { Robot } from './robot';

type View = { long?: boolean; w: number; h: number; look: readonly [number, number, number]; dist: number; up?: number; fov?: number; turn?: number; roll?: number; over?: readonly number[] };

// Tone mapping and sRGB by hand (a target gets neither), and straight alpha.
// Glowing parts keep their light where nothing solid is behind them.
const OUT = new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, exposure: { value: 0.95 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D map; uniform float exposure;
    vec3 neutral(vec3 c){ float s = .8 - .04; float x = min(c.r, min(c.g, c.b)); c -= x < .08 ? x - 6.25*x*x : .04;
      float p = max(c.r, max(c.g, c.b)); if (p < s) return c; float d = 1. - s; float n = 1. - d*d/(p + d - s); c *= n/p;
      return mix(c, vec3(n), 1. - 1./(.15*(p - n) + 1.)); }
    void main(){ vec4 t = texture2D(map, vUv); vec3 c = neutral(t.rgb * exposure);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1./2.4)) - .055, step(.0031308, c));
      float a = clamp(max(t.a, max(c.r, max(c.g, c.b)) * step(t.a, .01)), 0., 1.);
      gl_FragColor = vec4(a > 0. ? c / max(a, .001) * mix(1., a, step(.99, t.a)) : vec3(0.), a); }`,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
});

const bigFont = () => {
  const k = document.querySelector('.k');
  return `134px ${(k && getComputedStyle(k).getPropertyValue('--k-font-big')) || 'sans-serif'}`;
};

function pedestals(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#75607c', roughness: 0.95, metalness: 0 });
  const add = (m: THREE.Mesh) => {
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  for (const [i, x, h] of [[1, 0, 1.2], [2, -1.22, 0.78], [3, 1.22, 0.46]] as const) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), mat);
    m.position.set(x, h / 2, 0);
    add(m);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x2 = c.getContext('2d');
    if (!x2) continue;
    x2.fillStyle = '#fbf0dc';
    x2.textAlign = 'center';
    x2.textBaseline = 'middle';
    x2.font = bigFont();
    x2.fillText(String(i), 64, 70);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const size = Math.min(1.2, h) * 0.74;
    const n = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
    n.position.set(x, h / 2, 0.605);
    g.add(n);
  }
  return g;
}

function free(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh || m.userData.shared) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      (mat as THREE.MeshStandardMaterial).map?.dispose();
      mat.dispose();
    }
  });
}

// How far a thin thing leans to the right of upright, from where its top and
// bottom tenth are.
function leaning(px: Uint8Array, w: number, x0: number, x1: number, y0: number, y1: number): number {
  const middle = (from: number, to: number) => {
    let [sum, n] = [0, 0];
    for (let y = from; y <= to; y++) for (let x = x0; x <= x1; x++) if (px[(y * w + x) * 4 + 3] >= 24) { sum += x; n++; }
    return n ? sum / n : (x0 + x1) / 2;
  };
  const tenth = Math.max(1, Math.round((y1 - y0) / 10));
  return Math.atan2(middle(y1 - tenth, y1) - middle(y0, y0 + tenth), y1 - y0 - tenth);
}

const FINE = 1 / 120;
// When each finisher and taunt looks most like itself: seconds after the hit,
// and the share of the taunt.
const BEST_MOMENT: Partial<Record<KillEffectStyle, number>> = {
  pulse: 0.12, nova: 0.14, starburst: 0.1, voxel: 0.22, ember: 0.3, gibstorm: 0.16, singularity: 0.36,
  prism: 0.14, derez: 0.3, shatter: 0.1, confetti: 0.2, overload: 0.32, vaporize: 0.42, strike: 0.18,
};
const TAUNT_MOMENT: Partial<Record<EmoteKind, number>> = {
  cheer: 0.3, wave: 0.42, flex: 0.45, spin: 0.22, dance: 0.3, salute: 0.42, beckon: 0.5, slowclap: 0.33, flourish: 0.72,
  takethel: 0.33, tpose: 0.3, crab: 0.5, facepalm: 0.33, micdrop: 0.34, gg: 0.36, pushups: 0.5, teatime: 0.32,
};
const PODIUM = [[0, 1.2, 0.1, 'flex', 1], [-1.22, 0.78, -0.2, 'cheer', 0.8], [1.22, 0.46, 0.15, 'facepalm', 1]] as const;
const NAME_HALF = 0.55; // metres to each side of a winner that a name may cover

export class Studio {
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
  private readonly key: THREE.DirectionalLight;
  private readonly quad = new FullScreenQuad(OUT);
  private hdr: THREE.WebGLRenderTarget | null = null;
  private out: THREE.WebGLRenderTarget | null = null;
  private fx: EffectsManager | null = null; // only once something needs it
  private drop: (() => void) | null = null;
  private dead = false;
  private last: Promise<void> | null = null;

  // `env` is the room the renderer's owner already baked for reflections.
  constructor(private readonly renderer: THREE.WebGLRenderer, env: THREE.Texture | null) {
    const s = this.scene;
    s.environment = env;
    s.environmentIntensity = 0.55;
    s.add(new THREE.HemisphereLight('#c9a6d8', '#4a3550', 1.5));
    const key = (this.key = new THREE.DirectionalLight('#ffc890', 3.4));
    key.position.set(-3.2, 3.6, 3.4);
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.1, far: 20 });
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight('#b58cff', 1.3);
    rim.position.set(4, 3, -3);
    const fill = new THREE.DirectionalLight('#ffffff', 0.55);
    fill.position.set(0, 1, 6);
    s.add(key, rim, fill);
  }

  make = async (spec: PictureSpec): Promise<Picture | null> => {
    if (this.dead) return null;
    const made: Robot[] = [];
    const parts: THREE.Object3D[] = [];
    const robot = (look: RobotLook, gun: boolean, hands = false) => {
      const r = new Robot(look, { gun, shadow: false, hands });
      made.push(r);
      this.scene.add(r.group);
      return r;
    };
    let view: View;
    let shadows = false;
    switch (spec.kind) {
      case 'head': {
        const r = robot({ ...spec.look, items: { ...spec.look.items, back: undefined } }, false);
        await r.dressed;
        r.settle(0.3);
        view = { w: 280, h: 280, look: [0, 1.72, 0], dist: 1.75, up: 0.21, turn: spec.turn ?? -0.3 };
        break;
      }
      case 'robot': {
        const kind = spec.taunt ? emoteById(spec.taunt).kind : null;
        const r = robot(spec.look, true, true);
        await r.dressed;
        r.pitch = -0.05;
        if (kind) r.pose(kind, spec.at ?? 0.8);
        else r.settle();
        view = { w: spec.px ?? 460, h: spec.px ?? 460, look: [0, 1, 0], dist: 6.4, up: 0.32, turn: spec.turn ?? -0.5 };
        break;
      }
      case 'podium': {
        await document.fonts.load(bigFont(), '123').catch(() => undefined);
        const blocks = pedestals();
        parts.push(blocks);
        this.scene.add(blocks);
        shadows = true;
        for (const [i, l] of spec.looks.entries()) {
          if (!l || !PODIUM[i]) continue;
          const [x, y, turn, kind, t] = PODIUM[i];
          const r = new Robot(l, { gun: false });
          made.push(r);
          r.group.position.set(x, y, 0);
          r.group.rotation.y = Math.PI + turn;
          this.scene.add(r.group);
          await r.dressed;
          r.pose(kind, t + (spec.beat ?? 0));
        }
        view = { w: 820, h: 820, look: [0, 1.75, 0], dist: 9, up: 0.35, fov: 27.5, over: PODIUM.slice(0, spec.looks.length).map((p) => p[0]) };
        break;
      }
      case 'bust': {
        const r = robot({ ...spec.look, items: { ...spec.look.items, back: undefined } }, false);
        await r.dressed;
        r.settle(0.3);
        view = { w: 420, h: 252, look: [0, 1.63, 0], dist: 1.25, up: 0.16, turn: -0.35 };
        break;
      }
      case 'item':
        view = await this.item(spec, robot, parts);
        break;
      case 'case': {
        const crate = new Crate(this.scene, spec.id, new THREE.Vector3(), new CrateShapes(), { shadows: false, yaw: -0.5 });
        parts.push(crate.root);
        view = { w: 320, h: 260, look: [0, 0.44, 0], dist: 3.9, up: 0.9, fov: 22 };
        break;
      }
    }
    if (view.turn !== undefined) made[0].group.rotation.y = Math.PI + view.turn;
    try {
      return await this.draw(view, shadows);
    } finally {
      this.fx?.clear(this.scene);
      made.forEach((r) => r.dispose());
      this.drop?.();
      this.drop = null;
      parts.forEach((p) => {
        p.removeFromParent();
        free(p);
      });
    }
  };

  // One thing from the locker, alone: worn things without the robot, everything
  // that happens (beam, finisher, arrival) at its best moment.
  private async item(spec: Extract<PictureSpec, { kind: 'item' }>, robot: (look: RobotLook, gun: boolean, hands?: boolean) => Robot, parts: THREE.Object3D[]): Promise<View> {
    const { slot, look, color } = spec;
    const { scene } = this;
    const fx = () => {
      if (!this.fx) {
        getFxContext(scene).managed = true;
        this.fx = new EffectsManager();
        this.fx.warm(scene);
      }
      return this.fx;
    };
    const play = (seconds: number, also?: (dt: number) => void) => {
      for (let t = 0; t + FINE <= seconds + 1e-9; t += FINE) {
        also?.(FINE);
        fx().step(FINE, scene);
      }
    };
    switch (slot) {
      case 'mark':
      case 'finish': {
        const marks = slot === 'mark';
        const gun = buildRailgun(railgunFinishById(marks ? (spec.on ?? 'gun.stock') : look.d).data);
        if (marks) gun.setMarks(coilMarks(look));
        const pivot = new THREE.Group();
        gun.group.position.set(0, 0, 0.23);
        gun.setCharge(marks ? 0 : 1); // the light in the coils is brighter than the stains
        lightOnly(gun.group);
        pivot.add(gun.group);
        pivot.rotation.set(0.26, 1.12, -0.1);
        scene.add(pivot);
        parts.push(pivot);
        this.drop = () => {
          gun.dispose(); // its shape is shared: only the paint goes
          gun.group.removeFromParent();
        };
        if (marks) {
          pivot.updateMatrixWorld(true);
          const [x, y, z] = gun.group.localToWorld(new THREE.Vector3(0, BARREL_Y, (COIL_Z[0] + COIL_Z[3]) / 2 + 0.03));
          return { w: 480, h: 170, look: [x, y, z], dist: 0.95, up: 0.1, fov: 14 };
        }
        return { w: 480, h: 240, look: [0, 0, 0], dist: 2.6, up: 0.3, fov: 20 };
      }
      case 'beam': {
        const rail = railColorById(look.d);
        const a = new THREE.Vector3(-1.5, -0.42, 0.3);
        const b = new THREE.Vector3(1.5, 0.42, -0.3);
        fx();
        getFxContext(scene).beams.spawn(a, b, rail.data.core, rail.data.helix, false, { mode: rail.mode });
        fx().spawnHitFlash(scene, b.multiplyScalar(0.9), rail.data.helix);
        play(0.09);
        return { w: 480, h: 240, look: [0, 0, 0], dist: 5.2, fov: 20 };
      }
      case 'finisher': {
        const style = look.d as KillEffectStyle;
        const r = robot({ color: '#e3bd80', items: {} }, false);
        r.settle(0.2);
        fx().spawnKillBurst(scene, new THREE.Vector3(0, 0.95, 0), false, style, r.ch.getColor(new THREE.Color()));
        r.anim.die({ y: 0 }, style);
        play(BEST_MOMENT[style] ?? 0.2, (dt) => r.anim.updateStatic(dt));
        return { w: 400, h: 320, look: [0, 1.05, 0], dist: style === 'strike' ? 8 : 6.2, up: 0.4 };
      }
      case 'spawn': {
        const r = robot({ color, items: {} }, false, true);
        await r.dressed;
        r.settle(0.3);
        fx().spawnInBurst(scene, new THREE.Vector3(0, 0, 0), spawnEffectById(look.d).style);
        play(0.22);
        return { w: 400, h: 320, look: [0, 1.05, 0], dist: 6.2, up: 0.4, turn: -0.25 };
      }
      case 'car': {
        const { carShape } = await import('../../game/hub/car-paint');
        const { shape } = carShape(look.d, true, false);
        // Painted like the robot, a little deeper, as it is where it parks (car-paint.ts).
        const tint = shape.getAttribute('color'), kind = shape.getAttribute('aMat'), own = new THREE.Color(color);
        own.setRGB(own.r ** 1.45, own.g ** 1.45, own.b ** 1.45);
        for (let i = 0; i < tint.count; i++) if (kind.getX(i)) tint.setXYZ(i, tint.getX(i) * own.r, tint.getY(i) * own.g, tint.getZ(i) * own.b);
        const car = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12 }));
        car.rotation.y = Math.PI - 0.72;
        scene.add(car);
        parts.push(car);
        return { w: 480, h: 300, look: [0, 0.85, 0], dist: 13, up: 2.6, fov: 20 };
      }
      case 'emote': {
        const { kind } = emoteById(look.d);
        const r = robot({ color, items: {} }, !!emoteClip(kind).gun, true);
        await r.dressed;
        r.pose(kind, (TAUNT_MOMENT[kind] ?? 0.4) * emoteClip(kind).duration);
        return { w: 400, h: 320, look: [0, 1, 0], dist: 5.6, up: 0.3, turn: -0.35 };
      }
      default: {
        const r = robot({ color, items: { [slot]: look } }, false);
        r.ch.mesh.visible = false;
        r.settle(0.4);
        // A small thing between the shoulders: seen from nearer than a cape.
        if (look.d === 'back.windup') return { w: 320, h: 320, look: [0, 1.36, 0.12], dist: 1.75, up: 0.3, turn: Math.PI + 0.95 };
        if (slot === 'back') return { long: true, w: 320, h: 320, look: [0, 1.2, 0], dist: 3, up: 0.18, turn: Math.PI - 0.45 };
        if (slot === 'face') return { w: 320, h: 320, look: [0, 1.66, 0], dist: 1.05, up: 0.08, turn: -0.4 };
        return { w: 320, h: 320, look: [0, 1.95, 0], dist: 1.5, up: 0.18, turn: -0.45 };
      }
    }
  }

  private async draw(v: View, shadows: boolean): Promise<Picture | null> {
    const { renderer, cam } = this;
    const { w, h } = v;
    if (!this.hdr || this.hdr.width !== w || this.hdr.height !== h) {
      this.hdr?.dispose();
      this.out?.dispose();
      this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
      this.out = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
    }
    cam.fov = v.fov ?? 26;
    cam.aspect = w / h;
    cam.position.set(v.look[0], v.look[1] + (v.up ?? 0), v.look[2] + v.dist);
    cam.lookAt(...v.look);
    if (v.roll) cam.rotateZ(v.roll);
    cam.updateProjectionMatrix();
    this.key.castShadow = shadows;
    this.scene.updateMatrixWorld(true);
    // Prepared the way it is drawn below: into the target, with shadows on.
    const shadowed = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = true;
    const ready = compiledFor(renderer, this.hdr, this.scene, cam, () => !this.dead);
    renderer.shadowMap.enabled = shadowed;
    // And what turns it into a file, once.
    this.last ??= compiledFor(renderer, this.out!, new THREE.Mesh(fullScreen(), OUT), cam, () => !this.dead);
    await Promise.all([ready, this.last]);
    if (this.dead || !this.hdr || !this.out) return null;
    const was = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, shadows: renderer.shadowMap.enabled };
    renderer.shadowMap.enabled = true;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.hdr);
    large(() => renderer.render(this.scene, cam));
    OUT.uniforms.map.value = this.hdr.texture;
    renderer.setRenderTarget(this.out);
    this.quad.render(renderer);
    const px = new Uint8Array(w * h * 4);
    const read = renderer.readRenderTargetPixelsAsync(this.out, 0, 0, w, h, px);
    renderer.setRenderTarget(was.target);
    renderer.setClearColor(was.color, was.alpha);
    renderer.autoClear = was.auto;
    renderer.shadowMap.enabled = was.shadows;
    await read;
    // Cut to what is drawn (rows come bottom up).
    let x0 = w, x1 = -1, y0 = h, y1 = -1, solid = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] < 24) continue;
        solid++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return null;
    // A sword is a sliver: draw it again, lying across the picture.
    if (v.long && !v.roll && solid < 0.13 * ((x1 - x0) ** 2 + (y1 - y0) ** 2)) {
      const lean = leaning(px, w, x0, x1, y0, y1);
      return this.draw({ ...v, roll: lean > 0 ? Math.PI / 4 - lean : -Math.PI / 4 - lean }, shadows);
    }
    // The podium keeps its whole width, so the empty one and the full one lie
    // exactly over each other; and it says how high each winner reaches.
    let tops: Picture['tops'];
    if (v.over) {
      x0 = 0;
      x1 = w - 1;
      const at = (m: number) => Math.round(((new THREE.Vector3(m, 1.6, 0).project(cam).x + 1) / 2) * w);
      tops = v.over.map((m) => {
        const [from, to] = [Math.max(0, at(m - NAME_HALF)), Math.min(w - 1, at(m + NAME_HALF))];
        let y = y1;
        const drawn = () => {
          for (let x = from; x <= to; x++) if (px[(y * w + x) * 4 + 3] >= 24) return true;
          return false;
        };
        while (y > y0 && !drawn()) y--;
        return { x: at(m) / w, y: (y - y0) / w };
      });
    }
    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const x = c.getContext('2d');
    if (!x) return null;
    const img = x.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) {
      const from = ((y1 - y) * w + x0) * 4;
      img.data.set(px.subarray(from, from + cw * 4), y * cw * 4);
    }
    x.putImageData(img, 0, 0);
    const blob = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/webp', 0.9));
    return blob && { src: URL.createObjectURL(blob), w: cw / w, h: ch / h, tops };
  }

  dispose() {
    this.dead = true;
    if (this.fx) {
      this.fx.dispose(this.scene);
      if (peekFxContext(this.scene)) disposeFxContext(this.scene);
    }
    this.hdr?.dispose();
    this.out?.dispose();
    this.quad.dispose();
    this.key.shadow.map?.dispose();
    this.scene.environment = null;
  }
}
