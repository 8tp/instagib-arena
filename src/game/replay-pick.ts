// Which play of the match everyone watches, and what a single shot is worth.
//
// Pure data, THREE-free: the server scores every kill as it lands and names one
// play for the whole room in `vote-start`; offline (and against an older server)
// the client runs the same code over its own recording.
//
// A play is judged by how hard it was, not only by how many fell: range, a
// target or a shooter off the ground, a fast target, a flick, a long streak
// ended, the match-ending shot, and kills landing close together.

import { MULTIKILL_WINDOW_SEC, PLAYER_RADIUS } from './constants';
import type { AABB, Vec3 } from './types';

// What the shot was, measured at the trigger. Heights are feet above the floor
// (0 = standing on something). Optional on the wire: an older server sends none.
export type ShotFacts = {
  dist: number; // metres
  speed: number; // the shooter's ground speed, m/s
  air: number; // the shooter's height off the floor, m
  victimSpeed: number; // m/s
  victimAir: number; // m
  flick: number; // degrees the shooter's view turned just before the shot
};

// King of the Hill: the shot took somebody off the hill, or came from the one holding it.
export type HillKill = 'clear' | 'hold';

export type PlayKill = {
  t: number; // seconds
  killerId: string;
  victimId: string;
  headshot: boolean;
  shot?: ShotFacts;
  streakEnded?: number; // the victim's kills since their last death
  final?: boolean; // the shot that ended the match
  hill?: HillKill;
};

export type Play = { starId: string; kills: PlayKill[]; score: number; good: boolean };

// The longest run of kills one clip can hold, match-time seconds. (The quiet
// stretches between kills play faster when a run is longer than the clip.)
export const PLAY_MAX_SPAN_SEC = 12;
// Below this a play is ordinary: it is still shown, but shorter.
export const GOOD_PLAY = 2.4;
// Holding a hill, kills may lie this far apart and are still one stand.
const STAND_WINDOW_SEC = 6;
// …and clearing it this close to the end, for the side that then wins, decided the match.
export const LAST_CLEAR_SEC = 8;
// Off the ground for real: a hop over a kerb doesn't count.
export const MID_AIR_M = 1;
const GROUNDED_M = 0.12;
const AIR_MAX_M = 6;
export const FLICK_WINDOW_SEC = 0.3;

const ramp = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));

// ── One shot ─────────────────────────────────────────────────────────────────

// How far the feet are above whatever is under them (0 = standing).
export function heightAboveFloor(boxes: readonly AABB[], p: Vec3): number {
  const r = PLAYER_RADIUS * 0.8;
  let gap = AIR_MAX_M;
  for (const b of boxes) {
    if (p.x + r < b.min.x || p.x - r > b.max.x || p.z + r < b.min.z || p.z - r > b.max.z) continue;
    const d = p.y - b.max.y;
    if (d > -0.3 && d < gap) gap = Math.max(0, d);
  }
  return gap < GROUNDED_M ? 0 : gap;
}

// A short track of where someone was: `t` in seconds, oldest first.
export type TrackPoint = { t: number; x: number; y: number; z: number; yaw?: number };

// Ground speed over the last `window` seconds before `t`.
export function speedAt(track: readonly TrackPoint[], t: number, window = 0.14): number {
  let b = -1;
  for (let i = track.length - 1; i >= 0; i--) if (track[i].t <= t + 1e-3) { b = i; break; }
  if (b < 1) return 0;
  let a = b - 1;
  while (a > 0 && track[b].t - track[a].t < window) a--;
  const dt = track[b].t - track[a].t;
  if (dt < 1e-3) return 0;
  const v = Math.hypot(track[b].x - track[a].x, track[b].z - track[a].z) / dt;
  return v > 45 ? 0 : v; // a respawn, not a run
}

// Degrees the view turned toward the shot's direction in the last moments.
export function flickAt(track: readonly TrackPoint[], t: number, dir: { x: number; z: number }): number {
  let from: TrackPoint | null = null;
  for (const p of track) {
    if (p.yaw === undefined || p.t > t) continue;
    if (p.t >= t - FLICK_WINDOW_SEC) { from = p; break; }
  }
  if (!from || Math.hypot(dir.x, dir.z) < 0.05) return 0;
  let d = Math.atan2(-dir.x, -dir.z) - from.yaw!;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) * (180 / Math.PI);
}

// The part of a track since its last jump: after a noclip door (or a respawn)
// neither the distance nor the turn it gave you is something you did.
const BREAK_M = 4;
export function unbroken(track: readonly TrackPoint[]): readonly TrackPoint[] {
  for (let i = track.length - 1; i > 0; i--) {
    const [a, b] = [track[i - 1], track[i]];
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > BREAK_M) return track.slice(i);
  }
  return track;
}

export function shotFacts(o: {
  boxes: readonly AABB[];
  t: number;
  from: Vec3; // the shooter's feet
  at: Vec3; // the victim's feet, where they were hit
  shooter: readonly TrackPoint[];
  victim: readonly TrackPoint[];
}): ShotFacts {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const shooter = unbroken(o.shooter);
  const dx = o.at.x - o.from.x;
  const dz = o.at.z - o.from.z;
  return {
    dist: r1(Math.hypot(dx, o.at.y - o.from.y, dz)),
    speed: r1(speedAt(shooter, o.t)),
    air: r1(heightAboveFloor(o.boxes, o.from)),
    victimSpeed: r1(speedAt(unbroken(o.victim), o.t)),
    victimAir: r1(heightAboveFloor(o.boxes, o.at)),
    flick: Math.round(flickAt(shooter, o.t, { x: dx, z: dz })),
  };
}

