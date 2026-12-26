import * as THREE from 'three';
import { HELM_Z0, HELM_ZS, aim, deform, plate, revolve, shell, sweep, type Kit, type RevolveOpts, type Surf, type V3 } from './kit';
import { rimAt, type Form } from './form';

// ── What hats are made of ────────────────────────────────────────────────────
// All drawn round Classic's helmet, like the hats themselves (hats.ts): angles run
// round the head (0 = back, π = front), radii are half widths, heights model metres.

const PI = Math.PI;
export type Profile = [number, number][]; // [radius, height], from the rim up
export type Warp = (v: THREE.Vector3) => void;

// A dome from (R, y0) to its top H higher. `a` < 1 makes it fuller, `b` > 1 flatter.
export function arch(R: number, y0: number, H: number, n: number, a = 0.7, b = 1.1): Profile {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * (PI / 2);
    return [i === n ? 0 : R * Math.cos(t) ** a, y0 + H * Math.sin(t) ** b];
  });
}

// A round cord lying against a wall of radius `r`: piping, a rolled edge, a wire.
export const roll = (r: number, y: number, t: number, fine = true): Profile => (fine ? [[r, y - t], [r + t * 0.8, y - t * 0.6], [r + t, y + t * 0.1], [r + t * 0.6, y + t * 0.8], [r, y + t]] : [[r, y - t], [r + t, y], [r, y + t]]);

// The side of a hat. Things are sewn onto it with `lay`, in metres round and up.
export class Wall {
  private readonly sum: number[] = [0];
  constructor(
    readonly prof: Profile,
    private readonly o: { warp?: Warp; zs?: number; rmul?: (phi: number) => number } = {},
  ) {
    for (let i = 1; i < prof.length; i++) this.sum.push(this.sum[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  }
  get len(): number {
    return this.sum[this.sum.length - 1];
  }
  // The wall itself, or its rows `from`…`to`.
  mesh(seg: number, from = 0, to = this.prof.length - 1, o: RevolveOpts = {}): THREE.BufferGeometry {
    const { rmul } = this.o;
    const g = shell(this.prof.slice(from, to + 1), seg, { zs: this.o.zs ?? HELM_ZS, ...(rmul && { rmul: (phi: number) => rmul(phi) }), ...o });
    return this.o.warp ? deform(g, this.o.warp) : g;
  }
  // How far along the profile it first gets to height `y`.
  v(y: number): number {
    const { prof: p, sum } = this;
    for (let i = 1; i < p.length; i++) if (p[i][1] >= y && p[i][1] > p[i - 1][1]) return sum[i - 1] + ((sum[i] - sum[i - 1]) * Math.max(0, y - p[i - 1][1])) / (p[i][1] - p[i - 1][1]);
    return this.len;
  }
  private ring(v: number): [number, number, number, number] {
    const { prof: p, sum } = this;
    let i = 1;
    while (i < p.length - 1 && sum[i] < v) i++;
    const d = sum[i] - sum[i - 1] || 1e-9;
    const f = Math.min(1, Math.max(0, (v - sum[i - 1]) / d));
    const [dr, dy] = [(p[i][0] - p[i - 1][0]) / d, (p[i][1] - p[i - 1][1]) / d];
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f, dy, -dr];
  }
  at(phi: number, v: number, lift = 0): V3 {
    const [r, y, nr, ny] = this.ring(v);
    const q = (r + nr * lift) * (this.o.rmul?.(phi) ?? 1);
    const p = new THREE.Vector3(q * Math.sin(phi), y + ny * lift, HELM_Z0 + (this.o.zs ?? HELM_ZS) * q * Math.cos(phi));
    this.o.warp?.(p);
    return [p.x, p.y, p.z];
  }
  // Bends something drawn flat (x to the right, y up, z out of the page) onto the wall.
  lay(g: THREE.BufferGeometry, phi: number, v: number, lift = 0.0012): THREE.BufferGeometry {
    return deform(g, (p) => {
      const w = Math.min(this.len, Math.max(0, v + p.y));
      const r = Math.max(0.02, this.ring(w)[0]);
      p.set(...(this.at(phi + p.x / r, w, lift + p.z) as [number, number, number]));
    });
  }
  // A line up the wall: a seam, a rib, a fold.
  seam(phi: number, v0: number, v1: number, r: number, n: number, o: { sides?: number; sy?: number; lift?: number; taper?: boolean } = {}): THREE.BufferGeometry {
    const pts = Array.from({ length: n + 1 }, (_, i) => this.at(phi, v0 + ((v1 - v0) * i) / n, o.lift ?? 0));
    return sweep(pts, o.taper ? (t) => r * Math.min(1, 6 * t + 0.1, 6 * (1 - t) + 0.1) : r, o.sides ?? 3, { sy: o.sy ?? 1, caps: false, up: [Math.sin(phi), 0, Math.cos(phi)] });
  }
  // A strap over the crown, from the side `phi` to the one across, `v0` up at each end;
  // `on` takes a point to the robot (Kit.on), so the strap is as wide on every head.
  ribbon(on: (p: V3) => V3, phi: number, v0: number, wide: number, lift: number, n: number, square: boolean): THREE.BufferGeometry {
    const mid = Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * 2 - 1;
      return new THREE.Vector3(...on(this.at(t < 0 ? phi : phi + PI, this.len - Math.abs(t) * (this.len - v0))));
    });
    const side = new THREE.Vector3(Math.cos(phi), 0, -Math.sin(phi));
    const up = mid.map((_, i) => new THREE.Vector3().subVectors(mid[Math.min(n, i + 1)], mid[Math.max(0, i - 1)]).cross(side).normalize());
    const across = square ? [-1, -0.94, 0.94, 1] : [-1, 0, 1];
    const p = new THREE.Vector3();
    return plate(
      (u, v) => {
        const i = Math.round(u * n);
        const j = Math.round(v * (across.length - 1));
        const q = up[i].y < 0 ? -1 : 1;
        p.copy(mid[i]).addScaledVector(side, (across[j] * wide) / 2).addScaledVector(up[i], q * (j === 0 || j === across.length - 1 ? -0.003 : lift));
        return [p.x, p.y, p.z];
      },
      n,
      across.length - 1,
    ).top;
  }
  // A rivet, sitting on the wall.
  stud(phi: number, v: number, r: number, fine: boolean, lift = 0): THREE.BufferGeometry {
    const p = this.at(phi, v, lift);
    const q = this.at(phi, v, lift + 0.01);
    return aim(revolve(fine ? [[r, -0.001], [r * 0.8, r * 0.45], [0, r * 0.72]] : [[r, -0.001], [0, r * 0.8]], fine ? 7 : 4), p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
  }
}

