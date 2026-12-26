// How much does an aim assist help a stick, and is a mouse still better? Dev tooling, no deps.
//
//   npx tsx scripts/pad-bench.ts [--secs 60] [--maps a,b] [--jobs 4] [--only good] [--json file]
//
// Six bots (src/game/bot-brain.ts) play on the real maps and are written down. Then the
// same made-up person looks out of each bot's eyes, over the same recordings, once with a
// mouse, once with a stick (the real curve, src/game/stick-look.ts), with and without the
// assist (the real one, src/pad/assist.ts), and once with a mouse that a program turns
// into a stick. A person sees late, sees imprecisely, guesses how a target goes on, and
// has a hand that isn't exact. What differs is only the hand: a mouse goes a distance and
// stops, a stick sets a speed.
//
// `--fitts`: the same people on still targets, to hold them against published numbers
// (Natapov and others 2009: mouse 3.78 bits a second, thumbstick 1.48; 2010, practised
// players: thumbstick 2.01; Ramcharitar and Teather 2017: mouse 4.73, thumbstick 2.39).
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { MAPS, type ArenaMap } from '../src/game/arena-map-data';
import { BotBrain, type BotShot, type BotTarget } from '../src/game/bot-brain';
import { pickSpawnPoint } from '../src/game/bot-nav';
import { withChance } from '../src/game/chance';
import { rayAabb } from '../src/game/collision';
import { BOT_HEIGHT, BOT_RADIUS, EYE_HEIGHT, HIT_HEIGHT, HIT_RADIUS, RAIL_COOLDOWN, TICK_DT, type BotDifficulty } from '../src/game/constants';
import { MOVE } from '../src/game/move-tuning';
import { sightClear } from '../src/game/spawns';
import { DEFAULT_STICK, curveAt, stickLook, stickState, type StickSettings } from '../src/game/stick-look';
import type { AABB, Vec3 } from '../src/game/types';
import { mediumAt } from '../src/game/water/pool';
import type { Strength } from '../src/game/pull';
import { Assist, type Mark } from '../src/pad/assist';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] ?? d : d);
const SECS = Number(opt('secs', '60'));
const SHORT = Number(opt('short', '1')); // of the way a swipe is meant to go: many people stop a little early on purpose
const SEED = Number(opt('seed', '7'));
const DEG = Math.PI / 180;
const FPS = 128; // two frames a tick
const DT = 1 / FPS;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── The recordings ──────────────────────────────────────────────────────────
const BOTS: BotDifficulty[] = ['easy', 'medium', 'medium', 'hard', 'hard', 'hard'];
const N = BOTS.length;
type World = { map: ArenaMap; ticks: number; pos: Float32Array; alive: Uint8Array; body: Uint8Array; head: Uint8Array };
const boxOf = (p: Vec3, r: number, h: number): AABB => ({ min: { x: p.x - r, y: p.y, z: p.z - r }, max: { x: p.x + r, y: p.y + h, z: p.z + r } });
function wallT(map: ArenaMap, o: Vec3, d: Vec3): number {
  let best = 200;
  for (const b of map.boxes) {
    const t = rayAabb(o, d, b);
    if (t !== null && t > 0 && t < best) best = t;
  }
  return best;
}
function record(map: ArenaMap, secs: number, seed: number): World {
  const ticks = Math.round(secs / TICK_DT) + 2;
  const w: World = { map, ticks, pos: new Float32Array(ticks * N * 3), alive: new Uint8Array(ticks * N), body: new Uint8Array(ticks * N), head: new Uint8Array(ticks * N) };
  withChance(dice(seed), () => {
    const bots: { brain: BotBrain; alive: boolean; back: number }[] = [];
    for (const [i, d] of BOTS.entries()) {
      const spot = pickSpawnPoint(map, bots.map((b) => b.brain.pos));
      const brain = new BotBrain(`b${i}`, spot, d);
      brain.respawn(spot, map);
      bots.push({ brain, alive: true, back: 0 });
    }
    for (let t = 0; t < ticks; t++) {
      const seen: BotTarget[] = bots.filter((b) => b.alive).map((b) => ({ id: b.brain.id, pos: b.brain.pos, team: null }));
      const medium = mediumAt(map, t * TICK_DT * 1000);
      const shots: { b: (typeof bots)[number]; s: BotShot }[] = [];
      for (const b of bots) {
        if (!b.alive) {
          b.back -= TICK_DT;
          if (b.back <= 0) {
            b.brain.respawn(pickSpawnPoint(map, bots.filter((o) => o.alive).map((o) => o.brain.pos)), map);
            b.alive = true;
          }
          continue;
        }
        b.brain.medium = medium;
        const s = b.brain.step(TICK_DT, map, seen);
        if (s) shots.push({ b, s });
        if (b.brain.pos.y < -3) b.brain.respawn(pickSpawnPoint(map, []), map);
      }
      for (const { b, s } of shots) {
        let hit: (typeof bots)[number] | null = null;
        let best = wallT(map, s.origin, s.dir);
        for (const o of bots) {
          if (o === b || !o.alive) continue;
          const at = rayAabb(s.origin, s.dir, boxOf(o.brain.pos, BOT_RADIUS, BOT_HEIGHT));
          if (at !== null && at > 0 && at < best) [best, hit] = [at, o];
        }
        const end = { x: s.origin.x + s.dir.x * best, y: s.origin.y + s.dir.y * best, z: s.origin.z + s.dir.z * best };
        for (const o of bots) if (o.alive) o.brain.hearShot(s.origin, end, b.brain.id, null);
        if (hit) [hit.alive, hit.back] = [false, 1.5];
      }
      for (let i = 0; i < N; i++) {
        const p = bots[i].brain.pos;
        w.pos.set([p.x, p.y, p.z], (t * N + i) * 3);
        w.alive[t * N + i] = bots[i].alive ? 1 : 0;
      }
      // Who could be seen by whom: the chest, and the head.
      for (let i = 0; i < N; i++) {
        if (!bots[i].alive) continue;
        const a = bots[i].brain.pos;
        const eye = { x: a.x, y: a.y + EYE_HEIGHT, z: a.z };
        for (let j = 0; j < N; j++) {
          if (j === i || !bots[j].alive) continue;
          const p = bots[j].brain.pos;
          if (sightClear(map, eye, { x: p.x, y: p.y + 1, z: p.z })) w.body[t * N + i] |= 1 << j;
          if (sightClear(map, eye, { x: p.x, y: p.y + 1.6, z: p.z })) w.head[t * N + i] |= 1 << j;
        }
      }
    }
  });
  return w;
}

