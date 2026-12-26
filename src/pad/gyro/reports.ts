// What the pads with a sensor send, byte by byte: sticks, triggers, buttons and the
// movement of the pad. Bytes in, numbers out, nothing else, so it can be tested without a
// pad. From public descriptions: Linux's hid-playstation and hid-nintendo, Chromium's
// device/gamepad, SDL, and the notes on the Switch's protocol by dekuNukem.
// `d` is a report without its id, as WebHID gives it.
//
// The pad's own axes, the same for all: x to the right, y up out of its face, z towards
// you. Turning is counted against the clock, seen from the end of the axis: x more is the
// nose up, y more is to the left.
import { reading, type Reading } from '../read';
import { at, type PadButton } from '../settings';

export type Moved = Reading & {
  n: number; // how many looks at the sensor are in it, oldest first
  gyro: Float64Array; // °/s, x y z each
  accel: Float64Array; // g; lying flat: 0 1 0
  clock: number; // the pad's own, in its own steps
};
export const moved = (): Moved => ({ ...reading(), n: 0, gyro: new Float64Array(9), accel: new Float64Array(9), clock: 0 });

// Three axes: what it says at rest, and how much one step is.
export type Scale = { gyro0: number[]; gyro: number[]; accel0: number[]; accel: number[] };

const set = (o: Reading, b: PadButton, on: number): void => { o.values[at(b)] = on ? 1 : 0; };
const i16 = (d: DataView, i: number): number => d.getInt16(i, true);
const HAT: readonly (readonly PadButton[])[] = [['up'], ['up', 'right'], ['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up']];
function hat(o: Reading, v: number): void {
  for (const b of ['up', 'down', 'left', 'right'] as const) set(o, b, 0);
  for (const b of HAT[v & 15] ?? []) set(o, b, 1);
}
const stick = (v: number): number => Math.max(-1, Math.min(1, (v - 127.5) / 127.5));
function sensor(o: Moved, d: DataView, gyro: number, accel: number, c: Scale): void {
  for (let i = 0; i < 3; i++) {
    o.gyro[i] = (i16(d, gyro + 2 * i) - c.gyro0[i]) * c.gyro[i];
    o.accel[i] = (i16(d, accel + 2 * i) - c.accel0[i]) * c.accel[i];
  }
  o.n = 1;
}

// ── DualSense, and the Edge ──
// By cable report 0x01; over Bluetooth 0x31, which it sends once its calibration was asked
// for (before that a short 0x01 without a sensor).
export const DUALSENSE_CLOCK = { step: 1 / 3e6, wrap: 2 ** 32 };
export function dualsense(id: number, d: DataView, c: Scale, o: Moved): boolean {
  const s = id === 0x31 && d.byteLength >= 76 ? 1 : id === 0x01 && d.byteLength >= 62 ? 0 : -1;
  if (s < 0) return false;
  for (let i = 0; i < 4; i++) o.axes[i] = stick(d.getUint8(s + i));
  o.values[at('lt')] = d.getUint8(s + 4) / 255;
  o.values[at('rt')] = d.getUint8(s + 5) / 255;
  const [a, b, e] = [d.getUint8(s + 7), d.getUint8(s + 8), d.getUint8(s + 9)];
  hat(o, a);
  face(o, a);
  set(o, 'lb', b & 1); set(o, 'rb', b & 2);
  set(o, 'view', b & 16); set(o, 'menu', b & 32); set(o, 'ls', b & 64); set(o, 'rs', b & 128);
  set(o, 'home', e & 1); set(o, 'touch', e & 2);
  set(o, 'p1', e & 16); set(o, 'p2', e & 32); set(o, 'p3', e & 64); set(o, 'p4', e & 128); // the Edge's
  sensor(o, d, s + 15, s + 21, c);
  o.clock = d.getUint32(s + 27, true);
  return true;
}
const face = (o: Reading, v: number): void => {
  set(o, 'x', v & 16); set(o, 'a', v & 32); set(o, 'b', v & 64); set(o, 'y', v & 128);
};

