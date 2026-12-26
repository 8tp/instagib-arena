import * as THREE from 'three';
import type { CustomGunBuild } from './types';
import {
  BARREL_Y, GunRig, PAL, Parts, addGrip, cached, chamferBox, cylZ, extrude, fxMesh, hull, lathe, modelBody, motes, stations, surfaceMaterial,
  torusZ, tube, type GunBody, type Lod, type PartOpts, type V3,
} from './kit';

// ─────────────────────────────────────────────────────────────────────────
// SHIP IN A BOTTLE (earned: a win on every map) — a three-master under way in a green
// glass bottle, on a varnished stand with brass fittings. The shot fires a broadside
// and throws the ship back to the lighthouse; it sails to the neck again while the gun
// recharges and leaves a lit wake, so how far it has come is how far the gun is. On a
// streak the sea gets up.
// Draws: body · glass · gun smoke = 3 (another player's: 1).
// ─────────────────────────────────────────────────────────────────────────

const Z = { SEA: 1, SHIP: 2, HULL: 3, SAIL: 4, LAMP: 5, BRASS: 6, WOOD: 7, ROPE: 8, CARD: 9, CORK: 10, RING: 11, ROCK: 12 } as const;
const SEA_Y = BARREL_Y - 0.018;
const [HOME, AWAY] = [-0.372, -0.592]; // where the ship is right after a shot, and when it is loaded
const COMPASS = { y: 0.09, z: 0.11, r: 0.034, tilt: -0.5 } as const;

// The bottle from its mouth to its foot: [radius, z].
const BOTTLE: Array<[number, number]> = [
  [0.0165, -0.9], [0.0225, -0.899], [0.0245, -0.89], [0.0225, -0.881], [0.0185, -0.876], [0.018, -0.812], [0.0205, -0.792], [0.029, -0.768],
  [0.042, -0.744], [0.0505, -0.722], [0.0545, -0.695], [0.0545, -0.262], [0.052, -0.248], [0.045, -0.241],
];
function inside(z: number): number {
  for (let i = 1; i < BOTTLE.length; i++) {
    const [r0, z0] = BOTTLE[i - 1];
    const [r1, z1] = BOTTLE[i];
    if (z <= z1) return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0) - 0.0022;
  }
  return BOTTLE[BOTTLE.length - 1][0] - 0.0022;
}

