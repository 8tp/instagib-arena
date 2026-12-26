// Where our own robots in the Plaza are: at their day's work (habits.ts), or, while a case
// battle goes on nearby, beside it. Up to four walk over and stand in a loose half circle on
// the far side of it, are glad about a gold or red one, clap at the end, walk back and go on
// exactly where they left off. Each browser does this for itself: only a picture, no message,
// and nobody is in anybody's way. No Three.js here.
import { TIER_META, type Tier } from '../items/types';
import type { AABB, Vec3 } from '../types';
import { BEAT, beatAt, knownAt } from './battle-beats';
import { Day, WATCHING, type Motion, type Now } from './habits';
import type { Habit, Resident } from './plan';

// A battle as it is seen here. `clock`: ms, the one `startAt` is on; `tiers`: the better one of
// each round whose reels have begun.
export type Show = { id: number; at: Vec3; startAt: number; rounds: number; clock: number; tiers: readonly Tier[] };

const NEAR = 15; // m. From here they come …
const FURTHER = 22; // … and from here if there are not even
const LEAST = 2;
const MOST = 4;
const [HURRY, HOME] = [2.5, 1.7]; // m/s
const TURN = 5; // rad/s
const GLAD = TIER_META.legendary.rank; // gold, red and above
const GLAD_SEC = 2.3;
const CLAP_SEC = 3.2;
const FRESH = 700; // ms: what has been known longer is no surprise any more
const CATCH_UP = 0.12; // s a second: how a day that was held up gets back to everybody else's
const LEVEL = 0.12;
const WAY_OFF = 0.35; // s somebody stands badly before they move
const ELBOW = 1; // m round a real person that stays free
const HALF = 1.8; // m from the middle to each of the two
// Where they stand: rad off the far side, and how far from the middle.
const SPOTS: readonly (readonly [off: number, far: number])[] = [[0.3, 3.6], [-0.35, 3.9], [0.95, 3.7], [-1, 3.5], [0, 4.6], [0.65, 4.7], [-0.7, 4.8], [1.4, 4.1], [-1.45, 4.2]];
// Who can leave what they do. The others look over from where they are.
const FREE: ReadonlySet<Habit> = new Set<Habit>(['sweep', 'stroll', 'tea', 'wall', 'sit']);
const STANDS: ReadonlySet<Habit> = new Set<Habit>(['sweep', 'stroll', 'tea']); // and turns round, if there is no way

const round = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a: Vec3, b: Vec3) => Math.atan2(a.x - b.x, a.z - b.z);

// ── The floor round a battle, in squares: where a robot can walk ─────────────
const CELL = 0.4;
const N = 121; // squares each way: 24 m to every side
const BODY = 0.36;
const KEEP = 2.9; // m round the middle belong to the two and their cases

export class Ground {
  private readonly open = new Uint8Array(N * N);
  private readonly x0: number;
  private readonly z0: number;

