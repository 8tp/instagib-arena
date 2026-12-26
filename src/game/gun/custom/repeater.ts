import * as THREE from 'three';
import type { CustomGunBuild } from './types';
import {
  BARREL_Y, GunRig, PAL, Parts, addGrip, billboard, boltGeo, chamferBox, cylZ, extrude, helix, hull, lathe, modelBody, stations, surfaceMaterial,
  torusZ, tube, type GunBody, type Lod, type PartOpts, type V3,
} from './kit';

// ─────────────────────────────────────────────────────────────────────────
// MINUTE REPEATER (earned: level 60) — a pocket watch with a barrel. Seven brass wheels
// lie in mesh along the top and really drive each other, a tooth at a tick. The shot lets
// two hammers strike the gongs and winds the train back; it runs down again while the gun
// recharges, the hand goes once round the dial, and the rubies light one after another.
// Draws: body · dust in the light = 2 (third person: 1).
// ─────────────────────────────────────────────────────────────────────────

const Z = { WHEEL_A: 1, WHEEL_B: 2, PLATE: 3, STRIPE: 4, BLUE: 5, RUBY: 6, CASE: 7, LEATHER: 8, DIAL: 9, BALANCE: 10, HAMMER: 11, GONG: 12, RING: 13 } as const;

// The train: teeth of one size, so a wheel's teeth say how big it is. All odd: a tooth
// at the front of one stands before a gap at the back of the next.
const M = 0.0062;
const TEETH = [15, 11, 13, 9, 11, 9, 9] as const;
const WHEELS: Array<{ n: number; r: number; z: number }> = [];
for (const n of TEETH) {
  const r = (n * M) / 2;
  const last = WHEELS[WHEELS.length - 1];
  WHEELS.push({ n, r, z: last ? last.z - last.r - r : -0.226 });
}
const PLATE_Y = 0.046;
const WHEEL_Y = 0.051;
const DIAL = { y: 0.092, z: 0.108, r: 0.036, tilt: -0.5 } as const;
const BAL = { y: 0.0785, z: -0.098, r: 0.033 } as const;
const HAM = { x: 0.047, y: 0.042, z: -0.168 } as const;

// Without its underside: that lies on the plate.
function noFloor(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.getAttribute('position');
  const pos: number[] = [];
  for (let i = 0; i < at.count; i += 3) {
    if (at.getY(i) < 0 && at.getY(i + 1) < 0 && at.getY(i + 2) < 0) continue;
    for (let k = 0; k < 3; k++) pos.push(at.getX(i + k), at.getY(i + k), at.getZ(i + k));
  }
  g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return out;
}

