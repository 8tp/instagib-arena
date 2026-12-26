import * as THREE from 'three';
import type { CustomGunBuild } from './types';
import {
  BARREL_Y, GunRig, PAL, Parts, addGrip, chamferBox, cylZ, hull, lathe, modelBody, motes, stations, surfaceMaterial, torusZ,
  type GunBody, type Lod, type PartOpts, type V3,
} from './kit';

// ─────────────────────────────────────────────────────────────────────────
// ROSE WINDOW (earned: a perfect match) — a small cathedral of leaded glass. Lancet
// windows run down a six-sided barrel, a lattice roof covers the works, and the rose
// itself faces the shooter: its petals light one after the other, so the reload is read
// off it. The shot puts every light out; they come back from the rose to the muzzle.
// The glass is drawn in the shader: real panes, each its own piece, with lead between.
// Draws: body · dust in the light = 2 (third person: 1).
// ─────────────────────────────────────────────────────────────────────────

const Z = { BARREL: 1, ROOF: 2, WALL: 3, ROSE: 4, STOCK: 5, RING: 6, GILT: 7, IRON: 8 } as const;
const R = 0.04; // the barrel, corner to corner
const B0 = -0.236;
const BAY = 0.14;
const BAYS = 4;
const LONG = 2.05; // the barrel's windows are drawn out: the shooter sees them foreshortened
const ROOF = { eave: 0.047, ridge: 0.09, half: 0.041, z0: 0.1, z1: -0.216 } as const;
const ROSE = { y: 0.052, z: 0.124, r: 0.047, tilt: -0.42 } as const;

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 32 : 12;
  const p = new Parts();
  const IRON: PartOpts = { pal: PAL.METAL, rough: 0.55, metal: 0.65, zone: Z.IRON };
  const GILT: PartOpts = { pal: PAL.METAL_LT, rough: 0.3, metal: 1, zone: Z.GILT };
  const OAK: PartOpts = { col: 0x4a2c1a, rough: 0.7, metal: 0 };
  const glass = (zone: number, col: number): PartOpts => ({ col, rough: 0.16, metal: 0, zone, glow: lod === 'far' ? 0.35 : 1 });

  // The nave: glass walls, an iron sill and eaves, and buttresses between the windows.
  p.add(chamferBox(0.07, 0.066, 0.31, 0.002), { ...glass(Z.WALL, 0x2446c8), at: [0, 0.012, -0.058], flat: true });
  p.add(stations([[0.112, 0.082, 0.014, -0.026], [-0.222, 0.082, 0.014, -0.026]], 0.004), { ...IRON, flat: true });
  for (const sx of [-1, 1]) p.add(chamferBox(0.008, 0.009, 0.324, 0.0025), { ...IRON, at: [sx * ROOF.half, ROOF.eave, -0.058], flat: true });
  yield;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = 0.094 - i * 0.076;
      p.add(hull([[sx * 0.034, 0.05, z - 0.005], [sx * 0.034, 0.05, z + 0.005], [sx * 0.039, 0.044, z - 0.004], [sx * 0.039, 0.044, z + 0.004],
        [sx * 0.034, -0.022, z - 0.005], [sx * 0.034, -0.022, z + 0.005], [sx * 0.044, -0.022, z - 0.005], [sx * 0.044, -0.022, z + 0.005]]), { ...IRON, flat: true });
    }
    yield;
  }
  // The roof: two slopes of lattice and a gilt ridge.
  for (const sx of [-1, 1]) {
    const { eave, ridge, half, z0, z1 } = ROOF;
    p.add(hull([[sx * half, eave, z0], [sx * half, eave, z1], [0, ridge, z0], [0, ridge, z1], [sx * (half - 0.004), eave - 0.003, z0], [sx * (half - 0.004), eave - 0.003, z1], [0, ridge - 0.006, z0], [0, ridge - 0.006, z1]]),
      { ...glass(Z.ROOF, 0x5a2fb0), flat: true });
  }
  p.add(chamferBox(0.007, 0.007, 0.326, 0.002), { ...GILT, at: [0, ROOF.ridge, -0.058], rot: [0, 0, Math.PI / 4], flat: true });
  yield;
  for (const z of [ROOF.z1 - 0.004, ROOF.z0 + 0.004]) {
    p.add(hull([[-0.043, 0.044, z - 0.004], [0.043, 0.044, z - 0.004], [0, 0.096, z - 0.004], [-0.043, 0.044, z + 0.004], [0.043, 0.044, z + 0.004], [0, 0.096, z + 0.004], [-0.04, -0.02, z - 0.004], [0.04, -0.02, z - 0.004], [-0.04, -0.02, z + 0.004], [0.04, -0.02, z + 0.004]]), { ...IRON, flat: true });
  }
  if (hi) for (let i = 0; i < 5; i++) p.add(new THREE.OctahedronGeometry(0.0052, 0), { ...GILT, at: [0, ROOF.ridge + 0.006, 0.094 - i * 0.076], scale: [0.8, 1.25, 0.8], flat: true });
  yield;

  // The rose, tipped back at the shooter in a moulded iron frame.
  const at: V3 = [0, ROSE.y, ROSE.z];
  const rot: V3 = [ROSE.tilt, 0, 0];
  p.add(lathe([[0, -0.018], [ROSE.r - 0.004, -0.018], [ROSE.r + 0.004, -0.008], [ROSE.r + 0.0065, 0.001], [ROSE.r + 0.004, 0.0055], [ROSE.r + 0.0005, 0.005], [ROSE.r - 0.001, 0]], hi ? 40 : 14), { ...IRON, at, rot });
  p.add(new THREE.CircleGeometry(ROSE.r, hi ? 40 : 14), { ...glass(Z.ROSE, 0xd0202c), at, rot });
  if (hi) p.add(torusZ(ROSE.r + 0.0045, 0.0016, 6, 40), { ...GILT, at: [0, ROSE.y + 0.0024, ROSE.z + 0.0052], rot });
  yield;
  addGrip(p, { grip: OAK, guard: IRON, hi });
  yield;

  // The barrel: six facets of glass between iron ribs, a band at every bay.
  const cols = [0xc81a2a, 0x1f4fe0, 0xe09a1c, 0x1f9a4c];
  if (lod === 'far') for (let i = 0; i < BAYS; i++) p.add(lathe([[R, B0 - (i + 1) * BAY], [R, B0 - i * BAY]], 6), { ...glass(Z.BARREL, cols[i]), at: [0, BARREL_Y, 0], flat: true });
  else p.add(lathe([[R, B0 - BAYS * BAY], [R, B0]], 6), { ...glass(Z.BARREL, 0xffffff), at: [0, BARREL_Y, 0], flat: true });
  yield;
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + (i / 6) * Math.PI * 2;
    p.add(cylZ(0.0034, 0.0034, BAYS * BAY, hi ? 6 : 4), { ...IRON, at: [Math.cos(a) * R, BARREL_Y + Math.sin(a) * R, B0 - (BAYS * BAY) / 2] });
  }
  yield;
  for (let i = 0; i <= BAYS; i++) {
    const z = B0 - i * BAY;
    const end = i === 0 || i === BAYS;
    p.add(lathe([[R - 0.004, z - 0.006], [R + 0.004, z - 0.006], [R + (end ? 0.0085 : 0.0055), z - 0.002], [R + (end ? 0.0085 : 0.0055), z + 0.002], [R + 0.004, z + 0.006], [R - 0.004, z + 0.006]], 6), { ...(end ? GILT : IRON), at: [0, BARREL_Y, 0], flat: true });
    if (hi) for (const k of [0, 1, 5]) {
      const a = Math.PI / 2 + (k / 6) * Math.PI * 2;
      p.add(new THREE.OctahedronGeometry(0.0046, 0), { ...GILT, at: [Math.cos(a) * (R + 0.006), BARREL_Y + Math.sin(a) * (R + 0.006), z], flat: true });
    }
    yield;
  }
  // The keel under it, and an oak fore-end for the hand.
  p.add(stations([[-0.2, 0.046, 0.026, -0.03], [-0.34, 0.046, 0.026, -0.03], [-0.78, 0.02, 0.018, -0.014]], 0.006), { ...IRON, flat: true });
  p.add(stations([[-0.19, 0.056, 0.04, -0.052], [-0.32, 0.05, 0.036, -0.054]], 0.01), OAK);
  yield;

  // The muzzle: a crown of iron leaves round an amber light.
  p.add(lathe([[0.02, -0.876], [0.036, -0.876], [0.043, -0.858], [0.041, -0.812], [0.034, -0.8]], S), { ...IRON, at: [0, BARREL_Y, 0] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const q = (r: number, w: number, z: number): V3 => [c * r - s * w, BARREL_Y + s * r + c * w, z];
    p.add(hull([q(0.036, 0.012, -0.846), q(0.036, -0.012, -0.846), q(0.043, 0.009, -0.852), q(0.043, -0.009, -0.852), q(0.045, 0.006, -0.876), q(0.045, -0.006, -0.876), q(0.038, 0, -0.9), q(0.034, 0.004, -0.88), q(0.034, -0.004, -0.88)]), { ...GILT, flat: true });
  }
  yield;
  p.add(torusZ(0.028, 0.0062, hi ? 8 : 5, S), { col: 0x3a2408, rough: 0.3, metal: 0, zone: Z.RING, glow: 1, at: [0, BARREL_Y, -0.879] });

  // The stock: a flying buttress with a window in it.
  p.add(chamferBox(0.012, 0.09, 0.262, 0.002), { ...glass(Z.STOCK, 0x1f4fe0), at: [0, -0.008, 0.292], rot: [0.04, 0, 0], flat: true });
  p.add(stations([[0.15, 0.03, 0.02, 0.046], [0.34, 0.026, 0.018, 0.05], [0.43, 0.03, 0.022, 0.047]], 0.005), { ...IRON, flat: true });
  p.add(stations([[0.13, 0.028, 0.024, -0.04], [0.43, 0.028, 0.022, -0.084]], 0.006), { ...IRON, flat: true });
  yield;
  for (const z of [0.158, 0.285, 0.41]) p.add(chamferBox(0.018, 0.108, 0.009, 0.002), { ...IRON, at: [0, -0.012, z], flat: true });
  p.add(stations([[0.415, 0.044, 0.16, -0.022], [0.446, 0.04, 0.146, -0.025]], 0.01), OAK);
  p.add(stations([[0.409, 0.046, 0.164, -0.022], [0.417, 0.046, 0.164, -0.022]], 0.008), { ...GILT, flat: true });
  return { geo: yield* p.merge(`rosewindow-${lod}`), mount: { position: [-0.046, 0.012, -0.06], rotationY: 0, scale: 1 } };
}
const bodyOf = modelBody('rosewindow', buildBody);

