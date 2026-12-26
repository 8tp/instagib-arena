// The course over the roofs of the Plaza, timed from positions (docs/hub.md). Rules
// only: hub.ts says where somebody is and at which tick of their own clock.
import { rayAabb } from '../src/game/collision';
import type { HubPlaces } from '../src/game/hub/places';
import type { HubRun } from '../src/game/hub/protocol';
import type { AABB, Vec3 } from '../src/game/types';

type Course = NonNullable<HubPlaces['course']>;
export type CourseRun = { at: number; tick: number | null; gate: number }; // gate: how many are behind them
export type Runner = { run: CourseRun | null; ready: boolean }; // ready: stands in the start box

const LONGEST_MS = 5 * 60_000;
const LATE_MS = 300; // how much a line may hold back before the server's clock counts instead
const TICK_MS = 1000 / 64;

const inside = (b: AABB, p: Vec3): boolean =>
  p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;
// Between two positions somebody may be through a thin gate and out again.
function through(b: AABB, from: Vec3, to: Vec3): boolean {
  if (inside(b, to)) return true;
  const hit = rayAabb(from, { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, b);
  return hit !== null && hit <= 1;
}

// Their own clock, which a slow line can't bend; and ours, should theirs run slow.
const timeOf = (run: CourseRun, tick: number | null, now: number): number =>
  Math.round(run.tick !== null && tick !== null ? Math.max((tick - run.tick) * TICK_MS, now - run.at - LATE_MS) : now - run.at);

export type CourseNews =
  | Extract<HubRun, { state: 'start' | 'gate' | 'off' }>
  | { type: 'hub-run'; state: 'finish'; ms: number; medal: 0 | 1 | 2 | 3 };

export function runOn(r: Runner, course: Course, from: Vec3, to: Vec3, tick: number | null, now: number): CourseNews | null {
  if (inside(course.start, to)) { // back at the start: from the top
    r.ready = true;
    const was = r.run;
    r.run = null;
    return was && was.gate > 0 ? { type: 'hub-run', state: 'off' } : null;
  }
  if (r.ready) {
    r.ready = false;
    r.run = { at: now, tick, gate: 0 };
    return { type: 'hub-run', state: 'start', at: now };
  }
  const run = r.run;
  if (!run) return null;
  const ms = timeOf(run, tick, now);
  if (ms > LONGEST_MS) return stopRun(r);
  if (run.gate < course.gates.length) {
    if (through(course.gates[run.gate], from, to)) {
      run.gate += 1;
      return { type: 'hub-run', state: 'gate', n: run.gate, of: course.gates.length, ms };
    }
    return through(course.finish, from, to) ? stopRun(r) : null; // left one out
  }
  if (!through(course.finish, from, to)) return null;
  r.run = null;
  const [bronze, silver, gold] = course.medals;
  return { type: 'hub-run', state: 'finish', ms, medal: ms <= gold ? 3 : ms <= silver ? 2 : ms <= bronze ? 1 : 0 };
}
export function stopRun(r: Runner): CourseNews | null {
  const was = r.run;
  r.run = null;
  r.ready = false;
  return was ? { type: 'hub-run', state: 'off' } : null;
}
export const contains = inside;
