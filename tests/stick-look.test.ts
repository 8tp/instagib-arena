// From a pushed stick to a turning view: the lines the page and the server share.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cleanStick, curveAt, CURVE_AT, DEFAULT_STICK, STICK_LIMITS, STICK_MAX, stickLook, stickState, type StickSettings } from '../src/game/stick-look';
import { CURVES, curveOf } from '../src/pad/curves';

const DEG = Math.PI / 180;
const own = (o: Partial<StickSettings> = {}): StickSettings => ({ ...DEFAULT_STICK, ...o });
// °/s after the stick was held there for a while.
const speed = (x: number, y: number, s: StickSettings, zoomed = 0): [number, number] => {
  const st = stickState();
  for (let i = 0; i < 300; i++) stickLook(st, x, y, s, zoomed, 0.01);
  return [st.yaw / 0.01 / DEG, st.pitch / 0.01 / DEG];
};

test('the view turns as far at 30 frames as at 360, along the edge too, with any wait and rise', () => {
  for (const s of [own(), own({ edgeWait: 0.15, edgeRise: 0.4 }), own({ edgeWait: 0.3, edgeRise: 0 })]) {
    for (const [x, y] of [[0.5, 0.2], [1, 0], [-0.7, 0.71], [0, -1]]) {
      const far = [30, 60, 144, 240, 360].map((fps) => {
        const st = stickState();
        let [yaw, pitch] = [0, 0];
        for (let i = 0; i < fps; i++) {
          stickLook(st, x, y, s, 0, 1 / fps);
          yaw += st.yaw;
          pitch += st.pitch;
        }
        return [yaw, pitch];
      });
      for (const f of far) for (const i of [0, 1]) assert.ok(Math.abs(f[i] - far[0][i]) < 1e-9, `${x} ${y}: ${far}`);
    }
  }
});

test('nothing inside the dead zone, no jump at its border, all the way from "full" on, the same whichever way', () => {
  const s = own({ turn: 200, tilt: 200, edge: 0 });
  const at = (x: number, y: number) => Math.hypot(...speed(x, y, s));
  assert.equal(at(0.07, -0.07), 0);
  assert.ok(at(0.105, 0) > 0 && at(0.105, 0) < 2);
  assert.ok(Math.abs(at(0.5, 0) - at(0.5 * Math.SQRT1_2, 0.5 * Math.SQRT1_2)) < 1e-9);
  assert.ok(at(0.5, 0) < 100, 'finer in the middle');
  for (const r of [0.92, 0.95, 1]) assert.ok(Math.abs(at(r, 0) - 200) < 1e-9, 'degrees per second as the setting says');
  assert.ok(at(1, 1) <= 200 + 1e-9, 'a square stick is not faster in the corner');
});

test('a curve goes through its two points, never down, and starts and ends where it should', () => {
  for (const { id, at } of CURVES) {
    assert.deepEqual([curveAt(at, 0), curveAt(at, 1)], [0, 1]);
    for (const i of [0, 1]) assert.ok(Math.abs(curveAt(at, CURVE_AT[i]) - at[i]) < 1e-9, id);
    assert.equal(curveOf(at), id);
  }
  assert.equal(curveOf([0.2, 0.5]), null);
  for (let r = 0; r <= 1; r += 0.05) assert.ok(Math.abs(curveAt([0.3, 0.7], r) - r) < 1e-9, 'Straight is straight');
  for (let a = 0; a <= 1; a += 0.1) for (let b = a; b <= 1; b += 0.1) {
    let was = 0;
    for (let r = 0; r <= 1.0001; r += 0.01) {
      const v = curveAt([a, b], r);
      assert.ok(v >= was - 1e-9 && v <= 1 + 1e-9, `${a} ${b} at ${r}: ${v} after ${was}`);
      was = v;
    }
  }
});

test('the extra at the edge waits, rises, and is gone when the stick comes back', () => {
  const s = own({ turn: 200, edge: 100, edgeWait: 0.2, edgeRise: 0.2 });
  const st = stickState();
  const now = (x: number, t: number) => { stickLook(st, x, 0, s, 0, t); return st.yaw / t / DEG; };
  assert.ok(Math.abs(now(1, 0.2) - 200) < 1e-9);
  assert.ok(Math.abs(now(1, 0.2) - 250) < 1e-9, 'half of it on the way');
  assert.ok(Math.abs(now(1, 0.2) - 300) < 1e-9);
  assert.ok(now(0.8, 0.01) < 200);
  assert.ok(Math.abs(now(1, 0.2) - 200) < 1e-9, 'from the beginning');
});

test('zoomed in all of it is slower, and inverted only up and down turns around', () => {
  const [a, b] = [speed(1, 1, own()), speed(1, 1, own({ zoom: 0.5 }), 1)];
  for (const i of [0, 1]) assert.ok(Math.abs(b[i] - a[i] / 2) < 1e-9);
  const c = speed(1, 1, own({ invert: true }));
  assert.deepEqual([c[0], c[1]], [a[0], -a[1]]);
});

test('no setting turns faster than STICK_MAX, in no direction', () => {
  const most = Object.fromEntries(Object.entries(STICK_LIMITS).map(([k, l]) => [k, l[1]]));
  let top = 0;
  for (const tilt of [STICK_LIMITS.tilt[0], 200, STICK_LIMITS.tilt[1]]) for (const turn of [STICK_LIMITS.turn[0], 200, STICK_LIMITS.turn[1]]) for (const edgeRise of [0, 1]) {
    const s = cleanStick({ ...most, turn, tilt, edgeWait: 0, edgeRise });
    for (let a = 0; a < 6.3; a += 0.1) top = Math.max(top, Math.hypot(...speed(Math.cos(a), Math.sin(a), s)));
  }
  assert.ok(top <= STICK_MAX + 1e-6 && top > STICK_MAX * 0.99, `${top} of ${STICK_MAX}`);
});

test('whatever is sent as settings, something that works comes out', () => {
  for (const bad of [undefined, null, 7, 'x', [], { dead: NaN, full: '1', curve: 1.8, turn: Infinity, zoom: {}, invert: 1, assist: 'yes' }, { curve: [NaN, 1] }]) assert.deepEqual(cleanStick(bad), DEFAULT_STICK);
  const c = cleanStick({ dead: 9, full: -9, curve: [0.8, 0.2], turn: 1e9, assist: false, more: 1 });
  assert.deepEqual([c.dead, c.full, c.curve, c.turn, c.assist, 'more' in c], [STICK_LIMITS.dead[1], STICK_LIMITS.full[0], [0.8, 0.8], STICK_LIMITS.turn[1], false, false]);
  assert.deepEqual(cleanStick(c), c);
  assert.ok(STICK_LIMITS.full[0] > STICK_LIMITS.dead[1]);
});

test('the shared file stands alone', () => {
  assert.doesNotMatch(readFileSync('src/game/stick-look.ts', 'utf8'), /^import|\bimport\(|\b(window|document|navigator|performance|Date)\b/m);
});
