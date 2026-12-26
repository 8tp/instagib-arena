// Gyro: what the controllers send, as bytes laid out the way Linux's hid-playstation and
// the notes on the Switch's protocol describe them, and what the view makes of it. Bytes
// made here, not recorded from a controller: docs/controllers.md says what that leaves open.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Motion } from '../src/pad/gyro/motion';
import { Sensor, type HidDevice } from '../src/pad/gyro/hid';
import { dualsense, dualshock4, moved, sonyScale, switchPad, switchScale, switchSensor, switchStick, type Moved } from '../src/pad/gyro/reports';
import { at, DEFAULT_PAD, type PadButton } from '../src/pad/settings';

const near = (a: number, b: number, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const downs = (m: Moved, ...b: PadButton[]) => assert.deepEqual([...m.values].map((v, i) => (v ? i : -1)).filter((i) => i >= 0 && i !== at('lt') && i !== at('rt')), b.map(at).sort((x, y) => x - y));

// A DualSense: `s` bytes before the part both ways of sending share.
function ds5(s: number, size: number, o: { sticks?: number[]; triggers?: number[]; buttons?: number[]; gyro?: number[]; accel?: number[]; clock?: number }): DataView {
  const d = new DataView(new ArrayBuffer(size));
  (o.sticks ?? [128, 128, 128, 128]).forEach((v, i) => d.setUint8(s + i, v));
  (o.triggers ?? [0, 0]).forEach((v, i) => d.setUint8(s + 4 + i, v));
  (o.buttons ?? [8, 0, 0]).forEach((v, i) => d.setUint8(s + 7 + i, v));
  (o.gyro ?? [0, 0, 0]).forEach((v, i) => d.setInt16(s + 15 + 2 * i, v, true));
  (o.accel ?? [0, 8192, 0]).forEach((v, i) => d.setInt16(s + 21 + 2 * i, v, true));
  d.setUint32(s + 27, o.clock ?? 0, true);
  return d;
}

test('DualSense: by cable and over Bluetooth the same, byte for byte', () => {
  for (const [id, s, size] of [[0x01, 0, 63], [0x31, 1, 77]] as const) {
    const m = moved();
    const d = ds5(s, size, { sticks: [255, 128, 0, 191], triggers: [0, 255], buttons: [0x28, 0x02, 0x02], gyro: [1638, -164, 0], accel: [0, 8192, 0], clock: 3_000_000 });
    assert.equal(dualsense(id, d, sonyScale(null, false), m), true);
    assert.deepEqual([m.axes[0], m.axes[2], m.clock], [1, -1, 3_000_000]);
    near(m.axes[1], 0, 0.01);
    near(m.axes[3], 0.5, 0.01);
    assert.deepEqual([m.values[at('lt')], m.values[at('rt')]], [0, 1]);
    downs(m, 'a', 'rb', 'touch');
    near(m.gyro[0], 100, 0.1);
    near(m.gyro[1], -10, 0.1);
    near(m.accel[1], 1, 0.001);
  }
  assert.equal(dualsense(0x01, new DataView(new ArrayBuffer(9)), sonyScale(null, false), moved()), false, 'the short report over Bluetooth has no sensor');
});

test('DualShock 4: the same, with its own order', () => {
  for (const [id, s, size] of [[0x01, 0, 63], [0x11, 2, 77]] as const) {
    const d = new DataView(new ArrayBuffer(size));
    [128, 0, 128, 128, 0x42, 0x01, 0x01, 128, 0].forEach((v, i) => d.setUint8(s + i, v)); // right, circle, L1, PS
    d.setUint16(s + 9, 188, true);
    [0, 1638, 0, 0, 0, 8192].forEach((v, i) => d.setInt16(s + 12 + 2 * i, v, true));
    const m = moved();
    assert.equal(dualshock4(id, d, sonyScale(null, false), m), true);
    downs(m, 'right', 'b', 'lb', 'home');
    assert.deepEqual([m.axes[1], m.clock], [-1, 188]);
    near(m.values[at('lt')], 0.5, 0.01);
    near(m.gyro[1], 100, 0.1);
    near(m.accel[2], 1, 0.001);
  }
});

test('a PlayStation pad’s own measure is used, nonsense is not', () => {
  const d = new DataView(new ArrayBuffer(41));
  const v = [3, -2, 1, 8800, -8800, 8700, -8700, 8900, -8900, 540, 540, 8192, -8192, 8200, -8184, 8300, -8300];
  v.forEach((x, i) => d.setInt16(1 + 2 * i, x, true));
  const c = sonyScale(d, false);
  near(c.gyro[0] * 8800, 540, 0.5);
  near(c.accel0[1], 8, 0.01);
  v.forEach((_, i) => d.setInt16(1 + 2 * i, 77, true));
  assert.deepEqual(sonyScale(d, false), sonyScale(null, false));
});

test('Switch: buttons by place, sticks of twelve bits, three looks at the sensor', () => {
  const d = new DataView(new ArrayBuffer(48));
  d.setUint8(2, 0x04 | 0x80); // Nintendo's B, at the bottom, and ZR
  d.setUint8(3, 0x20); // Capture
  d.setUint8(4, 0x02); // up
  [2048 & 255, (2048 >> 8) | ((3600 & 15) << 4), 3600 >> 4].forEach((b, i) => d.setUint8(5 + i, b)); // left stick up
  [2048 & 255, (2048 >> 8) | ((2048 & 15) << 4), 2048 >> 4].forEach((b, i) => d.setUint8(8 + i, b));
  for (let n = 0; n < 3; n++) [0, 0, 4096, 0, 0, 1429].forEach((x, i) => d.setInt16(12 + 12 * n + 2 * i, x, true)); // flat, turned to the left
  const m = moved();
  assert.equal(switchPad(0x30, d, switchScale(), m), true);
  downs(m, 'a', 'touch', 'up');
  assert.deepEqual([m.values[at('rt')], m.axes[1], m.n], [1, -1, 3]);
  near(m.accel[1], 1, 0.001);
  for (let n = 0; n < 3; n++) near(m.gyro[3 * n + 1], 100, 0.2);
});

test('Switch: its memory puts sensor and sticks right, an empty one changes nothing', () => {
  const c = switchScale();
  switchSensor(c, new DataView(new Uint8Array(24).fill(255).buffer));
  assert.deepEqual(c, switchScale());
  assert.equal(switchStick(new DataView(new Uint8Array(9).fill(255).buffer), false), null);
  const s = new DataView(new ArrayBuffer(24));
  [0, 0, 0, 16384, 16384, 16384, 12, -9, 4, 13371 + 12, 13371 - 9, 13371 + 4].forEach((x, i) => s.setInt16(2 * i, x, true));
  switchSensor(c, s);
  assert.deepEqual(c.gyro0, [12, -9, 4]);
  near(c.gyro[0] * 13371, 936, 0.001);
});

// ── From turning the pad to turning the view ──
const feed = (m: Motion, gyro: number[], accel: number[], seconds: number, noise = 0, hz = 250) => {
  const r = moved();
  r.n = 1;
  for (let i = 0; i < seconds * hz; i++) {
    for (let a = 0; a < 3; a++) {
      r.gyro[a] = gyro[a] + noise * Math.sin(i * (1.3 + a));
      r.accel[a] = accel[a] + noise * 0.01 * Math.cos(i * (1.1 + a));
    }
    m.see(r, 1 / hz, 0.35);
  }
};
const deg = (v: number) => (v * 180) / Math.PI;

test('turn it 10 degrees, look 10 degrees, flat like on a table or upright like a wheel', () => {
  for (const [name, gyro, accel] of [['flat', [0, -20, 0], [0, 1, 0]], ['upright', [0, 0, -20], [0, 0, 1]], ['between', [0, -20 * Math.SQRT1_2, -20 * Math.SQRT1_2], [0, Math.SQRT1_2, Math.SQRT1_2]]] as const) {
    const m = new Motion();
    feed(m, [...gyro], [...accel], 0.5, 1);
    near(deg(m.yaw), 10, 0.25);
    near(deg(m.pitch), 0, 0.2);
    assert.ok(name);
  }
  const up = new Motion();
  feed(up, [20, 0, 0], [0, 1, 0], 0.5, 1);
  near(deg(up.pitch), -10, 0.25);
});

test('the same turn in 250 or 60 reports a second is the same turn', () => {
  const [a, b] = [250, 60].map((hz) => { const m = new Motion(); feed(m, [0, -40, 0], [0, 1, 0], 1, 0, hz); return deg(m.yaw); });
  near(a, b, 0.7);
  near(a, 40, 0.7);
});

test('a sensor that drifts puts itself right on the table, and not in the hands', () => {
  const m = new Motion();
  feed(m, [0.4, 1.3, -0.6], [0, 1, 0], 2, 0.1);
  assert.equal(m.still, true);
  near(m.off[1], 1.3, 0.05);
  m.clear();
  feed(m, [0.4, 1.3, -0.6], [0, 1, 0], 5, 0.1);
  near(deg(m.yaw), 0, 0.02);
  const hands = new Motion();
  feed(hands, [0, 1.3, 0], [0, 1, 0], 3, 1.2);
  assert.deepEqual([...hands.off], [0, 0, 0]);
});

test('“now” waits for a still moment, and says when there was none', async () => {
  const m = new Motion();
  const done = m.calibrate();
  feed(m, [2, 2, 2], [0, 1, 0], 1.2, 0.1);
  assert.equal(await done, true);
  const never = m.calibrate();
  feed(m, [0, 20, 0], [0, 1, 0], 7, 5);
  assert.equal(await never, false);
});

test('small movements get through: slower below a trembling hand’s speed, never stopped', () => {
  const m = new Motion();
  feed(m, [0, -1, 0], [0, 1, 0], 0.5, 0.8);
  assert.ok(deg(m.yaw) > 0.15 && deg(m.yaw) < 0.5, `${deg(m.yaw)}`);
});

test('a click keeps where the pad pointed when it went down', () => {
  const m = new Motion();
  const r = moved();
  r.n = 1;
  r.accel[1] = 1;
  r.gyro[1] = -100;
  for (let i = 0; i < 20; i++) {
    r.values[at('rt')] = i >= 10 ? 1 : 0;
    m.see(r, 0.004, 0.35);
  }
  assert.equal(m.taps, 1 << at('rt'));
  near(m.yawAt[at('rt')] / m.yaw, 11 / 20, 0.01);
});

// ── The line itself, with a device made here ──
class Device extends EventTarget {
  opened = false;
  asked: number[] = [];
  answers = true;
  timer: ReturnType<typeof setInterval> | null = null;
  constructor(readonly vendorId: number, readonly productId: number, readonly long: number, readonly report: () => [number, DataView]) { super(); }
  readonly productName = 'made of code';
  get collections() { return [{ usagePage: 1, usage: 5, inputReports: [{ reportId: 1 }, { reportId: this.long }] }]; }
  open() { this.opened = true; return Promise.resolve(); }
  close() { this.opened = false; clearInterval(this.timer!); return Promise.resolve(); }
  sendReport() { return Promise.resolve(); }
  receiveFeatureReport(id: number) {
    this.asked.push(id);
    if (this.answers) this.timer = setInterval(() => {
      const [reportId, data] = this.report();
      this.dispatchEvent(Object.assign(new Event('inputreport'), { reportId, data }));
    }, 4);
    return Promise.resolve(new DataView(new ArrayBuffer(41)));
  }
}

test('a DualSense over Bluetooth: asked for its measure, then the whole pad comes over this line', async () => {
  let clock = 0;
  const device = new Device(0x054c, 0x0ce6, 0x31, () => [0x31, ds5(1, 77, { buttons: [0x28, 0, 0], sticks: [255, 128, 128, 128], gyro: [0, -1638, 0], clock: (clock += 12_000) })]);
  const s = new Sensor(device as unknown as HidDevice, 'dualsense');
  await s.open();
  assert.deepEqual([device.asked, s.long, s.live()], [[0x05], true, true]);
  await new Promise((r) => setTimeout(r, 60));
  const out = moved();
  s.copy(out);
  assert.deepEqual([out.axes[0], out.values[at('a')]], [1, 1]);
  assert.ok(s.motion.yaw > 0);
  await s.close();
  assert.deepEqual([s.live(), device.opened], [false, false]);
});

test('a pad that says nothing is given up after two seconds, not waited for', async () => {
  const device = new Device(0x054c, 0x0ce6, 0x31, () => [0x31, ds5(1, 77, {})]);
  device.answers = false;
  await assert.rejects(new Sensor(device as unknown as HidDevice, 'dualsense').open());
});

test('a DualSense Edge’s back buttons come without gyro aim, and either one keeps the line', async () => {
  const device = new Device(0x054c, 0x0df2, 0x31, () => [0x31, ds5(1, 77, { buttons: [0x08, 0, 0x40] })]);
  const hid = Object.assign(new EventTarget(), { getDevices: () => Promise.resolve([device]), requestDevice: () => Promise.resolve([device]) });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hid } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setInterval: () => 0 } });
  const { askGyro, gyroNow, gyroOff, gyroSetup, look } = await import('../src/pad/gyro/setup');
  const pads = { id: { vendor: 0x054c, product: 0x0df2, sure: true }, line: null as Sensor | null };
  let set = { ...DEFAULT_PAD, backs: true };
  let failed = 0;
  gyroSetup(pads as never, { turned: null } as never, () => set, () => { failed++; });
  for (let i = 0; i < 100 && gyroNow() !== 'on'; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(gyroNow(), 'on');
  await new Promise((r) => setTimeout(r, 30));
  const out = moved();
  pads.line!.copy(out);
  assert.deepEqual([out.values[at('p3')], out.values[at('p4')], failed], [1, 0, 0]); // the left one on its back
  // Gyro on and off again: the back buttons stay.
  assert.equal(await askGyro(), true);
  gyroOff(true);
  look();
  assert.equal(pads.line?.live(), true);
  await pads.line!.close();
  set = { ...DEFAULT_PAD };
  gyroOff(false);
  await new Promise((r) => setTimeout(r, 20));
  look();
  assert.deepEqual([pads.line, gyroNow()], [null, 'ready']);
});
