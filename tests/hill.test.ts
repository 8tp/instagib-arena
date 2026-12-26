// King of the Hill: the rules, the places, and a room that plays it.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import * as THREE from 'three';
import { ballot } from '../server/ballot';
import { foughtOver } from '../server/hill';
import { newMatch, setFighters, teamsIn, winnerOf } from '../server/match-rules';
import { mapById } from '../src/game/arena-map-data';
import { mapPoolForMode, ONLINE_MAP_POOL } from '../src/game/arena-data';
import { withChance } from '../src/game/chance';
import { TEAM_COLORS } from '../src/game/constants';
import { hillsOf, onHill, type Hill } from '../src/game/hill/hills';
import { HillView, LocalHill, type HillNow } from '../src/game/hill/client';
import { above, dashed, free } from '../src/game/hill/marker';
import { HILL_MS, HillRules, NEXT_MS, type HillFighter } from '../src/game/hill/rules';
import { FOUGHT_MS, HILL_XP_CAP, hillXp } from '../src/game/hill/worth';
import { hillSpawns, waysTo } from '../src/game/hill/spawning';
import { chooseSpawn } from '../src/game/spawns';
import { createRoom, player, rawClient, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';

testEnv('hill');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80' }); });
after(async () => { await server.stop(); });

const lehmer = (s: number) => () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
const TICK = 15.625;
const flat = (id: string, x: number): Hill => ({ id, x, y: 0, z: 0, w: 6, d: 6 });
const three = [flat('a', 0), flat('b', 20), flat('c', 40)];
const at = (id: string, x: number | null, side = id): HillFighter => ({ id, side, pos: { x: x ?? 999, y: 0, z: 0 } });

// `secs` of a hill game: who stands where is asked every tick.
function run(r: HillRules, from: number, secs: number, where: (now: number) => HillFighter[], scoring = true) {
  const points: Record<string, number> = {};
  const events: string[] = [];
  for (let i = 1; i <= secs * 64; i++) {
    const now = from + i * TICK;
    for (const e of r.step(now, TICK, where(now), scoring)) {
      if (e.kind === 'point') points[e.id] = (points[e.id] ?? 0) + 1;
      else events.push(e.kind);
    }
  }
  return { points, events };
}

test('a point for every second alone on the hill, none while somebody else is on it', () => {
  const r = new HillRules(three, 0);
  const x = r.hill.x;
  assert.deepEqual(run(r, 0, 5, () => [at('me', x), at('you', null)]), { points: { me: 5 }, events: ['taken'] });
  assert.deepEqual(run(r, 5_000, 5, () => [at('me', x), at('you', x)]), { points: {}, events: ['contested'] });
  assert.equal(r.holder, 'me'); // still theirs, only worth nothing
  assert.deepEqual(run(r, 10_000, 3, () => [at('me', x), at('you', null)]), { points: { me: 3 }, events: [] });
  // Off it for one tick: the second starts over, and it is anybody's.
  assert.deepEqual(run(r, 13_000, 0.5, () => [at('me', x)]).points, {});
  assert.deepEqual(run(r, 13_500, 1 / 64, () => []), { points: {}, events: ['lost'] });
  assert.deepEqual(run(r, 13_516, 0.75, () => [at('me', x)]), { points: {}, events: ['taken'] });
  // Whoever wins the fight on it takes it from there.
  run(r, 14_300, 1, () => [at('me', x), at('you', x)]);
  assert.deepEqual(run(r, 15_300, 2, () => [at('you', x)]), { points: { you: 2 }, events: ['taken'] });
});

test('nobody to play against: no points', () => {
  const r = new HillRules(three, 0);
  assert.deepEqual(run(r, 0, 10, () => [at('me', r.hill.x)], false).points, {});
});

test('a team holds it together, and one of them at a time gets the point', () => {
  const r = new HillRules(three, 0);
  const x = r.hill.x;
  run(r, 0, 2, () => [at('a', x, '0')]);
  assert.deepEqual(run(r, 2_000, 2, () => [at('b', x, '0'), at('a', x, '0')]), { points: { a: 2 }, events: [] });
  // The first one falls: the second goes on where they were.
  assert.deepEqual(run(r, 4_000, 2, () => [at('b', x, '0')]), { points: { b: 2 }, events: [] });
  assert.deepEqual(run(r, 6_000, 1, () => [at('b', x, '0'), at('c', x, '1')]).points, {});
  r.rename('b', 'b2'); // a new connection
  assert.equal(r.holder, 'b2');
  assert.deepEqual(run(r, 7_000, 1, () => [at('b2', x, '0')]).points, { b2: 1 });
});

test('it moves every 45 seconds, says where to 10 seconds before, and never twice to the same place', () => {
  const orders = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    withChance(lehmer(seed), () => {
      const r = new HillRules(three, 0);
      const seen = [r.hill.id];
      let shown = 0;
      let next = '';
      for (let now = 0; seen.length < 13; now += 100) {
        for (const e of r.step(now, 100, [])) {
          if (e.kind === 'next') { shown = now; next = r.hills[r.next].id; }
          if (e.kind !== 'moved') continue;
          assert.equal(now - shown, NEXT_MS);
          assert.equal(now, seen.length * HILL_MS);
          assert.equal(r.hill.id, next);
          seen.push(r.hill.id);
        }
      }
      for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
      assert.deepEqual(seen.slice(0, 3).sort(), ['a', 'b', 'c']); // everyone gets every place
      orders.add(seen.slice(0, 6).join(''));
    });
  }
  assert.ok(orders.size > 5, `${orders.size} different orders in 40 matches`);
});

