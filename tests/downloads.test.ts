import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { comesFirst, goFirst, whenQuiet } from '../src/downloads';
import { soundFile } from '../src/game/sfx/files';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A line on which every file takes `ms`, and which can be cut. */
function line(ms: number) {
  const log: string[] = [];
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    log.push(`start ${url}`);
    return new Promise((done, fail) => {
      const t = setTimeout(() => { log.push(`done ${url}`); done(new Response('x')); }, ms);
      init?.signal?.addEventListener('abort', () => { clearTimeout(t); log.push(`cut ${url}`); fail(new Error('cut')); });
    });
  }) as typeof fetch;
  return log;
}

test('a sound makes way for a match and arrives after it', async () => {
  const log = line(60);
  const early = soundFile('/early');
  await pause(20);
  const done = goFirst();
  const late = soundFile('/late');
  await pause(150);
  assert.deepEqual(log, ['start /early', 'cut /early']); // stopped at once, nothing new begins
  done();
  assert.ok(await early);
  assert.ok(await late);
  assert.deepEqual(log.filter((l) => l.startsWith('done')).sort(), ['done /early', 'done /late']);
});

test('the button hands over to the match without a gap', async () => {
  const log = line(10);
  const button = goFirst();
  const sound = soundFile('/handover');
  button();
  await pause(50);
  const match = goFirst();
  await pause(400);
  assert.deepEqual(log, []);
  match();
  match(); // letting go twice counts once
  assert.ok(await sound);
});

test('a match that fails to load lets the others go on', async () => {
  line(5);
  await assert.rejects(comesFirst(Promise.reject(new Error('offline'))));
  assert.ok(await soundFile('/after-failure'));
});

test('a file that is really missing is not asked for again and again', async () => {
  let asked = 0;
  await assert.rejects(whenQuiet(async () => { asked++; throw new Error('gone'); }));
  assert.equal(asked, 1);
});