// The top of a robot's head over (x, z), smoothed a little, and which way is up there.
export function crownY(f: Form, x: number, z: number): number {
  const d = 0.007;
  return (2 * f.over(x, z) + f.over(x + d, z) + f.over(x - d, z) + f.over(x, z + d) + f.over(x, z - d)) / 6;
}
export function headUp(f: Form, x: number, z: number): V3 {
  const d = 0.016;
  const n = new THREE.Vector3(crownY(f, x - d, z) - crownY(f, x + d, z), 2 * d, crownY(f, x, z - d) - crownY(f, x, z + d)).normalize();
  return [n.x, n.y, n.z];
}

// A slim band round the brow, on the metal: the point at angle `a`, `up` from where a
// hat's rim would be, `off` in front of the head.
export function circletAt(f: Form, a: number, up: number, off: number): V3 {
  let y = 1.7;
  for (let i = 0; i < 3; i++) y = rimAt(f, 'on', f.at(a, y)[2]) + up;
  return f.at(a, y, off);
}

// Flat things to lay on a wall.
export const spot = (r: number, n = 8) => new THREE.CircleGeometry(r, n);
export const hoop = (r0: number, r1: number, n = 8) => new THREE.RingGeometry(r0, r1, n);

// The leather band inside, for whoever looks up under the brim.
export const sweatband = (seg: number) => shell([[0.1405, 1.6865], [0.1375, 1.7]], seg);

// The bill of a cap: a crescent with a bound edge and rows of stitches. Gives back
// where a point of its top is: `s` −1…1 across, `v` 0…1 outwards.
export type Bill = { y: number; r: number; L: number; arc: number; dip: number; droop: number; t: number; top: Surf; under: Surf; edge: Surf; stitch?: Surf; rows?: readonly number[] };
export function bill(k: Kit, o: Bill): (s: number, v: number, lift?: number) => V3 {
  const at = (s: number, v: number, lift = 0): V3 => {
    const a = PI + s * o.arc;
    const x = Math.sin(a);
    const z = Math.cos(a) * HELM_ZS;
    // Forward more than outward, so the sides run into the cap.
    const dx = x * 0.62;
    const dz = z - 0.55;
    const d = Math.hypot(dx, dz);
    const len = o.L * (1 - Math.abs(s) ** 2.4) ** 0.62 * v;
    return [o.r * x + (dx / d) * len, o.y - o.dip * v - o.droop * s * s * v + lift, HELM_Z0 + o.r * z + (dz / d) * len];
  };
  const n = k.seg(22, 10);
  const m = k.fine ? 3 : 1;
  const side = (lift: number) => plate((u, v) => at(u * 2 - 1, v, lift), n, m).top;
  k.add(side(0), o.top);
  k.add(side(-o.t), o.under);
  const rim: V3[] = [];
  for (let i = 0; i <= n; i++) rim.push(at((i / n) * 2 - 1, 1, -o.t / 2));
  k.add(sweep(rim, o.t * 0.56, k.fine ? 6 : 3, { up: [0, 1, 0], caps: false }), o.edge);
  if (o.stitch && k.fine) {
    for (const v of o.rows ?? [0.3, 0.52, 0.74]) k.add(plate((u, w) => at((u * 2 - 1) * 0.985, v + (w - 0.5) * 0.02, 0.0005), n, 1).top, o.stitch);
  }
  return at;
}
