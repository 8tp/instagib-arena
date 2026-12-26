import * as THREE from 'three';
import { EARNED_HATS } from './earned';
import { SHELF_HATS } from './shelf';
import {
  CHROME,
  CREST_TOP,
  DARK,
  GOLD,
  GOLD_DARK,
  GUNMETAL,
  HELM_Z0,
  HELM_ZS,
  Kit,
  STEEL,
  WHITE,
  accent,
  aim,
  ball,
  cbox,
  cyl,
  deform,
  ellipsePath,
  extrude,
  faceOut,
  glow,
  hardLight,
  helmR,
  hull,
  octa,
  onHelm,
  paint,
  plate,
  revolve,
  rot,
  shell,
  spiralPath,
  starShape,
  stringLights,
  surf,
  sweep,
  type RevolveOpts,
  type Surf,
  type V3,
} from './kit';
import { CLASSIC } from '../character/robots/registry';
import { HAT_CEILING, hatRoom, rimAt, type Form } from './form';
import { Wall, arch, bill, circletAt, crownY, headUp, hoop, roll, spot, sweatband, type Profile, type Warp } from './hatkit';
import type { WearSpec } from './spec';

// ── Hats ─────────────────────────────────────────────────────────────────────
// Authored around the combatant's helmet (character/body.ts): dome equator
// y 1.68 (r 0.146, the ellipse is 1.13× deeper than wide, +0.006 back), crown
// 1.794, visor band 1.631–1.679 across the front ±70°, ear pods x ±0.128–0.165
// at y 1.585–1.679. Everything a hat puts on the helmet starts at y ≥ 1.683 so
// the visor stays clear; brims ride just above it.

const PI = Math.PI;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const sm = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Festive lights around a conformal band.
function festiveBand(k: Kit, y: number, off: number, bulbs = 12) {
  stringLights(k, ellipsePath(y, helmR(y) + off, 16), { bulbs });
}

// Spiral lights around an (elliptical) crown.
function festiveSpiral(k: Kit, y0: number, y1: number, r0: number, r1: number, turns: number, zs = 1.1, bulbs = 14, z0 = HELM_Z0) {
  const pts = spiralPath(y0, y1, r0, r1, turns, 30).map(([x, y, z]) => [x, y, z0 + z * zs] as V3);
  stringLights(k, pts, { closed: false, bulbs, droop: 0.006 });
}

const LEATHER_BAND = surf(0x2a1a10, 0.6, 0.1);

const _w = new THREE.Vector3();
const M = new THREE.Matrix4();
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

// The jester's three points (1 left, −1 right, 0 behind): where each grows out of the
// cap, and where its bell hangs. They rise as far as there is room.
const JESTER_BASE: Record<1 | -1 | 0, V3> = { 1: [0.07, 1.772, 0], [-1]: [-0.07, 1.772, 0], 0: [0, 1.772, 0.075] };
const JESTER_BELL: Record<1 | -1 | 0, V3> = { 1: [0.281, 1.756, 0.03], [-1]: [-0.281, 1.756, 0.03], 0: [0, 1.768, 0.285] };
function jesterPoints(k: Kit): { way: THREE.CatmullRomCurve3; base: V3; s: 1 | -1 | 0 }[] {
  return ([1, -1, 0] as const).map((s) => {
    const [x, y, z] = JESTER_BASE[s];
    const e = JESTER_BELL[s];
    const rise = Math.min(0.092, HAT_CEILING - 0.046 - k.on(JESTER_BASE[s], 'over')[1]);
    const out = (f: number, up: number): THREE.Vector3 => new THREE.Vector3(x + (e[0] - x) * f, up > 0 ? y + up * rise : y + (e[1] - y) * -up, z + (e[2] - z) * f);
    return { way: new THREE.CatmullRomCurve3([out(-0.1, 0.02), out(0.24, 0.72), out(0.58, 1), out(0.88, 0.62), out(1, -1)], false, 'centripetal'), base: JESTER_BASE[s], s };
  });
}

// Where the sallet's plume leaves its socket.
const PLUME: V3 = [0, 1.7885, 0.1615];

// The tricorn's turned-up brim, a triangle with its corners in front and behind the
// ears: `h` 0 at the fold … 1 at the wall's edge (below 0: the brim, towards the head),
// `lift` out from it. The front corner rises like a bow, clear of the eyes.
function tricorn(phi: number, h: number, lift: number): V3 {
  const near = (a: number) => Math.max(0, Math.cos(phi - a)) ** 4;
  const tri = (near(0) + near(PI / 3 + PI) + near(PI - PI / 3)) ** -0.25; // 1 mid-wall … 1.68 corner
  const c = clamp01((tri - 1) / 0.68);
  const bow = c * Math.max(0, -Math.cos(phi)) ** 3;
  const fold = 1.688 + 0.008 * c + 0.012 * bow;
  const wall = 0.096 - 0.052 * c ** 0.8 - 0.004 * bow;
  const up = Math.max(0, h);
  let r = 0.19 + 0.08 * c - (0.012 - 0.016 * c) * up + lift;
  if (h < 0) r = 0.15 + (r - 0.15) * (1 + h);
  const y = h < 0 ? fold - 0.0035 + (1.6845 - fold + 0.0035) * Math.min(1, -h * 1.6) : fold + wall * h - (h === 0 ? 0.002 : 0);
  return [r * Math.sin(phi), y, HELM_Z0 + 1.06 * r * Math.cos(phi)];
}

// The mortarboard: where it lies on the cap, and where its tassel goes over the edge.
const BOARD_AT: V3 = [0, 1.811, HELM_Z0];
const BOARD = new THREE.Matrix4().compose(new THREE.Vector3(...BOARD_AT), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.03, 0.12, 0)), new THREE.Vector3(1, 1, 1));
const tasselAt = () => new THREE.Vector3(0.128, 0.0005, -0.1975).applyMatrix4(BOARD).toArray() as unknown as V3;

// The party hat's cone, leaning, its edge cut to the head it stands on: a point at angle
// `phi`, `v` of the way from the edge to the tip.
function partyCone(k: Kit): { at: (phi: number, v: number, lift: number) => V3; tip: V3; axis: THREE.Vector3; n: number } {
  const f = k.form;
  // A flat, wide head has little room under the ceiling: there it sits by the edge, leaning
  // out, and is bigger.
  const [x0, r0, lean] = f.id === 'body.chunk' ? [0.058, 0.084, 0.36] : f.id === 'body.crumb' ? [0.08, 0.086, 0.42] : [0.022, 0.071, 0.2];
  const axis = new THREE.Vector3(lean, 0.95, 0.09).normalize();
  const c = new THREE.Vector3(x0, f.over(x0, 0.012), 0.012);
  const tip = c.clone().addScaledVector(axis, (HAT_CEILING - 0.0335 - c.y) / axis.y);
  const [X, Z] = [new THREE.Vector3(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), new THREE.Vector3()];
  Z.crossVectors(X, axis).normalize();
  const n = k.fine ? 40 : k.seg(20, 10);
  const edge = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * PI * 2;
    const q = c.clone().addScaledVector(X, r0 * Math.sin(a)).addScaledVector(Z, r0 * Math.cos(a)).sub(tip);
    let t = 0.7;
    while (t < 1.5 && tip.y + q.y * t > f.over(tip.x + q.x * t, tip.z + q.z * t) + 0.0005) t += 0.004;
    return q.multiplyScalar(t).add(tip);
  });
  const p = new THREE.Vector3();
  const out = new THREE.Vector3();
  const at = (phi: number, v: number, lift: number): V3 => {
    const a = (((phi / (PI * 2)) % 1) + 1) % 1;
    const i = Math.min(n - 1, Math.floor(a * n));
    p.copy(edge[i]).lerp(edge[i + 1], a * n - i);
    out.copy(X).multiplyScalar(Math.sin(phi)).addScaledVector(Z, Math.cos(phi)).addScaledVector(axis, 0.55).normalize();
    p.lerp(tip, v).addScaledVector(out, lift);
    return [p.x, p.y, p.z];
  };
  return { at, tip: [tip.x, tip.y, tip.z], axis, n };
}

// The headphones on this robot: where a cup sits, the side of the head next to it, and the
// band from one to the other (`t` −1…1), just clear of the head.
function headset(f: Form): { x: number; y: number; z: number; side: (y: number, z: number) => number; arc: (t: number) => V3 } {
  const [ex, y, z] = f.face.ear;
  const side = (h: number, d: number): number => {
    let [lo, hi] = [0, PI];
    for (let i = 0; i < 18; i++) {
      const a = (lo + hi) / 2;
      if (f.wrap(a, h) * Math.cos(a) > d - HELM_Z0) lo = a;
      else hi = a;
    }
    return f.wrap(lo, h) * Math.sin(lo);
  };
  const x = Math.max(ex, side(y, z) + 0.018) + 0.003;
  const X = x + 0.0125;
  const foot = y + 0.1;
  const top = Math.max(crownY(f, 0, z) + 0.0145, f.id === CLASSIC ? CREST_TOP + 0.006 : 0);
  let n = 2;
  const at = (a: number): V3 => [X * Math.sign(a) * Math.abs(Math.sin(a)) ** (2 / n), foot + (top - foot) * Math.max(0, Math.cos(a)) ** (2 / n), z];
  const clear = () => { for (let a = 0.05; a < 1.5; a += 0.05) { const p = at(a); if (p[1] < f.over(p[0], z) + 0.009) return false; } return true; };
  while (n < 7 && !clear()) n += 0.2;
  return { x, y, z, side, arc: (t) => at((t * PI) / 2) };
}

const circlet = (f: Form, n: number, up: number, off: number): V3[] => Array.from({ length: n }, (_, i) => circletAt(f, (i / n) * PI * 2, up, off));

// A spike of the Voidcrown: where it stands, how tall it is, where it ends (`R`: the room).
function voidSpike(i: number, R: number): { phi: number; h: number; tip: V3 } {
  const phi = PI + ((i - 3) / 7) * PI * 1.96;
  const h = R * [0.52, 0.64, 0.82, 1, 0.78, 0.68, 0.5][i];
  return { phi, h, tip: [0.176 * Math.sin(phi), 1.731 + h, HELM_Z0 + HELM_ZS * 0.176 * Math.cos(phi)] };
}

// ── Builders ────────────────────────────────────────────────────────────────

