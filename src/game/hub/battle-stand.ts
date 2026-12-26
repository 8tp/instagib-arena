// Where the two of a case battle stand while it is shown: far enough apart for the cases to
// fall between them, face to face, and where nothing of the map is in front of them. Only a
// picture, the same for everybody; for the server both stay where they are. Whoever walks off
// is let go. No Three.js here.
import { HIDDEN, type MapBox } from '../maps/kit';
import { clearLine } from '../replay-camera';
import type { AABB, Vec3 } from '../types';
import { BEAT, knownAt } from './battle-beats';
import { ARMS_UP, LETS_GO, SHRUGS, type PairPose } from './pair-poses';
import type { HubBattleSeen } from './protocol';
import { BATTLE, wholeView } from './trade-view';

export const APART = 3.6; // m
// m from the middle to each case, with `half` m from there to each of the two.
export const CASE_OFF = 0.74;
export const caseOff = (half: number): number => Math.max(0.3, Math.min(CASE_OFF, half * 0.41));
// m over the feet: what is theirs floats over their heads, and the sum over that.
export const OVER_ALL = 3.02;
const LEVEL = 0.12; // m: higher than this one of them stands on something
const STEP = 0.35; // m: up or down to the floor they go to
const BODY = 0.34; // m, half of one
const EASE = 5;
const OFF = 0.7; // m from where they stood: they are leaving

const at = (mid: Vec3, x: number, z: number, far: number): Vec3 => ({ x: mid.x + x * far, y: mid.y, z: mid.z + z * far });

// The floor they would stand on there, or null. Nothing with a slope drawn over it.
function floorAt(x: number, z: number, y: number, boxes: readonly MapBox[]): number | null {
  let top: MapBox | null = null;
  for (const b of boxes) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y <= y + STEP && b.max.y > (top?.max.y ?? y - STEP)) top = b;
  return top && top.tag !== HIDDEN ? top.max.y : null;
}
// Is there floor for both and for the cases, all on one level, and nothing where they stand or between them?
export function hasRoom(a: Vec3, b: Vec3, boxes: readonly AABB[]): boolean {
  const half = caseOff(Math.hypot(b.x - a.x, b.z - a.z) / 2) / Math.max(0.01, Math.hypot(b.x - a.x, b.z - a.z));
  for (const t of [0, 0.5 - half, 0.5 + half, 1]) {
    const y = floorAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y, boxes);
    if (y === null || Math.abs(y - a.y) > LEVEL) return false;
  }
  for (const p of [a, b]) for (const o of boxes) if (p.x > o.min.x - BODY && p.x < o.max.x + BODY && p.z > o.min.z - BODY && p.z < o.max.z + BODY && p.y + 1.8 > o.min.y && p.y + LEVEL < o.max.y) return false;
  for (const h of [0.5, 1.4]) if (!clearLine(boxes, { ...a, y: a.y + h }, { ...b, y: b.y + h })) return false;
  return true;
}

// Where they go: first of all the ends of the line they stand on, and if there is no room or
// something of the map would be before them, closer together, turned, or a step to the side.
export type Ground = { a: Vec3; b: Vec3; mid: Vec3 };
const WIDE = 16 / 9;
const TRIES = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, Math.PI / 2]
  .flatMap((turn) => [APART, 3.1, 2.6, 2.2].flatMap((far) => [[0, 0], [0, 0.9], [0, -0.9], [0.9, 0], [-0.9, 0], [0, 1.8], [0, -1.8], [1.8, 0], [-1.8, 0]].map(([x, z]) => ({ turn, far, x, z, cost: Math.abs(turn) * 0.06 + (APART - far) * 0.1 + Math.hypot(x, z) * 0.08 }))))
  .sort((p, q) => p.cost - q.cost);
