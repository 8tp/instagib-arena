// A phone or a tablet: nothing to play with, until a controller is there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = { finger: true, points: 5, locks: 0 };
const doc = Object.assign(new EventTarget(), { pointerLockElement: null, hasFocus: () => true });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), {
    devicePixelRatio: 1, setTimeout, clearTimeout,
    matchMedia: (q: string) => ({ matches: q === '(pointer: coarse)' && page.finger, addEventListener() {}, removeEventListener() {} }),
  }),
  document: doc,
});
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get maxTouchPoints() { return page.points; }, getGamepads: () => [] } });
const { padNow } = await import('../src/pad/now');
const { byPad, touchOnly } = await import('../src/pad/touch');
const { InputManager } = await import('../src/game/input');

const pad = (there: boolean, on = there) => {
  padNow.tools = { here: () => there } as typeof padNow.tools;
  padNow.on = on;
};

test('only a touch device without a controller has nothing to play with', () => {
  padNow.tools = null; // the rest of src/pad isn't even here
  padNow.on = false;
  assert.deepEqual([touchOnly(), byPad()], [true, false]);
  pad(true);
  assert.deepEqual([touchOnly(), byPad()], [false, true]);
  pad(true, false); // a finger was the last to do something
  assert.deepEqual([touchOnly(), byPad()], [false, true]);
  pad(false); // pulled out
  assert.deepEqual([touchOnly(), byPad()], [true, false]);
  // A computer: never held back, touch screen or not, and there the mouse plays after a click.
  for (const [finger, points] of [[false, 0], [false, 10], [true, 0]] as const) {
    Object.assign(page, { finger, points });
    for (const there of [false, true]) {
      pad(there, false);
      assert.deepEqual([touchOnly(), byPad()], [false, false]);
    }
  }
  Object.assign(page, { finger: true, points: 5 });
});

test('Play under a finger starts the match, and asks for no mouse', () => {
  const start = (canvas: object) => {
    const said: boolean[] = [];
    const input = new InputManager(canvas as HTMLCanvasElement, (locked) => said.push(locked));
    input.requestLock();
    return said;
  };
  pad(true, false);
  assert.deepEqual(start({}), [true]); // an iPhone's canvas can't catch a mouse at all
  assert.ok(padNow.playing);
  pad(false); // pulled out, and Resume under the finger: nothing happens, and nothing breaks
  assert.deepEqual(start({}), []);
  pad(true, false);
  // On a computer the same press catches it, controller or not.
  page.finger = false;
  assert.deepEqual(start({ requestPointerLock: () => { page.locks++; } }), []);
  assert.ok(page.locks > 0);
  page.finger = true;
});

test('what we say about it is the same everywhere', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  for (const f of ['src/screens/Home.tsx', 'src/pages/Landing.tsx']) assert.match(read(f), /controller or (a )?keyboard and mouse/, f);
  for (const f of ['server/pages/basics.ts', 'design/marketing/wavedash-description.txt']) {
    assert.match(read(f), /a mouse and a keyboard, or (with )?a controller/, f);
    assert.doesNotMatch(read(f), /doesn't work on a phone|keyboard needed/, f);
  }
});
