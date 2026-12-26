// Achievements name what they give, and the looks are made somewhere else: here
// the two lists meet. Everything given exists and is handed over, and nothing
// that can only be earned is left without a way to earn it.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'instagib-rewards-'));
process.env.DATA_DIR = dir;
process.env.NODE_ENV = 'production';
const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const econ = await import('../server/economy');
const { ACHIEVEMENTS } = await import('../src/game/achievements');
const { EARNED, ITEM_DEFS, itemDef } = await import('../src/game/items/catalog');
const { ENTITLED_SLOTS } = await import('../src/game/items/types');
const { BODIES } = await import('../src/game/bodies');
const { BODY_IDS } = await import('../src/game/character/robots/registry');
const { cosmeticById, sourceLabel } = await import('../src/game/cosmetics');
const { trailRank } = await import('../src/game/character/heel-trail');
after(() => {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

const given = new Set(ACHIEVEMENTS.flatMap((a) => a.gives ?? []));

test('everything an achievement gives exists, and everything earned has a giver', () => {
  for (const id of given) assert.ok(itemDef(id), `${id} is given but does not exist`);
  for (const id of EARNED) {
    assert.ok(given.has(id), `nobody can earn ${id}`);
    assert.ok(!itemDef(id)!.inCases && !itemDef(id)!.tradable, id);
  }
  for (const s of ENTITLED_SLOTS) assert.ok(!ITEM_DEFS.some((d) => d.slot === s && (d.inCases || d.tradable)), s);
  assert.deepEqual(BODIES.map((b) => b.id), [...BODY_IDS]); // every robot to choose is one that can be drawn
});

test('beams, hats, trail and marks are handed over, worn and seen with their rank', () => {
  db.createUser({ id: 'a', username: 'A', usernameLower: 'a', pwHash: '00', pwSalt: 'x', email: null, createdAt: Date.now() });
  const m = { frags: 5000, speed: 21, divebomb: 1, metres: 5 } as const;
  for (let i = 0; i < 3; i++)
    db.recordMatch({ playerId: 'a', userName: 'A', kills: 5, deaths: 1, wins: 1, bestStreak: 3, headshots: 0, shotsFired: 9, shotsHit: 5, accuracy: 50, offline: false, finished: true, place: 1, players: 5, now: Date.now(), deeds: { m, mapId: 'causeway', mode: 'ffa', behind: 0, byOne: false, people: 5, rivals: ['x1'] } });
  const has = econ.inventoryOf('a');
  for (const id of ['rail.sherbet', 'rail.kingfisher', 'hat.bottlecap', 'hat.crown.paper']) assert.ok(has.some((i) => i.def === id), id);
  const beam = has.find((i) => i.def === 'rail.kingfisher')!;
  assert.equal(beam.tradable, false);
  assert.ok(econ.equipSlot('a', 'beam', beam.uid).ok);
  assert.ok(econ.equipSlot('a', 'trail', 'def:trail.afterburner').ok);
  assert.ok(econ.equipSlot('a', 'mark', 'def:mark.coil').ok);
  const worn = econ.looksFor('a');
  assert.equal(trailRank(worn.trail), 2);
  assert.deepEqual(worn.mark, { d: 'mark.coil', r: 4 });
  assert.equal(worn.beam?.d, 'rail.kingfisher');
  assert.equal(sourceLabel(cosmeticById('rail.sherbet')!.source), '3 matches with the same player');
});
