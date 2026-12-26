// The keys before a match: the first three that begin in this browser, and nobody who has
// played elsewhere.
// Run: node --import tsx --test tests/keys-due.test.ts
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const kept = new Map<string, string>();
let blocked = false;
const may = () => { if (blocked) throw new Error('blocked'); };
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => { may(); return kept.get(k) ?? null; }, setItem: (k: string, v: string) => { may(); kept.set(k, v); } },
});

type Keys = typeof import('../src/screens/live/keys-due');
let visits = 0;
const visit = (): Promise<Keys> => import(`../src/screens/live/keys-due.ts?visit=${visits++}`) as Promise<Keys>;
const has = (games: number) => () => Promise.resolve(games);
beforeEach(() => { kept.clear(); blocked = false; });

test('three matches, over as many visits as it takes', async () => {
  const one = await visit();
  assert.ok(one.keysDue());
  assert.equal(one.matchBegan(), 1);
  assert.ok(one.keysDue());
  const two = await visit();
  assert.equal(two.matchBegan(), 2);
  assert.ok(two.keysDue());
  assert.equal(two.matchBegan(), 3);
  assert.ok(!two.keysDue());
  assert.notEqual(two.matchBegan(), 1);
  assert.ok(!(await visit()).keysDue());
});

test('an account with matches on a new device does not see them, nor while we ask', async () => {
  const k = await visit();
  let heard = 0;
  k.onKeysDue(() => { heard++; });
  const answer = k.askCareer(has(1));
  assert.ok(!k.keysDue());
  await answer;
  assert.ok(!k.keysDue());
  assert.equal(heard, 2);
  assert.ok(!(await visit()).keysDue());
});

test('a new account, no answer, or the matches of this very browser change nothing', async () => {
  const k = await visit();
  await k.askCareer(has(0));
  assert.ok(k.keysDue());
  await k.askCareer(() => Promise.reject(new Error('away')));
  assert.ok(k.keysDue());
  k.matchBegan();
  await k.askCareer(has(1));
  assert.ok(k.keysDue());
  await k.askCareer(has(50)); // signed in to an old one after the first match
  assert.ok(!k.keysDue());
});

test('where nothing can be stored it counts for as long as the page is open', async () => {
  blocked = true;
  const k = await visit();
  for (const n of [1, 2, 3]) {
    assert.ok(k.keysDue());
    assert.equal(k.matchBegan(), n);
  }
  assert.ok(!k.keysDue());
});
