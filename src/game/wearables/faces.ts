import * as THREE from 'three';
import {
  CHROME,
  GOLD,
  GOLD_DARK,
  GUNMETAL,
  Kit,
  LEATHER,
  STEEL,
  accent,
  ball,
  cbox,
  cyl,
  glow,
  hardLight,
  hull,
  octa,
  paint,
  plate,
  revolve,
  surf,
  sweep,
  type Surf,
  type V3,
} from './kit';
import { SHELF_FACES } from './shelf';
import { CLASSIC } from '../character/robots/registry';
import type { WearSpec } from './spec';
import { AXIS_Z, type Form } from './form';
import { faceWay, headStrap, maskShell, panel, patch, ribbon, spot, temple, type Way } from './straps';

// ── Face items ───────────────────────────────────────────────────────────────
// Worn on the `face` socket (head bone, at the visor). The helmet front: the
// visor band (y 1.631–1.679) wraps ±70° with its surface at visorZ(x); the
// face guard below it is a wedge — front ridge z −0.172 (y 1.56–1.628),
// corners (±0.072, −0.14) and (±0.097, −0.086); ear pods sit at x ±0.128–0.165,
// y 1.585–1.679 (z −0.035…0.059). Straps go OVER the pods (y ≈ 1.69, on the
// dome) or UNDER them (y ≈ 1.565, on the jaw).
//
// Fairness: no face item covers the whole visor band — lenses, slats and rims
// sit proud of it and the glow shows around/between them (the Goalie mask
// rims its eye holes in the wearer's colour).

const PI = Math.PI;
// Bright gold for thin frames: full metal goes black in a dim room.
const FRAME_GOLD = surf(0xf2c14a, 0.32, 0.5, { e: 0.08 });

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// ── Under a hat ──
// The hat's edge above a lens or a ring `r` wide, `x` metres beside the nose.
const brimOver = (k: Kit, x: number, r: number) => Math.min(k.brim(x), k.brim(Math.max(0, x - r)), k.brim(x + r)) - 0.001;
// Something of half height `h` (and `edge` more) round the eye line has to end under
// it: partly it moves down, partly it gets smaller.
function below(brim: number, eye: number, h: number, edge: number): [y: number, h: number] {
  const over = Math.max(0, eye + h + edge - brim);
  const less = Math.min(h * 0.2, over * 0.45);
  return [eye - (over - less), h - less];
}
// A mask that reaches higher than the hat's edge goes into the head right under it.
// Inside, it ends.
const cutOff = (k: Kit, half: [number, number][], eye: number, over = 0.004): [number, number][] => half.map(([x, y]) => [x, Math.min(y, k.brim(x) + over - eye)]);
const dive = (k: Kit, lift: number, s: number, y: number) => {
  const rim = k.brim(s);
  return y < rim - 0.014 ? lift : mix(lift, -0.013, smooth(rim - 0.014, rim + 0.001, y));
};

// The part of a flat outline above (or below) a height.
function clip(pts: readonly THREE.Vector2[], y: number, above: boolean): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const inside = (p: THREE.Vector2) => (above ? p.y >= y : p.y <= y);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    if (inside(p)) out.push(p);
    if (inside(p) !== inside(q)) out.push(new THREE.Vector2(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y), y));
  });
  return out;
}