// ── The people ──────────────────────────────────────────────────────────────
type Person = {
  name: string;
  late: number; // s from the screen to the hand
  react: number; // s until somebody new is noticed
  see: number; // rad: how exactly they know where a target is
  guess: number; // how wrong they are about its speed
  click: number; // s from "now" to the shot, and how much that varies
  clickVar: number;
  sure: number; // how far inside of the body the crosshair has to look
  mouse: { along: number; across: number }; // error of a swipe, of its length
  stick: { hold: number; way: number; lag: number; close: number }; // error of the push, of its direction (rad), the thumb's own delay (s), how quickly they dare to close in (s)
};
const PEOPLE: Person[] = [
  { name: 'casual', late: 0.21, react: 0.34, see: 0.4 * DEG, guess: 0.24, click: 0.1, clickVar: 0.032, sure: 1, mouse: { along: 0.1, across: 0.045 }, stick: { hold: 0.12, way: 10 * DEG, lag: 0.06, close: 0.5 } },
  { name: 'good', late: 0.17, react: 0.27, see: 0.25 * DEG, guess: 0.16, click: 0.085, clickVar: 0.022, sure: 0.9, mouse: { along: 0.065, across: 0.03 }, stick: { hold: 0.08, way: 7 * DEG, lag: 0.05, close: 0.36 } },
  { name: 'expert', late: 0.145, react: 0.22, see: 0.15 * DEG, guess: 0.1, click: 0.07, clickVar: 0.014, sure: 0.8, mouse: { along: 0.04, across: 0.018 }, stick: { hold: 0.05, way: 5 * DEG, lag: 0.042, close: 0.28 } },
];

type Hand = 'mouse' | 'stick' | 'mapped'; // mapped: a mouse that a program turns into a stick
type Way = { name: string; hand: Hand; settings?: StickSettings; assist?: Strength; busy?: boolean; tilts?: boolean }; // busy: the program never lets the stick rest; tilts: a gyro turns it, not a mouse
// Turning a controller in the air: about 0.6 of what a mouse does (Ramcharitar and Teather
// 2017: 2.85 bits a second against 4.73). Slower swings, and less exact.
const TILT = { time: 1.75, off: 2.2 };
const tilting = (p: Person): Person => ({ ...p, mouse: { along: p.mouse.along * TILT.off, across: p.mouse.across * TILT.off } });
// The best a program could ask of the page: as quick as it goes, no dead zone, a straight curve.
const FASTEST: StickSettings = { ...DEFAULT_STICK, dead: 0, full: 1, curve: [0.3, 0.7], turn: 600, tilt: 480, edge: 300, edgeWait: 0, edgeRise: 0, zoom: 1 };

