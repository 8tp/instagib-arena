import { getBodyGeometry } from '../character/body';
import { B } from '../character/rig';
import { CLASSIC, type BodyId } from '../character/robots/registry';

// ── What an item sits on ─────────────────────────────────────────────────────
// Every robot has its own head and back, so items are shaped to the metal that is
// really there: this file measures a robot once (rest pose, model space: +Y up,
// facing −Z) and answers "where is the surface?" for the item builders.
//
// Angles go round the head like the kit's: 0 = back, ±π = front, + = the robot's
// left (+X). Heights are model metres.

type P3 = readonly [number, number, number];

export const AXIS_Z = 0.006; // the middle of every head
const PI = Math.PI;
const NA = 96; // angles
const Y0 = 1.5;
const DY = 0.005;
const NY = 61; // heights, 1.50–1.80
// The face as a sheet: arc length from the middle × height.
const S0 = 0.2;
const DS = 0.01;
const NS = 41;

// Where things are on each robot's face and how a hat goes on it. `on` is a hat
// pulled down to the brow, `over` a soft one that takes the head's own shape, `top`
// one that stands on the head: half width, depth in front and behind, squareness,
// the rim's height at the side, front and back, how high the crown inside it reaches,
// how much a dome is filled out towards a box (1 = as drawn), and how far out the brow
// may stand under the rim.
export type Block = { x: number; f: number; b: number; n: number; side: number; front: number; back: number; top: number; full?: number; brow?: number };
type Face = {
  eye: readonly [number, number, number, number]; // x, y, half width, half height
  mouth: number; // height
  chin: number;
  brow: number; // the face ends here
  ear: readonly [number, number, number, number]; // x, y, z, radius
  strap: number; // a strap over the ears
  jaw: number; // one under them
  tilt: number; // how far back the head comes when it looks up (z beside the chest)
  on: Block;
  over: Block;
  top: Block;
};
const HELMET: Block = { x: 0.146, f: 0.165, b: 0.165, n: 2, side: 1.684, front: 1.684, back: 1.684, top: 1.794 };
const FACES: Record<BodyId, Face> = {
  'body.classic': { eye: [0.054, 1.655, 0.034, 0.024], mouth: 1.592, chin: 1.556, brow: 1.71, ear: [0.165, 1.632, 0.012, 0.047], strap: 1.692, jaw: 1.572, tilt: 0.232, on: HELMET, over: HELMET, top: HELMET },
  'body.chunk': {
    eye: [0.062, 1.678, 0.036, 0.033], mouth: 1.61, chin: 1.558, brow: 1.756, ear: [0.19, 1.6525, 0.0154, 0.048], strap: 1.704, jaw: 1.6, tilt: 0.238,
    on: { x: 0.15, f: 0.162, b: 0.146, n: 2.4, side: 1.722, front: 1.746, back: 1.702, top: 1.832, brow: 0.164 },
    over: { x: 0.158, f: 0.17, b: 0.155, n: 3, side: 1.712, front: 1.746, back: 1.694, top: 1.836, full: 0.8, brow: 0.186 },
    top: { x: 0.15, f: 0.167, b: 0.149, n: 2.6, side: 1.749, front: 1.762, back: 1.74, top: 1.85 },
  },
  'body.dart': {
    eye: [0.052, 1.659, 0.034, 0.024], mouth: 1.578, chin: 1.55, brow: 1.73, ear: [0.134, 1.65, 0.012, 0], strap: 1.69, jaw: 1.585, tilt: 0.31,
    on: { x: 0.131, f: 0.172, b: 0.169, n: 2.3, side: 1.702, front: 1.706, back: 1.698, top: 1.797 },
    over: { x: 0.131, f: 0.172, b: 0.169, n: 2.3, side: 1.702, front: 1.706, back: 1.698, top: 1.797 },
    top: { x: 0.131, f: 0.172, b: 0.169, n: 2.3, side: 1.702, front: 1.706, back: 1.698, top: 1.797 },
  },
  'body.crumb': {
    eye: [0.067, 1.675, 0.034, 0.03], mouth: 1.6, chin: 1.584, brow: 1.75, ear: [0.1885, 1.665, 0.005, 0.034], strap: 1.704, jaw: 1.61, tilt: 0.268,
    on: { x: 0.158, f: 0.158, b: 0.146, n: 2.6, side: 1.724, front: 1.74, back: 1.704, top: 1.834 },
    over: { x: 0.186, f: 0.158, b: 0.144, n: 4.5, side: 1.714, front: 1.742, back: 1.7, top: 1.832, full: 0.62 },
    top: { x: 0.162, f: 0.15, b: 0.138, n: 3, side: 1.768, front: 1.762, back: 1.76, top: 1.856 },
  },
};

