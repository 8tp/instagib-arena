import * as THREE from 'three';
import { RibbonBatch } from '../fx/ribbon';
import { EARNED_RANKS } from '../earned-looks';
import { fxFlags } from '../fx/fx-settings';
import type { Look } from '../items/types';
import type { Character } from './character';
import { B } from './rig';

// Afterburner (`trail.afterburner`), earned with course times: two short streaks
// off the heels, only while its wearer moves faster than anyone can run. The rank
// `r` on the look picks the metal (earned-looks.ts).
//
// Never a help to the wearer: walls hide it, it starts behind the heels, ends a
// fifth of a second later and lights nothing. Off with reduced effects and on
// the lowest graphics.

const RANKS = EARNED_RANKS['trail.afterburner'];

const FROM = 11.5; // m/s: a run is 10 (WALK_SPEED)
const FULL = 15;
const TELEPORT = 60; // faster than anything moves: a respawn
const LIFE = 0.22; // s
const STEP = 1 / 50; // s between kept points
const POINTS = Math.ceil(LIFE / STEP) + 2;
const HEELS = [B.footL, B.footR];
const HEEL = [0, -0.055, 0.085] as const; // from the ankle joint

// 0 = no trail.
export function trailRank(look: Look | undefined): number {
  if (look?.d !== 'trail.afterburner') return 0;
  const r = Math.round(look.r ?? 1);
  return Math.min(RANKS.length, Math.max(1, r));
}

type Mark = { x: [number, number]; y: [number, number]; z: [number, number]; heat: number; age: number };

const at = new THREE.Vector3();

export class HeelTrail {
  private readonly ribbon = new RibbonBatch(2, POINTS, 1.4, 0.8); // covers enough to show on a sunlit floor
  private readonly color: THREE.Color;
  private marks: Mark[] = []; // oldest first; the last one follows the heel
  private readonly spare: Mark[] = [];
  private heat = 0;
  private since = 0;
  private last: THREE.Vector3 | null = null;

  constructor(
    private readonly ch: Character,
    readonly rank: number,
  ) {
    this.color = new THREE.Color(RANKS[rank - 1].color);
    this.ribbon.mesh.name = 'heel-trail';
  }

  get visible(): boolean {
    return this.ribbon.mesh.visible;
  }

  // After the pose of this frame is set. `wind` (m/s, world): the wearer runs on
  // the spot and the ground goes past (the Locker).
  update(dt: number, wind?: THREE.Vector3): void {
    if (dt <= 0) return;
    if (fxFlags.reduced || fxFlags.low || !this.shown()) return this.clear();
    const root = this.ch.root;
    root.updateWorldMatrix(true, false);
    at.setFromMatrixPosition(root.matrixWorld);
    const last = (this.last ??= at.clone());
    const speed = wind ? wind.length() : Math.hypot(at.x - last.x, at.z - last.z) / dt;
    if (speed > TELEPORT || Math.abs(at.y - last.y) / dt > TELEPORT) this.clear();
    (this.last ??= new THREE.Vector3()).copy(at);
    const want = speed > TELEPORT ? 0 : THREE.MathUtils.clamp((speed - FROM) / (FULL - FROM), 0, 1);
    this.heat += (want - this.heat) * (1 - Math.exp(-14 * dt));

    for (const m of this.marks) {
      m.age += dt;
      if (wind) for (const i of [0, 1]) {
        m.x[i] += wind.x * dt;
        m.z[i] += wind.z * dt;
      }
    }
    while (this.marks.length && (this.marks[0].age > LIFE || this.marks.length >= POINTS)) this.spare.push(this.marks.shift()!);
    if (this.heat > 0.02) this.follow(dt);
    if (this.marks.length) this.draw();
    else this.ribbon.mesh.visible = false;
  }

  private follow(dt: number): void {
    this.since += dt;
    if (this.since >= STEP || !this.marks.length) {
      this.since %= STEP;
      this.marks.push(this.spare.pop() ?? { x: [0, 0], y: [0, 0], z: [0, 0], heat: 0, age: 0 });
    }
    const now = this.marks[this.marks.length - 1];
    now.age = 0;
    now.heat = this.heat;
    HEELS.forEach((b, i) => {
      const bone = this.ch.rig.bones[b];
      bone.updateWorldMatrix(true, false);
      at.set(HEEL[0], HEEL[1], HEEL[2]).applyMatrix4(bone.matrixWorld);
      now.x[i] = at.x;
      now.y[i] = at.y;
      now.z[i] = at.z;
    });
  }

  private draw(): void {
    const { r, g, b } = this.color;
    this.ribbon.begin();
    for (const m of this.marks) {
      const f = 1 - m.age / LIFE;
      const k = 1.25 * f ** 1.2 * m.heat;
      for (let i = 0; i < 2; i++) this.ribbon.push(i, m.x[i], m.y[i], m.z[i], r * k, g * k, b * k, 0.02 + 0.13 * f ** 2.2);
    }
    this.ribbon.commit();
    // World space: hang it on whatever scene the wearer is in.
    let top: THREE.Object3D = this.ch.root;
    while (top.parent) top = top.parent;
    if (this.ribbon.mesh.parent !== top) top.add(this.ribbon.mesh);
  }

  private shown(): boolean {
    for (let o: THREE.Object3D | null = this.ch.root; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  private clear(): void {
    this.marks = [];
    this.heat = 0;
    this.last = null;
    this.ribbon.mesh.visible = false;
  }

  dispose(): void {
    this.ribbon.dispose();
  }
}
