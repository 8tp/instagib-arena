// How a bot swims: it keeps its head up, steers along its route and leaps out
// where a ledge blocks it. The body moves by the same stepWater() the player
// uses. THREE-free; bot-brain.ts calls in while the bot is afloat.

import { AIR_JUMPS, WALK_SPEED } from '../constants';
import * as Math from '../sim-math';
import type { Vec3 } from '../types';
import { SWIM, stepWater } from './physics';

// Off the bottom, or too deep to walk.
export const afloat = (depth: number, onGround: boolean): boolean => depth > (onGround ? SWIM.float : SWIM.handled);

export type SwimBody = {
  vel: Vec3;
  onGround: boolean;
  airJumpsLeft: number;
  pendingAirJump: boolean;
};

export type SwimBrain = { leapWait: number; blocked: boolean };

// One tick of a bot's velocity in water. `ledge` = how far above the feet the
// way ahead stands (0 = open water); only asked for when the bot is blocked.
export function swimBot(b: SwimBody, s: SwimBrain, depth: number, wishX: number, wishZ: number, launched: boolean, ledge: () => number, dt: number): void {
  const wl = Math.hypot(wishX, wishZ);
  let press = b.onGround;
  if (s.blocked && wl > 0.5 && depth < SWIM.leapDepth && s.leapWait <= 0) {
    const up = ledge();
    if (up > 0.05 && up < 4) {
      press = true;
      b.pendingAirJump = up > 1.9; // the leap alone clears about 2.2 m
    }
  }
  const w = stepWater({
    vel: b.vel, depth, onGround: b.onGround,
    wishX: wl > 1e-3 ? wishX / wl : 0, wishZ: wl > 1e-3 ? wishZ / wl : 0,
    speedScale: Math.min(1, wl / WALK_SPEED) || 1,
    jumpHeld: true, jumpPressed: press, leapWait: s.leapWait, launched, dt,
  });
  b.vel = w.vel;
  if (w.jumpHandled) b.onGround = false;
  if (w.leapt) {
    s.leapWait = SWIM.leapCooldown;
    b.airJumpsLeft = AIR_JUMPS;
  }
}
