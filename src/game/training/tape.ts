// What the hands did in one run, tick by tick, and that run played again from it.
// The browser writes a tape while you play; the server plays it with the same code
// and works the result out itself, so nobody has to be believed.
//
// Everything a run depends on is a whole number on the tape, and the browser plays
// with exactly those numbers: a view in steps of 2^-18 rad (0.0002°), the place a
// shot leaves from in 1/4096 m. THREE-free, client + server.

import { rayAabb } from '../collision';
import { EYE_HEIGHT, HIT_HEIGHT, HIT_RADIUS, RAIL_COOLDOWN, RAIL_RANGE, TICK_DT, TICK_HZ } from '../constants';
import { TRAINING } from '../maps/training';
import { Player } from '../player';
import * as Math from '../sim-math';
import type { InputState, Vec3 } from '../types';
import type { DrillId, Rule } from './hud';
import { wallAt } from './robots';
import { HEAD_FROM, Session } from './session';
import type { Aim } from './shots';
import { TAPE_RULES } from './weekly';

export const TAPE_TICKS = 5 * 60 * TICK_HZ; // longer than any run
export const TAPE_BYTES = 256 * 1024;

const TURN = 262144;
const PLACE = 4096;
const STEEP = Math.ceil(1.5708 * TURN); // straight up or down
const CHECK = 32; // ticks from one check to the next
const HEAD = 5;

const FORWARD = 1, BACK = 2, LEFT = 4, RIGHT = 8, HOP = 16, JUMP = 32, DASH = 64, MORE = 128;
const BOOST = 1, FIRE = 2;

const steps = (a: number): number => Math.round(a * TURN);
type Turn = { yaw: number; pitch: number }; // in steps
const view = (t: Turn): Aim => ({ yaw: t.yaw / TURN, pitch: t.pitch / TURN });
const exact = (a: Aim): Turn => ({ yaw: steps(a.yaw), pitch: steps(a.pitch) });

// ── what both sides do alike ────────────────────────────────────────────────
// Where you were in the last ticks. A shot leaves from the eye as last drawn, which
// is a little behind the feet, and lower for a moment after a step up.
class Trail {
  private readonly at: Vec3[] = [];
  push(p: Vec3) {
    this.at.push({ x: p.x, y: p.y, z: p.z });
    if (this.at.length > 7) this.at.shift();
  }
  clear() {
    this.at.length = 0;
  }
  // The place `off` (1/4096 m) from `p`, if you were there just now. Otherwise `p`.
  feet(p: Vec3, off: readonly number[]): Vec3 {
    const f = { x: p.x + off[0] / PLACE, y: p.y + off[1] / PLACE, z: p.z + off[2] / PLACE };
    for (let i = 0; i < this.at.length; i++) {
      const a = this.at[i];
      const b = this.at[i + 1] ?? p;
      const x = b.x - a.x;
      const z = b.z - a.z;
      const l = x * x + z * z;
      const t = l > 0 ? Math.max(0, Math.min(1, ((f.x - a.x) * x + (f.z - a.z) * z) / l)) : 0;
      if (Math.hypot(a.x + x * t - f.x, a.z + z * t - f.z) < 0.03 && f.y < Math.max(a.y, b.y) + 0.03 && f.y > Math.min(a.y, b.y) - 0.63) return f;
    }
    return { x: p.x, y: p.y, z: p.z };
  }
}

// Whom a shot goes through, nearest first, and where it ends: as RailgunWeapon.fire
// has it, which starts 0.3 m in front of the eye.
export function rail(run: Session, feet: Vec3, aim: Aim): { hits: { id: string; head: boolean }[]; end: Vec3 } {
  const c = Math.cos(aim.pitch);
  const d = { x: -Math.sin(aim.yaw) * c, y: Math.sin(aim.pitch), z: -Math.cos(aim.yaw) * c };
  const o = { x: feet.x + d.x * 0.3, y: feet.y + EYE_HEIGHT + d.y * 0.3, z: feet.z + d.z * 0.3 };
  const wall = wallAt(TRAINING, o, d, RAIL_RANGE);
  const hits: { id: string; head: boolean; t: number }[] = [];
  for (const a of run.phase === 'done' ? [] : run.actors()) {
    if (!a.ready) continue;
    const p = a.pos;
    const t = rayAabb(o, d, { min: { x: p.x - HIT_RADIUS, y: p.y, z: p.z - HIT_RADIUS }, max: { x: p.x + HIT_RADIUS, y: p.y + HIT_HEIGHT, z: p.z + HIT_RADIUS } });
    if (t !== null && t > 0 && t < wall) hits.push({ id: a.id, head: o.y + d.y * t >= p.y + HEAD_FROM, t });
  }
  hits.sort((a, b) => a.t - b.t);
  return { hits, end: { x: o.x + d.x * wall, y: o.y + d.y * wall, z: o.z + d.z * wall } };
}

