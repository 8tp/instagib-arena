// The reel a case is opened with, alone and in a battle: how it moves, and that neither its
// motion nor its neighbors say anything about what was won.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEAT } from '../src/game/hub/battle-beats';
import { DECK, deckOf, reelsOf } from '../src/game/hub/battle-reel';
import { CASES, TIERS, type Tier } from '../src/game/items/types';
import { Dice } from '../src/game/training/seed';
import { drawDeck, giveWay, type Card } from '../src/screens/case/deck';
import { makePair, makeSpin, type Spin } from '../src/screens/case/spin';

const diceOf = (seed: number): (() => number) => { const d = new Dice(seed); return () => d.next(); };
const ENDINGS = ['dead', 'stays', 'over', 'back'] as const;

// It never jumps, in place or in speed, and in the end it stands in the middle of its card.
function smooth(s: Spin, what: string): void {
  const dt = 1 / 480;
  let [was, speed] = [s.at(0), (s.at(dt) - s.at(0)) / dt];
  for (let t = dt; t < s.stop + 2; t += dt) {
    const p = s.at(t);
    const v = (p - was) / dt;
    assert.ok(Math.abs(v - speed) < 0.75, `${what}: from ${speed} to ${v} cards/s at ${t.toFixed(3)} s`);
    [was, speed] = [p, v];
  }
  assert.ok(Math.abs(s.at(s.stop + 2) - Math.round(s.at(s.stop + 2))) < 0.5);
  assert.equal(Math.round(s.at(s.stop)), s.land, `${what}: stands on the card it said`);
  assert.ok(s.slow < s.edge && s.edge <= s.stop);
}

test('a reel never jumps, and stops on the card it is to stop on', () => {
  for (const pace of ['alone', 'fast', 'battle'] as const) for (const ending of ENDINGS) for (let i = 0; i < 12; i++) smooth(makeSpin({ pace, ending, rnd: diceOf(i + 1) }), `${pace} ${ending} ${i}`);
});

test('how long it takes: about five seconds alone, about one and a half from the third in a row', () => {
  for (let i = 0; i < 400; i++) {
    const [alone, fast] = [makeSpin({ rnd: diceOf(i) }).stop, makeSpin({ pace: 'fast', rnd: diceOf(i) }).stop];
    assert.ok(alone > 2.8 && alone < 5.4, `${alone}`);
    assert.ok(fast > 0.7 && fast < 1.6, `${fast}`);
  }
});

test('tipping over: it hangs a hair before the edge, and then it is the next card', () => {
  const s = makeSpin({ ending: 'over', rnd: diceOf(3) });
  assert.ok(s.at(s.edge) < s.land - 0.5 && Math.round(s.at(s.edge)) === s.land - 1);
  const back = makeSpin({ ending: 'back', rnd: diceOf(3) });
  let most = 0;
  for (let t = 0; t < back.stop; t += 0.004) most = Math.max(most, back.at(t));
  assert.ok(most > back.land + 0.5 && Math.round(back.at(back.stop)) === back.land, 'or it was over already, and falls back');
});

test('the two of a battle: in step until the breath, stop apart, the later one exactly in time, and neither is favored', () => {
  let first = 0;
  for (let i = 0; i < 600; i++) {
    const [a, b] = makePair(2.48, diceOf(i * 7919));
    assert.ok(Math.abs(Math.max(a.stop, b.stop) - 2.48) < 1e-6 && Math.abs(a.stop - b.stop) >= 0.2 - 1e-6, `${a.stop} ${b.stop}`);
    assert.ok(Math.abs(a.edge - b.edge) < 1e-9, 'nearly still at the same moment');
    for (let t = 0; t < a.edge; t += 0.05) assert.ok(Math.abs(a.at(t) - b.at(t)) < 2.2, 'and never more than about two cards apart until then');
    if (a.stop < b.stop) first++;
  }
  assert.ok(first > 240 && first < 360, `${first} of 600`);
});

test('everybody who watches a battle has the same reels, and they fit its beats', () => {
  for (let id = 1; id < 60; id++) for (let round = 0; round < 5; round++) {
    const { a, b } = reelsOf(id, round);
    assert.equal(Math.max(a.out, b.out), 0, 'known when the second one is out');
    assert.ok(Math.min(a.out, b.out) > -BEAT.spins / 2);
    for (const s of [a, b]) assert.ok(s.from >= 0 && Number.isInteger(s.from));
  }
  const one = reelsOf(7, 1).a.spin.at(1.1);
  for (let id = 100; id < 200; id++) reelsOf(id, 0); // (forgotten in between)
  assert.equal(reelsOf(7, 1).a.spin.at(1.1), one);
  assert.deepEqual(deckOf(7, 'hat').map((c) => c.key), deckOf(7, 'hat').map((c) => c.key));
  assert.equal(deckOf(7, 'hat').length, DECK);
  assert.notDeepEqual(deckOf(7, 'hat').map((c) => c.key), deckOf(8, 'hat').map((c) => c.key));
});

test('the same thing never stands beside itself', () => {
  for (const c of CASES) for (let i = 0; i < 300; i++) {
    const deck = drawDeck(c, 14, diceOf(i));
    const kinds = new Map<Tier, Set<string>>();
    for (const x of drawDeck(c, 400, diceOf(1))) kinds.set(x.tier, (kinds.get(x.tier) ?? new Set()).add(x.key));
    deck.forEach((x, k) => {
      const next = deck[(k + 1) % deck.length];
      if (x.key === next.key) assert.ok((kinds.get(x.tier)?.size ?? 1) < 3, `${c.id}: ${x.key} twice`);
    });
  }
});

test('beside what was won: another one of the same tier, so the tiers stay as they were drawn', () => {
  const card = (key: string, tier: Tier) => ({ key, tier }) as Card;
  const deck = [card('a', 'common'), card('b', 'rare'), card('c', 'common'), card('d', 'common'), card('e', 'legendary')];
  assert.equal(giveWay(deck, 'x', 0, 1), 0, 'nothing to do');
  const at = giveWay(deck, 'a', 0, 2);
  assert.deepEqual([deck[at].tier, deck[at].key], ['common', 'd'], 'neither the one that was won nor the one beside it');
  assert.equal(giveWay(deck, 'e', 4, 0), 4, 'there is no other one: it stays, and is no other tier');
  assert.ok(TIERS.includes(deck[at].tier));
});
