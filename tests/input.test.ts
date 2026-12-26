// Clicks always count: presses are latched, the aim is the one at the click, a
// press at the end of the reload waits, and the server takes every honest shot.
// Run: node --import tsx --test tests/input.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptShot } from '../server/fire-gate';
import { FIRE_BUFFER_SEC, Trigger } from '../src/game/trigger';

class FakeDoc extends EventTarget {
  pointerLockElement: unknown = null;
  exitPointerLock() { this.pointerLockElement = null; }
}
const g = globalThis as unknown as Record<string, unknown>;
const doc = new FakeDoc();
const win = new EventTarget();
g.document = doc;
g.window = Object.assign(win, { devicePixelRatio: 1 });
const { InputManager } = await import('../src/game/input');
const { DEFAULT_KEYBINDS, mergeKeybinds } = await import('../src/game/constants');

const event = (type: string, props: object) => win.dispatchEvent(Object.assign(new Event(type), props));
function captured() {
  let asks = 0;
  const canvas = { requestPointerLock: () => { asks++; doc.pointerLockElement = canvas; doc.dispatchEvent(new Event('pointerlockchange')); } };
  const input = new InputManager(canvas as unknown as HTMLCanvasElement, () => {});
  input.setRawInput(false);
  input.requestLock();
  event('mousemove', { movementX: 5, movementY: 0 }); // the one stray movement after capture is dropped
  input.consumeLook();
  return { input, asks: () => asks };
}

test('"Click the arena" is only shown to somebody whose mouse was not caught', async () => {
  const no = (name: string) => new DOMException(name, name);
  const later = () => new Promise((done) => setTimeout(done));
  const refused = () => doc.dispatchEvent(new Event('pointerlockerror'));
  // What the browser does with a raw try and a plain one, and how often it is said.
  type Try = 'yes' | 'cannot' | 'not now';
  const run = async (raw: Try, plain: Try, promises = true) => {
    let said = 0;
    doc.pointerLockElement = null;
    const canvas = {
      requestPointerLock(how?: object) {
        const answer = how ? raw : plain;
        // The event comes after the answer, as in Safari.
        if (answer === 'yes') doc.pointerLockElement = canvas;
        setTimeout(answer === 'yes' ? () => doc.dispatchEvent(new Event('pointerlockchange')) : refused);
        if (!promises) return;
        return answer === 'yes' ? Promise.resolve() : Promise.reject(no(answer === 'cannot' ? 'NotSupportedError' : 'NotAllowedError'));
      },
    };
    const input = new InputManager(canvas as unknown as HTMLCanvasElement, () => {}, () => { said++; });
    input.requestLock();
    for (let i = 0; i < 4; i++) await later();
    const caught = doc.pointerLockElement === canvas;
    input.detach();
    return [caught, said];
  };
  assert.deepEqual(await run('yes', 'yes'), [true, 0]);
  assert.deepEqual(await run('cannot', 'yes'), [true, 0]); // Safari has no raw input
  assert.deepEqual(await run('cannot', 'not now'), [false, 1]);
  assert.deepEqual(await run('not now', 'not now'), [false, 1]);
  const [caught, said] = await run('not now', 'not now', false); // an older one only sends the event
  assert.ok(!caught && Number(said) > 0);
});

test('a press and release between two ticks still fires, boosts, jumps and dashes, once', () => {
  const { input } = captured();
  for (const button of [0, 2]) { event('mousedown', { button }); event('mouseup', { button }); }
  for (const code of ['Space', 'ShiftLeft']) { event('keydown', { code }); event('keyup', { code }); }
  const a = input.consume();
  assert.deepEqual([a.firePressed, a.boostPressed, a.jumpPressed, a.dashPressed], [true, true, true, true]);
  const b = input.consume();
  assert.deepEqual([b.firePressed, b.boostPressed, b.jumpPressed, b.dashPressed], [false, false, false, false]);
  input.detach();
});

test('holding is one press, key repeat included', () => {
  const { input } = captured();
  event('keydown', { code: 'Space' });
  assert.equal(input.consume().jumpPressed, true);
  event('keydown', { code: 'Space', repeat: true });
  const s = input.consume();
  assert.deepEqual([s.jump, s.jumpPressed], [true, false]);
  input.detach();
});

