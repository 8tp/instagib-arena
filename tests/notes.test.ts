// News in the menu: one after another, and never over an open dialog.
//   node --import tsx --test tests/notes.test.ts
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

mock.timers.enable({ apis: ['setTimeout'] });
Object.assign(globalThis, {
  window: { addEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: NodeJS.Timeout) => clearTimeout(t) },
});
const { getToasts, openLayer } = await import('../src/deck-core');
const { tell } = await import('../src/notes');

const pass = (ms: number) => { for (let t = 0; t < ms; t += 10) mock.timers.tick(10); }; // in steps: a timer may start the next one
const up = () => getToasts().filter((t) => !t.leaving).map((t) => t.text);
const seen: string[] = [];
const note = (text: string) => ({ text, sound: 'none' as const, seen: () => void seen.push(text) });

test('two notes wait for the dialog and come after it, one at a time', () => {
  const close = openLayer({ covers: true });
  tell([note('Unboxing'), note('Clocked In')]);
  pass(10_000);
  assert.deepEqual(up(), []);
  close();
  pass(500);
  assert.deepEqual(up(), ['Unboxing']);
  pass(2_700);
  assert.deepEqual(up(), ['Clocked In']);
  pass(3_000);
  assert.deepEqual(up(), []);
  assert.deepEqual(seen.splice(0), ['Unboxing', 'Clocked In']);
});

test('a dialog that opens over a note takes it away; it comes again if nobody could read it', () => {
  tell([note('Unboxing'), note('Clocked In')]);
  pass(300);
  assert.deepEqual(up(), ['Unboxing']);
  const close = openLayer({ covers: true });
  assert.deepEqual(up(), []);
  pass(5_000);
  assert.deepEqual(seen, []);
  close();
  pass(1_700);
  assert.deepEqual(up(), ['Unboxing']);
  assert.deepEqual(seen, ['Unboxing']);
  const again = openLayer({ covers: true }); // read by now
  pass(200);
  again();
  pass(500);
  assert.deepEqual(up(), ['Clocked In']);
  pass(5_000);
  seen.length = 0;
});

test('a page is no dialog, and what is taken back is not said', () => {
  const leave = openLayer({ covers: false });
  const back = tell([note('Unboxing'), note('Clocked In')]);
  pass(10);
  assert.deepEqual(up(), ['Unboxing']);
  back(); // a match starts
  pass(10_000);
  assert.deepEqual(seen, ['Unboxing']);
  leave();
});
