// The killcam: one live shot from your eyes to whoever got you (replay-chase.ts), how long it
// stays (replay-clock.ts), and the shield that waits with it on the server.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { KILLCAM_DURATION_SEC } from '../src/game/constants';
import { EMOTES } from '../src/game/cosmetics';
import { EMOTE_KINDS, emoteClip } from '../src/game/emotes';
import { BotBrain, GLOAT_SEC } from '../src/game/bot-brain';
import { MAPS } from '../src/game/arena-map-data';
import { clearLine } from '../src/game/replay-camera';
import { KillerCam, THERE_SEC, type Quarry } from '../src/game/replay-chase';
import { EMOTE_SEC, killcamClock, mayGloat, newPress, runKillcam, tauntSec, waysHeld } from '../src/game/replay-clock';
import type { AABB, InputState, Vec3 } from '../src/game/types';
import { createRoom, pause, player, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const plain = ({ x, y, z }: Vec3): Vec3 => ({ x, y, z });
const inside = (boxes: readonly AABB[], p: Vec3) => boxes.some((b) => p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z);

// ── How long it stays ───────────────────────────────────────────────────────

test('it takes its time, and up to 1.2 s more while they taunt, at any frame rate', () => {
  const lasts = (hz: number, from: number, to: number) => {
    const c = killcamClock();
    let t = 0;
    while (c.left > 0) { runKillcam(c, 1 / hz, t >= from && t < to); t += 1 / hz; }
    return t;
  };
  for (const hz of [30, 64, 144]) {
    const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 2.5 / hz, `${got} instead of ${want} at ${hz} Hz`);
    near(lasts(hz, 9, 9), KILLCAM_DURATION_SEC);
    near(lasts(hz, 0.3, 1.9), KILLCAM_DURATION_SEC); // over in time: nothing to wait for
    near(lasts(hz, 0.6, 2.95), KILLCAM_DURATION_SEC + 0.8);
    near(lasts(hz, 1, 9), KILLCAM_DURATION_SEC + 1.2);
  }
});

test('the server knows how long every taunt is', () => {
  for (const kind of EMOTE_KINDS) assert.ok(Math.abs(EMOTE_SEC[kind] - emoteClip(kind).duration) < 1e-6, `${kind}: ${EMOTE_SEC[kind]} instead of ${emoteClip(kind).duration}`);
  assert.equal(Object.keys(EMOTE_SEC).length, EMOTE_KINDS.length);
  for (const e of EMOTES) assert.ok(tauntSec(e.id) >= 2);
  assert.equal(tauntSec(undefined), tauntSec('emote.cheer'));
});

test('only a new press ends it: not a key or a stick held since before', () => {
  const none: InputState = {
    forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false,
    fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
  };
  const after = (was: Partial<InputState>, now: Partial<InputState>) => newPress({ ...none, ...now }, waysHeld({ ...none, ...was }));
  assert.equal(after({}, {}), false);
  assert.equal(after({ forward: true, fire: true, jump: true }, { forward: true, fire: true, jump: true }), false);
  assert.equal(after({ moveY: 1 }, { moveX: 0.8, moveY: 0.4 }), false); // the stick only turned
  assert.equal(after({ forward: true }, {}), false); // let go
  assert.equal(after({}, { zoom: true, scoreboard: true, chatPressed: true, yawDelta: 1, moveX: 0.1 }), false);
  for (const press of [{ forward: true }, { left: true }, { moveX: -0.9 }, { jumpPressed: true }, { dashPressed: true }, { firePressed: true }, { boostPressed: true }]) assert.equal(after({}, press), true, JSON.stringify(press));
  assert.equal(after({ forward: true }, { forward: true, left: true }), true);
});

// ── The camera ──────────────────────────────────────────────────────────────

const HZ = 60;
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

