// One run of a drill, or free practice: robots, clock, score, and every shot with
// the place it landed. No picture and no sound in here (index.ts and bodies.ts do
// that), so a test or a simulated player can run it: tests/training-drills.test.ts.

import { BotBrain } from '../bot-brain';
import { withChance } from '../chance';
import { rayAabb } from '../collision';
import * as Math from '../sim-math';
import { BOT_HEADSHOT_THRESHOLD, EYE_HEIGHT, HIT_HEIGHT, HIT_RADIUS, RAIL_COOLDOWN } from '../constants';
import type { ArenaMap } from '../arena-map-data';
import type { AABB, Vec3 } from '../types';
import { BOTS } from '../bot-looks';
import {
  BEHIND_AT, BEHIND_ZONE, LENGTH, ROAM_AT, ROAM_ZONE, WARMUP, airborne, around, behindYou, headOnly, nextSpot, stepOut, strafer,
  type DrillId, type Entry, type Part, type Spot,
} from './drills';
import type { Free, Rule, ShotMark } from './hud';
import { COURSE, DUEL, RANGE, cut, pitMap, type Mark, type PartId } from './layout';
import { Robot, sees, still, wallAt, type Me } from './robots';
import { Dice } from './seed';
import { FlickWatch, aimAt, between, flick, landed, runs, wrap, type Aim, type Flick } from './shots';

export type { Free, FreeMoves, ShotMark } from './hud';
export const FREE_DEFAULT: Free = { robots: 3, moves: 'strafe', shoot: false, fast: false };
export type RunId = DrillId | 'free';

export type Miss = { side: number; up: number }; // the way the shot went by, for the small mark in a drill
export type Ghost = { step: number; xyz: number[]; splits: number[] };

export type Event =
  | { kind: 'fire'; id: string; from: Vec3; to: Vec3; hit: boolean } // a robot shot; `hit` = you are (or would be) out
  | { kind: 'spawn'; id: string }
  | { kind: 'gone'; id: string }
  | { kind: 'go' } // the clock starts
  | { kind: 'gate'; index: number }
  | { kind: 'back'; pos: Vec3; yaw: number | null } // you are put there; yaw null = keep looking where you look
  | { kind: 'done' };

// What anybody drawn or shot at has: a Robot, or the duel's bot.
export type Actor = { readonly id: string; readonly name: string; pos: Vec3; yaw: number; pitch: number; headsOnly: boolean; ready: boolean };

const SAMPLE = 1 / 16;
const LEAD = 0.9; // s between the start and the first robot
const DUEL_TO = 5;
export const LIVES = 3; // climb and strikes
const ENOUGH = 240; // s; a run without a clock ends here, for a program or a wonder
const OUT = 1; // s until somebody shot in a duel is back
const EYES = 1 / 20; // how often it is looked who is in view

const RANGE_BOX: AABB = { min: { x: -37, y: 3, z: -28.5 }, max: { x: 4, y: 24, z: 29 } };
let rangeMap: ArenaMap | null = null;
let pit: ArenaMap | null = null;
// k to the n; the engine's own ** may round as it likes.
function shrink(k: number, n: number): number {
  let v = 1;
  for (; n > 0; n--) v *= k;
  return v;
}
const inside = (p: Vec3, b: AABB, up = 0.15) => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y - up && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;

export class Session {
  phase: 'ready' | 'live' | 'done' = 'ready';
  t = 0; // drill time; below zero while getting ready
  score = 0; // robots hit, in time
  shots = 0;
  landed = 0; // shots that hit
  lost = 0; // robots that shot first or got away
  readonly marks: ShotMark[] = [];
  readonly flicks: Flick[] = [];
  lastMiss: (Miss & { n: number }) | null = null;
  events: Event[] = [];
  robots: Robot[] = [];

  // duel
  readonly duel: [number, number] = [0, 0];
  private brain: BotBrain | null = null;
  private brainBack = 0;
  private down = 0; // s until you are back
  private safe = 0; // s nobody can shoot you
  // course
  gate = 0;
  falls = 0;
  readonly splits: number[] = [];
  private readonly track: number[] = [];
  private nextSample = 0;