// All triangles of some bones, rest pose.
function skin(id: BodyId, keep: (bone: number, x: number, y: number, z: number) => boolean): Float32Array {
  const g = getBodyGeometry(id).geometry;
  const pos = g.getAttribute('position');
  const bone = g.getAttribute('skinIndex');
  const ix = g.index;
  const n = ix ? ix.count : pos.count;
  const out: number[] = [];
  for (let t = 0; t < n; t += 3) {
    const a = ix ? ix.getX(t) : t;
    const b = ix ? ix.getX(t + 1) : t + 1;
    const c = ix ? ix.getX(t + 2) : t + 2;
    if (!keep(bone.getX(a), (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3, (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3)) continue;
    for (const i of [a, b, c]) out.push(pos.getX(i), pos.getY(i), pos.getZ(i));
  }
  return new Float32Array(out);
}

// Cuts triangles with the plane `axis` = `at`; calls back with each cut line.
function cut(t: Float32Array, axis: 0 | 1 | 2, at: number, line: (p: number[], q: number[]) => void): void {
  for (let i = 0; i < t.length; i += 9) {
    const hits: number[][] = [];
    for (let e = 0; e < 3 && hits.length < 2; e++) {
      const a = i + e * 3;
      const b = i + ((e + 1) % 3) * 3;
      const da = t[a + axis] - at;
      const db = t[b + axis] - at;
      if (da < 0 === db < 0) continue;
      const f = da / (da - db);
      hits.push([t[a] + (t[b] - t[a]) * f, t[a + 1] + (t[b + 1] - t[a + 1]) * f, t[a + 2] + (t[b + 2] - t[a + 2]) * f]);
    }
    if (hits.length === 2) line(hits[0], hits[1]);
  }
}

// Outline of points in a plane, as a tight loop round them.
function tight(points: [number, number][]): [number, number][] {
  const p = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of list) {
      while (h.length > 1) {
        const [a, b] = [h[h.length - 2], h[h.length - 1]];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}

// How far a loop round the middle reaches at an angle (the angle's sin, cos).
function reachOf(loop: [number, number][], sa: number, ca: number): number {
  let best = 0;
  for (let i = 0; i < loop.length; i++) {
    const [x0, z0] = loop[i];
    const [x1, z1] = loop[(i + 1) % loop.length];
    const s0 = x0 * ca - z0 * sa;
    const s1 = x1 * ca - z1 * sa;
    if (s0 < 0 === s1 < 0) continue;
    const f = s0 / (s0 - s1);
    best = Math.max(best, (x0 + (x1 - x0) * f) * sa + (z0 + (z1 - z0) * f) * ca);
  }
  return best;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Form {
  readonly face: Face;
  private readonly rows: Float32Array; // [height][angle] = how far out the head goes
  private readonly taut: Float32Array; // … and a band pulled tight round it
  private sheet: { p: Float32Array; n: Float32Array } | null = null;
  private trunkSkin: Float32Array | null = null;
  private belt?: readonly [number, number];
  private readonly loops = new Map<string, [number, number][]>();

  constructor(readonly id: BodyId) {
    this.face = FACES[id];
    const [ex, ey, ez, er] = this.face.ear;
    // The head without its ears: straps go over or under them.
    const inner = id === 'body.crumb' ? 0.184 : ex - 0.034;
    const t = skin(id, (b, x, y, z) => b === B.head && !(er > 0 && Math.abs(x) > inner && Math.hypot(y - ey, z - ez) < er * 1.3));
    this.rows = new Float32Array(NA * NY);
    this.taut = new Float32Array(NA * NY);
    const cuts: [number, number][][] = Array.from({ length: NY }, () => []);
    for (let j = 0; j < NY; j++) cut(t, 1, Y0 + j * DY, (p, q) => cuts[j].push([p[0], p[2] - AXIS_Z], [q[0], q[2] - AXIS_Z]));
    for (let j = 0; j < NY; j++) {
      const list = cuts[j];
      if (!list.length) continue;
      for (let i = 0; i < list.length; i += 2) this.stroke(j, list[i], list[i + 1]);
      const loop = tight(list);
      for (let a = 0; a < NA; a++) this.taut[j * NA + a] = reachOf(loop, Math.sin((a / NA) * 2 * PI), Math.cos((a / NA) * 2 * PI));
    }
  }

  private stroke(j: number, p: [number, number], q: [number, number]): void {
    const a0 = Math.atan2(p[0], p[1]);
    let d = Math.atan2(q[0], q[1]) - a0;
    if (d > PI) d -= 2 * PI;
    if (d < -PI) d += 2 * PI;
    const step = (2 * PI) / NA;
    const lo = Math.ceil(Math.min(a0, a0 + d) / step - 0.5);
    const hi = Math.floor(Math.max(a0, a0 + d) / step + 0.5);
    for (let k = lo; k <= hi; k++) {
      const f = clamp(Math.abs(d) < 1e-6 ? 0.5 : (k * step - a0) / d, 0, 1);
      const r = Math.hypot(mix(p[0], q[0], f), mix(p[1], q[1], f));
      const o = j * NA + (((k % NA) + NA) % NA);
      if (r > this.rows[o]) this.rows[o] = r;
    }
  }

  private read(t: Float32Array, a: number, y: number): number {
    const fj = clamp((y - Y0) / DY, 0, NY - 1.001);
    const j = Math.floor(fj);
    const fa = ((a / (2 * PI)) * NA + NA * 4) % NA;
    const i = Math.floor(fa) % NA;
    const i1 = (i + 1) % NA;
    const lo = mix(t[j * NA + i], t[j * NA + i1], fa - Math.floor(fa));
    const hi = mix(t[(j + 1) * NA + i], t[(j + 1) * NA + i1], fa - Math.floor(fa));
    return mix(lo, hi, fj - j);
  }

  // How far the head reaches from its middle at an angle and height.
  reach(a: number, y: number): number {
    return this.read(this.rows, a, y);
  }
  // The same for a band pulled tight.
  wrap(a: number, y: number): number {
    return this.read(this.taut, a, y);
  }
  // A point on that band, `off` in front of it.
  at(a: number, y: number, off = 0): P3 {
    const r = this.wrap(a, y) + off;
    return [r * Math.sin(a), y, AXIS_Z + r * Math.cos(a)];
  }
  // Height of the head's top over (x, z).
  over(x: number, z: number): number {
    const a = Math.atan2(x, z - AXIS_Z);
    const r = Math.hypot(x, z - AXIS_Z);
    let above = 0;
    for (let j = NY - 1; j >= 0; j--) {
      const y = Y0 + j * DY;
      const here = this.reach(a, y);
      if (here >= r) return y + (here > above ? DY * clamp((here - r) / (here - above), 0, 1) : 0);
      above = here;
    }
    return Y0;
  }

  // The face as a sheet drawn tight over brow, nose and jaw: the point `s` metres
  // from the middle (+ = the robot's left) at height `y`, `lift` off the sheet.
  onFace(s: number, y: number, lift: number, out: number[] = [0, 0, 0]): number[] {
    const { p, n } = (this.sheet ??= this.drape());
    const fs = clamp((s + S0) / DS, 0, NS - 1.001);
    const fj = clamp((y - Y0) / DY, 0, NY - 1.001);
    const i = Math.floor(fs);
    const j = Math.floor(fj);
    const o = (j * NS + i) * 3;
    const u = fs - i;
    const v = fj - j;
    for (let k = 0; k < 3; k++) {
      const q = (t: Float32Array) => mix(mix(t[o + k], t[o + 3 + k], u), mix(t[o + NS * 3 + k], t[o + NS * 3 + 3 + k], u), v);
      out[k] = q(p) + q(n) * lift;
    }
    return out;
  }

  private drape(): { p: Float32Array; n: Float32Array } {
    // Pull the tight band tight up and down as well, between chin and brow.
    const t = this.taut.slice();
    const j0 = Math.round((this.face.chin - Y0) / DY);
    const j1 = Math.round((this.face.brow - Y0) / DY);
    for (let a = 0; a < NA; a++) {
      const line: [number, number][] = [];
      for (let j = j0; j <= j1; j++) {
        const q: [number, number] = [j, this.taut[j * NA + a]];
        while (line.length > 1) {
          const [m, k] = [line[line.length - 2], line[line.length - 1]];
          if ((k[0] - m[0]) * (q[1] - m[1]) - (k[1] - m[1]) * (q[0] - m[0]) < 0) break;
          line.pop();
        }
        line.push(q);
      }
      for (let k = 0; k + 1 < line.length; k++) for (let j = line[k][0]; j <= line[k + 1][0]; j++) t[j * NA + a] = mix(line[k][1], line[k + 1][1], (j - line[k][0]) / (line[k + 1][0] - line[k][0]));
      // Below the chin and over the brow it goes straight on.
      for (let j = 0; j < j0; j++) t[j * NA + a] = t[j0 * NA + a];
      for (let j = j1 + 1; j < NY; j++) t[j * NA + a] = t[j1 * NA + a];
    }
    const p = new Float32Array(NS * NY * 3);
    const n = new Float32Array(NS * NY * 3);
    const step = (2 * PI) / NA / 4;
    for (let j = 0; j < NY; j++) {
      const y = Y0 + j * DY;
      for (const side of [1, -1]) {
        let a = PI;
        let r = this.read(t, a, y);
        let x = 0;
        let z = -r;
        let len = 0;
        for (let i = 0; i <= (NS - 1) / 2; i++) {
          const want = i * DS;
          while (len < want - 1e-9) {
            a -= side * step;
            r = this.read(t, a, y);
            const nx = r * Math.sin(a);
            const nz = r * Math.cos(a);
            const d = Math.hypot(nx - x, nz - z) || 1e-9;
            const f = Math.min(1, (want - len) / d);
            x += (nx - x) * f;
            z += (nz - z) * f;
            len += d * f;
            if (f < 1) a += side * step * (1 - f);
          }
          const o = (j * NS + (NS - 1) / 2 + side * i) * 3;
          p[o] = x;
          p[o + 1] = y;
          p[o + 2] = AXIS_Z + z;
        }
      }
    }
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NS; i++) {
        const l = (j * NS + Math.max(0, i - 1)) * 3;
        const r = (j * NS + Math.min(NS - 1, i + 1)) * 3;
        const d = (Math.max(0, j - 2) * NS + i) * 3;
        const u = (Math.min(NY - 1, j + 2) * NS + i) * 3;
        const ax = p[r] - p[l];
        const az = p[r + 2] - p[l + 2];
        const bx = p[u] - p[d];
        const by = p[u + 1] - p[d + 1];
        const bz = p[u + 2] - p[d + 2];
        const nx = az * by;
        const ny = ax * bz - az * bx;
        const nz = -ax * by;
        const len = Math.hypot(nx, ny, nz) || 1;
        const o = (j * NS + i) * 3;
        n[o] = nx / len;
        n[o + 1] = ny / len;
        n[o + 2] = nz / len;
      }
    }
    return { p, n };
  }

  // ── The trunk ──
  // A tight loop round chest and back, cut level at a height (axis 1, points x, z)
  // or upright beside the neck (axis 0, points z, y).
  trunk(axis: 0 | 1, at: number): [number, number][] {
    const key = `${axis}|${at.toFixed(3)}`;
    let loop = this.loops.get(key);
    if (!loop) {
      this.trunkSkin ??= skin(this.id, (b) => b === B.chest || b === B.spine || b === B.hips);
      const pts: [number, number][] = [];
      cut(this.trunkSkin, axis, at, (p, q) => {
        for (const v of [p, q]) pts.push(axis === 1 ? [v[0], v[2]] : [v[2], v[1]]);
      });
      this.loops.set(key, (loop = tight(pts)));
    }
    return loop;
  }
  // How far the trunk reaches from its middle at an angle and height.
  girth(a: number, y: number): number {
    return reachOf(this.trunk(1, y), Math.sin(a), Math.cos(a));
  }
  // The back's surface (z) at (x, y), as a board leaning on it would find it; `side`
  // −1 = the chest's.
  back(x: number, y: number, side: 1 | -1 = 1): number {
    const loop = this.trunk(1, y);
    let z = -1;
    for (let i = 0; i < loop.length; i++) {
      const [x0, z0] = loop[i];
      const [x1, z1] = loop[(i + 1) % loop.length];
      if ((x0 - x) * (x1 - x) > 0 || x0 === x1) continue;
      z = Math.max(z, side * mix(z0, z1, (x - x0) / (x1 - x0)));
    }
    return side * z;
  }
  // How far back the waist and the seat stand.
  get lower(): readonly [number, number] {
    return (this.belt ??= [Math.max(this.back(0.05, 1.04), this.back(0.05, 1.08)), Math.max(this.back(0.05, 0.94), this.back(0.05, 0.98))]);
  }
  // Height of the shoulders at (x, z).
  shoulder(x: number, z: number): number {
    const loop = this.trunk(0, Math.round(Math.abs(x) * 100) / 100); // (z, y)
    let y = 0;
    for (let i = 0; i < loop.length; i++) {
      const [z0, y0] = loop[i];
      const [z1, y1] = loop[(i + 1) % loop.length];
      if ((z0 - z) * (z1 - z) > 0 || z0 === z1) continue;
      y = Math.max(y, mix(y0, y1, (z - z0) / (z1 - z0)));
    }
    return y;
  }
}

const forms = new Map<BodyId, Form>();
export const formReady = (id: BodyId): boolean => forms.has(id);
export function formOf(id: BodyId): Form {
  let f = forms.get(id);
  if (!f) forms.set(id, (f = new Form(id)));
  return f;
}

// ── Hats: from Classic's helmet to this robot's head ─────────────────────────
// Hats are drawn round Classic's dome. For the others the rim follows their own
// outline and height, the crown keeps its shape above it.
const outline = (b: Block, a: number) => {
  const s = Math.abs(Math.sin(a)) / b.x;
  const c = Math.cos(a);
  return 1 / (s ** b.n + (Math.abs(c) / (c < 0 ? b.f : b.b)) ** b.n) ** (1 / b.n);
};
// The rim lies in a plane: up to the brow in front, down behind, and so do brims.
const rim = (b: Block, z: number) => (z < 0 ? b.side + (b.front - b.side) * Math.min(1.6, -z / b.f) : b.side + (b.back - b.side) * Math.min(1.6, z / b.b));
export type Seat = 'on' | 'over' | 'top';
export const rimAt = (f: Form, seat: Seat, z: number): number => rim(blockOf(f, seat), z - AXIS_Z);
export const blockOf = (f: Form, seat: Seat): Block => f.face[seat];

// (`flat`: something that would not bend, as the foot of a cone; it only tilts.)
export function hatMap(f: Form, seat: Seat): ((v: { x: number; y: number; z: number }, flat?: boolean) => void) | null {
  if (f.id === CLASSIC) return null;
  const b = blockOf(f, seat);
  const rise = HELMET.top - HELMET.side;
  return (v, flat) => {
    if (flat) {
      v.y += rim(b, v.z - AXIS_Z) - HELMET.side;
      return;
    }
    const z = v.z - AXIS_Z;
    const a = Math.atan2(v.x, z);
    const r = Math.hypot(v.x, z);
    const from = outline(HELMET, a);
    const to = outline(b, a);
    const h = v.y - HELMET.side;
    // Squareness and size at the rim; rounder again higher up.
    const full = b.full ?? 1;
    const k = mix(to / from, (b.x / HELMET.x + (b.f + b.b) / (2 * HELMET.f)) / 2, (full < 1 ? 0.2 : 0.55) * clamp(h / 0.16, 0, 1));
    const r1 = r <= from ? (full < 1 ? from * (r / from) ** full : r) * k : from * k + (r - from);
    v.x = r1 * Math.sin(a);
    v.z = AXIS_Z + r1 * Math.cos(a);
    const seatY = rim(b, r1 * Math.cos(a));
    v.y = h <= 0 ? seatY + h : h < rise ? seatY + (b.top - seatY) * (h / rise) : b.top + (h - rise);
  };
}

// What is under a hat is pressed flat inside it (body.ts uHat): the rim's height at
// the side, its slope in front and behind, and how far out a brow may stand there
// (Chunk's has corners). A hat that stands on top presses nothing.
export function pressOf(f: Form, seat: Seat): readonly [number, number, number, number] | null {
  if (seat === 'top') return null;
  const b = blockOf(f, seat);
  return [b.side - 0.001, (b.front - b.side) / b.f, (b.side - b.back) / b.b, b.brow ?? 1];
}

// How far above the rim (as drawn) a hat may rise and stay under the ceiling.
export const HAT_CEILING = 1.92;
export function hatRoom(f: Form, seat: Seat): number {
  return HELMET.top - HELMET.side + HAT_CEILING - blockOf(f, seat).top;
}
