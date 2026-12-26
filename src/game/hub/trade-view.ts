// The picture while two people trade: from the side, you left and the other one right, both
// of them in the part of the screen the window leaves free. Never through a wall: with no free
// view from this side it looks from the other one, and only then a little more from the front or
// the back, step by step. No Three.js here.
import { clearLine } from '../replay-camera';
import type { AABB, Vec3 } from '../types';
import { room } from './shoulder';

export type Shot = { at: Vec3; yaw: number; pitch: number; fov: number }; // fov: up and down, degrees
// Of the picture, 0..1 from the top left. tall: m that have to fit in; low: m over the floor it is taken from;
// near: from that much closer than it would be, with a wider lens.
export type Free = { left: number; top: number; right: number; bottom: number; tall?: number; low?: number; near?: number };
export const OVER_THE_WINDOW: Free = { left: 0, top: 0, right: 1, bottom: 0.61 };
export const TRADED: Free = { left: 0, top: 0.15, right: 1, bottom: 0.76 }; // between the word and what is yours now
// A case battle, from low down and close: what they won floats over them. At its end there is a box under it: the
// lens stays where it is and only opens, so nothing new comes before it.
export const BATTLE: Free = { left: 0, top: 0.03, right: 1, bottom: 0.96, tall: 3.4, low: 0.9 };
export const BATTLE_WON: Free = { left: 0, top: 0.02, right: 1, bottom: 0.73, tall: 3.4, low: 0.9, near: 0.76 };
export const BATTLE_LOST: Free = { left: 0, top: 0.13, right: 1, bottom: 0.97, tall: 3.4, low: 0.9, near: 0.9 }; // no box, and the word over them

const DEG = Math.PI / 180;
const FOV = 44;
const WIDEST = 78;
const TALL = 2.6; // m from the feet to the top of the name
const CHEST = 1.3; // what it is taken from: a line from here to the lens is free
const LENS = 1.5; // m over the floor
const BESIDE = 0.7; // m to the left of one and to the right of the other
const AIR = 0.92; // of the free part, at most
const TURNS = [[0], [0.35, -0.35], [0.7, -0.7], [1.05, -1.05]]; // rad off the side view, step by step
const FREE = { room: 0.7, open: 0.85 }; // this much of the way back and of the picture: good enough to go no further
const SEPARATE = 0.8; // m between the two, as the picture sees it: neither hides the other
const RISES = [0, 0.6]; // rad: over a wall that is close
const SWING_SEC = 0.8;
const TILT = 5; // from one free part to the other
const OPEN = 5; // what a picture that nothing close covers is worth
const OBLIQUE = 3; // … and what it costs when one stands half behind the other

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const tan = (fov: number) => Math.tan((fov * DEG) / 2);

// From where: `turn` off the side view, with PI you are on the right.
export type Side = { turn: number; rise: number };
type Pair = { mid: Vec3; low: number; wide: number; tall: number; yaw: number; lens: number };

const pairOf = (me: Vec3, them: Vec3, { tall = TALL, low: lens = LENS }: Partial<Free> = {}): Pair => {
  const x = them.x - me.x, z = them.z - me.z;
  const low = Math.min(me.y, them.y);
  return { mid: { x: (me.x + them.x) / 2, y: low + CHEST + Math.abs(me.y - them.y) / 2, z: (me.z + them.z) / 2 }, low, wide: Math.hypot(x, z), tall: tall + Math.abs(me.y - them.y), yaw: Math.atan2(-z, x), lens };
};
// How far away both of them fit into the free part.
const wanted = (p: Pair, side: Side, aspect: number, free: Free): number => {
  const wide = p.wide * Math.abs(Math.cos(side.turn)) + BESIDE * 2;
  const t = tan(FOV) * AIR;
  return Math.max(p.tall / 2 / (t * (free.bottom - free.top)), wide / 2 / (t * aspect * (free.right - free.left))) + (p.wide / 2) * Math.abs(Math.sin(side.turn));
};
const fovAt = (far: number, got: number): number => Math.min(WIDEST, (Math.atan(Math.min(4, (tan(FOV) * far) / got)) / DEG) * 2);
const toLens = (p: Pair, side: Side, far: number): Vec3 => {
  const yaw = p.yaw + side.turn;
  const d = { x: Math.sin(yaw) * Math.cos(side.rise), y: Math.sin(side.rise) + (p.low + p.lens - p.mid.y) / far, z: Math.cos(yaw) * Math.cos(side.rise) };
  const len = Math.hypot(d.x, d.y, d.z);
  return { x: d.x / len, y: d.y / len, z: d.z / len };
};
const along = (o: Vec3, d: Vec3, t: number): Vec3 => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
const near = (boxes: readonly AABB[], o: Vec3, r: number) =>
  boxes.filter((b) => b.min.x < o.x + r && b.max.x > o.x - r && b.min.y < o.y + r && b.max.y > o.y - r && b.min.z < o.z + r && b.max.z > o.z - r);