  readonly length: number; // s, 0 = no end
  private readonly dice: Dice;
  private map: ArenaMap;
  private spot: Spot | null = null;
  private spawnIn = 0;
  private spawnIn2 = 0;
  private names: string[] = [];
  private made = 0;
  private part = -1;
  // How quick you are, 0 to 1: the quicker, the denser they come.
  pace = 0;
  private ears = 3.2; // "behind": s until it shoots, less with every hit, more when it got you
  private since = 0; // when the gun was ready again after your last hit
  private hitTime = 0;
  private readonly wait = new Map<string, number>(); // free practice: when each shoots
  private readonly keys = new Map<string, string>(); // who has which zone
  private readonly shotAt = new Set<string>();
  private trail: Vec3[] = [];

  constructor(readonly id: RunId, readonly seed: number, readonly level = 3, public free: Free = FREE_DEFAULT, readonly rule: Rule | null = null) {
    this.dice = new Dice(seed);
    this.length = rule ? 0 : id === 'warmup' ? WARMUP.reduce((n, w) => n + w.seconds, 0) : id === 'free' || id === 'duel' || id === 'course' ? 0 : LENGTH[id];
    this.map = id === 'duel' ? (pit ??= pitMap()) : id === 'behind' ? (pit ??= pitMap()) : (rangeMap ??= cut(RANGE_BOX));
    if (id === 'free') this.phase = 'live';
    else this.t = id === 'duel' ? -1.4 : -LEAD;
    if (id === 'duel') this.meet(level);
  }

  // The bot walks into the pit.
  private meet(level: number, at = DUEL.spawns[1].pos) {
    const brain = withChance(this.roll, () => new BotBrain('duel', at, duelSkill(level)));
    withChance(this.roll, () => brain.respawn(at, this.map));
    this.brain = brain;
    this.events.push({ kind: 'spawn', id: 'duel' });
  }

  private readonly roll = () => this.dice.next();

  // Where this drill starts, and where it puts you back.
  mark(): Mark {
    const drill = this.now();
    if (drill === 'duel') return { ...DUEL.spawns[0], yaw: aimAt(DUEL.spawns[0].pos, { x: 18, y: 0, z: 0 }).yaw };
    if (drill === 'behind') return { pos: BEHIND_AT, yaw: 0 };
    if (drill === 'roam') return { pos: ROAM_AT, yaw: 0 };
    return drill === 'course' ? COURSE.start : RANGE.mark;
  }

  // The bit of the warm-up that is on, or the drill itself.
  now(): Part | 'course' | 'free' {
    if (this.id !== 'warmup') return this.id;
    let t = Math.max(0, this.t);
    for (const w of WARMUP) if ((t -= w.seconds) < 0) return w.drill;
    return WARMUP[WARMUP.length - 1].drill;
  }

  get frozen(): boolean {
    return this.down > 0 || (this.id === 'duel' && this.phase === 'ready');
  }
  get canFire(): boolean {
    return this.down <= 0 && this.phase !== 'done' && !(this.id === 'duel' && this.phase === 'ready');
  }
  // Lives left, where there are any.
  get lives(): number | null {
    return this.rule && this.rule !== 'nomiss' ? LIVES - this.lost : null;
  }
  get isDown(): boolean {
    return this.down > 0;
  }

  actors(): Actor[] {
    const list: Actor[] = this.robots.map((r) => ({ id: r.id, name: r.name, pos: r.pos, yaw: r.yaw, pitch: r.pitch, headsOnly: r.headsOnly, ready: r.age > 0.12 }));
    if (this.brain && this.brainBack <= 0) list.push({ id: 'duel', name: BOTS[(this.seed + (this.rule ? this.score : 0)) % BOTS.length].name, pos: this.brain.pos, yaw: this.brain.yaw, pitch: this.brain.pitch, headsOnly: false, ready: true });
    return list;
  }

  // ── the clock ─────────────────────────────────────────────────────────────
  step(dt: number, me: Me) {
    if (this.phase === 'done') {
      for (const r of this.robots) r.step(dt, this.map, me);
      return;
    }
    const before = this.t;
    if (this.id !== 'course' || this.phase === 'live') this.t += dt;
    if (this.phase === 'ready' && this.id !== 'course' && before < 0 && this.t >= 0) {
      this.phase = 'live';
      this.events.push({ kind: 'go' });
    }
    if (this.safe > 0) this.safe -= dt;
    this.trail.push({ ...me.pos });
    if (this.trail.length > 15) this.trail.shift(); // where you were 0.23 s ago

    const drill = this.now();
    if (this.id === 'warmup') this.nextPart(drill);
    if (drill === 'course') this.stepCourse(me);
    else if (drill === 'duel') this.stepDuel(dt, me);
    else {
      this.stepRobots(dt, me);
      if (drill !== 'free') {
        const zone = drill === 'behind' ? BEHIND_ZONE : drill === 'roam' ? ROAM_ZONE : RANGE.zone;
        if (!inside(me.pos, zone)) this.events.push({ kind: 'back', pos: this.mark().pos, yaw: null });
      }
    }
    if (this.t >= (this.length || (this.rule ? ENOUGH : Infinity)) && this.phase === 'live') this.end();
  }

