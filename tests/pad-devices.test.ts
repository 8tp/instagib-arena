// The controllers with something of their own: Switch 2 Pro, Xbox Elite, DualSense Edge. The
// Switch 2's report is laid out as SDL's driver reads it, and becomes the raw gamepad that
// was measured in Chrome on a Mac (docs/controllers.md has the sources).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idOf } from '../src/pad/families';
import { glyph, padWord } from '../src/pad/glyphs';
import { padNow } from '../src/pad/now';
import { fill, Pads, reading } from '../src/pad/read';
import { BUTTONS, type PadButton } from '../src/pad/settings';
import { askUsb, greet, GREETING, onUsb, startUsb, usbLog, usbNow, type UsbDevice } from '../src/pad/usb';

const SWITCH2 = 'Switch 2 Pro Controller (Vendor: 057e Product: 2069)';
const near = (a: number, b: number, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
type Raw = Pick<Gamepad, 'mapping' | 'axes' | 'buttons'>;
const cap = (v: number): GamepadButton => ({ value: v, pressed: v > 0, touched: v > 0 });

// Report 0x09, 64 bytes with its number: buttons in 3 to 5, sticks of 12 bits from 6 on.
function report(buttons: readonly [number, number, number], sticks: readonly [number, number, number, number]): Uint8Array {
  const d = new Uint8Array(64);
  d[0] = 0x09;
  d.set(buttons, 3);
  for (const [i, from] of [[0, 6], [2, 9]] as const) {
    const [x, y] = [sticks[i], sticks[i + 1]];
    d.set([x & 255, (x >> 8) | ((y & 15) << 4), y >> 4], from);
  }
  return d;
}
// What Chrome makes of it: 21 buttons in the report's order, x and y at 0 and 1, at 3 and 5.
function chrome(d: Uint8Array): Raw {
  const stick = (n: number): [number, number] => [d[n] | ((d[n + 1] & 15) << 8), (d[n + 1] >> 4) | (d[n + 2] << 4)].map((v) => (v / 4095) * 2 - 1) as [number, number];
  const [lx, ly] = stick(6);
  const [rx, ry] = stick(9);
  return { mapping: '', axes: [lx, ly, 0, rx, 0, ry], buttons: Array.from({ length: 21 }, (_, i) => cap((d[3 + (i >> 3)] >> (i & 7)) & 1)) };
}
const REST = [2048, 2263, 2201, 2048] as const; // off the middle, as it was measured
const read = (gp: Raw, name: string) => {
  const out = reading();
  fill(out, gp, { seen: 0 }, idOf(name));
  return { axes: [...out.axes], down: BUTTONS.filter((_, i) => out.values[i] > 0.5) as PadButton[] };
};

test('Switch 2 Pro: every bit of its report is the button it is on the controller', () => {
  // From SDL_hidapi_switch2.c, by place: its B is at the bottom.
  const BITS: [byte: number, bit: number, b: PadButton][] = [
    [0, 0x01, 'a'], [0, 0x02, 'b'], [0, 0x04, 'x'], [0, 0x08, 'y'], [0, 0x10, 'rb'], [0, 0x20, 'rt'], [0, 0x40, 'menu'], [0, 0x80, 'rs'],
    [1, 0x01, 'down'], [1, 0x02, 'right'], [1, 0x04, 'left'], [1, 0x08, 'up'], [1, 0x10, 'lb'], [1, 0x20, 'lt'], [1, 0x40, 'view'], [1, 0x80, 'ls'],
    [2, 0x01, 'home'], [2, 0x02, 'touch'], [2, 0x04, 'p2'], [2, 0x08, 'p1'], [2, 0x10, 'p3'],
  ];
  for (const [byte, bit, b] of BITS) {
    const three: [number, number, number] = [0, 0, 0];
    three[byte] = bit;
    assert.deepEqual(read(chrome(report(three, REST)), SWITCH2).down, [b]);
  }
  const words = (b: PadButton) => padWord('nintendo', b);
  padNow.model = idOf(SWITCH2).model;
  assert.deepEqual([words('a'), words('b'), words('lt'), words('touch'), words('p1'), words('p2'), words('p3')], ['B', 'A', 'ZL', 'Capture', 'GL', 'GR', 'C']);
  padNow.model = '';
});

test('Switch 2 Pro: up is up, and its short way is the whole way', () => {
  const far = Math.round(0.8 * 2047);
  const up = read(chrome(report([0, 0, 0], [2048, 2048 + far, 2048, 2048])), SWITCH2).axes;
  near(up[1], -1);
  near(up[0], 0);
  const right = read(chrome(report([0, 0, 0], [2048, 2048, 2048 + far, 2048 - far])), SWITCH2).axes;
  near(right[2], 1);
  near(right[3], 1); // down
  // Further than most is still 1.
  assert.equal(read(chrome(report([0, 0, 0], [4095, 2048, 2048, 2048])), SWITCH2).axes[0], 1);
});

test('Switch 2 Pro: where it rests is the middle after a second', () => {
  const gp = { ...chrome(report([0, 0, 0], REST)), id: SWITCH2, index: 0, connected: true, timestamp: 1 };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [gp] } });
  const pads = new Pads();
  let now = 0;
  for (let i = 0; i < 90; i++) pads.poll((now += 16));
  assert.deepEqual([pads.id?.family, pads.id?.model], ['nintendo', 'switch2']);
  for (const v of pads.now.axes) near(v, 0, 0.001);
  // Once a browser knows it, its order is the usual one.
  const known = { mapping: 'standard' as const, axes: [0.5, -0.5, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => cap(i === 12 ? 1 : 0)) };
  assert.deepEqual(read(known, SWITCH2), { axes: [0.5, -0.5, 0, 0], down: ['up'] });
});