// The sea: its top in facets that move, and the water under it down to the glass.
function sea(nz: number, nx: number, top: boolean): THREE.BufferGeometry {
  const [z0, z1] = [-0.246, -0.742];
  const h = BARREL_Y - SEA_Y;
  const pos: number[] = [];
  const at = (i: number, j: number): V3 => {
    const z = z0 + ((z1 - z0) * i) / nz;
    const r = inside(z);
    const w = Math.sqrt(Math.max(1e-6, r * r - h * h));
    const u = (j / nx) * 2 - 1;
    if (top) return [u * w, SEA_Y, z + (i > 0 && i < nz && j > 0 && j < nx ? 0.0026 * Math.sin(i * 12.9 + j * 78.2) : 0)];
    const a = Math.atan2(w, h) * u;
    return [Math.sin(a) * r, BARREL_Y - Math.cos(a) * r, z];
  };
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nx; j++) {
      const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      if (top) pos.push(...((i + j) % 2 ? [a, b, c, a, c, d] : [a, b, d, b, c, d]).flat());
      else pos.push(...[a, d, c, a, c, b].flat());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// A square sail with the wind in it: `w` wide at the foot, `h` high, bellied forward.
function sail(w: number, h: number, belly: number, n: number, m: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const at = (i: number, j: number): V3 => {
    const u = (i / n) * 2 - 1;
    const v = j / m;
    return [u * (w / 2) * (1 - 0.14 * v), v * h, -belly * (1 - u * u * 0.8) * Math.sin(Math.PI * (0.12 + 0.8 * v))];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) pos.push(...[at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j)].flat());
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 28 : 10;
  const p = new Parts();
  const WOOD: PartOpts = { pal: PAL.BODY, rough: 0.3, metal: 0, zone: Z.WOOD };
  const BRASS: PartOpts = { pal: PAL.METAL_LT, rough: 0.26, metal: 1, zone: Z.BRASS };
  const ROPE: PartOpts = { col: 0xc9ab78, rough: 0.92, metal: 0, zone: Z.ROPE };

  // The case the works are in: varnished wood with brass corners.
  p.add(stations([[0.13, 0.062, 0.084, 0.02], [0.09, 0.078, 0.1, 0.022], [-0.18, 0.078, 0.1, 0.022], [-0.226, 0.066, 0.086, 0.022]], 0.012), { ...WOOD, flat: true });
  for (const z of [0.074, -0.166]) p.add(stations([[z + 0.011, 0.0805, 0.1025, 0.022], [z - 0.011, 0.0805, 0.1025, 0.022]], 0.0125), { ...BRASS, flat: true });
  yield;
  if (hi) for (const sx of [-1, 1]) for (const z of [0.074, -0.166]) for (const y of [-0.006, 0.05]) p.add(new THREE.SphereGeometry(0.0034, 8, 5), { ...BRASS, at: [sx * 0.0402, y, z] });
  // A rope moulding along the edge, and a lifebelt on each flank.
  for (const sx of [-1, 1]) {
    p.add(cylZ(0.0042, 0.0042, 0.218, hi ? 8 : 4), { ...ROPE, at: [sx * 0.0395, 0.066, -0.046] });
    p.add(new THREE.TorusGeometry(0.0205, 0.0062, hi ? 8 : 5, hi ? 28 : 10).rotateY(Math.PI / 2), { col: 0xf1ead8, rough: 0.6, metal: 0, at: [sx * 0.0405, 0.022, -0.046], scale: [0.7, 1, 1] });
    if (hi) for (let i = 0; i < 4; i++) p.add(new THREE.TorusGeometry(0.0205, 0.0066, 8, 8, 0.5).rotateY(Math.PI / 2), { col: 0xc8352b, rough: 0.6, metal: 0, at: [sx * 0.0405, 0.022, -0.046], scale: [0.7, 1, 1], rot: [i * 1.5708 + 0.53, 0, 0] });
    yield;
  }
  addGrip(p, { grip: { ...WOOD, zone: undefined, col: 0xb0a090 }, guard: BRASS, hi });
  yield;

  // The compass, tipped back at the shooter.
  const at: V3 = [0, COMPASS.y, COMPASS.z];
  const rot: V3 = [COMPASS.tilt, 0, 0];
  const r = COMPASS.r;
  p.add(lathe([[0, -0.034], [r * 0.6, -0.03], [r, -0.014], [r + 0.006, -0.004], [r + 0.0065, 0.004], [r + 0.003, 0.008], [r, 0.007], [r - 0.001, 0]], S), { ...BRASS, at, rot });
  p.add(new THREE.CircleGeometry(r, S), { col: 0xf3ead2, rough: 0.55, metal: 0, zone: Z.CARD, glow: lod === 'far' ? 0 : 1, at, rot });
  if (hi) for (const s of [-1, 1]) p.add(new THREE.SphereGeometry(0.007, 10, 7), { col: s < 0 ? 0xb3261e : 0x1d7a45, rough: 0.35, metal: 0.1, at: [s * (r + 0.0095), COMPASS.y - 0.004, COMPASS.z - 0.004] });
  yield;

  // The stand under the bottle, and what holds the bottle in it.
  p.add(stations([[-0.2, 0.046, 0.024, -0.036], [-0.7, 0.03, 0.018, -0.036], [-0.735, 0.018, 0.01, -0.034]], 0.006), { ...WOOD, flat: true });
  p.add(stations([[-0.19, 0.056, 0.04, -0.052], [-0.32, 0.05, 0.036, -0.054]], 0.01), ROPE);
  yield;
  for (const z of [-0.262, -0.684]) {
    p.add(lathe([[0.0545, z - 0.007], [0.0575, z - 0.006], [0.0575, z + 0.006], [0.0545, z + 0.007]], S), { ...BRASS, at: [0, BARREL_Y, 0] });
    p.add(chamferBox(0.022, 0.026, 0.02, 0.004), { ...WOOD, at: [0, -0.026, z], flat: true });
  }
  // The foot of the bottle sits in a brass cup.
  p.add(lathe([[0.049, -0.244], [0.0565, -0.244], [0.0575, -0.236], [0.0545, -0.222], [0.03, -0.216]], S), { ...BRASS, at: [0, BARREL_Y, 0] });
  yield;
  // Rope round the neck, a brass nozzle at the mouth, the cork on its string.
  for (let i = 0; i < 4; i++) p.add(torusZ(0.0195, 0.0036, hi ? 6 : 4, hi ? 20 : 8), { ...ROPE, at: [0, BARREL_Y, -0.822 - i * 0.0066] });
  p.add(lathe([[0.017, -0.906], [0.0255, -0.904], [0.0275, -0.894], [0.0275, -0.884], [0.0235, -0.878]], S), { ...BRASS, at: [0, BARREL_Y, 0] });
  p.add(torusZ(0.0205, 0.0036, 6, S), { col: 0x123a36, rough: 0.3, metal: 0, zone: Z.RING, glow: 1, at: [0, BARREL_Y, -0.906] });
  yield;
  if (hi) p.add(tube([[0, 0.012, -0.832], [0.004, -0.004, -0.83], [0.002, -0.02, -0.832]], 0.0013, 6, 4), { ...ROPE, zone: Z.CORK });
  p.add(new THREE.CylinderGeometry(0.0125, 0.0105, 0.026, hi ? 12 : 6), { col: 0xb98a55, rough: 0.95, metal: 0, zone: Z.CORK, at: [0.002, -0.033, -0.832] });

  // From across a map there is no glass: its neck and shoulder are solid then.
  if (lod === 'far') p.add(lathe(BOTTLE.slice(4, 11), 10), { col: 0x3f8f78, rough: 0.12, metal: 0, at: [0, BARREL_Y, 0] });

  // The sea, and the lighthouse on its rock.
  p.add(sea(hi ? 46 : 16, hi ? 9 : 4, true), { col: 0x1f6f8f, rough: 0.34, metal: 0, zone: Z.SEA, glow: lod === 'far' ? 0 : 1, flat: true });
  yield;
  p.add(sea(hi ? 24 : 10, hi ? 10 : 5, false), { col: 0x0e3d57, rough: 0.2, metal: 0, zone: Z.SEA, glow: lod === 'far' ? 0 : 0.5 });
  yield;
  const L = -0.288;
  p.add(hull([[-0.024, SEA_Y - 0.004, L + 0.02], [0.026, SEA_Y - 0.004, L + 0.018], [0.022, SEA_Y - 0.004, L - 0.024], [-0.022, SEA_Y - 0.004, L - 0.02], [-0.012, SEA_Y + 0.009, L + 0.01], [0.014, SEA_Y + 0.01, L + 0.006], [0.01, SEA_Y + 0.008, L - 0.012], [-0.01, SEA_Y + 0.009, L - 0.01]]), { col: 0x6b6258, rough: 0.9, metal: 0, zone: Z.ROCK, flat: true });
  const post = (y0: number, y1: number, r0: number, r1: number, col: number, more: PartOpts = {}) => p.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, hi ? 12 : 6), { col, rough: 0.6, metal: 0, zone: Z.ROCK, ...more, at: [0, SEA_Y + (y0 + y1) / 2, L] });
  post(0.007, 0.017, 0.0088, 0.0082, 0xf3ede0);
  post(0.017, 0.026, 0.0082, 0.0076, 0xc8352b);
  post(0.026, 0.036, 0.0076, 0.007, 0xf3ede0);
  post(0.036, 0.038, 0.0098, 0.0098, 0x2a2622);
  post(0.038, 0.047, 0.0054, 0.0054, 0xffd98a, { zone: Z.LAMP, glow: 1 });
  post(0.047, 0.054, 0.0072, 0.0008, 0xc8352b);
  yield;

  // The ship, drawn halfway along; the shader puts it where it belongs.
  const M = (HOME + AWAY) / 2;
  const ship = (o: PartOpts): PartOpts => ({ rough: 0.6, metal: 0, zone: Z.SHIP, ...o });
  const y0 = SEA_Y;
  const side = (z: number, w: number, lo: number, up: number): V3[] => [[-w * 0.55, y0 + lo, z], [w * 0.55, y0 + lo, z], [-w, y0 + up, z], [w, y0 + up, z], [-w, y0 + (lo + up) / 2, z], [w, y0 + (lo + up) / 2, z]];
  p.add(hull([...side(M + 0.066, 0.0105, 0.001, 0.0245), ...side(M + 0.04, 0.0135, -0.004, 0.0175), ...side(M - 0.03, 0.0135, -0.004, 0.0165), ...side(M - 0.062, 0.0065, 0.002, 0.0195), [0, y0 + 0.021, M - 0.078], [0, y0 + 0.004, M - 0.066]]), ship({ col: 0x3a2417, zone: Z.HULL, glow: lod === 'far' ? 0 : 1, flat: true }));
  p.add(hull([[-0.0095, y0 + 0.026, M + 0.066], [0.0095, y0 + 0.026, M + 0.066], [-0.011, y0 + 0.022, M + 0.038], [0.011, y0 + 0.022, M + 0.038], [-0.0095, y0 + 0.012, M + 0.066], [0.0095, y0 + 0.012, M + 0.066], [-0.011, y0 + 0.012, M + 0.038], [0.011, y0 + 0.012, M + 0.038]]), ship({ col: 0x8a5a2c, flat: true }));
  yield;
  // Bowsprit, masts, yards and sails.
  const spar = (a: V3, b: V3, rr: number) => p.add(tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], rr, 2, hi ? 5 : 3), ship({ col: 0x6e4522 }));
  spar([0, y0 + 0.018, M - 0.07], [0, y0 + 0.03, M - 0.102], 0.0012);
  const masts: Array<[number, number, number]> = [[M - 0.038, 0.058, 0.9], [M + 0.004, 0.0655, 1], [M + 0.044, 0.053, 0.76]];
  const [n, m] = hi ? [6, 4] : [2, 2];
  for (const [z, top, k] of masts) {
    spar([0, y0 + 0.012, z], [0, y0 + top, z], 0.0013);
    let y = y0 + 0.0205;
    for (const [w, h] of [[0.043, 0.0155], [0.035, 0.0125], [0.025, 0.0095]]) {
      const hh = h * (top / 0.0655);
      p.add(sail(w * k, hh, 0.0062 * k, n, m), ship({ col: 0xf2e4c4, rough: 0.8, zone: Z.SAIL, at: [0, y, z - 0.0018] }));
      if (hi) spar([-w * k * 0.44, y + hh, z - 0.001], [w * k * 0.44, y + hh, z - 0.001], 0.0007);
      y += hh + 0.0011;
    }
    p.add(hull([[0, y0 + top, z], [0, y0 + top - 0.0045, z], [0.0006, y0 + top - 0.002, z], [0.001, y0 + top - 0.0025, z + 0.013], [-0.001, y0 + top - 0.0025, z + 0.013]]), ship({ col: 0xc8352b, zone: Z.SAIL }));
    yield;
  }
  // The jibs, and the spanker behind.
  const tri = (a: V3, b: V3, c: V3) => {
    const g = new THREE.BufferGeometry();
    const mid: V3 = [(a[0] + b[0] + c[0]) / 3 + 0.004, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, mid, b, c, mid, c, a, mid].flat(), 3));
    g.computeVertexNormals();
    p.add(g, ship({ col: 0xf2e4c4, rough: 0.8, zone: Z.SAIL }));
  };
  tri([0, y0 + 0.053, M - 0.042], [0, y0 + 0.0295, M - 0.1], [0, y0 + 0.022, M - 0.05]);
  tri([0, y0 + 0.042, M - 0.05], [0, y0 + 0.0265, M - 0.088], [0, y0 + 0.02, M - 0.056]);
  tri([0, y0 + 0.042, M + 0.047], [0, y0 + 0.024, M + 0.049], [0, y0 + 0.027, M + 0.084]);
  yield;

  // The stock: one piece of the same wood, an anchor let into each side.
  p.add(stations([[0.11, 0.05, 0.074, 0.016], [0.19, 0.036, 0.05, 0.012], [0.3, 0.036, 0.07, -0.004]], 0.012), WOOD);
  p.add(stations([[0.3, 0.036, 0.07, -0.004], [0.42, 0.042, 0.142, -0.022]], 0.012), WOOD);
  yield;
  p.add(stations([[0.418, 0.045, 0.16, -0.022], [0.446, 0.041, 0.148, -0.025]], 0.01), { ...BRASS, flat: true });
  for (const sx of [-1, 1]) {
    const an = new THREE.Shape();
    const pts: Array<[number, number]> = [[-0.002, 0.02], [-0.002, 0.012], [-0.011, 0.012], [-0.011, 0.0085], [-0.002, 0.0085], [-0.002, -0.017], [-0.012, -0.0125], [-0.0145, -0.004], [-0.019, -0.011], [-0.0125, -0.0195], [0, -0.0255]];
    pts.forEach(([x, y], i) => (i ? an.lineTo(x, y) : an.moveTo(x, y)));
    [...pts].reverse().slice(1).forEach(([x, y]) => an.lineTo(-x, y));
    an.closePath();
    p.add(extrude(an, 0.003, 'side'), { ...BRASS, at: [sx * 0.0195, -0.014, 0.362], rot: [0, sx * 0.03, 0], flat: true });
    p.add(new THREE.TorusGeometry(0.0046, 0.0013, 5, hi ? 14 : 6).rotateY(Math.PI / 2), { ...BRASS, at: [sx * 0.0195, 0.0095, 0.362] });
  }
  return { geo: yield* p.merge(`shipinabottle-${lod}`), mount: { position: [-0.0405, 0.02, -0.046], rotationY: 0, scale: 1 } };
}
const bodyOf = modelBody('shipinabottle', buildBody);

