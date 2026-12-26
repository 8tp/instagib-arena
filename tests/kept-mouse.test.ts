// The press that starts a match catches the mouse: who does, who doesn't, and that the
// cursor always comes back when it can't be used.
// Run: node --import tsx --test tests/kept-mouse.test.ts
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { Settings } from '../src/app-types';
import type { MatchConfig } from '../src/InstagibClient';

// A browser that allows it all, unless told otherwise.
const lock = { asks: 0, answer: 5, yes: true, promise: true, strict: false };
const full = { takes: 0, yes: true };
const change = (el: unknown) => { doc.pointerLockElement = el; doc.dispatchEvent(new Event('pointerlockchange')); };
const canvas = {};
const body = {
  requestPointerLock(): Promise<void> | undefined {
    lock.asks++;
    const yes = lock.yes && (!lock.strict || user.isActive || !!doc.fullscreenElement || !!doc.pointerLockElement); // strict: as Firefox
    const got = new Promise<void>((ok, no) => setTimeout(() => {
      if (yes) change(body);
      else doc.dispatchEvent(new Event('pointerlockerror'));
      if (yes) ok(); else no(new DOMException('no', 'NotAllowedError'));
    }, lock.answer));
    if (lock.promise) return got;
    got.catch(() => undefined);
    return undefined;
  },
};
const doc = Object.assign(new EventTarget(), {
  pointerLockElement: null as unknown, fullscreenElement: null as unknown, fullscreenEnabled: true, body,
  documentElement: {
    requestFullscreen: async () => { // it uses up the click, and takes its time
      user.isActive = false;
      if (full.takes) await wait(full.takes);
      if (!full.yes) throw new TypeError('no');
      doc.fullscreenElement = {};
    },
  },
  exitPointerLock: () => { setTimeout(() => change(null), 2); },
  exitFullscreen: async () => { doc.fullscreenElement = null; },
});
const win = Object.assign(new EventTarget(), { finger: false, matchMedia: () => ({ matches: win.finger }) });
const user = { isActive: true };
Object.assign(globalThis, { document: doc, window: win });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userActivation: user } });

const { askForStart, keepForStart, keepOnPress, letMouseGo, mouseComing, mouseKept, takeMouse } = await import('../src/game/kept-mouse');
const { playsAtOnce, trainingRange, withBots } = await import('../src/screens/live/starts');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const press = (type: string, key?: string) => win.dispatchEvent(Object.assign(new Event(type), { key }));

beforeEach(async () => {
  letMouseGo();
  await wait(15);
  Object.assign(lock, { asks: 0, answer: 5, yes: true, promise: true, strict: false });
  Object.assign(full, { takes: 0, yes: true });
  Object.assign(doc, { pointerLockElement: null, fullscreenElement: null, fullscreenEnabled: true });
  win.finger = false;
  user.isActive = true;
});

test('who plays at once and who waits for people', () => {
  const s = { difficulty: 'easy' } as Settings;
  const room = (more: object): MatchConfig => ({ mode: 'multiplayer', mapId: 'causeway', serverUrl: '', roomId: 'ABCD', ...more });
  for (const m of [withBots('causeway', 4, 'easy'), trainingRange(s), trainingRange(s, true), trainingRange(s, false, true), room({}), room({ pendingMap: true })]) assert.equal(playsAtOnce(m), true);
  for (const m of [room({ own: true }), room({ two: true }), { mode: 'spectator', mapId: '', serverUrl: '', roomId: 'ABCD' } as MatchConfig]) assert.equal(playsAtOnce(m), false);
});

test('a start from the press itself has it at once and hands it on', async () => {
  keepForStart();
  await wait(10);
  assert.ok(mouseKept() && doc.fullscreenElement);
  takeMouse(() => change(canvas));
  assert.equal(doc.pointerLockElement, canvas);
  await wait(420);
  assert.equal(doc.pointerLockElement, canvas);
});

test('Play: free while the server is asked, caught when the match comes, however late', async () => {
  askForStart();
  await wait(15);
  assert.equal(doc.pointerLockElement, null);
  user.isActive = false;
  keepForStart();
  await wait(10);
  assert.ok(mouseKept());
});

