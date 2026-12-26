// You and the one you trade with, as drawn: both stand and face each other, and when it is
// done they step together, shake hands and step back. Whoever stands inside the other (nothing
// keeps people apart in the Plaza) is drawn a step away. In a case battle they step apart: the
// cases fall between them (battle-stand.ts). Only a picture: for everybody else, and for the
// server, both stay where they are. No Three.js here.
import { clearLine } from '../replay-camera';
import type { AABB, Vec3 } from '../types';
import { SHAKE, type PairPose } from './pair-poses';
import { caseOff, type Ground } from './battle-stand';
import { BATTLE, BATTLE_LOST, BATTLE_WON, bestSide, onPicture, OVER_THE_WINDOW, pairShot, TRADED, TradeView, type Free, type Shot, wholeView } from './trade-view';

const PACE = 1.9; // m/s
const FAST = 1.6; // after this long they are there, however far it was (s)
const LEVEL = 0.12; // m: higher than this one of them stands on something
const TURN = 9;
const APART = 1.25; // m: as close as two stand while they trade
const APART_SEC = 0.35;
const STAYS = 5; // s that the end of a trade is on the screen (Traded.tsx)

const smooth = (t: number) => t * t * (3 - 2 * t);
const round = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const towards = (a: Vec3, b: Vec3) => Math.atan2(-(b.x - a.x), -(b.z - a.z));

// Can they walk up to each other: nothing between them, and floor all the way?
function together(a: Vec3, b: Vec3, boxes: readonly AABB[]): boolean {
  if (Math.abs(a.y - b.y) > LEVEL || !clearLine(boxes, { ...a, y: a.y + 0.5 }, { ...b, y: b.y + 0.5 }) || !clearLine(boxes, { ...a, y: a.y + 1.4 }, { ...b, y: b.y + 1.4 })) return false;
  for (const t of [0.25, 0.5, 0.75]) {
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (!boxes.some((o) => x > o.min.x && x < o.max.x && z > o.min.z && z < o.max.z && Math.abs(o.max.y - a.y) <= LEVEL)) return false;
  }
  return true;
}

// Where two stand who are too close: apart along the line between them, or as you look when
// there is none; one of them stays if a wall is behind them, and only then they turn.
const HALF = 0.3; // m, half a body
const AROUND = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150].map((a) => (a * Math.PI) / 180);
export function stances(me: Vec3, them: Vec3, yaw: number, boxes: readonly AABB[]): [me: Vec3, them: Vec3] {
  const x = them.x - me.x, z = them.z - me.z, far = Math.hypot(x, z);
  if (far >= APART) return [me, them];
  const mid = { x: me.x + x / 2, z: me.z + z / 2 };
  const fits = (p: Vec3) =>
    !boxes.some((b) => p.x > b.min.x - HALF && p.x < b.max.x + HALF && p.z > b.min.z - HALF && p.z < b.max.z + HALF && p.y + 1.75 > b.min.y && p.y + 0.3 < b.max.y) &&
    boxes.some((b) => p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && Math.abs(b.max.y - p.y) <= LEVEL) &&
    clearLine(boxes, { x: mid.x, y: p.y + 1, z: mid.z }, { ...p, y: p.y + 1 });
  const first = far > 0.2 ? Math.atan2(-x, -z) : yaw;
  for (const turn of AROUND) for (const k of [0.5, 0.25, 0.75, 0, 1]) {
    const d = { x: -Math.sin(first + turn) * APART, z: -Math.cos(first + turn) * APART };
    const a = { x: mid.x - d.x * k, y: me.y, z: mid.z - d.z * k }, b = { x: mid.x + d.x * (1 - k), y: them.y, z: mid.z + d.z * (1 - k) };
    if (fits(a) && fits(b)) return [a, b];
  }
  return [me, them];
}

