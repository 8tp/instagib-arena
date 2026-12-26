// The killcam's camera: one unbroken shot, live, from your eyes to whoever got you.
// Pure geometry, THREE-free.
//
//   the hit     your view is knocked the way the shot went, stands still for a blink
//               and is thrown back out of your head;
//   the flight  it turns to them and flies there, round the walls: where it can't go
//               straight it takes the rail (that way was free) and then their own steps;
//   the rest    it stays in front of them, close, and goes where they go.
//
// It never cuts. Each frame of the flight covers a share of the way that is left, so it
// doesn't matter that they run on meanwhile.

import { EYE_HEIGHT } from './constants';
import { room } from './replay-camera';
import type { AABB, Vec3 } from './types';

export const HIT_SEC = 0.35;
export const THERE_SEC = 0.95;
const CALM_THERE_SEC = 1.35; // reduced effects: the same way, slower
const STILL_SEC = 0.09;

const BACK_M = 2.4; // out of your head
const BACK_UP = 0.3; // radians: over your shoulder, not through your neck
const BACKS = [14, -14, 40, -40, 75, -75, 115, -115, 180]; // degrees off the shot's way on
const NEAR_M = 2.9; // from them
const TAUNT_M = 3.4; // ...with their arms out
const CLOSE_FOV = 50;
const CALM_FOV = 58;
const RISES = [0.1, 0.5, 1]; // radians it looks down on them: level, over what is in the way, from above
const CHEST = 1.1;
const FRONT = 38; // degrees off their nose: three-quarters
const ROUND = [38, -38, 60, -60, 88, -88, 120, -120, 150, -150, 180];
const MARGIN = 0.3;
const HARD = 0.12; // ...and never less than this
const SQUEEZE = 0.15; // on the way
const SOON = [0.14, 0.28]; // seconds: it makes room for where they are about to be
const LATER = 0.6; // ...and picks its side for this
const TIGHT_M = 1.8;
const KEEP_M = 1.5; // it never flies past them closer than this...
const KEEP_UP = 0.25; // ...or lower: over their chest
const RING = 12; // points round them
const OVER_M = 2; // over their head is this much further
const KEEP_SEC = 0.35; // ...and for a moment after it has arrived
const STEP_M = 0.3; // between two of their steps we remember
const GONE_M = 3; // further than anybody moves in a frame: through a door, or a new life

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (a: Vec3, b: Vec3, k: number): Vec3 => v(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));
const far = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const ramp = (x: number, from: number, to: number) => Math.max(0, Math.min(1, (x - from) / (to - from)));
const smooth = (x: number) => x * x * (3 - 2 * x);
const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rad = (deg: number) => (deg * Math.PI) / 180;
const share = (k: number, dt: number) => 1 - Math.exp(-k * dt);
// Which way from `a` to `b`, as a view's yaw and pitch.
const yawTo = (a: Vec3, b: Vec3) => Math.atan2(a.x - b.x, a.z - b.z);
const pitchTo = (a: Vec3, b: Vec3) => Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
// Away from a point: `a` as a view's yaw that looks back at it.
const out = (a: number, up: number, d: number): Vec3 => v(Math.sin(a) * Math.cos(up) * d, Math.sin(up) * d, Math.cos(a) * Math.cos(up) * d);
const plus = (a: Vec3, b: Vec3): Vec3 => v(a.x + b.x, a.y + b.y, a.z + b.z);

export type Quarry = { feet: Vec3; yaw: number; alive: boolean; taunting: boolean };

export type Death = {
  eye: Vec3; // yours, as last drawn
  yaw: number;
  pitch: number;
  fov: number;
  from: Vec3 | null; // the eye that shot you
  hit: Vec3 | null; // your eye where the shot found you (seen from here you may be a step further)
};

export class KillerCam {
  // The lens, as of the last `update`.
  at: Vec3;
  yaw: number;
  pitch: number;
  roll = 0;
  fov: number;