  private nextPart(drill: Part | 'course' | 'free') {
    const part = WARMUP.findIndex((w) => w.drill === drill);
    if (part === this.part) return;
    this.part = part;
    for (const r of [...this.robots]) this.remove(r);
    this.spawnIn = this.spawnIn2 = 0;
    if (part === 0) return;
    const m = this.mark();
    this.events.push({ kind: 'back', pos: m.pos, yaw: drill === 'duel' ? m.yaw : null });
    this.trail = [];
    if (drill === 'duel') {
      this.map = pit ??= pitMap();
      this.safe = 1;
      this.meet(Math.max(1, this.level - 1));
    }
  }

  private end() {
    this.phase = 'done';
    for (const r of this.robots) r.state = 'out';
    this.events.push({ kind: 'done' });
  }

  // ── robots ────────────────────────────────────────────────────────────────
  private name(): string {
    if (!this.names.length) {
      this.names = BOTS.map((b) => b.name);
      for (let i = this.names.length - 1; i > 0; i--) {
        const j = Math.floor(this.dice.next() * (i + 1));
        [this.names[i], this.names[j]] = [this.names[j], this.names[i]];
      }
    }
    return this.names.pop()!;
  }

  private add(e: Entry, headsOnly = false): Robot {
    const r = new Robot(`r${this.made++}`, this.name(), e.at, e.pilot, headsOnly);
    this.robots.push(r);
    this.keys.set(r.id, e.key);
    this.events.push({ kind: 'spawn', id: r.id });
    return r;
  }

  private remove(r: Robot) {
    this.robots.splice(this.robots.indexOf(r), 1);
    this.keys.delete(r.id);
    this.wait.delete(r.id);
    this.events.push({ kind: 'gone', id: r.id });
  }

  private stepRobots(dt: number, me: Me) {
    const drill = this.now();
    if (this.phase === 'live') this.feed(drill, dt, me);

    const floor = this.now() === 'behind' ? -1 : 3;
    for (const r of [...this.robots]) {
      r.step(dt, this.map, me);
      if (r.state === 'gone' || r.pos.y < floor) {
        this.remove(r);
        continue;
      }
      if ((r.look -= dt) <= 0) {
        r.look = EYES; // each on its own clock, so the rays never come all in one frame
        r.inView = sees(this.map, me.pos, r.pos);
        if (r.inView && r.seenAt === null) {
          r.seenAt = this.t;
          r.watch = new FlickWatch({ yaw: me.yaw, pitch: me.pitch });
          r.due = this.t + me.gun + this.stay(this.robots.length - 1);
          if (drill === 'doors') r.fires = this.t + me.gun + this.windUp();
        }
      }
      r.watch?.step(this.t, me);
      if (r.state !== 'in') continue;
      if (r.fires !== null && this.t >= r.fires) {
        r.fires = null;
        this.gone();
        this.fire(r, me.pos, true);
        r.state = 'out';
        if (drill === 'behind') this.remove(r);
      } else if (r.seenAt === null && r.age > (drill === 'flick' || drill === 'doors' ? 1.5 : 2.5) && drill !== 'free') {
        this.remove(r); // never came into view
      } else if (drill === 'roam' && Math.hypot(r.pos.x - me.pos.x, r.pos.z - me.pos.z) > 20) {
        this.remove(r); // you left it behind
      } else if ((drill === 'flick' || this.rule) && this.t > r.due) {
        this.gone();
        if (drill === 'flick') r.state = 'out';
        else this.remove(r);
      } else if (drill === 'roam' || (drill === 'free' && this.free.shoot)) this.shootBack(r, me);
    }
  }

  // One got away, or got you.
  private gone() {
    this.lost++;
    this.pace *= 0.7;
    this.ears = Math.min(3.6, this.ears + 0.35);
    if (this.rule === 'nomiss' || this.lives === 0) this.end();
  }

