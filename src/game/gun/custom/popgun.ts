import type { CustomGunBuild } from './types';
import { BARREL_Y, GunRig, PAL, Parts, addGrip, chamferBox, cylZ, lathe, modelBody, motes, mountPad, stations, surfaceMaterial, type GunBody, type Lod, type PartOpts } from './kit';

// ─────────────────────────────────────────────────────────────────────────
// POPGUN (rare) — a toy that means it. A cream drum between two red hoops, four
// doughnuts down the barrel, a bell with a cork in it. The shot takes the cork:
// a new one rides up the barrel as the doughnuts fill, and seats when the gun is
// ready. The red plunger at the back is knocked in and winds out again round a
// dial that fills like a clock.
// Draws: body · paper = 2.
// ─────────────────────────────────────────────────────────────────────────

const Z = { RING: 1, CORK: 2, PLUNGER: 3, DIAL: 4, MOUTH: 5 } as const;
const RINGS = { first: -0.37, step: -0.095, n: 4 } as const; // rear → front
const DIAL_R = 0.047;

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 30 : 12;
  const p = new Parts();
  const ENAMEL: PartOpts = { pal: PAL.BODY, rough: 0.42, metal: 0 };
  const RED: PartOpts = { pal: PAL.METAL_LT, rough: 0.34, metal: 0.05 };
  const DARK: PartOpts = { pal: PAL.METAL, rough: 0.5, metal: 0.55 };
  const RUBBER: PartOpts = { col: 0x16181c, rough: 0.85, metal: 0 };
  const CORK: PartOpts = { col: 0xb9854f, rough: 0.9, metal: 0, zone: Z.CORK };
  const axis = { at: [0, BARREL_Y, 0] as [number, number, number] };

  // Drum and hoops.
  p.add(lathe([[0, -0.24], [0.048, -0.24], [0.07, -0.212], [0.077, -0.16], [0.077, 0.075], [0.07, 0.118], [0.05, 0.14], [0, 0.14]], S), { ...ENAMEL, ...axis });
  for (const z of [-0.186, 0.088]) p.add(lathe([[0.07, z - 0.02], [0.083, z - 0.014], [0.083, z + 0.014], [0.07, z + 0.02]], S), { ...RED, ...axis });
  yield;
  if (hi) {
    // A seam along the drum, with its rivets.
    for (const a of [2.35, 0.8]) for (let k = 0; k < 5; k++) p.add(cylZ(0.0042, 0.0042, 0.006, 6), { ...RED, at: [Math.cos(a) * 0.077, BARREL_Y + Math.sin(a) * 0.077, -0.14 + k * 0.045], rot: [0, 0, 0] });
  }
  yield;
  // Chin: carries the grip; the counter sits on its flank.
  p.add(stations([[0.13, 0.062, 0.046, -0.05], [-0.2, 0.062, 0.046, -0.05]], 0.012), DARK);
  const mount = mountPad(p, { face: [-0.078, -0.022, -0.05], h: 0.05, depth: 0.04, pad: DARK, rim: RED, hi });
  yield;
  addGrip(p, { grip: RUBBER, guard: DARK, hi });
  // Carry handle.
  p.add(chamferBox(0.022, 0.017, 0.15, 0.007), { ...RED, at: [0, 0.146, -0.045] });
  yield;
  for (const z of [0.016, -0.106]) p.add(chamferBox(0.017, 0.036, 0.02, 0.005), { ...DARK, at: [0, 0.121, z] });

  // Back: the dial, facing the shooter, and the plunger through its middle.
  p.add(lathe([[0.02, 0.134], [0.055, 0.134], [0.06, 0.144], [0.057, 0.156], [DIAL_R, 0.158]], S), { ...RED, ...axis });
  yield;
  p.add(lathe([[DIAL_R, 0.15], [0.014, 0.15]], S), { col: 0x10252c, rough: 0.35, metal: 0, zone: Z.DIAL, glow: 1, ...axis });
  p.add(cylZ(0.008, 0.008, 0.1, 8), { ...DARK, rough: 0.3, zone: Z.PLUNGER, at: [0, BARREL_Y, 0.13] });
  yield;
  p.add(lathe([[0, 0.172], [0.018, 0.172], [0.024, 0.178], [0.024, 0.19], [0.018, 0.197], [0, 0.199]], hi ? 20 : 8), { ...RED, zone: Z.PLUNGER, ...axis });

  // Stock: one fat little block on a bar.
  p.add(chamferBox(0.032, 0.036, 0.22, 0.008), { ...DARK, at: [0, -0.036, 0.23] });
  yield;
  p.add(stations([[0.31, 0.05, 0.1, -0.03], [0.345, 0.06, 0.14, -0.036], [0.41, 0.06, 0.15, -0.04]], 0.016), { ...ENAMEL, flat: true });
  p.add(chamferBox(0.058, 0.156, 0.026, 0.01), { ...RUBBER, at: [0, -0.04, 0.422] });
  yield;

  // Barrel: a dark tube on a keel, a fat foregrip under it, doughnuts, bell.
  p.add(cylZ(0.034, 0.034, 0.56, hi ? 18 : 8), { ...DARK, at: [0, BARREL_Y, -0.49] });
  p.add(chamferBox(0.036, 0.022, 0.46, 0.006), { ...DARK, at: [0, BARREL_Y - 0.04, -0.46] });
  yield;
  p.add(stations([[-0.19, 0.07, 0.05, -0.042], [-0.32, 0.064, 0.046, -0.04]], 0.014), RUBBER);
  for (let i = 0; i < RINGS.n; i++) {
    const z = RINGS.first + RINGS.step * i;
    p.add(lathe([[0.034, z - 0.034], [0.057, z - 0.034], [0.06, z - 0.026], [0.06, z + 0.026], [0.057, z + 0.034], [0.034, z + 0.034]], S), { ...ENAMEL, ...axis });
    p.add(lathe([[0.058, z - 0.024], [0.067, z - 0.018], [0.071, z - 0.007], [0.071, z + 0.007], [0.067, z + 0.018], [0.058, z + 0.024]], hi ? 36 : 12), { col: 0x17333d, rough: 0.3, metal: 0, zone: Z.RING, glow: 1, ...axis });
  }
  yield;
  p.add(lathe([[0.048, -0.898], [0.052, -0.886], [0.049, -0.848], [0.043, -0.79], [0.039, -0.735], [0.034, -0.72]], S), { ...ENAMEL, ...axis });
  p.add(lathe([[0.044, -0.902], [0.051, -0.9], [0.0545, -0.891], [0.053, -0.88], [0.048, -0.878]], S), { ...RED, ...axis });
  yield;
  p.add(lathe([[0.026, -0.76], [0.032, -0.8], [0.038, -0.86], [0.045, -0.901]], S), { col: 0x0c1216, rough: 0.7, metal: 0, zone: Z.MOUTH, glow: 1, ...axis });
  p.add(lathe([[0, -0.9], [0.03, -0.9], [0.0335, -0.895], [0.03, -0.836], [0, -0.832]], hi ? 18 : 8), { ...CORK, ...axis });
  return { geo: yield* p.merge(`popgun-${lod}`), mount };
}
const bodyOf = modelBody('popgun', buildBody);