  private t = -1;
  private readonly back: Vec3; // where the hit throws it
  private readonly behind: number; // 1: it has to turn right round to see them
  private readonly knock: { yaw: number; pitch: number; roll: number };
  readonly there: number; // seconds: it has arrived
  private here = false; // ...as it did; a little later if they ran round a corner meanwhile
  private readonly fastest: number; // m/s: any more would be a cut

  // Them.
  private feet: Vec3 | null = null;
  private focus: Vec3; // their chest, evened out
  private face = 0; // which way they look, evened out
  private going = v(0, 0, 0); // how fast they move
  private taunting = false;
  private gone = false; // dead, or not here any more: it stays where it last saw them
  private readonly way: Vec3[] = []; // the rail, then their steps: known to be free
  private leg = 0; // the next point of it
  private onWay = false;

  // Where it stands round them.
  private round: number | null = null;
  private wanted = 0;
  private spin = 0;
  private rise = RISES[0];
  private wantedRise = RISES[0];
  private dist = NEAR_M;
  private near: readonly AABB[] = [];
  private nearAt: Vec3 | null = null;

  // Where it looks.
  private lookYaw = 0;
  private lookPitch = 0;

  constructor(private readonly boxes: readonly AABB[], private readonly you: Death, private readonly reduced: boolean) {
    const { eye, yaw, from, hit } = you;
    this.at = { ...eye };
    this.yaw = yaw;
    this.pitch = you.pitch;
    this.fov = you.fov;
    this.there = reduced ? CALM_THERE_SEC : THERE_SEC;
    this.focus = from ? v(from.x, from.y - EYE_HEIGHT + CHEST, from.z) : eye;
    if (hit) this.way.push(hit);
    if (from) this.way.push(from);
    this.behind = from ? Math.abs(wrap(yawTo(eye, from) - yaw)) / Math.PI : 0;
    // The way the shot went on, and how much of that is across your view.
    const on = from && Math.hypot(eye.x - from.x, eye.z - from.z) > 0.3 ? Math.atan2(eye.x - from.x, eye.z - from.z) : yaw;
    const side = Math.sin(on) * Math.cos(yaw) - Math.cos(on) * Math.sin(yaw);
    const front = Math.sin(on) * Math.sin(yaw) + Math.cos(on) * Math.cos(yaw);
    this.knock = reduced ? { yaw: 0, pitch: 0, roll: 0 } : { yaw: -0.12 * side, pitch: 0.13 * front, roll: side >= 0 ? -1 : 1 };
    let best = { s: -Infinity, d: v(0, 0, 0) };
    for (const deg of reduced ? [] : BACKS) {
      const d = out(on + rad(deg), BACK_UP, BACK_M);
      const free = room(boxes, eye, d, BACK_M, MARGIN) / BACK_M;
      const s = free - 0.35 * Math.abs(rad(deg)) / Math.PI;
      if (s > best.s + 1e-6) best = { s, d: v(d.x * free, d.y * free, d.z * free) };
    }
    this.back = plus(eye, best.d);
    this.fastest = Math.max(45, (2.3 * far(this.back, from ?? eye)) / (this.there - HIT_SEC));
  }

  // They died or went away; it stays where they were.
  get lost(): boolean {
    return this.gone;
  }
  // 0 on the way to 1: they fill the picture.
  get closeness(): number {
    return smooth(ramp(this.t, 0.45, this.there + 0.1));
  }

  // One frame on. `q`: them now, null if they are not here. The first call is the moment itself.
  update(dt: number, q: Quarry | null) {
    const before = Math.max(0, this.t);
    this.t = this.t < 0 ? 0 : this.t + dt;
    const t = this.t;
    this.see(q, dt);
    const ahead = this.stand(t, before, dt);
    this.look(t, dt, ahead);
  }