function wheelGeo(n: number, r: number, lod: Lod): THREE.BufferGeometry {
  const hi = lod === 'high';
  const s = new THREE.Shape();
  const p = (Math.PI * 2) / n;
  const [tip, root] = [r + M * 0.46, r - M * 0.62];
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + i * p; // the first tooth points at the muzzle
    const pts: Array<[number, number]> = hi ? [[-0.27, root], [-0.12, tip], [0.12, tip], [0.27, root]] : [[-0.26, root], [0, tip], [0.26, root]];
    pts.forEach(([k, q], j) => {
      const [x, y] = [Math.cos(a + k * p) * q, Math.sin(a + k * p) * q];
      if (i + j === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
  }
  s.closePath();
  // Crossings: five sectors cut out between slim spokes.
  if (hi) {
    const [ro, ri] = [r - M * 1.35, r * 0.34];
    for (let i = 0; i < 5; i++) {
      const [a0, a1] = [i * 1.25664, (i + 1) * 1.25664];
      const [go, gi] = [0.0023 / ro, 0.0023 / ri];
      const h = new THREE.Path();
      const steps = 6;
      for (let k = 0; k <= steps; k++) {
        const a = a0 + go + ((a1 - a0 - 2 * go) * k) / steps;
        if (k) h.lineTo(Math.cos(a) * ro, Math.sin(a) * ro);
        else h.moveTo(Math.cos(a) * ro, Math.sin(a) * ro);
      }
      for (let k = 2; k >= 0; k--) {
        const a = a0 + gi + ((a1 - a0 - 2 * gi) * k) / 2;
        h.lineTo(Math.cos(a) * ri, Math.sin(a) * ri);
      }
      h.closePath();
      s.holes.push(h);
    }
  }
  return noFloor(extrude(s, 0.0056, 'top', 0, 4));
}

// The main plate: as wide as the wheels on it, and no wider.
function plateGeo(n: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const [z0, z1] = [-0.17, -0.69];
  const wide = (z: number) => WHEELS.reduce((w, q) => Math.max(w, Math.sqrt(Math.max(0, (q.r + 0.0065) ** 2 - (z - q.z) ** 2))), 0.024);
  s.moveTo(-0.034, -z0);
  s.lineTo(0.034, -z0);
  for (let i = 1; i < n; i++) s.lineTo(wide(z0 + ((z1 - z0) * i) / n), -(z0 + ((z1 - z0) * i) / n));
  s.lineTo(0.02, -z1);
  s.lineTo(-0.02, -z1);
  for (let i = n - 1; i > 0; i--) s.lineTo(-wide(z0 + ((z1 - z0) * i) / n), -(z0 + ((z1 - z0) * i) / n));
  s.closePath();
  return extrude(s, 0.005, 'top', 0.0008, 2);
}

// A cock: a bridge from its foot (x, z) to the axle, with a polished bevel.
function cockGeo(foot: [number, number], axle: [number, number], seg: number): THREE.BufferGeometry {
  const pts: V3[] = [];
  for (const [[x, z], r] of [[foot, 0.0068], [axle, 0.0112]] as Array<[[number, number], number]>) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      pts.push([x + c * r, 0, z + d * r], [x + c * r, 0.0026, z + d * r], [x + c * (r - 0.0014), 0.0042, z + d * (r - 0.0014)]);
    }
  }
  return hull(pts);
}

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 32 : 10;
  const p = new Parts();
  const CASE: PartOpts = { pal: PAL.METAL_LT, rough: 0.26, metal: 0.86, zone: Z.CASE };
  const STEEL: PartOpts = { pal: PAL.METAL, rough: 0.28, metal: 0.72, zone: Z.STRIPE };
  const BLUE: PartOpts = { col: 0x2a45c8, rough: 0.2, metal: 1, zone: Z.BLUE };
  const HIDE: PartOpts = { pal: PAL.BODY, rough: 0.55, metal: 0, zone: Z.LEATHER };
  const RUBY: PartOpts = { col: 0xc2123e, rough: 0.08, metal: 0.1, zone: Z.RUBY, glow: 1 };
  const jewel = (at: V3, r: number, axis: 'y' | 'x') => {
    const o: PartOpts = { at, rot: axis === 'y' ? [0, 0, 0] : [0, 0, at[0] > 0 ? -1.5708 : 1.5708] };
    p.add(new THREE.TorusGeometry(r * 1.28, r * 0.34, hi ? 4 : 3, hi ? 12 : 6).rotateX(Math.PI / 2), { ...CASE, ...o });
    p.add(new THREE.SphereGeometry(r, hi ? 10 : 6, hi ? 4 : 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), { ...RUBY, ...o });
  };

  // The case: rose gold, a striped bridge plate let into each flank.
  p.add(stations([[0.128, 0.064, 0.078, 0.021], [0.092, 0.078, 0.096, 0.022], [-0.15, 0.078, 0.096, 0.022], [-0.182, 0.07, 0.082, 0.02]], 0.016), { ...CASE, flat: true });
  yield;
  for (const sx of [-1, 1]) {
    p.add(chamferBox(0.004, 0.058, 0.19, 0.0016), { ...STEEL, at: [sx * 0.0395, 0.022, -0.03], flat: true });
    if (hi) for (const z of [0.054, -0.114]) for (const y of [0.0, 0.044]) p.add(boltGeo(0.0036, sx > 0 ? 'x' : '-x'), { ...BLUE, at: [sx * 0.0415, y, z] });
    jewel([sx * 0.0415, 0.03, 0.02], 0.0052, 'x');
    jewel([sx * 0.0415, 0.016, -0.03], 0.0066, 'x');
    jewel([sx * 0.0415, 0.03, -0.08], 0.0052, 'x');
    yield;
  }
  p.add(chamferBox(0.058, 0.004, 0.21, 0.0016), { ...STEEL, at: [0, 0.0705, -0.04], flat: true });
  if (hi) for (const z of [0.052, -0.02]) for (const sx of [-1, 1]) p.add(boltGeo(0.0034, 'y'), { ...BLUE, at: [sx * 0.0225, 0.0722, z] });
  jewel([0, 0.0722, 0.004], 0.0062, 'y');
  addGrip(p, { grip: { ...HIDE }, guard: CASE, hi });
  yield;

  // The dial, tipped back at the shooter; its hand and its marks are drawn.
  const at: V3 = [0, DIAL.y, DIAL.z];
  const rot: V3 = [DIAL.tilt, 0, 0];
  const r = DIAL.r;
  p.add(lathe([[0, -0.024], [r * 0.7, -0.0235], [r * 0.97, -0.016], [r + 0.004, -0.006], [r + 0.0052, 0.002], [r + 0.0036, 0.0068], [r + 0.0004, 0.007], [r - 0.0008, 0]], S), { ...CASE, at, rot });
  p.add(new THREE.CircleGeometry(r, S), { col: 0xf3eee2, rough: 0.3, metal: 0, zone: Z.DIAL, glow: lod === 'far' ? 0 : 1, at, rot });
  // Crown and bow on top of it, as on a pocket watch.
  p.add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.0078, hi ? 14 : 6), { ...CASE, at: [0, DIAL.y + 0.0375, DIAL.z - 0.0235], rot, flat: true });
  if (hi) p.add(new THREE.TorusGeometry(0.0082, 0.0014, 6, 20), { ...CASE, at: [0, DIAL.y + 0.0425, DIAL.z - 0.0265], rot });
  yield;

  // The balance: it swings under its own cock, over the case.
  const flat = Math.PI / 2;
  p.add(new THREE.CylinderGeometry(BAL.r + 0.0035, BAL.r + 0.0045, 0.004, S), { col: 0x3a4052, rough: 0.3, metal: 0.8, zone: Z.PLATE, at: [0, 0.0735, BAL.z] });
  const wheel: PartOpts = { pal: PAL.METAL_LT, rough: 0.18, metal: 1, zone: Z.BALANCE };
  p.add(new THREE.TorusGeometry(BAL.r - 0.0025, 0.0018, hi ? 6 : 3, S).rotateX(flat), { ...wheel, at: [0, BAL.y, BAL.z] });
  p.add(chamferBox((BAL.r - 0.003) * 2, 0.0018, 0.003, 0.0006), { ...wheel, at: [0, BAL.y, BAL.z] });
  if (hi) {
    p.add(chamferBox(0.003, 0.0018, (BAL.r - 0.003) * 2, 0.0006), { ...wheel, at: [0, BAL.y, BAL.z] });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      p.add(new THREE.CylinderGeometry(0.0014, 0.0014, 0.003, 6).rotateZ(flat).rotateY(-a), { ...wheel, at: [Math.cos(a) * BAL.r, BAL.y, BAL.z + Math.sin(a) * BAL.r] });
    }
    yield;
    const spring: V3[] = [];
    for (let i = 0; i <= 44; i++) spring.push([Math.cos(i * 0.52) * (0.003 + i * 0.00036), BAL.y + 0.002, BAL.z + Math.sin(i * 0.52) * (0.003 + i * 0.00036)]);
    p.add(tube(spring, 0.00042, 76, 3), BLUE);
  }
  yield;
  const cock = cockGeo([0.024, BAL.z + 0.043], [0, BAL.z], hi ? 14 : 6);
  p.add(cock, { ...STEEL, at: [0, BAL.y + 0.0045, 0], flat: true });
  p.add(new THREE.CylinderGeometry(0.0052, 0.0058, 0.016, hi ? 12 : 6), { ...STEEL, at: [0.024, BAL.y - 0.0035, BAL.z + 0.043] });
  if (hi) p.add(boltGeo(0.0038, 'y'), { ...BLUE, at: [0.024, BAL.y + 0.0087, BAL.z + 0.043] });
  jewel([0, BAL.y + 0.0085, BAL.z], 0.0042, 'y');
  yield;

  // Under the train: the plate, and the barrel it is screwed to.
  p.add(plateGeo(hi ? 64 : 18), { col: 0x3a4052, rough: 0.3, metal: 0.8, zone: Z.PLATE, at: [0, PLATE_Y - 0.0033, 0], flat: true });
  yield;
  p.add(cylZ(0.0215, 0.0175, 0.54, hi ? 24 : 8), { ...STEEL, at: [0, BARREL_Y - 0.004, -0.44] });
  p.add(stations([[-0.17, 0.046, 0.026, -0.022], [-0.66, 0.026, 0.016, -0.002], [-0.7, 0.014, 0.01, 0.004]], 0.006), { ...CASE, flat: true });
  p.add(stations([[-0.19, 0.056, 0.04, -0.052], [-0.32, 0.05, 0.036, -0.054]], 0.01), HIDE);
  for (const z of [-0.186, -0.324]) p.add(stations([[z + 0.004, 0.058, 0.043, -0.052], [z - 0.004, 0.058, 0.043, -0.052]], 0.011), { ...CASE, flat: true });
  yield;

  // The wheels, each with a pinion on it, under cocks from alternate sides.
  for (let i = 0; i < WHEELS.length; i++) {
    const w = WHEELS[i];
    const zone = i % 2 ? Z.WHEEL_B : Z.WHEEL_A;
    p.add(wheelGeo(w.n, w.r, lod), { col: i % 2 ? 0xffd48a : 0xe8a040, rough: 0.3, metal: 0.82, zone, at: [0, WHEEL_Y, w.z], flat: true });
    yield;
    if (hi) {
      p.add(wheelGeo(9, 0.0098, 'low'), { col: 0xdfe4ea, rough: 0.2, metal: 0.8, zone, at: [0, WHEEL_Y + 0.0052, w.z], flat: true });
      p.add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0075, 8), { col: 0xdfe4ea, rough: 0.16, metal: 1, at: [0, WHEEL_Y + 0.0045, w.z] });
    }
    if (i % 2) {
      jewel([0, WHEEL_Y + 0.0066, w.z], 0.0058, 'y');
      continue;
    }
    // Its foot stands in the notch behind the next wheel.
    const next = WHEELS[i + 1];
    const wide = Math.max(w.r, next?.r ?? 0);
    const side = i % 4 ? 1 : -1;
    const foot: [number, number] = next ? [side * Math.sqrt((wide + 0.0098) ** 2 - wide ** 2), w.z - w.r] : [side * 0.012, w.z - w.r - 0.014];
    p.add(cockGeo(foot, [0, w.z], hi ? 14 : 5), { ...STEEL, at: [0, WHEEL_Y + 0.0092, 0], flat: true });
    p.add(new THREE.CylinderGeometry(0.0046, 0.0046, 0.014, hi ? 10 : 5), { ...STEEL, at: [foot[0], WHEEL_Y + 0.0028, foot[1]] });
    if (hi) p.add(boltGeo(0.0036, 'y'), { ...BLUE, at: [foot[0], WHEEL_Y + 0.0134, foot[1]] });
    jewel([0, WHEEL_Y + 0.0133, w.z], 0.0056, 'y');
    yield;
  }

  // The gongs: two long wires down the flanks, and the hammers that strike them.
  for (const sx of [-1, 1]) {
    p.add(tube([[sx * 0.0445, 0.026, -0.17], [sx * 0.047, 0.027, -0.24], [sx * 0.0415, 0.028, -0.5], [sx * 0.029, 0.03, -0.66], [sx * 0.0215, 0.03, -0.712]], 0.0019, hi ? 26 : 6, hi ? 6 : 3), { ...BLUE, zone: Z.GONG, glow: 1 });
    p.add(chamferBox(0.011, 0.014, 0.014, 0.003), { ...CASE, at: [sx * 0.0225, 0.03, -0.712], flat: true });
    const head: PartOpts = { ...STEEL, zone: Z.HAMMER, flat: true };
    p.add(hull([[sx * (HAM.x - 0.006), 0.05, -0.16], [sx * (HAM.x + 0.004), 0.05, -0.16], [sx * (HAM.x - 0.005), 0.05, -0.176], [sx * (HAM.x + 0.003), 0.05, -0.176], [sx * (HAM.x - 0.003), 0.05, -0.206], [sx * (HAM.x + 0.009), 0.05, -0.206], [sx * (HAM.x + 0.001), 0.05, -0.222], [sx * (HAM.x + 0.008), 0.05, -0.218],
      [sx * (HAM.x - 0.006), 0.041, -0.16], [sx * (HAM.x + 0.004), 0.041, -0.16], [sx * (HAM.x - 0.003), 0.041, -0.206], [sx * (HAM.x + 0.009), 0.041, -0.206], [sx * (HAM.x + 0.001), 0.041, -0.222], [sx * (HAM.x + 0.008), 0.041, -0.218]]), head);
    if (hi) p.add(boltGeo(0.0036, 'y'), { ...BLUE, at: [sx * HAM.x, 0.0502, HAM.z] });
    yield;
  }

  // The muzzle: a winding crown, fluted, with the bore through it.
  p.add(lathe([[0.0175, -0.694], [0.0245, -0.7], [0.0245, -0.72], [0.0175, -0.726]], S), { ...CASE, at: [0, BARREL_Y, 0] });
  p.add(cylZ(0.0172, 0.0162, 0.16, hi ? 24 : 8), { ...STEEL, at: [0, BARREL_Y, -0.79] });
  if (hi) p.add(helix(0.0178, 0.0013, -0.738, -0.842, 6, 5, 18), { ...BLUE, at: [0, BARREL_Y, 0] });
  yield;
  const crown = new THREE.Shape();
  const flutes = hi ? 22 : 10;
  for (let i = 0; i < flutes * 2; i++) {
    const a = (i / (flutes * 2)) * Math.PI * 2;
    const q = i % 2 ? 0.0222 : 0.0258;
    if (i) crown.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else crown.moveTo(q, 0);
  }
  crown.closePath();
  crown.holes.push(new THREE.Path().absarc(0, 0, 0.0118, 0, Math.PI * 2, true));
  p.add(new THREE.ExtrudeGeometry(crown, { depth: 0.03, bevelEnabled: true, bevelSize: 0.0018, bevelThickness: 0.0028, bevelSegments: 1, curveSegments: hi ? 14 : 6 }), { ...CASE, at: [0, BARREL_Y, -0.8955], flat: true });
  p.add(lathe([[0.0165, -0.846], [0.0225, -0.85], [0.0225, -0.858], [0.0165, -0.862]], S), { ...CASE, at: [0, BARREL_Y, 0] });
  p.add(torusZ(0.0145, 0.0018, 6, S), { ...RUBY, zone: Z.RING, at: [0, BARREL_Y, -0.8975] });
  p.add(new THREE.CircleGeometry(0.0122, S).rotateY(Math.PI), { col: 0x08080a, rough: 0.8, metal: 0, at: [0, BARREL_Y, -0.88] });
  yield;

  // The stock is the strap: stitched hide between rose gold lugs, and its buckle.
  p.add(stations([[0.112, 0.056, 0.07, 0.016], [0.15, 0.044, 0.058, 0.013]], 0.012), { ...CASE, flat: true });
  p.add(stations([[0.146, 0.036, 0.05, 0.012], [0.22, 0.034, 0.05, 0.008], [0.3, 0.036, 0.072, -0.004]], 0.014), HIDE);
  p.add(stations([[0.3, 0.036, 0.072, -0.004], [0.42, 0.042, 0.146, -0.022]], 0.014), HIDE);
  yield;
  p.add(stations([[0.415, 0.044, 0.16, -0.022], [0.446, 0.04, 0.146, -0.025]], 0.01), { ...CASE, flat: true });
  for (const sx of [-1, 1]) {
    const x = (z: number) => sx * (0.0178 + 0.003 * THREE.MathUtils.clamp((z - 0.3) / 0.12, 0, 1));
    if (hi) {
      // Saddle stitches along both edges.
      for (let i = 0; i < 17; i++) {
        const z = 0.164 + i * 0.0148;
        const k = THREE.MathUtils.clamp((z - 0.3) / 0.12, 0, 1);
        const j = THREE.MathUtils.clamp((z - 0.22) / 0.08, 0, 1);
        const mid = z < 0.3 ? 0.008 - 0.012 * j : -0.004 - 0.018 * k;
        const half = 0.0115 + 0.011 * j + 0.037 * k;
        const lean = z < 0.3 ? 0.14 : 0.3;
        p.add(new THREE.BoxGeometry(0.0016, 0.0018, 0.0088), { col: 0xf0e2c0, rough: 0.8, metal: 0, at: [x(z), mid + half - 0.004, z], rot: [z < 0.3 ? 0.0 : -lean * 0.5, 0, 0] });
        p.add(new THREE.BoxGeometry(0.0016, 0.0018, 0.0088), { col: 0xf0e2c0, rough: 0.8, metal: 0, at: [x(z), mid - half + 0.004, z], rot: [lean, 0, 0] });
      }
      yield;
    }
  }
  return { geo: yield* p.merge(`repeater-${lod}`), mount: { position: [-0.042, 0.02, -0.055], rotationY: 0, scale: 1 } };
}
const bodyOf = modelBody('repeater', buildBody);