export class Pair {
  readonly view = new TradeView();
  id = ''; // the other one; '' = nobody
  me: Vec3 = { x: 0, y: 0, z: 0 }; // the feet, as drawn
  them: Vec3 = { x: 0, y: 0, z: 0 };
  myYaw = 0;
  theirYaw = 0;
  pose: PairPose | null = null;
  theirPose: PairPose | null = null;
  private state: 'trade' | 'done' | 'battle' | 'over' = 'over';
  private real: Vec3 = { x: 0, y: 0, z: 0 }; // where the other one is, or was last
  private off: [me: Vec3, them: Vec3] | null = null; // the step apart, for each
  private apart = 0; // 0: where they are, 1: that far
  private near = 0; // 0: there, 1: close enough to shake hands, or as far apart as for the cases
  private can = false;
  private after: 'trade' | 'done' | 'battle' = 'trade'; // what it came to
  private t = 0;
  private goal: [me: Vec3, them: Vec3] | null = null; // where they stand in a battle
  private looks = false; // … and the picture is taken from another side
  private ended: 'won' | 'lost' | null = null; // … who has won is said: with something for you, or not

  get active(): boolean {
    return this.id !== '';
  }
  // Nobody moves, and the mouse belongs to the window.
  get busy(): boolean {
    return this.active && this.state !== 'over';
  }

  begin(id: string, myYaw: number, theirYaw: number): void {
    this.id = id;
    this.state = 'trade';
    this.pose = this.theirPose = 'trade';
    this.near = this.t = this.apart = 0;
    this.off = this.goal = null;
    this.after = 'trade';
    this.looks = false;
    this.ended = null;
    this.myYaw = myYaw;
    this.theirYaw = theirYaw;
    this.view.start();
  }
  // Traded: hands first, then back.
  shake(boxes: readonly AABB[]): void {
    if (!this.active || this.state !== 'trade') return;
    this.state = this.after = 'done';
    this.t = 0;
    this.can = together(this.me, this.them, boxes);
  }
  // Both have agreed: to where the cases can fall between them (null: they stay). `first`: you
  // are the `a` of it.
  fight(ground: Ground | null, first: boolean): void {
    if (!this.active || this.state !== 'trade') return;
    this.state = this.after = 'battle';
    this.goal = ground && (first ? [ground.a, ground.b] : [ground.b, ground.a]);
    this.looks = true;
  }
  // … and who has won is glad.
  call(me: PairPose, them: PairPose, ended: 'won' | 'lost' | null): void {
    if (this.state !== 'battle') return;
    [this.pose, this.theirPose, this.ended] = [me, them, ended];
  }
  over(): void {
    if (!this.busy) return;
    if (this.after === 'battle') this.pose = this.theirPose = 'trade';
    this.state = 'over';
    this.view.on = false;
  }
  reset(): void {
    this.id = '';
    this.pose = this.theirPose = null;
    this.state = 'over';
    this.near = this.apart = 0;
    this.view.reset();
  }

  // The part of the screen nothing lies over.
  get free(): Free {
    return this.after === 'battle' ? (this.ended === 'won' ? BATTLE_WON : this.ended ? BATTLE_LOST : BATTLE) : this.after === 'done' ? TRADED : OVER_THE_WINDOW;
  }
  get fighting(): boolean {
    return this.state === 'battle';
  }
  // Where the cases fall (as in battle-show.ts): yours, theirs.
  get cases(): [Vec3, Vec3] {
    const { me, them } = this;
    const k = caseOff(Math.hypot(them.x - me.x, them.z - me.z) / 2) / Math.max(0.01, Math.hypot(them.x - me.x, them.z - me.z));
    const y = Math.min(me.y, them.y);
    const at = (s: number): Vec3 => ({ x: me.x + (them.x - me.x) * (0.5 + s * k), y, z: me.z + (them.z - me.z) * (0.5 + s * k) });
    return [at(-1), at(1)];
  }
  // It is done, and shown long enough: whoever moves goes on.
  get mayGo(): boolean {
    return this.state === 'done' && this.t > 1;
  }
  // Where the two will stand to shake hands …
  hands(boxes: readonly AABB[]): [me: Vec3, them: Vec3] {
    const { me, them } = this;
    const far = Math.hypot(them.x - me.x, them.z - me.z);
    const k = far < 0.01 || !together(me, them, boxes) ? 0 : Math.max(0, far - SHAKE.apart) / 2 / far;
    return [{ x: me.x + (them.x - me.x) * k, y: me.y, z: me.z + (them.z - me.z) * k }, { x: them.x + (me.x - them.x) * k, y: them.y, z: them.z + (me.z - them.z) * k }];
  }
  // … and where their hands are on the screen then, 0..1, for what flies over between them.
  spots(boxes: readonly AABB[], aspect: number): { from: { x: number; y: number }; to: { x: number; y: number } } | null {
    if (!this.view.side) return null;
    const both = this.hands(boxes);
    const shot = pairShot(...both, this.view.side, boxes, aspect, TRADED);
    const [from, to] = both.map((p) => onPicture({ x: p.x, y: p.y + 1.15, z: p.z }, shot, aspect));
    return from && to && { from, to };
  }

