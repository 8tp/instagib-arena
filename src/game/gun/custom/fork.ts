import type { CustomGunBuild } from './types';
import { BARREL_Y, GunRig, PAL, Parts, addGrip, chamferBox, cylZ, lathe, modelBody, mountPad, stations, strips, surfaceMaterial, torusZ, type GunBody, type Lod, type PartOpts } from './kit';

// ─────────────────────────────────────────────────────────────────────────
// TUNING FORK (epic) — two long yellow tines with daylight between them. The
// charge is a note: a wave stands in the gap and grows as the collars light, and
// a shot leaves the tines ringing. Matt paint and a dark spine keep the sun off
// the top tine.
// Draws: body · wave = 2.
// ─────────────────────────────────────────────────────────────────────────

const Z = { TINE: 1, COLLAR: 2, GAUGE: 3, RING: 4, CAP: 5, TINE_DARK: 6, LINE: 7 } as const;
const COLLARS = { first: -0.36, step: -0.1, n: 4 } as const; // rear → front
const GAP_Y = BARREL_Y; // the middle of the gap

type St = Array<[number, number, number, number]>;

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 22 : 8;
  const p = new Parts();
  const PAINT: PartOpts = { pal: PAL.BODY, rough: 0.62, metal: 0, zone: Z.TINE, flat: true };
  const DARK: PartOpts = { pal: PAL.METAL, rough: 0.52, metal: 0.6 };
  const STEEL: PartOpts = { pal: PAL.METAL_LT, rough: 0.34, metal: 0.9 };
  const RUBBER: PartOpts = { col: 0x15171b, rough: 0.88, metal: 0 };

  // Receiver: the dark block both tines grow out of.
  p.add(stations([[0.15, 0.058, 0.08, 0.014], [0.08, 0.078, 0.104, 0.012], [-0.16, 0.078, 0.104, 0.012], [-0.24, 0.052, 0.08, 0.02]], 0.014), { ...DARK, flat: true });
  for (const sx of [-1, 1]) {
    p.add(chamferBox(0.008, 0.036, 0.156, 0.003), { ...STEEL, at: [sx * 0.039, 0.036, -0.065], flat: true });
    p.add(chamferBox(0.004, 0.024, 0.142, 0.001), { col: 0x0d2024, rough: 0.3, metal: 0, zone: Z.GAUGE, glow: 1, at: [sx * 0.0425, 0.036, -0.065], flat: true });
  }
  yield;
  const mount = mountPad(p, { face: [-0.058, -0.018, -0.06], h: 0.05, depth: 0.03, pad: DARK, rim: STEEL, hi });
  addGrip(p, { grip: RUBBER, guard: DARK, hi });
  yield;

  // Tines: one shape each from the receiver to the tip, parting at the muzzle.
  const top: St[] = [
    [[0.19, 0.036, 0.024, 0.064], [0.06, 0.054, 0.032, 0.078], [-0.24, 0.054, 0.034, 0.085], [-0.64, 0.04, 0.03, 0.086]],
    [[-0.638, 0.039, 0.029, 0.086], [-0.8, 0.031, 0.026, 0.086], [-0.905, 0.016, 0.01, 0.087]],
  ];
  const low: St[] = [
    [[-0.2, 0.046, 0.026, -0.03], [-0.34, 0.046, 0.028, -0.032], [-0.64, 0.038, 0.028, -0.032]],
    [[-0.638, 0.037, 0.027, -0.032], [-0.8, 0.03, 0.024, -0.034], [-0.905, 0.016, 0.01, -0.037]],
  ];
  for (const [body, tip] of [top, low]) {
    p.add(stations(body, 0.008), PAINT);
    p.add(stations(tip, 0.006), { ...DARK, zone: Z.TINE_DARK, flat: true });
  }
  yield;
  // Dark lining along the gap, and grip tape down the top tine.
  p.add(chamferBox(0.026, 0.01, 0.42, 0.003), { ...DARK, zone: Z.TINE_DARK, at: [0, 0.0685, -0.47], flat: true });
  p.add(chamferBox(0.026, 0.01, 0.42, 0.003), { ...DARK, zone: Z.TINE_DARK, at: [0, -0.0145, -0.47], flat: true });
  yield;
  p.add(stations([[0.17, 0.029, 0.006, 0.0775], [0.06, 0.044, 0.006, 0.0955], [-0.24, 0.044, 0.006, 0.1035], [-0.62, 0.031, 0.006, 0.1025]], 0.0015), { ...RUBBER, zone: Z.TINE_DARK, flat: true });
  // The long line down the spine: the whole recharge, from the back to the tip.
  p.add(stations([[0.165, 0.02, 0.003, 0.0822], [0.06, 0.03, 0.003, 0.0998], [-0.24, 0.03, 0.003, 0.1072], [-0.61, 0.02, 0.003, 0.1062]], 0.0008), { col: 0x0d2024, rough: 0.35, metal: 0, zone: Z.LINE, glow: 1, flat: true });
  yield;

  // Core rod and hexagonal collars, hung in the gap.
  p.add(cylZ(0.009, 0.009, 0.6, hi ? 10 : 6), { ...STEEL, at: [0, GAP_Y, -0.53] });
  for (let i = 0; i < COLLARS.n; i++) {
    const z = COLLARS.first + COLLARS.step * i;
    p.add(chamferBox(0.018, 0.1, 0.018, 0.004), { ...DARK, at: [0, GAP_Y, z], flat: true });
    p.add(lathe([[0.02, z - 0.022], [0.034, z - 0.022], [0.038, z - 0.014], [0.038, z + 0.014], [0.034, z + 0.022], [0.02, z + 0.022]], 6), { ...DARK, at: [0, GAP_Y, 0], flat: true });
    p.add(lathe([[0.037, z - 0.013], [0.0465, z - 0.007], [0.0465, z + 0.007], [0.037, z + 0.013]], 6), { col: 0x10282b, rough: 0.3, metal: 0, zone: Z.COLLAR, glow: 1, at: [0, GAP_Y, 0], flat: true });
    yield;
  }
  // Emitter ring, held between the tips.
  p.add(torusZ(0.032, 0.009, hi ? 8 : 5, S), { ...STEEL, at: [0, GAP_Y, -0.84] });
  p.add(torusZ(0.029, 0.005, 6, S), { col: 0x10282b, rough: 0.3, metal: 0, zone: Z.RING, glow: 1, at: [0, GAP_Y, -0.852] });
  yield;
  p.add(stations([[-0.19, 0.056, 0.04, -0.052], [-0.32, 0.05, 0.036, -0.054]], 0.01), RUBBER);

  // Stock: a swept frame with the cell caged inside it.
  p.add(cylZ(0.023, 0.023, 0.1, S), { col: 0x10282b, rough: 0.3, metal: 0, zone: Z.CAP, glow: 1, at: [0, 0.006, 0.225] });
  yield;
  for (const z of [0.168, 0.282]) p.add(cylZ(0.03, 0.03, 0.022, S), { ...STEEL, at: [0, 0.006, z] });
  p.add(stations([[0.18, 0.032, 0.022, 0.062], [0.34, 0.03, 0.022, 0.054], [0.43, 0.032, 0.032, 0.038]], 0.006), { ...PAINT, zone: 0 });
  yield;
  p.add(stations([[0.13, 0.028, 0.026, -0.044], [0.43, 0.028, 0.026, -0.084]], 0.006), { ...DARK, flat: true });
  p.add(stations([[0.415, 0.044, 0.16, -0.022], [0.446, 0.04, 0.146, -0.025]], 0.01), RUBBER);
  return { geo: yield* p.merge(`fork-${lod}`), mount };
}
const bodyOf = modelBody('fork', buildBody);