// Where the ship is, and how high the water stands at (x, z).
const WATER = /* glsl */ `
  float sbTime() { return mix(uPhase, uPhase * 0.6, uCalm); }
  float sbRough() { return mix(1.0 + 1.5 * uStreak + 1.6 * exp(-uShot * 2.2) * step(uShot, 3.0), 0.7, uCalm); }
  float sbSea(vec2 p) {
    float t = sbTime();
    return 0.0016 * sbRough() * (0.55 * sin(p.y * 62.0 + t * 2.1) + 0.45 * sin(p.y * 37.0 - t * 1.4 + p.x * 46.0) + 0.3 * sin(p.x * 90.0 + t * 2.7));
  }
  float sbWay() {
    float sail = smoothstep(0.1, 1.0, uCharge);
    float back = 1.0 - smoothstep(0.0, 0.17, uShot);
    return mix(${HOME.toFixed(3)}, ${AWAY.toFixed(3)}, max(sail, back));
  }
`;
const VERT = /* glsl */ `
  if (vZone == ${Z.SEA} && surf.z > 0.9) {
    cgOff.y = sbSea(position.xz);
  } else if (vZone == ${Z.SHIP} || vZone == ${Z.HULL} || vZone == ${Z.SAIL}) {
    float z = sbWay();
    float t = sbTime();
    float slope = (sbSea(vec2(0.0, z - 0.04)) - sbSea(vec2(0.0, z + 0.04))) / 0.08;
    float heave = 0.5 * (sbSea(vec2(0.0, z - 0.03)) + sbSea(vec2(0.0, z + 0.03)));
    float kick = exp(-uShot * 5.0) * step(uShot, 1.5) * (1.0 - uCalm);
    cgPivot = vec3(0.0, ${SEA_Y.toFixed(4)}, ${((HOME + AWAY) / 2).toFixed(4)});
    cgR = cgRotX(slope * 1.6 + 0.16 * kick) * cgRotZ(0.075 * sbRough() * sin(t * 1.35) + 0.28 * kick * sin(uShot * 26.0));
    cgOff = vec3(0.0, heave - 0.001, z - cgPivot.z);
  } else if (vZone == ${Z.CORK}) {
    float kick = exp(-uShot * 2.6) * step(uShot, 3.0) * sin(uShot * 15.0);
    cgPivot = vec3(0.0, 0.012, -0.832);
    cgR = cgRotX(0.06 * sin(uTime * 1.7) + 0.5 * kick * (1.0 - uCalm)) * cgRotZ(0.05 * sin(uTime * 1.3));
  }
`;