test('Elite: the paddles, where a browser has them', () => {
  const of = (n: number, i: number): Raw => ({ mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: n }, (_, k) => cap(k === i ? 1 : 0)) });
  const NAMES = ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Xbox Elite Wireless Controller Series 2 (STANDARD GAMEPAD Vendor: 045e Product: 0b22)'];
  for (const name of NAMES) assert.deepEqual([17, 18, 19, 20].flatMap((i) => read(of(21, i), name).down), ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(read(of(18, 17), 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)').down, ['touch'], 'Share stays Share');
  assert.deepEqual(read(of(18, 17), 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)').down, ['touch']);
  assert.deepEqual([idOf(NAMES[0]).model, idOf(NAMES[1]).model, idOf('54c-df2-DualSense Edge Wireless Controller').model], ['', 'elite', 'edge']);
});

test('what is on the back has a sign on every model', () => {
  for (const [model, words] of [['', ['Left SL', 'Left SR', 'Right SL', 'Right SR']], ['elite', ['Paddle 1', 'Paddle 2', 'Paddle 3', 'Paddle 4']], ['edge', ['Left Fn', 'Right Fn', 'Left back button', 'Right back button']], ['switch2', ['GL', 'GR', 'C', 'Another button']]] as const) {
    padNow.model = model;
    const all = (['p1', 'p2', 'p3', 'p4'] as const).map((b) => [padWord('xbox', b), glyph('xbox', b)] as const);
    assert.deepEqual(all.map(([w]) => w), words);
    if (model) assert.equal(new Set(all.map(([, g]) => g)).size, 4, `${model}: four different ones`); // two Joy-Con have the same two
    for (const [, g] of all) assert.doesNotMatch(g, /undefined|NaN/);
  }
  padNow.model = '';
});

// ── The greeting ──
type Said = { log: string[]; device: UsbDevice };
function made(o: { stall?: number; silent?: boolean; taken?: number; which?: [number, number] } = {}): Said {
  const log: string[] = [];
  let taken = o.taken ?? 0;
  let n = 0;
  const [vendorId, productId] = o.which ?? [0x057e, 0x2069];
  const ends = [{ endpointNumber: 2, type: 'bulk', direction: 'out' }, { endpointNumber: 2, type: 'bulk', direction: 'in' }];
  const device = {
    vendorId, productId, opened: false, configuration: null as UsbDevice['configuration'],
    async open() { log.push('open'); this.opened = true; },
    async close() { log.push('close'); this.opened = false; },
    async selectConfiguration(c: number) {
      log.push(`configuration ${c}`);
      this.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [{ endpoints: [] }] }, { interfaceNumber: 1, alternates: [{ endpoints: ends }] }] };
    },
    async claimInterface(i: number) {
      if (taken-- > 0) throw Object.assign(new Error('Unable to claim interface.'), { name: 'NetworkError' });
      log.push(`claim ${i}`);
    },
    async releaseInterface(i: number) { log.push(`release ${i}`); },
    async transferOut(to: number, data: BufferSource) {
      const d = data as Uint8Array;
      assert.deepEqual([to, d[1], d[2], d[4], d[5], d[6], d[7]], [2, 0x91, 0, 0, d.length - 8, 0, 0], 'a command says how long it is');
      if (++n === o.stall) return { status: 'stall' };
      log.push([d[0], d[3]].map((b) => b.toString(16).padStart(2, '0')).join('/'));
      return { status: 'ok' };
    },
    transferIn: async () => (o.silent ? new Promise<never>(() => undefined) : { status: 'ok', data: new DataView(new Uint8Array([1, 1, 0, 1]).buffer) }),
    async clearHalt() { log.push('clear'); },
  };
  return { log, device };
}
const ALL = GREETING.map(([a, b]) => [a, b].map((x) => x.toString(16).padStart(2, '0')).join('/'));

