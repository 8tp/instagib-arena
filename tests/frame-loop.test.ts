import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cadence, Refresh } from '../src/game/frame-loop';

// Frames per second drawn over 10 s on a screen refreshing at `hz`.
function onScreen(hz: number, limit: number, wobble = 0): number {
  const pace = new Cadence();
  let drawn = 0;
  for (let i = 0; i < hz * 10; i++) {
    if (pace.dueOnScreen((i * 1000) / hz + (i % 2 ? wobble : -wobble), limit, hz)) drawn++;
  }
  return drawn / 10;
}

test('a limit the screen can show is met', () => {
  for (const [hz, limit] of [[60, 60], [120, 60], [144, 60], [144, 120], [144, 144], [165, 60], [240, 144], [240, 120], [360, 240]]) {
    assert.ok(Math.abs(onScreen(hz, limit) - limit) <= limit * 0.01, `${limit} on ${hz} Hz: ${onScreen(hz, limit)}`);
  }
});

test('an odd refresh rate never drops a frame', () => {
  for (const hz of [59.94, 60.05, 60.4]) assert.ok(Math.abs(onScreen(hz, 60) - hz) < 0.2, `${hz}`);
  assert.ok(Math.abs(onScreen(143.86, 144) - 143.86) < 0.2);
  assert.ok(Math.abs(onScreen(120.1, 60) - 60.05) < 0.2);
  assert.ok(Math.abs(onScreen(60, 60, 2) - 60) < 0.2, 'uneven refresh times');
});

test('VSync draws every refresh', () => {
  assert.equal(onScreen(144, 0), 144);
});

test('on the timer, being late does not lower the average', () => {
  const pace = new Cadence();
  let drawn = 0;
  for (let now = 0; now < 10_000; now += 0.7) if (pace.due(now, 240)) drawn++;
  assert.ok(Math.abs(drawn / 10 - 240) < 1, `${drawn / 10}`);
});

test('a stall is not caught up in a burst', () => {
  const pace = new Cadence();
  pace.due(0, 100);
  let drawn = 0;
  for (let now = 500; now < 510; now += 0.1) if (pace.due(now, 100)) drawn++;
  assert.ok(drawn <= 2, `${drawn}`);
});

test('the refresh rate is read through slow frames', () => {
  const r = new Refresh();
  let now = 0;
  for (let i = 0; i < 70; i++) r.tick((now += (i % 3 ? 2 : 1) * (1000 / 144)));
  assert.ok(Math.abs(r.hz - 144) < 1, `${r.hz}`);
});
