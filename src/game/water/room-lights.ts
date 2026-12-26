// The lamps of the yellow floor over a match: about once in forty seconds one
// block of them goes out with a clunk, stays out for three seconds and strikes
// again, and one tube never stops buzzing. Worked out from the match clock
// alone, so everybody sees it at the same moment, and so does the replay.
//
// The tubes go black but the room keeps 70% of its light: measured, that is as
// dark as it may get before a yellow robot and a yellow wall meet in the
// middle. Only the building darkens: players, name tags, guns and beams are lit by the
// match's own lights and look exactly as they did. Flash limits: going out is one step down and one back up inside
// three seconds, the buzz is at most one dip of a tenth per second in one
// corner. With reduced effects a block only dims, slowly, and the tube is still.

import type { RoomsLook } from '../world/theme-kit';
import { roomSound } from './room-sfx';
import type { PoolShade } from './shade';

export const OUT = { every: 40_000, first: 9_000, spread: 24_000, hold: 3_000, down: 90, up: 650, dark: 0.7, soft: 0.85, softMs: 1_200 } as const;

const hash = (n: number, s: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(s + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export type LampState = { block: number; dim: number; phase: 'on' | 'out' | 'strike'; slot: number };

// Which block, and how bright it is (1 = as always), at a moment of the match.
export function lampsAt(matchMs: number, blocks: number, reduced = false): LampState {
  const ms = Math.max(0, matchMs);
  const slot = Math.floor(ms / OUT.every);
  const block = Math.floor(hash(slot, 1) * blocks) % Math.max(1, blocks);
  const t = ms - slot * OUT.every - OUT.first - hash(slot, 2) * OUT.spread;
  const on: LampState = { block, dim: 1, phase: 'on', slot };
  if (t < 0 || t > OUT.hold + (reduced ? OUT.softMs : OUT.up)) return on;
  if (reduced) return { ...on, dim: 1 - (1 - OUT.soft) * ease(t / OUT.softMs) * (1 - ease((t - OUT.hold) / OUT.softMs)), phase: t < OUT.hold ? 'out' : 'strike' };
  if (t < OUT.hold) return { ...on, dim: 1 - (1 - OUT.dark) * ease(t / OUT.down), phase: 'out' };
  // Catching: a glow in the tubes first, then all of it.
  const u = (t - OUT.hold) / OUT.up;
  return { ...on, dim: OUT.dark + (1 - OUT.dark) * (u < 0.45 ? 0.3 * ease(u / 0.12) : 0.3 + 0.7 * ease((u - 0.45) / 0.4)), phase: 'strike' };
}

// The bad tube: at most one shallow dip a second.
export function buzzAt(matchMs: number, reduced = false): number {
  if (reduced) return 0.95;
  const s = Math.floor(matchMs / 1000);
  if (hash(s, 3) < 0.45) return 1;
  const t = matchMs - s * 1000 - 150 - hash(s, 4) * 600;
  return t < 0 || t > 130 ? 1 : 1 - 0.1 * Math.sin((t / 130) * Math.PI);
}

let heard = '';
export function roomLights(shade: PoolShade, look: RoomsLook, matchMs: number, reduced: boolean): void {
  if (!shade.uRoomOut || !shade.uRoomDim) return;
  const s = lampsAt(matchMs, look.blocks.length, reduced);
  const b = look.blocks[s.block];
  if (b) shade.uRoomOut.value.set(...b);
  shade.uRoomDim.value.set(s.dim, buzzAt(matchMs, reduced));
  const key = `${s.slot}:${s.phase}`;
  if (key === heard) return;
  heard = key;
  if (b && s.phase !== 'on') roomSound.sink.lamps(s.phase, b[0], look.y[2], b[1], reduced ? 0.5 : 1);
}
