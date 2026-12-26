import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClockLines } from '../src/game/clock-lines';
import type { LiveMatch } from '../src/game/net';

const match = (over: Partial<LiveMatch> = {}): LiveMatch => ({ fragLimit: 25, startsAtClient: 3_000, endsAtClient: 303_000, overtime: false, teamBase: [], ...over });
/** Asked twenty times a second from `from` to `to`; what was said. */
function said(c: ClockLines, m: LiveMatch | null, from: number, to: number): string[] {
  const out: string[] = [];
  for (let t = from; t <= to; t += 50) { const l = c.next(m, t); if (l) out.push(l); }
  return out;
}

test('one minute and overtime are each said once, in every match', () => {
  const c = new ClockLines();
  for (let round = 0; round < 2; round++) {
    assert.deepEqual(said(c, match(), 0, 303_000), ['one-minute']);
    assert.deepEqual(said(c, match({ overtime: true }), 303_050, 330_000), ['overtime']);
    assert.deepEqual(said(c, null, 330_050, 335_000), []);
  }
});

test('who joins after the minute or in overtime hears neither', () => {
  assert.deepEqual(said(new ClockLines(), match(), 250_000, 302_000), []);
  assert.deepEqual(said(new ClockLines(), match({ overtime: true }), 310_000, 320_000), []);
});

test('a clock that stood still and starts again with a minute says nothing', () => {
  const c = new ClockLines();
  assert.deepEqual(said(c, match(), 100_000, 280_000), ['one-minute']);
  assert.deepEqual(said(c, match({ endsAtClient: null }), 280_050, 290_000), []);
  assert.deepEqual(said(c, match({ endsAtClient: 350_000 }), 290_000, 349_000), []);
});