export const HAT_SPECS: Record<string, WearSpec> = {
  ...EARNED_HATS,
  ...SHELF_HATS,
  // Field Cap — a patrol cap: navy twill, straight sides, a flat top raked forward,
  // short bill, a wide band in the wearer's colour with a leather strap over it.
  'hat.cap': {
    build(k) {
      const cloth = paint(0x2b3a55, 0.7, 0.03);
      const piping = paint(0x1b2740, 0.62, 0.04);
      const seg = k.seg(36, 16);
      const rake: Warp = (v) => void (v.y -= 0.014 * clamp01((v.y - 1.716) / 0.08) * Math.max(-1, Math.min(1, (v.z - HELM_Z0) / 0.17)));
      const w = new Wall([[0.144, 1.685], [0.1535, 1.6835], [0.1555, 1.715], [0.159, 1.79], [0.157, 1.796], [0.151, 1.7985], [0, 1.7965]], { warp: rake });
      k.add(w.mesh(seg), cloth);
      k.add(deform(shell(roll(0.1575, 1.7935, 0.0032, k.fine), seg), rake), piping);
      k.add(shell([[0.153, 1.6845], [0.1575, 1.6855], [0.159, 1.7145], [0.1555, 1.716]], seg), accent(0xf0f0f0, 0.55, 0.04));
      bill(k, { y: 1.696, r: 0.151, L: 0.088, arc: 1.12, dip: 0.003, droop: 0.007, t: 0.005, top: paint(0x22304a, 0.6, 0.04), under: surf(0x16203a, 0.8, 0.02), edge: piping, stitch: paint(0x3b4d70, 0.7, 0.02) });
      // The strap, from button to button.
      const strap = (s: number): V3 => {
        const p = onHelm(PI + s * 1.2, 1.6985, 0);
        const d = Math.hypot(p[0], (p[2] - HELM_Z0) / HELM_ZS);
        return [(p[0] / d) * 0.1605, 1.6985 + 0.007 * s * s, HELM_Z0 + ((p[2] - HELM_Z0) / d) * 0.1605];
      };
      const n = k.seg(18, 8);
      k.add(sweep(Array.from({ length: n + 1 }, (_, i) => strap((i / n) * 2 - 1)), 0.0045, 4, { sy: 0.45, up: [0, 1, 0] }), surf(0x15171d, 0.45, 0.05));
      for (const s of [1, -1]) {
        const m0 = k.mark();
        const p = strap(s);
        k.add(ball(p[0], p[1], p[2], 0.0078, k.fine ? 2 : 0), GOLD);
        k.pin(m0, p);
      }
      // Badge: a light hexagon with a core in the wearer's colour.
      const hex = (r: number, t: number, z: number) => cyl([0, 0, z], [0, 0, z + t], r, r * 0.9, 6);
      const v = w.v(1.756);
      k.add(w.lay(hex(0.0215, 0.004, 0), PI, v), surf(0xe9e5d8, 0.6, 0));
      if (k.fine) k.add(w.lay(hex(0.0165, 0.001, 0.004), PI, v), piping);
      k.add(w.lay(hex(0.0125, 0.0035, 0.004), PI, v), accent(0x9a9a9a, 0.4, 0.1));
      if (k.fine) {
        for (const phi of [PI / 2 - 0.12, PI / 2 + 0.12, -PI / 2 - 0.12, -PI / 2 + 0.12]) {
          k.add(w.lay(spot(0.0034), phi, w.v(1.772)), surf(0x0c1019, 0.9, 0));
          k.add(w.lay(hoop(0.0032, 0.0055, 10), phi, w.v(1.772), 0.0018), GOLD_DARK);
        }
        for (const phi of [0, PI / 2, -PI / 2]) k.add(w.seam(phi, w.v(1.716), w.v(1.79), 0.0012, 3), piping);
        k.add(sweatband(seg), surf(0x4b3524, 0.75, 0));
      }
    },
    festive: (k) => festiveBand(k, 1.705, 0.024),
  },

  // Beanie — ribbed knit, rolled cuff, white pom-pom.
  'hat.beanie': {
    seat: 'over',
    build(k) {
      const seg = k.seg(48, 20);
      const knit = accent(0xd8d8d8, 0.88, 0);
      const cuff = accent(0x8c8c8c, 0.85, 0);
      const ribs = (amt: number) => (phi: number) => (k.fine ? 1 + amt * Math.cos(24 * phi) : 1);
      // The cuff: folded up, open at the top so the knit goes in behind it.
      k.add(shell([[0.1455, 1.689], [0.151, 1.6815], [0.1655, 1.683], [0.1695, 1.691], [0.1685, 1.714], [0.1645, 1.721], [0.158, 1.7185]], seg, { rmul: ribs(0.014) }), cuff);
      // The crown, slouched back; the pompom ends at the ceiling.
      const R = 0.037;
      const top = Math.min(1.862, k.ceiling('over') - R * 1.12);
      const slouch = (v: THREE.Vector3) => {
        const t = clamp01((v.y - 1.74) / (top - 1.74));
        v.z += 0.05 * t * t;
        v.y -= 0.012 * t * t;
      };
      const H = top - 1.712;
      const n = k.fine ? 9 : 6;
      const prof = Array.from({ length: n + 1 }, (_, i) => {
        const t = (i / n) * (PI / 2);
        return [0.1615 * Math.cos(t) ** 0.7, 1.712 + H * Math.sin(t) ** 1.15] as [number, number];
      });
      prof[n][0] = 0;
      k.add(deform(shell(prof, seg, { rmul: (phi, t) => (k.fine ? 1 + 0.011 * Math.cos(24 * phi) * (1 - t) : 1) }), slouch), knit);
      // A knitted stripe.
      const y0 = 1.712 + H * 0.3;
      const y1 = 1.712 + H * 0.46;
      const rAt = (y: number) => {
        const t = Math.asin(((y - 1.712) / H) ** (1 / 1.15));
        return 0.1615 * Math.cos(t) ** 0.7;
      };
      const zig = (phi: number) => (k.fine ? 0.0035 * Math.abs(((phi * 24) / PI) % 2 - 1) : 0);
      k.add(deform(shell([[rAt(y0) + 0.0035, y0], [rAt((y0 + y1) / 2) + 0.0042, (y0 + y1) / 2], [rAt(y1) + 0.0035, y1]], seg, { ydel: zig }), slouch), surf(0xf1eee6, 0.88, 0));
      // Pompom: wool, not a ball.
      const c = new THREE.Vector3(0, top, HELM_Z0);
      slouch(c);
      const at: V3 = [c.x, c.y + R * 0.1, c.z + 0.01];
      const m0 = k.mark();
      k.add(ball(at[0], at[1], at[2], R * 0.9, k.fine ? 2 : k.low ? 0 : 1), surf(0xe9e4d8, 0.98, 0));
      if (k.fine) {
        for (let i = 0; i < 46; i++) {
          const y = 1 - (2 * (i + 0.5)) / 46;
          const a = i * 2.39996;
          const r = Math.sqrt(1 - y * y);
          const d = new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
          k.add(new THREE.TetrahedronGeometry(0.0115 + 0.003 * Math.sin(i * 7.3), 0).rotateX(i).rotateY(i * 1.7).translate(at[0] + d.x * R * 0.9, at[1] + d.y * R * 0.9, at[2] + d.z * R * 0.9), surf(0xf8f5ee, 0.95, 0));
        }
      }
      k.pin(m0, at);
    },
    festive: (k) => festiveBand(k, 1.708, 0.03),
  },

  // Bandana — a do-rag: red cotton pulled tight and knotted behind, tails hanging,
  // white dots printed on it.
  'hat.bandana': {
    seat: 'over',
    build(k) {
      const red = paint(0xb3202a, 0.78, 0.02);
      const dark = paint(0x8f1922, 0.8, 0.02);
      const seg = k.seg(44, 18);
      // Creases run to the knot.
      const pull: Warp = (v) => {
        const [x, z] = [v.x, (v.z - HELM_Z0) / HELM_ZS];
        const r = Math.hypot(x, z) || 1;
        const back = clamp01((z / r - 0.1) / 0.9);
        const d = k.fine ? 0.0034 * back * Math.sin((v.y - 1.7) * 170 + Math.abs(x) * 26) * clamp01((1.79 - v.y) / 0.03) : 0;
        v.x += (x / r) * d;
        v.z += (z / r) * d * HELM_ZS;
      };
      const w = new Wall([[0.139, 1.6838], [0.1525, 1.6825], ...arch(0.1548, 1.692, 0.113, k.fine ? 10 : 6, 0.62, 1.05)], { warp: pull });
      k.add(w.mesh(seg), red);
      k.add(shell([[0.1535, 1.683], [0.1572, 1.6845], [0.1578, 1.696], [0.1545, 1.6975]], seg), dark);
      // The knot, and two tails cut on the slant.
      const kz = HELM_Z0 + HELM_ZS * 0.1565;
      const m0 = k.mark();
      k.add(ball(0, 0, 0, 0.0165, k.fine ? 2 : 1, 0.85).scale(1.1, 1, 0.8).translate(0, 1.693, kz + 0.007), red);
      for (const s of [1, -1]) {
        k.add(sweep([[s * 0.052, 1.6935, kz - 0.0105], [s * 0.03, 1.6945, kz + 0.001], [s * 0.008, 1.694, kz + 0.007]], (t) => 0.0052 + 0.0058 * t, k.fine ? 7 : 4, { up: [0, 1, 0], sy: 0.6 }), red);
        const tail = plate(
          (u, v) => {
            const wide = 0.014 + 0.025 * sm(0, 0.55, v);
            const y = -0.004 - (0.098 + 0.02 * (s > 0 ? u : 1 - u)) * v * (s > 0 ? 1 : 0.86);
            return [s * (0.004 + 0.034 * v) + (u - 0.5) * wide, 1.692 + y, kz + 0.012 + 0.03 * Math.sin(v * 1.9) + (k.fine ? 0.005 * Math.sin(u * 5 + v * 4 + s) * v : 0)] as V3;
          },
          k.fine ? 4 : 1,
          k.fine ? 8 : 3,
          k.fine ? 0.0016 : 0,
        );
        k.addPlate(tail, red, dark, dark);
      }
      k.pin(m0, [0, 1.693, kz]);
      // Printed on the cloth: a ring of dots, a wider one, and so on up.
      const dot = surf(0xf2eee4, 0.8, 0);
      const rows = k.fine ? [[1.713, 13, 0], [1.739, 12, 0.5], [1.765, 10, 0], [1.787, 6, 0.5]] : [[1.72, 9, 0.5], [1.756, 7, 0], [1.785, 4, 0.5]];
      for (const [y, n, off] of rows) {
        for (let i = 0; i < n; i++) k.add(w.lay(spot(k.fine ? 0.0068 : 0.0082, k.fine ? 10 : 5), PI + ((i + off) / n) * PI * 2, w.v(y), k.fine ? 0.0016 : 0.0022), dot);
      }
    },
    festive: (k) => festiveBand(k, 1.702, 0.022),
  },

  // Party Hat — a striped cone, stood on the head at a jaunty angle, with a frill where
  // it touches and a tinsel pompom.
  'hat.party': {
    seat: 'top',
    build(k) {
      const m0 = k.mark();
      const { at, tip, axis, n } = partyCone(k);
      const stripes: Surf[] = [accent(0xe0e0e0, 0.4, 0.1), surf(0xf6f3ec, 0.45, 0.05)];
      const N = 5;
      const sheet = (v0: number, v1: number, lift: number) => plate((u, v) => at(u * PI * 2, v0 + (v1 - v0) * v, lift), n, 1).top;
      for (let i = 0; i < N; i++) k.add(sheet(i / N, (i + 1) / N, 0), stripes[i % 2]);
      // Where the card overlaps, and foil stars on the white stripes.
      const foil = glow(0xffcf3d, 0.15, { r: 0.25, m: 0.7 });
      if (k.fine) {
        k.add(plate((u, v) => at(0.5 + u * 0.05, v * 0.98, 0.0008 * (1 - u)), 1, 6).top, surf(0xd9d5ca, 0.5, 0.05));
        for (const [phi, v, r] of [[PI, 0.3, 0.0085], [PI - 1.5, 0.29, 0.0075], [PI + 1.45, 0.31, 0.0075], [PI + 2.7, 0.3, 0.008], [PI - 0.75, 0.68, 0.006], [PI + 0.8, 0.7, 0.006]] as const) {
          const flat = new THREE.ShapeGeometry(starShape(5, r, r * 0.45));
          k.add(deform(flat, (p) => void p.set(...(at(phi + p.x / (0.075 * (1 - v)), v + p.y / 0.11, 0.0012) as [number, number, number]))), foil);
        }
      }
      // The frill lies on the head all the way round.
      const gold = surf(0xffd23b, 0.45, 0.2);
      const m = k.fine ? 72 : 36;
      const frill = (phi: number, v: number): V3 => {
        const p = at(phi, 0, 0);
        const wave = k.fine ? 0.5 + 0.5 * Math.cos(phi * 18) : Math.round((phi / (PI * 2)) * m) % 2;
        const out = v * (0.021 + 0.004 * wave);
        const x = p[0] + Math.sin(phi) * out;
        const z = p[2] + Math.cos(phi) * out;
        return [x, v ? Math.max(k.form.over(x, z) + 0.0015 + 0.007 * wave, p[1] - 0.012 + 0.007 * wave) : p[1] + 0.007, z];
      };
      k.add(plate((u, v) => frill(u * PI * 2, v), m, k.fine ? 2 : 1).top, gold);
      k.add(sweep(Array.from({ length: n + 1 }, (_, i) => at((i / n) * PI * 2, 0.045, 0.001)), 0.0034, k.fine ? 5 : 3, { caps: false }), surf(0xe0a92a, 0.4, 0.4));
      // Tinsel.
      const c = new THREE.Vector3(...tip).addScaledVector(axis, 0.006);
      k.add(ball(c.x, c.y, c.z, k.fine ? 0.013 : 0.023, k.low ? 0 : 1), foil);
      if (k.fine) {
        for (let i = 0; i < 70; i++) {
          const y = 1 - (2 * (i + 0.5)) / 70;
          const a = i * 2.39996;
          const r = Math.sqrt(1 - y * y);
          const d = new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
          const s = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.0022);
          const l = 0.0235 + 0.0035 * Math.sin(i * 5.1);
          k.add(new THREE.BufferGeometry().setFromPoints([c.clone().add(s), c.clone().sub(s), c.clone().addScaledVector(d, l)]), i % 5 ? foil : stripes[0]);
        }
      }
      k.pin(m0);
    },
    festive(k) {
      const m0 = k.mark();
      const { at } = partyCone(k);
      stringLights(k, Array.from({ length: 23 }, (_, i) => at((i / 22) * PI * 3.6, 0.12 + 0.68 * (i / 22), 0.004)), { closed: false, bulbs: 10, droop: 0.003, size: 0.008 });
      k.pin(m0);
    },
  },

  // Ballcap Pro — a high six-panel crown, a dead-flat bill with a green underside, the
  // gold sticker still on it.
  'hat.baseball': {
    build(k) {
      const navy = paint(0x1f2d52, 0.62, 0.04);
      const thread = paint(0x35487c, 0.7, 0.02);
      const seg = k.seg(36, 18);
      // The two front panels are stiffened and stand up.
      const front: Warp = (v) => {
        const t = clamp01((v.y - 1.7) / 0.09);
        const f = clamp01(-(v.z - HELM_Z0) / 0.16);
        v.y += 0.011 * t * f;
        v.z -= 0.007 * Math.sin(t * PI) * f;
      };
      const top = 1.826;
      const w = new Wall([[0.144, 1.685], [0.1535, 1.6835], ...arch(0.156, 1.7, top - 1.7, k.fine ? 9 : 6, 0.62, 1.05)], { warp: front });
      k.add(w.mesh(seg), navy);
      const v0 = w.v(1.6845);
      for (let i = 0; i < 6; i++) k.add(w.seam((i * PI) / 3, v0, w.len - 0.004, 0.0016, k.fine ? 9 : 4, { lift: 0.0002 }), thread);
      const [bx, by, bz] = w.at(0, w.len);
      const m0 = k.mark();
      k.add(ball(bx, by + 0.001, bz, 0.0125, k.fine ? 2 : 1, 0.55), navy);
      k.pin(m0, [bx, by, bz]);
      const at = bill(k, { y: 1.6935, r: 0.15, L: 0.122, arc: 1.14, dip: 0.003, droop: 0.004, t: 0.005, top: navy, under: surf(0x2d5a33, 0.8, 0.02), edge: navy, stitch: thread, rows: [0.24, 0.4, 0.56, 0.72, 0.87] });
      const m1 = k.mark();
      const p = at(-0.34, 0.6, 0);
      k.add(cyl(p, [p[0], p[1] + 0.0016, p[2]], 0.0145, 0.0145, k.seg(18, 8)), glow(0xf2c14a, 0.25, { r: 0.25, m: 0.8 }));
      if (k.fine) k.add(cyl([p[0], p[1] + 0.0016, p[2]], [p[0], p[1] + 0.0021, p[2]], 0.0085, 0.0085, 14), glow(0xfbe29a, 0.2, { r: 0.35, m: 0.6 }));
      k.pin(m1, p);
      // A white roundel with a star in the wearer's colour, embroidered.
      const v = w.v(1.752);
      k.add(w.lay(cyl([0, 0, 0], [0, 0, 0.0028], 0.0285, 0.0275, k.seg(24, 12)), PI, v), WHITE);
      if (k.fine) k.add(w.lay(hoop(0.023, 0.0248, 24), PI, v, 0.0042), navy);
      k.add(w.lay(extrude(starShape(5, 0.0195, 0.0086), 0.0024).translate(0, 0, 0.0046), PI, v), accent(0xffffff, 0.45, 0.05));
      if (k.fine) {
        for (let i = 0; i < 6; i++) {
          const phi = ((i + 0.5) * PI) / 3;
          k.add(w.lay(spot(0.003), phi, w.v(1.795)), surf(0x0b1020, 0.9, 0));
          k.add(w.lay(hoop(0.0028, 0.0052, 10), phi, w.v(1.795), 0.0016), thread);
        }
        // The opening at the back with its snap strap.
        const gap = new THREE.Shape();
        gap.moveTo(-0.036, 0.006);
        gap.quadraticCurveTo(-0.034, 0.042, 0, 0.043);
        gap.quadraticCurveTo(0.034, 0.042, 0.036, 0.006);
        gap.closePath();
        k.add(w.lay(new THREE.ShapeGeometry(gap, 7), 0, v0), surf(0x0a0f1d, 0.95, 0));
        k.add(w.lay(cbox(0, 0.012, 0.0014, 0.088, 0.0125, 0.0028, 0.001), 0, v0), navy);
        for (let i = -3; i <= 3; i++) k.add(w.lay(ball(i * 0.0105, 0.012, 0.0034, 0.0021, 0), 0, v0), thread);
        k.add(sweatband(seg), surf(0xe9e4d8, 0.85, 0));
      }
    },
    festive: (k) => festiveBand(k, 1.708, 0.022),
  },

  // Hard Hat — yellow shell with three ribs, a rain gutter and a peak; the lamp rides on
  // a rubber strap, its battery at the back.
  'hat.hardhat': {
    build(k) {
      const yel = paint(0xf2b705, 0.42, 0.08);
      const rubber = surf(0x1d2026, 0.8, 0.02);
      const seg = k.seg(36, 16);
      const peak = (phi: number, t: number) => (t > 0.2 ? 1 + 0.19 * Math.max(0, -Math.cos(phi)) ** 3 : 1);
      const rim = (prof: Profile, o: RevolveOpts = {}) => shell(prof, seg, { rmul: (phi) => peak(phi, 1), ydel: (phi) => -0.004 * Math.max(0, -Math.cos(phi)) ** 3, ...o });
      // Under the brim, its gutter edge, and back up to the shell.
      k.add(shell([[0.144, 1.6865], [0.187, 1.684]], seg, { rmul: peak, ydel: (phi, t) => -0.004 * t * Math.max(0, -Math.cos(phi)) ** 3 }), yel);
      k.add(rim(k.fine ? [[0.187, 1.684], [0.1935, 1.686], [0.1945, 1.691], [0.1915, 1.6945], [0.1885, 1.692]] : [[0.187, 1.684], [0.1945, 1.688], [0.1885, 1.6935]]), yel);
      k.add(shell([[0.1885, 1.692], [0.168, 1.697]], seg, { rmul: (phi, t) => peak(phi, 1 - t), ydel: (phi, t) => -0.004 * (1 - t) * Math.max(0, -Math.cos(phi)) ** 3 }), yel);
      const w = new Wall(arch(0.168, 1.697, 0.135, k.fine ? 9 : 6, 0.62, 1.05));
      k.add(w.mesh(seg), yel);
      // Ribs, front to back over the crown.
      for (const x of [0, -0.046, 0.046]) {
        const n = k.fine ? 18 : 8;
        const half: V3[] = [];
        for (let i = 0; i <= n / 2; i++) {
          const v = w.v(1.744) + (w.len - w.v(1.744)) * (i / (n / 2)) * (x ? 0.8 : 1);
          let phi = PI;
          for (let j = 0; j < 12; j++) phi = PI - Math.asin(Math.min(1, x / Math.max(Math.abs(x), 1e-6, Math.hypot(w.at(phi, v)[0], (w.at(phi, v)[2] - HELM_Z0) / HELM_ZS))));
          half.push(w.at(phi, v, 0.001));
        }
        const path = [...half, ...half.slice(0, x ? undefined : -1).reverse().map(([a, b, c]) => [a, b, 2 * HELM_Z0 - c] as V3)];
        k.add(sweep(path, (t) => 0.0075 * Math.min(1, 0.25 + 9 * t, 0.25 + 9 * (1 - t)), k.fine ? 6 : 4, { sy: 1.5, up: [0, 1, 0], caps: false }), yel);
      }
      // The strap, and the lamp in its cradle.
      k.add(shell([[0.1655, 1.7075], [0.1705, 1.7085], [0.1695, 1.7255], [0.1645, 1.7265]], seg), rubber);
      const y = 1.7185;
      const z = HELM_Z0 - HELM_ZS * 0.168;
      const m0 = k.mark();
      k.add(cbox(0, y, z - 0.003, 0.056, 0.034, 0.012, 0.004), DARK);
      const n = k.seg(20, 10);
      k.add(revolve([[0.0165, 0.006], [0.0215, 0.012], [0.0245, 0.026], [0.0255, 0.0285], [0.0225, 0.029], [0.0205, 0.025]], n).rotateX(-PI / 2).translate(0, y + 0.002, z), GUNMETAL);
      k.add(revolve(k.fine ? [[0.0205, 0.025], [0.0165, 0.0265], [0.009, 0.0275], [0, 0.028]] : [[0.0215, 0.026], [0, 0.028]], n).rotateX(-PI / 2).translate(0, y + 0.002, z), glow(0xfff1c0, 1.6));
      for (const s of [1, -1]) k.add(cyl([s * 0.0225, y + 0.002, z - 0.014], [s * 0.03, y + 0.002, z - 0.012], 0.0055, 0.005, k.seg(10, 5)), DARK);
      k.pin(m0, [0, y, z]);
      const m1 = k.mark();
      const b = HELM_Z0 + HELM_ZS * 0.168;
      k.add(cbox(0, y, b + 0.007, 0.05, 0.028, 0.02, 0.005), DARK);
      if (k.fine) k.add(ball(0.015, y + 0.004, b + 0.0172, 0.0026, 1), glow(0x59ff8a, 1.4));
      k.pin(m1, [0, y, b]);
      if (k.fine) {
        // The cable runs along the strap.
        const cable = Array.from({ length: 15 }, (_, i): V3 => { const a = PI - 0.18 - (i / 14) * (PI - 0.36); const r = 0.1715; return [r * Math.sin(a), y + 0.004 * Math.sin((i / 14) * PI), HELM_Z0 + HELM_ZS * r * Math.cos(a)]; });
        k.add(sweep(cable, 0.0022, 5, { caps: false }), DARK);
        // Vents, a knock or two, and the inspection sticker.
        for (const s of [1, -1]) for (const d of [-0.16, 0, 0.16]) k.add(w.lay(cbox(0, 0, 0, 0.016, 0.0045, 0.001, 0.0004), s * (PI / 2) + d, w.v(1.768), 0.0004), surf(0x5b4505, 0.9, 0));
        k.add(w.lay(spot(0.0135, 18), PI / 2 + 0.62, w.v(1.756)), accent(0xffffff, 0.35, 0.05));
        k.add(w.lay(extrude(starShape(4, 0.0095, 0.0032), 0.0006), PI / 2 + 0.62, w.v(1.756), 0.002), surf(0xffffff, 0.4, 0));
        for (const [phi, y1, a] of [[-2.3, 1.79, 0.5], [-2.22, 1.784, 0.7], [-0.7, 1.77, -0.4]] as const) k.add(w.lay(new THREE.PlaneGeometry(0.018, 0.0016).rotateZ(a), phi, w.v(y1), 0.0006), surf(0xa87c06, 0.8, 0));
        k.add(sweatband(seg), rubber);
      }
    },
    festive: (k) => festiveBand(k, 1.7, 0.035),
  },

  // Studio Headphones — cups with thick ear pads on a steel fork, a padded band across
  // the head, your colour glowing round each cup.
  'hat.headphones': {
    seat: 'top',
    fitted: true,
    keepCrest: true,
    build(k) {
      const h = headset(k.form);
      const foam = surf(0x191b20, 0.9, 0);
      const steel = surf(0x9aa3af, 0.35, 0.6);
      const shellCol = surf(0x2a2e36, 0.42, 0.5);
      // The band, and the pad between it and the head.
      const n = k.fine ? 40 : k.seg(18, 10);
      const strip = (from: number, to: number, m: number, up: number) => Array.from({ length: m + 1 }, (_, i): V3 => { const p = h.arc(from + ((to - from) * i) / m); return [p[0], p[1] + up, p[2]]; });
      k.add(sweep(strip(-1, 1, n, 0), 0.0175, k.fine ? 10 : 6, { sy: 0.27, up: [0, 0, 1] }), GUNMETAL);
      if (k.fine) k.add(sweep(strip(-0.62, 0.62, 28, 0.0042), 0.005, 6, { sy: 0.35, up: [0, 0, 1] }), accent(0xffffff, 0.45, 0.1));
      const np = k.fine ? 36 : 8;
      const pad = (u: number, v: number): V3 => {
        const p = h.arc((u * 2 - 1) * 0.5);
        const top = p[1] - 0.001;
        const low = Math.max(crownY(k.form, p[0], h.z) - 0.002, top - 0.024);
        const puff = k.fine ? 0.0195 + 0.0028 * Math.abs(Math.sin(u * PI * 6)) ** 0.6 : 0.021;
        const e = Math.min(1, 8 * u + 0.35, 8 * (1 - u) + 0.35);
        const [z, y] = ([[-0.9, 0], [-1, 0.45], [-0.8, 1], [0.8, 1], [1, 0.45], [0.9, 0], [-0.9, 0]] as const)[Math.round(v * 6)];
        return [p[0], low + (top - low) * y, h.z + z * puff * e];
      };
      k.add(plate(pad, np, 6).top, surf(0x22252b, 0.85, 0.05));
      const m0 = k.mark();
      const turn = (prof: Profile, seg: number) => revolve(prof, seg).rotateZ(-PI / 2).translate(h.x, h.y, h.z);
      const seg = k.fine ? 40 : k.seg(20, 11);
      // Ear pad: from the cup to the head, however that curves.
      const rows = k.fine ? [[0.045, 0], [0.051, 0], [0.058, 0.0015], [0.0665, 0.006], [0.0705, 0.45], [0.0685, 0.85], [0.063, 1]] : [[0.05, 0], [0.069, 0.3], [0.064, 1]];
      k.add(plate((u, v) => {
        const [r, t] = rows[Math.round(v * (rows.length - 1))];
        const [y, z] = [h.y + r * Math.cos(u * PI * 2), h.z + r * Math.sin(u * PI * 2)];
        const x0 = Math.max(h.x - 0.045, h.side(y, z) - 0.001);
        return [x0 + (h.x + 0.001 - x0) * t, y, z];
      }, seg, rows.length - 1).top, foam);
      k.add(turn(k.fine ? [[0.062, 0], [0.0665, 0.0012], [0.068, 0.004], [0.068, 0.013], [0.0665, 0.018], [0.062, 0.0285], [0.0595, 0.0325], [0.0572, 0.0335], [0.0565, 0.032]] : [[0.062, 0], [0.068, 0.005], [0.0665, 0.018], [0.057, 0.0335]], seg), shellCol);
      k.add(turn(k.fine ? [[0.0565, 0.0315], [0.0558, 0.034], [0.0535, 0.0352], [0.0512, 0.034], [0.0505, 0.0315]] : [[0.0572, 0.0332], [0.0535, 0.0355], [0.0495, 0.034]], seg), accent(0xffffff, 0.3, 0.1, { e: 0.9 }));
      k.add(turn(k.fine ? [[0.0505, 0.031], [0.0495, 0.0345], [0.0475, 0.0355], [0.0345, 0.0362], [0.0338, 0.0352], [0.0322, 0.0352], [0.0315, 0.0362], [0, 0.0368]] : [[0.0498, 0.0335], [0.047, 0.036], [0, 0.0368]], seg), accent(0xbbbbbb, 0.35, 0.2));
      // Five bars of sound in the middle.
      if (k.fine) [0.012, 0.023, 0.034, 0.019, 0.01].forEach((t, i) => k.add(cbox(h.x + 0.0368, h.y, h.z + (i - 2) * 0.0076, 0.0024, t, 0.0038, 0.0008), accent(0xffffff, 0.3, 0.1, { e: 0.9 })));
      // The fork that holds it, and the slide it is set with.
      const R = 0.0735;
      const m = k.fine ? 22 : 6;
      const fx = h.x + 0.0125;
      k.add(sweep(Array.from({ length: m + 1 }, (_, i): V3 => { const a = (i / m) * PI; return [fx, h.y + R * Math.sin(a), h.z + R * Math.cos(a)]; }), 0.0052, k.fine ? 8 : 4, { sy: 0.7, up: [0, 1, 0], caps: false }), steel);
      for (const s of [1, -1]) k.add(cyl([fx, h.y, h.z + s * (R + 0.0055)], [fx, h.y, h.z + s * 0.063], 0.0068, 0.0068, k.seg(12, 5)), steel);
      const e = h.arc(1);
      k.add(cbox(fx, h.y + R + 0.014, h.z, 0.0055, 0.036, 0.018, 0.0015), steel);
      if (k.fine) for (let i = 0; i < 4; i++) k.add(cbox(fx + 0.003, h.y + R + 0.004 + i * 0.0052, h.z, 0.0012, 0.0014, 0.012, 0.0003), DARK);
      k.add(cbox(e[0], e[1] + 0.004, h.z, 0.0135, 0.03, 0.041, 0.004), GUNMETAL);
      if (k.fine) k.add(cyl([e[0] + 0.006, e[1] + 0.005, h.z], [e[0] + 0.0082, e[1] + 0.005, h.z], 0.0052, 0.0046, 12), steel);
      k.mirrorFrom(m0);
    },
    festive(k) {
      const h = headset(k.form);
      stringLights(k, Array.from({ length: 13 }, (_, i): V3 => { const p = h.arc((i / 6 - 1) * 0.92); return [p[0] * 1.02, p[1] + 0.011, p[2]]; }), { closed: false, bulbs: 9, droop: 0.002 });
    },
  },

  // Beret — soft felt on a leather band, stiffened over one eye for its badge, slouched
  // down on the other side.
  'hat.beret': {
    seat: 'over',
    build(k) {
      const felt = paint(0x7b1f2c, 0.88, 0.02);
      const seg = k.seg(48, 20);
      const BADGE = PI + 0.44;
      const slouch: Warp = (v) => {
        const z = (v.z - HELM_Z0) / HELM_ZS;
        const phi = Math.atan2(v.x, z);
        let r = Math.hypot(v.x, z);
        let d = Math.abs(phi - BADGE);
        d = Math.min(d, 2 * PI - d);
        const stiff = 1 - sm(0.25, 1.0, d);
        // It stands up over the badge …
        const over = clamp01((r - 0.153) / 0.03);
        if (r > 0.1585) r = 0.1585 + (r - 0.1585) * (1 - 0.86 * stiff * clamp01((1.772 - v.y) / 0.03));
        v.y += 0.012 * stiff * over * clamp01((1.79 - v.y) / 0.03);
        // … gathers at the band, and falls away to the other side.
        if (k.fine && v.y < 1.728 && v.y > 1.7) r *= 1 + 0.009 * Math.cos(24 * phi) * (1 - stiff);
        const t = clamp01((v.y - 1.706) / 0.06);
        v.x = r * Math.sin(phi) + 0.036 * t;
        v.z = HELM_Z0 + HELM_ZS * r * Math.cos(phi) + 0.01 * t;
        v.y -= 0.21 * Math.max(0, v.x) * t;
      };
      const w = new Wall(
        k.fine ? [[0.15, 1.6985], [0.156, 1.701], [0.173, 1.709], [0.188, 1.72], [0.1965, 1.733], [0.1945, 1.745], [0.182, 1.758], [0.158, 1.771], [0.12, 1.783], [0.07, 1.791], [0.03, 1.7935], [0, 1.794]] : [[0.15, 1.6985], [0.173, 1.709], [0.1965, 1.733], [0.182, 1.758], [0.12, 1.783], [0, 1.794]],
        { warp: slouch },
      );
      k.add(w.mesh(seg), felt);
      // The leather band, sewn on, its ends tied in a small bow behind.
      const hide = surf(0x15151a, 0.6, 0.1);
      k.add(shell([[0.139, 1.6838], [0.1525, 1.6825], [0.1555, 1.6845], [0.1555, 1.6985], [0.151, 1.7005]], seg), hide);
      if (k.fine) {
        k.add(shell(roll(0.1553, 1.6965, 0.0009), seg), surf(0x54545e, 0.7, 0));
        const bz = HELM_Z0 + HELM_ZS * 0.1555;
        const m1 = k.mark();
        k.add(ball(0, 1.6915, bz + 0.002, 0.0048, 1), hide);
        for (const s of [1, -1]) {
          k.add(sweep([[0, 1.692, bz + 0.002], [s * 0.012, 1.698, bz + 0.004], [s * 0.021, 1.694, bz], [s * 0.012, 1.6895, bz + 0.003], [0, 1.691, bz + 0.002]], 0.0022, 4, { sy: 0.4, up: [0, 0, 1], smooth: 3 }), hide);
          k.add(sweep([[0, 1.691, bz + 0.003], [s * 0.006, 1.678, bz + 0.006], [s * 0.012, 1.664, bz + 0.004]], 0.0022, 4, { sy: 0.4, up: [0, 0, 1], smooth: 3 }), hide);
        }
        k.pin(m1, [0, 1.6915, bz]);
      }
      // The little tail on top.
      const [tx, ty, tz] = w.at(0, w.len);
      const m2 = k.mark();
      k.add(sweep([[tx, ty - 0.004, tz], [tx + 0.001, ty + 0.007, tz], [tx + 0.005, ty + 0.0145, tz + 0.001]], (t) => 0.0052 - 0.0018 * t, k.fine ? 7 : 4), felt);
      k.pin(m2, [tx, ty, tz]);
      // Badge: a gold shield with a star in the wearer's colour.
      const sh = new THREE.Shape();
      sh.moveTo(-0.0165, 0.018);
      sh.quadraticCurveTo(0, 0.0145, 0.0165, 0.018);
      sh.lineTo(0.0165, -0.002);
      sh.quadraticCurveTo(0.014, -0.014, 0, -0.021);
      sh.quadraticCurveTo(-0.014, -0.014, -0.0165, -0.002);
      sh.closePath();
      const v = w.v(1.728);
      const c = w.at(BADGE, v, 0.001);
      const m3 = k.mark();
      const put = (g: THREE.BufferGeometry, z: number) => faceOut(g.translate(0, 0, -z), BADGE, c, 0.02);
      k.add(put(extrude(sh, 0.0036, k.fine ? 0.0014 : 0, k.fine ? 5 : 2), 0.0012), GOLD);
      k.add(put(extrude(starShape(5, 0.0098, 0.0044), 0.0026), 0.0046), accent(0xffffff, 0.35, 0.2));
      k.pin(m3, c);
    },
    festive: (k) => festiveBand(k, 1.698, 0.018),
  },

  // Traffic Cone — pulled right down over the head, its square foot for a brim.
  'hat.cone': {
    build(k) {
      const or = paint(0xff6a13, 0.55, 0.02);
      const refl = surf(0xf4f4f4, 0.3, 0.3, { e: 0.12 });
      const top = k.ceiling() - 0.001;
      const y0 = 1.701;
      const H = top - y0;
      const rad = (f: number) => 0.1605 - 0.1345 * f;
      const seg = k.seg(32, 14);
      const o = { zs: 1.12, z0: HELM_Z0 };
      // Foot: a square slab with softened corners and a chamfered edge.
      const sq = (phi: number) => 1 / (Math.abs(Math.sin(phi)) ** 7 + Math.abs(Math.cos(phi)) ** 7) ** (1 / 7);
      const m0 = k.mark();
      const foot = (prof: Profile, from: number, to: number) => revolve(prof, k.seg(48, 24), { ...o, zs: 1.06, rmul: (phi, t) => 1 + (sq(phi) - 1) * (from + (to - from) * t) });
      k.add(foot([[0.144, 1.6865], [0.193, 1.6845]], 0, 1), or);
      k.add(foot(k.fine ? [[0.193, 1.6845], [0.197, 1.6875], [0.197, 1.6955], [0.1935, 1.699]] : [[0.193, 1.6845], [0.1975, 1.692], [0.1935, 1.699]], 1, 1), or);
      k.add(foot([[0.1935, 1.699], [0.146, 1.7005]], 1, 0), or);
      k.pin(m0, 'flat');
      // The body, a bead round its root, two reflective sleeves.
      const wall = (fs: readonly number[], off = 0): Profile => fs.map((f) => [rad(f) + off, y0 + H * f]);
      const sleeves = k.fine ? [[0.24, 0.31, 0.38, 0.45], [0.62, 0.69, 0.76]] : [[0.24, 0.45], [0.62, 0.76]];
      k.add(revolve([[0.168, y0 - 0.0005], [rad(0.04) + 0.002, y0 + H * 0.035], ...wall([0.045, ...sleeves[0], ...sleeves[1], 0.975]), [rad(1) - 0.0015, top], [rad(1) - 0.008, top], [rad(1) - 0.0105, top - 0.018]], seg, o), or);
      for (const s of sleeves) {
        const ends = [s[0], s[s.length - 1]];
        k.add(revolve(k.fine ? [...wall([ends[0]]), ...wall(s, 0.0014), ...wall([ends[1]])] : wall(s, 0.0014), seg, o), refl);
        if (k.fine) for (const f of [ends[0] + 0.012, ends[1] - 0.012]) k.add(revolve(wall([f - 0.003, f + 0.003], 0.0021), seg, o), surf(0xc6ccd4, 0.25, 0.4));
      }
      k.add(revolve([[rad(1) - 0.0105, top - 0.018], [0, top - 0.02]], seg, o), surf(0x2a1408, 0.9, 0));
      if (k.fine) {
        // Moulded feet under the slab's corners, and the scrapes of a working life.
        const m1 = k.mark();
        for (const sx of [1, -1]) for (const sz of [1, -1]) k.add(cbox(sx * 0.168, 1.683, HELM_Z0 + sz * 0.178, 0.03, 0.006, 0.03, 0.002), or);
        k.pin(m1, 'flat');
        const cone = new Wall([[rad(0), y0], [rad(1), top]], { zs: 1.12 });
        for (const [phi, f, l, a] of [[2.5, 0.12, 0.024, 0.9], [2.62, 0.16, 0.014, 0.7], [-1.9, 0.53, 0.02, -0.6], [0.6, 0.14, 0.028, 0.3]] as const) k.add(cone.lay(new THREE.PlaneGeometry(l, 0.0022).rotateZ(a), phi, cone.len * f, 0.0007), surf(0x7a3410, 0.95, 0));
      }
    },
    festive: (k) => festiveSpiral(k, 1.725, k.ceiling() - 0.03, 0.152, 0.045, 1.8, 1.12, 11),
  },

  // Chef's Toque — a starched band, a tall pleated crown, the top puffed out over it.
  'hat.chef': {
    build(k) {
      const white = surf(0xf3f1ea, 0.86, 0.02);
      const crisp = surf(0xe6eaef, 0.62, 0.02);
      const y0 = 1.737;
      const s = (k.ceiling() - 0.001 - y0) / 0.182;
      const seg = k.fine ? 96 : k.seg(40, 24);
      const pleats = k.fine ? 24 : seg / 2;
      const fold = (phi: number) => {
        const t = (((phi / (2 * PI)) * pleats) % 1 + 1) % 1;
        return k.fine ? (t < 0.75 ? t / 0.75 : (1 - t) / 0.25) : Math.abs(t * 2 - 1);
      };
      const rows: Profile = k.fine
        ? [[0.1505, 0], [0.153, 0.016], [0.158, 0.046], [0.1645, 0.074], [0.175, 0.095], [0.1905, 0.108], [0.2025, 0.1195], [0.2065, 0.133], [0.2035, 0.147], [0.192, 0.1605], [0.168, 0.1725], [0.132, 0.179], [0.075, 0.182], [0, 0.182]]
        : [[0.1505, 0], [0.158, 0.046], [0.173, 0.092], [0.206, 0.13], [0.19, 0.162], [0.125, 0.18], [0, 0.182]];
      const prof = rows.map(([r, y]) => [r, y0 + y * s] as [number, number]);
      const n = prof.length - 1;
      k.add(
        revolve(prof, seg, {
          zs: 1.1,
          z0: HELM_Z0,
          rmul: (phi, t) => {
            const h = (prof[Math.round(t * n)][1] - y0) / (0.182 * s);
            const puff = sm(0.48, 0.64, h);
            return 1 + 0.045 * (1 - puff) * (fold(phi) - 0.4) * sm(0, 0.12, h) + 0.04 * puff * Math.cos(9 * phi + 0.6) * clamp01((1 - t) * 4) + 0.012 * puff * fold(phi);
          },
        }),
        white,
      );
      // The band: folded over at the top, lapped and buttoned behind.
      k.add(shell([[0.139, 1.6838], [0.1525, 1.6825], [0.1545, 1.684], [0.1552, 1.738], [0.1535, 1.7402], [0.149, 1.739]], k.seg(40, 18)), crisp);
      const w = new Wall([[0.1546, 1.684], [0.1552, 1.738]]);
      if (k.fine) {
        for (const y of [1.6885, 1.7335]) k.add(shell(roll(0.1549, y, 0.0009, false), 40), surf(0xc9cfd8, 0.7, 0));
        k.add(w.lay(cbox(0, 0, 0, 0.0014, 0.053, 0.0016, 0.0004), -0.16, w.len / 2), surf(0xc9cfd8, 0.7, 0));
        for (const y of [-0.013, 0.013]) k.add(w.lay(cyl([0, 0, 0], [0, 0, 0.0022], 0.0042, 0.0038, 12), -0.04, w.len / 2 + y), surf(0xb9c0ca, 0.35, 0.05));
        // It has seen a kitchen.
        const sauce = surf(0xc23a1c, 0.4, 0);
        for (const [x, y, r] of [[0, 0, 0.0062], [0.0085, 0.004, 0.0026], [-0.004, -0.0095, 0.0021], [0.0125, -0.0035, 0.0014]]) k.add(w.lay(spot(r, 12).translate(x, y, 0), PI - 0.62, w.len * 0.4, 0.0007), sauce);
      }
    },
    festive: (k) => festiveSpiral(k, 1.755, 1.737 + (k.ceiling() - 1.737) * 0.68, 0.16, 0.178, 1.3, 1.1),
  },

  // Graduate — skull cap and mortarboard; the gold tassel hangs over its edge and swings.
  'hat.graduation': {
    build(k) {
      const blk = paint(0x16171b, 0.55, 0.1);
      const satin = paint(0x2a2c33, 0.4, 0.1);
      const seg = k.seg(40, 16);
      const w = new Wall([[0.139, 1.6838], [0.1525, 1.6825], ...arch(0.1548, 1.693, 0.112, k.fine ? 9 : 5, 0.6, 1.0)]);
      k.add(w.mesh(seg), blk);
      k.add(shell([[0.1535, 1.683], [0.1572, 1.6845], [0.1578, 1.6995], [0.1545, 1.701]], seg), satin);
      // The board, bound at the edge.
      const m0 = k.mark();
      const L = 0.194;
      k.add(cbox(0, 0, 0, 2 * L, 0.009, 2 * L, k.fine ? 0.0025 : 0.001), blk);
      if (k.fine) {
        const e = L - 0.0005;
        k.add(sweep([[-e, 0.0036, -e], [e, 0.0036, -e], [e, 0.0036, e], [-e, 0.0036, e], [-e, 0.0036, -e]], 0.0022, 4, { caps: false }), satin);
        for (const a of [0, 1, 2, 3]) k.add(new THREE.PlaneGeometry(0.0016, 0.27).rotateX(-PI / 2).translate(0, 0.0049, 0.137).rotateY(PI / 4 + (a * PI) / 2), satin);
      }
      k.xf(m0, BOARD);
      k.add(cyl([0, BOARD_AT[1] - 0.012, BOARD_AT[2]], [0, BOARD_AT[1] - 0.002, BOARD_AT[2]], 0.085, 0.07, k.seg(16, 8)), blk);
      // Button and cord, out to the edge.
      const T = tasselAt();
      const y = BOARD_AT[1] + 0.0055;
      k.add(cyl([0, y - 0.002, HELM_Z0], [0, y + 0.0045, HELM_Z0], 0.0125, 0.0105, k.seg(16, 6)), GOLD);
      k.add(sweep([[0, y + 0.0015, HELM_Z0], [T[0] * 0.55 + 0.02, y, HELM_Z0 + (T[2] - HELM_Z0) * 0.45], [T[0] - 0.002, T[1] + 0.0062, T[2] + 0.008], [T[0], T[1] + 0.004, T[2] - 0.0005], T], 0.0034, k.fine ? 6 : 3, { smooth: k.fine ? 5 : 1 }), GOLD);
      k.pin(m0, BOARD_AT);
      if (k.fine) k.add(sweatband(seg), surf(0x4b3524, 0.75, 0));
    },
    subs: [
      {
        pivot: () => tasselAt(),
        with: BOARD_AT,
        anim: { kind: 'swing', dir: [0, -1, 0], len: 0.08, stiff: 6, damp: 2.2, grav: 1 },
        build(k) {
          const p = tasselAt();
          const yarn = surf(0xffc93c, 0.6, 0.2);
          k.add(sweep([p, [p[0], p[1] - 0.048, p[2]]], 0.0034, k.fine ? 6 : 3), GOLD);
          k.add(ball(p[0], p[1] - 0.05, p[2], 0.0098, k.fine ? 2 : 0, 0.9), GOLD);
          k.add(revolve([[0.0085, -0.055], [0.0125, -0.062], [0.013, -0.07], [0.0165, -0.092], [0.0185, -0.112], [0, -0.111]].map(([r, y]) => [r, p[1] + y] as [number, number]), k.fine ? 28 : k.seg(12, 6), { x0: p[0], z0: p[2], rmul: (phi) => (k.fine ? 1 + 0.08 * Math.cos(14 * phi) : 1) }), yarn);
          if (k.fine) k.add(revolve(roll(0.0125, p[1] - 0.066, 0.0021), 16, { x0: p[0], z0: p[2] }), GOLD);
        },
      },
    ],
    festive(k) {
      const m0 = k.mark();
      const e = 0.198;
      stringLights(k, [[-e, 0.004, -e], [e, 0.004, -e], [e, 0.004, e], [-e, 0.004, e]], { bulbs: 12, droop: 0.01 });
      k.xf(m0, BOARD);
      k.pin(m0, BOARD_AT);
    },
  },

  // Top Hat — tall silk crown, curled brim with a bound edge, a ribbon in your
  // colour tied at the side.
  'hat.tophat': {
    build(k) {
      const silk = paint(0x16161b, 0.3, 0.12);
      const bound = paint(0x2a2a33, 0.62, 0.02);
      const seg = k.seg(26, 14);
      const top = k.ceiling();
      const curl = (phi: number, _t: number, r: number) => 0.03 * Math.sin(phi) ** 2 * clamp01((r - 0.15) / 0.062) ** 1.5;
      // The brim starts at the head (a leather band inside) and ends in a bound edge.
      k.add(shell([[0.139, 1.7], [0.1445, 1.686], [0.2, 1.688], [0.2115, 1.692]], seg, { ydel: curl }), silk);
      k.add(shell(k.fine ? [[0.2115, 1.692], [0.2155, 1.698], [0.2115, 1.7035]] : [[0.2115, 1.692], [0.2125, 1.7035]], seg, { ydel: curl }), bound);
      k.add(shell([[0.2115, 1.7035], [0.2, 1.6975], [0.143, 1.6975]], seg, { ydel: curl }), silk);
      const crown = (h: number) => 0.1405 + 0.013 * h ** 2.4 - 0.004 * Math.sin(Math.min(1, h * 2) * PI); // waisted, flaring to the top
      const H = top - 1.6975;
      const wall = (h0: number, h1: number, n: number, off = 0) => Array.from({ length: n + 1 }, (_, i) => [crown(h0 + ((h1 - h0) * i) / n) + off, 1.6975 + H * (h0 + ((h1 - h0) * i) / n)] as [number, number]);
      const o = { zs: 1.1, z0: HELM_Z0 };
      k.add(revolve([...wall(0, 0.975, k.fine ? 5 : 2), [crown(1) - 0.004, top - 0.0008], [crown(1) - 0.014, top - 0.002]], seg, o), silk);
      k.add(revolve([[crown(1) - 0.014, top - 0.002], [0, top - 0.004]], seg, o), paint(0x16161b, 0.6, 0.02));
      // Ribbon: two turns of satin with a flat bow over the left ear.
      const ribbon = accent(0xd2d2d2, 0.38, 0.08);
      const hb = 0.052 / H;
      k.add(revolve(k.fine ? [[crown(0) + 0.0005, 1.698], [crown(0) + 0.003, 1.6995], ...wall(0.05, hb, 2, 0.003), [crown(hb) + 0.0005, 1.6995 + 0.052]] : [...wall(0, hb, 1, 0.0035), [crown(hb) - 0.001, 1.6995 + 0.052]], seg, o), ribbon);
      const m0 = k.mark();
      const loopy = (s: number) => hull([[0, 1.7125, s * 0.004], [0, 1.7335, s * 0.004], [0.006, 1.7125, s * 0.004], [0.006, 1.7335, s * 0.004], [0.001, 1.706, s * 0.03], [0.001, 1.74, s * 0.03], [0.008, 1.71, s * 0.027], [0.008, 1.736, s * 0.027]]);
      const x = 0.1405;
      k.add(loopy(1).translate(x, 0, HELM_Z0), accent(0xb4b4b4, 0.38, 0.08));
      k.add(loopy(-1).translate(x, 0, HELM_Z0), accent(0xb4b4b4, 0.38, 0.08));
      k.add(cbox(x + 0.006, 1.723, HELM_Z0, 0.009, 0.024, 0.012, 0.003), accent(0x8a8a8a, 0.4, 0.08));
      k.pin(m0, [x, 1.72, HELM_Z0]);
      // The sweatband, for whoever looks up under it.
      if (k.fine) k.add(shell([[0.1405, 1.6865], [0.1375, 1.7]], seg), surf(0x6b4a30, 0.7, 0));
    },
    festive: (k) => festiveSpiral(k, 1.72, k.ceiling() - 0.02, 0.148, 0.158, 1.8, 1.1),
  },

  // Ten-Gallon — a tall crown with a cattleman crease, a wide brim rolled up at the
  // sides, a leather band with a silver concho.
  'hat.cowboy': {
    build(k) {
      const felt = paint(0x7c4f2b, 0.78, 0.02);
      const under = paint(0x633e21, 0.82, 0.02);
      const bound = paint(0x4d2f18, 0.6, 0.03);
      const seg = k.fine ? 48 : k.seg(34, 16);
      const crease: Warp = (v) => {
        const z = v.z - HELM_Z0;
        const up = sm(1.8, 1.875, v.y);
        // One long dent on top, one in each front side.
        v.y -= 0.034 * Math.exp(-((v.x / 0.03) ** 2)) * up * (1 - sm(0.07, 0.135, Math.abs(z)));
        v.y -= 0.014 * up * clamp01(-z / 0.13);
        v.x *= 1 - 0.24 * Math.exp(-(((z + 0.075) / 0.052) ** 2)) * sm(1.775, 1.86, v.y);
      };
      const w = new Wall(
        k.fine
          ? [[0.144, 1.69], [0.147, 1.7], [0.1495, 1.735], [0.149, 1.78], [0.1455, 1.822], [0.139, 1.852], [0.128, 1.8735], [0.112, 1.8855], [0.092, 1.891], [0.07, 1.8925], [0.05, 1.8925], [0.03, 1.8925], [0.012, 1.8925], [0, 1.8925]]
          : [[0.145, 1.692], [0.1495, 1.735], [0.1475, 1.8], [0.139, 1.852], [0.112, 1.8855], [0.07, 1.892], [0.032, 1.892], [0, 1.892]],
        { warp: crease, zs: 1.1 },
      );
      k.add(w.mesh(seg), felt);
      const roll2 = (phi: number, _t: number, r: number) => {
        const f = clamp01((r - 0.165) / 0.13);
        return 0.082 * Math.sin(phi) ** 2 * f * f - 0.011 * Math.cos(phi) ** 2 * f;
      };
      const o = { zs: 1.08, z0: HELM_Z0, ydel: roll2 };
      k.add(revolve(k.fine ? [[0.139, 1.6838], [0.15, 1.685], [0.185, 1.6865], [0.22, 1.689], [0.255, 1.693], [0.289, 1.6985]] : [[0.139, 1.6838], [0.19, 1.687], [0.24, 1.691], [0.289, 1.6985]], seg, o), under);
      k.add(revolve(k.fine ? [[0.289, 1.6985], [0.2935, 1.7005], [0.2935, 1.7035], [0.289, 1.7055]] : [[0.289, 1.6985], [0.2935, 1.702], [0.289, 1.7055]], seg, o), bound);
      k.add(revolve(k.fine ? [[0.289, 1.7055], [0.255, 1.6995], [0.22, 1.6955], [0.185, 1.6935], [0.146, 1.694]] : [[0.289, 1.7055], [0.24, 1.6975], [0.19, 1.6935], [0.146, 1.694]], seg, o), felt);
      // The band, stitched, buckled on the right.
      const band2 = new Wall([[0.1505, 1.6975], [0.1535, 1.699], [0.1548, 1.7215], [0.1515, 1.7235]], { zs: 1.1 });
      k.add(band2.mesh(seg), LEATHER_BAND);
      const mid = band2.v(1.7105);
      const concho = (phi: number, r: number, star: boolean) => {
        const m0 = k.mark();
        const c = band2.at(phi, mid, 0);
        const put = (g: THREE.BufferGeometry) => faceOut(g.rotateX(-PI / 2), phi, c);
        k.add(put(revolve(k.fine ? [[r, 0], [r * 0.96, 0.0024], [r * 0.7, 0.0032], [r * 0.3, 0.0048], [0, 0.0052]] : [[r, 0], [r * 0.9, 0.003], [0, 0.005]], k.fine ? 20 : 7, k.fine ? { rmul: (a, t) => (t < 0.3 ? 1 + 0.05 * Math.cos(10 * a) : 1) } : {})), CHROME);
        if (star) k.add(faceOut(extrude(starShape(5, r * 0.62, r * 0.27), 0.0016).translate(0, 0, -0.005), phi, c), surf(0x6d7682, 0.35, 0.8));
        k.pin(m0, c);
      };
      concho(-PI / 2 - 0.12, 0.0155, true);
      if (k.fine) {
        for (const d of [0.62, 1.12, 1.62, 2.2, -0.5, -1.0]) concho(-PI / 2 - 0.12 + d, 0.0062, false);
        for (const y of [1.7015, 1.7195]) k.add(revolve(roll(0.1541 + (y - 1.7) * 0.05, y, 0.0009, false), seg, { zs: 1.1, z0: HELM_Z0 }), surf(0xb08a5c, 0.7, 0));
        k.add(sweatband(seg), surf(0x6b4a30, 0.7, 0));
      }
    },
    festive: (k) => festiveSpiral(k, 1.735, 1.84, 0.156, 0.146, 1.3, 1.1, 12),
  },

  // Fedora — a teardrop crease, pinched in front, the brim snapped down over the brow,
  // a ribbon with a flat bow, a feather in your colour.
  'hat.fedora': {
    build(k) {
      const felt = paint(0xb08a5a, 0.8, 0.02);
      const under = paint(0x8f6d44, 0.82, 0.02);
      const ribbon = surf(0x241a14, 0.5, 0.1);
      const seg = k.fine ? 48 : k.seg(34, 16);
      const pinch: Warp = (v) => {
        const z = v.z - HELM_Z0;
        const up = sm(1.785, 1.842, v.y);
        // The dent is narrow in front and wide behind.
        const wide = 0.026 + 0.022 * clamp01((z + 0.1) / 0.17);
        v.y -= 0.03 * Math.exp(-((v.x / wide) ** 2)) * up * (1 - sm(0.055, 0.12, z)) * (1 - sm(0.1, 0.15, -z) * 0.7);
        v.y += 0.008 * up * clamp01(-z / 0.13);
        v.x *= 1 - 0.3 * Math.exp(-(((z + 0.105) / 0.045) ** 2)) * sm(1.755, 1.83, v.y);
      };
      const w = new Wall(
        k.fine
          ? [[0.144, 1.69], [0.1465, 1.7], [0.1485, 1.73], [0.1465, 1.768], [0.1405, 1.802], [0.13, 1.8265], [0.115, 1.8405], [0.096, 1.8465], [0.075, 1.848], [0.054, 1.848], [0.034, 1.848], [0.015, 1.848], [0, 1.848]]
          : [[0.145, 1.692], [0.1485, 1.73], [0.1445, 1.785], [0.13, 1.8265], [0.1, 1.846], [0.065, 1.848], [0.032, 1.848], [0, 1.848]],
        { warp: pinch, zs: 1.1 },
      );
      k.add(w.mesh(seg), felt);
      const snap = (phi: number, _t: number, r: number) => {
        const f = clamp01((r - 0.155) / 0.08);
        return -0.02 * Math.max(0, -Math.cos(phi)) ** 2 * f + 0.024 * Math.max(0, Math.cos(phi)) ** 2 * f * f;
      };
      const o = { zs: 1.08, z0: HELM_Z0, ydel: snap };
      k.add(revolve(k.fine ? [[0.139, 1.6838], [0.15, 1.686], [0.175, 1.6915], [0.202, 1.697], [0.2285, 1.7015]] : [[0.139, 1.6838], [0.18, 1.6925], [0.2285, 1.7015]], seg, o), under);
      k.add(revolve(k.fine ? [[0.2285, 1.7015], [0.2325, 1.703], [0.2325, 1.7055], [0.2285, 1.707]] : [[0.2285, 1.7015], [0.2325, 1.7045], [0.2285, 1.707]], seg, o), under);
      k.add(revolve(k.fine ? [[0.2285, 1.707], [0.202, 1.7025], [0.175, 1.698], [0.146, 1.696]] : [[0.2285, 1.707], [0.18, 1.699], [0.146, 1.696]], seg, o), felt);
      // The ribbon and its bow, over the left ear.
      const rib = new Wall([[0.1495, 1.6985], [0.1518, 1.7], [0.1523, 1.7315], [0.149, 1.733]], { zs: 1.1 });
      k.add(rib.mesh(seg), ribbon);
      const m0 = k.mark();
      const X = 0.1515;
      for (const s of [1, -1]) k.add(hull([[X, 1.7055, HELM_Z0 + s * 0.003], [X, 1.7255, HELM_Z0 + s * 0.003], [X + 0.0065, 1.7065, HELM_Z0 + s * 0.004], [X + 0.0065, 1.7245, HELM_Z0 + s * 0.004], [X - 0.0005, 1.7, HELM_Z0 + s * 0.029], [X - 0.0005, 1.731, HELM_Z0 + s * 0.029], [X + 0.005, 1.7015, HELM_Z0 + s * 0.026], [X + 0.005, 1.7295, HELM_Z0 + s * 0.026]]), surf(0x33261d, 0.48, 0.1));
      k.add(cbox(X + 0.005, 1.7155, HELM_Z0, 0.008, 0.024, 0.0105, 0.0025), surf(0x17100c, 0.5, 0.1));
      k.pin(m0, [X, 1.715, HELM_Z0]);
      if (k.fine) for (const y of [1.703, 1.7285]) k.add(revolve(roll(0.1521, y, 0.0008, false), seg, { zs: 1.1, z0: HELM_Z0 }), surf(0x4a382b, 0.6, 0));
      // The feather, tucked in on the other side.
      const f0: V3 = [-0.153, 1.706, 0.024];
      const quill = (v: number): V3 => [f0[0] - 0.004 - 0.012 * v * v, f0[1] + 0.098 * v, f0[2] + 0.012 * v + 0.02 * v * v];
      const n = k.fine ? 16 : 5;
      const m1 = k.mark();
      const vane = (s: number, lift: number) =>
        plate(
          (u, v) => {
            const q = quill(0.14 + 0.86 * v);
            const notch = k.fine && Math.round(v * n) % 5 === 3 ? 0.72 : 1;
            const wide = 0.0135 * Math.sin(Math.min(1, v * 1.12 + 0.12) * PI) ** 0.7 * (s > 0 ? 1.15 : 0.8) * notch;
            return [q[0] - lift - 0.0025 * u, q[1] + 0.01 * u, q[2] + s * wide * u] as V3;
          },
          1,
          n,
        ).top;
      for (const s of [1, -1]) k.add(vane(s, 0), accent(s > 0 ? 0xffffff : 0xc9c9c9, 0.7, 0));
      if (k.fine) k.add(sweep(Array.from({ length: 9 }, (_, i) => quill(i / 8)), (t) => 0.0014 * (1 - 0.6 * t), 4), surf(0xf4efe2, 0.6, 0));
      k.pin(m1, f0);
      if (k.fine) k.add(sweatband(seg), surf(0x6b4a30, 0.7, 0));
    },
    festive: (k) => festiveSpiral(k, 1.742, 1.815, 0.154, 0.138, 1.2, 1.1, 11),
  },

  // Cat Ears — two hollow ears in your colour, pink inside, bolted to the head.
  'hat.catears': {
    seat: 'top',
    fitted: true,
    keepCrest: true,
    build(k) {
      const f = k.form;
      const [cx, cz] = [Math.min(0.09, f.reach(PI / 2, 1.74) - 0.044), -0.012];
      const base = crownY(f, cx, cz + 0.01);
      const H = Math.min(0.132, HAT_CEILING - 0.006 - base);
      const fur = accent(0xe6e6e6, 0.6, 0.03);
      // `u` −1 (inner edge) … 1, `v` from the head to the tip, `d` back through the ear.
      const ear = (u: number, v: number, d: number): V3 => {
        const w = 0.047 * (1 - v ** 1.45) + 0.0025 * v;
        const x = cx + u * w + 0.032 * v ** 1.2;
        const z = cz + 0.007 * u + 0.03 * (1 - u * u) * (1 - v) ** 0.7 - 0.01 * v * v + d;
        return [x, mix(Math.max(base - 0.045, crownY(f, x, z)) - 0.003, base + H, v), z];
      };
      const [nu, nv] = k.fine ? [12, 12] : [4, k.low ? 2 : 3];
      const rows = (v: number) => 1 - (1 - v) ** 1.15;
      const m0 = k.mark();
      const T = 0.0075;
      k.add(plate((u, v) => ear(u * 2 - 1, rows(v), T * (1 - 0.5 * v)), nu, nv).top, fur);
      k.add(plate((u, v) => ear(u * 2 - 1, rows(v), 0), nu, nv).top, fur);
      const rim = k.fine ? 24 : nv * 2;
      k.add(plate((t, v) => { const s = t < 0.5 ? -1 : 1; const q = rows(1 - Math.abs(t * 2 - 1)); return ear(s, q, v * T * (1 - 0.5 * q)); }, rim, 1).top, fur);
      k.add(plate((u, v) => { const q = 0.02 + 0.84 * v; return ear((u * 2 - 1) * (0.8 - 0.1 * v), q, -0.0012); }, k.fine ? 10 : 2, k.fine ? 9 : 2).top, surf(0xff9ec4, 0.7, 0));
      if (k.fine) {
        // Tufts at the root, inside.
        for (const [u, h, lean] of [[-0.42, 0.034, 0.1], [-0.18, 0.05, 0.05], [0.08, 0.056, -0.03], [0.32, 0.042, -0.12]] as const) {
          const p = ear(u, 0.02, -0.002);
          k.add(sweep([p, [p[0] + lean * 0.05, p[1] + h * 0.55, p[2] - 0.009], [p[0] + lean * 0.16, p[1] + h, p[2] - 0.006]], (t) => 0.0062 * Math.sin(PI * (0.25 + 0.75 * t)) + 0.0006, 5, { smooth: 5, sy: 0.5, up: [1, 0, 0] }), surf(0xffd3e4, 0.8, 0));
        }
      }
      // The plate under it, lying on the head.
      const steel = accent(0x6a6a6a, 0.45, 0.3);
      const on = (a: number, r: number, up: number): V3 => {
        const [x, z] = [cx + 0.002 + 0.0565 * r * Math.sin(a), cz + 0.013 + 0.037 * r * Math.cos(a)];
        return [x, Math.max(base - 0.05, crownY(f, x, z)) + up, z];
      };
      const ring = k.fine ? [[0.55, 0.0048], [0.93, 0.0048], [1, 0.0032], [1.01, -0.003]] : [[0.5, 0.0045], [0.95, 0.0045], [1.01, -0.004]];
      k.add(plate((u, v) => { const [r, up] = ring[Math.round(v * (ring.length - 1))]; return on(u * PI * 2, r, up); }, k.seg(26, 9), ring.length - 1).top, steel);
      if (k.fine) for (const a of [0.7, 2.35, 3.93, 5.58]) k.add(aim(revolve([[0.0048, -0.001], [0.0046, 0.0016], [0.0032, 0.0028], [0, 0.0031]], 10), on(a, 0.8, 0.0045), headUp(f, cx, cz)), surf(0xc9d0d9, 0.3, 0.7));
      k.mirrorFrom(m0);
      // One of them has a ring through it.
      if (k.fine) k.add(new THREE.TorusGeometry(0.0085, 0.0016, 8, 20).rotateY(0.5).translate(...(ear(0.97, 0.42, T / 2).map((q, i) => q + [0.0045, -0.004, 0][i]) as [number, number, number])), GOLD);
    },
    festive(k) {
      stringLights(k, circlet(k.form, 16, 0.02, 0.012), { bulbs: 12 });
    },
  },

  // Propeller Cap — a beanie in four colours, piped in white, with a rotor that spins.
  'hat.propeller': {
    build(k) {
      const cols = [0xe03a3a, 0xf5c518, 0x2f6fe0, 0x2fae4f];
      const top = 1.806;
      const w = new Wall([[0.144, 1.685], [0.153, 1.6835], ...arch(0.1555, 1.695, top - 1.695, k.fine ? 9 : 5, 0.66, 1.05)]);
      const seg = k.seg(9, 4);
      for (let q = 0; q < 4; q++) k.add(w.mesh(seg, 0, undefined, { phi0: PI + PI / 4 + (q * PI) / 2, phiLen: PI / 2 }), paint(cols[q], 0.62, 0.03));
      const pipe = surf(0xf6f3ec, 0.7, 0);
      for (let q = 0; q < 4; q++) k.add(w.seam(PI / 4 + (q * PI) / 2, w.v(1.684), w.len - 0.004, 0.0022, k.fine ? 9 : 4, { sides: k.fine ? 5 : 3 }), pipe);
      if (k.fine) k.add(shell(roll(0.1552, 1.6885, 0.0026), k.seg(36)), pipe);
      const red = paint(0xe03a3a, 0.55, 0.05);
      bill(k, { y: 1.695, r: 0.15, L: 0.062, arc: 0.95, dip: 0.004, droop: 0.006, t: 0.005, top: red, under: surf(0x2b2b30, 0.7, 0), edge: red, stitch: pipe, rows: [0.4, 0.7] });
      // The mast: a washer, a nut, a threaded rod.
      const m0 = k.mark();
      const n = k.seg(12, 6);
      k.add(cyl([0, top - 0.003, HELM_Z0], [0, top + 0.0025, HELM_Z0], 0.0215, 0.0205, k.seg(20, 8)), paint(0xf5c518, 0.4, 0.3));
      k.add(cyl([0, top + 0.002, HELM_Z0], [0, top + 0.0095, HELM_Z0], 0.0125, 0.0115, 6), STEEL);
      k.add(cyl([0, top, HELM_Z0], [0, top + 0.052, HELM_Z0], 0.0056, 0.0052, n), STEEL);
      if (k.fine) for (let i = 0; i < 5; i++) k.add(revolve(roll(0.0054, top + 0.0145 + i * 0.0045, 0.0014, false), 10, { z0: HELM_Z0 }), STEEL);
      k.pin(m0, [0, top, HELM_Z0]);
      if (k.fine) k.add(sweatband(k.seg(36)), surf(0xe9e4d8, 0.85, 0));
    },
    subs: [
      {
        pivot: [0, 1.853, HELM_Z0],
        anim: { kind: 'spin', axis: [0, 1, 0], rate: 7, move: 2.2 },
        build(k) {
          const c: V3 = [0, 1.853, HELM_Z0];
          k.add(revolve([[0, -0.0085], [0.012, -0.0075], [0.0145, 0], [0.0115, 0.0075], [0.004, 0.0115], [0, 0.012]], k.seg(16, 7), { z0: 0 }).translate(...c), paint(0xe03a3a, 0.35, 0.2));
          for (const s of [1, -1]) {
            // Rounded, twisted, thicker at the root.
            const blade = (x0: number, x1: number, lift: number) =>
              plate(
                (u, v) => {
                  const x = x0 + (x1 - x0) * u;
                  const round = Math.sqrt(Math.max(0.02, 1 - Math.max(0, (x - 0.142) / 0.022) ** 2));
                  const w = (0.03 + 0.032 * sm(0.01, 0.06, x)) * round * (v - 0.5);
                  const tw = 0.46 - 1.5 * x;
                  return [s * x, c[1] + w * Math.sin(tw) * s + lift, c[2] + w * Math.cos(tw)] as V3;
                },
                k.fine ? 7 : 3,
                1,
                lift ? 0 : 0.0042,
              );
            k.addPlate(blade(0.009, 0.1635, 0), paint(s > 0 ? 0xf5c518 : 0x2f6fe0, 0.4, 0.2));
            if (k.fine) for (const l of [0.0006, -0.0048]) k.add(blade(0.126, 0.138, l).top, surf(0xf6f3ec, 0.5, 0.05));
          }
        },
      },
    ],
    festive: (k) => festiveBand(k, 1.705, 0.022),
  },

  // Wizard Hat — a tall bent cone, droopy brim, stars and a crescent moon.
  'hat.wizard': {
    nape: 8,
    build(k) {
      const cloth = paint(0x2e2a8f, 0.72, 0.03);
      k.add(
        revolve(
          [
            [0.144, 1.69],
            [0.21, 1.7],
            [0.265, 1.692],
            [0.26, 1.699],
            [0.144, 1.703],
          ],
          k.seg(28, 16),
          { zs: 1.08, z0: HELM_Z0, ydel: (phi, _t, r) => -0.022 * clamp01((r - 0.215) / 0.05) * (1 + 0.6 * Math.sin(3 * phi + 0.5)) * (1 - 0.9 * Math.max(0, -Math.cos(phi))) },
        ),
        cloth,
      );
      // The cone fills the room there is; where that is low it folds back further.
      const room = (k.ceiling() - 0.012 - 1.69) / 0.275;
      const bend = 1 + 1.2 * (1 - room);
      const bone = (x: number, y: number, z: number) => new THREE.Vector3(x, 1.69 + y * room, HELM_Z0 + z * bend);
      const spine = new THREE.CatmullRomCurve3([bone(0, 0, 0), bone(0, 0.1, 0.004), bone(0, 0.19, 0.026), bone(0.012, 0.255, 0.082), bone(0.022, 0.268, 0.15), bone(0.03, 0.225, 0.21)], false, 'centripetal');
      const n = k.low ? 10 : 16;
      const pts: V3[] = spine.getPoints(n).map((p) => [p.x, p.y, p.z]);
      const rad = (t: number) => 0.004 + 0.15 * (1 - t) ** 1.25;
      k.add(sweep(pts, rad, k.seg(20, 12), { sy: 1.1, up: [1, 0, 0] }), cloth);
      // A gold band with a buckle.
      k.add(revolve([[0.1525, 1.699], [0.1555, 1.7], [0.1505, 1.728], [0.146, 1.729]], k.seg(24, 14), { zs: 1.12, z0: HELM_Z0 }), surf(0xb98a34, 0.5, 0.55));
      const bk = k.mark();
      const by = 1.7135;
      const bz = HELM_Z0 - 1.12 * 0.1545;
      k.add(sweep([[-0.021, by - 0.017, bz], [0.021, by - 0.017, bz], [0.021, by + 0.017, bz + 0.004], [-0.021, by + 0.017, bz + 0.004], [-0.021, by - 0.017, bz]], 0.0042, 4, { caps: false, up: [0, 0, 1] }), GOLD);
      k.add(cbox(0.004, by, bz - 0.001, 0.03, 0.005, 0.005, 0.001), GOLD);
      k.pin(bk, [0, by, bz]);
      // Moon and stars, laid on the cone: x runs round it, y up it.
      const gold = glow(0xf2c14a, 0.6, { r: 0.3, m: 0.8 });
      const L = spine.getLength();
      const T = new THREE.Vector3();
      const N = new THREE.Vector3();
      const Bn = new THREE.Vector3();
      const lay = (g: THREE.BufferGeometry, t0: number, phi0: number) =>
        deform(g, (v) => {
          const t = Math.min(0.98, Math.max(0.01, t0 + v.y / L));
          const phi = phi0 - v.x / rad(t);
          spine.getPoint(t, _w);
          spine.getTangent(t, T);
          N.set(1, 0, 0).addScaledVector(T, -T.x).normalize();
          Bn.crossVectors(T, N);
          const r = rad(t) + 0.0015 + v.z;
          v.copy(_w).addScaledVector(N, Math.sin(phi) * r).addScaledVector(Bn, -Math.cos(phi) * r * 1.1);
        });
      const flat = (sh: THREE.Shape, seg: number) => new THREE.ShapeGeometry(sh, seg).translate(0, 0, 0.0025);
      for (const [t, phi, s] of [[0.36, PI - 1.0, 0.02], [0.42, PI + 0.85, 0.017], [0.16, PI + 1.25, 0.016], [0.2, 0.75, 0.02], [0.3, -0.5, 0.016], [0.14, PI - 1.5, 0.014], [0.52, PI + 0.1, 0.012]] as const) k.add(lay(flat(starShape(5, s, s * 0.42), 1), t, phi), gold);
      const moon = new THREE.Shape();
      moon.absarc(0, 0, 0.031, 0.75, PI * 2 - 0.35, false);
      moon.absarc(0.0125, 0.0065, 0.0205, -0.8, 0.96, true);
      k.add(lay(flat(moon, k.fine ? 9 : 5), 0.24, PI), gold);
    },
    festive: (k) => festiveSpiral(k, 1.72, 1.9, 0.14, 0.08, 1.5, 1.1, 12),
  },

  // Viking Helm — a steel cap in a cross of riveted bronze straps, two great horns in
  // bronze sockets.
  'hat.viking': {
    seat: 'over',
    build(k) {
      const bronze = surf(0xb07a3a, 0.36, 0.9);
      const dark = surf(0x7d5325, 0.45, 0.85);
      const seg = k.seg(44, 18);
      const w = new Wall([[0.139, 1.6838], [0.16, 1.6825], ...arch(0.1625, 1.695, 0.122, k.fine ? 9 : 6, 0.62, 1.0)]);
      k.add(w.mesh(seg), STEEL);
      const band = new Wall([[0.161, 1.6815], [0.1665, 1.683], [0.1675, 1.7125], [0.163, 1.714]]);
      k.add(band.mesh(seg), bronze);
      const nr = k.fine ? 20 : k.low ? 0 : 10;
      for (let i = 0; i < nr; i++) k.add(band.stud(((i + 0.5) / nr) * PI * 2, band.v(1.698), k.fine ? 0.0046 : 0.006, k.fine), dark);
      if (k.fine) for (const y of [1.6865, 1.7095]) k.add(shell(roll(0.167, y, 0.0017), seg), dark);
      const v0 = w.v(1.708);
      const on3 = (p: V3) => k.on(p, 'over');
      const m = k.mark();
      for (const a of [PI, PI / 2]) k.add(w.ribbon(on3, a, v0, 0.029, (a === PI ? 0.0036 : 0.0042) + (k.fine ? 0 : 0.0045), k.fine ? 18 : 8, k.fine), bronze);
      k.pin(m);
      if (k.fine) for (let q = 0; q < 4; q++) for (const f of [0.22, 0.44, 0.66]) k.add(w.stud((q * PI) / 2, v0 + (w.len - v0) * f, 0.0036, true, 0.0036), dark);
      const [tx, ty, tz] = w.at(0, w.len);
      const m0 = k.mark();
      k.add(revolve([[0.023, 0.001], [0.0225, 0.0055], [0.013, 0.0085], [0.0065, 0.0115], [0, 0.0125]], k.seg(18, 7)).translate(tx, ty, tz), bronze);
      k.pin(m0, [tx, ty, tz]);
      // Horns: as tall as there is room for, and no wider than on Classic.
      const at = w.at(PI / 2, w.v(1.739), -0.004);
      const on = k.on(at, 'over');
      const H = Math.min(0.176, HAT_CEILING - 0.004 - on[1]);
      const X = Math.min(1, (0.272 - on[0]) / 0.108);
      const m1 = k.mark();
      const way = new THREE.CatmullRomCurve3([[0, 0, 0], [0.047, 0.018, -0.01], [0.09, 0.066, -0.026], [0.109, 0.122, -0.044], [0.101, 0.176, -0.052]].map(([x, y, z]) => new THREE.Vector3(at[0] + x * X, at[1] + (y * H) / 0.176, at[2] + z)), false, 'centripetal');
      const n = k.fine ? 22 : k.low ? 7 : 9;
      const horn = (a: number, b: number, off: number, m: number): THREE.BufferGeometry =>
        sweep(Array.from({ length: m + 1 }, (_, i): V3 => { const p = way.getPoint(a + ((b - a) * i) / m); return [p.x, p.y, p.z]; }), (t) => {
          const u = a + (b - a) * t;
          return 0.0355 * (1 - u) ** 0.8 + 0.0022 + off + (k.fine && !off && u < 0.62 ? 0.0011 * Math.sin(u * 105) : 0);
        }, k.seg(16, 6), { up: [0, 0, 1] });
      k.add(horn(0, 0.82, 0, n), surf(0xeadcbc, 0.55, 0.05));
      k.add(horn(0.82, 1, 0, k.fine ? 5 : 2), surf(0x8a7352, 0.5, 0.05));
      k.add(horn(0.02, 0.15, 0.0042, k.fine ? 4 : 1), bronze);
      k.add(horn(0.42, 0.48, 0.0032, 1), bronze);
      if (k.fine) for (const [a, o2] of [[0.012, 0.0075], [0.145, 0.0062], [0.415, 0.0048], [0.475, 0.0046]] as const) k.add(horn(a, a + 0.018, o2, 1), dark);
      k.pin(m1, at);
      k.mirrorFrom(m1);
    },
    festive: (k) => festiveBand(k, 1.722, 0.034),
  },

  // Captain's Tricorn — the brim turned up into three walls and laced with gold, skull
  // and bones over the front corner, a cockade in your colour.
  'hat.pirate': {
    build(k) {
      const felt = paint(0x861c24, 0.7, 0.03);
      const inside = paint(0x641219, 0.7, 0.03);
      const gold = surf(0xf0b93a, 0.42, 0.45);
      const seg = k.fine ? 72 : k.seg(40, 24);
      const crown = new Wall([[0.144, 1.69], ...arch(0.149, 1.697, 0.142, k.fine ? 9 : 5, 0.62, 1.0)]);
      k.add(crown.mesh(k.seg(40, 16)), inside);
      // Brim and walls: `u` runs from the head out, up the wall, over and back down.
      const strip = (rows: ((phi: number) => V3)[], s: Surf) => k.add(plate((u, v) => rows[Math.round(v * (rows.length - 1))](u * PI * 2), seg, rows.length - 1).top, s);
      const on = (h: number, lift: number) => (phi: number) => tricorn(phi, h, lift);
      const head = (r: number, y: number) => (phi: number): V3 => [r * Math.sin(phi), y, HELM_Z0 + HELM_ZS * r * Math.cos(phi)];
      strip([head(0.139, 1.6838), head(0.152, 1.6845), on(-0.35, 0), on(-0.1, 0), on(0, 0), on(0.12, 0), on(0.5, 0), on(1, 0)].filter((_, i) => k.fine || i % 6 === 0 || i === 3 || i === 5), felt);
      strip([on(1, -0.006), on(0.5, -0.006), on(0.1, -0.006), head(0.147, 1.699)].filter((_, i) => k.fine || i !== 1), inside);
      // Lace along the edge, both sides, and a cord on top of it.
      strip([on(0.78, 0.0002), on(0.79, 0.0016), on(0.985, 0.0016), on(1.03, -0.003), on(0.985, -0.0076), on(0.82, -0.0076)].filter((_, i) => k.fine || (i > 0 && i < 5)), gold);
      if (k.fine) k.add(sweep(Array.from({ length: 145 }, (_, i) => { const p = tricorn((i / 144) * PI * 2, 0.74, 0.0014); return [p[0], p[1] + 0.0008 * (i % 2 ? 1 : -1), p[2]] as V3; }), 0.0013, 3, { caps: false }), gold);
      // A loop and a button hold up the wall behind and the one on the right.
      const loop = (phi: number) => {
        const p = tricorn(phi, 0.42, 0.001);
        k.add(sweep([tricorn(phi - 0.05, 0.8, 0.002), tricorn(phi - 0.02, 0.5, 0.002), tricorn(phi, 0.4, 0.002), tricorn(phi + 0.02, 0.5, 0.002), tricorn(phi + 0.05, 0.8, 0.002)], 0.0022, k.fine ? 5 : 3, { smooth: k.fine ? 3 : 1 }), gold);
        k.add(ball(p[0], p[1], p[2], 0.0072, k.fine ? 2 : 0), GOLD);
      };
      loop(0);
      loop(PI + PI / 3);
      // The cockade: three frilled rounds, on the left.
      const c0 = PI - PI / 3;
      const c = tricorn(c0, 0.56, 0.001);
      const e = tricorn(c0 + 0.02, 0.56, 0.001);
      const face = Math.atan2(-(e[2] - c[2]), e[0] - c[0]);
      const m0 = k.mark();
      const put = (g: THREE.BufferGeometry, z: number) => g.translate(0, 0, z).rotateY(face).translate(...c);
      const rose = (r: number, n: number) => new THREE.ShapeGeometry(starShape(n, r, r * 0.86), 1);
      k.add(put(rose(0.0245, k.fine ? 18 : 7), 0.0022), surf(0xf4efe4, 0.75, 0));
      k.add(put(rose(0.0195, k.fine ? 16 : 6), 0.004), accent(0xffffff, 0.6, 0.02));
      if (k.fine) k.add(put(rose(0.0125, 12), 0.0056), accent(0xa8a8a8, 0.6, 0.02));
      k.add(put(ball(0, 0, 0, 0.0055, k.fine ? 2 : 0, 1), 0.0062), GOLD);
      k.pin(m0, c);
      // Skull and crossbones on the crown.
      const bone = surf(0xeee8d8, 0.6, 0.05);
      const v = crown.v(1.79);
      for (const a of [0.56, -0.56]) {
        k.add(crown.lay(cbox(0, 0, 0.002, 0.08, 0.0068, 0.004, 0.0015).rotateZ(a).translate(0, -0.006, 0), PI, v), bone);
        for (const s of [1, -1]) for (const q of [1, -1]) k.add(crown.lay(spot(0.0056, k.fine ? 8 : 5).translate(s * 0.041, q * 0.0038, 0.0042).rotateZ(a).translate(0, -0.006, 0), PI, v), bone);
      }
      const skull = new THREE.Shape();
      skull.moveTo(-0.0105, -0.02);
      skull.lineTo(-0.0115, -0.009);
      skull.quadraticCurveTo(-0.0235, -0.004, -0.0215, 0.009);
      skull.quadraticCurveTo(-0.018, 0.0245, 0, 0.0245);
      skull.quadraticCurveTo(0.018, 0.0245, 0.0215, 0.009);
      skull.quadraticCurveTo(0.0235, -0.004, 0.0115, -0.009);
      skull.lineTo(0.0105, -0.02);
      skull.closePath();
      k.add(crown.lay(extrude(skull, 0.004, k.fine ? 0.0012 : 0, k.fine ? 6 : 2).translate(0, 0, 0.0056), PI, v), bone);
      const dark = surf(0x1a0709, 0.9, 0);
      for (const s of [1, -1]) k.add(crown.lay(spot(0.0062, k.fine ? 12 : 6).translate(s * 0.0088, 0.0035, 0.0094), PI, v), dark);
      k.add(crown.lay(new THREE.CircleGeometry(0.0034, 3, PI / 2).translate(0, -0.0065, 0.0094), PI, v), dark);
      if (k.fine) for (const x of [-0.0055, 0, 0.0055]) k.add(crown.lay(new THREE.PlaneGeometry(0.0012, 0.0075).translate(x, -0.0155, 0.0094), PI, v), dark);
    },
    festive(k) {
      stringLights(k, Array.from({ length: 24 }, (_, i) => tricorn((i / 24) * PI * 2, 0.6, 0.004)), { bulbs: 12, droop: 0.006 });
    },
  },

  // Devil Horns — two glowing horns in dark collars bolted to the head.
  'hat.devil': {
    seat: 'top',
    fitted: true,
    keepCrest: true,
    build(k) {
      const f = k.form;
      const [bx, bz] = [0.071, -0.05];
      const y = crownY(f, bx, bz);
      const up = new THREE.Vector3(...headUp(f, bx, bz));
      const H = HAT_CEILING - 0.004 - y;
      const dir = up.clone().add(new THREE.Vector3(0.12, 0.5, -0.22)).normalize();
      const at = (d: number): V3 => [bx + dir.x * d, y + dir.y * d, bz + dir.z * d];
      const way = new THREE.CatmullRomCurve3([at(-0.012), at(0.02), at(0.052)].concat([[0.112, y + H * 0.73, -0.074], [0.131, y + H * 0.93, -0.042], [0.134, y + H, -0.006]] as V3[]).map((p) => new THREE.Vector3(...p)), false, 'centripetal');
      const horn = (a: number, b: number, n: number, sides: number) => sweep(Array.from({ length: n + 1 }, (_, i): V3 => { const p = way.getPoint(a + ((b - a) * i) / n); return [p.x, p.y, p.z]; }), (t) => {
        const u = a + (b - a) * t;
        return 0.0275 * (1 - u) ** 0.85 + 0.0018 + (k.fine && u < 0.7 ? 0.0011 * Math.sin(u * 74) * (1 - u) : 0);
      }, sides, { up: [0, 0, 1] });
      const m0 = k.mark();
      const sides = k.seg(16, 6);
      k.add(horn(0, 0.78, k.fine ? 44 : k.low ? 6 : 9, sides), { c: 0xd4202c, r: 0.35, m: 0.1, e: 0.75, fx: 2 });
      k.add(horn(0.78, 1, k.fine ? 10 : 3, sides), { c: 0xff4a2e, r: 0.3, m: 0.1, e: 1.15, fx: 2 });
      // The collar lies on the head; the horn comes out of a glowing gap in it.
      const iron = surf(0x2a1216, 0.4, 0.55);
      const lie = (g: THREE.BufferGeometry) => aim(g, [bx, y, bz], [up.x, up.y, up.z]);
      k.add(lie(revolve(k.fine ? [[0.04, -0.009], [0.041, 0.0005], [0.0395, 0.004], [0.0355, 0.0055], [0.034, 0.0105], [0.0325, 0.012], [0.0305, 0.012], [0.0295, 0.0085]] : [[0.04, -0.009], [0.04, 0.003], [0.033, 0.0115], [0.029, 0.009]], k.seg(32, 9))), iron);
      if (k.fine) {
        k.add(lie(revolve([[0.0296, 0.0092], [0.024, 0.0078]], 28)), glow(0xff5a2a, 2.2));
        for (let i = 0; i < 6; i++) k.add(lie(aim(revolve([[0.0032, -0.001], [0.0028, 0.0012], [0, 0.0022]], 8), [0.0376 * Math.sin(i * 1.0472), 0.0048, 0.0376 * Math.cos(i * 1.0472)], [0, 1, 0])), surf(0x8b6a5c, 0.35, 0.8));
      }
      k.mirrorFrom(m0);
    },
    festive(k) {
      stringLights(k, circlet(k.form, 16, 0.02, 0.012), { bulbs: 12 });
    },
  },

  // Kabuto — a ribbed lacquer bowl, a laced neck guard in your colour, wings turned back
  // at the temples, two gold blades.
  'hat.samurai': {
    nape: 14,
    seat: 'over',
    build(k) {
      const lac = surf(0x3a0d12, 0.32, 0.12);
      const rib = surf(0x5a1a20, 0.3, 0.2);
      const lame = surf(0x16141a, 0.36, 0.2);
      const lace = accent(0xd0d0d0, 0.7, 0.02);
      const gold = { ...GOLD, e: 0.22 };
      const seg = k.seg(48, 18);
      const w = new Wall([[0.139, 1.6838], [0.1605, 1.6825], ...arch(0.1635, 1.695, 0.128, k.fine ? 9 : 5, 0.64, 1.0)]);
      k.add(w.mesh(seg), lac);
      // Ribs up to the crown, a gold plate where they meet.
      const v0 = w.v(1.7);
      const nRib = k.fine ? 16 : k.low ? 6 : 8;
      for (let i = 0; i < nRib; i++) k.add(w.seam(((i + 0.5) / nRib) * PI * 2, v0, w.len - 0.018, k.fine ? 0.0026 : 0.0034, k.fine ? 9 : 4, { sides: k.fine ? 5 : 3 }), rib);
      const [tx, ty, tz] = w.at(0, w.len);
      const m0 = k.mark();
      k.add(revolve(k.fine ? [[0.027, -0.003], [0.0275, 0.0005], [0.022, 0.0035], [0.0205, 0.003], [0.018, 0.007], [0.0125, 0.0085], [0.0115, 0.0075], [0.0095, 0.0125], [0.0065, 0.0135], [0.005, 0.009], [0, 0.008]] : [[0.027, -0.003], [0.02, 0.006], [0.009, 0.013], [0, 0.011]], k.fine ? 32 : 8, k.fine ? { rmul: (a, t) => 1 + (t < 0.25 ? 0.05 * Math.cos(16 * a) : 0) } : {}).translate(tx, ty, tz), GOLD);
      k.pin(m0, [tx, ty, tz]);
      bill(k, { y: 1.6965, r: 0.156, L: 0.05, arc: 1.08, dip: 0.006, droop: 0.006, t: 0.0045, top: lac, under: lame, edge: k.low ? lac : GOLD_DARK });
      // Shikoro: three lames round the back and the sides, each laced to the one above.
      const open = 1.34;
      const o = { zs: 1.1, z0: HELM_Z0, phi0: PI + open, phiLen: 2 * PI - 2 * open };
      const ns = k.seg(30, 13);
      const rows: Profile[] = [[[0.1645, 1.699], [0.1815, 1.673], [0.191, 1.6555]], [[0.184, 1.662], [0.2015, 1.6375], [0.211, 1.62]], [[0.204, 1.6265], [0.2205, 1.604], [0.2295, 1.587]]];
      rows.forEach((r, i) => {
        const [a, b, c] = r;
        k.add(revolve(k.fine ? [a, b, c, [c[0] + 0.0032, c[1] + 0.001], [c[0] + 0.0028, c[1] + 0.005], [b[0] + 0.003, b[1] + 0.002], [a[0] + 0.0025, a[1] + 0.002]] : [a, c, [c[0] + 0.004, c[1] + 0.004]], ns, o), lame);
        k.add(revolve(k.fine ? [[c[0] + 0.0012, c[1] + 0.0115], [c[0] + 0.0052, c[1] + 0.0052]] : [[c[0] - 0.005, c[1] + 0.012], [c[0] + 0.0035, c[1] + 0.001]], ns, o), lace);
        if (k.fine) {
          // The cords between them.
          const from: Profile[0] = i ? rows[i - 1][2] : [0.1635, 1.7];
          const nc = 26;
          for (let j = 0; j <= nc; j++) {
            const phi = o.phi0 + (o.phiLen * (j + 0.5)) / (nc + 1);
            const p = (rr: number, y: number): V3 => [rr * Math.sin(phi), y, HELM_Z0 + 1.1 * rr * Math.cos(phi)];
            k.add(sweep([p(from[0] + 0.0045, from[1] + 0.002), p(b[0] + 0.0045, b[1] + 0.004), p(c[0] + 0.0035, c[1] + 0.011)], 0.0019, 3, { caps: false }), lace);
          }
        }
      });
      // Fukigaeshi: the top lame's ends, turned back.
      for (const s of [1, -1]) {
        const phi = PI + s * open;
        const wing = (u: number, v: number): V3 => {
          // Out from the head, then curling back along it.
          const turn = u * 1.9;
          const rr = 0.166 + 0.026 * v + 0.0245 * Math.sin(turn);
          const a = phi + s * (0.02 - 0.27 * (1 - Math.cos(turn)) * 0.72);
          return [rr * Math.sin(a), 1.7 - 0.048 * v + 0.004 * u, HELM_Z0 + 1.1 * rr * Math.cos(a)];
        };
        k.addPlate(plate(wing, k.fine ? 7 : 3, k.fine ? 4 : 1, 0.0042), lac, lac, GOLD);
        const c = wing(0.85, 0.5);
        const face = phi - s * 0.35;
        k.add(faceOut(cyl([0, 0, 0.001], [0, 0, -0.0062], 0.0105, 0.0095, k.seg(16, 6)), face, c, 0.2), accent(0xffffff, 0.35, 0.3));
      }
      // Kuwagata: two blades out of a gold holder, as tall as there is room for.
      const f = w.at(PI, w.v(1.722), 0.006);
      const H = Math.min(0.2, HAT_CEILING - 0.002 - k.on(f, 'over')[1]) / 0.2;
      const m1 = k.mark();
      const blade = new THREE.Shape();
      blade.moveTo(0.004, 0.002);
      blade.bezierCurveTo(0.05, 0.02 * H, 0.098, 0.09 * H, 0.118, 0.193 * H);
      blade.lineTo(0.101, 0.177 * H);
      blade.lineTo(0.081, 0.2 * H);
      blade.bezierCurveTo(0.066, 0.12 * H, 0.036, 0.062 * H, 0, 0.034);
      blade.closePath();
      k.add(extrude(blade, 0.003, k.fine ? 0.0013 : 0, k.fine ? 9 : 4), gold);
      k.mirrorFrom(m1);
      k.xf(m1, place(f[0], f[1], f[2] - 0.003, -0.2, 0, 0));
      const nd = k.seg(28, 10);
      const disc = (r0: number, r1: number, z: number, t: number) => cyl([f[0], f[1] + 0.012, f[2] - z], [f[0], f[1] + 0.012, f[2] - z - t], r0, r1, nd);
      k.add(disc(0.03, 0.0285, -0.002, 0.011), gold);
      if (k.fine) k.add(disc(0.0245, 0.0235, 0.008, 0.002), GOLD_DARK);
      k.add(faceOut(extrude(starShape(6, 0.0205, 0.0105), 0.0035), PI, [f[0], f[1] + 0.012, f[2] - 0.0115]), accent(0xffffff, 0.35, 0.3));
      k.pin(m1, f);
      if (k.fine) {
        // The bow that hangs behind.
        const b = w.at(0, w.v(1.752), 0.002);
        const m3 = k.mark();
        for (const s of [1, -1]) {
          k.add(sweep([b, [s * 0.016, b[1] + 0.011, b[2] + 0.006], [s * 0.026, b[1] + 0.001, b[2] + 0.009], [s * 0.014, b[1] - 0.006, b[2] + 0.007], b], 0.0028, 5, { smooth: 4 }), lace);
          k.add(sweep([b, [s * 0.007, b[1] - 0.018, b[2] + 0.011], [s * 0.01, b[1] - 0.036, b[2] + 0.02]], 0.0028, 5, { smooth: 4 }), lace);
          k.add(cyl([s * 0.01, b[1] - 0.036, b[2] + 0.02], [s * 0.0105, b[1] - 0.054, b[2] + 0.028], 0.0042, 0.0065, 8), lace);
        }
        k.add(ball(b[0], b[1], b[2] + 0.003, 0.0052, 1), GOLD);
        k.pin(m3, b);
      }
    },
    festive: (k) => festiveBand(k, 1.712, 0.036),
  },

  // Plumed Sallet — a steel helm with a keel, its visor pushed up, a gilded edge, a tail
  // over the neck and a big plume in your colour that sways.
  'hat.knight': {
    nape: 12,
    seat: 'over',
    build(k) {
      const steel = surf(0xb4bcc6, 0.36, 0.45);
      const shade2 = surf(0x7d8692, 0.45, 0.45);
      const seg = k.seg(48, 18);
      const w = new Wall([[0.139, 1.6838], [0.1605, 1.6825], ...arch(0.163, 1.695, 0.126, k.fine ? 9 : 6, 0.64, 1.0)]);
      k.add(w.mesh(seg), steel);
      const m = k.mark();
      k.add(w.ribbon((p) => k.on(p, 'over'), PI, w.v(1.755), 0.012, 0.0085, k.fine ? 22 : 8, false), steel);
      k.pin(m);
      k.add(shell(k.fine ? roll(0.161, 1.6855, 0.0032) : [[0.16, 1.6825], [0.1642, 1.6855], [0.161, 1.689]], seg), GOLD_DARK);
      // The visor, pushed up over the brow: a curved plate with its slit.
      const half = 1.42;
      const visor = (u: number, v: number, lift: number): V3 => {
        const s = u * 2 - 1;
        const phi = PI + s * half;
        const peak = 1 - Math.abs(s) ** 2.2;
        const y0 = 1.709 + 0.02 * (1 - peak);
        const y1 = 1.746 + 0.018 * peak;
        const p = w.at(phi, w.v(y0 + (y1 - y0) * v), 0.0045 + 0.0085 * peak * (1 - v) ** 1.5 + lift);
        return p;
      };
      const nu = k.fine ? 26 : k.seg(16, 8);
      k.addPlate(plate((u, v) => visor(u, v, 0), nu, k.fine ? 4 : 2, -0.003), steel, steel, k.fine ? steel : GOLD_DARK);
      if (k.fine) {
        k.add(sweep(Array.from({ length: nu + 1 }, (_, i) => visor(i / nu, 0, 0.0025)), 0.0024, 5, { caps: false }), GOLD_DARK);
        k.add(sweep(Array.from({ length: nu + 1 }, (_, i) => visor(i / nu, 1, 0.0018)), 0.0016, 4, { caps: false }), shade2);
      }
      const slot = surf(0x15181d, 0.9, 0.1);
      for (const s of [1, -1]) k.add(plate((u, v) => visor(0.5 + s * (0.035 + 0.25 * u), 0.52 + 0.17 * v, 0.0034), k.fine ? 6 : 2, 1).top, slot);
      if (k.fine) for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const p = visor(0.5 + s * (0.07 + i * 0.045), 0.27, 0.0036); k.add(faceOut(spot(0.0022, 7).rotateY(PI), PI + s * (0.14 + i * 0.09) * half, p), slot); }
      for (const s of [1, -1]) {
        const p = visor(s > 0 ? 1 : 0, 0.5, 0.001);
        k.add(faceOut(revolve(k.fine ? [[0.0125, 0], [0.012, 0.0028], [0.0085, 0.004], [0.0075, 0.0032], [0.004, 0.0062], [0, 0.0066]] : [[0.0125, 0], [0.008, 0.004], [0, 0.0055]], k.fine ? 18 : 6).rotateX(-PI / 2), PI + s * half, p), GOLD);
      }
      // The tail over the neck, a rolled gilt edge round it.
      const tail = { zs: 1.1, z0: HELM_Z0, phi0: -1.28, phiLen: 2.56 };
      const nt = k.seg(22, 10);
      const dip = (phi: number, t: number) => -0.012 * t * Math.cos(phi) ** 2;
      const long = (prof: Profile, flip = 1) => revolve(prof, nt, { ...tail, ydel: (phi, t) => dip(phi, flip > 0 ? t : 1 - t) });
      k.add(long(k.fine ? [[0.1635, 1.695], [0.1725, 1.672], [0.1865, 1.646], [0.206, 1.62]] : [[0.1635, 1.695], [0.1785, 1.658], [0.206, 1.62]]), steel);
      k.add(long(k.fine ? [[0.2035, 1.6185], [0.184, 1.6445], [0.17, 1.6705], [0.159, 1.692]] : [[0.2035, 1.6185], [0.159, 1.692]], -1), shade2);
      const edge: V3[] = [];
      const at2 = (phi: number, r: number, y: number, t: number): V3 => [r * Math.sin(phi), y + dip(phi, t), HELM_Z0 + 1.1 * r * Math.cos(phi)];
      const [p0, p1] = [tail.phi0, tail.phi0 + tail.phiLen];
      edge.push(at2(p0, 0.1625, 1.695, 0), at2(p0, 0.178, 1.659, 0.5));
      for (let i = 0; i <= nt; i++) edge.push(at2(p0 + ((p1 - p0) * i) / nt, 0.2055, 1.6185, 1));
      edge.push(at2(p1, 0.178, 1.659, 0.5), at2(p1, 0.1625, 1.695, 0));
      k.add(sweep(edge, 0.0036, k.fine ? 6 : 3), GOLD_DARK);
      if (k.fine) for (let i = 0; i < 13; i++) k.add(w.stud(p0 + 0.1 + ((p1 - p0 - 0.2) * i) / 12, w.v(1.6975), 0.0029, true, 0.0008), GOLD_DARK);
      // The socket of the plume.
      const m0 = k.mark();
      const foot = w.at(0, w.v(1.768), -0.003);
      k.add(cyl(foot, PLUME, 0.0125, 0.0105, k.seg(14, 6)), GOLD_DARK);
      k.pin(m0, foot);
    },
    subs: [
      {
        pivot: PLUME,
        with: [0, 1.768, 0.137],
        anim: { kind: 'swing', dir: [0, 0.45, 1], len: 0.2, stiff: 55, damp: 7, grav: 0.25 },
        build(k) {
          // It rises as far as there is room, then falls behind.
          const R = Math.min(0.088, HAT_CEILING - 0.031 - k.on([0, 1.768, 0.137], 'over')[1] - 0.0205) / 0.088;
          const plume = (dx: number, s: Surf, sc: number, r: number, from = 0) => {
            const pts: V3[] = ([[0.3, 0, 0], [0.9, 0.052, 0.012], [1.2, 0.086, 0.052], [1.35, 0.082, 0.108], [1.3, 0.044, 0.16], [1.1, -0.016, 0.186]] as const).map(([x, y, z]) => [PLUME[0] + dx * x, PLUME[1] + y * sc * (y > 0 ? R : 1), PLUME[2] + z * (0.9 + 0.1 * sc)]);
            k.add(sweep(pts, (t) => (r * Math.sin(PI * (0.13 + 0.87 * t)) ** 0.8 + 0.0035) * (k.fine ? 1 + 0.13 * Math.sin(t * 58 + from) : 1), k.seg(9, 5), { smooth: k.fine ? 9 : k.low ? 2 : 3, sy: 0.72 }), s);
          };
          plume(0.02, accent(0xe0e0e0, 0.85, 0), 0.94, 0.027);
          plume(-0.02, accent(0xe0e0e0, 0.85, 0), 0.94, 0.027, 2);
          plume(0, surf(0xf2efe8, 0.85, 0), 1, 0.026, 4);
          if (k.fine) for (const [x, sc] of [[0.034, 0.7], [-0.034, 0.74], [0.012, 1.02], [-0.014, 0.6]]) plume(x, accent(0xbdbdbd, 0.85, 0), sc, 0.012, x * 90);
        },
      },
    ],
    festive: (k) => festiveBand(k, 1.7, 0.034),
  },

  // Jester's Cap — motley halves on a diamond band, three long points, a bell on each
  // that swings.
  'hat.jester': {
    seat: 'over',
    build(k) {
      const a = accent(0xe0e0e0, 0.7, 0.02);
      const b = paint(0x3b1d5e, 0.72, 0.02);
      const g = paint(0xe8b73a, 0.5, 0.3);
      const w = new Wall([[0.139, 1.6838], [0.153, 1.6825], ...arch(0.1575, 1.698, 0.112, k.fine ? 8 : 5, 0.64, 1.0)]);
      const seg = k.seg(22, 10);
      k.add(w.mesh(seg, 0, undefined, { phi0: 0, phiLen: PI }), a);
      k.add(w.mesh(seg, 0, undefined, { phi0: PI, phiLen: PI }), b);
      // The band: black, gold diamonds all the way round, piped.
      const band = new Wall([[0.1545, 1.6825], [0.1598, 1.684], [0.1615, 1.7195], [0.157, 1.721]]);
      k.add(band.mesh(seg * 2), surf(0x1a1a20, 0.6, 0.1));
      const n = k.low ? 10 : k.fine ? 18 : 14;
      const wide = (PI * 0.1606) / n;
      for (let i = 0; i < n; i++) k.add(band.lay(new THREE.CircleGeometry(1, 4).scale(wide * 0.96, 0.0165, 1), PI + (i / n) * PI * 2, band.v(1.7017), k.fine ? 0.0012 : 0.0022), g);
      if (k.fine) {
        for (const y of [1.6845, 1.7195]) k.add(shell(roll(0.1602, y, 0.0022), seg * 2), g);
        for (const phi of [0, PI]) k.add(w.seam(phi, w.v(1.72), w.len, 0.0018, 8), g);
      }
      for (const { way, base, s } of jesterPoints(k)) {
        const m0 = k.mark();
        const c = s === 0 ? g : s > 0 ? a : b;
        const N = k.fine ? 20 : k.low ? 6 : 9;
        const pts = Array.from({ length: N + 1 }, (_, i): V3 => { const p = way.getPoint(i / N); return [p.x, p.y, p.z]; });
        const rad = (t: number) => 0.054 * (1 - t) ** 0.95 + 0.0085;
        k.add(sweep(pts, (t) => rad(t) * (k.fine ? 1 + 0.02 * Math.sin(t * 44) * t : 1), k.seg(14, 6), { up: [0, 0, 1] }), c);
        if (k.fine) {
          // A stitched seam over the top, a cuff at the tip.
          k.add(sweep(pts.map((p, i): V3 => { const t = way.getTangent(i / N); const l = Math.hypot(t.x, t.y, t.z); const side = Math.hypot(t.x, t.z) || 1; const u = rad(i / N) + 0.0004; return [p[0] - (t.x * t.y * u) / (l * side), p[1] + (side * u) / l, p[2] - (t.z * t.y * u) / (l * side)]; }), 0.0014, 3, { caps: false }), s === 0 ? b : g);
          const e = pts[N];
          k.add(ball(e[0], e[1] + 0.002, e[2], 0.0105, 2, 0.8), g);
        }
        k.pin(m0, base);
      }
    },
    subs: ([1, -1, 0] as const).map((s) => ({
      pivot: JESTER_BELL[s],
      with: JESTER_BASE[s],
      anim: { kind: 'swing' as const, dir: [0, -1, 0] as V3, len: 0.03, stiff: 3, damp: 1.6, grav: 1 },
      build(k: Kit) {
        const p = JESTER_BELL[s];
        const brass = surf(0xf0c24a, 0.22, 1);
        const slot = surf(0x1a1206, 0.6, 0.3);
        k.add(ball(p[0], p[1] - 0.026, p[2], 0.0205, k.fine ? 3 : k.low ? 0 : 1), brass);
        if (k.fine) {
          k.add(revolve(roll(0.0203, p[1] - 0.026, 0.0016), 24, { x0: p[0], z0: p[2] }), GOLD_DARK);
          for (const r of [0, PI / 2]) k.add(new THREE.TorusGeometry(0.0197, 0.0012, 4, 12, PI * 0.8).rotateZ(PI * 1.1).rotateY(r).translate(p[0], p[1] - 0.026, p[2]), slot);
          k.add(new THREE.TorusGeometry(0.0046, 0.0013, 5, 10).translate(p[0], p[1] - 0.002, p[2]), GOLD_DARK);
        } else k.add(cbox(p[0], p[1] - 0.036, p[2], 0.03, 0.004, 0.006, 0.001), slot);
        k.add(cyl([p[0], p[1] + 0.004, p[2]], [p[0], p[1] - 0.008, p[2]], 0.005, 0.005, k.fine ? 10 : 4), GOLD_DARK);
      },
    })),
    festive: (k) => festiveBand(k, 1.702, 0.03),
  },

  // Crown — a gold band with jewels in settings, fleurs-de-lis and pearls, a velvet cap,
  // arches with an orb and a cross, a light under the edge (Relic).
  'hat.crown': {
    build(k) {
      const C = k.ceiling();
      const seg = k.fine ? 64 : k.seg(30, 16);
      const pearl = surf(0xf6f1e6, 0.25, 0.15);
      const w = new Wall(k.fine ? [[0.1395, 1.6838], [0.1545, 1.6828], [0.1575, 1.6875], [0.1585, 1.6925], [0.1605, 1.7285], [0.163, 1.7325], [0.163, 1.736], [0.1605, 1.7385], [0.151, 1.7385]] : [[0.1395, 1.6838], [0.156, 1.683], [0.1585, 1.6925], [0.1625, 1.7365], [0.15, 1.7385]]);
      k.add(w.mesh(seg), GOLD);
      k.add(shell(k.fine ? [[0.1552, 1.6822], [0.1592, 1.684], [0.1596, 1.6872], [0.1572, 1.6892]] : [[0.155, 1.6825], [0.1598, 1.6855], [0.157, 1.6892]], seg), hardLight(0xffd98a, 1.1));
      // Velvet, puffed up between the arches.
      const cap = new Wall(arch(0.1505, 1.728, 0.074, k.fine ? 9 : 4, 0.6, 1), { rmul: (phi) => 1 + 0.025 * Math.cos(phi * 8 + PI) });
      k.add(cap.mesh(k.fine ? 48 : k.seg(24, 12)), paint(0x8a1025, 0.88, 0));
      // Points: a lily over every arch, a small one between.
      const flare = new Wall([[0.1595, 1.731], [0.1625, 1.755], [0.1715, 1.803], [0.174, 1.815]]);
      const lily = new THREE.Shape();
      lily.moveTo(-0.04, 0);
      lily.quadraticCurveTo(-0.0135, 0.008, -0.0095, 0.0245);
      lily.quadraticCurveTo(-0.03, 0.021, -0.0255, 0.0395);
      lily.quadraticCurveTo(-0.018, 0.034, -0.0125, 0.0365);
      lily.quadraticCurveTo(-0.0135, 0.052, 0, 0.0685);
      lily.quadraticCurveTo(0.0135, 0.052, 0.0125, 0.0365);
      lily.quadraticCurveTo(0.018, 0.034, 0.0255, 0.0395);
      lily.quadraticCurveTo(0.03, 0.021, 0.0095, 0.0245);
      lily.quadraticCurveTo(0.0135, 0.008, 0.04, 0);
      const bud = new THREE.Shape();
      bud.moveTo(-0.031, 0);
      bud.quadraticCurveTo(-0.006, 0.01, -0.0045, 0.034);
      bud.lineTo(0.0045, 0.034);
      bud.quadraticCurveTo(0.006, 0.01, 0.031, 0);
      const cs = k.fine ? 6 : k.low ? 1 : 2;
      for (let i = 0; i < 8; i++) {
        const phi = (i / 8) * PI * 2;
        const tall = i % 2 === 0;
        k.add(flare.lay(extrude(tall ? lily : bud, 0.0048, k.fine ? 0.0011 : 0, cs), phi, 0.0015, 0.0008), GOLD);
        const p = flare.at(phi, tall ? 0.076 : 0.0415, 0.0008);
        const m0 = k.mark();
        k.add(k.fine ? ball(p[0], p[1], p[2], tall ? 0.0095 : 0.0082, 1) : octa(p[0], p[1], p[2], tall ? 0.0115 : 0.0095, 1), pearl);
        k.pin(m0, p);
        // A cut stone in its setting, below each.
        const v = w.v(1.7105);
        const c = [0xd11a3a, 0x2a5bd7, 0x1fae5a, 0xd11a3a][i % 4];
        const stone = (r0: number, r1: number, z0: number, z1: number) => cyl([0, 0, z0], [0, 0, z1], r0, r1, k.fine ? 10 : 6).scale(tall ? 1.25 : 0.88, tall ? 0.95 : 0.88, 1);
        if (k.fine) k.add(w.lay(stone(0.0162, 0.0138, 0, 0.0036), phi, v, 0), GOLD_DARK);
        k.add(w.lay(stone(0.0128, 0.0075, k.fine ? 0.003 : 0, 0.0085), phi, v, 0), glow(c, 0.45, { r: 0.1, m: 0.25 }));
        if (k.fine) for (const s of [1, -1]) k.add(w.stud(phi + s * 0.196, v, 0.0036, true), pearl);
      }
      if (k.fine) for (const [r, y] of [[0.1587, 1.6945], [0.1604, 1.7265]]) k.add(shell(roll(r, y, 0.0013), seg), GOLD_DARK);
      // Arches from lily to lily, orb and cross on top.
      const peak = C - 0.064;
      const rib = new THREE.CatmullRomCurve3([[0.156, 1.733], [0.1555, 1.77], [0.137, peak - 0.024], [0.092, peak - 0.001], [0.042, peak - 0.002], [0, peak - 0.011]].map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
      const n = k.fine ? 18 : k.low ? 4 : 6;
      for (const side of [0, 1]) {
        const at = (t: number, up = 0): V3 => { const p = rib.getPoint(1 - Math.abs(t)); const r = p.x * Math.sign(t); return side ? [r, p.y + up, HELM_Z0] : [0, p.y + up, HELM_Z0 + r * HELM_ZS]; };
        k.add(sweep(Array.from({ length: n * 2 + 1 }, (_, i) => at(i / n - 1)), k.fine ? 0.0088 : 0.0095, k.fine ? 8 : 4, { sy: k.fine ? 0.42 : 0.5, up: side ? [0, 0, 1] : [1, 0, 0], caps: false }), GOLD);
        if (k.fine) for (let i = 1; i <= 6; i++) for (const s of [1, -1]) { const p = at(s * (0.12 + i * 0.105), 0.0044); k.add(ball(p[0], p[1], p[2], 0.0044, 0), pearl); }
      }
      const m0 = k.mark();
      const o = C - 0.054;
      k.add(ball(0, o, HELM_Z0, 0.0195, k.fine ? 2 : 0), GOLD);
      if (k.fine) k.add(revolve(roll(0.0192, o, 0.0018), 28, { z0: HELM_Z0 }), GOLD_DARK);
      if (k.fine) {
        const pat = new THREE.Shape();
        // A cross with arms that widen outwards.
        [[-0.0028, -0.0028], [-0.0062, -0.018], [0.0062, -0.018], [0.0028, -0.0028], [0.015, -0.0058], [0.015, 0.0058], [0.0028, 0.0028], [0.0062, 0.0165], [-0.0062, 0.0165], [-0.0028, 0.0028], [-0.015, 0.0058], [-0.015, -0.0058]].forEach(([x, y], i) => (i ? pat.lineTo(x, y) : pat.moveTo(x, y)));
        k.add(extrude(pat, 0.004, 0.0009).translate(0, C - 0.0184, HELM_Z0), GOLD);
        k.add(cyl([0, C - 0.0184, HELM_Z0 - 0.0045], [0, C - 0.0184, HELM_Z0 + 0.0045], 0.0036, 0.0036, 10), glow(0xd11a3a, 0.45, { r: 0.1 }));
      } else {
        k.add(new THREE.BoxGeometry(0.0095, 0.036, 0.0095).translate(0, C - 0.019, HELM_Z0), GOLD);
        k.add(new THREE.BoxGeometry(0.03, 0.01, 0.0095).translate(0, C - 0.0175, HELM_Z0), GOLD);
      }
      k.pin(m0, [0, o, HELM_Z0]);
    },
    festive: (k) => festiveBand(k, 1.72, 0.03, 14),
  },

  // Seraph Circlet — a slim gold circlet with a winged light at the brow, and a ring of
  // hard light above the head.
  'hat.halo.relic': {
    seat: 'top',
    fitted: true,
    keepCrest: true,
    build(k) {
      const f = k.form;
      const y0 = f.face.brow > 1.74 ? -0.003 : 0.0125; // on the brow where there is one
      const at = (a: number, y: number, off: number) => circletAt(f, a, y0 + y, off);
      const rows = k.fine ? [[0, 0.0002], [0.0008, 0.0042], [0.003, 0.0052], [0.0045, 0.0044], [0.0095, 0.0044], [0.011, 0.0052], [0.0132, 0.0042], [0.014, 0.0002]] : [[0, 0.0002], [0.001, 0.005], [0.013, 0.005], [0.014, 0.0002]];
      k.add(plate((u, v) => { const [y, off] = rows[Math.round(v * (rows.length - 1))]; return at(u * PI * 2, y, off); }, k.fine ? 72 : k.low ? 28 : 36, rows.length - 1).top, GOLD);
      if (k.fine) for (let i = 0; i < 36; i++) if (Math.abs(i - 18) > 2) { const p = at((i / 36) * PI * 2, 0.007, 0.0046); k.add(ball(p[0], p[1], p[2], 0.0017, 0), hardLight(0xfff0c8, 1.2)); }
      // The light at the brow, three feathers of gold to each side.
      const p = at(PI, 0.0075, 0.0095);
      if (k.fine) k.add(faceOut(hoop(0.0088, 0.0128, 20).scale(0.82, 1.18, 1), PI, [p[0], p[1], p[2] + 0.002]), GOLD);
      k.add(faceOut(octa(0, 0, 0, k.fine ? 0.0105 : 0.012, 1.3), PI, p), hardLight(0xfff0c8, 1.6));
      for (const s of [1, -1]) {
        const feather = (len: number, rise: number, from: number, wide: number) => {
          const n = k.fine ? 9 : 3;
          const spine = Array.from({ length: n + 1 }, (_, i): V3 => { const t = i / n; const a = PI - s * (0.08 + len * t); const p = at(a, 0.004, 0.0062 + 0.004 * t); const up = from + rise * t ** 1.5; const q = at(a, 0.004 + up, 0.0062 + 0.004 * t); const lean = Math.min(1, (0.35 * up) / (Math.hypot(q[0] - p[0], q[2] - p[2]) + 1e-6)); return [mix(p[0], q[0], lean), q[1], mix(p[2], q[2], lean)]; });
          k.add(sweep(spine, (t) => wide * Math.sin(PI * Math.min(1, 0.18 + 0.82 * t)) ** 0.7 + 0.0008, k.fine ? 8 : 4, { sy: 0.32, up: [0, 1, 0] }), GOLD);
        };
        feather(0.5, 0.012, 0, 0.0056);
        feather(0.42, 0.026, 0.003, 0.0056);
        if (!k.low) feather(0.31, 0.036, 0.006, 0.0052);
      }
    },
    subs: [
      {
        pivot: [0, 1.867, HELM_Z0 + 0.02],
        anim: { kind: 'bob', amp: 0.008, freq: 0.55 },
        build(k) {
          const seg = k.fine ? 64 : k.seg(40, 22);
          const m0 = k.mark();
          // A chunky band (reads at match distance) with a bright white core
          // on both faces; emissive kept moderate so bloom stays tidy.
          k.add(revolve(k.fine ? [[0.108, -0.0105], [0.13, -0.012], [0.152, -0.0105], [0.157, -0.005], [0.158, 0], [0.157, 0.005], [0.152, 0.0105], [0.13, 0.012], [0.108, 0.0105], [0.103, 0.005], [0.102, 0], [0.103, -0.005], [0.108, -0.0105]] : [[0.108, -0.012], [0.152, -0.012], [0.158, 0], [0.152, 0.012], [0.108, 0.012], [0.102, 0], [0.108, -0.012]], seg), hardLight(0xffd98a, 1.4));
          for (const s of [1, -1]) {
            k.add(revolve([[0.121, s * 0.0127], [0.139, s * 0.0127]], seg), hardLight(0xffffff, 2.1));
            // Rays between the core and the edge, like the writing on an old coin.
            if (k.fine) for (let i = 0; i < 48; i++) k.add(new THREE.PlaneGeometry(0.0022, i % 4 ? 0.0055 : 0.009).rotateX(-PI / 2).translate(0, s * 0.0122, i % 4 ? 0.1462 : 0.1475).rotateY((i / 48) * PI * 2), hardLight(0xffffff, 1.7));
          }
          // Tilted back a touch so it reads as a ring from the front.
          k.xf(m0, place(0, 1.867, HELM_Z0 + 0.02, -0.2, 0, 0));
        },
      },
    ],
    festive(k) {
      stringLights(k, circlet(k.form, 16, 0.02, 0.014), { bulbs: 12 });
    },
  },

  // Voidcrown — spikes of obsidian with violet seams round a hole full of stars; shards
  // orbit it.
  'hat.void': {
    build(k) {
      const obs = surf(0x0d0b14, 0.14, 0.7);
      const seam = hardLight(0xa855f7, 2.2);
      const seg = k.fine ? 56 : k.seg(26, 16);
      const w = new Wall(k.fine ? [[0.1395, 1.6838], [0.1555, 1.6828], [0.1585, 1.6875], [0.16, 1.7], [0.16, 1.724], [0.158, 1.7345], [0.153, 1.737], [0.148, 1.7345]] : [[0.1395, 1.6838], [0.157, 1.683], [0.16, 1.7], [0.158, 1.7345], [0.148, 1.7355]]);
      k.add(w.mesh(seg), obs);
      for (const [r, y] of [[0.1572, 1.6858], [0.157, 1.7355]]) k.add(shell(k.fine ? roll(r, y, 0.0022) : [[r + 0.0005, y - 0.0028], [r + 0.0024, y], [r + 0.0004, y + 0.0026]], seg), seam);
      // The hole: black, with a small galaxy turning in on itself.
      const hole = new Wall(arch(0.1495, 1.731, 0.026, k.fine ? 6 : 3, 0.5, 1));
      k.add(hole.mesh(k.fine ? 48 : k.seg(20, 12)), surf(0x000000, 1, 1));
      const star = (phi: number, r: number, size: number, s: Surf) => k.add(hole.lay(spot(size, 4).rotateZ(phi), phi, hole.len - r, 0.0016), s);
      if (k.fine) {
        for (let i = 0; i < 44; i++) {
          const t = i / 44;
          star((i % 2) * PI + t * 5.6, 0.012 + 0.112 * t, 0.0038 - 0.0022 * t, hardLight(i % 3 ? 0xb98cff : 0xffffff, 2.2 - t));
        }
        k.add(hole.lay(spot(0.0095, 14), 0, hole.len - 0.001, 0.0018), hardLight(0xe9d5ff, 2.4));
      }
      for (let i = 0; i < (k.fine ? 34 : 9); i++) star((i * 2.39996) % (PI * 2), 0.03 + 0.105 * ((i * 0.618) % 1), k.fine ? 0.0011 + 0.0012 * ((i * 0.37) % 1) : 0.0034, glow(0xffffff, 1.6));
      // Spikes: tallest at the brow, each a broken crystal with light in the crack.
      const R = k.ceiling() - 0.001 - 1.731;
      for (let i = 0; i < 7; i++) {
        const { phi, h, tip } = voidSpike(i, R);
        const s0 = i % 2 ? 1 : -1;
        const pt = (a: number, r: number, y: number): V3 => [r * Math.sin(phi + a), y, HELM_Z0 + HELM_ZS * r * Math.cos(phi + a)];
        const ym = 1.731 + h * 0.46;
        const lo: V3[] = [pt(-0.29, 0.156, 1.731), pt(0.29, 0.156, 1.731), pt(-0.08, 0.1635, 1.731), pt(0.1, 0.1635, 1.731), pt(0, 0.146, 1.731)];
        const mid: V3[] = [pt(s0 * 0.03 - 0.14, 0.163, ym), pt(s0 * 0.03 + 0.14, 0.163, ym), pt(s0 * 0.06, 0.1755, ym), pt(s0 * 0.02, 0.155, ym)];
        k.add(hull([...lo, ...mid]), obs);
        k.add(hull([...mid.map((p) => [p[0], p[1] - 0.001, p[2]] as V3), tip]), obs);
        k.add(sweep([pt(0.01, 0.1645, 1.733), pt(s0 * 0.09, 0.1705, 1.731 + h * 0.25), pt(s0 * 0.06, 0.1762, ym), [tip[0], tip[1] - 0.003, tip[2]]], (t) => 0.0034 * (1 - t) + 0.0008, k.fine ? 5 : 3, { caps: false }), seam);
        if (k.fine) {
          // A crack that forks off, and splinters at the foot.
          k.add(sweep([pt(s0 * 0.09, 0.1705, 1.731 + h * 0.25), pt(s0 * 0.02 - 0.06 * s0, 0.1718, 1.731 + h * 0.34), pt(-s0 * 0.09, 0.1685, 1.731 + h * 0.39)], (t) => 0.0019 * (1 - t) + 0.0005, 4), seam);
          for (const [a, q] of [[0.37, 0.044], [0.51, 0.027]] as const) k.add(hull([pt(a - 0.085, 0.156, 1.731), pt(a + 0.085, 0.156, 1.731), pt(a, 0.1645, 1.731), pt(a, 0.149, 1.731), pt(a + s0 * 0.03, 0.166, 1.731 + q)]), obs);
        }
      }
      // Starlight in the band.
      const flecks = k.fine ? 26 : k.low ? 0 : 12;
      for (let i = 0; i < flecks; i++) k.add(w.lay(spot(k.fine ? 0.0015 + 0.0014 * ((i * 0.41) % 1) : 0.0035, 4), (i * 2.39996) % (PI * 2), w.v(1.698 + 0.029 * ((i * 0.618) % 1)), 0.0008), glow(0xffffff, 2.2));
    },
    subs: [
      {
        pivot: (f) => [0, 1.684 + hatRoom(f, 'on') - 0.0625, HELM_Z0],
        anim: { kind: 'spin', axis: [0, 1, 0], rate: 0.9 },
        build(k) {
          // Clear of the spikes, wherever they reach on this robot.
          let r = 0;
          for (let i = 0; i < 7; i++) { const p = k.on(voidSpike(i, k.ceiling() - 1.732).tip, 'on'); r = Math.max(r, Math.hypot(p[0], p[2] - HELM_Z0)); }
          const y = k.ceiling() - 0.0625;
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * PI * 2;
            const g = k.fine ? hull([[0, 0.041, 0], [0.004, -0.043, 0.002], [0.019, 0.004, 0.006], [0.006, -0.002, 0.019], [-0.017, 0.007, 0.008], [-0.012, -0.006, -0.015], [0.011, 0.009, -0.016]]) : octa(0, 0, 0, 0.0195, 2.05);
            rot(g, 0.12 * i, a, 0.2);
            g.translate(Math.sin(a) * (r + 0.028), y + [0.018, -0.03, 0.019, -0.014][i], HELM_Z0 + Math.cos(a) * (r + 0.028));
            k.add(g, { c: 0x5a22a0, r: 0.2, m: 0.4, e: 1.6, fx: 2 });
          }
        },
      },
    ],
    festive: (k) => festiveBand(k, 1.71, 0.03),
  },

  // Sovereign Crown (staff) — a ring of light lies on the head and carries a crown of
  // gold and hard light on five threads; three jewels go round it.
  'hat.sovereign': {
    seat: 'top',
    keepCrest: true,
    build(k) {
      const seg = k.fine ? 64 : k.seg(32, 18);
      k.add(shell(k.fine ? [[0.1435, 1.6845], [0.147, 1.6832], [0.1505, 1.6845], [0.1518, 1.6872], [0.1502, 1.6898], [0.147, 1.6908], [0.1435, 1.69]] : [[0.144, 1.684], [0.151, 1.6845], [0.15, 1.69], [0.144, 1.69]], seg), hardLight(0xfff4d6, 2));
    },
    subs: [
      {
        pivot: [0, 1.75, HELM_Z0],
        bend: true,
        anim: { kind: 'bob', amp: 0.006, freq: 0.45 },
        build(k) {
          const C = Math.min(1.896, k.ceiling('top') - 0.0075);
          const seg = k.fine ? 64 : k.seg(32, 18);
          const w = new Wall(k.fine ? [[0.1495, 1.711], [0.156, 1.7095], [0.1595, 1.7125], [0.1595, 1.7165], [0.1575, 1.7185], [0.159, 1.7405], [0.1615, 1.7425], [0.1615, 1.746], [0.157, 1.748], [0.1505, 1.747], [0.1495, 1.711]] : [[0.15, 1.711], [0.159, 1.711], [0.161, 1.746], [0.151, 1.747], [0.15, 1.711]]);
          k.add(w.mesh(seg), GOLD);
          k.add(shell([[0.1587, 1.7215], [0.1598, 1.7375]], seg), hardLight(0xfff4d6, 2.0));
          if (k.fine) {
            for (let i = 0; i < 60; i++) if (i % 12) { const p = w.at((i / 60) * PI * 2 + PI, w.v(1.7295), 0.0022); k.add(octa(p[0], p[1], p[2], 0.0021, i % 2 ? 1 : 2.2), GOLD_DARK); }
          }
          // Arches of light, meeting under a white star.
          const top = C - 0.026;
          const n = k.fine ? 32 : k.seg(14, 8);
          for (const side of [0, 1]) k.add(sweep(Array.from({ length: n + 1 }, (_, i): V3 => { const a = (i / n) * PI - PI / 2; const r = 0.156 * Math.sin(a); const y = 1.745 + (top - 1.745) * Math.cos(a) ** 0.8; return side ? [r, y, HELM_Z0] : [0, y, HELM_Z0 + r * HELM_ZS]; }), 0.004, k.fine ? 8 : 4, { caps: false }), hardLight(0xffe7a8, 1.8));
          k.add(octa(0, top + 0.004, HELM_Z0, 0.0145, 1.45), hardLight(0xffffff, 2.8));
          // The jewel at the brow.
          const j = w.at(PI, w.v(1.7295), 0.0045);
          if (k.fine) k.add(faceOut(hoop(0.0105, 0.0155, 6).scale(0.9, 1.25, 1), PI, [j[0], j[1], j[2] + 0.002]), GOLD);
          k.add(faceOut(octa(0, 0, 0, 0.0125, 1.3), PI, j), hardLight(0xffffff, 2.8));
          // Points: gold frames round a blade of light.
          const flare = new Wall([[0.156, 1.743], [0.16, 1.78], [0.1685, 1.9]]);
          for (let i = 0; i < 5; i++) {
            const phi = PI + (i / 5) * PI * 2;
            const H = C - 0.032 - (i ? 0.022 : 0) - 1.745;
            const frame = new THREE.Shape();
            frame.moveTo(-0.037, 0);
            frame.quadraticCurveTo(-0.0125, H * 0.32, 0, H);
            frame.quadraticCurveTo(0.0125, H * 0.32, 0.037, 0);
            frame.closePath();
            const gap = new THREE.Path();
            gap.moveTo(-0.0235, 0.007);
            gap.quadraticCurveTo(-0.0075, H * 0.32, 0, H * 0.74);
            gap.quadraticCurveTo(0.0075, H * 0.32, 0.0235, 0.007);
            gap.closePath();
            frame.holes.push(gap);
            const blade = new THREE.Shape(gap.getPoints(k.fine ? 6 : 1));
            k.add(flare.lay(extrude(frame, 0.0055, k.fine ? 0.0012 : 0, k.fine ? 7 : k.low ? 1 : 2).translate(0, 0, 0.003), phi, 0), GOLD);
            k.add(flare.lay(new THREE.ShapeGeometry(blade, 1).translate(0, 0, 0.004), phi, 0), hardLight(0xffffff, 2.2));
            const tp = flare.at(phi, H + 0.0075, 0.003);
            k.add(octa(tp[0], tp[1], tp[2], i ? 0.0088 : 0.0118, 1.6), hardLight(0xfff4d6, 2.6));
            // Between the points a low curtain of light; below each, the thread that carries it.
            const a0 = phi + 0.235;
            const wide = (PI * 2) / 5 - 0.47;
            k.add(shell([[0.156, 1.746], [0.157, 1.772]], k.fine ? 12 : 4, { phi0: a0, phiLen: wide, ydel: (ph, t) => (t > 0.5 ? -0.018 * Math.sin(((ph - a0) / wide) * PI) : 0) }), hardLight(0xffe7a8, 1.3));
            const th = (y: number): V3 => [0.1485 * Math.sin(phi), y, HELM_Z0 + HELM_ZS * 0.1485 * Math.cos(phi)];
            k.add(cyl(th(1.687), th(1.713), 0.0013, 0.0022, k.fine ? 6 : 3, true), hardLight(0xfff4d6, 1.8));
          }
        },
      },
      {
        pivot: [0, 1.752, HELM_Z0],
        anim: { kind: 'spin', axis: [0, 1, 0], rate: 0.8 },
        build(k) {
          let r = 0;
          for (let a = 0; a < PI * 2; a += 0.2) { const p = k.on([0.163 * Math.sin(a), 1.76, HELM_Z0 + HELM_ZS * 0.163 * Math.cos(a)], 'top'); r = Math.max(r, Math.hypot(p[0], p[2] - HELM_Z0)); }
          [0xffffff, 0xffd98a, 0xfff4d6].forEach((c, i) => {
            const a = (i / 3) * PI * 2;
            const g = k.fine ? hull([[0, 0.0185, 0], [0, -0.0185, 0], ...[0, 1, 2, 3, 4, 5].flatMap((q): V3[] => { const b = (q * PI) / 3; return [[0.011 * Math.sin(b), 0.0035, 0.011 * Math.cos(b)], [0.0085 * Math.sin(b), 0.0095, 0.0085 * Math.cos(b)]]; })]) : octa(0, 0, 0, 0.012, 1.6);
            k.add(g.translate(Math.sin(a) * (r + 0.019), 1.752 + (i - 1) * 0.018, HELM_Z0 + Math.cos(a) * (r + 0.019)), hardLight(c, 2.4));
          });
        },
      },
    ],
    festive: (k) => festiveBand(k, 1.7, 0.024),
  },
};