// Real bots are the killers: they run, jump and turn as in a match.
test('it never cuts, never stands in a wall and has them in view, on any map', () => {
  const random = Math.random;
  Math.random = rnd;
  try {
    for (const { id, map } of MAPS.slice(0, 9)) {
      let deaths = 0, frames = 0, blind = 0;
      for (let tries = 0; deaths < 6 && tries < 600; tries++) {
        const [a, b] = [0, 0].map(() => plain(map.spawns[Math.floor(rnd() * map.spawns.length)]));
        const bot = new BotBrain('k', a, 0.6);
        bot.respawn(a, map);
        for (let i = 0; i < 64 * (0.5 + rnd() * 2); i++) bot.step(1 / 64, map, []);
        const from = { ...bot.pos, y: bot.pos.y + 1.6 }, eye = { ...b, y: b.y + 1.6 };
        if (dist(from, eye) < 4 || !clearLine(map.boxes, from, eye)) continue;
        deaths++;
        const cam = new KillerCam(map.boxes, { eye, yaw: rnd() * 6.28, pitch: 0, fov: 90, from, hit: eye }, false);
        let last: Vec3 | null = null, step = 0;
        const longest = Math.max(48, 4.2 * (dist(from, eye) + 2.5)) / HZ;
        for (let i = 0; i < KILLCAM_DURATION_SEC * HZ; i++) {
          bot.step(1 / HZ, map, []);
          cam.update(1 / HZ, { feet: bot.pos, yaw: bot.yaw + Math.PI, alive: true, taunting: false });
          assert.ok(!inside(map.boxes, cam.at), `${id}: in a wall at ${(i / HZ).toFixed(2)} s`);
          if (last) step = Math.max(step, dist(last, cam.at));
          last = { ...cam.at };
          if (i / HZ < THERE_SEC + 0.05 || cam.lost) continue;
          frames++;
          if (!clearLine(map.boxes, cam.at, { ...bot.pos, y: bot.pos.y + 1.1 })) blind++;
        }
        assert.ok(step < longest, `${id}: jumped ${step.toFixed(2)} m in one picture`);
      }
      assert.ok(deaths >= 4, `${id}: only ${deaths} deaths`);
      assert.ok(blind <= frames * 0.01, `${id}: out of sight in ${blind} of ${frames}`);
    }
  } finally { Math.random = random; }
});

const OPEN: AABB[] = [{ min: { x: -60, y: -1, z: -60 }, max: { x: 60, y: 0, z: 60 } }];
const EYE = { x: 0, y: 1.6, z: 0 };
const THEM = { x: 3, y: 1.6, z: -18 };
// They run off to the side at 6 m/s from the shot on.
const runner = (t: number): Quarry => ({ feet: { x: THEM.x + 6 * t, y: 0, z: THEM.z }, yaw: -Math.PI / 2, alive: true, taunting: false });
const shot = (hz: number, them: (t: number) => Quarry | null, calm = false, sec = KILLCAM_DURATION_SEC) => {
  const cam = new KillerCam(OPEN, { eye: EYE, yaw: 0.4, pitch: 0, fov: 90, from: THEM, hit: EYE }, calm);
  const seen: { t: number; at: Vec3; yaw: number; roll: number; fov: number }[] = [];
  for (let i = 0; i <= Math.round(sec * hz); i++) {
    cam.update(i ? 1 / hz : 0, them(i / hz));
    seen.push({ t: i / hz, at: { ...cam.at }, yaw: cam.yaw, roll: cam.roll, fov: cam.fov });
  }
  return seen;
};
const when = (s: ReturnType<typeof shot>, t: number) => s.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));

test('the same shot at 30, 60 and 144 pictures a second', () => {
  const [slow, mid, fast] = [30, 60, 144].map((hz) => shot(hz, runner));
  for (const t of [0.2, 0.5, 0.7, 1, 1.5, 2.4]) {
    for (const s of [slow, fast]) assert.ok(dist(when(s, t).at, when(mid, t).at) < 0.8, `${dist(when(s, t).at, when(mid, t).at).toFixed(2)} m apart at ${t} s`);
  }
});

test('it starts in your eyes, gets to them in time and stays close, upright', () => {
  const s = shot(HZ, runner);
  assert.ok(dist(s[0].at, EYE) < 0.01);
  for (const p of s.filter((q) => q.t > THERE_SEC + 0.02)) {
    const d = dist(p.at, { ...runner(p.t).feet, y: 1.1 });
    assert.ok(d > 1.5 && d < 4.5, `${d.toFixed(1)} m from them at ${p.t.toFixed(2)} s`);
    assert.ok(Math.abs(p.roll) < 0.01);
  }
});