  // Seconds a robot stays once you see it and your gun is ready.
  private stay(others: number): number {
    const n = this.score + this.lost;
    if (this.rule === 'nomiss') return Math.max(0.55, 2.2 * shrink(0.965, n));
    if (this.rule === 'strikes') return Math.max(2.2, 4.5 * shrink(0.985, n));
    return 1.7 + 0.9 * others;
  }

  // Seconds a robot in a doorway needs before it shoots: a slow bot's at first,
  // a very good one's after a dozen hits.
  windUp(): number {
    return Math.max(0.58, 1.05 - 0.035 * this.score);
  }

  private feed(drill: Part | 'course' | 'free', dt: number, me: Me) {
    const here = this.robots.filter((r) => r.state === 'in');
    const d = this.dice;
    if (drill === 'flick' || drill === 'doors') {
      // The next one is already on its way when you hit the last: in view about when
      // your gun is ready again, earlier the quicker you are, and then two at a time.
      const many = drill === 'flick' && this.pace > 0.6 && !this.rule ? 2 : 1;
      if (here.length >= many || me.gun > 0.62 + 0.5 * this.pace) return;
      if (here.length && here[here.length - 1].age < 0.45) return;
      if (this.spawnIn <= 0) this.spawnIn = d.range(0.02, 0.2);
      if ((this.spawnIn -= dt) > 0) return;
      this.spot = nextSpot(d, RANGE.mark.pos, this.spot, drill === 'doors');
      this.add({ at: { ...this.spot.hide }, pilot: stepOut(this.spot), stay: 0, key: '' });
    } else if (drill === 'behind') {
      if (here.length || me.gun > 0.55) return;
      if (this.spawnIn <= 0) this.spawnIn = d.range(0.15, 0.75);
      if ((this.spawnIn -= dt) > 0) return;
      const r = this.add(behindYou(d, me.pos, me.yaw, (me.gun + this.ears) * 0.55));
      r.fires = this.t + me.gun + this.ears;
    } else if (this.rule === 'strikes') {
      // Soon faster than the gun: then it is about whom you take first.
      if ((this.spawnIn -= dt) > 0 || here.length > 4) return;
      this.spawnIn = Math.max(0.85, 2 * shrink(0.975, this.score + this.lost));
      this.add(strafer(d, [...this.keys.values()]));
    } else {
      const many = drill === 'free' ? this.free.robots : drill === 'roam' || this.pace > 0.75 ? 3 : 2;
      while (here.length > many) this.remove(here.pop()!);
      if (here.length >= many) return;
      if (this.spawnIn2 <= 0) this.spawnIn2 = here.length ? 0.4 - 0.3 * this.pace : 0.1;
      if ((this.spawnIn2 -= dt) > 0) return;
      const taken = [...this.keys.values()];
      if (drill === 'heads') this.add(headOnly(d, taken), true);
      else if (drill === 'air') this.add(airborne(d, taken));
      else if (drill === 'strafe') this.add(strafer(d, taken));
      else if (drill === 'roam') this.add(around(d, me.pos, me.yaw, here.map((r) => r.pos)));
      else {
        const how = this.free.moves === 'mix' ? d.pick(['still', 'strafe', 'air'] as const) : this.free.moves;
        const e = how === 'air' ? airborne(d, taken) : strafer(d, taken);
        this.add(how === 'still' ? { ...e, pilot: still } : e);
      }
    }
  }

  private shootBack(r: Robot, me: Me) {
    if (!r.inView) {
      this.wait.delete(r.id);
      return;
    }
    const at = this.wait.get(r.id);
    if (at === undefined) this.wait.set(r.id, this.t + this.dice.range(0.9, 2));
    else if (this.t >= at) {
      this.wait.set(r.id, this.t + this.dice.range(1.4, 2.8));
      this.fire(r, this.trail[0] ?? me.pos, false, me.pos); // at where you were: keep moving
    }
  }

  // A robot's shot at `at` (feet). Sure = no aiming, it had its time.
  private fire(r: { id: string; pos: Vec3 }, at: Vec3, sure: boolean, me = at) {
    const from = { x: r.pos.x, y: r.pos.y + EYE_HEIGHT, z: r.pos.z };
    const d = { x: at.x - from.x, y: at.y + 1.1 - from.y, z: at.z - from.z };
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    this.beam(r.id, from, { x: d.x / l, y: d.y / l, z: d.z / l }, me, sure);
  }

