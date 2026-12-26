// Plays an intro (types.ts): its clock, its light, the robot's clip, the camera and the lens.
// Whoever shows one gives a robot and a canvas and calls frame(); the replays, the Locker and a
// case can all do that. An intro is a pure course of time: seek() is the same picture every time.

import * as THREE from 'three';
import { compileClip, ease, type Clip } from '../character/clip';
import type { CharacterAnimator } from '../character-anim';
import { inTurns } from '../warm';
import type { WornGear } from '../wearables';
import { GRADE, IntroLens, type Drawn } from './lens';
import { IntroSet, type IntroActor } from './set';
import type { CamKey, Grade, IntroDef, Tick, V3 } from './types';

export type Performer = IntroActor & { anim: CharacterAnimator; gear: WornGear };
export type StageOptions = { low?: boolean; calm?: boolean; samples?: number };

const STEP = 1 / 60;
const WIDE = 16 / 9; // what the cameras are written for
const NARROWEST = 1.25; // upright windows: the lens opens until this much is on it

export class IntroStage {
  private readonly lens: IntroLens;
  private readonly mirrors: THREE.PMREMGenerator; // (kept: it makes its programs once)
  private readonly camera = new THREE.PerspectiveCamera(30, WIDE, 0.05, 200);
  private set: IntroSet | null = null;
  private def: IntroDef | null = null;
  private who: Performer | null = null;
  private clip: Clip | null = null;
  private tick: Tick | null = null;
  private grade: Grade = GRADE;
  private room: THREE.WebGLRenderTarget | null = null;
  private home: { parent: THREE.Object3D | null; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 } | null = null;
  private readonly culled: THREE.Object3D[] = [];
  private readonly paints = new Map<string, THREE.Material[]>(); // of the last time, for their programs
  private whole = false; // all that is on the stage has been drawn
  private t = 0;
  private turn = 0; // which begin() or ready() has the stage
  private beam = '';

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly o: StageOptions = {}) {
    this.lens = new IntroLens(renderer, o.low, o.samples);
    this.mirrors = new THREE.PMREMGenerator(renderer);
  }

  get time(): number {
    return this.t;
  }
  get done(): boolean {
    return !this.def || this.t >= this.def.sec;
  }

  begin(def: IntroDef, who: Performer, beam = '#7fe8ff'): void {
    this.turn++;
    for (const _ of this.build(def, who, beam)) void _;
  }

  // The same ahead of time, a little per frame, while something else is on; and with it all that
  // the first pictures would wait for. True: from now on it plays without a stop.
  // `within`: see lens.ts. `hurry`: nothing else is on the screen.
  async ready(def: IntroDef, who: Performer, beam: string, within: (draw: () => void) => Promise<void>, alive: () => boolean, hurry = false): Promise<boolean> {
    const turn = ++this.turn;
    const on = () => alive() && this.turn === turn;
    await inTurns(this.build(def, who, beam), on, !hurry);
    if (on()) await this.lens.ready(this.drawn()!, within, on);
    while (on() && this.set?.tries.length) await within(this.set.tries.pop()!);
    if (on()) this.whole = true;
    return on();
  }

  private *build(def: IntroDef, who: Performer, beam: string): Generator<void> {
    this.end();
    const { renderer } = this;
    const s = (this.set = new IntroSet(who, who.ch.getColor(new THREE.Color()), new THREE.Color(beam), !!this.o.calm, renderer, this.o.low));
    this.def = def;
    this.who = who;
    this.beam = beam;
    this.t = 0;
    this.clip = compileClip({ duration: def.sec + 4, loop: false, gun: def.gun !== false, ...def.body });
    this.grade = { ...GRADE, ...def.light.grade };
    const { light } = def;
    // As many lights as the match has, of the same kinds: the robot's paint is ready for them.
    const hemi = new THREE.HemisphereLight(light.sky[0], light.sky[1], light.sky[2]);
    const [key, rim] = [light.key, light.rim].map(([c, k, from]) => {
      const l = new THREE.DirectionalLight(c, k);
      l.position.set(...from);
      s.front.add(l, l.target);
      return l;
    });
    key.castShadow = !this.o.low;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.1, far: 30 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 2.5;
    key.position.normalize().multiplyScalar(12);
    s.light = { hemi, key, rim };
    s.front.add(hemi);
    s.front.fog = light.fog ? new THREE.Fog(light.fog[0], light.fog[1], light.fog[2]) : new THREE.Fog(0, 900, 1000);
    s.back.fog = s.front.fog;
    s.back.background = new THREE.Color(light.back);
    yield;
    this.room = this.panels(light.room);
    s.front.environment = this.room.texture;
    s.front.environmentIntensity = light.room.power ?? 1;
    yield;
    const { root } = who;
    this.home = { parent: root.parent, p: root.position.clone(), q: root.quaternion.clone(), s: root.scale.clone() };
    root.position.set(0, 0, 0);
    root.rotation.set(0, Math.PI, 0);
    root.scale.setScalar(1);
    s.front.add(root);
    if (who.gun) who.gun.visible = def.gun !== false;
    // Its keys carry the body away from where three looks for it: it would be left out of the picture.
    root.traverse((o) => {
      if (!o.frustumCulled) return;
      o.frustumCulled = false;
      this.culled.push(o);
    });
    yield;
    this.tick = yield* def.build(s);
    yield;
    // Capes and tassels hang as they would after a while in the first pose.
    for (let i = 0; i < 20; i++) {
      who.anim.perform(this.clip, 0, STEP);
      who.gear.update(STEP);
      yield;
    }
    this.step(0);
    this.step(0); // (what the first one put in place is drawn from the second on)
  }

  // On by `dt`: everything moves, nothing is drawn.
  step(dt: number): void {
    const { set, def, who, clip } = this;
    if (!set || !def || !who || !clip) return;
    this.t += dt;
    who.anim.perform(clip, this.t, dt);
    // (Worn things keep the body's time, not the world's. They take how fast the wearer moves, so wind is that the other way round.)
    who.gear.update(dt, { vx: -set.wind.x, vy: -set.wind.y, vz: -set.wind.z, camDist: 0 });
    set.step(this.t, dt);
    this.tick?.(this.t, dt * set.rate, dt);
    this.aim(def.camera, set);
  }
  // Exactly at `t`, always the same picture.
  seek(t: number): void {
    const { def, who } = this;
    if (!def || !who) return;
    if (t < this.t) this.begin(def, who, this.beam);
    while (this.t + STEP <= t + 1e-6) this.step(STEP);
  }
  draw(): void {
    const d = this.drawn();
    if (d) this.lens.draw(d);
  }
  private drawn(): Drawn | null {
    const { set, def } = this;
    if (!set || !def) return null;
    return {
      back: set.back, front: set.front, camera: this.camera, blur: def.light.blur ?? 0.012, grade: this.grade, flash: set.flash, fade: set.fade, ink: def.light.ink ? 1 : 0,
      mirror: def.light.mirror ? set.mirror : null,
    };
  }
  frame(dt: number): void {
    this.step(Math.min(dt, 0.05));
    this.draw();
  }

  private aim(keys: readonly CamKey[], set: IntroSet): void {
    const c = this.camera;
    const { x, y } = this.renderer.getSize(new THREE.Vector2());
    c.aspect = x / Math.max(1, y);
    const pos = (sample(keys, 'pos', this.t) ?? [0, 1.2, 5]) as V3;
    const look = (sample(keys, 'look', this.t) ?? [0, 1.1, 0]) as V3;
    const [fovDeg, roll] = [sample(keys, 'fov', this.t) ?? 30, sample(keys, 'roll', this.t) ?? 0] as number[];
    const j = set.shaking;
    const T = this.t * 61;
    c.position.set(pos[0] + Math.sin(T * 1.13) * 0.5 * j, pos[1] + Math.sin(T * 1.37 + 1) * 0.7 * j, pos[2]);
    c.up.set(0, 1, 0);
    c.lookAt(look[0] + Math.sin(T * 0.91 + 2) * 0.4 * j, look[1] + Math.cos(T * 1.21) * 0.6 * j, look[2]);
    c.rotateZ((roll * Math.PI) / 180 + Math.sin(T * 0.83) * 0.06 * j);
    const fov = (fovDeg * Math.PI) / 180;
    const open = Math.max(1, Math.min(WIDE, NARROWEST) / c.aspect);
    c.fov = (Math.atan(Math.tan(fov / 2) * open) * 360) / Math.PI;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    set.eye.copy(c.position);
  }

  // The room the robot's armour mirrors: dark, with lit panels where the intro wants them.
  private panels(room: IntroDef['light']['room']): THREE.WebGLRenderTarget {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(room.dark);
    const g = new THREE.PlaneGeometry(1, 1);
    const ms = room.panels.map(([c, k, at, size]) => {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false });
      const p = new THREE.Mesh(g, m);
      p.position.set(...at);
      p.scale.setScalar(size);
      p.lookAt(0, 0, 0);
      scene.add(p);
      return m;
    });
    const out = this.mirrors.fromScene(scene, 0.03, 0.1, 100, { size: this.o.low ? 64 : 256 });
    g.dispose();
    ms.forEach((m) => m.dispose());
    return out;
  }

  end(): void {
    const { set, def, who, home } = this;
    if (!set || !def || !who) return;
    who.anim.perform(null);
    const paints = set.dispose();
    const was = this.paints.get(def.id);
    if (this.whole || !was) this.paints.set(def.id, paints);
    for (const m of this.whole ? (was ?? []) : was ? paints : []) m.dispose();
    this.whole = false;
    this.room?.dispose();
    this.room = null;
    for (const o of this.culled) o.frustumCulled = true;
    this.culled.length = 0;
    if (home) {
      who.root.removeFromParent();
      home.parent?.add(who.root);
      who.root.position.copy(home.p);
      who.root.quaternion.copy(home.q);
      who.root.scale.copy(home.s);
    }
    this.set = this.def = this.who = this.clip = this.tick = this.home = null;
  }
  // Nothing is on for a while: the large buffers go.
  rest(): void {
    this.turn++;
    this.end();
    this.lens.free();
  }
  dispose(): void {
    this.turn++;
    this.end();
    for (const m of [...this.paints.values()].flat()) m.dispose();
    this.paints.clear();
    this.mirrors.dispose();
    this.lens.dispose();
  }
}

// One part of the camera's keys at `t`.
function sample(keys: readonly CamKey[], part: 'pos' | 'look' | 'fov' | 'roll', t: number): V3 | number | undefined {
  let a: CamKey | null = null;
  let b: CamKey | null = null;
  for (const k of keys) {
    if (k[part] === undefined) continue;
    if (k.t <= t) a = k;
    else {
      b = k;
      break;
    }
  }
  const from = (a ?? b)?.[part];
  if (!a || !b || from === undefined) return from;
  const k = ease(b.e ?? 'inOut', (t - a.t) / (b.t - a.t));
  const to = b[part]!;
  if (typeof from === 'number') return from + ((to as number) - from) * k;
  return from.map((v, i) => v + ((to as V3)[i] - v) * k) as unknown as V3;
}