test('somebody who runs on behind their corner is met at chest height, never run through', () => {
  // Where you stood, where they shot from, and how they ran on for half a second (m/s).
  const runs = [[3, 0, -13.4, 6, -6], [3, -0.4, -14.4, 6, -3], [0, 0.2, -14.4, 0, 3]];
  for (const side of [1, -1]) for (const [ex, fx, fz, vx, vz] of runs) {
    // A wall that ends beside the line they shot along.
    const wall: AABB = { min: { x: side > 0 ? 0.5 : -20, y: 0, z: -12.4 }, max: { x: side > 0 ? 20 : -0.5, y: 5, z: -11.6 } };
    const [eye, from] = [{ x: side * ex, y: 1.6, z: 0 }, { x: side * fx, y: 1.6, z: fz }];
    assert.ok(clearLine([wall], from, eye), 'they had a line on you');
    const them = (t: number): Quarry => ({ feet: { x: from.x + side * vx * Math.min(t, 0.5), y: 0, z: fz + vz * Math.min(t, 0.5) }, yaw: 0, alive: true, taunting: t > 0.5 });
    const cam = new KillerCam([...OPEN, wall], { eye, yaw: 0.2, pitch: 0, fov: 90, from, hit: eye }, false);
    for (let i = 0; i <= 1.5 * HZ; i++) {
      const [t, q] = [i / HZ, them(i / HZ)];
      cam.update(i ? 1 / HZ : 0, q);
      const flat = Math.hypot(cam.at.x - q.feet.x, cam.at.z - q.feet.z);
      const what = `${[ex, fx, fz, vx, vz]}, wall ${side > 0 ? 'right' : 'left'}, ${t.toFixed(2)} s`;
      assert.ok(Math.hypot(flat, cam.at.y - 1.1) > 1.4, `${what}: ${flat.toFixed(2)} m from them`);
      if (flat < 2.2) assert.ok(cam.at.y > 1.15, `${what}: ${cam.at.y.toFixed(2)} m above the floor`);
    }
    assert.ok(clearLine([wall], cam.at, { ...them(1.5).feet, y: 1.1 }), 'out of sight');
  }
});

test('it holds where they were when they die or leave', () => {
  for (const gone of [(t: number) => ({ ...runner(1.4), alive: t < 1.4 }), () => null]) {
    const s = shot(HZ, (t) => (t < 1.4 ? runner(t) : gone(t)));
    const [early, late] = [when(s, 2.1), when(s, 2.4)];
    assert.ok(dist(early.at, late.at) < 0.25, `still moving: ${dist(early.at, late.at).toFixed(2)} m`);
    assert.ok(dist(late.at, { ...runner(1.4).feet, y: 1.1 }) < 5);
  }
});

test('reduced effects: no knock, no throw, no tilt, and the same way slower', () => {
  const s = shot(HZ, runner, true);
  for (const p of s) assert.equal(p.roll, 0);
  assert.ok(dist(when(s, 0.3).at, EYE) < 0.05, 'thrown out of the head');
  assert.ok(dist(when(s, 0.9).at, { ...runner(0.9).feet, y: 1.1 }) > dist(when(shot(HZ, runner), 0.9).at, { ...runner(0.9).feet, y: 1.1 }));
  assert.ok(dist(when(s, 1.5).at, { ...runner(1.5).feet, y: 1.1 }) < 5);
});

// ── Bots ────────────────────────────────────────────────────────────────────

test('a bot taunts now and then after a kill, only where nobody else sees it', () => {
  const wall: AABB[] = [...OPEN, { min: { x: 4, y: 0, z: -60 }, max: { x: 5, y: 9, z: 60 } }];
  const me = { x: 0, y: 0, z: 0 }, other = { x: 12, y: 0, z: 0 };
  assert.equal(mayGloat(OPEN, me, [], 0.1), true);
  assert.equal(mayGloat(OPEN, me, [], 0.3), false);
  assert.equal(mayGloat(OPEN, me, [other], 0.1), false);
  assert.equal(mayGloat(wall, me, [other], 0.1), true);
});