// How much of the picture beside and between them nothing close covers, 0..1.
const ACROSS = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]; // of half its width
const CLOSE = 0.75; // of the way: a wall right beside them is no trouble
function openView(p: Pair, lens: Vec3, aspect: number, fov: number, close: readonly AABB[]): number {
  const x = p.mid.x - lens.x, z = p.mid.z - lens.z;
  const half = tan(fov) * aspect;
  let n = 0;
  for (const a of ACROSS) for (const h of [0.7, 1.7]) {
    const to = { x: p.mid.x - z * half * a, y: p.low + h, z: p.mid.z + x * half * a };
    if (clearLine(close, lens, { x: mix(lens.x, to.x, CLOSE), y: mix(lens.y, to.y, CLOSE), z: mix(lens.z, to.z, CLOSE) })) n++;
  }
  return n / (ACROSS.length * 2);
}

// Where it is taken from: both in sight, and nothing close before the lens. Straight from the
// side if one of the two is free, else a step further round; with none of them free the best of all.
export function bestSide(me: Vec3, them: Vec3, boxes: readonly AABB[], aspect: number, free = OVER_THE_WINDOW): Side {
  const p = pairOf(me, them, free);
  const close = near(boxes, p.mid, 14);
  let best: Side = { turn: 0, rise: 0 };
  let most = -Infinity;
  for (const ring of TURNS) {
    let clear: Side | null = null;
    let least = -Infinity;
    for (const half of [0, Math.PI]) for (const off of ring) for (const rise of RISES) {
      if (off && p.wide * Math.cos(off) < SEPARATE) continue;
      const side = { turn: half + off, rise };
      const far = wanted(p, side, aspect, free);
      const d = toLens(p, side, far);
      const got = room(p.mid, d, far, close);
      const lens = along(p.mid, d, got);
      let seen = 0;
      for (const who of [me, them]) for (const h of [0.6, 1.2, 1.7]) if (clearLine(close, lens, { x: who.x, y: who.y + h, z: who.z })) seen++;
      const fov = fovAt(far, got);
      const open = openView(p, lens, aspect, fov, close);
      const both = (p.wide / 2) * Math.cos(off) + 0.2 < (got - (p.wide / 2) * Math.abs(Math.sin(off))) * tan(fov) * aspect * (free.right - free.left);
      const fit = Math.max(0, Math.min(1, (got / far - 0.35) / 0.6));
      const good = 3 * fit * fit * (3 - 2 * fit) + seen / 2 + OPEN * open + (half ? 0 : 0.6) - OBLIQUE * off * off - rise * 0.8 - (both ? 0 : 4);
      if (good > most + 1e-6) {
        most = good;
        best = side;
      }
      if (both && seen === 6 && got / far >= FREE.room && open >= FREE.open && good > least + 1e-6) {
        least = good;
        clear = side;
      }
    }
    if (clear) return clear;
  }
  return best;
}