  constructor(private readonly mid: Vec3, boxes: readonly AABB[]) {
    [this.x0, this.z0] = [mid.x - (N * CELL) / 2, mid.z - (N * CELL) / 2];
    const { y } = mid;
    const fill = (b: AABB, by: number, to: 0 | 1) => {
      const [i0, i1, k0, k1] = [Math.ceil((b.min.x - by - this.x0) / CELL - 0.5), Math.floor((b.max.x + by - this.x0) / CELL - 0.5), Math.ceil((b.min.z - by - this.z0) / CELL - 0.5), Math.floor((b.max.z + by - this.z0) / CELL - 0.5)];
      for (let k = Math.max(0, k0); k <= Math.min(N - 1, k1); k++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) this.open[k * N + i] = to;
    };
    for (const b of boxes) if (Math.abs(b.max.y - y) <= LEVEL) fill(b, 0, 1);
    for (const b of boxes) if (b.max.y > y + 0.3 && b.min.y < y + 1.8) fill(b, BODY, 0);
    for (let c = 0; c < N * N; c++) if (this.open[c] && flat(this.at(c), mid) < KEEP) this.open[c] = 0;
  }
  private at(c: number): Vec3 {
    return { x: this.x0 + ((c % N) + 0.5) * CELL, y: this.mid.y, z: this.z0 + (Math.floor(c / N) + 0.5) * CELL };
  }
  private cell(p: Vec3): number {
    const [i, k] = [Math.floor((p.x - this.x0) / CELL), Math.floor((p.z - this.z0) / CELL)];
    return i < 0 || k < 0 || i >= N || k >= N ? -1 : k * N + i;
  }
  free(p: Vec3): boolean {
    return this.open[this.cell(p)] === 1;
  }
  line(a: Vec3, b: Vec3): boolean {
    const n = Math.ceil(flat(a, b) / 0.15);
    for (let i = 0; i <= n; i++) if (!this.free({ x: a.x + ((b.x - a.x) * i) / (n || 1), y: 0, z: a.z + ((b.z - a.z) * i) / (n || 1) })) return false;
    return true;
  }
  // The nearest free place: whoever sits or leans is not on one.
  private step(p: Vec3): number {
    let [best, least] = [-1, 1.6];
    for (let c = 0; c < N * N; c++) {
      if (!this.open[c]) continue;
      const far = flat(this.at(c), p);
      if (far < least) [best, least] = [c, far];
    }
    return best;
  }
  // From one place to another, without the start. Null: there is no way.
  way(from: Vec3, to: Vec3): Vec3[] | null {
    if (this.line(from, to)) return [{ ...to }];
    const [a, b] = [from, to].map((p) => (this.free(p) ? this.cell(p) : this.step(p)));
    if (a < 0 || b < 0) return null;
    // Back from the end, so that the steps lie in the right order.
    const next = new Int32Array(N * N).fill(-1);
    const line = [b];
    next[b] = b;
    for (let n = 0; n < line.length && next[a] < 0; n++) {
      const c = line[n];
      const [i, k] = [c % N, Math.floor(c / N)];
      for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const [x, z] = [i + di, k + dk];
        const o = z * N + x;
        if (x < 0 || z < 0 || x >= N || z >= N || !this.open[o] || next[o] >= 0) continue;
        if (di && dk && !(this.open[k * N + x] && this.open[z * N + i])) continue; // not across a corner
        next[o] = c;
        line.push(o);
      }
    }
    if (next[a] < 0) return null;
    const steps: Vec3[] = [];
    for (let c = a; ; c = next[c]) {
      steps.push(this.at(c));
      if (c === b) break;
    }
    if (this.free(to)) steps.push({ ...to });
    // Straight on, as far as one can see.
    const out: Vec3[] = [];
    let here = this.free(from) ? from : steps[0];
    if (here !== from) out.push(here);
    for (let i = 0; i < steps.length;) {
      let j = steps.length - 1;
      while (j > i && !this.line(here, steps[j])) j--;
      out.push((here = steps[j]));
      i = j + 1;
    }
    if (!this.free(to)) out.push({ ...to });
    return out;
  }
}

// Does somebody at `p` stand before the battle, seen from `eye`?
export function covers(eye: Vec3, mid: Vec3, p: Vec3): boolean {
  const far = flat(eye, mid);
  if (far < 0.5) return false;
  const [x, z] = [(mid.x - eye.x) / far, (mid.z - eye.z) / far];
  const along = (p.x - eye.x) * x + (p.z - eye.z) * z;
  const aside = Math.abs((p.x - eye.x) * z - (p.z - eye.z) * x);
  return along > 0 && along < far && aside < 0.5 + (HALF + 0.5) * (along / far);
}

type Errand = Now & {
  show: Show;
  ground: Ground;
  left: Now; // what it did when it left …
  at: number; // … and when in its day that was, s
  habit: Habit;
  way: Vec3[];
  state: 'go' | 'stand' | 'home' | 'turn'; // turn: back to how it stood
  wait: number; // s before it does anything
  react: number; // s: nobody is glad in the same moment
  speed: number;
  badly: number; // s it has stood in the way
  known: number; // rounds it has seen
  glad: number; // s left; before that `soon`
  soon: number;
};

export class Crowd {
  private readonly days: Day[];
  private readonly late: number[]; // s each one's day is behind
  private readonly errands = new Map<number, Errand>();
  private readonly known = new Map<number, Show>(); // the battles somebody has been asked to
  private shows: readonly Show[] = [];

  constructor(private readonly residents: readonly Resident[]) {
    this.days = residents.map((r) => new Day(r));
    this.late = residents.map(() => 0);
  }

  // `sec`: the clock everybody shares.
  at(i: number, sec: number): Now {
    return this.errands.get(i) ?? this.days[i].at(sec - this.late[i]);
  }
  // A battle it looks at.
  sees(i: number, pos: Vec3): Vec3 | null {
    const e = this.errands.get(i);
    if (e) return e.state === 'go' || e.state === 'stand' ? e.show.at : null;
    if (this.residents[i].habit === 'dance') return null;
    return this.shows.find((s) => flat(s.at, pos) < NEAR)?.at ?? null;
  }