test('it stands still for it, says so once, and stops as soon as somebody is there', () => {
  const map = MAPS.find((m) => m.id === 'reactor')!.map;
  const at = plain(map.spawns[0]);
  const bot = new BotBrain('b', at, 0.5);
  bot.respawn(at, map);
  for (let i = 0; i < 128; i++) bot.step(1 / 64, map, []);
  bot.gloat();
  let said = 0, first = 0;
  for (let i = 0; i < 64; i++) bot.step(1 / 64, map, []);
  const from = { ...bot.pos };
  bot.gloat();
  for (let i = 1; i <= 64 * 2.5; i++) { bot.step(1 / 64, map, []); if (bot.takeTaunt()) { said++; first ||= i / 64; } }
  assert.equal(said, 1);
  assert.ok(first > 0.4 && first < 0.8, `after ${first} s`);
  assert.ok(bot.resting && dist(from, bot.pos) < 0.6, `went ${dist(from, bot.pos).toFixed(2)} m`);
  for (let i = 0; i < 64 * GLOAT_SEC; i++) bot.step(1 / 64, map, []);
  assert.equal(bot.resting, false);
  bot.gloat();
  const n = { ...bot.pos, x: bot.pos.x + Math.sin(bot.yaw) * 5, z: bot.pos.z + Math.cos(bot.yaw) * 5 };
  for (let i = 0; i < 64 && bot.resting; i++) bot.step(1 / 64, map, [{ id: 'you', pos: n, team: null }]);
  assert.equal(bot.resting, false);
});

// ── The shield, on the real server ──────────────────────────────────────────

testEnv('killcam');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80' }); });
after(async () => { await server.stop(); });

// One shoots the other; `then` happens; how long after the shot the victim's shield is over.
async function shield(then: (k: Player, v: Player, wait: (sec: number) => Promise<void>) => Promise<void>): Promise<number> {
  const roomId = await createRoom(server, { mapId: 'reactor', bots: false });
  const [k, v] = [await player(server, roomId), await player(server, roomId)];
  k.hold = v.hold = true;
  await pause(3_200 + 1_600);
  k.approach = v.net.clientId;
  v.approach = k.net.clientId;
  await until('the shot', () => { k.shootAt(v.net.clientId!); return v.kills.length > 0; }, 25_000);
  const t0 = performance.now();
  k.approach = v.approach = null;
  const wait = async (sec: number) => { await pause(Math.max(0, sec * 1000 - (performance.now() - t0))); };
  const done = then(k, v, wait);
  await wait(2.4);
  const of = () => k.net.remotes.get(v.net.clientId!)?.invulnMs ?? 0;
  await until('them to be back, with a shield', () => of() > 0, 500);
  await until('the shield to end', () => of() <= 0, 6_000);
  const sec = (performance.now() - t0) / 1000;
  await done;
  k.dispose(); v.dispose();
  return sec;
}
const about = (got: number, want: number) => assert.ok(Math.abs(got - want) < 0.3, `the shield was over after ${got.toFixed(2)} s instead of ${want}`);

describe('the shield waits for a taunt that is shown', { concurrency: true }, () => {
  test('no taunt: as ever', { timeout: 60_000 }, async () => about(await shield(async () => {}), 3.9));
  test('a taunt: as much longer as the killcam', { timeout: 60_000 }, async () => about(await shield(async (k, _v, wait) => { await wait(0.9); k.net.sendTaunt(); }), 3.9 + 1.15));
  test('one that is over in time: as ever', { timeout: 60_000 }, async () => about(await shield(async (k, _v, wait) => { await wait(2.75); k.net.sendTaunt(); }), 3.9));
  test('they walk away from it: no longer', { timeout: 60_000 }, async () => about(await shield(async (k, _v, wait) => {
    await wait(0.3); k.net.sendTaunt(); await wait(0.4);
    k.goal = [...MAPS.find((m) => m.id === 'reactor')!.map.spawns].sort((a, b) => dist(b, k.pos) - dist(a, k.pos))[0];
  }), 3.9));
  test('back in their robot early: only until then', { timeout: 60_000 }, async () => about(await shield(async (k, v, wait) => {
    await wait(0.9); k.net.sendTaunt(); await wait(2.7); v.approach = 'nearest';
  }), 3.9 + 0.55));
  test('firing ends it, as ever', { timeout: 60_000 }, async () => about(await shield(async (k, v, wait) => {
    await wait(0.9); k.net.sendTaunt(); await wait(2.8);
    v.net.sendShot({ x: v.pos.x, y: v.pos.y + 1.6, z: v.pos.z }, { x: 0, y: 1, z: 0 }, 50);
  }), 2.8));
});
