import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InventoryResp } from '../src/economy/api';
import { ALL_SLOTS, EARNED_SLOTS } from '../src/economy/slots';
import { FREE_COLORS } from '../src/game/free-colors';
import { DEFAULT_LOADOUT, ITEM_DEFS } from '../src/game/items/catalog';
import { ITEM_SLOTS, type ItemInstanceWire } from '../src/game/items/types';
import { CARD_SLOTS } from '../src/profile/card-options';
import { tryOn, type LockerData, type Thing } from '../src/screens/locker-data';
import { lockerFrom, SLOTS_SHOWN, withOn } from '../src/screens/live/shelves';

// Everything a player can own must have a place to put it on, and the Locker
// must say the truth about it.
// Run with: node --import tsx --test tests/locker-slots.test.ts

let n = 0;
const copy = (def: string, more: Partial<ItemInstanceWire> = {}): ItemInstanceWire =>
  ({ uid: `u${++n}`, def, mint: n, quality: [], attrs: {}, origin: 'case', tradable: true, state: 'owned', createdAt: n, ...more });
const inv = (more: Partial<InventoryResp> = {}): InventoryResp =>
  ({ items: [], equipped: {}, looks: {}, credits: 0, freeRolls: 0, entitlements: ITEM_DEFS.filter((d) => d.default).map((d) => d.id), ranks: {}, ...more });
const locker = (i: InventoryResp) => lockerFrom({ name: 'Tess', color: FREE_COLORS[3].hex, inv: i });
const all = (d: LockerData): Thing[] => Object.values(d.shelves).flat().flatMap((s) => s.things);
const the = (d: LockerData, id: string): Thing => {
  const hit = all(d).filter((t) => t.id === id);
  assert.equal(hit.length, 1, `${id}: ${hit.length} times`);
  return hit[0];
};

test('every slot can be chosen on some screen', () => {
  const old = new Set<string>([...ALL_SLOTS, ...CARD_SLOTS.map((s) => s.slot)]);
  assert.deepEqual(ITEM_SLOTS.filter((s) => !old.has(s)), []);
  assert.deepEqual(ITEM_SLOTS.filter((s) => !SLOTS_SHOWN.has(s)), []);
  const shown = new Set(all(locker(inv())).map((t) => t.part));
  assert.deepEqual(ITEM_SLOTS.filter((s) => !shown.has(s)), [], 'and has something in it from the first visit');
});

test('earned slots hold nothing that drops or trades', () => {
  for (const s of EARNED_SLOTS) {
    const defs = ITEM_DEFS.filter((d) => d.slot === s);
    assert.ok(defs.length > 1, s);
    assert.deepEqual(defs.filter((d) => d.inCases || d.tradable).map((d) => d.id), []);
  }
});

test('what is not yours has a price or says how to earn it, never both', () => {
  for (const t of all(locker(inv())).filter((x) => !x.own)) {
    assert.ok((t.price === undefined) !== !t.lock, `${t.key}: ${t.price} ${t.lock}`);
    assert.ok(!t.token, t.key);
    if (EARNED_SLOTS.has(t.part as never)) assert.doesNotMatch(t.lock!, /case|market|coin|credit/i);
  }
});

test('nobody is shown what nobody can get', () => {
  assert.deepEqual(all(locker(inv())).filter((t) => /admin|sovereign/.test(t.id)).map((t) => t.id), []);
});

test('everybody has the robots and ten colors, one of them on', () => {
  const [robots, colors] = locker(inv()).shelves.robot;
  assert.deepEqual(robots.things.filter((t) => t.own).map((t) => t.name).sort(), ['Chunk', 'Classic', 'Dart']);
  assert.deepEqual(colors.things.map((t) => t.id), FREE_COLORS.map((c) => c.id));
  assert.deepEqual(colors.things.filter((t) => t.on).map((t) => t.id), [FREE_COLORS[3].id], 'the color their name gave them');
  const picked = locker(inv({ equipped: { dye: 'def:skin.sky' }, looks: { dye: { d: 'skin.sky' } } })).shelves.robot[1];
  assert.deepEqual(picked.things.filter((t) => t.on).map((t) => t.id), ['skin.sky']);
});

test('a look that grows is shown at the rank reached, on the robot too', () => {
  const none = the(locker(inv()), 'mark.coil');
  assert.deepEqual([none.own, none.look?.r, none.ranks?.have], [false, 1, 0]);
  const d = locker(inv({ ranks: { 'mark.coil': 3 }, entitlements: ['mark.coil'], equipped: { mark: 'def:mark.coil' }, looks: { mark: { d: 'mark.coil', r: 3 } } }));
  const t = the(d, 'mark.coil');
  assert.deepEqual([t.own, t.on, t.look?.r, t.ranks?.have, t.token], [true, true, 3, 3, 'def:mark.coil']);
  assert.equal(tryOn(d.you, t).items.mark?.r, 3);
});

test('copies share a slab, special ones have their own', () => {
  const worn = copy('hat.viking', { tradable: false });
  const d = locker(inv({
    items: [copy('hat.viking'), worn, copy('hat.viking'), copy('hat.viking', { quality: ['strange'], attrs: { kills: 1241 } }), copy('hat.cowboy', { state: 'listed' })],
    equipped: { hat: worn.uid }, looks: { hat: { d: 'hat.viking' } },
  }));
  const [plain, tracked] = d.shelves.hat[0].things.filter((t) => t.id === 'hat.viking');
  assert.deepEqual([plain.copies, plain.on, plain.token], [3, true, worn.uid]);
  assert.notEqual(plain.spare, worn.uid, 'what you wear is never the one that goes');
  assert.deepEqual([tracked.copies, tracked.on, tracked.note], [1, false, 'Tracked 1,241']);
  assert.deepEqual([the(d, 'hat.cowboy').own, the(d, 'hat.cowboy').lock], [false, 'On sale']);
});

test('spares: one of each stays, nothing worn, special, listed or given for an achievement', () => {
  const worn = copy('hat.viking');
  const items = [
    worn, copy('hat.viking'), copy('hat.viking', { quality: ['unusual'], attrs: { effect: 'flame' } }), copy('hat.viking', { state: 'listed' }),
    copy('face.goggles'), copy('back.quiver', { origin: 'feat' }), copy('back.quiver', { origin: 'feat' }), copy('gun.toxic'), copy('gun.toxic'), copy('gun.toxic'),
  ];
  const { spares } = locker(inv({ items, equipped: { hat: worn.uid } }));
  assert.deepEqual([...spares!.uids!].sort(), [items[1].uid, items[8].uid, items[9].uid].sort());
  assert.equal(spares!.count, 3);
  assert.equal(locker(inv({ items: [worn] })).spares, null);
});

test('put on and taken off before the server has answered', () => {
  const d = locker(inv());
  const on = withOn(inv(), the(d, 'body.dart'), 'def:body.dart');
  assert.equal(the(locker(on), 'body.dart').on, true);
  const off = withOn(on, the(d, 'body.dart'), null);
  assert.deepEqual([off.looks.body, off.equipped.body], [undefined, `def:${DEFAULT_LOADOUT.body}`]);
});