test('whoever moves with the hill starts from nothing there', () => {
  const r = new HillRules(three, 0);
  const x = r.hill.x;
  run(r, 0, 44.5, () => [at('me', x)]);
  assert.equal(r.held, 44);
  const { points, events } = run(r, 44_500, 1.25, () => [at('me', r.hill.x)]);
  assert.deepEqual([points, events], [{}, ['moved', 'taken']]);
});

test('to a score that fits how many play, and a tie goes to the next second', () => {
  assert.deepEqual([2, 3, 4, 5].map((n) => newMatch('hill', n, 0, false).limit), [100, 75, 50, 40]);
  assert.equal(newMatch('hill', 8, 0, true).limit, 100);
  assert.deepEqual([5, 6].map((n) => teamsIn('hill', n)), [false, true]);
  assert.deepEqual([teamsIn('ffa', 8), teamsIn('tdm', 2)], [false, true]);
  const sides = (...n: number[]) => n.map((score, i) => ({ key: String(i), score }));
  const m = newMatch('hill', 5, 0, false);
  assert.equal(winnerOf(m, sides(12, 12, 3), 300_000), null);
  assert.equal(m.overtime, true);
  assert.equal(winnerOf(m, sides(12, 13, 3), 301_000), '1');
  // Somebody more or less: the line moves early on, then it stays.
  const n = newMatch('hill', 2, 0, false);
  setFighters(n, 'hill', 3, sides(9, 2, 0), 1);
  assert.equal(n.limit, 75);
  setFighters(n, 'hill', 5, sides(30, 2, 0, 0, 0), 2);
  assert.equal(n.limit, 75);
});

test('the seconds over the next hill are over every head, also under a ceiling, and its column is the shorter one', () => {
  for (const mapId of ONLINE_MAP_POOL) {
    const map = mapById(mapId);
    for (const h of hillsOf(mapId)) {
      const whole = free(map, h);
      const parts = dashed(h, whole);
      const at = above(map, h, parts);
      const name = `${mapId} ${h.id}`;
      assert.ok(at.low >= h.y + 2.1 && at.y - (at.hangs ? at.most : 0) >= h.y + 2.04, name);
      assert.ok(at.most >= 0.4, `${name}: room for them (${at.most})`);
      assert.ok(parts.length > 0 && parts.every(([a, b]) => b > a && b - a <= 1.11 && a >= h.y + 4.2), name);
      assert.ok(parts.at(-1)![1] <= Math.max(h.y + 16, parts[0][0] + 6) + 1e-9 && parts.at(-1)![1] <= whole.at(-1)![1] + 1e-9, name);
    }
  }
});