// Panes. Every pattern gives a piece number (its color and grain) and how far the
// nearest lead is, in half widths of its window.
const PANES = /* glsl */ `
  const vec3 rwBLUE = vec3(0.018, 0.085, 0.72);
  const vec3 rwRED = vec3(0.72, 0.012, 0.03);
  const vec3 rwGOLD = vec3(1.0, 0.44, 0.035);
  const vec3 rwGREEN = vec3(0.012, 0.36, 0.11);
  const vec3 rwPLUM = vec3(0.26, 0.03, 0.46);
  const vec3 rwPALE = vec3(0.86, 0.74, 0.46);
  const vec3 rwSKY = vec3(0.06, 0.42, 0.85);
  void rwLine(float d, inout float lead) { lead = min(lead, abs(d)); }
  // A medallion: a flower of four petals in a ring.
  vec3 rwRound(vec2 q, float r, vec3 petal, vec3 ground, inout float id, inout float lead) {
    float l = length(q);
    float a = atan(q.y, q.x) / 6.28318;
    rwLine(l - r * 0.3, lead);
    if (l < r * 0.3) { id += 1.0; return rwGOLD; }
    float k = fract(a * 4.0) - 0.5;
    vec2 c = vec2(cos((floor(a * 4.0) + 0.5) * 1.5708), sin((floor(a * 4.0) + 0.5) * 1.5708)) * r * 0.62;
    float pet = length(q - c) - r * 0.36;
    rwLine(pet, lead);
    if (pet < 0.0) { id += 2.0 + floor(a * 4.0 + 4.0); return petal; }
    rwLine((0.5 - abs(k)) * l * 1.5708, lead);
    id += 8.0 + floor(a * 4.0 + 4.5);
    return ground;
  }
  // A lancet window, 1 to each side and k long, its point towards +y. wall > 0: stone.
  vec3 rwLancet(vec2 q, float k, float n, out float id, out float lead, out float wall) {
    float s = k - 1.732;
    bool even = mod(n, 2.0) < 0.5;
    float d = q.y > s ? max(length(q - vec2(-1.0, s)), length(q - vec2(1.0, s))) - 2.0 : abs(q.x) - 1.0;
    wall = max(abs(q.x) - 1.0, max(-q.y, q.y - k));
    lead = min(abs(d), abs(wall)); id = n * 40.0;
    if (d > 0.0) { // the corners beside the point
      id += 38.0 + step(0.0, q.x);
      rwLine(q.y - s - 1.0, lead);
      return q.y - s < 1.0 ? rwPLUM : rwBLUE;
    }
    float rim = d + 0.21;
    rwLine(rim, lead);
    if (rim > 0.0) {
      float st = q.y * 1.5;
      rwLine((0.5 - abs(fract(st) - 0.5)) / 1.5, lead);
      id += floor(st) + (q.x > 0.0 ? 20.0 : 0.0);
      return mod(floor(st), 2.0) < 0.5 ? rwRED : rwPALE;
    }
    if (q.y > s - 0.3) {
      // The head: a trefoil of light over two leaves.
      vec2 e = q - vec2(0.0, s + 0.5);
      float c = length(e) - 0.3;
      rwLine(c, lead);
      if (c < 0.0) { id += 31.0; return rwGOLD; }
      rwLine(q.y - (s - 0.3), lead);
      rwLine(e.x, lead);
      float leaf = length(vec2(abs(e.x) - 0.36, e.y + 0.42)) - 0.27;
      rwLine(leaf, lead);
      id += (leaf < 0.0 ? 35.0 : 32.0) + step(0.0, e.x);
      return leaf < 0.0 ? rwGREEN : even ? rwBLUE : rwRED;
    }
    float pitch = 1.66;
    float row = floor((s - 0.3 - q.y) / pitch);
    vec2 m = vec2(q.x, s - 0.3 - q.y - (row + 0.5) * pitch);
    bool odd = mod(row + n, 2.0) < 0.5;
    id += 100.0 + row * 20.0;
    float ring = length(m) - 0.68;
    rwLine(ring, lead);
    if (ring < 0.0) return rwRound(m, 0.68, odd ? rwRED : rwGOLD, odd ? rwSKY : rwBLUE, id, lead);
    rwLine(m.x, lead);
    rwLine(m.y, lead);
    id += 15.0 + step(0.0, m.x) + 2.0 * step(0.0, m.y);
    return m.x * m.y > 0.0 ? (even ? rwBLUE : rwRED) : (even ? rwPLUM : rwBLUE);
  }
  // Diamond quarries with a colored one here and there.
  vec3 rwLattice(vec2 q, out float id, out float lead) {
    vec2 g = vec2(q.x + q.y, q.x - q.y);
    vec2 c = floor(g);
    vec2 f = fract(g);
    lead = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.7071;
    id = c.x * 7.0 + c.y * 13.0;
    float h = cgH1(id * 0.37 + 3.1);
    float ro = length(f - 0.5) - 0.24;
    if (mod(c.x + c.y, 4.0) < 0.5) {
      rwLine(ro * 0.7071, lead);
      if (ro < 0.0) { id += 0.5; return rwGOLD; }
      return rwRED;
    }
    return h < 0.42 ? rwBLUE : h < 0.66 ? rwSKY : h < 0.86 ? rwPLUM : rwGREEN;
  }
  // The rose: an eye, eight petals, eight lights between them and a ring of beads.
  vec3 rwRose(vec2 q, out float id, out float lead, out float order) {
    float l = length(q);
    float turn = fract(atan(q.x, q.y) / 6.28318); // from the top, clockwise
    float k = floor(turn * 8.0 + 0.5);
    float seg = mod(k, 8.0);
    float off = (turn * 8.0 - k) / 8.0 * 6.28318;
    vec2 e = vec2(sin(off) * l, cos(off) * l); // the petal, upright
    order = seg / 8.0;
    lead = 1.0; id = seg;
    rwLine(l - 0.17, lead);
    if (l < 0.17) { id = 90.0; order = 0.0; return rwGOLD; }
    // A petal opens outward and ends in a round.
    float w = mix(0.055, 0.2, smoothstep(0.17, 0.56, e.y));
    float pet = e.y < 0.56 ? abs(e.x) - w : length(e - vec2(0.0, 0.56)) - 0.2;
    rwLine(pet, lead);
    float bead = fract(turn * 16.0) - 0.5;
    float ba = bead / 16.0 * 6.28318;
    vec2 be = vec2(sin(ba) * l, cos(ba) * l - 0.885);
    if (l > 0.775) {
      float b = length(be) - 0.088;
      rwLine(l - 0.775, lead);
      rwLine(b, lead);
      id = 100.0 + floor(turn * 16.0);
      order = floor(turn * 16.0) / 16.0;
      if (b < 0.0) return mod(id, 2.0) < 0.5 ? rwPALE : rwGREEN;
      return rwBLUE * 0.7;
    }
    if (pet < 0.0) {
      float in1 = length(e - vec2(0.0, 0.56)) - 0.105;
      rwLine(in1, lead);
      id += 20.0;
      if (in1 < 0.0) { id += 20.0; return rwGOLD; }
      return mod(seg, 2.0) < 0.5 ? rwRED : rwSKY;
    }
    id = 60.0 + floor(turn * 8.0);
    order = floor(turn * 8.0) / 8.0;
    return mix(rwBLUE, rwPLUM, 0.3);
  }
`;

