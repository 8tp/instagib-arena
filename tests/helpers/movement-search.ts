// Can a player get from here to there, with only these moves? A beam search over
// the real Player: every sixteenth of a second it tries each direction with each
// button, keeps the most promising few hundred states and goes on. What it finds
// is a real way (the inputs are kept); what it does not find in that many tries
// is as good as impossible for a person.
import { TICK_DT as DT } from '../../src/game/constants';
import { Player } from '../../src/game/player';
import type { ArenaMap } from '../../src/game/arena-map-data';
import type { AABB, InputState, Vec3 } from '../../src/game/types';

export type Moves = { jump?: boolean; air?: boolean; dash?: boolean; wall?: boolean; boost?: boolean; steer?: boolean; boostEvery?: number };
export type Quest = {
  map: ArenaMap;
  area: AABB; // boxes outside it are left out, and so is a player who leaves it
  from: ({ pos: Vec3; yaw: number; speed: number } | Arrival)[];
  via?: AABB[]; // to be passed in order on the way
  to: AABB; // feet inside it, …
  land?: boolean; // … standing
  low: number; // lower than this is a fall
  moves: Moves;
  seconds: number;
  beam?: number;
  after?: number; // seconds to look on after the first arrival, for more of them
};
// Somebody who got there, cooldowns and speed as they are: the start of the next part.
export type Arrival = { player: Player; t: number; boosted?: number };
// What was pressed, a sixteenth of a second at a time.
export type Press = { yaw: number; act: string; boost?: { yaw: number; pitch: number } };
export type Way = { seconds: number; path: Vec3[]; speed: number; keys: string; presses: Press[]; ends: Arrival[] } | null;

const KEYS: InputState = {
  forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false,
  boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
};
const HOLD = 4; // ticks a choice lasts
const DIRS = 16;

type State = { p: Player; via: number; yaw: number; from: State | null; key: string; press: Press | null; score: number; t: number; boosted: number };

function copy(p: Player): Player {
  const q = new Player(p.pos);
  const events = q.events;
  Object.assign(q, p);
  const a = q as unknown as Record<string, unknown>;
  for (const k of ['pos', 'vel', 'dashDir', 'wallNormal', 'boostContact']) if (a[k]) a[k] = { ...(a[k] as Vec3) };
  a.events = events;
  return q;
}
const inside = (p: Vec3, b: AABB) => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y - 0.1 && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;
const off = (p: Vec3, b: AABB) =>
  Math.hypot(Math.max(b.min.x - p.x, 0, p.x - b.max.x), Math.max(b.min.y - p.y, 0, (p.y - b.max.y) * 0.3), Math.max(b.min.z - p.z, 0, p.z - b.max.z));

