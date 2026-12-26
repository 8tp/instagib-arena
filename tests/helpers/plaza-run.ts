// Somebody who knows the way over the roofs of the Plaza: the real movement, with the keys a
// person would press. For the tests, and for how long the course takes.
import { TICK_DT } from '../../src/game/constants';
import { PLAZA } from '../../src/game/maps/plaza';
import { Player } from '../../src/game/player';
import type { InputState, Vec3 } from '../../src/game/types';

export const NONE: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
type When = (p: Player) => boolean;
export type Leg = {
  name: string;
  to: readonly [x: number, z: number];
  y?: number; // the floor there. The leg is over on it, near `to`
  near?: number;
  jump?: When; // from the ground
  again?: When; // and once more in the air
  boost?: When; // looking down at the feet, a little ahead
  pitch?: number;
  climb?: readonly [north: number, south: number, top: number]; // from wall to wall, until the feet are up there
  via?: readonly [x: number, z: number]; // straight there until the jump
  slow?: number; // m before `to` to let go of the key
};
const past = (axis: 'x' | 'z', at: number): When => (p) => (at > PLAZA_FROM[axis] ? p.pos[axis] >= at : p.pos[axis] <= at);
let PLAZA_FROM: Vec3 = { x: 0, y: 0, z: 0 };
const falling: When = (p) => p.vel.y < -1.5;

export const COURSE: Leg[] = [
  { name: 'first roof', to: [11, 7], y: 2.02, near: 1.4, jump: past('x', 6.6) },
  { name: 'second roof', to: [16.6, 7], y: 2.02, near: 1.4, jump: past('x', 11.6) },
  { name: 'box truck', to: [22.4, 7], y: 3.7, near: 1.6, jump: past('x', 17.2), again: falling },
  { name: 'car wash', to: [31, 2], y: 4.6, near: 2.4, jump: past('x', 23.5), again: falling },
  { name: 'tank', to: [28.6, -22.3], y: 8.6, near: 1.2, boost: past('z', -11.6), again: falling, pitch: -1.2 },
  { name: 'round it', to: [26.3, -22.6], y: 8.6, near: 0.6, slow: 1.4 },
  { name: 'scaffold 1', to: [18.5, -37.8], y: 6.4, near: 2.2, jump: past('z', -27.6), again: falling, via: [26.2, -28.4] },
  { name: 'scaffold 2', to: [4, -37.8], y: 9, near: 2, jump: past('x', 11.4), again: falling },
  { name: 'scaffold 3', to: [-10, -37.8], y: 11.6, near: 2, jump: past('x', -2.6), again: falling },
  { name: 'to the shaft', to: [-18.2, -37.2], y: 11.6, near: 0.8 },
  { name: 'into the shaft', to: [-18.4, -33.8], y: 11.6, near: 0.6 },
  { name: 'up the shaft', to: [-17, -31.3], y: 24.4, near: 1.2, boost: () => true, pitch: -1.5, climb: [-35, -32.2, 24.5] },
  { name: 'along the screen', to: [22.7, -31.4], y: 24.4, near: 0.7, slow: 1 },
  { name: 'down the slide', to: [22.7, -1.5], y: 0, near: 1.5 },
];