const FRAG = /* glsl */ `
  float flash = uFire * uFire * uFire;
  float fill = clamp((uCharge - 0.06) / 0.92, 0.0, 1.0);
  if (zone >= ${Z.BARREL} && zone <= ${Z.STOCK}) {
    float id = 0.0, lead = 1.0, wall = -1.0, order = 0.0, when = 0.0, px = 0.02;
    vec3 hue = vec3(0.0);
    if (zone == ${Z.BARREL}) {
      vec2 c = vOP.xy - vec2(0.0, ${BARREL_Y.toFixed(3)});
      float side = floor(atan(c.y, c.x) / 1.047198 + 0.5);
      float na = side * 1.047198;
      px = ${(R / 2).toFixed(4)};
      float along = (${B0.toFixed(4)} - vOP.z) / ${BAY.toFixed(3)};
      float bay = clamp(floor(along), 0.0, ${(BAYS - 1).toFixed(1)});
      vec2 q = vec2(dot(c, vec2(-sin(na), cos(na))) / (px * 0.86), ((along - bay) * ${BAY.toFixed(3)} - 0.008) / (px * ${(0.86 * LONG).toFixed(3)}));
      hue = rwLancet(q, ${((BAY - 0.016) / ((R / 2) * 0.86 * LONG)).toFixed(3)}, bay + side, id, lead, wall);
      id += bay * 7.0 + side * 31.0;
      when = 0.3 + 0.62 * clamp(along / ${BAYS.toFixed(1)}, 0.0, 1.0);
      px *= 0.86;
    } else if (zone == ${Z.ROOF}) {
      float up = (vOP.y - ${ROOF.eave.toFixed(4)}) / ${(ROOF.ridge - ROOF.eave).toFixed(4)};
      hue = rwLattice(vec2(vOP.z / 0.034, up * 1.72 + 0.14), id, lead);
      id += sign(vOP.x) * 50.0;
      when = 0.06 + 0.24 * clamp((0.1 - vOP.z) / 0.316, 0.0, 1.0);
      px = 0.024;
    } else if (zone == ${Z.WALL}) {
      float along = (0.094 - vOP.z) / 0.076;
      float bay = floor(along);
      px = 0.0148;
      float half2 = (fract(along) - 0.5) * 0.076;
      float twin = step(0.0, half2);
      vec2 q = vec2((half2 - (twin - 0.5) * 0.0318) / px, (vOP.y + 0.018) / px);
      hue = rwLancet(q, 4.2, bay * 2.0 + twin, id, lead, wall);
      id += bay * 22.0 + twin * 11.0 + sign(vOP.x) * 60.0;
      when = 0.05 + 0.25 * along / 4.0;
    } else if (zone == ${Z.STOCK}) {
      hue = rwLattice(vec2(vOP.z / 0.042, vOP.y / 0.042 + vOP.z * 1.2), id, lead);
      when = 0.02;
      px = 0.03;
    } else {
      vec2 q = vec2(vOP.x, (vOP.y - ${ROSE.y.toFixed(4)}) / ${Math.cos(ROSE.tilt).toFixed(4)}) / ${ROSE.r.toFixed(4)};
      hue = rwRose(q, id, lead, order);
      when = 0.04 + 0.84 * order;
      px = ${ROSE.r.toFixed(4)};
    }
    float h = cgH1(id * 1.37 + 0.7);
    // Mouth-blown: streaks, seeds, and no two pieces quite alike.
    float grain = cgNoise(vOP * vec3(120.0, 120.0, 60.0) + h * 40.0);
    float streak = cgNoise(vec3(vOP.x * 60.0 + h * 9.0, vOP.y * 260.0, vOP.z * 40.0 + h * 17.0));
    float seed = smoothstep(0.86, 0.95, cgNoise(vOP * 560.0 + h * 11.0));
    float tone = 0.62 + 0.5 * h + 0.6 * (grain - 0.5) + 0.7 * (streak - 0.5) + 0.3 * seed;
    // One piece after the other comes on, not all of them like a lamp.
    float t0 = when + 0.07 * (h - 0.5);
    float on = smoothstep(t0, t0 + 0.07, fill + 0.02);
    // The sun behind it moves with the clouds, a little.
    float sun = 0.92 + 0.1 * sin(uTime * 0.5 + vOP.z * 5.0) * (1.0 - uCalm) + 0.16 * uStreak * sin(uPhase * 2.2 - vOP.z * 14.0);
    float aa = max(fwidth(lead), 1e-4);
    float cam = zone == ${Z.ROSE} ? 0.028 : 0.0011 / px;
    float isLead = 1.0 - smoothstep(cam - aa * 0.5, cam + aa * 0.9, lead);
    if (wall > 0.0) isLead = 1.0;
    // Panes are darkest along the lead, where the putty is.
    float body = 0.42 + 0.62 * smoothstep(cam, cam + 0.26, lead);
    vec3 pane = hue * tone;
    diffuseColor.rgb = mix(pane * 0.2 + 0.006, vec3(0.022, 0.023, 0.027), isLead);
    roughnessFactor = mix(0.12 + 0.12 * grain, 0.5, isLead);
    metalnessFactor = mix(0.0, 0.7, isLead);
    vec3 through = pane * body * sun * (0.92 * on + 0.35 * uStreak * on);
    through += (pane * 1.4 + vec3(0.5, 0.42, 0.3)) * flash * 1.2;
    glow += through * (1.0 - isLead) * gmask;
    glow += hue * isLead * 0.02 * on;
    // The lead is round: a dull line of light along its middle.
    diffuseColor.rgb += isLead * step(wall, 0.0) * 0.07 * (1.0 - smoothstep(0.0, cam * 0.45, lead));
  } else if (zone == ${Z.RING}) {
    glow += mix(uA, uB, 0.15) * gmask * (0.03 + 0.36 * smoothstep(0.9, 1.0, fill) + 0.3 * uStreak + 4.0 * uFire);
  } else if (zone == ${Z.IRON}) {
    // Forged: dull and a little uneven.
    float n = cgNoise(vOP * 210.0);
    diffuseColor.rgb *= 0.8 + 0.4 * n;
    roughnessFactor = clamp(roughnessFactor + 0.2 * (n - 0.5), 0.3, 0.9);
  } else if (zone == ${Z.GILT}) {
    float n = cgNoise(vOP * 140.0);
    diffuseColor.rgb *= 0.82 + 0.3 * n;
    roughnessFactor = 0.24 + 0.2 * n;
  }
`;