const FRAG = /* glsl */ `
  float flash = uFire * uFire * uFire * uFire;
  float fill = clamp((uCharge - 0.08) / 0.9, 0.0, 1.0);
  if (zone == ${Z.SEA}) {
    float way = sbWay();
    float h = sbSea(vOP.xz) / (0.0016 * sbRough());
    float n = cgNoise(vec3(vOP.x * 160.0, uPhase * 0.4, vOP.z * 160.0));
    if (gmask > 0.9) {
      // Painted water: deep in the troughs, green where the light comes through.
      diffuseColor.rgb = mix(vec3(0.006, 0.07, 0.13), vec3(0.03, 0.32, 0.36), clamp(h * 0.5 + 0.5, 0.0, 1.0));
      float crest = smoothstep(0.78, 1.2, h + 0.7 * (n - 0.5) + 0.3 * uStreak);
      // Foam along the ship and in its wake, lit from below.
      float dz = vOP.z - way;
      float bow = exp(-pow((abs(vOP.x) - 0.012 - 0.12 * max(0.0, dz + 0.07)) / 0.0045, 2.0)) * step(-0.075, dz) * exp(-max(0.0, dz) * 9.0);
      float wake = exp(-pow(vOP.x / (0.009 + 0.05 * max(0.0, dz)), 2.0)) * smoothstep(0.02, 0.07, dz) * step(vOP.z, -0.3);
      float foam = clamp(crest + bow * (0.6 + n) + wake * smoothstep(0.35, 0.75, n) * 0.8, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.9, 0.88), foam * 0.85);
      roughnessFactor = mix(0.22, 0.75, foam);
      glow += mix(uA, uB, 0.2 * wake) * (0.55 * wake * (0.55 + 0.6 * n) + 0.25 * bow) * (0.35 + 0.65 * fill + 0.5 * uStreak);
      // The lamp on the water.
      glow += vec3(1.0, 0.62, 0.22) * exp(-abs(vOP.z + 0.288) * 26.0) * (0.05 + 0.1 * smoothstep(0.96, 1.0, fill));
    } else {
      diffuseColor.rgb = mix(vec3(0.004, 0.035, 0.075), vec3(0.008, 0.12, 0.17), smoothstep(-0.026, 0.012, vOP.y));
      glow += uA * 0.05 * exp(-pow((vOP.z - way) / 0.09, 2.0)) * (0.4 + fill);
    }
  } else if (zone == ${Z.HULL}) {
    // Black sides with a buff band, gun ports in it.
    float y = (vOP.y - ${SEA_Y.toFixed(4)});
    float band = step(0.0062, y) * step(y, 0.0125);
    float port = step(abs(fract(vOP.z * 105.0) - 0.5), 0.2) * step(0.0072, y) * step(y, 0.0112) * step(0.006, abs(vOP.x));
    diffuseColor.rgb = mix(y < 0.001 ? vec3(0.16, 0.035, 0.02) : vec3(0.022, 0.018, 0.016), vec3(0.62, 0.36, 0.11), band);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01), port);
    if (vON.y > 0.7) diffuseColor.rgb = vec3(0.42, 0.25, 0.12) * (0.8 + 0.3 * step(0.5, fract(vOP.x * 420.0)));
    glow += vec3(1.0, 0.55, 0.18) * port * (6.0 * flash + 0.25 * uStreak);
  } else if (zone == ${Z.SAIL}) {
    // Canvas: seams, and light through it.
    float seam = smoothstep(0.42, 0.5, abs(fract(vOP.x * 150.0) - 0.5));
    diffuseColor.rgb *= 1.0 - 0.16 * seam;
    glow += diffuseColor.rgb * (0.1 + 0.12 * fill + 0.5 * flash);
  } else if (zone == ${Z.LAMP}) {
    float turn = 0.5 + 0.5 * sin(uTime * 1.6 * (1.0 - 0.6 * uCalm));
    glow += vec3(1.0, 0.7, 0.3) * (0.25 + 0.75 * smoothstep(0.94, 1.0, fill) * (0.75 + 0.25 * turn) + 0.3 * uStreak);
  } else if (zone == ${Z.WOOD}) {
    // Mahogany under many coats: long grain, and figure in it.
    float g = cgNoise(vec3(vOP.x * 130.0, vOP.y * 130.0, vOP.z * 7.0));
    float fine = cgNoise(vec3(vOP.x * 620.0, vOP.y * 620.0, vOP.z * 20.0));
    float fig = cgNoise(vec3(vOP.x * 20.0, vOP.y * 20.0 + g, vOP.z * 26.0));
    diffuseColor.rgb *= (0.5 + 0.75 * g) * (0.82 + 0.3 * fine) * (0.8 + 0.4 * fig);
    roughnessFactor = 0.2 + 0.2 * fine;
  } else if (zone == ${Z.BRASS}) {
    float n = cgNoise(vOP * vec3(90.0, 90.0, 60.0));
    diffuseColor.rgb *= 0.86 + 0.22 * n;
    roughnessFactor = 0.18 + 0.2 * n;
  } else if (zone == ${Z.ROPE}) {
    // Laid rope: every turn is a cord of strands.
    float turns = vOP.z * 128.0;
    float cord = abs(fract(turns) - 0.5) * 2.0;
    float strand = abs(fract(turns * 0.5 + (vOP.x + vOP.y) * 190.0) - 0.5) * 2.0;
    diffuseColor.rgb *= (1.0 - 0.62 * cord * cord * cord) * (0.72 + 0.4 * strand);
  } else if (zone == ${Z.CARD}) {
    // The compass card: it swings with the ship and spins with the shot.
    vec2 q = vec2(vOP.x, (vOP.y - ${COMPASS.y.toFixed(4)}) / ${Math.cos(COMPASS.tilt).toFixed(4)}) / ${COMPASS.r.toFixed(4)};
    float spin = 0.16 * sin(uTime * 0.7) + 0.08 * sin(uTime * 1.9) + (1.0 - smoothstep(0.0, 1.0, uCharge)) * 6.28318;
    float c = cos(spin), s = sin(spin);
    q = mat2(c, s, -s, c) * q;
    float l = length(q);
    float a = atan(q.x, q.y);
    float star = 9.0, dark = 0.0;
    for (int i = 0; i < 2; i++) { // eight points, the four main ones longer
      float w = i == 0 ? 0.785398 : 0.0;
      float reach = i == 0 ? 0.52 : 0.8;
      float k = floor((a - w) / 1.570796 + 0.5) * 1.570796 + w;
      vec2 e = vec2(sin(a - k), cos(a - k)) * l;
      float d = abs(e.x) - 0.15 * (1.0 - e.y / reach);
      if (e.y > 0.0 && e.y < reach && d < 0.0) { star = 0.0; dark = step(0.0, e.x); if (i == 1 && abs(k) < 0.1) dark += 2.0; }
    }
    vec3 card = vec3(0.86, 0.79, 0.62);
    float ring = step(0.84, l) * step(l, 0.88) + step(0.9, l) * step(abs(fract(a / 6.28318 * 32.0) - 0.5), 0.16);
    card = mix(card, vec3(0.05, 0.06, 0.09), min(ring, 1.0));
    if (star < 1.0) card = dark > 1.5 ? (dark > 2.5 ? vec3(0.62, 0.05, 0.03) : vec3(0.85, 0.16, 0.1)) : dark > 0.5 ? vec3(0.03, 0.05, 0.11) : vec3(0.24, 0.32, 0.46);
    if (l < 0.07) card = vec3(0.6, 0.42, 0.14);
    diffuseColor.rgb = card;
    glow += card * (0.06 + 0.14 * smoothstep(0.96, 1.0, fill));
  } else if (zone == ${Z.CORK}) {
    diffuseColor.rgb *= 0.65 + 0.6 * cgNoise(vOP * 420.0);
  } else if (zone == ${Z.ROCK}) {
    diffuseColor.rgb *= 0.8 + 0.35 * cgNoise(vOP * 260.0);
    glow += diffuseColor.rgb * 0.05;
  } else if (zone == ${Z.RING}) {
    glow += mix(uA, uB, 0.3) * gmask * (0.03 + 0.5 * smoothstep(0.9, 1.0, fill) + 0.4 * uStreak + 4.0 * uFire);
  }
`;

