// The controller, without one: sticks, triggers, buttons, settings, signs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gyroKind, idOf } from '../src/pad/families';
import { signButton } from '../src/pad/glyphs';
import { pressed, Rest, walk } from '../src/pad/look';
import { Pads, fill, reading } from '../src/pad/read';
import { actionsOf, at, bindTo, BUTTONS, cleanPad, DEFAULT_BINDS, DEFAULT_PAD, PAD_ACTIONS, PAD_LIMITS, type PadButton } from '../src/pad/settings';
import { cost, type Box } from '../src/pad/where';

type Fake = { id: string; index: number; connected: boolean; mapping: string; axes: number[]; buttons: { pressed: boolean; value: number }[] };
const pad = (id = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index = 0): Fake => ({
  id, index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: BUTTONS.slice(0, 18).map(() => ({ pressed: false, value: 0 })),
});
const slots: (Fake | null)[] = [null, null, null, null];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => slots } });
const down = (p: Fake, b: PadButton, value = 1) => { p.buttons[at(b)] = { pressed: value > 0, value }; };

test('who made it: the names Chrome, Safari and Firefox give', () => {
  const names: [string, string, number][] = [
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox', 0],
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox', 0x0b13],
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'playstation', 0x0ce6],
    ['54c-9cc-Wireless Controller', 'playstation', 0x09cc],
    ['057e-2009-Pro Controller', 'nintendo', 0x2009],
    ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'nintendo', 0x2009],
    ['USB Joystick', 'xbox', 0],
  ];
  for (const [name, family, product] of names) assert.deepEqual([idOf(name).family, idOf(name).product], [family, product], name);
  assert.deepEqual([gyroKind(0x054c, 0x0ce6), gyroKind(0x054c, 0x09cc), gyroKind(0x057e, 0x2009), gyroKind(0x045e, 0x0b13)], ['dualsense', 'dualshock4', 'switch', null]);
});

test('an old stick that rests beside the middle is in the middle; a thumb is not', () => {
  const r = new Rest();
  for (let i = 0; i < 90; i++) r.see(0.07, -0.03, 1 / 60);
  assert.deepEqual([r.x, r.y], [0.07, -0.03]);
  const t = new Rest();
  for (let i = 0; i < 600; i++) t.see(0.08 + 0.012 * Math.sin(i), 0, 1 / 60);
  assert.equal(t.x, 0, 'somebody aims finely there');
});

test('walking: all the way from about 90 %, never more, and no drift', () => {
  const o = { x: 0, y: 0 };
  walk(0, -0.93, 0.12, o);
  assert.deepEqual([o.x, o.y], [0, 1]);
  walk(0.08, 0.05, 0.12, o);
  assert.ok(Math.hypot(o.x, o.y) === 0);
  for (let a = 0; a < 6.3; a += 0.05) for (const r of [0.3, 0.8, 1, 1.4]) {
    walk(Math.cos(a) * r, Math.sin(a) * r, 0.12, o);
    assert.ok(Math.hypot(o.x, o.y) <= 1.006);
  }
});

test('a slow pull with a trembling finger is one shot', () => {
  let was = false;
  let shots = 0;
  for (let i = 0; i <= 400; i++) {
    const v = Math.max(0, Math.min(1, i / 400 + 0.04 * Math.sin(i * 1.7)));
    const on = pressed(v, was, 0.35);
    if (on && !was) shots++;
    was = on;
  }
  assert.equal(shots, 1);
});