// The push that turns as fast as wanted (rad/s, right and down), as somebody has it in the thumb.
function pushFor(vx: number, vy: number, s: StickSettings, out: { x: number; y: number }): void {
  const ex = vx / (s.turn * DEG);
  const ey = vy / (s.tilt * DEG);
  const want = Math.hypot(ex, ey);
  if (want < 1e-6) {
    out.x = out.y = 0;
    return;
  }
  let r = 1;
  if (want < 1) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      r = (lo + hi) / 2;
      if (curveAt(s.curve, r) < want) lo = r;
      else hi = r;
    }
  }
  const far = s.dead + r * (s.full - s.dead) + (r === 1 ? 0.02 : 0);
  out.x = (ex / want) * Math.min(1, far);
  out.y = (ey / want) * Math.min(1, far);
}

// One pair of eyes and one hand. Angles: right and down positive, as the stick has them.
const BACK = 64; // frames remembered
class Aimer {
  yaw = 0; // as the game has it
  pitch = 0;
  private readonly rnd: () => number;
  private readonly was = { ux: new Float64Array(BACK), uy: new Float64Array(BACK), gx: new Float64Array(BACK), gy: new Float64Array(BACK), wx: new Float64Array(BACK), wy: new Float64Array(BACK), calm: new Uint8Array(BACK) };
  along = 0; // the share of a target's way the view goes by itself: they get used to it
  private f = 0;
  private spare: number | null = null;
  wx = 0; // how fast they think the target goes
  wy = 0;
  private odd = { gx: 0, gy: 0, sx: 0, sy: 0, m: 0 }; // what they get wrong for a moment
  private swipe = { t: 1, T: 1, x: 0, y: 0, px: 0, py: 0 };
  private readonly thumb = { x: 0, y: 0, x1: 0, y1: 0, tx: 0, ty: 0 };
  private readonly plan = { x: 0, y: 0, x1: 0, y1: 0, tx: 0, ty: 0 };
  private next = 0;
  private readonly real = stickState();
  private readonly meant = stickState();
  private readonly at = { x: 0, y: 0 };
  private owe = { x: 0, y: 0 };
  private readonly due = { x: 0, y: 0 };
  readonly help = new Assist();
  aimPush = 0;

  constructor(private readonly p: Person, private readonly way: Way, seed: number) {
    this.rnd = dice(seed);
  }
  gauss(): number {
    if (this.spare !== null) {
      const s = this.spare;
      this.spare = null;
      return s;
    }
    const r = Math.sqrt(-2 * Math.log(1 - this.rnd()));
    const a = 2 * Math.PI * this.rnd();
    this.spare = r * Math.sin(a);
    return r * Math.cos(a);
  }
  // A value that wanders with a spread of 1.
  private drift(v: number, rate: number): number {
    const k = Math.exp(-rate * DT);
    return v * k + this.gauss() * Math.sqrt(1 - k * k);
  }
  get back(): number { return Math.round(this.p.late * FPS); }
  forget(): void { this.wx = this.wy = 0; }
  clear(): void {
    this.forget();
    this.help.clear();
    for (const l of Object.values(this.was)) l.fill(0);
    this.owe = { x: 0, y: 0 };
    this.swipe.t = 1;
    for (const h of [this.thumb, this.plan]) h.x = h.y = h.x1 = h.y1 = h.tx = h.ty = 0;
  }

  // `toYaw`, `toPitch`: where they think the target is now, and (wx, wy) how fast it
  // goes across the view (rad/s), both without what they get wrong. Returns how far it
  // is from the crosshair, as they believe; `unsure`: how far off that can be, because
  // the hand moved and nobody saw it yet.
  think(toYaw: number, toPitch: number, wx: number, wy: number): { x: number; y: number; unsure: number } {
    const { p, odd, was } = this;
    this.wx = wx;
    this.wy = wy;
    const back = this.back;
    // What the hand did since what the eyes see now: as it was meant, not as it was.
    let ux = 0;
    let uy = 0;
    let ax = 0;
    let ay = 0;
    let more = 0;
    let speed = 0;
    for (let i = 0; i < back; i++) {
      const j = (this.f - i + BACK * 4) % BACK;
      ux += was.ux[j] + this.along * was.wx[j] * DT;
      uy += was.uy[j] + this.along * was.wy[j] * DT;
      ax += was.gx[j];
      ay += was.gy[j];
    }
    // They get used to a view that goes along by itself: the world behind shows it.
    const j = (this.f - back + BACK * 4) % BACK;
    if (was.calm[j]) {
      more = ((was.gx[j] - was.ux[j]) * was.wx[j] + (was.gy[j] - was.uy[j]) * was.wy[j]) / DT;
      speed = was.wx[j] ** 2 + was.wy[j] ** 2;
      if (speed > (4 * DEG) ** 2) this.along += (Math.max(-0.5, Math.min(1, more / speed)) - this.along) * (DT / 3);
    }
    for (const n of ['sx', 'sy'] as const) odd[n] = this.drift(odd[n], 6);
    const ex = -wrap(toYaw - this.yaw) * Math.cos(this.pitch) + ax - ux;
    const ey = this.pitch - toPitch + ay - uy;
    const blur = p.see + 0.03 * Math.hypot(ex + ux, ey + uy);
    return { unsure: Math.hypot(ux, uy) * (this.way.hand === 'stick' ? 2 * p.stick.hold : p.mouse.along), x: ex + blur * odd.sx, y: ey + blur * odd.sy };
  }
  // How wrong they are about a speed right now, twice.
  wrong(): [number, number] {
    const { odd, p } = this;
    odd.gx = this.drift(odd.gx, 3);
    odd.gy = this.drift(odd.gy, 3);
    return [1 + p.guess * odd.gx, 1 + p.guess * odd.gy];
  }

