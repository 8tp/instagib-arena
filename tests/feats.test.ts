// An achievement is said once, and nobody loses one: what the match didn't show
// waits for the results, what they didn't show waits for the menu.
//   node --import tsx --test tests/feats.test.ts
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const kept = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
});
const { announceFeats, featsFor, featsShown, featsWaiting, onFeats } = await import('../src/profile/feat-bus');

let n = 0;
beforeEach(() => {
  kept.clear();
  featsFor(`p${n++}`); // somebody else: nothing waits, nothing was said
});

test('the match names one, its bill lists it again: said once', () => {
  const heard: string[][] = [];
  const off = onFeats((fresh) => { if (fresh.length) heard.push([...fresh]); });
  announceFeats(['streak_10']);
  featsShown(['streak_10']);
  announceFeats([{ id: 'streak_10', credits: 50 }, { id: 'win_1', credits: 25 }]);
  off();
  assert.deepEqual(heard, [['streak_10'], ['win_1']]);
  assert.deepEqual(featsWaiting(), ['win_1']);
});

test('what nobody has seen stays, in order, until it is shown', () => {
  announceFeats(['first_frag', 'win_1', 'far_1']);
  featsShown(['first_frag']);
  assert.deepEqual(featsWaiting(), ['win_1', 'far_1']);
  featsShown(['win_1', 'far_1', 'nothing']);
  assert.deepEqual(featsWaiting(), []);
});

test('the tab is closed before the menu: the next visit has it, for the same player only', async () => {
  const visit = async (name: string) => {
    const bus = (await import(`../src/profile/feat-bus?${name}${n++}`)) as typeof import('../src/profile/feat-bus');
    bus.featsFor(name);
    return bus;
  };
  const first = await visit('mossy');
  first.announceFeats(['win_1', 'far_1']);
  first.featsShown(['far_1']);
  const again = await visit('mossy');
  assert.deepEqual(again.featsWaiting(), ['win_1']);
  again.announceFeats(['win_1']); // its bill comes late: not twice
  assert.deepEqual(again.featsWaiting(), ['win_1']);
  assert.deepEqual((await visit('biscuit')).featsWaiting(), []);
});

test('who signs in keeps what they just earned, the next one here does not', () => {
  featsFor('');
  announceFeats(['win_1']);
  featsFor('mossy');
  assert.deepEqual(featsWaiting(), ['win_1']);
  featsFor('biscuit');
  assert.deepEqual(featsWaiting(), []);
  announceFeats(['win_1']);
  assert.deepEqual(featsWaiting(), ['win_1']);
});

test('somebody the server keeps nothing for is promised nothing', () => {
  featsFor('', false);
  announceFeats(['win_1']);
  assert.deepEqual(featsWaiting(), []);
  featsFor('', true); // a guest by now
  announceFeats(['win_1']);
  assert.deepEqual(featsWaiting(), ['win_1']);
  featsShown(['win_1']);
});

test('rubbish from anywhere is nothing', () => {
  for (const x of [undefined, null, 'win_1', {}, [null, 3, 'no_such_thing', { id: 7 }]]) announceFeats(x);
  assert.deepEqual(featsWaiting(), []);
});