  private beam(id: string, from: Vec3, dir: Vec3, me: Vec3, sure: boolean): boolean {
    const wall = wallAt(this.map, from, dir, 200);
    const t = rayAabb(from, dir, { min: { x: me.x - HIT_RADIUS, y: me.y, z: me.z - HIT_RADIUS }, max: { x: me.x + HIT_RADIUS, y: me.y + HIT_HEIGHT, z: me.z + HIT_RADIUS } });
    const hit = sure || (t !== null && t < wall);
    const end = hit && t !== null ? t : wall;
    this.events.push({ kind: 'fire', id, from, to: { x: from.x + dir.x * end, y: from.y + dir.y * end, z: from.z + dir.z * end }, hit });
    return hit;
  }

  // ── you shoot ─────────────────────────────────────────────────────────────
  // `hits` = whom the rail went through (nearest first). Returns who is out.
  shoot(me: Vec3, aim: Aim, hits: readonly { id: string; head: boolean }[], end?: Vec3): { id: string; head: boolean }[] {
    if (this.phase === 'done') return [];
    if (this.brain && end) {
      const brain = this.brain;
      withChance(this.roll, () => brain.hearShot({ x: me.x, y: me.y + EYE_HEIGHT, z: me.z }, end, 'you', null));
    }
    const actors = this.actors();
    const vel = (id: string): Vec3 => (id === 'duel' ? this.brain!.vel : this.robots.find((r) => r.id === id)!.body.vel);
    const out = hits.filter((h) => {
      const a = actors.find((x) => x.id === h.id);
      return a && (!a.headsOnly || h.head);
    });
    this.shots++;
    if (out.length) this.landed++;

    // Whom was it meant for? The one it hit, or the nearest to the crosshair.
    let meant = actors.find((a) => a.id === (out[0]?.id ?? hits[0]?.id)) ?? null;
    if (!meant) {
      let near = 30;
      for (const a of actors) {
        const r = this.robots.find((x) => x.id === a.id);
        const off = between(aim, aimAt(me, a.pos)) + (r && !r.inView ? 20 : 0);
        if (off < near) {
          near = off;
          meant = a;
        }
      }
    }
    let wall = false; // right on it, but something stood in front of that part of the robot
    if (meant) {
      const m = landed(me, aim, meant.pos);
      const r = this.robots.find((x) => x.id === meant!.id);
      const goal = aimAt(me, meant.pos);
      let way: number = runs(me, meant.pos, vel(meant.id));
      if (!way && r?.watch && between(r.watch.start, goal) > 4) way = wrap(goal.yaw - r.watch.start.yaw) < 0 ? 1 : -1; // the way you turned
      wall = !hits.length && !!end && Math.abs(m.x) < HIT_RADIUS && m.y > 0 && m.y < HIT_HEIGHT && Math.hypot(end.x - me.x, end.z - me.z) < Math.hypot(meant.pos.x - me.x, meant.pos.z - me.z);
      this.marks.push({ x: m.x * (way || 1), y: m.y, hit: out.length > 0, head: !!out[0]?.head, wall });
      if (!out.length && !wall) this.lastMiss = { side: m.x, up: m.y - (meant.headsOnly ? 1.6 : 1), n: this.shots };
      // Standing still, first shot at it, straight off the flick.
      if (r?.watch && !this.shotAt.has(r.id) && Math.hypot(r.body.vel.x, r.body.vel.z) < 3 && (this.now() === 'flick' || this.now() === 'doors') && r.watch.straight(this.t)) {
        const f = flick(r.watch.start, aim, goal, out.length > 0);
        if (f) this.flicks.push(f);
      }
      if (r) this.shotAt.add(r.id);
      if (out.length) {
        const took = Math.max(0, this.t - Math.max(r?.seenAt ?? this.t, this.since));
        this.hitTime += took;
        this.pace += (Math.max(0, Math.min(1, (1.05 - took) / 0.75)) - this.pace) * 0.35;
        this.ears = Math.max(1.3, this.ears - 0.16);
      }
    }

    if (out.length) this.since = this.t + RAIL_COOLDOWN;
    else if (this.rule === 'nomiss' && this.phase === 'live' && !wall) this.end();
    for (const h of out) {
      this.score++;
      if (h.id === 'duel') {
        this.duel[0]++;
        this.brainBack = OUT;
        if (this.id === 'duel' && !this.rule && this.duel[0] >= DUEL_TO) this.end();
      } else {
        const r = this.robots.find((x) => x.id === h.id);
        if (r) this.remove(r);
      }
    }
    return out;
  }

