// Where a shot went, seen from the shooter: on a flat picture standing at the
// robot, square to the line between the two. Metres, so the robot in the picture
// is the robot you shot at. Pure maths; tests/training-feedback.test.ts.

import { EYE_HEIGHT } from '../constants';
import * as Math from '../sim-math';
import type { Vec3 } from '../types';

export type Aim = { yaw: number; pitch: number }; // yaw 0 looks north, up is +
export type Mark2 = { x: number; y: number }; // right of the robot's middle, above its feet

export const wrap = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const DEG = 180 / Math.PI;
export const BODY_MIDDLE = 1.05; // what people aim at, above the feet

// The view that looks straight at `up` metres above the robot's feet.
export function aimAt(eyeFeet: Vec3, robot: Vec3, up = BODY_MIDDLE): Aim {
  const dx = robot.x - eyeFeet.x;
  const dz = robot.z - eyeFeet.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(robot.y + up - eyeFeet.y - EYE_HEIGHT, Math.hypot(dx, dz) || 1e-6) };
}

export function landed(from: Vec3, aim: Aim, robot: Vec3): Mark2 {
  const flat = Math.hypot(robot.x - from.x, robot.z - from.z);
  const off = Math.max(-1.45, Math.min(1.45, wrap(aim.yaw - aimAt(from, robot).yaw)));
  return {
    x: -Math.tan(off) * flat, // turning left (yaw up) puts it left
    y: from.y + EYE_HEIGHT + (Math.tan(Math.max(-1.5, Math.min(1.5, aim.pitch))) * flat) / Math.cos(off) - robot.y,
  };
}

// Degrees between two views.
export function between(a: Aim, b: Aim): number {
  const c = Math.cos((a.pitch + b.pitch) / 2);
  return Math.hypot(wrap(a.yaw - b.yaw) * c, a.pitch - b.pitch) * DEG;
}

// Which way the robot runs across your view: 1 right, −1 left, 0 neither.
export function runs(from: Vec3, robot: Vec3, vel: Vec3): 1 | -1 | 0 {
  const dx = robot.x - from.x;
  const dz = robot.z - from.z;
  const l = Math.hypot(dx, dz) || 1;
  const right = (vel.x * -dz + vel.z * dx) / l;
  return right > 2 ? 1 : right < -2 ? -1 : 0;
}

// One flick: how far along the way to the robot the shot was, 1 = all of it.
export type Flick = { size: number; got: number; hit: boolean };
export function flick(start: Aim, end: Aim, goal: Aim, hit: boolean): Flick | null {
  const size = between(start, goal);
  if (size < 10 || size > 120) return null; // too small to tell, or a turn and not a flick
  const c = Math.cos((start.pitch + goal.pitch) / 2);
  const gx = wrap(goal.yaw - start.yaw) * c;
  const gy = goal.pitch - start.pitch;
  const ex = wrap(end.yaw - start.yaw) * c;
  const ey = end.pitch - start.pitch;
  const got = (gx * ex + gy * ey) / (gx * gx + gy * gy);
  return got < 0.5 || got > 1.6 ? null : { size, got, hit }; // shot at something else
}

// Was the shot fired straight off the flick, or put right first? Only the first
// kind says something about the sensitivity: everybody stops a little short and
// corrects when there is time.
const QUICK = 45; // degrees a second: the hand is on its way
const CLICK = 0.12; // s a finger may be late; nobody corrects that fast
export class FlickWatch {
  private readonly past: { t: number; aim: Aim }[] = [];
  private peak = 0;
  private dir: { x: number; y: number } | null = null;
  private ended: number | null = null;
  private again = false;

  constructor(readonly start: Aim) {}

  step(t: number, aim: Aim) {
    this.past.push({ t, aim: { yaw: aim.yaw, pitch: aim.pitch } });
    if (this.past.length > 4) this.past.shift();
    const old = this.past[0];
    if (t - old.t < 0.02) return;
    const c = Math.cos(aim.pitch);
    const vx = (wrap(aim.yaw - old.aim.yaw) * c * DEG) / (t - old.t);
    const vy = ((aim.pitch - old.aim.pitch) * DEG) / (t - old.t);
    const v = Math.hypot(vx, vy);
    if (this.ended !== null) {
      if (v > 15 && t - this.ended > 0.03) this.again = true;
      return;
    }
    if (v > this.peak) {
      this.peak = v;
      if (v > QUICK) this.dir = { x: vx / v, y: vy / v };
    }
    if (this.dir && (v < Math.max(QUICK * 0.5, this.peak * 0.2) || vx * this.dir.x + vy * this.dir.y < 0)) this.ended = t;
  }

  straight(t: number): boolean {
    return this.dir !== null && !this.again && (this.ended === null || t - this.ended <= CLICK);
  }
}