  // The hand, for one frame: goes for (x, y) away, which moves with (vx, vy).
  move(x: number, y: number, wx: number, wy: number, size: number, eye: Vec3, marks: Mark[], n: number, sees: (m: Mark) => boolean, walk: number): void {
    const { p, way, was } = this;
    const vx = wx * (1 - this.along);
    const vy = wy * (1 - this.along);
    const calm = way.hand === 'stick' ? Math.hypot(x, y) < 3 * DEG : this.swipe.t >= 1;
    let gx = 0; // what the view really does …
    let gy = 0;
    let ux = 0; // … and what they think it does
    let uy = 0;
    if (way.hand === 'stick') {
      const s = way.settings ?? DEFAULT_STICK;
      if (this.next-- <= 0) {
        this.next = Math.round(0.1 * FPS);
        const wait = 2 * p.stick.lag; // the thumb is still on its way
        const mx = x - (this.meant.yaw / DT - vx) * wait * 0.5;
        const my = y - (this.meant.pitch / DT - vy) * wait * 0.5;
        const { at } = this;
        pushFor(vx + mx / p.stick.close, vy + my / p.stick.close, s, at);
        this.plan.tx = at.x;
        this.plan.ty = at.y;
        const far = Math.hypot(at.x, at.y);
        if (far > 0) {
          // Pushed to the rim nothing trembles, the rim holds it.
          const much = Math.min(1, Math.max(0, far * (1 + p.stick.hold * this.gauss()) + p.stick.hold * 0.4 * this.gauss()));
          const turn = Math.atan2(at.y, at.x) + p.stick.way * this.gauss();
          this.thumb.tx = Math.cos(turn) * much;
          this.thumb.ty = Math.sin(turn) * much;
        } else this.thumb.tx = this.thumb.ty = 0;
      }
      const k = 1 - Math.exp(-DT / p.stick.lag);
      for (const h of [this.thumb, this.plan]) {
        h.x1 += (h.tx - h.x1) * k;
        h.y1 += (h.ty - h.y1) * k;
        h.x += (h.x1 - h.x) * k;
        h.y += (h.y1 - h.y) * k;
      }
      stickLook(this.real, this.thumb.x, this.thumb.y, s, 0, DT);
      stickLook(this.meant, this.plan.x, this.plan.y, s, 0, DT);
      gx = this.real.yaw;
      gy = this.real.pitch;
      ux = this.meant.yaw;
      uy = this.meant.pitch;
      this.aimPush = Math.max(0, (Math.hypot(this.thumb.x, this.thumb.y) - s.dead) / (s.full - s.dead));
    } else {
      const { swipe } = this;
      this.odd.m = this.drift(this.odd.m, 8);
      ux = vx * DT;
      uy = vy * DT;
      gx = ux * (1 + p.mouse.along * this.odd.m);
      gy = uy * (1 + p.mouse.along * this.odd.m);
      if (swipe.t < 1) {
        const a = swipe.t;
        const b = Math.min(1, a + DT / swipe.T);
        const d = ease(b) - ease(a);
        swipe.t = b;
        gx += swipe.x * d;
        gy += swipe.y * d;
        ux += swipe.px * d;
        uy += swipe.py * d;
      } else if (this.next-- <= 0) {
        const far = Math.hypot(x, y);
        if (far > size * 0.3) {
          const along = 1 + p.mouse.along * this.gauss();
          const across = p.mouse.across * this.gauss();
          const mx = x * SHORT;
          const my = y * SHORT;
          Object.assign(swipe, { t: 0, T: (0.08 + 0.05 * Math.log2(1 + far / (2 * DEG))) * (way.tilts ? TILT.time : 1), px: mx, py: my, x: mx * along - my * across, y: my * along + mx * across });
          this.next = Math.round(0.03 * FPS);
        }
      }
      if (way.hand === 'mapped') {
        const s = way.settings ?? FASTEST;
        // The program pays off what the mouse did, as fast as the stick can turn.
        const { owe, at } = this;
        pushFor(owe.x / DT, owe.y / DT, s, at);
        owe.x += gx;
        owe.y += gy;
        if (way.busy && at.x === 0 && at.y === 0) at.x = 1e-4;
        stickLook(this.real, at.x, at.y, s, 0, DT);
        gx = this.real.yaw;
        gy = this.real.pitch;
        // The program is a frame late, and they are used to it.
        const { due } = this;
        [ux, due.x] = [due.x, ux];
        [uy, due.y] = [due.y, uy];
        owe.x -= gx;
        owe.y -= gy;
        this.aimPush = way.busy ? 1 : Math.min(1, Math.max(0, (Math.hypot(at.x, at.y) - s.dead) / (s.full - s.dead)));
      }
    }
    if (way.assist) {
      if (way.hand === 'mouse') this.aimPush = 1;
      this.help.step({ eye, yaw: this.yaw, pitch: this.pitch, marks, n, sees, strength: way.assist }, gx, gy, this.aimPush, walk, DT);
      gx = this.help.yaw;
      gy = this.help.pitch;
    }
    this.yaw = wrap(this.yaw - gx);
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - gy));
    this.f++;
    const j = this.f % BACK;
    was.ux[j] = ux;
    was.uy[j] = uy;
    was.gx[j] = gx;
    was.gy[j] = gy;
    was.wx[j] = wx;
    was.wy[j] = wy;
    was.calm[j] = calm ? 1 : 0;
  }
}
const ease = (t: number): number => t * t * t * (10 - 15 * t + 6 * t * t);