  // Once a frame, with where both really are. `them`: null when the other one has gone.
  step(at: Vec3, them: Vec3 | null, dt: number, boxes: readonly AABB[]): void {
    if (!this.active) return;
    if (them) this.real = { ...them };
    if (!this.off) {
      const [a, b] = stances(at, this.real, this.myYaw, boxes);
      this.off = [minus(a, at), minus(b, this.real)];
    }
    this.apart = Math.max(0, Math.min(1, this.apart + (this.state === 'over' ? -dt : dt) / APART_SEC));
    const w = smooth(this.apart);
    const me = plus(at, this.off[0], w), you = plus(this.real, this.off[1], w);
    const far = Math.hypot(you.x - me.x, you.z - me.z);
    const { goal } = this;
    const walk = this.after !== 'battle' ? Math.max(0, far - SHAKE.apart) / 2 : goal ? Math.max(...goal.map((g, i) => Math.hypot(g.x - [me, you][i].x, g.z - [me, you][i].z))) : 0;
    const pace = (sec: number) => (walk < 0.01 ? 1 : dt / Math.min(sec, walk / PACE));
    if (this.state === 'done') {
      this.t += dt;
      if (this.can && this.near < 1) {
        this.near = Math.min(1, this.near + pace(FAST));
      } else if (this.can && this.pose !== 'handshake') this.pose = this.theirPose = 'handshake';
      if (this.t > STAYS) this.over();
    } else if (this.state === 'battle') {
      if (goal) this.near = Math.min(1, this.near + pace(FAST));
    } else if (this.state === 'over') this.near = Math.max(0, this.near - pace(0.8));
    const s = smooth(this.near);
    if (this.after === 'battle') [this.me, this.them] = goal ? [mixed(me, goal[0], s), mixed(you, goal[1], s)] : [me, you];
    else {
      const k = far < 0.01 ? 0 : (walk / far) * s;
      this.me = { x: me.x + (you.x - me.x) * k, y: me.y, z: me.z + (you.z - me.z) * k };
      this.them = { x: you.x + (me.x - you.x) * k, y: you.y, z: you.z + (me.z - you.z) * k };
    }
    if (far > 0.05 || goal) {
      const e = 1 - Math.exp(-TURN * dt);
      this.myYaw += round(towards(this.me, this.them) - this.myYaw) * e;
      this.theirYaw += round(towards(this.them, this.me) - this.theirYaw) * e;
    }
    if (this.state === 'over' && !this.view.active && this.near === 0) this.reset();
  }
  // The picture of it, after `step`. `from`: as it would be without a trade.
  place(from: Shot, boxes: readonly AABB[], aspect: number, dt: number, still = false): Shot {
    const rest = 1 - smooth(this.apart); // (looked for with where they are going to stand)
    if (this.view.on && this.off) this.view.side ??= bestSide(plus(this.me, this.off[0], rest), plus(this.them, this.off[1], rest), boxes, aspect, this.free);
    if (this.looks && this.view.side) { // (the battle's picture is lower and wider: chosen again, for where they go)
      this.looks = false;
      const [a, b] = this.goal ?? [this.me, this.them];
      this.view.turnTo(wholeView(a, b, boxes, aspect, BATTLE).side);
    }
    return this.view.place(from, this.me, this.them, boxes, aspect, dt, this.free, still);
  }
}
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mixed = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const plus = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
