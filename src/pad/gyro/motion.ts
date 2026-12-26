// From how a pad turns in the hands to how far the view turns. Nothing is smoothed over
// time, so nothing comes late.
//
// Sideways counts however you hold it: flat it is a turn like on a table, upright it is
// one like at a wheel, and in between both ("player space", an idea from GyroWiki). Up and
// down is always the pad's own nose.
import type { Turned } from '../hands';
import { pressed } from '../look';
import { at, BUTTONS } from '../settings';
import type { Moved } from './reports';

const DEG = Math.PI / 180;
const RELAX = 1.41; // how far from a clean turn still counts in full
const SMALL = 1.5; // °/s: below that a trembling hand; it gets less, not nothing
const STILL_S = 0.9;
const STILL_GYRO = 0.7; // °/s from the least to the most in that time: only on a table
const STILL_ACCEL = 0.02; // g
const MOST = 8; // °/s; more than this no sensor is off
const N = BUTTONS.length;

export class Motion implements Turned {
  yaw = 0;
  pitch = 0;
  taps = 0;
  readonly yawAt = new Float64Array(N);
  readonly pitchAt = new Float64Array(N);
  readonly off = new Float64Array(3); // what it says when nothing moves
  still = false;
  private mask = 0;
  private up = new Float64Array([0, 1, 0]); // which way is up, in the pad's axes
  private knows = false;
  private readonly low = new Float64Array(6);
  private readonly high = new Float64Array(6);
  private readonly sum = new Float64Array(3);
  private count = 0;
  private t = 0;
  private wanted: ((ok: boolean) => void) | null = null;
  private wantedFor = 0;

  clear(): void {
    this.yaw = this.pitch = this.taps = 0;
  }

  // "Now": it needs a moment in which the pad lies still. False: it never did.
  calibrate(): Promise<boolean> {
    this.wanted?.(false);
    this.wantedFor = 0;
    this.begin();
    return new Promise((done) => { this.wanted = done; });
  }

  // One report: `dt` seconds for each look at the sensor in it.
  see(m: Moved, dt: number, point: number): void {
    for (let n = 0; n < m.n; n++) this.turn(m.gyro, m.accel, 3 * n, dt);
    let mask = 0;
    for (let b = 0; b < N; b++) if (pressed(m.values[b], (this.mask & (1 << b)) !== 0, b === at('lt') || b === at('rt') ? point : 0.5)) mask |= 1 << b;
    const news = mask & ~this.mask;
    this.mask = mask;
    if (!news) return;
    this.taps |= news;
    for (let b = 0; b < N; b++) {
      if (!(news & (1 << b))) continue;
      this.yawAt[b] = this.yaw;
      this.pitchAt[b] = this.pitch;
    }
  }

  private turn(gyro: Float64Array, accel: Float64Array, i: number, dt: number): void {
    this.rest(gyro, accel, i, dt);
    const x = gyro[i] - this.off[0];
    const y = gyro[i + 1] - this.off[1];
    const z = gyro[i + 2] - this.off[2];
    this.stand(x, y, z, accel[i], accel[i + 1], accel[i + 2], dt);
    const { up } = this;
    const size = Math.hypot(x, y, z);
    const k = size < SMALL ? size / SMALL : 1;
    const flat = y * up[1] + z * up[2];
    const side = Math.sign(flat) * Math.min(Math.abs(flat) * RELAX, Math.hypot(y, z));
    this.yaw -= side * k * dt * DEG;
    this.pitch -= x * k * dt * DEG;
  }

  // Up turns with the pad; what the pad feels as weight puts it right, slowly, and hardly
  // while it is being shaken.
  private stand(x: number, y: number, z: number, ax: number, ay: number, az: number, dt: number): void {
    const { up } = this;
    const g = Math.hypot(ax, ay, az);
    if (!this.knows) {
      if (g < 0.5) return;
      up[0] = ax / g; up[1] = ay / g; up[2] = az / g;
      this.knows = true;
      return;
    }
    const [wx, wy, wz] = [x * DEG * dt, y * DEG * dt, z * DEG * dt];
    const [ux, uy, uz] = up;
    up[0] = ux - (wy * uz - wz * uy);
    up[1] = uy - (wz * ux - wx * uz);
    up[2] = uz - (wx * uy - wy * ux);
    if (g > 0.5) {
      const k = (1 - Math.exp(-2.5 * dt)) * Math.max(0, 1 - Math.abs(g - 1) * 4);
      up[0] += (ax / g - up[0]) * k;
      up[1] += (ay / g - up[1]) * k;
      up[2] += (az / g - up[2]) * k;
    }
    const l = Math.hypot(up[0], up[1], up[2]) || 1;
    up[0] /= l; up[1] /= l; up[2] /= l;
  }

  private begin(): void {
    this.count = this.t = 0;
    this.sum.fill(0);
  }
  // Lying on the table for a second: what it says now is nothing.
  private rest(gyro: Float64Array, accel: Float64Array, i: number, dt: number): void {
    const { low, high, sum } = this;
    if (this.wanted) {
      this.wantedFor += dt;
      if (this.wantedFor > 6) {
        this.wanted(false);
        this.wanted = null;
      }
    }
    for (let a = 0; a < 6; a++) {
      const v = a < 3 ? gyro[i + a] : accel[i + a - 3];
      if (!this.count) low[a] = high[a] = v;
      if (v < low[a]) low[a] = v;
      if (v > high[a]) high[a] = v;
      if (a < 3) sum[a] += v;
      if (high[a] - low[a] <= (a < 3 ? STILL_GYRO : STILL_ACCEL)) continue;
      this.still = false;
      this.begin();
      return;
    }
    this.count++;
    this.t += dt;
    if (this.t < STILL_S) return;
    if (Math.max(Math.abs(sum[0]), Math.abs(sum[1]), Math.abs(sum[2])) / this.count < MOST) {
      for (let a = 0; a < 3; a++) this.off[a] = sum[a] / this.count;
      this.still = true;
      this.wanted?.(true);
      this.wanted = null;
    }
    this.begin();
  }
}