// ── A match through somebody's eyes ─────────────────────────────────────────
type Sum = { shots: number; hits: number; secs: number; first: number; fights: number };
const none = (): Sum => ({ shots: 0, hits: 0, secs: 0, first: 0, fights: 0 });

function watch(w: World, me: number, p: Person, way: Way, seed: number, sum: Sum): void {
  const a = new Aimer(p, way, seed);
  const frames = (w.ticks - 2) * 2;
  const place = (i: number, f: number, out: Vec3): Vec3 => {
    const t = Math.max(0, f >> 1);
    const q = (t * N + i) * 3;
    const r = q + N * 3;
    const half = f & 1 && Math.hypot(w.pos[r] - w.pos[q], w.pos[r + 2] - w.pos[q + 2]) < 2 ? 0.5 : 0;
    out.x = w.pos[q] + (w.pos[r] - w.pos[q]) * half;
    out.y = w.pos[q + 1] + (w.pos[r + 1] - w.pos[q + 1]) * half;
    out.z = w.pos[q + 2] + (w.pos[r + 2] - w.pos[q + 2]) * half;
    return out;
  };
  const eye = { x: 0, y: 0, z: 0 };
  const old = { x: 0, y: 0, z: 0 };
  const speed = { x: 0, y: 0, z: 0 }; // of him, as they see it
  const him = { x: 0, y: 0, z: 0 };
  const pts: Vec3[] = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0 }));
  const marks: Mark[] = [];
  const pool: Mark[] = Array.from({ length: N }, (_, i) => ({ id: `${i}`, x: 0, y: 0, z: 0 }));
  const seenFor = new Float64Array(N);
  const gone = new Float64Array(N); // hit: away for a while
  let who = -1;
  let lost = 0;
  let cool = 0;
  let clickAt = -1;
  let met = 0;
  let waits = 0;
  let nowhere = { x: 0, y: 0, t: 0 };
  const angle = (from: Vec3, to: Vec3, up: number, yaw: number, pitch: number): [number, number] => {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    return [-wrap(Math.atan2(-dx, -dz) - yaw) * Math.cos(pitch), pitch - Math.atan2(to.y + up - from.y, Math.hypot(dx, dz))];
  };
  const { back } = a;
  const span = 5;
  let up = 1;
  let fresh = true;
  for (let f = back + span + 2; f < frames; f++) {
    const t = f >> 1;
    if (!w.alive[t * N + me]) {
      who = -1;
      clickAt = -1;
      seenFor.fill(0);
      fresh = true;
      continue;
    }
    place(me, f, eye);
    eye.y += EYE_HEIGHT;
    if (fresh) {
      a.clear();
      a.yaw = Math.atan2(eye.x, eye.z); // into the middle of the map
      fresh = false;
    }
    sum.secs += DT;
    if (cool > 0) cool -= DT;
    let n = 0;
    let best = -1;
    let least = Infinity;
    const body = w.body[t * N + me];
    const head = w.head[t * N + me];
    let near = -1;
    let close = 45;
    for (let i = 0; i < N; i++) {
      if (gone[i] > 0) gone[i] -= DT;
      if (i === me || !w.alive[t * N + i] || gone[i] > 0) {
        seenFor[i] = 0;
        continue;
      }
      const at = place(i, f, pts[i]);
      const m = pool[i];
      m.x = at.x;
      m.y = at.y;
      m.z = at.z;
      marks[n++] = m;
      const d = Math.hypot(at.x - eye.x, at.z - eye.z);
      if (d < close) [close, near] = [d, i];
      const [ex, ey] = angle(eye, at, 1, a.yaw, a.pitch);
      if (!((body | head) & (1 << i)) || Math.abs(ex) > 50 * DEG || Math.abs(ey) > 35 * DEG) {
        seenFor[i] = 0;
        continue;
      }
      seenFor[i] += DT;
      const off = Math.hypot(ex, ey) + d * 0.2 * DEG;
      if (seenFor[i] > p.react && off < least) [least, best] = [off, i];
    }
    const lostHim = who >= 0 && !seenFor[who];
    lost = lostHim ? lost + DT : 0;
    if (who < 0 || (lostHim && lost > 0.25) || gone[who] > 0 || !w.alive[t * N + who]) {
      who = best;
      clickAt = -1;
      a.forget();
      waits = 0;
      met = 0;
      if (who >= 0) sum.fights++;
    }
    const sees = (m: Mark) => (body & (1 << +m.id)) !== 0 || (head & (1 << +m.id)) !== 0;
    if (who < 0) {
      // Nobody: they look to where the next one should come from, roughly.
      nowhere.t -= DT;
      if (nowhere.t <= 0) nowhere = { x: a.gauss() * 18 * DEG, y: a.gauss() * 3 * DEG, t: 0.7 };
      let x = nowhere.x * 0.2;
      let y = a.pitch * 1;
      if (near >= 0) {
        const [ex, ey] = angle(eye, pts[near], 1, a.yaw, a.pitch);
        x = ex + nowhere.x;
        y = ey + nowhere.y;
      }
      a.move(Math.abs(x) < 6 * DEG ? 0 : x, Math.abs(y) < 4 * DEG ? 0 : y, 0, 0, 5 * DEG, eye, marks, n, sees, 1);
      continue;
    }
    // The chest, or the head when that is all there is.
    const bit = 1 << who;
    up = body & bit ? 1 : 1.55;
    place(who, f - back, him);
    place(who, f - back - span, old);
    const k = met === 0 ? 1 : 1 - Math.exp(-DT / 0.05);
    const s = span * DT;
    speed.x += ((him.x - old.x) / s - speed.x) * k;
    speed.y += ((him.y - old.y) / s - speed.y) * k;
    speed.z += ((him.z - old.z) / s - speed.z) * k;
    const [much, high] = a.wrong();
    const fall = Math.abs(speed.y) > 1 ? MOVE.gravity * high : 0; // in the air: everybody knows how a jump goes on
    const now = { x: him.x + speed.x * much * p.late, y: him.y + speed.y * high * p.late - (fall * p.late ** 2) / 2, z: him.z + speed.z * much * p.late };
    const soon = { x: now.x + speed.x * much * 0.02, y: now.y + (speed.y * high - fall * p.late) * 0.02, z: now.z + speed.z * much * 0.02 };
    place(me, f - 2, old); // they know how they move themselves
    old.y += EYE_HEIGHT;
    const next = { x: eye.x + (eye.x - old.x) * 0.02 * FPS / 2, y: eye.y + (eye.y - old.y) * 0.02 * FPS / 2, z: eye.z + (eye.z - old.z) * 0.02 * FPS / 2 };
    const to = (from: Vec3, at: Vec3): [number, number] => [Math.atan2(from.x - at.x, from.z - at.z), Math.atan2(at.y + up - from.y, Math.hypot(at.x - from.x, at.z - from.z))];
    const [y0, p0] = to(eye, now);
    const [y1, p1] = to(next, soon);
    const cap = (v: number): number => Math.max(-6, Math.min(6, v));
    const e = a.think(y0, p0, cap((-wrap(y1 - y0) * Math.cos(a.pitch)) / 0.02), cap((p0 - p1) / 0.02));
    const d = Math.hypot(pts[who].x - eye.x, pts[who].z - eye.z);
    const hx = Math.atan(HIT_RADIUS / d);
    const hy = Math.atan((up === 1 ? 0.75 : 0.22) / d);
    // The shot: they press when it will be on, and that takes a moment.
    met += DT;
    if (clickAt >= 0) {
      clickAt -= DT;
      if (clickAt < 0) {
        sum.shots++;
        cool = RAIL_COOLDOWN;
        waits = 0;
        const dir = { x: -Math.sin(a.yaw) * Math.cos(a.pitch), y: Math.sin(a.pitch), z: -Math.cos(a.yaw) * Math.cos(a.pitch) };
        let hit = -1;
        let far = wallT(w.map, eye, dir);
        for (let i = 0; i < N; i++) {
          if (i === me || !w.alive[t * N + i] || gone[i] > 0) continue;
          const at = rayAabb(eye, dir, boxOf(pts[i], HIT_RADIUS, HIT_HEIGHT));
          if (at !== null && at > 0 && at < far) [far, hit] = [at, i];
        }
        if (hit >= 0) {
          sum.hits++;
          sum.first += met;
          gone[hit] = 2;
        }
      }
    } else if (cool <= p.click && seenFor[who]) {
      waits += DT;
      // The longer it takes, the less they wait for the perfect moment.
      const dare = p.sure * (1 + Math.min(1.2, Math.max(0, waits - 0.5)));
      if (Math.abs(e.x) + e.unsure < hx * dare && Math.abs(e.y) + e.unsure < hy * dare) clickAt = Math.max(0.03, p.click + p.clickVar * a.gauss());
    }
    a.move(e.x, e.y, a.wx, a.wy, hx, eye, marks, n, sees, 1);
  }
}