const VERT = /* glsl */ `
  if (vZone == ${Z.TINE} || vZone == ${Z.TINE_DARK} || vZone == ${Z.LINE}) {
    // Held at the receiver, free at the tip. Apart after the shot, closing with
    // the charge, and ringing in between.
    float free = clamp((-position.z - 0.3) / 0.6, 0.0, 1.0);
    free *= free;
    float side = position.y > ${GAP_Y.toFixed(3)} ? 1.0 : -1.0;
    float ring = sin(uShot * 95.0) * exp(-uShot * 5.0) * 0.006 * (1.0 - uCalm);
    cgOff.y = side * free * (0.007 * (1.0 - smoothstep(0.1, 0.95, uCharge)) + ring);
  }
`;

const FRAG = /* glsl */ `
  float flash = uFire * uFire * uFire * uFire; // over at once: an empty gun looks empty
  float fill = clamp((uCharge - 0.08) / 0.9, 0.0, 1.0);
  if (zone == ${Z.TINE}) {
    // Paint worn back to primer along the edges, a little.
    diffuseColor.rgb *= 0.93 + 0.1 * cgNoise(vOP * vec3(90.0, 90.0, 14.0));
  } else if (zone == ${Z.COLLAR}) {
    float i = clamp(floor((${(COLLARS.first - COLLARS.step / 2).toFixed(4)} - vOP.z) / ${(-COLLARS.step).toFixed(3)}), 0.0, 3.0);
    float f = clamp(fill * 4.0 - i, 0.0, 1.0);
    float full = smoothstep(0.85, 1.0, f);
    float beat = 0.5 + 0.5 * sin(uPhase * 5.0 - i * 1.6);
    glow += mix(uA, uB, 0.06 + 0.2 * full * beat) * gmask * (0.015 + 0.2 * f + 0.75 * full + 0.3 * uStreak * full * beat + 2.8 * flash);
  } else if (zone == ${Z.GAUGE}) {
    float s = clamp((0.006 - vOP.z) / 0.142, 0.0, 1.0);
    float seg = smoothstep(0.08, 0.16, abs(fract(s * 7.0) - 0.5) * -1.0 + 0.5);
    glow += mix(uA, uB, 0.06) * gmask * seg * (0.04 + 0.8 * step(s, fill)) + uB * 1.2 * flash;
  } else if (zone == ${Z.LINE}) {
    float s = clamp((0.165 - vOP.z) / 0.775, 0.0, 1.0);
    float on = 1.0 - smoothstep(fill * 1.03 - 0.025, fill * 1.03, s);
    float head = on * smoothstep(fill * 1.03 - 0.12, fill * 1.03, s) * step(fill, 0.995);
    float tick = smoothstep(0.05, 0.12, abs(fract(s * 22.0) - 0.5) * -1.0 + 0.5);
    float run = pow(0.5 + 0.5 * sin(s * 30.0 - uPhase * 6.0), 8.0) * uStreak;
    glow += mix(uA, uB, 0.05 + 0.6 * head + 0.4 * run) * gmask * tick * (on * (0.7 + 0.4 * head + 0.3 * run) + 2.2 * flash);
  } else if (zone == ${Z.RING}) {
    glow += mix(uA, uB, 0.5) * gmask * (0.05 + 0.6 * fill * fill + 0.4 * uStreak + 4.0 * uFire);
  } else if (zone == ${Z.CAP}) {
    glow += mix(uA, uB, 0.05) * gmask * (0.02 + 0.75 * fill * fill) * (0.55 + 0.45 * smoothstep(0.3, 0.7, fract(vOP.z * 60.0)));
  }
`;

