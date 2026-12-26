import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv('cleanup');

test('a database error in a cleanup timer stays inside that timer', async (t) => {
  const ticks: (() => void)[] = [];
  const interval = setInterval;
  t.mock.method(globalThis, 'setInterval', (fn: () => void, ms: number) => {
    ticks.push(fn);
    return interval(fn, ms);
  });
  await import('../server/weekly');
  await import('../server/password-reset');
  const { startWriteBuffer } = await import('../server/write-buffer');
  startWriteBuffer(() => false);
  const { sqlite } = await import('../server/sqlite');
  sqlite.close();
  const errors = t.mock.method(console, 'error', () => {});
  for (const tick of ticks) assert.doesNotThrow(tick);
  assert.ok(errors.mock.callCount() >= 4); // sessions, links, tapes and checkpoint
});