const pick = (zones: 0 | 1, f: (w: (typeof WHEELS)[number]) => string) => {
  const list = WHEELS.filter((_, i) => i % 2 === zones);
  return list.map((w, i) => (i < list.length - 1 ? `z > ${((w.z + list[i + 1].z) / 2).toFixed(4)} ? ${f(w)} : ` : f(w))).join('');
};
const WORKS = /* glsl */ `
  float rpFill() { return clamp((uCharge - 0.05) / 0.93, 0.0, 1.0); }
  // How far the train has run, in teeth: a tick at a time, and once through the reload.
  float rpTeeth() {
    float t = uTime * mix(4.0, 1.0, uCalm);
    float beat = floor(t) + smoothstep(0.0, 0.24, fract(t));
    float run = max(smoothstep(0.0, 1.0, rpFill()), 1.0 - smoothstep(0.0, 0.2, uShot));
    return mod(beat, 15.0 * 11.0 * 13.0 * 3.0) + 16.0 * run;
  }
  vec2 rpWheel(int zone, float z) { // where its axle is, and how many teeth it has
    return zone == ${Z.WHEEL_A} ? vec2(${pick(0, (w) => w.z.toFixed(4))}, ${pick(0, (w) => w.n.toFixed(1))}) : vec2(${pick(1, (w) => w.z.toFixed(4))}, ${pick(1, (w) => w.n.toFixed(1))});
  }
  float rpBalance() { return 2.2 * sin(uTime * mix(12.566, 3.1416, uCalm)); }
`;
const VERT = /* glsl */ `
  if (vZone == ${Z.WHEEL_A} || vZone == ${Z.WHEEL_B}) {
    vec2 w = rpWheel(vZone, position.z);
    cgPivot = vec3(0.0, 0.0, w.x);
    cgR = cgRotY((vZone == ${Z.WHEEL_A} ? 1.0 : -1.0) * rpTeeth() * 6.283185 / w.y);
  } else if (vZone == ${Z.BALANCE}) {
    cgPivot = vec3(0.0, 0.0, ${BAL.z.toFixed(4)});
    cgR = cgRotY(rpBalance());
  } else if (vZone == ${Z.HAMMER}) {
    // Drawn back while it charges, and down on the wire with the shot.
    float s = sign(position.x);
    cgPivot = vec3(s * ${HAM.x.toFixed(4)}, 0.0, ${HAM.z.toFixed(4)});
    float cocked = smoothstep(0.75, 1.0, rpFill()) * (1.0 - step(uShot, 0.06));
    cgR = cgRotY(-s * (0.2 * cocked - 0.05 * exp(-uShot * 20.0)));
  } else if (vZone == ${Z.GONG}) {
    float along = clamp((-0.18 - position.z) / 0.53, 0.0, 1.0);
    cgOff.y = 0.0022 * sin(along * 9.42478) * sin(uShot * 190.0) * exp(-uShot * 3.6) * step(uShot, 2.0) * (1.0 - uCalm);
  }
`;

