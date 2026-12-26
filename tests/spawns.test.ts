// Where players appear (src/game/spawns.ts), on every online map.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapById } from '../src/game/arena-map-data';
import { mapAllowed, mapPoolForMode, ONLINE_MAP_POOL } from '../src/game/arena-data';
import { rayAabb } from '../src/game/collision';
import { PLAYER_HEIGHT } from '../src/game/constants';
import { navFor } from '../src/game/bot-nav';
import { canSee, chooseSpawn, rankSpawn, spawnYaw } from '../src/game/spawns';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test('nobody appears in an enemy\'s sight, or beside a fresh kill, while another spawn is clear', () => {
  for (const id of ONLINE_MAP_POOL) {
    const map = mapById(id);
    const nodes = navFor(map).nodes.filter((n) => n.core);
    const at = () => {
      const n = nodes[Math.floor(rnd() * nodes.length)];
      return { x: n.x, y: n.y, z: n.z };
    };
    for (let round = 0; round < 40; round++) {
      const threats = Array.from({ length: 1 + (round % 3) }, () => ({ pos: at(), yaw: rnd() * 6.28 }));
      const died = at();
      const s = map.spawns[chooseSpawn({ map, threats, bodies: threats.map((t) => t.pos), deaths: [{ x: died.x, z: died.z, t: 0 }], now: 100 })];
      const seen = (p: typeof s) => threats.some((t) => canSee(map, t.pos, p));
      const near = (p: typeof s) => Math.hypot(p.x - died.x, p.z - died.z) < 9;
      const taken = (p: typeof s) => threats.some((t) => Math.hypot(p.x - t.pos.x, p.z - t.pos.z) < 6);
      assert.ok(!taken(s) || map.spawns.every(taken), `${id}: on top of somebody`);
      if (seen(s)) assert.ok(map.spawns.every((p) => seen(p) || taken(p)), `${id}: in sight with a hidden spawn free`);
      else if (near(s)) assert.ok(map.spawns.every((p) => seen(p) || taken(p) || near(p)), `${id}: beside a fresh kill`);
    }
  }
});

test('every spawn faces open ground, not a wall', () => {
  for (const id of ONLINE_MAP_POOL) {
    const map = mapById(id);
    for (const s of map.spawns) {
      const yaw = spawnYaw(map, s);
      const dir = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      let far = Infinity;
      for (const b of map.boxes) far = Math.min(far, rayAabb({ x: s.x, y: s.y + 1.6, z: s.z }, dir, b) ?? Infinity);
      assert.ok(far >= 8, `${id} (${s.x}, ${s.y}, ${s.z}): wall ${far.toFixed(1)} m ahead`);
    }
  }
});

test('the maps on offer fit the number of players', () => {
  for (const n of [1, 2, 3]) assert.deepEqual([...mapPoolForMode('ffa', n)].sort(), ['backrooms', 'containeryard', 'deepend', 'derrick', 'library', 'nuketown']);
  // Backrooms: free-for-all, up to six.
  assert.ok(mapPoolForMode('ffa', 6).includes('backrooms') && !mapPoolForMode('ffa', 7).includes('backrooms'));
  assert.ok(!mapPoolForMode('tdm', 4).includes('backrooms') && !mapPoolForMode('duel').includes('backrooms') && !mapAllowed('duel', 'backrooms'));
  assert.ok(mapPoolForMode('ffa', 4).includes('causeway') && !mapPoolForMode('ffa', 4).includes('reactor'));
  assert.deepEqual([...mapPoolForMode('tdm', 5)].sort(), ['causeway', 'lounge', 'nuketown', 'reactor']);
  assert.ok(mapPoolForMode('duel').includes('deepend') && !mapPoolForMode('duel', 8).includes('causeway'));
  assert.ok(mapAllowed('ffa', 'derrick') && !mapAllowed('duel', 'reactor') && !mapAllowed('ffa', 'training'));
});

// It looks through the map only where the answer changes something: that must be the
// answer it gives when it looks for everyone, at everything.
test('a spawn is judged as if everybody had been looked at', () => {
  const clear = (map: ReturnType<typeof mapById>, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const len = Math.hypot(d.x, d.y, d.z);
    const dir = { x: d.x / len, y: d.y / len, z: d.z / len };
    return !map.boxes.some((box) => { const t = rayAabb(a, dir, box); return t !== null && t > 0 && t < len; });
  };
  for (const id of ONLINE_MAP_POOL) {
    const map = mapById(id);
    const nodes = navFor(map).nodes.filter((n) => n.core);
    for (let round = 0; round < 25; round++) {
      const threats = Array.from({ length: 1 + (round % 7) }, (_, i) => {
        const n = nodes[Math.floor(rnd() * nodes.length)];
        return { pos: { x: n.x, y: n.y, z: n.z }, yaw: (round + i) % 3 ? rnd() * 6.28 : null };
      });
      const bodies = round % 2 ? threats.map((t) => t.pos) : [];
      for (const s of map.spawns) {
        let seen = false, aim = 0, near = Infinity;
        for (const t of threats) {
          const dx = s.x - t.pos.x, dz = s.z - t.pos.z, d = Math.hypot(dx, dz);
          near = Math.min(near, d);
          const eye = { x: t.pos.x, y: t.pos.y + 1.6, z: t.pos.z };
          if (![PLAYER_HEIGHT - 0.1, 1].some((up) => clear(map, eye, { x: s.x, y: s.y + up, z: s.z }))) continue;
          seen = true;
          if (t.yaw === null || d < 0.01 || d >= 50) continue;
          const dot = (-Math.sin(t.yaw) * dx - Math.cos(t.yaw) * dz) / d;
          if (dot > 0.55) aim = Math.max(aim, 34 * ((dot - 0.55) / 0.45) * (1 - 0.5 * (d / 50)));
        }
        const got = rankSpawn({ map, threats, bodies }, s);
        assert.equal(got.tier, bodies.some((b) => Math.hypot(s.x - b.x, s.z - b.z) < 6) ? 3 : seen ? 2 : 0, id);
        assert.ok(Math.abs(got.score - (Math.min(near, 30) - aim)) < 1e-6, `${id}: ${got.score}`);
      }
    }
  }
});