// A number for where everything stands: the same on both sides, or the run has parted.
const bits = new DataView(new ArrayBuffer(8));
function check(p: Vec3, s: Session): number {
  let sum = Math.imul(s.score + 1, 16777619) ^ s.shots;
  const add = (v: number) => {
    bits.setFloat64(0, v);
    sum = Math.imul(sum ^ bits.getUint32(0), 16777619);
    sum = Math.imul(sum ^ bits.getUint32(4), 16777619);
  };
  add(p.x);
  add(p.y);
  add(p.z);
  for (const a of s.actors()) add(a.pos.x + a.pos.z);
  return sum >>> 0;
}

// ── writing ─────────────────────────────────────────────────────────────────
export class Tape {
  ticks = 0;
  private readonly trail = new Trail();
  private buf = new Uint8Array(16384);
  private at = HEAD;
  private last: Turn = { yaw: 0, pitch: 0 };
  // The tick that is on: written when the next begins, for its shot comes last.
  private keys = -1;
  private now: Turn = { yaw: 0, pitch: 0 };
  private boost: Turn | null = null;
  private fire: { aim: Turn; off: number[] } | null = null;

  private eighth = -1; // the way a stick went last, of eight; -1: none
  constructor(private readonly run: Session) {}

  // A stick goes eight ways in a try, as the keys do: that is what a tape can hold, and
  // nobody gets further with one or the other. At a border it stays where it was.
  private eight(input: InputState) {
    const x = input.moveX ?? 0;
    const y = input.moveY ?? 0;
    input.moveX = input.moveY = 0;
    if (input.forward || input.back || input.left || input.right || Math.hypot(x, y) < (this.eighth < 0 ? 0.5 : 0.35)) {
      this.eighth = -1;
      return;
    }
    const at = Math.atan2(x, y) / (Math.PI / 4); // 0: forward, 2: right
    const off = Math.abs(((at - this.eighth + 12) % 8) - 4);
    if (this.eighth < 0 || off > 0.65) this.eighth = (Math.round(at) + 8) % 8;
    const e = this.eighth;
    input.forward = e === 0 || e === 1 || e === 7;
    input.back = e === 3 || e === 4 || e === 5;
    input.right = e === 1 || e === 2 || e === 3;
    input.left = e === 5 || e === 6 || e === 7;
  }

  // Before the player's step. Puts the view on the tape's grid, for the step itself too.
  hands(input: InputState, p: Player) {
    if (this.run.phase === 'done') return; // the shot of the tick before ended it
    this.flush();
    if (this.ticks % CHECK === 0) this.word(check(p.pos, this.run));
    this.now = exact(p);
    ({ yaw: p.yaw, pitch: p.pitch } = view(this.now));
    this.eight(input);
    this.boost = null;
    if (input.boostPressed) {
      this.boost = exact(input.boostAim ?? p);
      input.boostAim = view(this.boost);
    }
    this.keys =
      (input.forward ? FORWARD : 0) | (input.back ? BACK : 0) | (input.left ? LEFT : 0) | (input.right ? RIGHT : 0) |
      (input.jump && p.holdToHop ? HOP : 0) | (input.jumpPressed ? JUMP : 0) | (input.dashPressed ? DASH : 0);
    this.trail.push(p.pos);
    this.ticks++;
  }

  // The run put you somewhere else.
  moved() {
    this.trail.clear();
  }

  // You shoot: from where and along what, as the tape has it.
  shot(p: Vec3, from: Vec3, aim: Aim): { feet: Vec3; aim: Aim } {
    const off = [from.x - p.x, from.y - p.y, from.z - p.z].map((v) => Math.round(v * PLACE));
    this.fire = { aim: exact(aim), off };
    return { feet: this.trail.feet(p, off), aim: view(this.fire.aim) };
  }

  end(): Uint8Array {
    this.flush();
    this.buf[0] = TAPE_RULES;
    new DataView(this.buf.buffer).setUint32(1, this.ticks, true);
    return this.buf.slice(0, this.at);
  }

  private flush() {
    if (this.keys < 0) return;
    const more = (this.boost ? BOOST : 0) | (this.fire ? FIRE : 0);
    this.room();
    this.buf[this.at++] = this.keys | (more ? MORE : 0);
    this.turn(this.last, this.now);
    if (more) this.buf[this.at++] = more;
    if (this.boost) this.turn(this.now, this.boost);
    if (this.fire) {
      this.turn(this.now, this.fire.aim);
      for (const v of this.fire.off) this.number(v);
    }
    this.last = this.now;
    this.boost = this.fire = null;
    this.keys = -1;
  }
  private room() {
    if (this.at + 128 < this.buf.length) return;
    const more = new Uint8Array(this.buf.length * 2);
    more.set(this.buf);
    this.buf = more;
  }
  private turn(from: Turn, to: Turn) {
    this.number(to.yaw - from.yaw);
    this.number(to.pitch - from.pitch);
  }
  // Small numbers are short: seven bits a byte, the sign in the lowest.
  private number(v: number) {
    let n = v < 0 ? -v * 2 - 1 : v * 2;
    while (n > 127) {
      this.buf[this.at++] = (n % 128) + 128;
      n = Math.floor(n / 128);
    }
    this.buf[this.at++] = n;
  }
  private word(n: number) {
    this.room();
    new DataView(this.buf.buffer).setUint32(this.at, n, true);
    this.at += 4;
  }
}