// ── DualShock 4 ──
// By cable 0x01; over Bluetooth 0x11, also only after its calibration was asked for.
export const DUALSHOCK_CLOCK = { step: 16 / 3e6, wrap: 2 ** 16 };
export function dualshock4(id: number, d: DataView, c: Scale, o: Moved): boolean {
  const s = id === 0x11 && d.byteLength >= 76 ? 2 : id === 0x01 && d.byteLength >= 62 ? 0 : -1;
  if (s < 0) return false;
  for (let i = 0; i < 4; i++) o.axes[i] = stick(d.getUint8(s + i));
  const [a, b, e] = [d.getUint8(s + 4), d.getUint8(s + 5), d.getUint8(s + 6)];
  hat(o, a);
  face(o, a);
  set(o, 'lb', b & 1); set(o, 'rb', b & 2);
  set(o, 'view', b & 16); set(o, 'menu', b & 32); set(o, 'ls', b & 64); set(o, 'rs', b & 128);
  set(o, 'home', e & 1); set(o, 'touch', e & 2);
  o.values[at('lt')] = d.getUint8(s + 7) / 255;
  o.values[at('rt')] = d.getUint8(s + 8) / 255;
  sensor(o, d, s + 12, s + 18, c);
  o.clock = d.getUint16(s + 9, true);
  return true;
}

// Both keep how their sensor measures: what it says at rest, and at the same speed and at
// one g in either direction. `mixed`: a DualShock 4 over Bluetooth has them in another
// order. A pad that says nonsense (copies do) gets the usual numbers. `d` with its id.
const SONY = { gyro: 2000 / 32767, accel: 1 / 8192 };
export function sonyScale(d: DataView | null, mixed: boolean): Scale {
  const c: Scale = { gyro0: [0, 0, 0], gyro: [SONY.gyro, SONY.gyro, SONY.gyro], accel0: [0, 0, 0], accel: [SONY.accel, SONY.accel, SONY.accel] };
  if (!d || d.byteLength < 35) return c;
  const v = (n: number): number => i16(d, 1 + 2 * n);
  const speed = v(9) + v(10);
  for (let i = 0; i < 3; i++) {
    const plus = v(mixed ? 3 + i : 3 + 2 * i);
    const minus = v(mixed ? 6 + i : 4 + 2 * i);
    const range = Math.abs(plus - v(i)) + Math.abs(minus - v(i));
    if (range > 0 && speed > 0) {
      const one = speed / range;
      if (one > SONY.gyro / 2 && one < SONY.gyro * 2) c.gyro[i] = one;
    }
    const [up, down] = [v(11 + 2 * i), v(12 + 2 * i)];
    const g = (up - down) / 2;
    if (g > 4096 && g < 16384) {
      c.accel[i] = 1 / g;
      c.accel0[i] = up - g;
    }
  }
  return c;
}

// ── Switch: Pro Controller and Joy-Con ──
export const SWITCH_STEP = 0.005; // s between its three looks at the sensor
type Axis = { min: number; mid: number; max: number };
export type SwitchScale = Scale & { left: [Axis, Axis]; right: [Axis, Axis] };
const AXIS: Axis = { min: 500, mid: 2048, max: 3600 };
export const switchScale = (): SwitchScale => ({
  gyro0: [0, 0, 0], gyro: [936 / 13371, 936 / 13371, 936 / 13371], accel0: [0, 0, 0], accel: [1 / 4096, 1 / 4096, 1 / 4096],
  left: [AXIS, AXIS], right: [AXIS, AXIS],
});
const twelve = (d: DataView, i: number): [number, number] => [d.getUint8(i) | ((d.getUint8(i + 1) & 15) << 8), (d.getUint8(i + 1) >> 4) | (d.getUint8(i + 2) << 4)];
const part = (v: number, a: Axis): number => Math.max(-1, Math.min(1, v < a.mid ? (v - a.mid) / Math.max(1, a.mid - a.min) : (v - a.mid) / Math.max(1, a.max - a.mid)));