test('the server may be faster than the browser', async () => {
  for (const after of [0, 6]) { // before the first answer; let go already, but not yet told
    askForStart();
    await wait(after);
    keepForStart();
    await wait(30);
    assert.ok(mouseKept(), `after ${after} ms`);
    letMouseGo();
    await wait(10);
  }
});

test('the server is faster than the way into fullscreen', async () => {
  for (const strict of [false, true]) {
    lock.strict = strict;
    full.takes = 60;
    user.isActive = true;
    askForStart();
    await wait(20);
    keepForStart();
    assert.ok(mouseComing());
    await wait(15);
    assert.equal(mouseKept(), !strict, 'only Firefox has to wait for it');
    await wait(60);
    assert.ok(mouseKept() && doc.fullscreenElement && !mouseComing());
    letMouseGo();
    await wait(10);
  }
});

test('fullscreen is refused, or never answers: it goes on without', async () => {
  for (const [strict, takes, yes] of [[false, 20, false], [true, 20, false], [false, 5000, true], [true, 5000, true]] as const) {
    Object.assign(lock, { strict });
    Object.assign(full, { takes, yes });
    user.isActive = true;
    askForStart();
    await wait(10);
    keepForStart();
    await wait(takes > 1000 ? 1050 : 40);
    assert.ok(!mouseComing(), 'no longer waiting');
    assert.equal(mouseKept(), !strict); // Firefox: Play then
    letMouseGo();
    await wait(10);
  }
});

test('no match after all while fullscreen is on its way: back to a window', async () => {
  full.takes = 30;
  askForStart();
  await wait(10);
  letMouseGo();
  await wait(40);
  assert.equal(doc.fullscreenElement, null);
});

test('no match after all: the cursor is there, in a window again', async () => {
  askForStart();
  letMouseGo();
  await wait(30);
  assert.equal(doc.pointerLockElement, null);
  assert.equal(doc.fullscreenElement, null);
});

test('Esc on the way: nothing is caught, until something is pressed again', async () => {
  askForStart();
  await wait(15);
  press('keydown', 'Escape');
  keepForStart();
  await wait(10);
  assert.equal(doc.pointerLockElement, null);
  askForStart();
  await wait(15);
  doc.fullscreenElement = null; // in fullscreen the key itself never arrives
  press('fullscreenchange');
  keepForStart();
  await wait(10);
  assert.equal(doc.pointerLockElement, null);
  press('pointerdown');
  keepForStart();
  await wait(10);
  assert.ok(mouseKept());
});

test('refused or under a finger: Play as ever', async () => {
  lock.yes = false;
  keepForStart();
  await wait(10);
  let asked = false;
  takeMouse(() => { asked = true; });
  assert.ok(!mouseKept() && !asked);
  lock.asks = 0;
  win.finger = true;
  askForStart();
  keepForStart();
  assert.equal(lock.asks, 0);
});

test('a frame that forbids fullscreen: caught all the same, without it', async () => {
  doc.fullscreenEnabled = false;
  askForStart();
  await wait(15);
  keepForStart();
  await wait(10);
  assert.ok(mouseKept() && !doc.fullscreenElement);
});

test('an answer that comes when the match is open already is not kept', async () => {
  lock.answer = 40;
  keepForStart();
  takeMouse(() => assert.fail('nothing to hand on'));
  await wait(60);
  assert.equal(doc.pointerLockElement, null);
});

test('the new canvas does not get it: nobody has it', async () => {
  keepForStart();
  await wait(10);
  takeMouse(() => undefined);
  await wait(420);
  assert.equal(doc.pointerLockElement, null);
});

test('an older Safari answers without a promise', async () => {
  lock.promise = false;
  askForStart();
  await wait(20);
  assert.equal(doc.pointerLockElement, null);
  keepForStart();
  await wait(20);
  assert.ok(mouseKept());
});

test('by a link the first press does it, and Esc or a shortcut does not', async () => {
  user.isActive = false;
  keepForStart(); // it loads without a click
  assert.equal(lock.asks, 0);
  user.isActive = true;
  keepOnPress();
  press('keydown', 'Shift');
  assert.equal(lock.asks, 0);
  press('mouseup');
  await wait(10);
  assert.ok(mouseKept());
  letMouseGo();
  await wait(10);
  keepOnPress();
  press('keydown', 'Escape');
  press('mouseup');
  await wait(10);
  assert.equal(doc.pointerLockElement, null);
});