// Old bottle glass: green where you look along it, two long lights on its shoulder.
const GLASS = /* glsl */ `
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float face = abs(dot(n, normalize(vV)));
  float edge = pow(1.0 - face, 2.4);
  vec3 h = normalize(reflect(-normalize(vV), n));
  float wave = 0.02 * cgNoise(vP * vec3(60.0, 60.0, 16.0));
  float key = smoothstep(0.86, 0.9, h.y + wave - 0.12 * abs(h.x + 0.35)) * (0.16 + 0.2 * edge + 0.1 * cgNoise(vP * vec3(30.0, 30.0, 9.0)));
  float low = smoothstep(0.93, 0.97, dot(h, normalize(vec3(0.7, -0.25, 0.65)))) * 0.2;
  vec3 tint = vec3(0.12, 0.42, 0.3);
  a = 0.05 + 0.5 * edge;
  col = tint * (0.06 + 0.75 * edge) + vec3(0.95, 1.0, 0.96) * (key + low + 0.22 * edge * edge);
  col += mix(uA, uB, 0.5) * 0.9 * uFire * uFire * uFire * (0.3 + edge);
`;
function glassGeo(): THREE.BufferGeometry {
  const g = lathe(BOTTLE, 40);
  g.translate(0, BARREL_Y, 0);
  g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}