// ── playing ─────────────────────────────────────────────────────────────────
// Not a run that somebody played: `message` says what is wrong, for the log.
export class BadTape extends Error {}

class Reader {
  at = HEAD;
  constructor(private readonly b: Uint8Array) {}
  byte(): number {
    if (this.at >= this.b.length) throw new BadTape('short');
    return this.b[this.at++];
  }
  number(): number {
    let n = 0;
    let k = 1;
    for (let i = 0; i < 6; i++) {
      const c = this.byte();
      n += (c & 127) * k;
      if (c < 128) return n % 2 ? -(n + 1) / 2 : n / 2;
      k *= 128;
    }
    throw new BadTape('number');
  }
  turn(from: Turn): Turn {
    const t = { yaw: from.yaw + this.number(), pitch: from.pitch + this.number() };
    if (t.pitch > STEEP || t.pitch < -STEEP) throw new BadTape('pitch');
    return t;
  }
  word(): number {
    return (this.byte() | (this.byte() << 8) | (this.byte() << 16) | (this.byte() << 24)) >>> 0;
  }
  get done(): boolean {
    return this.at === this.b.length;
  }
}

export const tapeRules = (b: Uint8Array): number => b[0] ?? 0;

export type Played = {
  run: Session;
  ticks: number;
  parted: number | null; // the first check that did not fit, as a tick: the browser saw another run
};
export function playTape(tape: Uint8Array, id: DrillId, seed: number, level: number, rule: Rule | null = null): Played {
  if (tape.length < HEAD || tape.length > TAPE_BYTES) throw new BadTape('size');
  if (tape[0] !== TAPE_RULES) throw new BadTape('rules');
  const ticks = new DataView(tape.buffer, tape.byteOffset, tape.length).getUint32(1, true);
  if (ticks < 1 || ticks > TAPE_TICKS) throw new BadTape('length');
  const r = new Reader(tape);
  const run = new Session(id, seed, level, undefined, rule);
  const start = run.mark();
  const p = new Player(start.pos);
  const trail = new Trail();
  let at: Turn = { yaw: 0, pitch: 0 };
  let gun = 0;
  let parted: number | null = null;
  for (let t = 0; t < ticks; t++) {
    if (run.phase === 'done') throw new BadTape('goes on');
    if (t % CHECK === 0 && r.word() !== check(p.pos, run)) parted ??= t;
    const keys = r.byte();
    at = r.turn(at);
    const more = keys & MORE ? r.byte() : 0;
    const boost = more & BOOST ? r.turn(at) : null;
    const aim = more & FIRE ? r.turn(at) : null;
    const off = aim ? [r.number(), r.number(), r.number()] : [];

    // As in Game.simStep.
    ({ yaw: p.yaw, pitch: p.pitch } = view(at));
    trail.push(p.pos);
    p.step({
      forward: !!(keys & FORWARD), back: !!(keys & BACK), left: !!(keys & LEFT), right: !!(keys & RIGHT),
      jump: !!(keys & HOP), jumpPressed: !!(keys & JUMP), dash: false, dashPressed: !!(keys & DASH),
      boost: false, boostPressed: boost !== null, boostAim: boost ? view(boost) : undefined,
      fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
    }, TICK_DT, TRAINING, run.frozen);
    if (gun > 0) gun = Math.max(0, gun - TICK_DT);
    run.step(TICK_DT, { pos: p.pos, yaw: p.yaw, pitch: p.pitch, onGround: p.onGround, gun });
    for (const e of run.events.splice(0)) {
      if (e.kind !== 'back') continue;
      p.pos = { ...e.pos };
      p.resetMotion();
      trail.clear();
      if (run.now() === 'duel') gun = 0;
    }
    if (aim && run.canFire && gun <= 0) {
      const feet = trail.feet(p.pos, off);
      const { hits, end } = rail(run, feet, view(aim));
      run.shoot(feet, view(aim), hits, end);
      gun = RAIL_COOLDOWN;
    }
  }
  if (!r.done) throw new BadTape('rest');
  if (run.phase !== 'done') throw new BadTape('unfinished');
  return { run, ticks, parted };
}