// ── A case battle: both of them, and what falls between them, whole ─────────
// How much of it nothing of the map covers, 0..1, from the side it is best from. 1: all of the
// two and of both cases, the floor before them, and not taken from much closer than it should be.
const WIDTH = 0.36; // m, half of somebody with their elbows
const BEFORE = 0.9; // m of floor before their feet
// `quick`: only straight from both sides.
export function wholeView(me: Vec3, them: Vec3, boxes: readonly AABB[], aspect: number, free = BATTLE, quick = false): { side: Side; whole: number } {
  const p = pairOf(me, them, free);
  const close = near(boxes, p.mid, wanted(p, { turn: 0, rise: 0 }, aspect, free) + 2);
  let best = { side: { turn: 0, rise: 0 } as Side, whole: -1 };
  let most = -1;
  for (const ring of TURNS.slice(0, quick ? 1 : 3)) {
    for (const half of [0, Math.PI]) for (const off of ring) for (const rise of quick ? [0] : RISES) {
      const side = { turn: half + off, rise };
      const far = wanted(p, side, aspect, free);
      const d = toLens(p, side, far);
      const got = room(p.mid, d, far, close);
      const lens = along(p.mid, d, got);
      const x = p.mid.x - lens.x, z = p.mid.z - lens.z, len = Math.max(0.01, Math.hypot(x, z));
      const [ax, az] = [x / len, z / len]; // ahead; to the right: -az, ax
      let seen = 0, all = 0;
      const look = (at: Vec3, right: number, h: number, ahead = 0) => {
        all++;
        if (clearLine(close, lens, { x: at.x - az * right + ax * ahead, y: at.y + h, z: at.z + ax * right + az * ahead })) seen++;
      };
      for (const who of [me, them]) {
        for (const h of [0.1, 0.9, 1.7]) for (const right of [-WIDTH, 0, WIDTH]) look(who, right, h);
        look(who, 0, 2.9);
        look(who, 0, 0.05, -BEFORE);
      }
      for (const t of [0.3, 0.5, 0.7]) {
        const at = { x: mix(me.x, them.x, t), y: p.low, z: mix(me.z, them.z, t) };
        for (const h of [0.1, 0.8, 1.7]) look(at, 0, h);
        look(at, 0, 0.05, -BEFORE);
      }
      const fit = Math.min(1, got / far / FREE.room);
      const whole = (seen / all) * fit;
      const good = whole + (half ? 0 : 0.02) - off * off * 0.1 - rise * 0.1 + 0.15 * openView(p, lens, aspect, fovAt(far, got), close);
      if (good > most + 1e-6) [most, best] = [good, { side, whole }];
    }
    if (best.whole > 0.999) break;
  }
  return best;
}

export function pairShot(me: Vec3, them: Vec3, side: Side, boxes: readonly AABB[], aspect: number, free = OVER_THE_WINDOW): Shot {
  const p = pairOf(me, them, free);
  const far = wanted(p, side, aspect, free);
  const back = far * (free.near ?? 1);
  const d = toLens(p, side, back);
  const got = Math.max(0.01, room(p.mid, d, back, near(boxes, p.mid, 14)));
  const at = along(p.mid, d, got);
  // From closer it sees wider; what still doesn't fit is the legs.
  const fov = fovAt(far, got);
  const t = tan(fov);
  const flat = Math.max(0.01, Math.hypot(at.x - p.mid.x, at.z - p.mid.z));
  const up = (y: number, ndc: number) => Math.atan2(y - at.y, flat) - Math.atan(ndc * t);
  const middle = up(p.low + p.tall / 2, 1 - free.top - free.bottom);
  const head = up(p.low + p.tall, 1 - 2 * free.top - 0.04);
  return { at, yaw: p.yaw + side.turn + Math.atan((free.left + free.right - 1) * t * aspect), pitch: Math.max(-1.3, Math.min(1.3, Math.max(middle, head))), fov };
}

// Where a point of the room is on the picture, 0..1 from the top left. Null: behind it.
export function onPicture(p: Vec3, shot: Shot, aspect: number): { x: number; y: number } | null {
  const dx = p.x - shot.at.x, dy = p.y - shot.at.y, dz = p.z - shot.at.z;
  const x = dx * Math.cos(shot.yaw) - dz * Math.sin(shot.yaw);
  const ahead = -dx * Math.sin(shot.yaw) - dz * Math.cos(shot.yaw);
  const y = dy * Math.cos(shot.pitch) - ahead * Math.sin(shot.pitch);
  const z = ahead * Math.cos(shot.pitch) + dy * Math.sin(shot.pitch);
  if (z < 0.05) return null;
  const t = tan(shot.fov);
  return { x: 0.5 + x / (z * t * aspect) / 2, y: 0.5 - y / (z * t) / 2 };
}

// Is somebody at `feet` between the lens and the two? They are left out of the picture.
export function inTheWay(feet: Vec3, shot: Shot, me: Vec3, them: Vec3, was = false): boolean {
  const x = -Math.sin(shot.yaw), z = -Math.cos(shot.yaw);
  const deep = (p: Vec3) => (p.x - shot.at.x) * x + (p.z - shot.at.z) * z;
  const d = deep(feet);
  return d > -0.6 && d < Math.min(deep(me), deep(them)) - (was ? 0.35 : 0.5);
}