  private see(q: Quarry | null, dt: number) {
    if (this.gone) this.taunting = false;
    else if (!q || !q.alive || (this.feet && far(this.feet, q.feet) > Math.max(GONE_M, 40 * dt))) {
      this.gone = this.feet !== null || this.t > 0;
      this.taunting = false;
      this.going = v(0, 0, 0);
    } else {
      const was = this.feet;
      this.feet = { ...q.feet };
      if (was && dt > 0) {
        const k = share(12, dt);
        this.going = v(mix(this.going.x, (q.feet.x - was.x) / dt, k), mix(this.going.y, (q.feet.y - was.y) / dt, k), mix(this.going.z, (q.feet.z - was.z) / dt, k));
      }
      this.taunting = q.taunting;
      const eye = v(q.feet.x, q.feet.y + EYE_HEIGHT, q.feet.z);
      const last = this.way[this.way.length - 1];
      if (!last || far(last, eye) > STEP_M) this.way.push(eye);
      if (!was) {
        this.focus = this.chest();
        this.face = q.yaw;
      }
      this.face += wrap(q.yaw - this.face) * share(5, dt);
    }
    const c = this.chest();
    this.focus = v(mix(this.focus.x, c.x, share(14, dt)), mix(this.focus.y, c.y, share(8, dt)), mix(this.focus.z, c.z, share(14, dt)));
  }

  private chest(): Vec3 {
    const f = this.feet;
    if (f) return v(f.x, f.y + CHEST, f.z);
    const from = this.you.from;
    return from ? v(from.x, from.y - EYE_HEIGHT + CHEST, from.z) : this.focus;
  }

  // Where it stands. Returns what is ahead of it if it can't see them from there yet.
  private stand(t: number, before: number, dt: number): Vec3 | null {
    const was = this.at;
    const ahead = this.fly(t, before, dt);
    if (t <= HIT_SEC || t > this.there + KEEP_SEC || !this.feet) return ahead;
    const flown = this.at;
    this.keepOff(dt);
    // (Both together still no faster than it may go.)
    const over = far(was, this.at) / (this.fastest * dt);
    if (over > 1) {
      const p = between(was, this.at, 1 / over);
      this.at = this.sees(was, p, HARD / 2) ? p : flown;
    }
    return ahead;
  }

  // Out of their way: back first, and up where a wall is behind it.
  private keepOff(dt: number) {
    const c = this.chest();
    const [x, z, d] = [this.at.x - c.x, this.at.z - c.z, Math.hypot(this.at.x - c.x, this.at.z - c.z)];
    if (d > KEEP_M * 1.5 || Math.abs(this.at.y - c.y) > 2.5) return;
    const most = this.fastest * dt;
    const go = (dir: Vec3, m: number) => {
      const free = Math.max(0, Math.min(m, most, room(this.boxes, this.at, dir, m, HARD) - 0.01));
      this.at = v(this.at.x + dir.x * free, this.at.y + dir.y * free, this.at.z + dir.z * free);
    };
    const low = c.y + KEEP_UP - this.at.y;
    if (low > 0.01) go(v(0, 1, 0), low * Math.min(1, (1.5 * KEEP_M - d) / 0.5));
    const rest = (m: number) => Math.sqrt(Math.max(0, KEEP_M ** 2 - m ** 2));
    const out = rest(this.at.y - c.y) - d;
    if (out > 0.01 && d > 0.05) go(v(x / d, 0, z / d), out);
    const up = rest(Math.hypot(this.at.x - c.x, this.at.z - c.z)) - (this.at.y - c.y);
    if (up > 0.01) go(v(0, 1, 0), up);
  }

