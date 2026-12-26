// King of the Hill without a screen: the real rules, the real bots and the real
// spawn rule, whole matches as fast as the machine goes. This is how the hills in
// src/game/hill/hills.ts were chosen.
//
//   npx tsx scripts/hill-sim.ts --map causeway [--n 5] [--seeds 1,2,3] [--secs 300]
//     [--level 0.25] [--limit 0] [--only a,b] [--try id,x,y,z,w,d] [--ffa] [--json out.json]
//
// --ffa: the same people play free-for-all instead, to compare how much they fight.
//
// Per hill: hold = seconds somebody keeps it in one go; alone / contested / empty
// = shares of its time; at it = kills of somebody standing on it, a minute;
// first = seconds until somebody is on it after it opened; walk = seconds from a
// spawn to standing on it; top = the share of its points that went to the one who
// got the most there (the lower, the more it changes hands).
import { writeFileSync } from 'node:fs';
import { mapById } from '../src/game/arena-map-data';
import { BotBrain, type BotShot, type BotTarget } from '../src/game/bot-brain';
import { navFor } from '../src/game/bot-nav';
import { rayAabb } from '../src/game/collision';
import { BOT_HEIGHT, BOT_RADIUS, TICK_DT } from '../src/game/constants';
import { hillGoal } from '../src/game/hill/bots';
import { hillsOf, onHill, type Hill } from '../src/game/hill/hills';
import { HillRules, TEAMS_FROM } from '../src/game/hill/rules';
import { hillSpawns } from '../src/game/hill/spawning';
import { chooseSpawn, SPAWN_DEATH_MS, SPAWN_RECENT_MS, type SpawnMark } from '../src/game/spawns';
import type { Vec3 } from '../src/game/types';
import { mediumAt } from '../src/game/water/pool';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const mapId = opt('map', 'causeway');
const N = Number(opt('n', '5'));
const SECS = Number(opt('secs', '300'));
const LEVEL = Number(opt('level', '0.25'));
const LIMIT = Number(opt('limit', '0'));
const seeds = opt('seeds', '1,2,3').split(',').map(Number);
const only = opt('only', '').split(',').filter(Boolean);
const json = opt('json', '');
const FFA = args.includes('--ffa');
const KILLCAM = 2.4; // s down, as on the server
const GUARD = 1.5; // s nobody can shoot you, or until you move

const map = mapById(mapId);
navFor(map);
// Places that are not hills yet: --try "id,x,y,z,w,d;…"
const tried = opt('try', '').split(';').filter(Boolean).map((t): Hill => {
  const [id, ...n] = t.split(',');
  const [x, y, z, w, d] = n.map(Number);
  return { id, x, y, z, w, d };
});
const hills = [...hillsOf(mapId).filter((h) => !only.length || only.includes(h.id)), ...tried];