// The way between the two pictures: a bend through `via`. Null: every one goes through a wall.
const bend = (a: Vec3, via: Vec3, b: Vec3, s: number): Vec3 => {
  const [p, q, r] = [(1 - s) * (1 - s), 2 * s * (1 - s), s * s];
  return { x: p * a.x + q * via.x + r * b.x, y: p * a.y + q * via.y + r * b.y, z: p * a.z + q * via.z + r * b.z };
};
const STEPS = 24;
const GAP = 0.15;
export function swingWay(from: Vec3, to: Vec3, mid: Vec3, boxes: readonly AABB[]): Vec3 | null {
  const close = near(boxes, mid, 14);
  const free = (p: Vec3) => !close.some((b) => p.x > b.min.x - GAP && p.x < b.max.x + GAP && p.y > b.min.y - GAP && p.y < b.max.y + GAP && p.z > b.min.z - GAP && p.z < b.max.z + GAP);
  const half = { x: mix(from.x, to.x, 0.5), y: mix(from.y, to.y, 0.5), z: mix(from.z, to.z, 0.5) };
  const back = { x: half.x * 2 - mid.x, y: half.y * 2 - mid.y, z: half.z * 2 - mid.z }; // round the outside
  next: for (const k of [0, 0.5, 1, -0.5, -1]) {
    const o = k < 0 ? back : mid;
    const via = { x: mix(half.x, o.x, Math.abs(k)), y: mix(half.y, o.y, Math.abs(k)), z: mix(half.z, o.z, Math.abs(k)) };
    for (let i = 1; i < STEPS; i++) if (!free(bend(from, via, to, i / STEPS))) continue next;
    return via;
  }
  return null;
}

// From where you looked from before to another picture, and back.
export class Swing {
  on = false;
  out = 0; // 0: where you looked from before, 1: the other picture
  private via: Vec3 | null = null; // null: a cut
  private going = false; // … the way it was looked for

  get active(): boolean {
    return this.on || this.out > 0;
  }
  reset(): void {
    this.on = this.going = false;
    this.out = 0;
  }
  // Once a frame. `mid`: what it goes round. `still`: no moving there, reduced effects.
  swing(from: Shot, to: Shot, mid: Vec3, boxes: readonly AABB[], dt: number, still = false): Shot {
    if (this.going !== this.on) {
      this.going = this.on;
      this.via = swingWay(from.at, to.at, mid, boxes);
    }
    const step = still || !this.via ? 1 : dt / SWING_SEC;
    this.out = Math.max(0, Math.min(1, this.out + (this.on ? step : -step)));
    if (this.out === 0) {
      this.reset();
      return from;
    }
    if (this.out === 1 || !this.via) return to;
    const s = this.out ** 3 * (this.out * (this.out * 6 - 15) + 10);
    return { at: bend(from.at, this.via, to.at, s), yaw: from.yaw + round(to.yaw - from.yaw) * s, pitch: mix(from.pitch, to.pitch, s), fov: mix(from.fov, to.fov, s) };
  }
}

export class TradeView extends Swing {
  side: Side | null = null;
  shot: Shot | null = null; // where it is going, or stands
  private free: Free | null = null; // as it is now
  private was: Shot | null = null; // the picture before another side was chosen …
  private readonly over = new Swing(); // … and the way from there

  // You stand on the right in the picture: there was no room on the other side.
  get turned(): boolean {
    return this.side !== null && Math.cos(this.side.turn) < 0;
  }
  start(): void {
    this.on = true;
    this.side = this.free = this.was = null;
  }
  reset(): void {
    super.reset();
    this.side = this.shot = this.free = this.was = null;
  }
  // From another side from now on.
  turnTo(side: Side): void {
    if (this.side && this.shot && (side.turn !== this.side.turn || side.rise !== this.side.rise)) {
      this.was = this.shot;
      this.over.reset();
      this.over.on = true;
    }
    this.side = side;
  }

  // Once a frame. `from`: the picture as it would be without a trade. `me`, `them`: the feet as drawn.
  place(from: Shot, me: Vec3, them: Vec3, boxes: readonly AABB[], aspect: number, dt: number, free = OVER_THE_WINDOW, still = false): Shot {
    if (this.on) this.side ??= bestSide(me, them, boxes, aspect, free);
    if (!this.side) return from;
    const k = still ? 1 : 1 - Math.exp(-TILT * dt);
    const f = this.free ?? free;
    this.free = { left: mix(f.left, free.left, k), top: mix(f.top, free.top, k), right: mix(f.right, free.right, k), bottom: mix(f.bottom, free.bottom, k), tall: mix(f.tall ?? TALL, free.tall ?? TALL, k), low: mix(f.low ?? LENS, free.low ?? LENS, k), near: mix(f.near ?? 1, free.near ?? 1, k) };
    this.shot = pairShot(me, them, this.side, boxes, aspect, this.free);
    const { mid } = pairOf(me, them);
    if (this.was) {
      this.shot = this.over.swing(this.was, this.shot, mid, boxes, dt, still);
      if (this.over.out === 1) this.was = null;
    }
    return this.swing(from, this.shot, mid, boxes, dt, still);
  }
}