// ── The table ───────────────────────────────────────────────────────────────
// `--try`: what to try, "slower,pull" with semicolons between.
const TRY = opt('try', '0.25,0;0.25,0.1;0.25,0.15;0.25,0.2;0.25,0.25;0,0.1;0,0.15;0,0.2;0,0.25').split(';').map((t): Strength => {
  const [slow, pull] = t.split(',').map(Number);
  return { slow, pull };
});
const word = (s: Strength): string => `${s.slow ? `slower ${s.slow}` : ''}${s.slow && s.pull ? ' + ' : ''}${s.pull ? `pull ${s.pull}` : ''}`;
const WAYS: Way[] = [
  { name: 'mouse', hand: 'mouse' },
  { name: 'stick', hand: 'stick' },
  ...TRY.map((assist): Way => ({ name: `stick, ${word(assist)}`, hand: 'stick', assist })),
  { name: 'mapped mouse', hand: 'mapped' },
  ...TRY.map((assist): Way => ({ name: `mapped mouse, ${word(assist)}`, hand: 'mapped', assist, busy: true })),
  // Steam can turn a controller's gyro into its right stick, and the page can't tell.
  ...(args.includes('--gyro') ? [undefined, ...TRY] : []).map((assist): Way => ({ name: `gyro as a stick${assist ? `, ${word(assist)}` : ''}`, hand: 'mapped', tilts: true, assist, busy: true })),
  // Nobody can have this one; it is what the assist would be worth to a mouse at most.
  ...(args.includes('--no-ideal') ? [] : TRY).map((assist): Way => ({ name: `(a mouse itself, ${word(assist)})`, hand: 'mouse', assist })),
];
type Result = Record<string, Sum[]>; // 'person|way' → one per map and seat

