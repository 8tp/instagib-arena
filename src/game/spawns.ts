// Where to put a player, and which way they face. One rule for the server, for
// solo play and for the bots. THREE-free.
//
// A spawn nobody can see beats one an enemy can; a spawn away from a fresh
// kill beats one beside it; and only when every spawn is watched does the
// least bad one win. Among equals: a sensible distance (past 30 m, further is
// no better, so the far corners don't take every respawn), not the spot just
// used, and a bit of chance so it can't be read.

import type { ArenaMap } from './arena-map-data';
import { random } from './chance';
import * as Math from './sim-math';
import { rayAabb } from './collision';
import { PLAYER_HEIGHT } from './constants';
import type { Vec3 } from './types';

const EYE = 1.6;
const FAR = 30; // m: far enough
const AIM_RANGE = 50; // m: a watcher's crosshair matters this close
const AIM_DOT = 0.55; // cos(~57°)
const AIM_COST = 34;
export const SPAWN_RECENT_MS = 5_000;
const RECENT_RADIUS = 6;
const RECENT_COST = 16;
const SEPARATION = 6; // never on top of a body
export const SPAWN_DEATH_MS = 4_000;
const DEATH_RADIUS = 9;

export type SpawnThreat = { pos: Vec3; yaw: number | null }; // yaw null = where they look is unknown / doesn't matter
export type SpawnMark = { x: number; z: number; t: number };
export type SpawnAsk = {
  map: ArenaMap;
  threats: readonly SpawnThreat[]; // live enemies
  bodies?: readonly { x: number; z: number }[]; // anyone standing (or about to appear) somewhere
  recent?: readonly SpawnMark[]; // spawns handed out lately
  deaths?: readonly SpawnMark[]; // where people just died
  now?: number;
  place?: (i: number) => { shut: boolean; cost: number }; // what a mode says about a spawn (hill/spawning.ts)
};

// Nothing solid between two points.
export function sightClear(map: ArenaMap, a: Vec3, b: Vec3): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return true;
  const dir = { x: dx / len, y: dy / len, z: dz / len };
  // Most boxes are nowhere near the line: a look at the room it takes up is enough.
  const x0 = Math.min(a.x, b.x) - 1e-6, x1 = Math.max(a.x, b.x) + 1e-6;
  const y0 = Math.min(a.y, b.y) - 1e-6, y1 = Math.max(a.y, b.y) + 1e-6;
  const z0 = Math.min(a.z, b.z) - 1e-6, z1 = Math.max(a.z, b.z) + 1e-6;
  for (const box of map.boxes) {
    const { min, max } = box;
    if (min.x > x1 || max.x < x0 || min.z > z1 || max.z < z0 || min.y > y1 || max.y < y0) continue;
    const t = rayAabb(a, dir, box);
    if (t !== null && t > 0 && t < len) return false;
  }
  return true;
}

// Could someone standing at `from` see any of a body standing at `at`?
export function canSee(map: ArenaMap, from: Vec3, at: Vec3): boolean {
  const eye = { x: from.x, y: from.y + EYE, z: from.z };
  return (
    sightClear(map, eye, { x: at.x, y: at.y + PLAYER_HEIGHT - 0.1, z: at.z }) ||
    sightClear(map, eye, { x: at.x, y: at.y + 1, z: at.z })
  );
}

// Tiers, best first: clear · near a fresh death · seen by an enemy · taken. A
// spawn the mode has shut comes after every one it has not, unless that is taken.
export const SPAWN_SEEN = 2;
const SHUT = 2.5;

export function rankSpawn(ask: SpawnAsk, s: Vec3): { tier: number; score: number } {
  const { map, threats } = ask;
  const now = ask.now ?? 0;
  const taken = (ask.bodies ?? []).some((b) => Math.hypot(s.x - b.x, s.z - b.z) < SEPARATION);
  let nearest = Infinity;
  let aim = 0;
  let seen = false;
  for (const t of threats) {
    const dx = s.x - t.pos.x;
    const dz = s.z - t.pos.z;
    const d = Math.hypot(dx, dz);
    nearest = Math.min(nearest, d);
    let cost = 0; // what being seen by this one would add
    if (t.yaw !== null && d >= 0.01 && d < AIM_RANGE) {
      const dot = (-Math.sin(t.yaw) * dx - Math.cos(t.yaw) * dz) / d;
      if (dot > AIM_DOT) cost = AIM_COST * ((dot - AIM_DOT) / (1 - AIM_DOT)) * (1 - 0.5 * (d / AIM_RANGE));
    }
    // The look through the whole map is the dear part: only if the answer still changes something.
    if ((seen || taken) && cost <= aim) continue;
    if (!canSee(map, t.pos, s)) continue;
    seen = true;
    aim = Math.max(aim, cost);
  }
  let used = 0;
  for (const r of ask.recent ?? []) {
    const age = now - r.t;
    if (age < SPAWN_RECENT_MS && Math.hypot(s.x - r.x, s.z - r.z) < RECENT_RADIUS) used = Math.max(used, RECENT_COST * (1 - age / SPAWN_RECENT_MS));
  }
  const killed = (ask.deaths ?? []).some((r) => now - r.t < SPAWN_DEATH_MS && Math.hypot(s.x - r.x, s.z - r.z) < DEATH_RADIUS);
  return { tier: taken ? 3 : seen ? SPAWN_SEEN : killed ? 1 : 0, score: Math.min(nearest, FAR) - aim - used };
}

