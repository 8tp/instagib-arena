// The trade window's shelf (piles, kinds, what is special) and its deaf first moment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HubTradeState } from '../src/game/hub/protocol';
import { ITEM_DEFS } from '../src/game/items/catalog';
import type { ItemInstanceWire } from '../src/game/items/types';
import { FreshHands, STILL } from '../src/screens/plaza/fresh-hands';
import { goodOf, KINDS, lesser, pilesOf, shadowsOf, worst } from '../src/screens/plaza/things';

let n = 0;
const item = (def: string, more: Partial<ItemInstanceWire> = {}): ItemInstanceWire => ({ uid: `u${(n += 1)}`, def, mint: n, quality: [], attrs: {}, origin: 'case', tradable: true, state: 'owned', createdAt: n, ...more });

test('what one has twice stands there once, and the lowest number is kept', () => {
  const hats = [item('hat.tophat', { mint: 7 }), item('hat.tophat', { mint: 900 }), item('hat.tophat', { mint: 31, attrs: { seed: 4 } })];
  const [pile, ...more] = pilesOf(hats);
  assert.equal(more.length, 0);
  assert.deepEqual(pile.copies.map((c) => c.mint), [900, 31, 7]);
});

test('the one that is worn goes last', () => {
  const [a, b] = [item('hat.tophat', { mint: 900 }), item('hat.tophat', { mint: 7 })];
  assert.deepEqual(pilesOf([a, b], new Set([a.uid]))[0].copies, [b, a]);
});

test('a copy with something of its own is never in a pile, and comes first', () => {
  const plain = [item('hat.wizard'), item('hat.wizard')];
  const flame = item('hat.wizard', { quality: ['unusual'], attrs: { effect: 'fx.ghostfire' } });
  const counts = [item('gun.gold', { quality: ['strange'], attrs: { kills: 5 } }), item('gun.gold', { quality: ['strange'], attrs: { kills: 5 } })];
  const piles = pilesOf([...plain, flame, ...counts]);
  assert.deepEqual(piles.map((p) => p.copies.length).sort(), [1, 1, 1, 2]);
  assert.ok(piles.slice(0, 3).every((p) => p.glow));
  assert.equal(piles[3].glow, undefined);
});

test('what cannot be traded is not there at all', () => {
  assert.deepEqual(pilesOf([item('hat.tophat', { tradable: false }), item('hat.tophat', { state: 'listed' })]), []);
});

test('every thing that can be traded has its symbol', () => {
  for (const d of ITEM_DEFS) if (d.tradable) assert.notEqual(goodOf(item(d.id)).kind, 'more', d.id);
  assert.equal(new Set(KINDS.map((k) => k.sym)).size, KINDS.length);
});

test('a hat put back in as a lesser one: which one, and what it was', () => {
  const [was, now] = [item('hat.wizard', { quality: ['unusual'] }), item('hat.wizard')];
  const warn: HubTradeState['warn'] = [{ kind: 'much_more', give: 900, get: 60 }, { kind: 'swapped', uid: now.uid, was: was.uid, quality: [], wasQuality: ['unusual'] }];
  const trade = { they: { items: [now], taken: [was] }, warn } as unknown as HubTradeState;
  assert.equal(lesser(trade).get(now.uid), was);
  assert.deepEqual(worst(warn).map((w) => w.kind), ['swapped', 'much_more']);
  assert.deepEqual(worst([warn[0], { kind: 'nothing' }]).map((w) => w.kind), ['nothing']);
  assert.deepEqual(worst([{ kind: 'coins_down', was: 400, now: 150 }, ...warn]).map((w) => w.kind), ['swapped', 'coins_down', 'much_more']);
  // Not sent any more, among so many: still what it was.
  const far = { they: { items: [now], taken: [] }, warn } as unknown as HubTradeState;
  assert.deepEqual(lesser(far).get(now.uid)?.quality, ['unusual']);
});

test('worthless things moved in and out push no shadow away', () => {
  const flame = item('hat.wizard', { quality: ['unusual'] });
  const junk = Array.from({ length: 7 }, () => item('hat.party'));
  assert.ok(shadowsOf([flame, ...junk], 2).includes(flame));
  assert.equal(shadowsOf([flame, ...junk], 2)[0], flame);
  assert.deepEqual(shadowsOf([flame], 0), []);
});

test('a key that was down before the page came does nothing, however long it is held', () => {
  const h = new FreshHands(0);
  for (let t = 10; t < 5_000; t += 30) assert.equal(h.key('KeyR', true, t), false);
  assert.equal(h.up('KeyR'), false);
  assert.equal(h.key('KeyR', false, 5_020), false, 'and not right after it either');
  assert.equal(h.key('KeyR', false, 5_020 + STILL), true);
  assert.equal(h.key('KeyR', true, 5_900), true);
  assert.equal(h.up('KeyR'), true);
});

test('somebody who types on, or shoots on, presses nothing', () => {
  const h = new FreshHands(0);
  let t = 90;
  for (const c of ['KeyR', 'KeyE', 'Digit1', 'Space', 'Enter']) assert.equal(h.key(c, false, (t += 180)), false);
  assert.equal(h.press((t += 200)), false);
  assert.equal(h.press((t += STILL)), true);
  assert.equal(h.press(t + 10), true, 'from then on every press counts');
});