const FRAG = /* glsl */ `
  float fill = rpFill();
  if (zone == ${Z.WHEEL_A} || zone == ${Z.WHEEL_B}) {
    // Turned brass: fine circles round the axle, light fanning over them.
    vec2 w = rpWheel(zone, vOP.z);
    vec2 q = vec2(vOP.x, vOP.z - w.x);
    float l = length(q);
    float fan = 0.5 + 0.5 * cos(atan(q.x, q.y) * 2.0 + rpTeeth() * 6.283185 / w.y * 2.0 + 0.8);
    diffuseColor.rgb *= 0.8 + 0.1 * sin(l * 2600.0) + 0.5 * fan * fan;
    roughnessFactor = 0.32 + 0.08 * sin(l * 2600.0);
    glow += diffuseColor.rgb * (0.05 + 0.13 * fan);
  } else if (zone == ${Z.PLATE}) {
    // Perlage: rows of little spun circles, each over the last.
    vec2 q = vOP.xz * 118.0;
    float a = 0.0, best = 9.0;
    for (int i = 0; i < 2; i++) {
      vec2 g = vec2(q.x + 0.5 * mod(floor(q.y) - float(i), 2.0), q.y + float(i));
      vec2 f = vec2(fract(g.x) - 0.5, fract(q.y) - 0.5 + float(i));
      float d = length(f);
      if (d < 0.78 && d < best) { best = d; a = atan(f.x, f.y); }
    }
    float spun = 0.5 + 0.5 * cos(a * 2.0 + 0.9);
    diffuseColor.rgb *= 0.42 + 0.5 * spun + 0.08 * sin(best * 60.0);
    roughnessFactor = 0.3;
    glow += vec3(0.02, 0.03, 0.06) * spun;
  } else if (zone == ${Z.STRIPE}) {
    // Geneva stripes on the flat of it, a bright bevel round the edge.
    float across = abs(vON.x) > 0.7 ? (vOP.z + vOP.y * 0.7) : (vOP.z + vOP.x * 0.8);
    float band = fract(across * 58.0);
    float flatOn = step(0.9, max(abs(vON.x), abs(vON.y)));
    diffuseColor.rgb *= mix(1.0, 0.5 + 0.72 * band * band, flatOn);
    roughnessFactor = mix(0.16, 0.34, flatOn);
    glow += diffuseColor.rgb * 0.05;
  } else if (zone == ${Z.BLUE}) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.06, 0.52), fres * 0.7);
    glow += vec3(0.02, 0.06, 0.32) * (0.12 + 0.5 * fres);
  } else if (zone == ${Z.GONG}) {
    // The note runs up the wire.
    float along = clamp((-0.18 - vOP.z) / 0.53, 0.0, 1.0);
    float note = exp(-pow((along - uShot * 4.0) / 0.14, 2.0)) * step(uShot, 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.06, 0.52), fres * 0.7);
    glow += vec3(0.02, 0.06, 0.32) * (0.12 + 0.5 * fres) + mix(uA, uB, 0.5) * (2.4 * note + 0.22 * uStreak);
  } else if (zone == ${Z.RUBY}) {
    // One after another towards the muzzle, as the gun fills.
    float along = clamp((-0.18 - vOP.z) / 0.5, 0.0, 1.0);
    float lit = vOP.z > -0.18 ? smoothstep(0.0, 0.2, fill) : smoothstep(along * 0.86, along * 0.86 + 0.08, fill);
    float core = pow(clamp(vON.y * 0.5 + 0.5, 0.0, 1.0), 2.0);
    glow += uA * (0.08 + (0.42 + 0.35 * core + 0.35 * uStreak) * lit + 1.5 * uFire) + vec3(1.0, 0.5, 0.55) * 0.16 * lit * fres;
  } else if (zone == ${Z.CASE}) {
    float n = cgNoise(vOP * 46.0);
    diffuseColor.rgb *= 0.92 + 0.12 * n;
    roughnessFactor = 0.24 + 0.1 * n;
    glow += diffuseColor.rgb * 0.035;
  } else if (zone == ${Z.LEATHER}) {
    // Alligator: soft plates of no two sizes, deep creases between them.
    vec2 q = vec2(vOP.z, abs(vON.x) > 0.6 ? vOP.y : vOP.x + 0.05) * vec2(44.0, 50.0);
    q += 0.3 * (vec2(cgNoise(vec3(q * 0.9, 1.0)), cgNoise(vec3(q * 0.9, 7.0))) - 0.5);
    float d1 = 9.0, d2 = 9.0, tone = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = floor(q) + vec2(float(i), float(j));
      vec2 at = c + 0.5 + 0.32 * (vec2(cgNoise(vec3(c * 5.3, 3.0)), cgNoise(vec3(c * 5.3, 11.0))) * 2.0 - 1.0) + vec2(0.5 * mod(c.y, 2.0), 0.0);
      float d = length((q - at) * vec2(0.82, 1.0));
      if (d < d1) { d2 = d1; d1 = d; tone = cgNoise(vec3(c * 3.7, 5.0)); } else if (d < d2) d2 = d;
    }
    float plump = smoothstep(0.0, 0.3, d2 - d1);
    float grain = cgNoise(vOP * 520.0);
    diffuseColor.rgb *= (0.8 + 0.35 * tone) * mix(0.3, 1.12, plump) * (0.92 + 0.16 * grain);
    roughnessFactor = mix(0.75, 0.34, plump) + 0.1 * grain;
  } else if (zone == ${Z.DIAL}) {
    // Enamel round the outside; inside, the works behind the hand.
    vec2 q = vec2(vOP.x, (vOP.y - ${DIAL.y.toFixed(4)}) / ${Math.cos(DIAL.tilt).toFixed(4)}) / ${DIAL.r.toFixed(4)};
    float l = length(q);
    float a = atan(q.x, q.y); // from twelve, clockwise
    float px = fwidth(l) + 0.004;
    vec3 enamel = vec3(0.86, 0.83, 0.74);
    vec3 ink = vec3(0.012, 0.016, 0.05);
    vec3 col = enamel;
    float h = a / 6.283185 * 12.0;
    float hour = abs(fract(h + 0.5) - 0.5) * 0.5236 * l; // distance to the nearest hour's line
    float id = mod(floor(h + 0.5) + 12.0, 12.0);
    float main = step(mod(id, 3.0), 0.5);
    float band = smoothstep(0.62 - px, 0.62, l) * (1.0 - smoothstep(0.84, 0.84 + px, l));
    float bars = main > 0.5 ? abs(hour - 0.032) : hour;
    col = mix(col, ink, band * (1.0 - smoothstep(0.018, 0.018 + px, bars)));
    float m = abs(fract(a / 6.283185 * 60.0 + 0.5) - 0.5) * 0.10472 * l;
    col = mix(col, ink, step(0.9, l) * step(l, 0.95) * (1.0 - smoothstep(0.006, 0.006 + px, m)));
    if (l < 0.58) {
      // The open middle: one big wheel turning over the plate.
      float turn = rpTeeth() * 0.21;
      float t = a + turn;
      float tooth = 0.44 + 0.022 * smoothstep(-0.3, 0.3, sin(t * 26.0));
      float rim = step(l, tooth) * step(0.36, l);
      float spoke = step(l, 0.4) * step(abs(sin(t * 2.5)) * l, 0.045);
      float hub = step(l, 0.13);
      float fan = 0.5 + 0.5 * cos(a * 2.0 - 0.7);
      vec3 floorC = vec3(0.045, 0.05, 0.065) * (0.7 + 0.8 * step(0.5, fract((q.x + q.y) * 5.0)));
      col = mix(floorC, vec3(0.78, 0.48, 0.17) * (0.45 + 0.75 * fan), max(rim, max(spoke, hub)));
    }
    col = mix(col, vec3(0.72, 0.42, 0.28), step(0.575, l) * step(l, 0.61) + step(0.965, l));
    // The hand: once round for a shot. Blued, with a moon near its tip.
    float ha = 6.283185 * max(smoothstep(0.0, 1.0, fill), 1.0 - smoothstep(0.0, 0.14, uShot));
    vec2 e = mat2(cos(ha), sin(ha), -sin(ha), cos(ha)) * q;
    float hand = step(abs(e.x), mix(0.036, 0.012, clamp(e.y / 0.86, 0.0, 1.0))) * step(-0.2, e.y) * step(e.y, 0.88);
    float moon = length(e - vec2(0.0, 0.54));
    hand = max(hand * step(0.055, moon), step(moon, 0.098) * step(0.055, moon));
    hand = max(hand, step(l, 0.075));
    vec3 blued = vec3(0.03, 0.07, 0.42);
    col = mix(col, blued, hand);
    if (l < 0.036) col = uA * 0.8;
    diffuseColor.rgb = col;
    roughnessFactor = 0.24;
    glow += col * (0.05 + 0.12 * smoothstep(0.96, 1.0, fill)) + blued * hand * 0.35;
  } else if (zone == ${Z.RING}) {
    glow += uA * gmask * (0.05 + 0.75 * smoothstep(0.92, 1.0, fill) + 0.4 * uStreak + 4.0 * uFire);
  }
`;

// A shine off the crown when the last ruby is lit.
const SHINE = /* glsl */ `
  float full = smoothstep(0.96, 1.0, uCharge);
  float r = length(vQ);
  float star = exp(-abs(vQ.x) * 26.0) * exp(-abs(vQ.y) * 3.4) + exp(-abs(vQ.y) * 26.0) * exp(-abs(vQ.x) * 3.4);
  col = mix(uA, uB, 0.6);
  a = (0.1 * full * (0.8 + 0.2 * sin(uTime * 1.7)) * star + 1.2 * uFire * uFire * (star + exp(-r * 6.0))) * smoothstep(1.0, 0.6, r);
`;

export const buildRepeater: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('repeater', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'repeater', vert: VERT, vertPars: WORKS, frag: FRAG, fragPars: WORKS }));
  if (lod === 'high') rig.add(billboard(rig.drive, { key: 'repeater-shine', at: [0, BARREL_Y, -0.903], size: 0.11, frag: SHINE }));
  return rig.instance();
};