// The ways across the lot on which nobody touches the ground.
export const LINES: Record<string, { from: Vec3; legs: Leg[] }> = {
  west: {
    from: { x: -41.3, y: 0, z: 29.6 },
    legs: [
      { name: 'transporter', to: [-41.3, 7], y: 3.6 },
      { name: 'bus', to: [-41.3, -4], y: 3, near: 2.4, jump: past('z', 5.2) },
      { name: 'games hall', to: [-41, -16], y: 4.6, near: 2, jump: past('z', -7.9), again: falling },
      { name: 'top of the board', to: [-40, -25.3], y: 12.1, near: 1.8, boost: past('z', -17), pitch: -1.3, again: (p) => p.vel.y < 1 },
    ],
  },
  roofs: {
    from: { x: -22, y: 2.02, z: 7 },
    legs: [
      { name: 'second', to: [-16.4, 7], y: 2.02, near: 1.4, jump: past('x', -21.4) },
      { name: 'third', to: [-11, 7], y: 2.02, near: 1.4, jump: past('x', -15.8) },
      { name: 'snack bar', to: [-5, 7], y: 3.2, near: 1.6, jump: past('x', -10.4), again: falling },
      { name: 'its other side', to: [5, 6], y: 3.2 },
      { name: 'pickup', to: [3.4, -5.9], y: 1.8, near: 1.2, jump: past('z', 4.4), again: falling },
      { name: 'winners', to: [2, -27.6], y: 0.6, near: 1.4, jump: past('z', -14.6), again: falling, via: [0, -15] },
    ],
  },
  rows: {
    from: { x: -16.4, y: 2.02, z: 7 },
    legs: [
      { name: 'van', to: [-16.2, -2.5], y: 2.7, near: 1.6, jump: past('z', 6.4), again: falling },
      { name: 'first row', to: [-16, -13], y: 2.02, near: 1.4, jump: past('z', -5.2) },
      { name: 'the old one', to: [-22, -13], y: 2.02, near: 1.4, jump: past('x', -16.5) },
      { name: 'games hall', to: [-31, -15], y: 4.6, near: 2, jump: past('x', -22.5), again: falling },
    ],
  },
  east: {
    from: { x: 28, y: 0, z: 41 },
    legs: [
      { name: 'flatbed', to: [28, 23], y: 1.2, near: 1.6, jump: past('z', 30.2) },
      { name: 'box truck', to: [22.6, 9], y: 3.7, near: 2.6, jump: past('z', 21), again: falling },
      { name: 'car wash', to: [31, 2], y: 4.6, near: 2.4, jump: past('x', 23.5), again: falling },
    ],
  },
  wash: {
    from: { x: 32.5, y: 0, z: -14.5 },
    legs: [{ name: 'through it and over the flatbed', to: [32.5, 38], y: 0, near: 9, jump: past('z', 17.2), again: falling }],
  },
};

export type Split = { name: string; t: number; pos: Vec3 };
export function run(legs: readonly Leg[], from: Vec3, each?: (p: Player, t: number) => void): { t: number; splits: Split[]; failed: string | null; player: Player } {
  const p = new Player({ ...from, y: from.y + 1e-3 });
  p.holdToHop = false;
  p.step(NONE, TICK_DT, PLAZA);
  const splits: Split[] = [];
  let t = 0;
  for (const leg of legs) {
    PLAZA_FROM = { ...p.pos };
    let jumped = false, again = false, boosted = false;
    let side = 0, since = 0;
    const limit = t + 8;
    for (;;) {
      const goal = leg.via && !jumped && !boosted ? leg.via : leg.to;
      let [dx, dz] = [goal[0] - p.pos.x, goal[1] - p.pos.z];
      const far = Math.hypot(dx, dz);
      if (p.onGround && Math.hypot(leg.to[0] - p.pos.x, leg.to[1] - p.pos.z) < (leg.near ?? 1) && (leg.y === undefined || Math.abs(p.pos.y - leg.y) < 0.2)) break;
      const fell = (jumped || boosted) && p.onGround && p.pos.y < 0.5 && (leg.y ?? 0) > 0.5;
      if (t > limit || fell) return { t, splits, failed: `${leg.name}: ${JSON.stringify(p.pos)}`, player: p };
      const keys: InputState = { ...NONE, forward: far > (leg.slow ?? 0.2) };
      if (leg.climb && boosted && p.pos.y < leg.climb[2]) {
        since += TICK_DT;
        const wall = leg.climb[side];
        [dx, dz] = [goal[0] - p.pos.x, (wall - p.pos.z) * 9];
        keys.forward = true;
        if (Math.abs(p.pos.z - wall) < 0.03 && p.vel.z === 0) { // touches it
          keys.jumpPressed = true;
          side = 1 - side;
          since = 0;
        } else if (since > 0.18 && p.airJumpsLeft > 0 && p.vel.y < 3) keys.jumpPressed = true;
      }
      p.yaw = Math.atan2(-dx, -dz);
      if (leg.jump && !jumped && p.onGround && leg.jump(p)) keys.jumpPressed = jumped = true;
      else if (leg.boost && !boosted && leg.boost(p)) {
        p.pitch = leg.pitch ?? -1.2;
        keys.boostPressed = keys.boost = boosted = true;
      } else if (leg.again && (jumped || boosted) && !again && !p.onGround && leg.again(p)) keys.jumpPressed = again = true;
      p.step(keys, TICK_DT, PLAZA);
      t += TICK_DT;
      each?.(p, t);
    }
    splits.push({ name: leg.name, t, pos: { ...p.pos } });
  }
  return { t, splits, failed: null, player: p };
}