  private fly(t: number, before: number, dt: number): Vec3 | null {
    if (t <= HIT_SEC) {
      this.at = between(this.you.eye, this.back, 1 - (1 - ramp(t, STILL_SEC, HIT_SEC)) ** 3);
      return null;
    }
    if (!this.feet && !this.you.from) return null; // nobody knows where to
    const goal = this.beside(dt);
    if (this.here) {
      // (A hop or a push shakes them, not the picture.)
      this.at = this.short(between(this.at, goal, share(26, dt)));
      return null;
    }
    // (Shot from behind: it turns to you first, then goes.)
    const eased = (x: number) => smoother(ramp(x, HIT_SEC + 0.08 * this.behind, this.there));
    const [a, b] = [eased(before), eased(t)];
    const way = this.route(goal);
    const route = this.around(way);
    let left = 0;
    route.forEach((p, i) => (left += far(i ? route[i - 1] : this.at, p)));
    let go = Math.min(b >= 1 ? left : left * ((b - a) / (1 - a)), this.fastest * dt);
    this.here = b >= 1 && go >= left;
    while (route.length > 0) {
      const d = far(this.at, route[0]);
      if (d > go) {
        this.at = between(this.at, route[0], go / d);
        break;
      }
      go -= d;
      const next = route.shift()!;
      this.at = { ...next };
      if (route.length > 0 && way.includes(next)) this.leg++;
    }
    if (route.length < 2) return null;
    // Round the corner: a few metres on.
    let on = 4;
    let p = this.at;
    for (const next of route) {
      const d = far(p, next);
      if (d >= on) return between(p, next, on / d);
      on -= d;
      p = next;
    }
    return null;
  }

  // The way, but round them instead of through them.
  private around(route: readonly Vec3[]): Vec3[] {
    if (!this.feet) return [...route];
    const c = this.chest();
    const goal = route[route.length - 1];
    const all: Vec3[] = [];
    let a = this.at;
    let left = false; // out a point that they stand on
    for (const b of route) {
      if (b !== goal && passes(c, b, b, KEEP_M)) {
        left = true;
        continue;
      }
      if (passes(c, a, b, KEEP_M - 0.05) || (left && !this.sees(a, b))) {
        const ring = this.ring(c, a, b);
        if (!ring) return [...route];
        all.push(...ring);
      }
      all.push(b);
      a = b;
      left = false;
    }
    return all;
  }

  // The shortest way from `a` to `b` by points round them, or over their head.
  private ring(c: Vec3, a: Vec3, b: Vec3): Vec3[] | null {
    const r = KEEP_M + 0.15;
    const at = Array.from({ length: RING }, (_, i) => v(c.x + Math.sin((i / RING) * 2 * Math.PI) * r, c.y + KEEP_UP + 0.1, c.z + Math.cos((i / RING) * 2 * Math.PI) * r));
    at.push(v(c.x, c.y + r + 0.3, c.z));
    // (Already closer, or their place is: no closer than that.)
    const m = Math.min(KEEP_M - 0.1, far(a, c) - 0.05, far(b, c) - 0.05);
    const open = (p: Vec3, q: Vec3) => !passes(c, p, q, m) && this.sees(p, q, HARD);
    const long = at.map((p, i) => (open(a, p) ? far(a, p) + (i === RING ? OVER_M : 0) : Infinity));
    const from = at.map(() => -1);
    const todo = new Set(at.keys());
    while (todo.size > 0) {
      const i = [...todo].reduce((x, y) => (long[y] < long[x] ? y : x));
      if (long[i] === Infinity) return null;
      if (open(at[i], b)) {
        const way: Vec3[] = [];
        for (let k = i; k >= 0; k = from[k]) way.unshift(at[k]);
        return way;
      }
      todo.delete(i);
      for (const k of i === RING ? todo : [(i + 1) % RING, (i + RING - 1) % RING, RING]) {
        const d = long[i] + far(at[i], at[k]) + (k === RING ? OVER_M : 0);
        if (todo.has(k) && d < long[k] && open(at[i], at[k])) [long[k], from[k]] = [d, i];
      }
    }
    return null;
  }

  // From here to `goal`: straight if that is free, else by the furthest point of the known
  // way it can see.
  private route(goal: Vec3): Vec3[] {
    const { way } = this;
    if (this.sees(this.at, goal)) {
      this.onWay = false;
      return [goal];
    }
    // On that way it only goes on. If it had left it for a place in front of them that a wall
    // hides now, it may have to go back to it.
    const least = this.onWay ? this.leg + 1 : 0;
    const furthest = (wide: number) => {
      for (let i = way.length - 1; i >= least; i--) if (this.sees(this.at, way[i], wide)) return i;
      return -1;
    };
    let next = furthest(SQUEEZE);
    if (next < 0 && !this.onWay) next = furthest(0.02);
    if (next >= 0) this.leg = next;
    this.onWay = true;
    return [...way.slice(this.leg), goal];
  }