  // Once a frame, before anybody asks where they are. `eye`: the camera; `people`: everybody's
  // feet as they are drawn, yours too.
  step(dt: number, sec: number, shows: readonly Show[], eye: Vec3, people: readonly Vec3[], boxes: readonly AABB[]): void {
    this.shows = shows;
    for (const [i, s] of this.late.entries()) if (s > 0 && !this.errands.has(i)) this.late[i] = Math.max(0, s - CATCH_UP * dt);
    for (const s of shows) {
      const was = this.known.get(s.id);
      this.known.set(s.id, s);
      if (!was && s.clock < knownAt(s.startAt, s.rounds - 1)) this.invite(s, sec, eye, people, boxes);
    }
    if (this.errands.size === 0) {
      if (shows.length === 0) this.known.clear();
      return;
    }
    dt = Math.min(dt, 0.1);
    for (const [i, e] of this.errands) {
      const now = shows.find((s) => s.id === e.show.id);
      e.show = now ?? { ...e.show, clock: e.show.clock + dt * 1000 }; // (they still clap when it is gone)
      if (this.go(i, e, dt, eye, people)) continue;
      this.errands.delete(i);
      this.late[i] = Math.max(0, sec - e.at);
    }
  }

  private invite(show: Show, sec: number, eye: Vec3, people: readonly Vec3[], boxes: readonly AABB[]): void {
    const near = this.residents.flatMap((r, i) => {
      if (!FREE.has(r.habit) || this.errands.has(i)) return [];
      const now = this.days[i].at(sec - this.late[i]);
      const far = flat(now.pos, show.at);
      return far < FURTHER && Math.abs(now.pos.y - show.at.y) <= LEVEL ? [{ i, habit: r.habit, now, far }] : [];
    }).sort((a, b) => a.far - b.far);
    if (!near.length) return;
    const ground = new Ground(show.at, boxes);
    const left = (knownAt(show.startAt, show.rounds - 1) - show.clock) / 1000;
    let come = 0;
    for (const { i, habit, now, far } of near) {
      if (far > (come < LEAST ? FURTHER : NEAR) || come === MOST) break;
      const spot = this.spot(show, ground, now.pos, eye, people);
      const way = spot && ground.way(now.pos, spot);
      const wait = 0.15 + come * 0.22;
      const there = way && way.reduce(([sum, p], q) => [sum + flat(p, q), q] as [number, Vec3], [0, now.pos] as [number, Vec3])[0] / HURRY + wait < left + 0.6;
      if (!there && (!STANDS.has(habit) || far > NEAR || far < 3 || covers(eye, show.at, now.pos))) continue;
      this.errands.set(i, {
        ...now, show, ground, left: now, at: sec - this.late[i], habit, way: there ? way : [], state: there ? 'go' : 'stand',
        wait, react: 0.08 + ((i * 7) % 5) * 0.06, speed: 0, badly: 0, known: beatAt(show.startAt, show.rounds, show.clock).known, glad: 0, soon: 0,
      });
      if (there) come++;
    }
  }

  // A free place for one more, near where it comes from: on the far side, nobody close, no wall between.
  private spot(show: Show, ground: Ground, from: Vec3, eye: Vec3, people: readonly Vec3[]): Vec3 | null {
    const { at } = show;
    const far = toward(at, eye); // from the lens on
    const taken = [...this.errands.values()].filter((e) => e.show.id === show.id && e.left.pos !== from).map((e) => e.way.at(-1) ?? e.pos);
    let best: Vec3 | null = null;
    let least = Infinity;
    for (const [n, [off, r]] of SPOTS.entries()) {
      const p = { x: at.x + Math.sin(far + off) * r, y: at.y, z: at.z + Math.cos(far + off) * r };
      if (!ground.free(p) || covers(eye, at, p) || taken.some((o) => flat(o, p) < 1.25) || people.some((o) => flat(o, p) < ELBOW + 0.4)) continue;
      const cost = flat(from, p) + n * 0.8;
      if (cost < least) [best, least] = [p, cost];
    }
    return best;
  }