// Report 0x30, its full one. `side`: which Joy-Con, or both hands (Pro, grip).
export function switchPad(id: number, d: DataView, c: SwitchScale, o: Moved, side: 'both' | 'left' | 'right' = 'both'): boolean {
  if (id !== 0x30 || d.byteLength < 48) return false;
  const [r, m, l] = [d.getUint8(2), d.getUint8(3), d.getUint8(4)];
  // By place, like everybody else: Nintendo's B is at the bottom.
  set(o, 'x', r & 1); set(o, 'y', r & 2); set(o, 'a', r & 4); set(o, 'b', r & 8); set(o, 'rb', r & 64); set(o, 'rt', r & 128);
  set(o, 'view', m & 1); set(o, 'menu', m & 2); set(o, 'rs', m & 4); set(o, 'ls', m & 8); set(o, 'home', m & 16); set(o, 'touch', m & 32);
  set(o, 'down', l & 1); set(o, 'up', l & 2); set(o, 'right', l & 4); set(o, 'left', l & 8); set(o, 'lb', l & 64); set(o, 'lt', l & 128);
  set(o, 'p1', (l | r) & 32); set(o, 'p2', (l | r) & 16);
  const [lx, ly] = twelve(d, 5);
  const [rx, ry] = twelve(d, 8);
  o.axes[0] = side === 'right' ? 0 : part(lx, c.left[0]);
  o.axes[1] = side === 'right' ? 0 : -part(ly, c.left[1]);
  o.axes[2] = side === 'left' ? 0 : part(rx, c.right[0]);
  o.axes[3] = side === 'left' ? 0 : -part(ry, c.right[1]);
  // Its axes: x to the front, y to the left, z up. The right Joy-Con's lies upside down.
  const s = side === 'right' ? -1 : 1;
  for (let n = 0; n < 3; n++) {
    const from = 12 + 12 * n;
    const a = [0, 1, 2].map((i) => (i16(d, from + 2 * i) - c.accel0[i]) * c.accel[i]);
    const g = [0, 1, 2].map((i) => (i16(d, from + 6 + 2 * i) - c.gyro0[i]) * c.gyro[i]);
    o.accel[3 * n] = -a[1] * s; o.accel[3 * n + 1] = a[2] * s; o.accel[3 * n + 2] = -a[0];
    o.gyro[3 * n] = -g[1] * s; o.gyro[3 * n + 1] = g[2] * s; o.gyro[3 * n + 2] = -g[0];
  }
  o.n = 3;
  o.clock = d.getUint8(0);
  return true;
}
// Its memory, as far as it was read: 24 bytes for the sensor, 9 for each stick.
export function switchSensor(c: SwitchScale, d: DataView): void {
  for (let i = 0; i < 3; i++) {
    const [a0, a1, g0, g1] = [i16(d, 2 * i), i16(d, 6 + 2 * i), i16(d, 12 + 2 * i), i16(d, 18 + 2 * i)];
    if (a1 - a0 > 8000 && a1 - a0 < 24000) {
      c.accel0[i] = 0; // its own says where the pad stood, not what is wrong
      c.accel[i] = 4 / (a1 - a0);
    }
    if (g1 - g0 > 8000 && g1 - g0 < 20000) {
      c.gyro0[i] = g0;
      c.gyro[i] = 936 / (g1 - g0);
    }
  }
}
export function switchStick(d: DataView, right: boolean): [Axis, Axis] | null {
  const [p, q, r] = [twelve(d, 0), twelve(d, 3), twelve(d, 6)];
  const [mid, below, above] = right ? [p, q, r] : [q, r, p];
  const one = (i: 0 | 1): Axis => ({ min: mid[i] - below[i], mid: mid[i], max: mid[i] + above[i] });
  const ok = (a: Axis): boolean => a.mid > 1000 && a.mid < 3000 && a.min >= 0 && a.max <= 4095 && a.max - a.mid > 400 && a.mid - a.min > 400;
  const both: [Axis, Axis] = [one(0), one(1)];
  return ok(both[0]) && ok(both[1]) ? both : null;
}