  private sees(a: Vec3, b: Vec3, wide = SQUEEZE): boolean {
    const d = v(b.x - a.x, b.y - a.y, b.z - a.z);
    const len = Math.hypot(d.x, d.y, d.z);
    return len < 0.05 || room(this.boxes, a, d, len, wide) >= len - 0.02;
  }

  // The place in front of them. It drifts round them as they turn, never whips.
  private beside(dt: number): Vec3 {
    const c = this.chest();
    if (!this.nearAt || far(this.nearAt, c) > 2) {
      this.nearAt = c;
      this.near = around(this.boxes, c, NEAR_M + 4);
    }
    const nose = this.face + Math.PI;
    const now = this.round ?? Math.atan2(this.at.x - c.x, this.at.z - c.z);
    const reach = this.taunting ? TAUNT_M : NEAR_M;
    const speed = Math.hypot(this.going.x, this.going.y, this.going.z);
    const run = speed > 0.5 ? room(this.near, c, this.going, speed * LATER, MARGIN) / speed : 0;
    const then = (sec: number) => plus(c, v(this.going.x * Math.min(sec, run), this.going.y * Math.min(sec, run), this.going.z * Math.min(sec, run)));
    const soon = SOON.map(then);
    const later = then(LATER);
    // How far it can stand off on that side, now and in a moment.
    const space = (a: number, up: number) => {
      const d = out(a, up, reach);
      let least = room(this.near, c, d, reach, MARGIN);
      if (run > 0.02) for (const p of soon) least = Math.min(least, room(this.near, p, d, reach, HARD));
      return least;
    };
    let best = -Infinity;
    const last = this.wanted;
    const lastRise = this.wantedRise;
    for (const deg of ROUND) {
      const a = nose + rad(deg);
      const off =
        (this.taunting ? 1.4 : 0.9) * Math.max(0, Math.abs(rad(deg)) - rad(FRONT)) / Math.PI +
        0.7 * Math.abs(wrap(a - now)) / Math.PI;
      const tight = run > 0.02 ? Math.max(0, TIGHT_M - room(this.near, later, out(a, RISES[0], reach), reach, HARD)) : 0;
      for (const up of RISES) {
        const free = space(a, up);
        const same = this.round !== null && up === lastRise && Math.abs(wrap(a - last)) < 0.3;
        const s = (2 * free) / reach - 1.2 * Math.max(0, TIGHT_M - free) - 0.5 * tight - off - 0.6 * (up - RISES[0]) + (same ? 0.2 : 0);
        if (s <= best) continue;
        best = s;
        this.wanted = a;
        this.wantedRise = up;
      }
    }
    if (this.round === null) {
      this.round = this.wanted;
      this.rise = this.wantedRise;
    }
    // Short of room where it is now: out of there faster, and up if that helps.
    const short = ramp(TIGHT_M - space(this.round, this.rise), 0, 0.8);
    let rise = this.wantedRise;
    if (short > 0) for (const up of RISES) if (space(this.round, up) > space(this.round, rise) + 0.3) rise = up;
    const most = this.gone ? 0 : (this.taunting ? 3.2 : this.reduced ? 0.9 : 1.8) + 3 * short;
    const turn = Math.max(-most, Math.min(most, (3.5 + 4 * short) * wrap(this.wanted - this.round)));
    this.spin += (turn - this.spin) * share(8, dt);
    this.round += this.spin * dt;
    if (!this.gone) this.rise += (rise - this.rise) * share(4 + 6 * short, dt);
    // In before the wall is there, out again gently.
    const free = Math.min(space(this.round, this.rise), space(this.round + this.spin * 0.2, this.rise));
    this.dist += (free - this.dist) * share(free < this.dist ? 14 : 4, dt);
    const p = plus(this.focus, out(this.round, this.rise, this.dist));
    const seen = this.short(p);
    if (seen !== p) this.dist = Math.min(this.dist, Math.max(0.5, far(c, seen)));
    return seen;
  }