// The spawn to use, as an index into map.spawns (−1: the map has none).
export function chooseSpawn(ask: SpawnAsk): number {
  const ranked = ask.map.spawns.map((s, i) => {
    const r = rankSpawn(ask, s);
    const mode = ask.place?.(i);
    return mode ? { i, tier: mode.shut ? Math.max(SHUT, r.tier) : r.tier, score: r.score - mode.cost } : { i, ...r };
  });
  if (!ranked.length) return -1;
  const tier = Math.min(...ranked.map((r) => r.tier));
  const pool = ranked.filter((r) => r.tier === tier);
  const best = Math.max(...pool.map((r) => r.score));
  const near = pool.filter((r) => r.score >= best - 4);
  return near[Math.floor(random() * near.length)].i;
}

// ── facing ──────────────────────────────────────────────────────────────────
// Look down the longest open view, not at a wall: for each direction the mean
// of a fan of rays (±0.5 rad), with a slight pull toward the middle.
// Worked out once per spawn, when first asked for: in the middle of play, so
// the boxes come nearest first and a ray stops at the first one that is
// farther than what it has already hit.
const yaws = new WeakMap<ArenaMap, (number | undefined)[]>();
const FAN = [-0.5, -0.33, -0.17, 0, 0.17, 0.33, 0.5];

function bestYaw(map: ArenaMap, s: Vec3): number {
  const eye = { x: s.x, y: s.y + EYE, z: s.z };
  const level = map.boxes
    .filter((b) => b.min.y < eye.y && b.max.y > eye.y) // the rays run flat
    .map((box) => {
      const dx = Math.max(box.min.x - eye.x, 0, eye.x - box.max.x);
      const dz = Math.max(box.min.z - eye.z, 0, eye.z - box.max.z);
      return { box, near: Math.hypot(dx, dz) - 1e-6 }; // no ray reaches it sooner
    })
    .sort((a, b) => a.near - b.near);
  const cast = (yaw: number) => {
    const dir = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
    let far = 60;
    for (const { box, near } of level) {
      if (near >= far) break;
      const t = rayAabb(eye, dir, box);
      if (t !== null && t > 0 && t < far) far = t;
    }
    return far;
  };
  const cx = (map.bounds.min.x + map.bounds.max.x) / 2 - s.x;
  const cz = (map.bounds.min.z + map.bounds.max.z) / 2 - s.z;
  const cl = Math.hypot(cx, cz) || 1;
  let best = 0;
  let bestScore = -Infinity;
  for (let k = 0; k < 64; k++) {
    const yaw = (k / 64) * Math.PI * 2;
    let sum = 0;
    let least = Infinity;
    for (const f of FAN) {
      const d = cast(yaw + f);
      sum += d;
      if (Math.abs(f) < 0.2) least = Math.min(least, d);
    }
    const mid = (-Math.sin(yaw) * cx - Math.cos(yaw) * cz) / cl;
    const score = sum / FAN.length + mid * 5 + Math.min(least, 10) * 2;
    if (score > bestScore) {
      bestScore = score;
      best = yaw;
    }
  }
  return best > Math.PI ? best - Math.PI * 2 : best;
}

// Which way a player spawned at (or within a step of) a spawn should look.
export function spawnYaw(map: ArenaMap, at: Vec3): number {
  const show = map.hub?.look;
  if (show) return Math.atan2(at.x - show.x, at.z - show.z);
  let list = yaws.get(map);
  if (!list) yaws.set(map, (list = []));
  let best = -1;
  let bestD = 4;
  map.spawns.forEach((s, i) => {
    const d = Math.hypot(s.x - at.x, s.z - at.z) + Math.abs(s.y - at.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best >= 0 ? (list[best] ??= bestYaw(map, map.spawns[best])) : bestYaw(map, at);
}

// All of them, one by one: in the countdown, so nobody's respawn waits for its own.
export function* spawnYaws(map: ArenaMap): Generator<void> {
  for (const s of map.spawns) yield void spawnYaw(map, s);
}

// ── solo play ───────────────────────────────────────────────────────────────
// The browser plays one offline match at a time, so its memory (where people
// just died, which spawns were just used) sits here. The server keeps its own
// per room.
let soloPlace: ((map: ArenaMap) => SpawnAsk['place']) | null = null;
// What the mode has against some spawns (King of the Hill); null: nothing.
export const setSoloPlace = (place: typeof soloPlace): void => { soloPlace = place; };

let solo: { map: ArenaMap; recent: SpawnMark[]; deaths: SpawnMark[] } | null = null;

function soloMemory(map: ArenaMap, now: number) {
  if (solo?.map !== map) solo = { map, recent: [], deaths: [] };
  solo.recent = solo.recent.filter((r) => now - r.t < SPAWN_RECENT_MS);
  solo.deaths = solo.deaths.filter((r) => now - r.t < SPAWN_DEATH_MS);
  return solo;
}

export function noteSoloDeath(map: ArenaMap, at: Vec3) {
  const now = performance.now();
  soloMemory(map, now).deaths.push({ x: at.x, z: at.z, t: now });
}

export function soloSpawn(map: ArenaMap, threats: readonly SpawnThreat[], bodies: readonly Vec3[] = threats.map((t) => t.pos)): Vec3 & { yaw: number } {
  const now = performance.now();
  const memory = soloMemory(map, now);
  const s = map.spawns[chooseSpawn({ map, threats, bodies, recent: memory.recent, deaths: memory.deaths, now, place: soloPlace?.(map) })] ?? map.spawn;
  memory.recent.push({ x: s.x, z: s.z, t: now });
  return { x: s.x, y: s.y, z: s.z, yaw: spawnYaw(map, s) };
}
