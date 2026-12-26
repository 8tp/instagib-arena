// Where a stick rests, walking, and when a trigger is down. Pure, so it can be tested.
// The view is src/game/stick-look.ts: the server knows that one too.
import { push } from '../game/stick-look';

const FULL = 0.92; // of the way: worn sticks don't get further
export type XY = { x: number; y: number };

// Where a stick rests. Old ones don't come back to the middle: whenever one lies still
// near it for a second, that is the middle. A thumb is never that still.
const NEAR = 0.12;
const STILL = 0.008;
const WAIT = 1; // s
export class Rest {
  x = 0;
  y = 0;
  private fromX = 0;
  private fromY = 0;
  private t = 0;
  constructor(private readonly near = NEAR) {}
  see(x: number, y: number, dt: number): void {
    if (Math.abs(x - this.fromX) > STILL || Math.abs(y - this.fromY) > STILL || Math.hypot(x, y) > this.near) {
      this.fromX = x;
      this.fromY = y;
      this.t = 0;
      return;
    }
    this.t += dt;
    if (this.t < WAIT) return;
    this.x = this.fromX;
    this.y = this.fromY;
  }
}

// Walking: a true direction, all the way from about 90 % on. In whole steps, so the same
// push is the same number everywhere.
export const WALK_STEPS = 127;
export function walk(x: number, y: number, dead: number, out: XY): void {
  const k = push(x, y, dead, FULL) / (Math.hypot(x, y) || 1);
  out.x = Math.round(x * k * WALK_STEPS) / WALK_STEPS;
  out.y = -Math.round(y * k * WALK_STEPS) / WALK_STEPS || 0;
}

// A trigger is down from `point` on and up again a good way before it, so a slow or a
// trembling finger shoots once.
export const pressed = (value: number, was: boolean, point: number): boolean => value >= (was ? Math.max(0.02, point * 0.65) : point);