// ── Scoring ──────────────────────────────────────────────────────────────────

export function killScore(k: PlayKill): number {
  let s = 1;
  if (k.headshot) s += 0.4;
  const f = k.shot;
  if (f) {
    s += 0.8 * ramp(f.dist, 18, 55);
    s += 0.7 * ramp(f.victimAir, 0.6, 2.5) * ramp(f.dist, 5, 14);
    s += 0.5 * ramp(f.air, 0.6, 2.5);
    s += 0.5 * ramp(f.victimSpeed, 7, 16) * ramp(f.dist, 5, 14);
    s += 0.4 * ramp(f.speed, 9, 18);
    s += 0.9 * ramp(f.flick, 35, 130);
  }
  if (k.streakEnded && k.streakEnded >= 5) s += k.streakEnded >= 10 ? 1 : 0.5;
  if (k.final) s += 0.6;
  if (k.hill) s += k.hill === 'clear' ? 0.5 : 0.35;
  return s;
}

// Extra for the count itself, on top of what each kill was worth.
const CHAIN_BONUS = [0, 0, 1, 2.8, 5.2, 8];
const chainBonus = (n: number) => (n < CHAIN_BONUS.length ? CHAIN_BONUS[n] : 8 + (n - 5) * 2.5);

export function playScore(kills: readonly PlayKill[]): number {
  let s = chainBonus(kills.length);
  for (let i = 0; i < kills.length; i++) {
    s += killScore(kills[i]);
    // Back to back beats spread out: the reload is 1.5 s, the window 3.5 s.
    if (i > 0) s += 0.6 * (1 - ramp(kills[i].t - kills[i - 1].t, 1.6, MULTIKILL_WINDOW_SEC));
  }
  return Math.round(s * 100) / 100;
}

// Every run of kills by one player, unbroken by their own death, that fits a clip.
export function allPlays(kills: readonly PlayKill[]): Play[] {
  const open = new Map<string, PlayKill[]>();
  const runs: PlayKill[][] = [];
  const close = (id: string) => {
    const r = open.get(id);
    if (r) runs.push(r);
    open.delete(id);
  };
  for (const k of [...kills].sort((a, b) => a.t - b.t)) {
    const run = open.get(k.killerId);
    const last = run?.[run.length - 1];
    if (last && k.t - last.t > (k.hill && last.hill ? STAND_WINDOW_SEC : MULTIKILL_WINDOW_SEC)) close(k.killerId);
    const cur = open.get(k.killerId);
    if (cur) cur.push(k);
    else open.set(k.killerId, [k]);
    close(k.victimId);
  }
  for (const id of [...open.keys()]) close(id);

  return runs.map((run) => {
    // Judged as a whole; a rampage too long for one clip shows its best stretch.
    const whole = playScore(run);
    let best: PlayKill[] = [run[run.length - 1]];
    let bestS = -1;
    for (let a = 0; a < run.length; a++) {
      for (let b = a; b < run.length && run[b].t - run[a].t <= PLAY_MAX_SPAN_SEC; b++) {
        const part = run.slice(a, b + 1);
        const s = playScore(part);
        if (s > bestS) {
          bestS = s;
          best = part;
        }
      }
    }
    return { starId: run[0].killerId, kills: best, score: whole, good: whole >= GOOD_PLAY };
  });
}

// The play of the match. The same kills give the same answer on every machine:
// a tie goes to the later play, then to the lower id. Never to the viewer.
export function pickPlay(kills: readonly PlayKill[]): Play | null {
  let best: Play | null = null;
  for (const p of allPlays(kills)) {
    if (!best) { best = p; continue; }
    const at = (x: Play) => x.kills[x.kills.length - 1].t;
    if (p.score > best.score || (p.score === best.score && (at(p) > at(best) || (at(p) === at(best) && p.starId < best.starId)))) best = p;
  }
  return best;
}

// Did this kill open the hill for the seconds that won the match?
export const decided = (k: PlayKill, won: boolean, end: number): boolean => won && k.hill === 'clear' && end - k.t < LAST_CLEAR_SEC;

// ── The server's running log of a match ──────────────────────────────────────

// What `vote-start` carries: the star, and the server times (ms) of their kills.
export type PlayPick = { starId: string; times: number[]; score: number };

export class PlayLog {
  private kills: PlayKill[] = [];
  private streaks = new Map<string, number>();

  // Logs a kill (`t` = server ms) and returns the streak it ended.
  add(killerId: string, victimId: string, headshot: boolean, t: number, shot?: ShotFacts, hill?: HillKill): number {
    const ended = this.streaks.get(victimId) ?? 0;
    this.streaks.delete(victimId);
    this.streaks.set(killerId, (this.streaks.get(killerId) ?? 0) + 1);
    this.kills.push({ t: t / 1000, killerId, victimId, headshot, shot, streakEnded: ended, hill });
    return ended;
  }

  get lastKillerId(): string | null {
    return this.kills.length ? this.kills[this.kills.length - 1].killerId : null;
  }

  // `endedByKill`: the last kill reached the limit (not the clock). `hill`: the
  // match was won on one, by these, at this time (server ms).
  pick(endedByKill: boolean, hill?: { won: (id: string) => boolean; at: number }): PlayPick | null {
    const list = this.kills.map((k, i) =>
      (hill ? decided(k, hill.won(k.killerId), hill.at / 1000) : endedByKill && i === this.kills.length - 1) ? { ...k, final: true } : k);
    const p = pickPlay(list);
    return p ? { starId: p.starId, times: p.kills.map((k) => Math.round(k.t * 1000)), score: p.score } : null;
  }

  reset() {
    this.kills.length = 0;
    this.streaks.clear();
  }
}