function seedRandom(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Tally = { secs: number; alone: number; contested: number; holds: number[]; kills: number; killsBy: number; first: number[]; walks: number[]; shares: number[]; turns: number; points: number };
const per: Tally[] = hills.map(() => ({ secs: 0, alone: 0, contested: 0, holds: [], kills: 0, killsBy: 0, first: [], walks: [], shares: [], turns: 0, points: 0 }));
type Fighter = { id: string; side: string; brain: BotBrain; upAt: number; at: Vec3; guard: number; spawnedAt: number; walked: boolean; points: number; kills: number; deaths: number };
const matches: { secs: number; scores: number[]; kills: number; reach: number[] }[] = []; // reach[n]: the second the leader got to n
let sight = 0;
let spawnsN = 0;

function play(seed: number) {
  seedRandom(seed);
  const teams = N >= TEAMS_FROM;
  const rules = new HillRules(hills, 0);
  const recent: SpawnMark[] = [];
  const deaths: SpawnMark[] = [];
  const all: Fighter[] = [];
  let now = 0;
  const pick = (me: Fighter | null): Vec3 => {
    const live = <T extends SpawnMark>(l: T[], ms: number) => l.splice(0, l.length, ...l.filter((m) => now - m.t < ms));
    live(recent, SPAWN_RECENT_MS);
    live(deaths, SPAWN_DEATH_MS);
    const foes = all.filter((f) => f !== me && f.upAt <= now && f.side !== me?.side);
    const i = chooseSpawn({
      map, now, recent, deaths,
      threats: foes.map((f) => ({ pos: f.brain.pos, yaw: f.brain.yaw + Math.PI })),
      bodies: all.filter((f) => f !== me).map((f) => f.brain.pos),
      place: FFA ? undefined : hillSpawns(map, rules.hill, rules.showsNext ? rules.hills[rules.next] : null),
    });
    const s = map.spawns[i];
    recent.push({ x: s.x, z: s.z, t: now });
    spawnsN += 1;
    if (hillSpawns(map, rules.hill, null)(i).shut) sight += 1;
    return { x: s.x + Math.random() - 0.5, y: s.y, z: s.z + Math.random() - 0.5 };
  };
  for (let i = 0; i < N; i++) {
    const f = { id: `p${i}`, side: teams ? String(i % 2) : `p${i}`, upAt: 0, at: { x: 0, y: 0, z: 0 }, guard: GUARD * 1000, spawnedAt: 0, walked: false, points: 0, kills: 0, deaths: 0 } as Fighter;
    f.brain = new BotBrain(f.id, map.spawn, LEVEL + ((i % 3) - 1) * 0.12);
    f.at = pick(f);
    if (teams) f.brain.team = i % 2;
    f.brain.respawn(f.at, map);
    all.push(f);
  }
  let opened = 0;
  let first = false;
  let got = new Map<string, number>();
  let kills = 0;
  const reach: number[] = [0];
  const closeTurn = (at: number) => {
    const sum = [...got.values()].reduce((a, b) => a + b, 0);
    if (sum >= 8) per[at].shares.push(Math.max(...got.values()) / sum);
    got = new Map();
  };
  const score = (side: string) => all.filter((f) => f.side === side).reduce((s, f) => s + f.points, 0);
  const sides = [...new Set(all.map((f) => f.side))];
  while (now < SECS * 1000) {
    now += TICK_DT * 1000;
    const before = rules.at;
    const heldBefore = rules.held;
    for (const f of all) {
      if (f.upAt && now >= f.upAt) {
        f.at = pick(f);
        f.brain.respawn(f.at, map);
        f.upAt = 0;
        f.guard = now + GUARD * 1000;
        f.spawnedAt = now;
        f.walked = false;
      }
    }
    const up = all.filter((f) => !f.upAt);
    const events = rules.step(now, TICK_DT * 1000, up.map((f) => ({ id: f.id, side: f.side, pos: f.brain.pos })));
    for (const e of events) {
      if (e.kind === 'moved') {
        if (heldBefore) per[before].holds.push(heldBefore);
        closeTurn(before);
        per[rules.at].turns += 1;
        opened = now;
        first = false;
        for (const f of all) f.walked = true;
      } else if (e.kind === 'point') {
        all.find((f) => f.id === e.id)!.points += 1;
        per[rules.at].points += 1;
        got.set(e.side, (got.get(e.side) ?? 0) + 1);
        while (reach.length <= score(e.side)) reach.push(Math.round(now / 1000));
      }
      if ((e.kind === 'lost' || e.kind === 'taken' || e.kind === 'contested') && heldBefore > rules.held) per[before].holds.push(heldBefore);
    }
    const t = per[rules.at];
    t.secs += TICK_DT;
    if (rules.contested) t.contested += TICK_DT;
    else if (rules.holder) t.alone += TICK_DT;
    if (!first && rules.on.length) {
      first = true;
      t.first.push((now - opened) / 1000);
    }
    for (const id of rules.on) {
      const f = all.find((q) => q.id === id)!;
      if (!f.walked) t.walks.push((now - f.spawnedAt) / 1000);
      f.walked = true;
    }
    if (LIMIT && sides.some((s) => score(s) >= LIMIT)) break;

    const targets: BotTarget[] = up.map((f) => ({ id: f.id, pos: f.brain.pos, team: f.brain.team, invuln: f.guard > now }));
    const medium = mediumAt(map, now);
    const shots: [Fighter, BotShot][] = [];
    for (const f of up) {
      f.brain.medium = medium;
      f.brain.objective = FFA ? null : hillGoal(rules, now, { id: f.id, side: f.side, pos: f.brain.pos });
      const shot = f.brain.step(TICK_DT, map, targets);
      if (shot) shots.push([f, shot]);
      const p = f.brain.pos;
      if (shot || Math.hypot(p.x - f.at.x, p.z - f.at.z) > 0.1) f.guard = 0;
      if (!(p.y > -3)) f.brain.respawn(pick(f), map);
    }
    for (const [f, shot] of shots) {
      if (f.upAt) continue;
      let best = 200;
      for (const b of map.boxes) {
        const d = rayAabb(shot.origin, shot.dir, b);
        if (d !== null && d > 0 && d < best) best = d;
      }
      let hit: Fighter | null = null;
      for (const o of up) {
        if (o === f || o.upAt || o.guard > now || o.side === f.side) continue;
        const p = o.brain.pos;
        const d = rayAabb(shot.origin, shot.dir, { min: { x: p.x - BOT_RADIUS, y: p.y, z: p.z - BOT_RADIUS }, max: { x: p.x + BOT_RADIUS, y: p.y + BOT_HEIGHT, z: p.z + BOT_RADIUS } });
        if (d !== null && d > 0 && d < best) {
          best = d;
          hit = o;
        }
      }
      const end = { x: shot.origin.x + shot.dir.x * best, y: shot.origin.y + shot.dir.y * best, z: shot.origin.z + shot.dir.z * best };
      for (const o of up) if (!o.upAt) o.brain.hearShot(shot.origin, end, f.id, f.brain.team);
      if (!hit) continue;
      kills += 1;
      f.kills += 1;
      hit.deaths += 1;
      if (onHill(rules.hill, hit.brain.pos)) t.kills += 1;
      if (onHill(rules.hill, f.brain.pos)) t.killsBy += 1;
      deaths.push({ x: hit.brain.pos.x, z: hit.brain.pos.z, t: now });
      hit.upAt = now + KILLCAM * 1000;
    }
  }
  closeTurn(rules.at);
  matches.push({ secs: now / 1000, scores: sides.map(score).sort((a, b) => b - a), kills, reach });
}

for (const seed of seeds) play(seed);
const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
const mid = (l: number[], q = 0.5) => [...l].sort((a, b) => a - b)[Math.floor(l.length * q)] ?? NaN;
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '-');
const pc = (n: number) => (Number.isFinite(n) ? `${Math.round(n * 100)}%` : '-');
console.log(`${mapId} n=${N} level=${LEVEL} ${seeds.length}×${SECS}s  spawns in sight ${pc(sight / spawnsN)}  match ${f1(mean(matches.map((m) => m.secs)))}s  kills/min ${f1(mean(matches.map((m) => m.kills / (m.secs / 60))))}  scores ${matches.slice(0, 6).map((m) => m.scores.slice(0, 5).join('-')).join(' ')}`);
console.log(`${'hill'.padEnd(16)}turns  hold  best   alone cont. empty  at it  by it   first  walk   top  pts/min`);
per.forEach((t, i) => {
  if (!t.secs) return;
  console.log(
    `${hills[i].id.padEnd(16)}${String(t.turns).padStart(4)} ${f1(mean(t.holds)).padStart(6)} ${f1(mid(t.holds, 0.9)).padStart(5)}  ${pc(t.alone / t.secs).padStart(5)} ${pc(t.contested / t.secs).padStart(5)} ${pc(1 - (t.alone + t.contested) / t.secs).padStart(5)}` +
      ` ${f1(t.kills / (t.secs / 60)).padStart(6)} ${f1(t.killsBy / (t.secs / 60)).padStart(6)}  ${f1(mid(t.first)).padStart(6)} ${f1(mid(t.walks)).padStart(5)} ${pc(mean(t.shares)).padStart(5)} ${f1(t.points / (t.secs / 60)).padStart(6)}`,
  );
});
if (json) writeFileSync(json, JSON.stringify({ mapId, N, LEVEL, hills, per, matches, sight: sight / spawnsN }));