const GOOD = 0.999;
const LOOKS = 40; // more would be a jerk in the picture
const HIDES = 4; // rather a step to the side than a foot behind something
export function groundFor(seen: Pick<HubBattleSeen, 'at' | 'yaw'>, boxes: readonly AABB[]): Ground | null {
  const { at: from, yaw } = seen;
  const close = boxes.filter((b) => b.min.x < from.x + 10 && b.max.x > from.x - 10 && b.min.z < from.z + 10 && b.max.z > from.z - 10 && b.min.y < from.y + 9 && b.max.y > from.y - 2);
  let best: Ground | null = null;
  let least = 2; // what is wrong with it
  let looks = LOOKS;
  for (const { turn, far, x, z, cost } of TRIES) {
    if (cost >= least || !looks) break; // nothing better comes
    const mid = { x: from.x - Math.sin(yaw) * x + Math.cos(yaw) * z, y: from.y, z: from.z - Math.cos(yaw) * x - Math.sin(yaw) * z };
    const y = floorAt(mid.x, mid.z, from.y, close);
    if (y === null) continue;
    mid.y = y;
    const [dx, dz] = [-Math.sin(yaw + turn), -Math.cos(yaw + turn)];
    const [a, b] = [at(mid, dx, dz, -far / 2), at(mid, dx, dz, far / 2)];
    if (!hasRoom(a, b, close) || ![a, b].every((p) => clearLine(close, { ...from, y: from.y + 1.4 }, { ...p, y: p.y + 1.4 }))) continue;
    const { whole } = wholeView(a, b, close, WIDE, BATTLE, true);
    looks--;
    const wrong = cost + (1 - whole) * HIDES;
    if (wrong >= least) continue;
    [least, best] = [wrong, { a, b, mid }];
    if (whole > GOOD) break;
  }
  return best;
}
// The same for the robots, the cases and the picture: worked out once for each battle.
export class Grounds {
  private readonly all = new Map<number, Ground | null>();
  of(b: Pick<HubBattleSeen, 'id' | 'at' | 'yaw'>, boxes: readonly AABB[]): Ground | null {
    let g = this.all.get(b.id);
    if (g === undefined) {
      if (this.all.size > 20) this.all.clear();
      this.all.set(b.id, (g = groundFor(b, boxes)));
    }
    return g;
  }
  clear(): void {
    this.all.clear();
  }
}

// Whoever has lost lets their head hang as soon as it is said, shrugs and claps. Whoever has won
// has both arms up at the moment the first thing arrives. Equal: a shrug from both.
export function poseOf(startAt: number, rounds: number, clock: number, won: 'me' | 'them' | 'both' | undefined): PairPose {
  const t = clock - knownAt(startAt, rounds - 1);
  if (won === undefined || t < BEAT.call) return 'trade';
  if (won === 'me') return t < BEAT.arrives - ARMS_UP ? 'trade' : 'won';
  const since = (t - BEAT.call) / 1000;
  if (won === 'both') return since < SHRUGS ? 'even' : 'trade';
  return since < LETS_GO ? 'lost' : 'claps';
}

type One = { battle: number; home: Vec3; to: Vec3; yaw: number; k: number; left: boolean };

export class BattleStands {
  private battles: ReadonlyMap<number, HubBattleSeen> = new Map();
  private readonly by = new Map<string, { b: HubBattleSeen; side: 'a' | 'b' }>(); // by the person
  private readonly all = new Map<string, One>();

  constructor(private readonly grounds = new Grounds()) {}

  // Everybody else, once a frame each: where to draw them, or null: where they are.
  place(id: string, pos: Vec3, yaw: number, battles: ReadonlyMap<number, HubBattleSeen>, clock: number, boxes: readonly AABB[], dt: number): { pos: Vec3; yaw: number; pose: PairPose } | null {
    if (battles !== this.battles) {
      this.battles = battles;
      this.by.clear();
      for (const b of battles.values()) for (const side of ['a', 'b'] as const) this.by.set(b[side].id, { b, side });
    }
    const on = this.by.get(id);
    let one = this.all.get(id);
    if (on && one?.battle !== on.b.id) {
      const { b, side } = on;
      const near = Math.hypot(pos.x - b.at.x, pos.z - b.at.z) < APART;
      const ground = near ? this.grounds.of(b, boxes) : null;
      const [to, other] = ground ? (side === 'a' ? [ground.a, ground.b] : [ground.b, ground.a]) : [{ ...pos }, null];
      const s = side === 'a' ? 1 : -1;
      const [x, z] = other ? [other.x - to.x, other.z - to.z] : [-Math.sin(b.yaw) * s, -Math.cos(b.yaw) * s];
      one = { battle: b.id, home: { ...pos }, to, yaw: Math.atan2(-x, -z), k: 0, left: !near };
      this.all.set(id, one);
    }
    if (!one) return null;
    one.left ||= Math.hypot(pos.x - one.home.x, pos.z - one.home.z) > OFF;
    const goal = on && !one.left ? 1 : 0;
    one.k += (goal - one.k) * (1 - Math.exp(-EASE * dt));
    if (!goal && one.k < 0.01) {
      if (!on) this.all.delete(id);
      return null;
    }
    const { k, to } = one;
    const won = on?.b.won === undefined ? undefined : on.b.won === 'both' ? 'both' : on.b.won === on.side ? 'me' : 'them';
    const turn = one.yaw - yaw - Math.round((one.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2;
    return {
      pos: { x: pos.x + (to.x - pos.x) * k, y: pos.y + (to.y - pos.y) * k, z: pos.z + (to.z - pos.z) * k },
      yaw: yaw + turn * k,
      pose: on ? poseOf(on.b.startAt, on.b.rounds, clock, won) : 'trade',
    };
  }
  clear(): void {
    this.all.clear();
  }
}