test('the aim at the click is kept apart from the motion after it', () => {
  const { input } = captured();
  event('mousemove', { movementX: 100, movementY: 0 });
  event('mousedown', { button: 0 });
  event('mousemove', { movementX: 300, movementY: 0 });
  const look = input.consumeLook();
  assert.ok(look.fire);
  assert.ok(Math.abs(look.fire.yaw / look.yawDelta - 0.25) < 1e-9);
  assert.equal(input.consumeLook().fire, null);
  input.detach();
});

test('clicking while captured does not capture again or lose the next movement', () => {
  const { input, asks } = captured();
  input.requestLock();
  assert.equal(asks(), 1);
  event('mousemove', { movementX: 40, movementY: 0 });
  assert.ok(input.consumeLook().yawDelta > 0);
  input.detach();
});

test('fire and boost work from a key as well as the mouse, and any action from a mouse button', () => {
  const { input } = captured();
  input.setBindings({ ...DEFAULT_KEYBINDS, fireAlt: 'KeyE', boost: 'KeyQ', dash: 'Mouse3' });
  event('keydown', { code: 'KeyE' });
  assert.equal(input.consume().firePressed, true);
  assert.ok(input.consumeLook().fire);
  event('mousedown', { button: 0 });
  assert.equal(input.consume().firePressed, true);
  event('keydown', { code: 'KeyQ' });
  event('mousedown', { button: 3 });
  const s = input.consume();
  assert.deepEqual([s.boostPressed, s.dashPressed], [true, true]);
  event('mousedown', { button: 2 });
  assert.equal(input.consume().boostPressed, false);
  input.detach();
});

test('bindings saved before fire and boost could be changed keep the mouse buttons', () => {
  const old = Object.fromEntries(Object.entries(DEFAULT_KEYBINDS).filter(([a]) => !/fire|boost|view/.test(a)));
  assert.deepEqual(mergeKeybinds({ ...old, dash: 'KeyV' }), { ...DEFAULT_KEYBINDS, dash: 'KeyV', view: '' });
});

test('losing the capture drops a press that never became a shot', () => {
  const { input } = captured();
  event('mousedown', { button: 0 });
  doc.pointerLockElement = null;
  doc.dispatchEvent(new Event('pointerlockchange'));
  assert.equal(input.consume().firePressed, false);
  assert.equal(input.consumeLook().fire, null);
  input.detach();
});

test('the trigger: now when ready, remembered at the end of the reload, dropped before that', () => {
  const t = new Trigger();
  t.clicked({ yaw: 1, pitch: 0 });
  assert.deepEqual(t.pull(true, 0), { aim: { yaw: 1, pitch: 0 } });
  t.clicked({ yaw: 2, pitch: 0 });
  assert.equal(t.pull(true, FIRE_BUFFER_SEC), null);
  assert.equal(t.pull(false, 0.01), null);
  assert.deepEqual(t.pull(false, 0), { aim: null }); // the view as it leaves, not the old click's
  assert.equal(t.pull(false, 0), null);
  assert.equal(t.pull(true, FIRE_BUFFER_SEC + 0.01), null);
  assert.equal(t.pull(false, 0), null);
  t.pull(true, 0.1);
  t.clear();
  assert.equal(t.pull(false, 0), null);
});

test('the server accepts shots 1.2 s apart that the network delays by up to 250 ms, and nothing faster on average', () => {
  let ready = 0;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let at = 0;
  for (let i = 0; i < 2000; i++) {
    at = Math.max(at, 10_000 + i * 1200 + (rnd() < 0.2 ? 250 : rnd() * 30)); // TCP keeps the order
    const next = acceptShot(ready, at);
    assert.notEqual(next, null, `shot ${i}`);
    ready = next as number;
  }
  ready = 0;
  let shots = 0;
  for (let t = 1_000_000; t < 1_120_000; t += 5) { const n = acceptShot(ready, t); if (n !== null) { ready = n; shots++; } }
  assert.ok(shots <= 101, `${shots} shots in 120 s`);
});