test('Switch 2 Pro: the greeting, in its order, and nothing is kept', async () => {
  const { log, device } = made();
  await greet(device, 0);
  assert.deepEqual(log, ['open', 'configuration 1', 'claim 1', ...ALL, 'release 1', 'close']);
  assert.deepEqual(ALL.slice(-2), ['03/0a', '03/0d'], 'which report comes before “go”');
  // It may not answer at all: every command is said anyway.
  const quiet = made({ silent: true });
  await greet(quiet.device, 0, 5);
  assert.deepEqual(quiet.log.slice(3, -2), ALL);
  // One that isn't taken ends it, and leaves nothing open.
  const stuck = made({ stall: 3 });
  await assert.rejects(greet(stuck.device, 0), /11 01: stall/);
  assert.deepEqual(stuck.log.slice(-3), ['clear', 'release 1', 'close']);
});

test('Switch 2 Pro: asked for once, then by itself', async () => {
  const usb = Object.assign(new EventTarget(), { asked: [] as unknown[], has: [] as UsbDevice[], getDevices: async () => usb.has, requestDevice: async (how: unknown) => { usb.asked.push(how); return usb.has[0]; } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { usb } });
  const told: string[] = [];
  const stop = onUsb(() => told.push(usbNow()));
  const until = async (what: string) => { for (let i = 0; i < 400 && usbNow() !== what; i++) await new Promise((r) => setTimeout(r, 10)); assert.equal(usbNow(), what); };
  const here = (name: string, device: UsbDevice) => usb.dispatchEvent(Object.assign(new Event(name), { device }));

  const one = made();
  usb.has = [one.device];
  assert.equal(await askUsb(), true);
  assert.deepEqual(usb.asked, [{ filters: [{ vendorId: 0x057e, productId: 0x2069 }] }], 'nothing else can be picked');
  assert.deepEqual(told, ['opens', 'on']);

  // The next visit: no window. Something else that is plugged in is left alone.
  const other = made({ which: [0x057e, 0x2009] });
  const two = made();
  usb.has = [two.device, other.device];
  startUsb();
  startUsb();
  await until('opens');
  await until('on');
  assert.equal(two.log.filter((x) => x === '03/0d').length, 1, 'once');
  here('connect', other.device);
  assert.deepEqual(other.log, []);
  here('disconnect', two.device);
  assert.equal(usbNow(), 'ready');

  // Another tab holds it for a moment: the second try gets it.
  const late = made({ taken: 1 });
  here('connect', late.device);
  await until('on');
  assert.ok(late.log.includes('03/0d'));
  // Another program holds it for good.
  const lost = made({ taken: 9 });
  here('connect', lost.device);
  await until('busy');
  assert.deepEqual(lost.log.filter((x) => x === 'close').length, 2);
  assert.ok(usbLog.some((l) => l.includes('Unable to claim interface')));
  assert.equal(usb.asked.length, 1);
  stop();
});