describe('the places', () => {
  test('every public map has three to five, up high, with a floor, and never two on one spot', () => {
    for (const id of ONLINE_MAP_POOL) {
      const hills = hillsOf(id);
      assert.ok(hills.length >= 3 && hills.length <= 5, `${id}: ${hills.length}`);
      const boxes = mapById(id).boxes;
      for (const h of hills) {
        const name = `${id} ${h.id}`;
        assert.ok(h.w >= 4.8 && h.w <= 9 && h.d >= 4.8 && h.d <= 9, name);
        assert.ok(h.y >= 2, `${name} is on the ground`);
        // Something to stand on at the middle and near every corner: the floor, a step, a crate.
        const floor = (x: number, z: number) => boxes.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y > h.y - 0.7 && b.max.y < h.y + 2.7);
        const spots = [[0, 0], [0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]];
        assert.ok(spots.filter(([a, b]) => floor(h.x + a * h.w, h.z + b * h.d)).length >= 4, `${name} hangs in the air`);
        assert.ok(hills.every((o) => o === h || Math.hypot(o.x - h.x, o.z - h.z) > 9), `${name} is beside another`);
      }
    }
  });

  test('a jump on it counts, the floor below it does not', () => {
    const h = flat('a', 0);
    const p = (x: number, y: number) => onHill(h, { x, y, z: 0 });
    assert.deepEqual([p(0, 0), p(0, 1.6), p(0, 3), p(3, 0)], [true, true, true, true]);
    assert.deepEqual([p(3.1, 0), p(0, -1.2), p(0, 5)], [false, false, false]);
  });

  test('there is a way to each from every spawn, and nobody appears in sight of one', () => {
    for (const id of ONLINE_MAP_POOL) {
      const map = mapById(id);
      for (const h of hillsOf(id)) {
        const ways = waysTo(map, h);
        assert.ok(ways.every((w) => w.walk < 160), `${id} ${h.id}: ${Math.max(...ways.map((w) => w.walk))} m`);
        for (const next of [null, ...hillsOf(id).filter((o) => o !== h)]) {
          const place = hillSpawns(map, h, next);
          const free = map.spawns.filter((_, i) => !place(i).shut).length;
          // Derrick's tower is seen from both roof decks once the pipes are low: two are left,
          // and with five on the map nobody dies sooner for it (measured with hill-sim).
          if (!next) assert.ok(free >= (id === 'derrick' ? 2 : 3), `${id} ${h.id}: only ${free} spawns are out of its sight`);
          if (free === 0) continue;
          for (let k = 0; k < 8; k++) {
            const i = chooseSpawn({ map, threats: [], bodies: [], now: k, place });
            assert.ok(!place(i).shut, `${id} ${h.id}, then ${next?.id}: spawn ${i} looks at it`);
          }
        }
      }
    }
  });
});

test('standing on a hill nobody wants is worth points and nothing else', () => {
  const r = new HillRules(three, 0);
  const paid = (now: number) => foughtOver({ hill: r } as unknown as Parameters<typeof foughtOver>[0], now);
  run(r, 0, 10, () => [at('me', r.hill.x), at('you', null)]);
  assert.equal(paid(10_000), false);
  run(r, 10_000, 1, () => [at('me', r.hill.x), at('you', r.hill.x)]);
  assert.deepEqual([paid(11_000), paid(11_000 + FOUGHT_MS + 1)], [true, false]);
  assert.deepEqual([0, 1, 30, 60, 300].map(hillXp), [0, 0, 15, HILL_XP_CAP, HILL_XP_CAP]);
});