test('two pads: the one used last counts; when it goes, the other one does', () => {
  const [a, b] = [pad(), pad('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 1)];
  const pads = new Pads();
  pads.poll(0);
  assert.deepEqual([pads.here, pads.touched], [false, false]);
  slots[0] = a;
  slots[1] = b;
  down(b, 'a');
  pads.poll(16);
  assert.deepEqual([pads.id?.family, pads.touched, pads.down], ['playstation', true, 1 << at('a')]);
  pads.poll(32);
  assert.equal(pads.touched, false, 'held is not news');
  down(a, 'rt', 0.9);
  pads.poll(48);
  assert.deepEqual([pads.id?.family, pads.down], ['xbox', 1 << at('rt')]);
  slots[0] = null;
  pads.poll(64);
  assert.deepEqual([pads.id?.family, pads.here], ['playstation', true]);
  slots[1] = null;
  pads.poll(80);
  assert.deepEqual([pads.here, pads.down, Math.max(...pads.now.axes)], [false, 0, 0], 'nobody keeps running');
});

test('Firefox on Linux gives Xbox pads in another order', () => {
  const out = reading();
  const seen = { seen: 0 };
  const buttons = Array.from({ length: 11 }, (_, i) => ({ pressed: i === 7, touched: false, value: i === 7 ? 1 : 0 }));
  fill(out, { mapping: '', axes: [0.5, 0, 0, -0.25, 1, 0, 0, -1], buttons } as unknown as Gamepad, seen);
  assert.deepEqual([...out.axes], [0.5, 0, -0.25, 1]);
  assert.deepEqual([out.values[at('menu')], out.values[at('up')], out.values[at('lt')], out.values[at('rt')]], [1, 1, 0, 0], 'triggers that never moved are not half pulled');
  fill(out, { mapping: '', axes: [0, 0, -1, 0, 0, -1, 0, 0], buttons } as unknown as Gamepad, seen);
  fill(out, { mapping: '', axes: [0, 0, 1, 0, 0, 0, 0, 0], buttons } as unknown as Gamepad, seen);
  assert.deepEqual([out.values[at('lt')], out.values[at('rt')]], [1, 0.5]);
});

test('settings: whatever comes in, something that works comes out', () => {
  assert.deepEqual(cleanPad(undefined), DEFAULT_PAD);
  for (const bad of [null, 7, 'x', [], { turn: NaN, tilt: Infinity, edge: '9', curve: null, dead: {}, full: '1', edgeRise: NaN, zoom: [], assist: 1, binds: 5, symbols: 'sega', gyroWhen: 1, rumble: 'yes' }]) assert.deepEqual(cleanPad(bad), DEFAULT_PAD);
  const c = cleanPad({ turn: 1e9, dead: -4, trigger: 0, binds: { fire: ['rt', 'rt'], boost: ['rt', '<b>'], jump: 'a', dash: [] }, symbols: 'nintendo' });
  assert.deepEqual([c.turn, c.dead, c.trigger, c.symbols], [PAD_LIMITS.turn[1], 0, PAD_LIMITS.trigger[0], 'nintendo']);
  assert.deepEqual([c.binds.fire, c.binds.boost], [['rt', ''], ['', '']]);
  assert.deepEqual(c.binds.jump, DEFAULT_BINDS.jump, 'one that is new gets its usual buttons');
  assert.deepEqual(cleanPad(c), c);
});

test('every button does one thing, and a changed one swaps with whoever had it', () => {
  const all = PAD_ACTIONS.flatMap(({ id }) => DEFAULT_BINDS[id]).filter(Boolean);
  assert.equal(new Set(all).size, all.length);
  const { binds, moved } = bindTo(DEFAULT_BINDS, 'jump', 1, 'x');
  assert.deepEqual([binds.jump, binds.center, moved], [['lb', 'x'], ['a', ''], 'center']);
  const back = bindTo(binds, 'jump', 1, 'a');
  assert.deepEqual(back.binds, DEFAULT_BINDS);
  assert.equal(actionsOf(bindTo(DEFAULT_BINDS, 'pause', 0, '').binds)[at('menu')], 'pause', 'there is always a way to the menu');
});

test('a sign shows the button that does it: their own, by family, in a match or not', () => {
  const b = bindTo(DEFAULT_BINDS, 'dash', 0, 'x').binds;
  assert.deepEqual([signButton('dash', 'xbox', b, true), signButton('fire', 'xbox', b, true)], ['x', 'rt']);
  assert.deepEqual([signButton('Space', 'xbox', b, false), signButton('Space', 'nintendo', b, false)], ['a', 'b'], 'yes is at the right on a Switch pad');
  assert.deepEqual([signButton('Esc', 'xbox', b, true), signButton('Esc', 'xbox', b, false), signButton('Esc', 'nintendo', b, false)], ['menu', 'b', 'a']);
  assert.deepEqual((['1', '2', '3', '4'] as const).map((n) => signButton(n, 'xbox', b, true)), ['left', 'up', 'right', 'down']);
  assert.deepEqual([signButton('1', 'xbox', b, false), signButton('Enter', 'xbox', b, false), signButton('Enter', 'xbox', b, true)], [null, null, 'y']);
});

test('what lies next: in line before near, and never what is behind', () => {
  const box = (left: number, top: number, w = 100, h = 40): Box => ({ left, top, right: left + w, bottom: top + h });
  const from = box(200, 200);
  assert.equal(cost(from, box(200, 100), 'down', 250), Infinity);
  assert.equal(cost(from, box(320, 205), 'down', 250), Infinity, 'beside it');
  assert.ok(cost(from, box(200, 400), 'down', 250) < cost(from, box(420, 260), 'down', 250));
  assert.ok(cost(from, box(200, 260), 'down', 250) < cost(from, box(200, 320), 'down', 250));
  assert.ok(cost(from, box(320, 200), 'right', 220) < cost(from, box(320, 260), 'right', 220));
});

test('small buttons on a big one (a picture in Settings): to them, between them, and off again', () => {
  const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });
  const all = { picture: box(296, 112, 500, 282), street: box(308, 342, 93, 40), size: box(719, 342, 65, 40), tab: box(44, 218, 200, 44), plus: box(424, 424, 116, 100), slider: box(880, 194, 516, 22) };
  const go = (at: keyof typeof all, way: 'up' | 'down' | 'left' | 'right') => {
    const f = all[at];
    const line = way === 'up' || way === 'down' ? (f.left + f.right) / 2 : (f.top + f.bottom) / 2;
    const found = Object.entries(all).filter(([k]) => k !== at).map(([k, b]) => [cost(f, b, way, line, true), k] as const).sort((a, b) => a[0] - b[0])[0];
    return found[0] < Infinity ? found[1] : null;
  };
  assert.deepEqual([go('picture', 'left'), go('picture', 'right'), go('picture', 'down'), go('street', 'up')], ['street', 'size', 'plus', 'picture']);
  assert.deepEqual([go('street', 'left'), go('size', 'right'), go('size', 'down')], ['tab', 'slider', 'plus']);
  assert.equal(cost(all.picture, all.street, 'left', 253), Infinity, 'a list and what is in it are no such pair');
});

test('nothing in here can send anything, and only the assist knows where somebody stands', () => {
  const files = readdirSync('src/pad', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 15);
  for (const f of files) {
    const text = readFileSync(`src/pad/${f}`, 'utf8');
    assert.doesNotMatch(text, /\b(fetch|apiFetch|sendBeacon|WebSocket|XMLHttpRequest|localStorage)\b/, f);
    const from = [...text.matchAll(/from '((?:\.\.\/)+[^']+)'/g)].map((x) => x[1]).filter((x) => x.includes('/game/'));
    assert.deepEqual(from.filter((x) => !/\/game\/(audio|stick-look|constants)$/.test(x)), { 'assist.ts': ['../game/pull'], 'now.ts': ['../game/netcodec'], 'trail.ts': ['../game/netcodec'], 'hands.ts': ['../game/netcodec'], 'tryout.ts': ['../game/pull'] }[f] ?? [], f);
    if (!/^(assist|now|hands|tryout)\.ts$/.test(f)) assert.doesNotMatch(text, /assist'/, f);
  }
});