const VERT = /* glsl */ `
  if (vZone == ${Z.CORK}) {
    // Gone with the shot; the next one comes up the barrel and seats.
    float up = smoothstep(0.5, 0.96, uCharge);
    cgOff.z = (1.0 - up) * 0.13 - 0.007 * sin(3.14159 * smoothstep(0.93, 1.0, uCharge));
  } else if (vZone == ${Z.PLUNGER}) {
    cgOff.z = -0.034 * (1.0 - smoothstep(0.08, 1.0, uCharge));
  }
`;

const FRAG = /* glsl */ `
  float flash = uFire * uFire * uFire * uFire; // over at once: an empty gun looks empty
  float fill = clamp((uCharge - 0.08) / 0.9, 0.0, 1.0);
  if (zone == ${Z.RING}) {
    // One doughnut after the other, rear to front.
    float i = clamp(floor((${(RINGS.first - RINGS.step / 2).toFixed(4)} - vOP.z) / ${(-RINGS.step).toFixed(3)}), 0.0, 3.0);
    float f = clamp(fill * 4.0 - i, 0.0, 1.0);
    float full = smoothstep(0.85, 1.0, f);
    float roll = 0.5 + 0.5 * sin(atan(vOP.x, vOP.y - ${BARREL_Y.toFixed(3)}) * 3.0 + uPhase * 1.6 - i * 0.9);
    glow += mix(uA, uB, 0.12 + 0.35 * full * roll) * gmask * (0.03 + 0.18 * f + 0.6 * full * (0.8 + 0.2 * roll) + 0.35 * uStreak * full * roll + 2.6 * flash);
  } else if (zone == ${Z.DIAL}) {
    vec2 q = vec2(vOP.x, vOP.y - ${BARREL_Y.toFixed(3)});
    float a = fract(0.5 + atan(-q.x, -q.y) / 6.28318); // clockwise from the top
    float on = 1.0 - smoothstep(fill * 1.02 - 0.02, fill * 1.02, a);
    float seg = smoothstep(0.0, 0.06, abs(fract(a * 8.0 + 0.5) - 0.5));
    glow += mix(uA, uB, 0.2) * gmask * on * seg * (0.6 + 0.25 * step(0.995, fill)) + uB * 1.5 * flash;
  } else if (zone == ${Z.MOUTH}) {
    glow += mix(uA, uB, 0.5) * gmask * (0.12 * fill + 4.0 * uFire) * smoothstep(-0.8, -0.9, vOP.z);
  } else if (zone == ${Z.CORK}) {
    diffuseColor.rgb *= 0.72 + 0.4 * step(0.36, cgNoise(vOP * 260.0));
  }
`;

// Bits of coloured paper out of the bell, and gone.
const PAPER = /* glsl */ `
  float k = uShot;
  float ang = seed.x * 6.283;
  float out1 = 1.0 - exp(-k * 7.0);
  vec3 dir = vec3(cos(ang) * (0.35 + seed.y * 0.5), sin(ang) * 0.4 + 0.15, -0.55 * seed.z);
  p = vec3(0.0, ${BARREL_Y.toFixed(3)}, -0.9) + dir * out1 * 0.13 - vec3(0.0, 0.32 * k * k, 0.0);
  p.x += 0.006 * sin(k * 14.0 + seed.y * 20.0);
  size = 0.007 + 0.004 * seed.z;
  col = (seed.y < 0.33 ? uL : (seed.y < 0.66 ? uC : uA)) * 1.4;
  a = step(k, 0.8) * (1.0 - smoothstep(0.3, 0.75, k)) * (0.55 + 0.45 * sin(k * 30.0 + seed.x * 40.0)) * (1.0 - uCalm);
`;

export const buildPopgun: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('popgun', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'popgun', vert: VERT, frag: FRAG }));
  if (lod === 'high') rig.add(motes(rig.drive, { key: 'popgun', count: 26, motion: PAPER, soft: 1.5 }));
  return rig.instance();
};