test('one color for everything about it, the same for the floor and the HUD', () => {
  const see = (now: Partial<HillNow>, me: { team: number | null; here: boolean }, foe: string | null = '#ff2bd6') => {
    const v = new HillView({ scene: new THREE.Scene(), colorOf: (id) => `#${id}`, foe: () => foe, ui: () => {}, say: () => {} });
    const h = v.hud({ hill: flat('a', 0), next: null, movesInMs: 9_000, by: null, vs: null, team: null, contested: false, ...now }, me, { mine: 0, best: 0, limit: 40 })!;
    return [h.color, h.rival];
  };
  const [on, off] = [{ team: null, here: true }, { team: null, here: false }];
  assert.deepEqual(see({}, off), ['#ffffff', '#ffffff']);
  assert.deepEqual(see({ by: 'you' }, on), ['#you', '#you']);
  assert.deepEqual(see({ by: 'x' }, off), ['#ff2bd6', '#ff2bd6']);
  assert.deepEqual(see({ by: 'x' }, off, null), ['#x', '#x']); // no outline, natural colors: the robot's own
  assert.deepEqual(see({ by: 'x', vs: 'you', contested: true }, on), ['#you', '#ff2bd6']);
  assert.deepEqual(see({ by: 'x', vs: 'y', contested: true }, off), ['#ff2bd6', '#ffffff']);
  assert.deepEqual(see({ by: 'x', team: 1 }, { team: 0, here: false }), [TEAM_COLORS[1], TEAM_COLORS[1]]);
  assert.deepEqual(see({ by: 'x', team: 1, contested: true }, { team: 0, here: true }), [TEAM_COLORS[0], TEAM_COLORS[1]]);
});

test('against bots: the same rules without a server', () => {
  const h = new LocalHill('nuketown', 5, false);
  assert.equal(h.limit, 40);
  assert.deepEqual([LocalHill.teams(5), LocalHill.teams(6)], [false, true]);
  const on = { ...h.state.hill };
  let mine = 0;
  for (let i = 0; i < 64 * 8; i++) mine += h.step(TICK, [{ id: 'you', side: 'you', pos: on }, { id: 'b', side: 'b', pos: { x: 999, y: 0, z: 0 } }]).filter((id) => id === 'you').length;
  assert.deepEqual([mine, h.state.by, h.state.contested, h.over([8, 0]), h.over([40, 0])], [8, 'you', false, false, true]);
});

describe('the vote', () => {
  const ask = { mapId: 'reactor', people: 4, hasMap: () => true, hill: true };
  test('two maps with the room’s own mode, one with the other', () => {
    for (let k = 0; k < 40; k++) {
      const ffa = ballot({ ...ask, home: 'ffa' });
      assert.deepEqual(ffa.map((c) => c.mode).sort(), ['ffa', 'ffa', 'hill']);
      assert.equal(new Set(ffa.map((c) => c.mapId)).size, 3);
      assert.ok(ffa.every((c) => c.mapId !== 'reactor' && mapPoolForMode(c.mode, 4).includes(c.mapId)));
      assert.deepEqual(ballot({ ...ask, home: 'hill' }).map((c) => c.mode).sort(), ['ffa', 'hill', 'hill']);
      assert.deepEqual(ballot({ ...ask, home: 'tdm' }).map((c) => c.mode).sort(), ['hill', 'tdm', 'tdm']);
    }
  });
  test('duels stay duels, and a room with an older client in it stays as it was', () => {
    assert.ok(ballot({ ...ask, home: 'duel', mapId: 'derrick' }).every((c) => c.mode === 'duel'));
    assert.ok(ballot({ ...ask, home: 'ffa', hill: false }).every((c) => c.mode === 'ffa'));
    assert.deepEqual(ballot({ ...ask, home: 'ffa', hasMap: () => false }), [{ mapId: 'reactor', mode: 'ffa' }]);
  });
});