export function search(q: Quest): Way {
  const map = {
    ...q.map,
    boxes: q.map.boxes.filter((b) => b.max.x > q.area.min.x && b.min.x < q.area.max.x && b.max.y > q.area.min.y && b.min.y < q.area.max.y && b.max.z > q.area.min.z && b.min.z < q.area.max.z),
  } as ArenaMap;
  const goals = [...(q.via ?? []), q.to];
  const centre = (b: AABB) => ({ x: (b.min.x + b.max.x) / 2, y: b.min.y, z: (b.min.z + b.max.z) / 2 });
  const legs = goals.map((g, i) => (i ? Math.hypot(centre(g).x - centre(goals[i - 1]).x, centre(g).z - centre(goals[i - 1]).z) : 0));
  let first: Way = null;
  let stop = Infinity;
  let states: State[] = q.from.map((f) => {
    if ('player' in f) return { p: copy(f.player), via: 0, yaw: f.player.yaw, from: null, key: '', press: null, score: 0, t: f.t, boosted: f.boosted ?? -9 };
    const p = new Player(f.pos);
    p.holdToHop = false;
    p.yaw = f.yaw;
    p.onGround = true;
    p.vel = { x: -Math.sin(f.yaw) * f.speed, y: 0, z: -Math.cos(f.yaw) * f.speed };
    return { p, via: 0, yaw: f.yaw, from: null, key: '', press: null, score: 0, t: 0, boosted: -9 };
  });
  const rate = (s: State) => {
    let d = off(s.p.pos, goals[s.via]);
    for (let i = s.via + 1; i < goals.length; i++) d += legs[i];
    // Height is worth something while the goal is above, spare jumps a little.
    return d - Math.min(0, s.p.vel.y) * -0.05 - s.p.airJumpsLeft * 0.4 - Math.min(2, Math.max(0, s.p.pos.y - q.low) * 0.12) - Math.hypot(s.p.vel.x, s.p.vel.z) * 0.06 + (s.t - start) * 10;
  };
  const start = Math.min(...states.map((x) => x.t));
  const steps = Math.ceil(q.seconds / DT / HOLD);
  for (let n = 1; n <= steps && n <= stop; n++) {
    const next = new Map<string, State>();
    for (const s of states) {
      const dirs = q.moves.steer === false ? [s.yaw] : Array.from({ length: DIRS }, (_, i) => (i / DIRS) * Math.PI * 2 + (n % 2 ? Math.PI / DIRS : 0));
      const tries: { yaw: number; act: string; boost?: { yaw: number; pitch: number } }[] = [];
      for (const yaw of dirs) {
        tries.push({ yaw, act: '' });
        const w = s.p as unknown as { wallNormal: Vec3 | null; wallTimer: number };
        const atWall = !s.p.onGround && w.wallNormal !== null && w.wallTimer > 0;
        if (q.moves.jump && (s.p.onGround || s.p.dashTimer > 0 ? true : atWall ? q.moves.wall : q.moves.air && s.p.airJumpsLeft > 0)) tries.push({ yaw, act: 'J' });
        if (q.moves.dash && s.p.onGround && s.p.dashCooldown <= 0) tries.push({ yaw, act: 'D' });
        if (q.moves.boost && s.p.boostCooldown <= 0 && s.t - s.boosted >= (q.moves.boostEvery ?? 0)) {
          tries.push({ yaw, act: 'B', boost: { yaw, pitch: -1.3 } }, { yaw, act: 'B', boost: { yaw, pitch: -0.7 } });
          tries.push({ yaw, act: 'B', boost: { yaw: yaw + 2.2, pitch: 0 } }, { yaw, act: 'B', boost: { yaw: yaw - 2.2, pitch: 0 } }, { yaw, act: 'B', boost: { yaw: yaw + Math.PI, pitch: 0 } });
        }
      }
      for (const t of tries) {
        const p = copy(s.p);
        p.yaw = t.yaw;
        let via = s.via;
        let dead = false;
        for (let k = 0; k < HOLD && !dead; k++) {
          const w = p as unknown as { wallNormal: Vec3 | null };
          p.step({ ...KEYS, forward: true, jumpPressed: k === 0 && t.act === 'J', dashPressed: k === 0 && t.act === 'D', boostPressed: k === 0 && !!t.boost, boostAim: t.boost }, DT, map);
          void w;
          if (p.pos.y < q.low || !inside(p.pos, q.area)) dead = true;
          else if (inside(p.pos, goals[via]) && (via < goals.length - 1 || !q.land || p.onGround)) {
            via++;
            if (via === goals.length) {
              const path: Vec3[] = [];
              let keys = t.act || '.';
              const presses: Press[] = [t];
              for (let c: State | null = s; c; c = c.from) {
                path.unshift({ ...c.p.pos });
                keys = (c.key || '.') + keys;
                if (c.press) presses.unshift(c.press);
              }
              path.push({ ...p.pos });
              const arrived = s.t + (k + 1) * DT;
              if (!first) {
                first = { seconds: arrived, path, speed: Math.hypot(p.vel.x, p.vel.z), keys, presses, ends: [] };
                stop = n + Math.round((q.after ?? 0) / DT / HOLD);
              }
              if (q.after === undefined) return first;
              if (first.ends.length < 400) first.ends.push({ player: p, t: arrived, boosted: t.boost ? s.t : s.boosted });
              dead = true;
            }
          }
        }
        if (dead) continue;
        const st: State = { p, via, yaw: t.yaw, from: s, key: t.act, press: t, score: 0, t: s.t + HOLD * DT, boosted: t.boost ? s.t : s.boosted };
        st.score = rate(st);
        const v = p.vel;
        const cell = [via, Math.round(p.pos.x / 0.8), Math.round(p.pos.y / 0.8), Math.round(p.pos.z / 0.8), Math.round(v.x / 3.5), Math.round(v.y / 5), Math.round(v.z / 3.5), p.airJumpsLeft, Math.ceil(p.dashCooldown * 2), Math.ceil(Math.max(0, (q.moves.boostEvery ?? 0) - s.t + st.boosted) * 3)].join();
        const old = next.get(cell);
        if (!old || st.score < old.score) next.set(cell, st);
      }
    }
    states = [...next.values()].sort((a, b) => a.score - b.score).slice(0, q.beam ?? 260);
    if (!states.length) break;
  }
  return first;
}
