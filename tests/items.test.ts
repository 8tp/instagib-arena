// What cases may hand out, against a throwaway database.
//   node --import tsx --test tests/items.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-items-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';

const { sqlite } = await import('../server/sqlite');
const econ = await import('../server/economy');
const { CASES } = await import('../src/game/items/types');
const { DEFAULT_LOADOUT, EARNED, ITEM_DEFS, itemDef, vaultUnobtainables } = await import('../src/game/items/catalog');

after(() => {
  sqlite.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const RETIRED = ['back.quiver', 'spawn.ember'];

test('retired and staff looks never roll, and stay valid for owners', () => {
  const effects = new Set<string>();
  const eyes = new Set<string>();
  const hat = itemDef('hat.cap')!;
  const emote = itemDef('emote.wave')!;
  const gun = itemDef('gun.toxic')!;
  // Force every quality: the first draw of each chance is 0, the pick is random.
  let n = 0;
  const forced = (max: number) => (max >= 1_000_000 ? 0 : n++ % max);
  for (let i = 0; i < 400; i++) {
    for (const def of [hat, emote]) effects.add(econ.rollQualities(def, 'common', forced).attrs.effect!);
    eyes.add(econ.rollQualities(gun, 'common', forced).attrs.ksEffect!);
  }
  assert.ok(effects.size >= 15, `saw ${effects.size} effects`);
  assert.ok(!effects.has('fx.aura'));
  assert.deepEqual([...eyes].sort(), ['ks.fire', 'ks.flames', 'ks.hypno']);

  const pools = new Set(CASES.flatMap((c) => econ.poolFor(c)).map((d) => d.id));
  for (const id of RETIRED) {
    assert.ok(!pools.has(id), `${id} is still in a case`);
    assert.equal(itemDef(id)?.tradable, true, `${id} must stay usable for its owners`);
  }
  assert.equal(new Set(ITEM_DEFS.map((d) => d.id)).size, ITEM_DEFS.length);
});

test('earned items exist, are bound, and never come from a case or a rare roll', () => {
  const pools = new Set([...CASES.flatMap((c) => econ.poolFor(c)), ...vaultUnobtainables()].map((d) => d.id));
  assert.ok(EARNED.size >= 9);
  for (const id of EARNED) {
    const d = itemDef(id);
    assert.ok(d, `${id} has no catalog row`);
    assert.equal(d.tradable, false, `${id} can be sold`);
    assert.equal(d.inCases, false, `${id} is marked for cases`);
    assert.ok(!pools.has(id), `${id} is in a case`);
    assert.ok(itemDef(DEFAULT_LOADOUT[d.slot])?.default, `${d.slot} has no default`);
  }
});
