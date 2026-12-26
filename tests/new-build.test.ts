import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOf, firstTry, keepNext, safeToReload, takeNext, type Moment } from '../src/game/new-build';

const quiet: Moment = { inMenu: true, open: false, typing: false, busy: false, handsOffMs: 60_000 };

test('an old tab only reloads in the menu, with nothing open, typed or under way', () => {
  assert.equal(safeToReload(quiet), true);
  // Each of these alone is enough to wait. A match, its vote, its results and its case are all "not in the menu".
  for (const no of [{ inMenu: false }, { open: true }, { typing: true }, { busy: true }, { handsOffMs: 1_000 }] as Partial<Moment>[]) {
    assert.equal(safeToReload({ ...quiet, ...no }), false, JSON.stringify(no));
  }
});

test('never twice for the same build', () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  assert.equal(firstTry('index-b.js', store), true);
  assert.equal(firstTry('index-b.js', store), false);
  // Back to the last release and forward again: once each, however often it flips.
  assert.equal(firstTry('index-a.js', store), true);
  assert.deepEqual(['index-b.js', 'index-a.js', 'index-b.js'].map((b) => firstTry(b, store)), [false, false, false]);
  assert.equal(firstTry('index-c.js', store), true);
  // Nothing can be remembered (storage full or blocked): it stays as it is.
  assert.equal(firstTry('index-d.js', { getItem: () => null, setItem: () => { throw new Error('full'); } }), false);
  assert.equal(firstTry('index-d.js', { getItem: () => null, setItem: () => undefined }), false);
});

test('a build is named after the page’s entry file; a dev page has none', () => {
  assert.equal(buildOf('<script type="application/ld+json">{}</script><script type="module" crossorigin src="/assets/index-Bd_K6-c2.js"></script>'), 'index-Bd_K6-c2.js');
  assert.equal(buildOf('<script type="module" crossorigin="" src="/assets/index-Bd_K6-c2.js"></script>'), 'index-Bd_K6-c2.js');
  assert.equal(buildOf('<script type="module" src="/src/main.tsx"></script>'), null);
});

test('where somebody was going is taken once, and only right after the reload', () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  keepNext({ mode: 'hub' }, store, 1_000);
  assert.deepEqual(takeNext(store, 4_000), { mode: 'hub' });
  assert.equal(takeNext(store, 4_000), null);
  keepNext({ mode: 'hub' }, store, 1_000);
  assert.equal(takeNext(store, 90_000), null); // they have long gone elsewhere
  kept.set('instagib-next', 'no json');
  assert.equal(takeNext(store), null);
  assert.doesNotThrow(() => keepNext({}, { setItem: () => { throw new Error('full'); } }));
});