  // Mean time a hit took: from the robot in view and the gun ready (after the last
  // hit) to the shot that got it. A miss costs its reload.
  get perHit(): number | null {
    return this.landed && this.id !== 'duel' && this.id !== 'course' && this.id !== 'warmup' ? this.hitTime / this.landed : null;
  }

  // ── duel ──────────────────────────────────────────────────────────────────
  private farFrom(p: Vec3): Mark {
    const list = [...DUEL.spawns].map((s) => ({ s, d: Math.hypot(s.pos.x - p.x, s.pos.z - p.z) - (sees(this.map, p, s.pos) ? 25 : 0) })).sort((a, b) => b.d - a.d);
    return this.dice.pick(list.slice(0, 3)).s;
  }

  private stepDuel(dt: number, me: Me) {
    const brain = this.brain!;
    if (this.phase === 'ready') {
      brain.freeze();
      return;
    }
    if (this.down > 0 && (this.down -= dt) <= 0) {
      const at = this.farFrom(brain.pos);
      this.safe = 0.8;
      this.events.push({ kind: 'back', pos: at.pos, yaw: aimAt(at.pos, { x: 18, y: 0, z: 0 }).yaw });
      return;
    }
    if (this.brainBack > 0 && (this.brainBack -= dt) <= 0) {
      const at = this.farFrom(me.pos);
      if (this.rule === 'climb') return this.meet(this.level + this.score, at.pos);
      withChance(this.roll, () => brain.respawn(at.pos, this.map));
      this.events.push({ kind: 'spawn', id: 'duel' });
    }
    if (this.brainBack > 0) return;
    if (!inside(me.pos, DUEL.area, 1) && this.down <= 0) this.events.push({ kind: 'back', pos: this.farFrom(brain.pos).pos, yaw: null });
    const there = this.down <= 0 ? [{ id: 'you', pos: me.pos, team: null, invuln: this.safe > 0 }] : [];
    const shot = withChance(this.roll, () => brain.step(dt, this.map, there));
    if (!shot) return;
    if (this.beam('duel', shot.origin, shot.dir, this.down > 0 || this.safe > 0 ? { x: 0, y: -99, z: 0 } : me.pos, false)) {
      this.duel[1]++;
      this.lost++;
      this.down = OUT;
      if (this.id === 'duel' && (this.rule ? this.lives === 0 : this.duel[1] >= DUEL_TO)) this.end();
    }
  }

  // ── course ────────────────────────────────────────────────────────────────
  get partId(): PartId | 'home' {
    return COURSE.gates[this.gate]?.part ?? 'home';
  }

  private stepCourse(me: Me) {
    if (this.phase === 'ready') {
      if (!inside(me.pos, COURSE.line)) return;
      this.phase = 'live';
      this.t = 0;
      this.events.push({ kind: 'go' });
    }
    if (this.t >= this.nextSample) {
      this.nextSample += SAMPLE;
      this.track.push(Math.round(me.pos.x * 100) / 100, Math.round(me.pos.y * 100) / 100, Math.round(me.pos.z * 100) / 100);
    }
    const g = COURSE.gates[this.gate];
    if (!g) {
      if (inside(me.pos, COURSE.finish)) this.end();
      return;
    }
    if (inside(me.pos, g.box) && (g.part === 'all' && this.gate === COURSE.gates.length - 1 ? true : me.onGround)) {
      this.splits.push(this.t);
      this.events.push({ kind: 'gate', index: this.gate });
      this.gate++;
    } else if (me.pos.y < g.low) {
      this.falls++;
      this.events.push({ kind: 'back', pos: g.back, yaw: null });
    }
  }

  ghost(): Ghost {
    return { step: SAMPLE, xyz: this.track, splits: this.splits };
  }
}

// Level 1 to 10 on the bots' one scale of skill (rookie −1, easy 0, medium 0.5,
// hard 1). Spaced so that every step is as big: a bot gets about 61 % of the kills
// against the one below it, which wins three duels in four.
const LEVELS = [-1, -0.65, -0.25, 0.07, 0.23, 0.37, 0.5, 0.66, 0.84, 1] as const;
export const DUEL_LEVELS = LEVELS.length;
export const duelSkill = (level: number): number => LEVELS[Math.max(1, Math.min(DUEL_LEVELS, Math.round(level))) - 1];

export const HEAD_FROM = HIT_HEIGHT * BOT_HEADSHOT_THRESHOLD;
