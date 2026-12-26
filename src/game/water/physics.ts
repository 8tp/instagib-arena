// How a body moves in water: one pure step, shared by the player and the bots.
//
// The feel, in order of importance:
//   • floaty, not sluggish: about a fifth of normal gravity, swim speed close
//     to a run, soft drag that lets speed bleed instead of killing it;
//   • hold jump to rise, let go to sink;
//   • a jump at the surface leaps clear and keeps your speed, and gives the air
//     jump back;
//   • coming in fast and flat you plane across the top before you sink.
// Nothing here reads the view pitch: looking down to aim never makes you dive.
//
// `depth` is how far the FEET are below the surface; a body is 1.8 m tall and
// its eyes sit at 1.6 m, so at the float depth the eyes are ~0.45 m clear.

import { FRICTION, GRAVITY, GROUND_ACCEL, JUMP_SPEED, PLAYER_HEIGHT, STOP_SPEED, WALK_SPEED } from '../constants';
import * as Math from '../sim-math';
import type { Vec3 } from '../types';

export const SWIM = {
  speed: 8.6, // swimming flat out (a run is 10)
  wadeSlow: 0.2, // share of run speed lost on foot at full depth
  accel: 6, // how hard you can push off the water, 1/s
  drag: 0.75, // horizontal, fully under, 1/s
  skimDrag: 0.55, // … planing on top
  idleDrag: 1.1, // extra, with no keys held
  gravity: 0.22, // share of GRAVITY left once the body is mostly under
  sinkDrag: 1.7, // vertical, 1/s …
  sinkDragV: 0.16, // … plus this much per m/s, so a high dive stops in ~4 m
  rise: 5.6, // hold jump: climb speed, m/s
  float: 1.15, // … and the depth of the feet it settles at
  stroke: 4.6, // tapping jump deep down
  leap: 9.4, // jumping off the surface
  leapDepth: 1.75, // head at the surface or higher
  leapCooldown: 0.4,
  skimFrom: 9, // m/s where planing starts …
  skimFull: 16, // … and where it fully carries you
  handled: 0.25, // shallower than this, jumping is the ordinary jump
} as const;

export type WaterInput = {
  vel: Vec3;
  depth: number;
  onGround: boolean;
  wishX: number; // unit direction (0,0 = no keys)
  wishZ: number;
  speedScale?: number; // bots: their own top speed / a player's
  jumpHeld: boolean;
  jumpPressed: boolean;
  leapWait: number; // seconds until the next surface leap is allowed
  launched: boolean; // just boosted: let the launch out of the water
  dt: number;
};

export type WaterStep = {
  vel: Vec3;
  leapt: boolean; // jumped off the surface
  stroked: boolean; // pushed up from below
  jumpHandled: boolean; // the water used this press (no wall / air jump on top)
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};

export const submerged = (depth: number): number => clamp01(depth / PLAYER_HEIGHT);

export function stepWater(i: WaterInput): WaterStep {
  const { dt, depth } = i;
  const s = submerged(depth);
  const scale = i.speedScale ?? 1;
  let { x, y, z } = i.vel;
  const wish = Math.hypot(i.wishX, i.wishZ) > 1e-3;
  let speed = Math.hypot(x, z);

  // ── along the water ──
  const jumping = i.jumpPressed && i.onGround;
  const wadeCap = WALK_SPEED * (1 - SWIM.wadeSlow * s) * scale;
  let cap = SWIM.speed * scale;
  let rate = SWIM.accel * Math.min(1, s * 2.5);
  if (i.onGround) {
    if (!jumping && speed > 0) {
      const next = Math.max(0, speed - Math.max(speed, STOP_SPEED) * FRICTION * dt);
      x *= next / speed;
      z *= next / speed;
    }
    cap = wadeCap;
    rate = GROUND_ACCEL;
  } else {
    const planing = 1 - smooth(0.35, 0.7, s);
    let k = (SWIM.drag + (SWIM.skimDrag - SWIM.drag) * planing) * Math.min(1, s * 6);
    if (!wish) k += SWIM.idleDrag * s;
    const f = Math.exp(-k * dt);
    x *= f;
    z *= f;
    // Steer without losing speed, as in the air but stronger.
    speed = Math.hypot(x, z);
    if (wish && speed > 1) {
      const dot = (x * i.wishX + z * i.wishZ) / speed;
      if (dot > 0) {
        const turn = 9 * dot * dot * dt;
        const nx = x / speed + i.wishX * turn;
        const nz = z / speed + i.wishZ * turn;
        const l = Math.hypot(nx, nz) || 1;
        x = (nx / l) * speed;
        z = (nz / l) * speed;
      }
    }
  }
  if (wish) {
    const add = Math.min(cap - (x * i.wishX + z * i.wishZ), rate * cap * dt);
    if (add > 0) {
      x += i.wishX * add;
      z += i.wishZ * add;
    }
  }

  // ── up and down ──
  const leaving = i.leapWait > 0 && y > 0; // mid-leap: no drag until you're out
  speed = Math.hypot(x, z);
  const plane = clamp01((speed - SWIM.skimFrom) / (SWIM.skimFull - SWIM.skimFrom)) * smooth(0, 0.1, s) * (1 - smooth(0.35, 0.65, s));
  let g = GRAVITY * (1 + (SWIM.gravity - 1) * smooth(0, 0.55, s));
  if (plane > 0 && y < 1) g -= GRAVITY * 1.35 * plane;
  y -= g * dt;
  if (!leaving) {
    let k = s * (SWIM.sinkDrag + SWIM.sinkDragV * Math.abs(y));
    if (i.launched && y > 0) k *= 0.35;
    if (y < 0) k += 7 * plane;
    y *= Math.exp(-k * dt);
  }
  if (i.jumpHeld && !i.onGround && !leaving && depth > 0.9 && y < SWIM.rise + 0.5) {
    const want = Math.max(-1, Math.min(SWIM.rise, (depth - SWIM.float) * 5));
    y += (want - y) * (1 - Math.exp(-9 * dt));
  }

  // ── jumping ──
  let leapt = false;
  let stroked = false;
  let jumpHandled = false;
  if (i.jumpPressed && !i.onGround && depth > SWIM.handled) {
    jumpHandled = true;
    if (depth < SWIM.leapDepth) {
      if (i.leapWait <= 0) {
        y = Math.max(y, SWIM.leap);
        leapt = true;
      }
    } else {
      y = Math.max(y, SWIM.stroke);
      stroked = true;
    }
  } else if (jumping) {
    jumpHandled = true;
    y = JUMP_SPEED;
  }
  return { vel: { x, y, z }, leapt, stroked, jumpHandled };
}