// The broadside: smoke from both sides, drifting aft.
const SMOKE = /* glsl */ `
  float side = seed.x < 0.5 ? -1.0 : 1.0;
  float t = clamp((uShot - 0.05 * seed.y) / (0.9 + 0.5 * seed.z), 0.0, 1.0);
  float from = ${AWAY.toFixed(3)} + (seed.y - 0.5) * 0.09 + 0.12 * smoothstep(0.0, 0.17, uShot);
  float reach = 0.014 + 0.024 * (1.0 - exp(-t * 7.0));
  p = vec3(side * reach, ${(SEA_Y + 0.0095).toFixed(4)} + 0.028 * t * seed.z + 0.006 * sin(t * 9.0 + seed.x * 30.0), from);
  float lim = 0.046;
  vec2 c = p.xy - vec2(0.0, ${BARREL_Y.toFixed(3)});
  if (length(c) > lim) p.xy = vec2(0.0, ${BARREL_Y.toFixed(3)}) + normalize(c) * lim;
  size = 0.007 + 0.02 * t;
  col = mix(vec3(1.0, 0.7, 0.35) * 1.4, vec3(0.5, 0.55, 0.56), smoothstep(0.0, 0.16, t));
  a = (1.0 - t) * (1.0 - t) * 0.5 * step(uShot, 1.6) * (1.0 - 0.6 * uCalm);
`;

export const buildShipInABottle: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('shipinabottle', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'shipinabottle', vert: VERT, vertPars: WATER, frag: FRAG, fragPars: WATER, side: THREE.DoubleSide }));
  if (lod === 'high') {
    rig.add(motes(rig.drive, { key: 'shipinabottle', count: 36, motion: SMOKE, soft: 2.2 })).renderOrder = 2;
  }
  if (lod !== 'far') rig.add(fxMesh(rig.drive, cached('shipinabottle-glass', glassGeo), { key: 'shipinabottle-glass', frag: GLASS, premultiplied: true, side: THREE.FrontSide }));
  return rig.instance();
};