// Each in its own room, so they can run side by side.
describe('a room that plays it', { concurrency: true }, () => {
  const standOn = (p: Player, dx = 0) => { const h = p.net.hill!.hill; p.goal = { x: h.x + dx, y: h.y, z: h.z }; };

  test('the server gives the points, kills give none, and a reconnect keeps the hill', { timeout: 100_000 }, async () => {
    const roomId = await createRoom(server, { mode: 'hill', mapId: 'nuketown', bots: false });
    const [a, b] = [await player(server, roomId), await player(server, roomId)];
    for (const p of [a, b]) p.hold = true;
    await until('the hill', () => a.net.hill && b.net.hill);
    assert.equal(a.net.mode, 'hill');
    assert.deepEqual([a.net.match!.fragLimit, a.net.match!.teams], [100, false]);
    await until('the start', () => Date.now() > a.net.match!.startsAtClient, 8_000);
    standOn(a);
    await until('a holds it', () => b.net.hill!.by === a.net.clientId, 25_000);
    await until('three points', () => a.net.localFrags >= 3, 6_000);
    assert.equal(b.net.localFrags, 0);

    // Both on it: it stands still.
    standOn(b, 1.5);
    await until('contested', () => a.net.hill!.contested, 25_000);
    const had = a.net.localFrags;
    a.goal = null;
    // A shot: the hill changes hands, the kill itself is worth nothing.
    await until('a kill', () => { b.shootAt(); return b.kills.length > 0; }, 6_000);
    assert.ok(a.net.localFrags <= had + 1);
    await until('b holds it', () => a.net.hill!.by === b.net.clientId && !a.net.hill!.contested);
    await until('b scores', () => b.net.localFrags >= 2, 6_000);

    const was = b.net.clientId!;
    const points = b.net.localFrags;
    b.net.refreshIdentity();
    await until('b under a new id', () => b.net.clientId !== was && b.joins > 1, 6_000);
    await until('b still holds it', () => a.net.hill!.by === b.net.clientId, 3_000);
    assert.ok(b.net.localFrags >= points);
    for (const p of [a, b]) p.dispose();
  });

  test('a sixth person in the middle of a match plays at once, on their own side', { timeout: 60_000 }, async () => {
    const roomId = await createRoom(server, { mode: 'hill', mapId: 'nuketown', bots: false });
    const five = [];
    for (let i = 0; i < 5; i++) five.push(await player(server, roomId));
    for (const p of five) p.hold = true;
    await until('the start', () => five[0].net.hill && Date.now() > five[0].net.match!.startsAtClient, 8_000);
    const sixth = await player(server, roomId);
    sixth.hold = true;
    await until('the hill', () => sixth.net.hill);
    assert.deepEqual([sixth.joins, sixth.net.match!.teams, sixth.net.localTeam ?? null], [1, false, null]);
    standOn(sixth);
    await until('their points', () => sixth.net.localFrags >= 2, 30_000);
    assert.equal(five[0].net.hill!.by, sixth.net.clientId);
    assert.ok(five.every((p) => p.net.localFrags === 0 && (p.net.localTeam ?? null) === null));
    for (const p of [...five, sixth]) p.dispose();
  });

  test('bots go there and hold it, and score', { timeout: 90_000 }, async () => {
    const roomId = await createRoom(server, { mode: 'hill', mapId: 'nuketown', isPublic: true });
    const a = await player(server, roomId);
    await until('four bots', () => a.net.roster().filter((r) => r.bot).length === 4);
    await until('a bot’s points', () => a.net.roster().some((r) => r.bot && r.frags >= 2), 60_000);
    a.dispose();
  });

  test('a client from before never gets there', { timeout: 30_000 }, async () => {
    const roomId = await createRoom(server, { mode: 'hill', mapId: 'reactor', isPublic: true });
    const host = await player(server, roomId);
    const old = await rawClient(server, '', null); // says nothing
    old.send({ type: 'join', roomId });
    await old.wait('join-failed');
    old.send({ type: 'spectate', roomId });
    await old.wait('spectate-failed');
    old.send({ type: 'quickmatch', mode: 'any' });
    assert.notEqual((await old.wait('matched')).roomId, roomId);
    host.dispose();
    old.ws.close();
  });
});
