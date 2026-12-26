// What the server saw of somebody in a match, for when they are reported
// (reports.ts). Kept in memory only: their numbers, the last lines they wrote there,
// and how long they could see whoever they hit before they shot. It is written down
// when somebody reports them, and never changes anything in the match.

import type { ArenaMap } from '../src/game/arena-map-data';
import { canSee } from '../src/game/spawns';
import type { ChatLine } from '../src/admin/people';
import type { Seen } from './reports';

type At = { t: number; x: number; y: number; z: number };
const STEP_MS = 50;
const HALF_VIEW = (55 * Math.PI) / 180; // what a screen shows to either side, about
const NEAR_M = 1.5; // right in front of you, whichever way you face

// How long before the shot the shooter could first see them: in the picture and
// nothing between. The tracks reach back about half a second, so that is the most it
// says. `rt`: the moment the shooter saw; the end of their own track is when they shot.
export function sightToShot(map: ArenaMap, shooter: readonly (At & { yaw: number })[], victim: readonly At[], rt: number): number | null {
  const end = shooter[shooter.length - 1];
  if (!end || victim.length === 0) return null;
  let first = rt;
  let s = shooter.length - 1;
  for (let i = victim.length - 1; i >= 0; i--) {
    const v = victim[i];
    if (v.t > rt || (first - v.t < STEP_MS && i > 0)) continue;
    const then = end.t - (rt - v.t);
    while (s > 0 && shooter[s].t > then) s -= 1;
    const eye = shooter[s];
    if (eye.t > then + STEP_MS) break; // their track doesn't reach that far back
    const dx = v.x - eye.x, dz = v.z - eye.z;
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - eye.yaw), Math.cos(Math.atan2(-dx, -dz) - eye.yaw)));
    if ((off > HALF_VIEW && Math.hypot(dx, dz) > NEAR_M) || !canSee(map, eye, v)) break;
    first = v.t;
  }
  return Math.round(rt - first);
}

export const middle = (list: readonly number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

// ── Whoever has gone since, and the match before this one ────────────────────
const KEEP_MS = 15 * 60_000;
const KEEP = 1_000;
export const LINES = 10;
export class Witness {
  private seen = new Map<string, { at: number; seen: Seen }>();
  private now = new Map<string, string>(); // a connection that came back under a new ID

  keep(id: string, seen: Seen, at: number): void {
    this.seen.delete(id);
    this.seen.set(id, { at, seen });
    for (const [old, s] of this.seen) {
      if (this.seen.size <= KEEP && at - s.at <= KEEP_MS) break;
      this.seen.delete(old);
    }
  }
  moved(from: string, to: string): void {
    this.now.set(from, to);
    const kept = this.seen.get(from);
    if (kept) this.seen.set(to, kept);
    if (this.now.size > KEEP) this.now.delete(this.now.keys().next().value!);
  }
  current(id: string): string {
    for (let hops = 0; hops < 20; hops++) {
      const next = this.now.get(id);
      if (!next) break;
      id = next;
    }
    return id;
  }
  of(id: string, at: number): Seen | null {
    const s = this.seen.get(id);
    return s && at - s.at <= KEEP_MS ? s.seen : null;
  }
  // Somebody deleted their account: nothing of them is kept here either.
  forget(playerId: string): void {
    for (const [id, s] of this.seen) if (s.seen.playerId === playerId) this.seen.delete(id);
  }
}

export function noteLine(said: ChatLine[], text: string, at: number): void {
  said.push({ at, text });
  if (said.length > LINES) said.shift();
}