function run([id, who]: string[]): Result {
  const out: Result = {};
  {
    const map = MAPS.find((m) => m.id === id)!.map;
    const w = record(map, SECS, SEED + id.length * 31 + id.charCodeAt(0));
    for (const p of PEOPLE) {
      if (who !== p.name) continue;
      for (const way of WAYS) {
        for (let me = 0; me < N; me++) {
          const sum = none();
          watch(w, me, way.tilts ? tilting(p) : p, way, 1000 + me * 17 + id.charCodeAt(1), sum);
          (out[`${p.name}|${way.name}`] ??= []).push(sum);
        }
      }
    }
  }
  return out;
}

function table(all: Result): string {
  const lines: string[] = [];
  const total = (l: Sum[]): Sum => l.reduce((s, x) => ({ shots: s.shots + x.shots, hits: s.hits + x.hits, secs: s.secs + x.secs, first: s.first + x.first, fights: s.fights + x.fights }), none());
  for (const p of PEOPLE) {
    const base = all[`${p.name}|stick`];
    const mouse = all[`${p.name}|mouse`];
    if (!base || !mouse) continue;
    lines.push('', `${p.name.padEnd(50)} shots   hit rate   hits/min   to a hit    against the stick   against the mouse`);
    for (const way of WAYS) {
      const l = all[`${p.name}|${way.name}`];
      const s = total(l);
      const rate = (x: Sum) => x.hits / Math.max(1, x.shots);
      const pace = (x: Sum) => (x.hits / x.secs) * 60;
      // The same seats on both sides: how sure the difference is, from seat to seat.
      const vs = (b: Sum[]): string => {
        const diffs = l.map((x, i) => pace(x) - pace(b[i]));
        const m = diffs.reduce((a, c) => a + c, 0) / diffs.length;
        const sd = Math.sqrt(diffs.reduce((a, c) => a + (c - m) ** 2, 0) / Math.max(1, diffs.length - 1) / diffs.length);
        const at = pace(total(b));
        return `${m >= 0 ? '+' : ''}${((m / at) * 100).toFixed(0)}% ±${((2 * sd) / at * 100).toFixed(0)}`.padEnd(18);
      };
      lines.push(`  ${way.name.padEnd(48)} ${String(s.shots).padEnd(7)} ${(rate(s) * 100).toFixed(1).padStart(5)}%   ${pace(s).toFixed(1).padStart(6)}   ${(s.first / Math.max(1, s.hits)).toFixed(2).padStart(6)} s     ${vs(base)}  ${vs(mouse)}`);
    }
  }
  return lines.join('\n');
}