// The note: a standing wave either side of the rod, one loop per gap between
// collars; tall when full, wild just after the shot.
const WAVE = /* glsl */ `
  float fill = clamp((uCharge - 0.08) / 0.9, 0.0, 1.0);
  float z = mix(-0.31, -0.83, t);
  float s = id < 0.5 ? 1.0 : -1.0;
  float swing = mix(sin(uPhase * 9.0), 0.8, uCalm);
  float shot = exp(-uShot * 6.0) * step(uShot, 0.9) * (1.0 - uCalm);
  float reach = smoothstep(t - 0.05, t + 0.05, fill * 1.1);
  float amp = 0.004 + 0.017 * fill + 0.006 * uStreak + 0.014 * shot;
  float y = sin((z + 0.31) * 31.416) * amp * swing * s * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t);
  p = vec3(0.012 * s, ${GAP_Y.toFixed(3)} + y, z);
  w = 0.0042 + 0.002 * shot;
  col = mix(uA, uB, 0.3 + 0.5 * shot) * (0.9 + 0.8 * uStreak + 2.0 * shot);
  a = max(reach * (0.25 + 0.75 * fill), shot);
`;

export const buildFork: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('fork', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'fork', vert: VERT, frag: FRAG }));
  if (lod === 'high') rig.add(strips(rig.drive, { key: 'fork', count: 2, segs: 48, path: WAVE, core: 2.4 }));
  return rig.instance();
};
