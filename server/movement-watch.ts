// Reads movement off the position stream the server has already accepted
// (rate, speed and wall checked in instagib-game.ts). Clients never say "I
// boosted": a boost jump, a wall jump and a run built up without boosting each
// leave their own mark on the vertical and horizontal speed, and that is what
// this looks for. It judges nothing and changes nothing; it only counts, for
// First Steps and achievements. A few subtractions per upload, no allocation.
//
// Vertical signatures (constants.ts): a ground or air jump starts at 9 m/s, a
// wall jump at 7, a floor boost near 18. A dash is a flat 22 m/s for 0.15 s.
import { DASH_SPEED, GRAVITY, JUMP_SPEED, TICK_HZ, WALK_SPEED, WALL_JUMP_UP } from '../src/game/constants';

const MAX_GAP_TICKS = 4; // longer silences say nothing about speed
const BOOST_MIN_RISE = JUMP_SPEED + 3; // no jump reaches this
const SPEED_HOLD_TICKS = 8; // a top speed has to last an eighth of a second
const REFRACTORY_TICKS = 12;

export type MovementWatch = {
  tick: number; // last sample's sim tick (-1 = no baseline)
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  flat: number; // consecutive samples with no vertical movement (≥ 2 = standing or running)
  airTicks: number; // since last on the ground
  clean: boolean; // no boost or dash since last at running pace
  held: number; heldSpeed: number; // ticks at or above a candidate top speed
  boostTick: number; wallTick: number; // when each last happened (-1 = not this life)
  // Counted since the last reset (one match):
  boosts: number;
  wallJumps: number;
  topSpeed: number; // m/s, held, built without a boost or dash
  bestAir: number; // longest time off the ground, seconds
  metres: number;
};

export function newWatch(): MovementWatch {
  return {
    tick: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, flat: 0, airTicks: 0, clean: false, held: 0, heldSpeed: 0,
    boostTick: -1, wallTick: -1, boosts: 0, wallJumps: 0, topSpeed: 0, bestAir: 0, metres: 0,
  };
}

// A teleport (spawn, respawn, map change): forget the motion, keep the counts.
export function watchBreak(w: MovementWatch): void {
  w.tick = -1;
  w.flat = 0;
  w.airTicks = 0;
  w.clean = false;
  w.held = 0;
  w.boostTick = -1;
  w.wallTick = -1;
}
export function watchReset(w: MovementWatch): void {
  watchBreak(w);
  w.boosts = 0;
  w.wallJumps = 0;
  w.topSpeed = 0;
  w.bestAir = 0;
  w.metres = 0;
}

export const watchSpeed = (w: MovementWatch): number => Math.hypot(w.vx, w.vz);
export const watchAirborne = (w: MovementWatch): boolean => w.airTicks > 0 && w.flat < 2;
const since = (w: MovementWatch, t: number): number => (t < 0 || w.tick < 0 ? Infinity : (w.tick - t) / TICK_HZ);
// Seconds since the last boost / wall jump, while still in the air from it.
export const boostAge = (w: MovementWatch): number => (watchAirborne(w) ? since(w, w.boostTick) : Infinity);
export const wallJumpAge = (w: MovementWatch): number => (watchAirborne(w) ? since(w, w.wallTick) : Infinity);

export function watchPos(w: MovementWatch, tick: number, x: number, y: number, z: number): void {
  const gap = tick - w.tick;
  if (w.tick < 0 || gap <= 0 || gap > MAX_GAP_TICKS) {
    // A pause: the sender skips uploads while it stands still.
    watchBreak(w);
    w.tick = tick;
    w.x = x; w.y = y; w.z = z;
    w.vx = 0; w.vy = 0; w.vz = 0;
    return;
  }
  const inv = TICK_HZ / gap;
  const vx = (x - w.x) * inv;
  const vy = (y - w.y) * inv;
  const vz = (z - w.z) * inv;
  const speed = Math.hypot(vx, vz);
  if (speed > 60 || Math.abs(vy) > 70) {
    // Put somewhere else by the server (respawn, void recovery).
    watchBreak(w);
    w.tick = tick;
    w.x = x; w.y = y; w.z = z;
    w.vx = 0; w.vy = 0; w.vz = 0;
    return;
  }
  const wasAir = w.airTicks > 0;
  w.metres += speed / inv;

  if (Math.abs(vy) < 0.02) w.flat += 1;
  else w.flat = 0;
  if (w.flat >= 2) {
    if (w.airTicks / TICK_HZ > w.bestAir) w.bestAir = w.airTicks / TICK_HZ;
    w.airTicks = 0;
  } else if (w.flat === 0 || wasAir) w.airTicks += gap;

  // Boost: up faster than any jump, or thrown sideways in mid-air.
  const kick = Math.hypot(vx - w.vx, vz - w.vz);
  const boosted =
    (vy > BOOST_MIN_RISE && vy - w.vy > 6) || (kick > 12 && speed > watchSpeed(w) && wasAir && Math.abs(vy) > 0.5 && Math.abs(speed - DASH_SPEED) > 0.4 && speed > 12);
  if (boosted && (w.boostTick < 0 || tick - w.boostTick > REFRACTORY_TICKS)) {
    w.boosts += 1;
    w.boostTick = tick;
    w.clean = false;
  } else if (gap === 1 && wasAir && Math.abs(vy - WALL_JUMP_UP) < 0.06 && Math.abs(vy - (w.vy - GRAVITY / TICK_HZ)) > 0.3) {
    // Exactly the wall jump's push, and not a jump's arc passing through it.
    w.wallJumps += 1;
    w.wallTick = tick;
  }
  if (Math.abs(vy) < 0.02 && Math.abs(speed - DASH_SPEED) < 0.4) w.clean = false; // a dash

  // Speed built by strafe jumping: starts from running pace and is held.
  if (speed <= WALK_SPEED + 0.6) {
    w.clean = true;
    w.held = 0;
  } else if (w.clean) {
    if (w.held === 0 || speed < w.heldSpeed - 1.5) {
      w.held = gap;
      w.heldSpeed = speed;
    } else {
      w.held += gap;
      w.heldSpeed = Math.min(Math.max(w.heldSpeed, speed - 1), speed);
      if (w.held >= SPEED_HOLD_TICKS && w.heldSpeed > w.topSpeed) w.topSpeed = w.heldSpeed;
    }
  }

  w.tick = tick;
  w.x = x; w.y = y; w.z = z;
  w.vx = vx; w.vy = vy; w.vz = vz;
}