  // Whatever happens it is on their side of the wall.
  private short(p: Vec3): Vec3 {
    const c = this.chest();
    const d = v(p.x - c.x, p.y - c.y, p.z - c.z);
    const len = Math.hypot(d.x, d.y, d.z);
    const clear = room(this.near, c, d, len, HARD);
    return clear < len ? between(c, p, clear / len) : p;
  }

  private look(t: number, dt: number, ahead: Vec3 | null) {
    const { you, knock, reduced } = this;
    const known = this.feet !== null || you.from !== null;
    const to = ahead ?? v(this.focus.x, this.focus.y + 0.12, this.focus.z);
    if (known) {
      const [y, p] = [yawTo(this.at, to), pitchTo(this.at, to)];
      if (t <= HIT_SEC) {
        this.lookYaw = you.yaw + wrap(y - you.yaw);
        this.lookPitch = p;
      } else {
        this.lookYaw += wrap(y - this.lookYaw) * share(ahead ? 12 : 18, dt);
        this.lookPitch += (p - this.lookPitch) * share(ahead ? 12 : 18, dt);
      }
    } else {
      this.lookYaw = you.yaw;
      this.lookPitch = Math.min(you.pitch, -0.2);
    }
    // The further it has to turn, the sooner it begins.
    const turned = smoother(reduced ? ramp(t, HIT_SEC, 1) : ramp(t, 0.28 - 0.18 * this.behind, 0.68 - 0.18 * this.behind));
    const knocked = 1 - smooth(ramp(t, STILL_SEC, 0.42));
    const near = this.closeness;
    // Out of your head it glances at you, if you are anywhere in front of it.
    const me = v(you.eye.x, you.eye.y - 0.5, you.eye.z);
    const aside = wrap(yawTo(this.at, me) - you.yaw);
    const glance = reduced ? 0 : 0.6 * smooth(ramp(t, 0.12, 0.3)) * ramp(Math.abs(aside), 1.6, 1) * ramp(far(this.at, me), 0.8, 1.4);
    this.yaw = mix(you.yaw + aside * glance, this.lookYaw, turned) + knock.yaw * knocked;
    this.pitch = mix(mix(you.pitch, pitchTo(this.at, me), glance), this.lookPitch, turned) + knock.pitch * knocked;
    this.roll = knock.roll * (0.1 + 0.2 * smooth(ramp(t, STILL_SEC, 0.3))) * (1 - smooth(ramp(t, 0.34, 0.74)));
    const push = reduced ? 0 : 6 * smooth(ramp(t, HIT_SEC, 0.6)) * (1 - near);
    this.fov = mix(you.fov, Math.min(you.fov, reduced ? CALM_FOV : CLOSE_FOV), known ? near : 0) + push;
  }
}

// The plate is on the left of the picture: they stand a little right of the middle. How far
// to turn the lens for that, `near` 0 to 1.
export const aside = (fov: number, aspect: number, near: number) => Math.atan(0.16 * Math.tan(rad(fov) / 2) * aspect) * ramp(aspect, 0.8, 1.6) * near;

// Does the line from `a` to `b` come closer to somebody (`c`, their chest) than `m`?
function passes(c: Vec3, a: Vec3, b: Vec3, m: number): boolean {
  const d = v(b.x - a.x, b.y - a.y, b.z - a.z);
  const k = ramp((c.x - a.x) * d.x + (c.y - a.y) * d.y + (c.z - a.z) * d.z, 0, Math.max(1e-6, d.x * d.x + d.y * d.y + d.z * d.z));
  return far(between(a, b, k), c) < m;
}

// Only the walls near `p`.
function around(all: readonly AABB[], p: Vec3, m: number): AABB[] {
  return all.filter((b) => b.max.x > p.x - m && b.min.x < p.x + m && b.max.y > p.y - m && b.min.y < p.y + m && b.max.z > p.z - m && b.min.z < p.z + m);
}