// ── Against published numbers ───────────────────────────────────────────────
// Still targets one after another, in every direction: how much a hand says a second.
function fitts(): void {
  console.log('Bits a second on still targets (published: mouse 3.8 to 4.7, thumbstick 1.5 to 2.4, about half; gyro 2.9, 0.6 of the mouse)');
  for (const p of PEOPLE) {
    const got: string[] = [];
    for (const [name, hand, tilts] of [['mouse', 'mouse', false], ['stick', 'stick', false], ['gyro', 'mouse', true]] as const) {
      const all: number[] = [];
      let miss = 0;
      let count = 0;
      for (const A of [8, 16, 32]) {
        for (const W of [1.5, 3, 6]) {
          const a = new Aimer({ ...(tilts ? tilting(p) : p), sure: 0.75 }, { name, hand, tilts }, A * 100 + W);
          a.clear();
          const ends: number[] = [];
          const goes: number[] = [];
          let at = { yaw: 0, pitch: 0 };
          const eye = { x: 0, y: 0, z: 0 };
          for (let k = 0; k < 120; k++) {
            const way = k * 2.4;
            const from = { ...at };
            at = { yaw: at.yaw - A * DEG * Math.cos(way), pitch: Math.max(-1, Math.min(1, at.pitch - A * DEG * Math.sin(way) * (Math.abs(at.pitch) > 0.6 ? -Math.sign(at.pitch * Math.sin(way)) : 1))) };
            const dist = Math.hypot(at.yaw - from.yaw, at.pitch - from.pitch) / DEG;
            const back = a.back;
            let t = 0;
            let click = -1;
            for (let f = 0; f < 10 * FPS; f++) {
              t += DT;
              const seen = f >= back;
              const tg = seen ? at : from;
              const e = a.think(tg.yaw, tg.pitch, 0, 0);
              if (f === back) a.forget();
              if (click >= 0) {
                click -= DT;
                if (click < 0) break;
              } else if (f > back && Math.hypot(e.x, e.y) + e.unsure < (W / 2) * DEG * 0.75) click = Math.max(0.03, p.click + p.clickVar * a.gauss());
              a.move(e.x, e.y, 0, 0, (W / 2) * DEG, eye, [], 0, () => false, 0);
            }
            const dx = Math.hypot(at.yaw - a.yaw, at.pitch - a.pitch) / DEG;
            ends.push((k % 2 ? 1 : -1) * dx);
            goes.push(t);
            count++;
            if (dx > W / 2) miss++;
            void dist;
          }
          const m = goes.reduce((x, y) => x + y, 0) / goes.length;
          const sd = Math.sqrt(ends.reduce((x, y) => x + y * y, 0) / ends.length / 2);
          all.push(Math.log2(A / (4.133 * sd) + 1) / m);
        }
      }
      got.push(`${name} ${(all.reduce((x, y) => x + y, 0) / all.length).toFixed(2)} (${((miss / count) * 100).toFixed(0)}% missed)`);
    }
    console.log(`  ${p.name.padEnd(8)} ${got.join('   ')}`);
  }
}

const ids = opt('maps', MAPS.filter((m) => m.id !== 'training').map((m) => m.id).join(',')).split(',');
if (process.send) process.send(run(opt('part', '').split(',')), () => process.exit(0));
else if (args.includes('--fitts')) fitts();
else {
  // One job for each map and person; as many at once as `--jobs` says.
  const todo = PEOPLE.filter((p) => !args.includes('--only') || opt('only', '') === p.name).flatMap((p) => ids.map((id) => [id, p.name]));
  const got = new Map<string, Result>();
  const one = (part: string): Promise<void> => new Promise((done, fail) => {
    const c = fork(process.argv[1], [...args, '--part', part], { execArgv: process.execArgv });
    c.on('message', (r) => got.set(part, r as Result));
    c.on('exit', (code) => (code ? fail(new Error(`${part} stopped with ${code}`)) : done()));
  });
  await Promise.all(Array.from({ length: Number(opt('jobs', '4')) }, async () => {
    for (let t = todo.shift(); t; t = todo.shift()) await one(t.join(','));
  }));
  const all: Result = {};
  for (const k of [...got.keys()].sort()) for (const [w, v] of Object.entries(got.get(k)!)) (all[w] ??= []).push(...v);
  console.log(`${ids.length} maps, ${SECS} s each, seen through 6 pairs of eyes`);
  console.log(table(all));
  if (args.includes('--json')) writeFileSync(opt('json', 'bench.json'), JSON.stringify(all));
}