  // False: it is back at its day.
  private go(i: number, e: Errand, dt: number, eye: Vec3, people: readonly Vec3[]): boolean {
    const { show, ground } = e;
    const last = knownAt(show.startAt, show.rounds - 1);
    const beat = beatAt(show.startAt, show.rounds, show.clock);
    const over = show.clock > last + BEAT.call + CLAP_SEC * 1000 || (!this.shows.some((s) => s.id === show.id) && !beat.called);
    const moves = WATCHING[e.habit]();
    e.since += dt;
    const does = (m: Motion) => { if (m !== e.motion) [e.motion, e.since] = [m, 0]; };
    const back = (wait: number) => {
      e.state = 'home';
      e.wait = wait;
      e.way = flat(e.pos, e.left.pos) < 0.05 ? [] : ground.way(e.pos, e.left.pos) ?? [{ ...e.left.pos }];
      return true;
    };
    if (over && (e.state === 'go' || e.state === 'stand')) back(0.1 + (i % 4) * 0.4);
    const middle = toward(e.pos, show.at);
    if (e.wait > 0) {
      e.wait -= dt;
      e.speed = 0;
      if (e.state === 'go' && STANDS.has(e.habit)) this.turn(e, middle, dt);
      return true;
    }
    if (e.way.length) {
      does(moves.go);
      this.walk(e, dt, e.state === 'go' ? HURRY : HOME, people);
      return true;
    }
    if (e.state === 'home') {
      e.state = 'turn';
      e.pos = { ...e.left.pos };
    }
    if (e.state === 'turn') {
      if (!moves.sits) does(moves.go);
      this.turn(e, e.left.yaw, dt);
      return Math.abs(round(e.yaw - e.left.yaw)) > 0.001;
    }
    e.state = 'stand';
    this.turn(e, middle, dt);

    // In somebody's way, or between a lens and the two: another place.
    const badly = covers(eye, show.at, e.pos) || people.some((p) => flat(p, e.pos) < ELBOW);
    e.badly = badly ? e.badly + dt : 0;
    if (e.badly > WAY_OFF) {
      e.badly = 0;
      const spot = this.spot(show, ground, e.pos, eye, people);
      const way = spot && ground.way(e.pos, spot);
      if (!way) return back(0);
      e.way = way;
      e.state = 'go';
      return true;
    }
    if (beat.known > e.known) {
      e.known = beat.known;
      const tier = show.tiers[beat.known - 1];
      if (tier && TIER_META[tier].rank >= GLAD && show.clock - knownAt(show.startAt, beat.known - 1) < FRESH) [e.soon, e.glad] = [e.react, GLAD_SEC];
    }
    if (e.soon > 0) e.soon -= dt;
    else if (e.glad > 0) {
      e.glad -= dt;
      return does(moves.glad), true;
    }
    does(beat.called && show.clock > last + BEAT.call + e.react * 1000 ? moves.clap : moves.stand);
    return true;
  }

  private turn(e: Errand, to: number, dt: number): void {
    const by = round(to - e.yaw);
    const step = Math.min(Math.abs(by), TURN * dt, Math.abs(by) * (1 - Math.exp(-9 * dt)) + 0.4 * dt);
    e.yaw = round(e.yaw + Math.sign(by) * step);
  }

  // Along its way, round whoever stands in it.
  private walk(e: Errand, dt: number, pace: number, people: readonly Vec3[]): void {
    let to = e.way[0];
    if (e.way.length > 1 && flat(e.pos, to) < 0.35 && e.ground.line(e.pos, e.way[1])) {
      e.way.shift();
      to = e.way[0];
    }
    const far = flat(e.pos, to);
    const [x, z] = far > 1e-6 ? [(to.x - e.pos.x) / far, (to.z - e.pos.z) / far] : [0, 0];
    const end = e.way.length === 1;
    this.turn(e, toward(e.pos, to), dt);
    // Slower while it still turns, and before the end.
    const off = far > 0.1 ? Math.abs(round(toward(e.pos, to) - e.yaw)) : 0;
    const want = pace * Math.max(0.15, 1 - off / 1.2) * (end ? Math.min(1, 0.15 + far / 0.7) : 1);
    e.speed += (want - e.speed) * (1 - Math.exp(-7 * dt));
    const step = Math.min(far, e.speed * dt);
    let [dx, dz] = [x * step, z * step];
    for (const p of people) {
      const d = flat(p, e.pos);
      if (d >= ELBOW || d < 1e-3 || flat(p, e.show.at) < HALF + 0.6) continue;
      const [ax, az] = [(e.pos.x - p.x) / d, (e.pos.z - p.z) / d];
      const side = ax * z - az * x >= 0 ? 1 : -1;
      const push = (1 - d / ELBOW) * 2.4 * dt;
      dx += (ax + side * z) * push;
      dz += (az - side * x) * push;
    }
    const next = { x: e.pos.x + dx, y: e.pos.y, z: e.pos.z + dz };
    e.pos = e.ground.free(next) || !e.ground.free(e.pos) ? next : { x: e.pos.x + x * step, y: e.pos.y, z: e.pos.z + z * step };
    if (flat(e.pos, to) < 0.02) e.way.shift();
    else if (e.ground.free(e.pos) && e.ground.free(to) && !e.ground.line(e.pos, to)) e.way = e.ground.way(e.pos, e.way.at(-1)!) ?? e.way; // it was pushed off
  }
}
