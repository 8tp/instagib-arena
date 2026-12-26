// The aim assist for a stick. Near an enemy who can be seen, the view goes along with a
// small share of how that enemy moves. That is all: with the sticks at rest nothing
// turns, somebody who stands still never moves the view, and only movement is followed,
// never a place (so never the head either). A shot goes where the view points, as always.
//
// Plain places and directions in, a turn out: nothing in here knows the game. Who may
// have it, how much, and why not more: docs/controllers.md.

import { HIT_HEIGHT, HIT_RADIUS } from '../game/constants';
import { PULL_FAR, PULL_MAX, type Strength } from '../game/pull';

export type Place = { x: number; y: number; z: number };
export type Mark = Place & { id: string }; // where their feet are drawn
// What the game says once a frame (src/game/nearby.ts); null: no help now.
export type Near = {
  readonly eye: Place;
  readonly yaw: number; // the view: left …
  readonly pitch: number; // … and up are positive
  readonly marks: readonly Mark[]; // the first `n` of them
  readonly n: number;
  readonly strength: Strength;
  sees(m: Mark): boolean; // nothing solid in between
};

const DEG = Math.PI / 180;
const NEAR = 25; // m: all of it up to here, nothing from PULL_FAR on
const RIM: readonly [number, number, number] = [0.8, 0.5 * DEG, 2.5 * DEG]; // around the body: of its half width, at least, at most
const IN = 12; // 1/s: how quickly it comes …
const OUT = 20; // … and goes
const WALKING = 0.35; // of the pull, with only the left stick
const MOVING = 0.12; // of the stick's way: from here on it counts as used
const JUMP = 12; // rad/s: nobody runs like that, they came out somewhere else

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const within = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const soft = (v: number): number => {
  const t = within(v, 0, 1);
  return t * t * (3 - 2 * t);
};

export class Assist {
  yaw = 0; // rad this frame, to the right: the stick's turn, and what this adds
  pitch = 0; // … down
  on = 0; // 0 to 1: how close and how near somebody is right now
  private who: string | null = null;
  private readonly was: Place = { x: 0, y: 0, z: 0 };
  private used = 0;
  // Of the one just looked at.
  private much = 0;
  private far = 0;

  clear(): void {
    this.who = null;
    this.on = this.used = 0;
  }

  // Is the crosshair on them, or right beside? Leaves how much, and how far off, behind.
  private near(m: Mark, eye: Place, yaw: number, pitch: number): boolean {
    const dx = m.x - eye.x;
    const dz = m.z - eye.z;
    const flat = Math.hypot(dx, dz);
    if (flat >= PULL_FAR || flat < 0.5) return false;
    const half = Math.atan(HIT_RADIUS / flat);
    const rim = within(half * RIM[0], RIM[1], RIM[2]);
    const side = Math.abs(wrap(Math.atan2(-dx, -dz) - yaw)) * Math.cos(pitch);
    if (side > half + rim) return false;
    const feet = Math.atan2(m.y - eye.y, flat);
    const head = Math.atan2(m.y + HIT_HEIGHT - eye.y, flat);
    const off = Math.hypot(Math.max(0, side - half), Math.max(0, feet - pitch, pitch - head));
    if (off >= rim) return false;
    this.much = (1 - soft(off / rim)) * (1 - soft((flat - NEAR) / (PULL_FAR - NEAR)));
    this.far = off * 100 + side; // past the body's edge, then from its middle
    return true;
  }

  // `right` and `down`: what the stick wants to turn this frame. `aim`, `walk`: how far
  // the right and the left stick are pushed, 0 to 1.
  step(near: Near, right: number, down: number, aim: number, walk: number, dt: number): void {
    const { eye, marks, n, strength: s } = near;
    this.yaw = right;
    this.pitch = down;
    if (dt <= 0) return;
    // Whoever it is keeps it until they are gone from there: somebody who runs through
    // in front of them takes nothing along.
    let best: Mark | null = null;
    let much = 0;
    let least = Infinity;
    for (let i = 0; i < n; i++) {
      const m = marks[i];
      if (!this.near(m, eye, near.yaw, near.pitch)) continue;
      const mine = m.id === this.who;
      if ((!mine && this.far >= least) || !near.sees(m)) continue;
      best = m;
      much = this.much;
      if (mine) break;
      least = this.far;
    }
    if (!best) return this.clear();
    // Another one: from nothing again.
    const same = best.id === this.who;
    if (!same) {
      this.who = best.id;
      this.on = 0;
    }
    // Their own way since the last frame, as it looks from here.
    const { was } = this;
    const x = best.x - eye.x;
    const z = best.z - eye.z;
    const ox = was.x - eye.x;
    const oz = was.z - eye.z;
    const goRight = same ? -wrap(Math.atan2(-x, -z) - Math.atan2(-ox, -oz)) : 0;
    const goDown = same ? Math.atan2(was.y + HIT_HEIGHT / 2 - eye.y, Math.hypot(ox, oz)) - Math.atan2(best.y + HIT_HEIGHT / 2 - eye.y, Math.hypot(x, z)) : 0;
    was.x = best.x;
    was.y = best.y;
    was.z = best.z;

    this.on += (much - this.on) * (1 - Math.exp(-(much > this.on ? IN : OUT) * dt));
    const want = Math.max(aim > 0 ? Math.min(1, aim / MOVING) : 0, walk > 0 ? WALKING : 0);
    this.used = want === 0 ? 0 : this.used + (want - this.used) * (1 - Math.exp(-IN * dt));
    const move = goRight * goRight + goDown * goDown;

    if (s.slow > 0) {
      // Not where the stick goes along with them: that would make it harder to follow.
      const along = move > 0 ? within((right * goRight + down * goDown) / move, 0, 1) : 0;
      const keep = 1 - s.slow * this.on;
      this.yaw = along * goRight + (right - along * goRight) * keep;
      this.pitch = along * goDown + (down - along * goDown) * keep;
    }
    const speed = Math.sqrt(move) / dt;
    if (speed === 0 || speed > JUMP) return;
    const pull = (PULL_MAX * Math.tanh((s.pull * this.on * this.used * speed) / PULL_MAX)) / speed;
    this.yaw += goRight * pull;
    this.pitch += goDown * pull;
  }
}