// A flat outline filled as slightly domed glass (`w` = half its width).
function domed(pts: readonly THREE.Vector2[], up: number, w: number): THREE.BufferGeometry {
  const c = pts.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(pts.length);
  const z = (p: THREE.Vector2) => up * Math.max(0, 1 - (p.x * p.x + p.y * p.y) / (w * w * 1.3));
  const area = pts.reduce((a, p, i) => a + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0);
  const pos: number[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const [a, b] = area > 0 ? [p, q] : [q, p];
    pos.push(c.x, c.y, z(c), a.x, a.y, z(a), b.x, b.y, z(b));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// "3D" on the arm of a pair of glasses, printed twice and not quite in register.
const PRINT = ['1110110', '0010101', '0110101', '0010101', '1110110'];
function print3D(k: Kit, way: Way): void {
  const out = way[0].p.x > 0 ? 1 : -1;
  const sum = [0];
  for (let i = 1; i < way.length; i++) sum.push(sum[i - 1] + way[i].p.distanceTo(way[i - 1].p));
  if (sum[way.length - 1] < 0.045) return; // under a hat there is no room for it
  const on = (d: number, y: number, l: number): V3 => {
    const i = Math.max(1, sum.findIndex((x) => x >= d));
    const t = (d - sum[i - 1]) / (sum[i] - sum[i - 1]);
    const p = new THREE.Vector3().lerpVectors(way[i - 1].p, way[i].p, t);
    const r = Math.hypot(p.x, p.z - AXIS_Z);
    return [p.x + (p.x / r) * l, p.y + y, p.z + ((p.z - AXIS_Z) / r) * l];
  };
  const C = 0.00155;
  for (const [c, dx, dy, l] of [[0xe0202c, -0.0006, 0.0004, 0.0021], [0x1f6fe0, 0.0006, -0.0004, 0.0024]] as const) {
    PRINT.forEach((row, j) => [...row].forEach((x, i) => {
      if (x === '0') return;
      // Read from outside: towards the face on the robot's right side, away from it on its left.
      const from = 0.03 + (out > 0 ? 6 - i : i) * C + dx;
      k.add(plate((u, v) => on(from + (out > 0 ? 1 - u : u) * C, (2 - j) * C + (v - 0.5) * C + dy, l), 1, 1).top, surf(c, 0.7, 0, { e: 0.1 }));
    }));
  }
}

// A flat round mark on the face.
function disc(k: Kit, s: number, y: number, lift: number, r: number): THREE.BufferGeometry {
  return new THREE.CircleGeometry(r, k.low ? 6 : 8).applyMatrix4(spot(k.form, s, y, lift));
}

// The soft pad between the metal round an eye and a cup's rim (radius `r1`, `z1`
// out in the cup's own frame).
function eyePad(f: Form, s: number, y: number, r0: number, M: THREE.Matrix4, r1: number, z1: number, seg: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const v = new THREE.Vector3();
  const ringAt = (i: number): V3[] => {
    const a = (i / seg) * PI * 2;
    const p = f.onFace(s + Math.sin(a) * r0, y + Math.cos(a) * r0, 0);
    const t = Math.atan2(p[0], p[2] - AXIS_Z);
    const r = Math.min(f.reach(t, p[1]), Math.hypot(p[0], p[2] - AXIS_Z)) - 0.001;
    const rim = (rr: number, z: number): V3 => v.set(Math.sin(a) * rr, Math.cos(a) * rr, z).applyMatrix4(M).toArray();
    return [[r * Math.sin(t), p[1], AXIS_Z + r * Math.cos(t)], rim(r1 + 0.0035, z1 - 0.004), rim(r1, z1)];
  };
  let was = ringAt(0);
  for (let i = 1; i <= seg; i++) {
    const now = ringAt(i);
    for (let j = 0; j < 2; j++) pos.push(...was[j], ...now[j], ...now[j + 1], ...was[j], ...now[j + 1], ...was[j + 1]);
    was = now;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export const FACE_SPECS: Record<string, WearSpec> = {
  ...SHELF_FACES,
  // Aviators — big teardrops in a thin gold frame with a brow bar and nose pads,
  // smoked dark at the top; arms hook behind the ears.
  'face.aviators': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [ex, eye] = f.face.eye;
      const w = Math.min(0.044, ex - 0.0095);
      const ey = Math.min(eye, brimOver(k, ex, w) - 0.0305);
      const M = spot(f, ex, ey, 0.0135, 0.6);
      const lens = [[-0.94, 0.42], [-0.6, 0.56], [0, 0.6], [0.62, 0.55], [1, 0.36], [1.02, 0.02], [0.84, -0.42], [0.46, -0.72], [0.04, -0.78], [-0.42, -0.6], [-0.78, -0.2]].map(([x, y]) => new THREE.Vector2(x * w, y * w));
      const smoothLens = k.fine ? new THREE.SplineCurve([...lens, lens[0]]).getPoints(22).slice(0, -1) : lens;
      const m0 = k.mark();
      const cut = -0.1 * w;
      k.add(domed(clip(smoothLens, cut, true), 0.0035, w).applyMatrix4(M), surf(0x17130c, 0.1, 0.35));
      k.add(domed(clip(smoothLens, cut, false), 0.0035, w).applyMatrix4(M), { c: 0x8a5a22, r: 0.1, m: 0.2, t: 3, e: 0.42 });
      k.add(cbox(-0.004, 0.009, 0.0046, 0.026, 0.0038, 0.0008, 0.0003).rotateZ(0.7).applyMatrix4(M), surf(0xf4e2b4, 0.3, 0.1, { e: 0.25 }));
      k.add(sweep([...smoothLens, smoothLens[0]].map((q) => [q.x, q.y, 0] as V3), 0.0036, k.fine ? 6 : 4, { caps: false, up: [0, 0, 1] }).applyMatrix4(M), FRAME_GOLD);
      const on = (x: number, y: number, z = 0): V3 => new THREE.Vector3(x, y, z).applyMatrix4(M).toArray();
      temple(k, on(w * 1.03, w * 0.34, -0.001), { r: 0.0034, surf: FRAME_GOLD });
      if (k.fine) {
        // Hinge and nose pad.
        k.add(cbox(w * 1.05, w * 0.34, -0.003, 0.007, 0.01, 0.009, 0.002).applyMatrix4(M), GOLD_DARK);
        k.add(sweep([on(-w * 0.86, -w * 0.05), on(-w * 0.98, -w * 0.2, -0.006), on(-w * 0.94, -w * 0.3, -0.009)], 0.0016, 4), FRAME_GOLD);
        k.add(ball(0, 0, 0, 0.0048, 1, 1.5).applyMatrix4(new THREE.Matrix4().makeTranslation(...on(-w * 0.93, -w * 0.32, -0.0095))), surf(0xe9d9b8, 0.4, 0));
      }
      k.mirrorFrom(m0);
      const [a, b] = [on(-w * 0.62, w * 0.57), on(-w * 0.9, w * 0.05)];
      const bow = (p: V3, y: number): V3[] => [[-p[0], p[1], p[2]], [0, p[1] + y, p[2] - 0.003], p];
      k.add(sweep(bow(a, 0.002), 0.003, k.fine ? 6 : 4, { smooth: 2 }), FRAME_GOLD);
      k.add(sweep(bow(b, 0.006), 0.0028, k.fine ? 6 : 4, { smooth: 2 }), FRAME_GOLD);
    },
  },

  // Handlebar moustache — brushed out from the middle, waxed into two curls.
  'face.moustache': {
    build(k) {
      const f = k.form;
      const y0 = f.face.mouth + (f.id === CLASSIC ? 0.014 : f.id === 'body.dart' ? 0.022 : 0.006);
      const hair = paint(0x3a2417, 0.8, 0.03);
      const hairDark = paint(0x24150c, 0.85, 0.02);
      const shine = paint(0x5c3a22, 0.6, 0.05);
      const wide = f.id === 'body.chunk' || f.id === 'body.crumb' ? 1.12 : 1;
      // Along the lip in metres from the nose and above it; the curls leave the face.
      const line: [number, number, number][] = [[0, 0.004, 0.012], [0.03, 0.001, 0.013], [0.062, -0.011, 0.012], [0.094, -0.013, 0.013], [0.119, 0.002, 0.016], [0.128, 0.024, 0.019], [0.118, 0.041, 0.019], [0.104, 0.036, 0.018]];
      const at = ([s, y, l]: [number, number, number]) => f.onFace(s * wide, y0 + y * wide, l) as unknown as V3;
      const fat = (t: number) => (0.0052 + 0.0215 * (1 - t) ** 1.25 * (0.66 + 0.34 * Math.min(1, t * 6))) * wide;
      const m0 = k.mark();
      const pts = line.map(at);
      k.add(sweep(pts, fat, k.fine ? 10 : 6, { smooth: k.fine ? 3 : 2, sy: 0.62, up: [0, 1, 0] }), hair);
      if (k.fine) {
        // Strands, combed along it: each keeps its place on the round of the lock.
        const curve = new THREE.CatmullRomCurve3(line.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
        for (const [turn, end, tint] of [[1.15, 0.62, 0], [0.72, 0.7, 1], [0.3, 0.74, 0], [-0.12, 0.7, 1], [-0.55, 0.62, 0]] as const) {
          const strand = Array.from({ length: 13 }, (_, i) => {
            const t = 0.015 + ((end - 0.015) * i) / 12;
            const c = curve.getPoint(t);
            const d = curve.getTangent(t);
            const l = Math.hypot(d.x, d.y);
            const r = fat(t);
            const u = r * Math.sin(turn);
            return at([c.x - (d.y / l) * u, c.y + (d.x / l) * u, c.z + r * 0.62 * Math.cos(turn)]);
          });
          k.add(sweep(strand, (t) => 0.0019 * Math.sin(Math.min(1, 0.15 + t) * PI) ** 0.5 + 0.0003, 4), tint ? shine : hairDark);
        }
      }
      k.add(ball(...pts[7], 0.0068 * wide, k.fine ? 1 : 0), shine);
      k.mirrorFrom(m0);
    },
  },

  // Shutter Shades — white frames with slats over the eyes; the glow falls through
  // the gaps.
  'face.shades': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [ex, eye, hw] = f.face.eye;
      const frame = paint(0xf2f2f2, 0.35, 0.1);
      const inner = paint(0xc9ccd2, 0.45, 0.1);
      const X = ex + hw + 0.022;
      const G = 0.0075; // half the bridge
      const [ey, H] = below(brimOver(k, 0.05, 0.05), eye, 0.031, 0.0095);
      const L = 0.0125;
      const m0 = k.mark();
      // One side's rim: straight on top, rounded below towards the cheek.
      const rim: [number, number][] = [[G, 0.72], [G + 0.012, 1], [X - 0.012, 1.02], [X, 0.8], [X - 0.002, 0.1], [X - 0.012, -0.72], [X - 0.032, -1], [G + 0.022, -0.98], [G + 0.008, -0.66], [G, 0]];
      const way = faceWay(f, [...rim, rim[0]].map(([s, y]) => [s, ey + y * H]), k.fine ? 3 : 1);
      k.add(sweep(way.map(({ p, n }) => p.clone().addScaledVector(n, L).toArray()), 0.0058, k.fine ? 6 : 4, { caps: false, up: [0, 0, 1] }), frame);
      const span = (v: number): [number, number] => {
        // Where a slat at height v meets the rim.
        const xs: number[] = [];
        rim.forEach(([x0, y0], i) => {
          const [x1, y1] = rim[(i + 1) % rim.length];
          if (y0 < v !== y1 < v) xs.push(x0 + ((x1 - x0) * (v - y0)) / (y1 - y0));
        });
        return [Math.min(...xs), Math.max(...xs)];
      };
      const n = k.fine ? 6 : 3;
      for (const v of [0.58, 0.2, -0.18, -0.56]) {
        const [a, b] = span(v);
        const line = Array.from({ length: n + 1 }, (_, i) => f.onFace(a + ((b - a) * i) / n, ey + v * H, L) as unknown as V3);
        k.add(sweep(line, 0.0052, 4, { sy: 0.55, up: [0, 0, 1], caps: false }), v > 0.5 || v < -0.5 ? frame : inner);
      }
      const corner = f.onFace(X + 0.004, ey + 0.5 * H, L - 0.002) as unknown as V3;
      temple(k, corner, { r: 0.0046, surf: frame });
      if (k.fine) k.add(cbox(0, 0, 0, 0.004, 0.008, 0.0025, 0.0008).applyMatrix4(spot(f, X - 0.0005, ey + 0.56 * H, L + 0.0062)), CHROME);
      k.mirrorFrom(m0);
      k.add(sweep([-G - 0.002, 0, G + 0.002].map((s, i) => f.onFace(s, ey + (i === 1 ? 0.62 : 0.5) * H, L + (i === 1 ? 0.002 : 0)) as unknown as V3), 0.0062, k.fine ? 6 : 4), frame);
    },
  },

  // Flight Goggles — brass cups on leather pads, amber lenses, a leather strap.
  'face.goggles': {
    tucks: true,
    build(k) {
      const brass = surf(0xc8923a, 0.26, 0.9);
      const dark = surf(0x7a5522, 0.4, 0.8);
      const f = k.form;
      const [ex, eye] = f.face.eye;
      const big = Math.min(0.04, ex - 0.0125);
      const [ey, R] = below(brimOver(k, ex, big), eye, big, 0.006);
      const seg = k.seg(18, 10);
      const m0 = k.mark();
      const M = spot(f, ex, ey, 0.017, 0.55);
      const lay = (g: THREE.BufferGeometry) => g.rotateX(PI / 2).applyMatrix4(M); // drawn round +Y, then facing out
      // The pad: from the metal out to the cup.
      k.add(eyePad(f, ex, ey, R + 0.005, M, R + 0.002, -0.011, seg), LEATHER);
      k.add(lay(revolve(k.low ? [[R + 0.0035, -0.0115], [R, -0.002], [R + 0.003, 0.003], [R - 0.0055, 0.003]] : [[R + 0.002, -0.0115], [R + 0.0035, -0.009], [R + 0.0015, -0.007], [R, -0.002], [R + 0.0025, -0.001], [R + 0.003, 0.003], [R - 0.001, 0.0045], [R - 0.0055, 0.003]], seg)), brass);
      // The glass: amber at the rim, the eye's own light in the middle.
      k.add(lay(revolve([[R - 0.005, 0.0028], [R * 0.66, 0.0062]], seg)), { c: 0xff9a26, r: 0.08, m: 0.1, e: 0.7 });
      k.add(lay(revolve([[R * 0.66, 0.0062], [R * 0.3, 0.008], [0, 0.0084]], seg)), { c: 0xffcf8c, r: 0.08, m: 0, t: 3, e: 1.05 });
      k.add(cbox(-R * 0.36, R * 0.4, 0.0076, R * 0.5, 0.0036, 0.001, 0.0004).rotateZ(0.5).applyMatrix4(M), glow(0xffffff, 0.9));
      // Three screws in the rim.
      if (k.fine) for (const a of [0.4, 2.5, 4.6]) k.add(cyl([Math.sin(a) * (R + 0.0008), Math.cos(a) * (R + 0.0008), 0.002], [Math.sin(a) * (R + 0.0008), Math.cos(a) * (R + 0.0008), 0.0058], 0.0024, 0.0021, 6).applyMatrix4(M), dark);
      // The lug the strap hooks into.
      const side = ex + R + 0.004;
      k.add(cbox(0, 0, 0.004, 0.012, 0.027, 0.007, 0.002).applyMatrix4(spot(f, side, ey, 0)), brass);
      k.mirrorFrom(m0);
      // Bridge.
      const p = (x: number, y: number, l: number) => f.onFace(x, ey + y, l) as unknown as V3;
      const gap = ex - R;
      k.add(sweep([p(-gap - 0.004, 0.006, 0.014), p(0, 0.01, 0.017), p(gap + 0.004, 0.006, 0.014)], 0.0042, 6, { smooth: 2 }), brass);
      headStrap(k, side, ey, f.face.strap, { w: 0.02, surf: LEATHER, slide: brass });
    },
  },

  // Bandit Mask — a kerchief over the lower face, knotted behind.
  'face.bandit': {
    build(k) {
      const f = k.form;
      const [, ey, , eh] = f.face.eye;
      const cloth = paint(0x9e1b25, 0.88, 0.02);
      const dark = paint(0x6f1119, 0.9, 0.02);
      const S = 0.158;
      const y1 = f.face.jaw - 0.004; // the tie, behind
      const tip = Math.min(f.face.chin, f.face.jaw) - 0.05;
      const top = (u: number) => mix(ey - eh - (f.id === CLASSIC ? 0.001 : 0.006) - 0.004 * u * u, y1 + 0.013, smooth(0.62, 1, Math.abs(u)));
      const foot = (u: number) => mix(tip + (y1 - 0.012 - tip) * Math.abs(u) ** 1.5, y1 - 0.013, smooth(0.7, 1, Math.abs(u)));
      // Folds fan out from the tie; the middle hangs off the chin.
      const lift = (u: number, v: number) => {
        const a = Math.abs(u);
        const fold = Math.sin(v * 9.5 + a * 3) * 0.0032 * smooth(0.12, 0.6, a) * (1 - 0.5 * smooth(0.85, 1, a));
        return 0.0062 + 0.006 * Math.sin(v * PI) * (1 - a) + fold + 0.004 * v * (1 - a * a);
      };
      const at = (uu: number, v: number) => {
        const u = uu * 2 - 1;
        return [u * S, mix(top(u), foot(u), v), lift(u, v)] as const;
      };
      k.add(panel(k, at, k.fine ? 26 : k.low ? 12 : 16, k.fine ? 9 : 5, 0.005), cloth);
      // The hem in your colour, and white dots along it.
      const n = k.fine ? 26 : 12;
      const hem = Array.from({ length: n + 1 }, (_, i) => {
        const u = (i / n) * 2 - 1;
        return f.onFace(u * S, foot(u) + 0.0035, lift(u, 0.96) + 0.0006) as unknown as V3;
      });
      k.add(sweep(hem, 0.0036, 4, { caps: false }), accent(0xdddddd, 0.7, 0.02));
      if (k.fine) {
        for (let i = -4; i <= 4; i++) {
          const u = i * 0.145;
          for (const v of i % 2 ? [0.7] : [0.82, 0.5]) {
            const [s, y, l] = at((u + 1) / 2, v);
            k.add(new THREE.CircleGeometry(0.0036, 8).applyMatrix4(spot(f, s, y, l + 0.0012)), surf(0xf0e2d2, 0.9, 0));
          }
        }
      }
      // The tie, a knot and two tails.
      headStrap(k, S - 0.004, y1, y1, { w: 0.019, t: 0.0045, surf: cloth });
      const back = f.at(0, y1, 0.007);
      k.add(ball(0, 0, 0, 0.018, k.fine ? 2 : 0, 0.86).scale(1.1, 1, 0.8).translate(back[0], back[1], back[2] + 0.004), cloth);
      for (const s of [1, -1]) {
        const tail = (u: number, v: number): V3 => {
          const y = y1 - (0.052 + 0.012 * s) * v ** 1.3;
          return [s * (0.008 + 0.06 * v), y + (u - 0.5) * (0.014 + 0.018 * v), back[2] + 0.004 + 0.016 * Math.sin(v * 2.4) + (u - 0.5) * 0.006 * s];
        };
        const p = plate(tail, 1, k.fine ? 6 : 3, 0.0024);
        k.addPlate(p, cloth, dark);
      }
    },
  },

  // Monocle — a gold ring over one eye, hung from the brow, a pale lens the eye
  // shines through, and a chain to the ear.
  'face.monocle': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [ex, eye] = f.face.eye;
      const [ey, R] = below(brimOver(k, ex, 0.05), eye, 0.047, 0.0065);
      const [, eay, eaz, ear] = f.face.ear;
      const M = spot(f, ex, ey, 0.0135, 0.55);
      const seg = k.seg(28, 12);
      const lay = (g: THREE.BufferGeometry) => g.rotateX(PI / 2).applyMatrix4(M);
      const knurl = k.fine ? (phi: number) => 1 + 0.012 * Math.cos(phi * 28) : undefined;
      k.add(lay(revolve(k.fine ? [[R - 0.0085, -0.004], [R - 0.0085, 0.002], [R - 0.004, 0.0055], [R + 0.002, 0.005], [R + 0.0045, 0], [R + 0.002, -0.006], [R - 0.0085, -0.004]] : [[R - 0.0085, -0.004], [R - 0.0045, 0.0055], [R + 0.004, 0.001], [R - 0.0085, -0.004]], k.fine ? 56 : seg, { rmul: knurl && ((phi: number, t: number) => (t > 0.45 && t < 0.9 ? knurl(phi) : 1)) } as never)), FRAME_GOLD);
      // The glass is clear: a bright bevel round the edge and two glints.
      const glass = surf(0xdfeefa, 0.08, 0.1, { e: 0.35 });
      k.add(lay(revolve([[R - 0.008, 0.0012], [R - 0.0112, 0.0024]], seg)), glass);
      for (const [r, a0, a1, w] of [[R - 0.0165, 0.5, 1.25, 0.0042], [R - 0.0165, 1.4, 1.62, 0.0042], [R - 0.0235, 0.62, 1.05, 0.0026]] as const) k.add(new THREE.RingGeometry(r - w / 2, r + w / 2, k.fine ? 8 : 4, 1, PI / 2 + a0 - 0.6, a1 - a0).translate(0, 0, 0.004).applyMatrix4(M), glass);
      // The bracket: over the rim, up on to the brow.
      const on = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z).applyMatrix4(M).toArray();
      const brow = Math.min(k.brim(ex) - 0.002, Math.max(Math.min(f.face.brow - 0.004, eye + 0.082), ey + R + 0.016));
      const bend = Math.min(0.01, (brow - ey - R) * 0.6);
      k.add(sweep([on(0.006, R - 0.002, 0.003), on(0.007, R + bend, 0.002), f.onFace(ex + 0.006, brow, 0.0035) as unknown as V3], 0.0046, k.fine ? 6 : 4, { smooth: 2, sy: 0.6, up: [1, 0, 0] }), FRAME_GOLD);
      // The chain: from a ring at the lens down over the cheek to a clip at the ear.
      const a = [Math.atan2(on(R * 0.75, -R * 0.75, 0)[0], on(R * 0.75, -R * 0.75, 0)[2] - AXIS_Z), 0];
      a[1] = Math.atan2(f.wrap(PI / 2, eay), eaz - Math.max(ear, 0.02) - 0.012 - AXIS_Z);
      const from = on(R * 0.74, -R * 0.74, 0);
      const n = 14;
      const sag = (i: number): V3 => {
        const t = i / n;
        const p = f.at(a[0] + (a[1] - a[0]) * t, mix(from[1], eay - 0.012, t) - 0.034 * 4 * t * (1 - t), 0.004);
        const e = (1 - t) ** 3;
        return [mix(p[0], from[0], e), mix(p[1], from[1], e), mix(p[2], from[2], e)];
      };
      const chain = Array.from({ length: n + 1 }, (_, i) => sag(i));
      if (!k.fine) k.add(sweep(chain.filter((_, i) => i % 2 === 0), 0.0032, 3), GOLD_DARK);
      else
        chain.slice(0, -1).forEach((p, i) => {
          const d = new THREE.Vector3(chain[i + 1][0] - p[0], chain[i + 1][1] - p[1], chain[i + 1][2] - p[2]);
          const len = d.length();
          const turn = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()));
          const steps = Math.max(1, Math.round(len / 0.0085));
          for (let j = 0; j < steps; j++) {
            const q = d.clone().multiplyScalar((len * (j + 0.5)) / steps);
            k.add(new THREE.TorusGeometry(0.0036, 0.0011, 4, 7).scale(1.35, 1, 1).rotateX((i * 3 + j) % 2 ? 1.35 : 0.2).applyMatrix4(turn).translate(p[0] + q.x, p[1] + q.y, p[2] + q.z), FRAME_GOLD);
          }
        });
      const end = chain[n];
      k.add(ball(end[0], end[1], end[2], 0.0065, k.fine ? 1 : 0), FRAME_GOLD);
    },
  },

  // Gas Mask — a moulded rubber snout over the lower face, two filters, an exhale
  // valve, a harness round the head.
  'face.gasmask': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [, ey, , eh] = f.face.eye;
      const rubber = paint(0x3d4432, 0.82, 0.03);
      const rubberDark = surf(0x1e2119, 0.8, 0.05);
      const wide = f.id === 'body.chunk' || f.id === 'body.crumb';
      const S = wide ? 0.13 : 0.112;
      const topY = ey - eh - (f.id === CLASSIC ? 0.0125 : 0.0095);
      const footY = f.face.chin - 0.02;
      const lift = (u: number, v: number) => {
        const a = Math.abs(u);
        return 0.004 + 0.03 * Math.max(0, 1 - a ** 2.2) * Math.sin(Math.min(1, v * 1.15 + 0.12) * PI) ** 0.8 + 0.004 * (1 - a) * (1 - v);
      };
      const at = (uu: number, v: number) => {
        const u = uu * 2 - 1;
        const narrow = 1 - 0.3 * smooth(0.35, 1, v);
        return [u * S * narrow, mix(topY - 0.006 * u * u, footY + 0.024 * u * u, v), lift(u, v)] as const;
      };
      k.add(panel(k, at, k.fine ? 18 : 10, k.fine ? 9 : 5, 0.004), rubber);
      // The seal: a rolled edge all the way round.
      const edge: V3[] = [];
      const side = k.fine ? 10 : 5;
      const go = (u0: number, v0: number, u1: number, v1: number, n: number) => {
        for (let i = 0; i < n; i++) {
          const [s, y, l] = at(mix(u0, u1, i / n), mix(v0, v1, i / n));
          edge.push(f.onFace(s, y, Math.max(0.003, l - 0.001)) as unknown as V3);
        }
      };
      go(0, 0, 1, 0, side);
      go(1, 0, 1, 1, Math.ceil(side / 2));
      go(1, 1, 0, 1, side);
      go(0, 1, 0, 0, Math.ceil(side / 2));
      k.add(sweep([...edge, edge[0]], 0.0052, k.fine ? 6 : 4, { caps: false }), rubberDark);
      // Filters on the cheeks, looking down and out.
      const seg = k.seg(18, 8);
      const can = surf(0x5b6147, 0.45, 0.5);
      const m0 = k.mark();
      const M = spot(f, S * 0.52, mix(topY, footY, 0.6), 0.024, 0.25).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0.36, 0)));
      const lay = (g: THREE.BufferGeometry) => g.rotateX(PI / 2).applyMatrix4(M);
      k.add(lay(revolve([[0.024, -0.012], [0.026, 0.002]], seg)), rubberDark);
      k.add(lay(revolve(k.fine ? [[0.031, 0], [0.0325, 0.003], [0.0325, 0.012], [0.0308, 0.0135], [0.0325, 0.015], [0.0325, 0.026], [0.03, 0.029]] : [[0.031, 0], [0.0325, 0.026], [0.03, 0.029]], seg)), can);
      k.add(lay(revolve([[0.031, 0.0285], [0.0335, 0.03], [0.0335, 0.036], [0.029, 0.038], [0.0245, 0.0345]], seg)), GUNMETAL);
      k.add(lay(revolve([[0.0245, 0.0345], [0, 0.0345]], seg)), rubberDark);
      if (k.fine) for (let i = 0; i < 7; i++) {
        const [r, a] = i ? [0.0145, (i / 6) * PI * 2] : [0, 0];
        k.add(lay(revolve([[0.0046, 0.035], [0, 0.0362]], 7, { x0: r * Math.sin(a), z0: r * Math.cos(a) })), GUNMETAL);
      }
      // Buckles where the harness meets the rubber.
      const [s1, y1] = at(1, 0.1);
      const [s2, y2] = at(1, 0.72);
      for (const [s, y] of [[s1, y1], [s2, y2]]) k.add(cbox(0, 0, 0.0065, 0.015, 0.02, 0.005, 0.0015).applyMatrix4(spot(f, s - 0.005, y, 0)), STEEL);
      k.mirrorFrom(m0);
      headStrap(k, s1 - 0.002, y1, f.face.strap, { w: wide ? 0.016 : 0.012, surf: rubberDark, slide: STEEL });
      headStrap(k, s2 - 0.002, y2, f.face.jaw - 0.004, { w: 0.016, surf: rubberDark });
      // Exhale valve.
      const V = spot(f, 0, mix(topY, footY, 0.52), 0.031, 1);
      const put = (g: THREE.BufferGeometry) => g.rotateX(PI / 2).applyMatrix4(V);
      k.add(put(revolve(k.fine ? [[0.024, -0.004], [0.024, 0.006], [0.0215, 0.009], [0.018, 0.009], [0.017, 0.006], [0, 0.006]] : [[0.024, -0.004], [0.0225, 0.008], [0, 0.007]], seg)), GUNMETAL);
      for (let i = -1; i <= 1; i++) k.add(cbox(0, i * 0.0085, k.fine ? 0.0068 : 0.0082, 0.026 - Math.abs(i) * 0.005, 0.0034, 0.002, 0.0005).applyMatrix4(V), rubberDark);
    },
  },

  // Goalie — a pale shell moulded to the face, open eyes, breathing holes and
  // stripes in the wearer's colour, two elastic straps.
  'face.hockey': {
    tucks: true,
    build(k) {
      const f = k.form;
      const { eye, chin, brow } = f.face;
      const wide = f.id !== CLASSIC && f.id !== 'body.dart';
      const W = wide ? 0.128 : 0.104;
      const top = Math.min(brow + 0.022, 1.746) - eye[1];
      const foot = eye[1] - (chin - 0.016);
      // Outline from brow to chin: broad on top, narrow below.
      const c = new THREE.CubicBezierCurve(new THREE.Vector2(0, top), new THREE.Vector2(W * 0.66, top), new THREE.Vector2(W * 1.02, top * 0.62), new THREE.Vector2(W, 0));
      const d = new THREE.CubicBezierCurve(new THREE.Vector2(W, 0), new THREE.Vector2(W * 0.98, -foot * 0.52), new THREE.Vector2(W * 0.62, -foot), new THREE.Vector2(0, -foot));
      const half = [...c.getPoints(10), ...d.getPoints(10).slice(1)].map((p) => [p.x, p.y] as [number, number]);
      // It bulges over the nose and lies on the cheeks, with a ridge down the nose
      // and hollows round the eyes.
      const ry = wide ? 0.026 : 0.0205;
      const lift = (x: number, y: number) => {
        const q = Math.max(0, 1 - (x / W) ** 2) * Math.max(0, 1 - (y / (y > 0 ? top : foot)) ** 2);
        const e = Math.hypot((x - eye[0]) / (eye[2] * 1.5), y / (ry * 1.7));
        const h = 0.0015 + 0.013 * q + 0.004 * Math.exp(-((x / 0.011) ** 2)) * smooth(-0.05, -0.02, y) * (1 - smooth(0.0, 0.03, y)) - 0.004 * Math.max(0, 1 - e * e) * q;
        return dive(k, h, x, eye[1] + y);
      };
      k.add(maskShell(k, eye[1], { half: cutOff(k, half, eye[1]), eye: [eye[0], eye[2] + 0.001, Math.min(ry, brimOver(k, eye[0], eye[2]) + 0.002 - eye[1])], tilt: 0.14, lift, thick: 0.0055, rays: 28 }), paint(0xe9e3d1, 0.4, 0.05));
      // Goalie paint, in your colour: a stripe over the brow, two bars down each cheek.
      const stripe = accent(0xffffff, 0.45, 0.05);
      const on = (x: number, y: number) => lift(x, y) + 0.008;
      const bar = (q: [number, number][], nx: number, ny: number) =>
        k.add(patch(k, eye[1], q.map(([x, y]) => [x * W, y > 0 ? y * top : y * foot]), nx, ny, on), stripe);
      bar([[-0.13, 0.4], [0.13, 0.4], [0.17, 0.9], [-0.17, 0.9]], 2, 3);
      for (const x of [1, -1]) {
        bar([[x * 0.56, -0.44], [x * 0.9, -0.3], [x * 0.93, -0.14], [x * 0.52, -0.28]], 4, 1);
        bar([[x * 0.44, -0.8], [x * 0.67, -0.66], [x * 0.8, -0.48], [x * 0.46, -0.62]], 3, 1);
      }
      // Breathing holes.
      const pit = surf(0x15161a, 0.9, 0);
      for (const [x, y] of [[0.19, -0.42], [0, -0.52], [0.33, -0.56], [0.17, -0.66], [0, -0.78], [0.34, 0.6]] as const) {
        for (const sx of x ? [1, -1] : [1]) k.add(disc(k, sx * x * W, eye[1] + (y > 0 ? y * top : y * foot), lift(x * W, y > 0 ? y * top : y * foot) + 0.0076, 0.0052), pit);
      }
      // Straps: one over the ears, one under them, on steel clips.
      const elastic = surf(0x1c1e24, 0.75, 0.02);
      const e = W * 0.94;
      const y1 = Math.min(eye[1] + top * 0.3, k.brim(e) - 0.014);
      const y2 = eye[1] - foot * 0.42;
      headStrap(k, e, y1, f.face.strap, { w: 0.014, surf: elastic, slide: STEEL });
      headStrap(k, e * 0.97, y2, f.face.jaw, { w: 0.014, surf: elastic });
      const m0 = k.mark();
      for (const y of [y1, y2]) k.add(cbox(0, 0, 0.0095, 0.016, 0.02, 0.0035, 0.0012).applyMatrix4(spot(f, e * 0.93, y, lift(e * 0.93, y - eye[1]) - 0.0015)), STEEL);
      k.mirrorFrom(m0);
    },
  },

  // Cyber HUD — an emitter on the ear, an arm to a holographic eyepiece with a
  // reticle, and a scan line across the eyes (all hard light).
  'face.cyber': {
    tucks: true,
    build(k) {
      const f = k.form;
      const holo = (e: number): Surf => hardLight(0x3dff8c, e);
      const [ex, eye] = f.face.eye;
      const ey = Math.min(eye, brimOver(k, ex, 0.05) - 0.0345);
      const [earX, earY, earZ] = f.face.ear;
      const x = earX + 0.009;
      // The emitter: a block bolted to the ear, with a lit face and an aerial.
      k.add(cbox(x, earY, earZ, 0.025, 0.056, 0.07, 0.006), GUNMETAL);
      k.add(cbox(x + 0.0125, earY - 0.004, earZ, 0.003, 0.034, 0.046, 0.001), holo(1.5));
      for (const dz of k.fine ? [-0.014, 0, 0.014] : [0]) k.add(cbox(x + 0.0143, earY - 0.004, earZ + dz, 0.0016, 0.036, 0.003, 0.0005), GUNMETAL);
      // (With a hat on it is folded back along the head.)
      const m1 = k.mark();
      k.add(hull([[-0.005, 0, 0.02], [0.005, 0, 0.02], [-0.005, 0, -0.02], [0.005, 0, -0.02], [0, 0.052, 0.03]]), GUNMETAL);
      k.add(ball(0, 0.053, 0.03, 0.0042, k.fine ? 1 : 0), holo(2.4));
      const folded = k.brim() < Infinity;
      k.xf(m1, new THREE.Matrix4().makeRotationX(folded ? PI / 2 : 0).setPosition(x, earY + (folded ? 0 : 0.026), earZ + (folded ? 0.033 : 0.002)));
      // The eyepiece: a frame with corner brackets and a reticle over glass.
      const M = spot(f, ex, ey, 0.019, 0.55);
      const w = Math.min(0.05, ex - 0.006);
      const h = 0.0305;
      const m0 = k.mark();
      const bar = (bx: number, by: number, bw: number, bh: number, e: number, z = 0) => k.add(cbox(bx, by, z, bw, bh, 0.002, 0.0005), holo(e));
      for (const s of [1, -1]) {
        bar(0, s * h, w * 2, 0.0028, 2);
        bar(s * w, 0, 0.0028, h * 2, 2);
        if (k.fine) for (const t of [1, -1]) {
          k.add(cbox(s * (w - 0.007), t * (h + 0.0005), 0.0018, 0.018, 0.0052, 0.003, 0.0008), GUNMETAL);
          k.add(cbox(s * (w + 0.0005), t * (h - 0.007), 0.0018, 0.0052, 0.018, 0.003, 0.0008), GUNMETAL);
        }
      }
      // The picture is scan lines with gaps: the eye behind stays in view.
      const rows = k.fine ? 12 : 8;
      for (let i = 0; i < rows; i++) k.add(new THREE.PlaneGeometry(w * 2, (h * 2 * 0.5) / rows).translate(0, h * (1 - (2 * i + 1) / rows), -0.0006), holo(0.55));
      k.add(new THREE.RingGeometry(0.0155, 0.0185, k.fine ? 24 : 12).translate(0, 0, 0.0012), holo(2.4));
      for (const [bx, by, bw, bh] of [[0.0265, 0, 0.014, 0.0022], [-0.0265, 0, 0.014, 0.0022], [0, 0.0225, 0.0022, 0.0085], [0, -0.0225, 0.0022, 0.0085]]) k.add(new THREE.PlaneGeometry(bw, bh).translate(bx, by, 0.0012), holo(2.4));
      // Readouts in two corners.
      for (let i = 0; i < (k.fine ? 5 : 3); i++) k.add(new THREE.PlaneGeometry(0.0026, 0.004 + ((i * 7) % 5) * 0.0016).translate(-w + 0.008 + i * 0.0045, -h + 0.009, 0.0012), holo(1.7));
      if (k.fine) for (let i = 0; i < 3; i++) k.add(new THREE.PlaneGeometry(0.013 - i * 0.003, 0.002).translate(w - 0.012 + i * 0.0015, h - 0.007 - i * 0.0042, 0.0012), holo(1.7));
      k.xf(m0, M);
      // The arm, bent round the temple.
      const on = (px: number, py: number, pz: number): V3 => new THREE.Vector3(px, py, pz).applyMatrix4(M).toArray();
      const a = on(w + 0.001, h * 0.55, 0);
      const mid = Math.atan2(a[0], a[2] - AXIS_Z);
      const from = Math.atan2(earX, earZ - 0.034 - AXIS_Z);
      const g = f.at((mid + from) / 2, (a[1] + earY + 0.018) / 2 + 0.004, 0.014) as unknown as V3;
      k.add(sweep([[x, earY + 0.016, earZ - 0.032], [Math.max(x - 0.004, g[0]), earY + 0.017, earZ - 0.05], g, a], 0.0044, k.fine ? 6 : 4, { smooth: k.fine ? 4 : 2 }), GUNMETAL);
      if (k.fine) k.add(cbox(w + 0.003, h * 0.55, -0.001, 0.009, 0.014, 0.009, 0.002).applyMatrix4(M), GUNMETAL);
      // The scan line, on to the other eye.
      const line = faceWay(f, [[ex - w, ey - 0.012], [0, ey - 0.012], [-ex, ey - 0.012], [-ex - 0.05, ey - 0.012]], 3);
      k.add(sweep([on(-w, -0.012, 0), ...line.slice(1).map(({ p, n }) => p.clone().addScaledVector(n, 0.007).toArray())], 0.0015, 4), holo(2));
    },
  },

  // Death's Head (Relic) — a chrome skull: heavy brow, open sockets, a nose cavity,
  // cheekbones and grinning teeth, with a hard-light glow in the bite.
  'face.skull': {
    tucks: true,
    build(k) {
      const f = k.form;
      const { eye, chin, brow, mouth } = f.face;
      const ey = eye[1];
      const crumb = f.id === 'body.crumb'; // hats end right above the mask and its strap: both a touch lower
      const wide = crumb || f.id === 'body.chunk';
      // Classic's and Dart's visors run wide: so do the sockets.
      const ex = wide ? eye[0] : 0.0575;
      const g = wide ? 1.14 : 1.05;
      const chrome = surf(0xd3dae2, 0.2, 0.86);
      const dark = surf(0x15171c, 0.5, 0.6);
      const bone = surf(0xeeeae0, 0.3, 0.12);
      const top = Math.min(brow + 0.03, f.id === 'body.dart' ? 1.734 : 1.758) - ey;
      const bite = Math.min(mouth + 0.002, ey - 0.056) - ey; // the upper teeth's roots
      // The upper skull: temples pinched in, cheekbones out.
      const half: [number, number][] = ([[0, top], [0.05, top * 0.98], [0.086, top * 0.72], [0.1, top * 0.36], [0.1, 0.004], [0.104, -0.02], [0.1, -0.038], [0.076, -0.047], [0.058, bite * 0.92], [0.05, bite - 0.004], [0, bite - 0.004]] as [number, number][]).map(([x, y]) => [x * g, y]);
      const ry = wide ? 0.031 : 0.034;
      const low = Math.min(ry, brimOver(k, ex, 0.04) + 0.002 - ey); // sockets a hat comes down on are wider
      const rx = Math.min(eye[2] + 0.0115, ex - 0.011) + (f.id === CLASSIC ? 0.0008 : 0) + (ry - low) * 1.05;
      const lift = (x: number, y: number) => {
        const q = Math.max(0, 1 - (x / (0.112 * g)) ** 2);
        const shelf = Math.exp(-(((y - ry - 0.008 - 0.1 * (x - ex)) / 0.0105) ** 2)) * smooth(0.0, 0.03, x); // brow ridge
        const cheek = Math.exp(-(((x - 0.088 * g) / 0.02) ** 2) - ((y + 0.026) / 0.013) ** 2);
        // Chunk's cheekbones clear the posts on its bumper.
        const post = f.id === 'body.chunk' ? 0.016 * smooth(0.064, 0.076, x) * smooth(-0.076, -0.066, y) * (1 - smooth(-0.036, -0.022, y)) : 0;
        const h = post + 0.003 + 0.009 * q + 0.0085 * shelf + 0.0075 * cheek - 0.003 * Math.exp(-(((x - 0.07 * g) / 0.018) ** 2) - ((y + 0.05) / 0.014) ** 2);
        return dive(k, h, x, ey + y);
      };
      k.add(maskShell(k, ey, { half: cutOff(k, half, ey, crumb ? 0 : 0.004), eye: [ex, rx, low], tilt: -0.16, lift, thick: 0.0055, rays: 30, rows: k.fine ? 6 : 3 }), chrome);
      // Nose cavity: an upturned heart.
      const nose = (x: number, y: number) => lift(Math.abs(x), y) + 0.0072;
      for (const s of [1, -1]) k.add(patch(k, ey, [[0, -0.012], [s * 0.004, -0.012], [s * 0.0135, -0.036], [s * 0.002, -0.031]], 2, 3, nose), dark);
      // Teeth: a row above the bite and one below, each its own.
      const nt = 4;
      const m0 = k.mark();
      for (let i = 0; i < nt; i++) {
        const s = (0.0065 + i * 0.0128) * g;
        const tall = [0.0175, 0.016, 0.0185, 0.0145][i];
        k.add(cbox(0, 0, 0, 0.0117 * g, tall, 0.007, 0.0026).applyMatrix4(spot(f, s, ey + bite - 0.006, lift(s, bite) + 0.0045)), bone);
        if (i < 3) k.add(cbox(0, 0, 0, 0.0115 * g, 0.0125, 0.0065, 0.0024).applyMatrix4(spot(f, s, ey + bite - 0.0245, 0.0115)), bone);
      }
      k.mirrorFrom(m0);
      // The glow between them.
      const by = ey + bite - 0.0165;
      k.add(ribbon(faceWay(f, [[-0.052 * g, by + 0.003], [0, by], [0.052 * g, by + 0.003]], k.fine ? 4 : 2), 0.007, 0.0015, 0.0062), hardLight(0xff3030, 1.8));
      // Lower jaw, hinged up towards the ears.
      const y0 = ey + bite - 0.0285;
      const y1 = Math.min(chin - 0.016, y0 - 0.026);
      const bone1 = new THREE.CatmullRomCurve3([[-0.086, -0.05], [-0.082, -0.066], [-0.062, 0], [-0.03, 1], [0, 1], [0.03, 1], [0.062, 0], [0.082, -0.066], [0.086, -0.05]].map(([x, y], i) => {
        const mid = (y0 + y1) / 2;
        return new THREE.Vector3(x * g, i > 2 && i < 6 ? mid : i === 2 || i === 6 ? mid + 0.007 : ey + y, 0);
      }), false, 'centripetal');
      const jaw = (u: number, v: number) => {
        const c = bone1.getPoint(u);
        const d = bone1.getTangent(u);
        const a = Math.abs(u * 2 - 1);
        const w = mix(y0 - y1, 0.016, smooth(0.45, 0.85, a));
        return [c.x + d.y * (v - 0.5) * w, c.y - d.x * (v - 0.5) * w, 0.0085 + 0.006 * Math.sin(v * PI) * (1 - 0.6 * a) - 0.003 * smooth(0.8, 1, a)] as const;
      };
      k.add(panel(k, jaw, k.fine ? 22 : 12, k.fine ? 4 : 2, 0.006), chrome);
      headStrap(k, 0.094 * g, wide ? ey + 0.004 : f.face.strap - 0.002, f.face.strap - (crumb ? 0.009 : 0), { w: 0.011, surf: dark });
    },
  },

  // Sovereign Visor (staff) — a gilded faceplate: crowned brow, gold cheek guards,
  // white enamel below the eyes, a hard-light line under them.
  'face.sovereign': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [, ey, , eh] = f.face.eye;
      const { chin, strap } = f.face;
      const wide = f.id === 'body.chunk' || f.id === 'body.crumb';
      const g = wide ? 1.14 : f.id === CLASSIC ? 1.06 : 1;
      const enamel = surf(0xf6f3ec, 0.2, 0.05);
      // The band over the brow, with a raised middle, carried on round the head. Under a
      // hat it is as tall as the brow leaves room, and the crown gives way.
      const roof = brimOver(k, 0, 0.05);
      const tall = Math.min(0.021, Math.max(0.003, roof - ey - eh - 0.001));
      const by = Math.min(ey + eh + (f.id === CLASSIC ? 0.0185 : 0.021), Math.max(roof - tall / 2, ey + eh + tall / 2 + 0.0005));
      const crowned = roof > by + 0.036;
      const X = 0.142 * g;
      const band = (u: number, v: number) => {
        const s = (u * 2 - 1) * X;
        const peak = crowned ? 0.006 * Math.exp(-((s / 0.03) ** 2)) : 0;
        const y = by + (0.5 - v) * (tall + peak) + peak * 0.5 + (strap - by) * smooth(0.7, 1, Math.abs(u * 2 - 1));
        const l = 0.0068 + 0.0035 * Math.sin(v * PI);
        return [s, y, Math.abs(s) > 0.06 ? dive(k, l, s, y) : l] as const;
      };
      k.add(panel(k, band, k.fine ? 24 : 12, k.fine ? 3 : 2, 0.007), GOLD);
      headStrap(k, X - 0.004, strap, strap, { w: 0.014, surf: GOLD_DARK });
      // The crown at the brow: three points and their gems.
      const pt = (s: number, y: number, l: number) => f.onFace(s, by + y, l) as unknown as V3;
      if (crowned) for (const [s, h, w] of [[0, 0.034, 0.0135], [0.024, 0.0235, 0.0105], [-0.024, 0.0235, 0.0105]]) k.add(hull([pt(s - w, 0.004, 0.002), pt(s + w, 0.004, 0.002), pt(s - w, 0.004, 0.0115), pt(s + w, 0.004, 0.0115), pt(s * 1.12, h, 0.003), pt(s * 1.12, h - 0.001, 0.0075)]), GOLD);
      const gem = (s: number, y: number, r: number, e: number) => {
        const q = pt(s, y, 0.013);
        k.add(octa(0, 0, 0, r, 1.4).scale(1, 1, 0.6).translate(q[0], q[1], q[2]), hardLight(e > 2.4 ? 0xffffff : 0xfff4d6, e));
      };
      if (tall > 0.012) {
        gem(0, crowned ? 0.012 : 0, 0.0068, 2.6);
        for (const s of [-0.0245, 0.0245]) gem(s, crowned ? 0.009 : 0, 0.0044, 2.2);
      }
      // Enamel plate, with a keel; it hangs from the cheek guards.
      const y0 = ey - eh - 0.0125;
      const y1 = chin - 0.012;
      const plateAt = (uu: number, v: number) => {
        const u = uu * 2 - 1;
        const a = Math.abs(u);
        return [u * mix(0.082, 0.05, smooth(0.2, 1, v)) * g, mix(y0 - 0.004 * a, y1 + 0.012 * a * a, v), 0.007 + 0.008 * (1 - a) * Math.sin(Math.min(1, v + 0.25) * PI * 0.8)] as const;
      };
      k.add(panel(k, plateAt, k.fine ? 14 : 8, k.fine ? 6 : 3, 0.007), enamel);
      const trim = (n: number, at: (t: number) => readonly [number, number, number], r: number) => k.add(sweep(Array.from({ length: n + 1 }, (_, i) => { const [s, y, l] = at(i / n); return f.onFace(s, y, l + 0.0008) as unknown as V3; }), r, k.fine ? 5 : 4, { caps: true }), GOLD);
      trim(k.fine ? 6 : 3, (t) => plateAt(0.5, 0.03 + t * 0.95), 0.0032);
      trim(k.fine ? 14 : 8, (t) => plateAt(t, 0.02), 0.0028);
      trim(k.fine ? 14 : 8, (t) => plateAt(t, 0.99), 0.0028);
      if (k.fine) for (const s of [1, -1]) for (let i = 0; i < 3; i++) k.add(ribbon(faceWay(f, [[s * 0.016 * g, mix(y0, y1, 0.42 + i * 0.13)], [s * (0.037 - i * 0.004) * g, mix(y0, y1, 0.36 + i * 0.13)]], 2), 0.0028, 0.0006, 0.0158), surf(0x4a3b1c, 0.6, 0.3));
      // Cheek guards: from the band at the temple down to the jaw.
      const m0 = k.mark();
      const guard = (u: number, v: number) => {
        const inner = mix(mix(0.13, 0.083, smooth(0.42, 0.7, v)), 0.056, smooth(0.6, 1, v)) * g;
        const outer = mix(0.14, mix(0.132, 0.086, smooth(0.5, 1, v)), smooth(0, 0.5, v)) * g;
        const [s, y] = [mix(inner, outer, u), mix(by + (strap - by) * 0.8 - 0.004, y1 + 0.006 + 0.014 * u, v)];
        return [s, y, dive(k, 0.0085 + 0.003 * Math.sin(u * PI), s, y)] as const;
      };
      k.add(panel(k, guard, k.fine ? 4 : 2, k.fine ? 10 : 5, 0.0085), GOLD);
      k.mirrorFrom(m0);
      // Hard-light line under the eyes.
      k.add(ribbon(faceWay(f, [[-0.074 * g, y0 + 0.0045], [0, y0 + 0.0055], [0.074 * g, y0 + 0.0045]], k.fine ? 6 : 3), 0.0036, 0.0012, 0.0052), hardLight(0xfff1c8, 2.4));
    },
  },

  // 3D Glasses — white card, folded at the temples and no longer quite flat; one foil
  // red, one blue, and the eyes behind them.
  'face.glasses3d': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [ex, eye, hw, eh] = f.face.eye;
      const card = surf(0xf7f2e6, 0.82, 0, { e: 0.05 });
      const X = ex + hw + 0.014;
      const [ey, H] = below(brimOver(k, X * 0.55, X * 0.45), eye, 0.033, 0.002);
      const L = 0.0125;
      const z0 = f.onFace(0, ey, L)[2];
      // `x` as somebody in front of the robot sees it: to the right.
      const at = (x: number, y: number, l: number): V3 => {
        const p = f.onFace(-x, ey + y * H, L + l);
        const flat = 0.42 * smooth(0, 0.05, Math.abs(x));
        return [p[0], p[1] + 0.0016 * Math.sin(x * 34 + 0.5), mix(p[2], Math.min(p[2], z0 - l), flat) - 0.0022 * Math.sin(x * 41 + 1) * smooth(0.02, X, Math.abs(x))];
      };
      const w = Math.min(0.0365, ex - 0.013, X - ex - 0.0085);
      const hole: [number, number][] = [[ex - w, 0.62], [ex + w, 0.66], [ex + w - 0.0035, -0.6], [ex - w + 0.0045, -0.66]];
      const half: [number, number][] = [[X * 0.42, 0.92], [X - 0.002, 0.9], [X, 0.74], [X - 0.001, -0.3], [X - 0.013, -0.86], [X * 0.6, -1], [0.032, -0.98], [0.0145, -0.52], [0.007, -0.24]];
      const step = k.fine ? 0.007 : k.low ? 0.05 : 0.022;
      const line = (pts: [number, number][]) => pts.flatMap((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], (q[1] - p[1]) * H) / step));
        return Array.from({ length: n }, (_, j) => new THREE.Vector2(mix(p[0], q[0], j / n), mix(p[1], q[1], j / n)));
      });
      const shape = new THREE.Shape(line([...half, ...half.map(([x, y]): [number, number] => [-x, y]).reverse()]));
      for (const s of [1, -1]) shape.holes.push(new THREE.Path(line(hole.map(([x, y]) => [s * x, y]))));
      const sheet = new THREE.ExtrudeGeometry(shape, { depth: 0.0024, bevelEnabled: false });
      const pos = sheet.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...(at(pos.getX(i), pos.getY(i), pos.getZ(i)) as [number, number, number]));
      k.add(sheet, card);
      // The foil sits behind the card; a robot's eye shines through in the foil's color.
      const mid = eye - ey;
      const through = (c: number, e: number): Surf => ({ c, r: 0.12, m: 0, t: 3, e });
      for (const [s, base, soft, core] of [[-1, 0xc80f1a, 0xf02418, 0xff5a40], [1, 0x0a45c0, 0x1470f0, 0x46a4ff]] as const) {
        const foil = (x: number, y: number, l: number) => at(s * x, y, -0.0012 + l);
        const [nu, nv] = k.fine ? [8, 5] : k.low ? [2, 1] : [4, 2];
        k.add(plate((u, v) => foil(ex + s * w * (2 * u - 1), -0.68 + 1.36 * v, 0), nu, nv).top, through(base, 0.26));
        const lit = (q: number, l: number) => (u: number, v: number): V3 => {
          const a = -u * PI * 2;
          const x = Math.min(ex + w, Math.max(ex - w, ex + Math.cos(a) * hw * q * v));
          return foil(x, Math.min(0.6, Math.max(-0.6, (mid + s * Math.sin(a) * eh * q * v) / H)), l);
        };
        const seg = k.fine ? 28 : k.low ? 8 : 12;
        k.add(plate(lit(0.96, 0.0011), seg, 1).top, through(soft, 0.36));
        k.add(plate(lit(0.56, 0.0019), seg, 1).top, through(core, 0.5));
        if (k.fine) k.add(plate((u, v) => foil(ex - w * 0.72 + 0.011 * v + 0.004 * u, -0.1 + 0.55 * v, 0.0026), 1, 2).top, glow(0xffffff, 0.5));
        // The fold, and the arm behind it.
        if (k.fine) k.add(plate((u, v) => at(s * (X - 0.0062 + 0.0011 * u), -0.52 + 1.36 * v, 0.0027), 1, 4).top, surf(0xc9bfa9, 0.9, 0));
        const way = temple(k, at(s * (X - 0.0012), 0.3, 0.0006), { r: 0.0074, sy: 0.17, sides: 4, surf: card });
        if (way && k.fine) print3D(k, way);
      }
    },
  },
};
