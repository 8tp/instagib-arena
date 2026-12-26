// How long the killcam stays. THREE-free: the page runs it, and the server runs the same one
// for the shield of whoever watches (instagib-game.ts, holdShield).
import { EYE_HEIGHT, KILLCAM_DURATION_SEC } from './constants';
import { DEFAULT_EMOTE, emoteById, type EmoteKind } from './cosmetics';
import { clearLine } from './replay-camera';
import type { AABB, InputState, Vec3 } from './types';

const LAST_SEC = 0.25; // of it, once they have finished their taunt
const TAUNT_SEC = 1.2; // longer at most, to see it

export type KillcamClock = { left: number; extra: number };
export const killcamClock = (): KillcamClock => ({ left: KILLCAM_DURATION_SEC, extra: TAUNT_SEC });

// `dt` goes by. How much of it the clock stood still, because the killer is in the middle of
// a taunt.
export function runKillcam(c: KillcamClock, dt: number, taunting: boolean): number {
  const held = taunting && c.left <= LAST_SEC ? Math.min(dt, c.extra) : 0;
  c.extra -= held;
  c.left -= dt - held;
  return held;
}

// You are alive while it still stays for a taunt, so a new press of anything you play with ends
// it. What was held down since before (`was`: the ways a tick ago) is no new press.
export const waysHeld = (i: InputState): boolean[] => [i.forward, i.back, i.left, i.right, Math.hypot(i.moveX ?? 0, i.moveY ?? 0) > 0.3];
export const newPress = (i: InputState, was: readonly boolean[]): boolean =>
  i.jumpPressed || i.dashPressed || i.boostPressed || i.firePressed || waysHeld(i).some((down, n) => down && !was[n]);

// How long each taunt goes on, in seconds: the clips' own lengths (emotes.ts), which the
// server can't load. tests/killcam.test.ts holds them together.
export const EMOTE_SEC: Record<EmoteKind, number> = {
  idle: 4, cheer: 2.4, wave: 3, flex: 3.4, spin: 2.6, dance: 2, salute: 2.8, beckon: 2.8, slowclap: 3.3, flourish: 3.4,
  airguitar: 3.2, headbang: 2.4, robot: 3, kneel: 3.2, railspin: 2.6, laugh: 2.6, takethel: 2.4, tpose: 4, crab: 3.2,
  facepalm: 3, micdrop: 3.2, gg: 2.8, pushups: 3.6, teatime: 3.4,
};
export const tauntSec = (emote: string | undefined): number => EMOTE_SEC[emoteById(emote ?? DEFAULT_EMOTE).kind] ?? EMOTE_SEC.cheer;

// Whoever walks or jumps away from their taunt has ended it (remote-player.ts, tickTaunt).
export const strayed = (now: Vec3, from: Vec3): boolean => Math.hypot(now.x - from.x, now.z - from.z) > 0.6 || now.y - from.y > 0.5;

// After killing a person a bot taunts now and then: they see it, their camera is on it by then.
// Only where none of the others (`eyes`: their feet) can see it.
const GLOAT_CHANCE = 0.2;
export function mayGloat(boxes: readonly AABB[], me: Vec3, eyes: readonly Vec3[], roll: number): boolean {
  const eye = (p: Vec3) => ({ x: p.x, y: p.y + EYE_HEIGHT, z: p.z });
  return roll < GLOAT_CHANCE && !eyes.some((p) => clearLine(boxes, eye(me), eye(p)));
}