// Dust that hangs in the colored light over the roof and the barrel.
const DUST = /* glsl */ `
  float t = fract(seed.x + uTime * (0.018 + 0.02 * seed.y));
  float z = mix(0.08, -0.78, seed.z);
  float up = 0.02 + 0.055 * t;
  p = vec3((seed.y - 0.5) * 0.1 + 0.012 * sin(uTime * 0.6 + seed.x * 40.0), (z > -0.2 ? 0.085 : 0.066) + up * 0.6, z);
  size = 0.0022 + 0.0026 * seed.x;
  float k = floor(seed.w * 48.0);
  float c = mod(k, 4.0);
  col = (c < 0.5 ? vec3(1.0, 0.16, 0.14) : c < 1.5 ? vec3(0.22, 0.42, 1.0) : c < 2.5 ? vec3(1.0, 0.66, 0.2) : vec3(0.6, 0.35, 1.0)) * (1.0 + 1.2 * uStreak);
  float lit = smoothstep(0.0, 0.3, clamp((uCharge - 0.06) / 0.92, 0.0, 1.0) - 0.8 * seed.z * 0.9);
  a = lit * sin(t * 3.14159) * (0.45 + 0.35 * sin(uTime * 1.7 + seed.y * 50.0));
`;

export const buildRoseWindow: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('rosewindow', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'rosewindow', frag: FRAG, fragPars: PANES }));
  if (lod === 'high') rig.add(motes(rig.drive, { key: 'rosewindow', count: 48, motion: DUST }));
  return rig.instance();
};
