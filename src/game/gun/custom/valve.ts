import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CustomGunBuild } from './types';
import {
  BARREL_Y, GunRig, PAL, Parts, addGrip, bolts, cached, chamferBox, cylZ, fxMesh, lathe, modelBody, mountPad, stations,
  surfaceMaterial, torusZ, type GunBody, type Lod, type PartOpts,
} from './kit';

// ─────────────────────────────────────────────────────────────────────────
// VALVE AMP (epic) — an old amplifier that learned to shoot. Oxblood enamel and
// champagne trim; four glass valves stand along the barrel and warm up one after
// the other, so the reload is on top of the gun where the shooter looks. A round
// meter tipped back at the shooter kicks with the shot and climbs again.
// Draws: body · glass = 2 (third person: 1).
// ─────────────────────────────────────────────────────────────────────────

const Z = { WIRE: 1, TUBE: 2, FACE: 3, NEEDLE: 4, RING: 5, GRILLE: 6 } as const;
const VALVES = { first: -0.35, step: -0.105, n: 4 } as const; // rear → front
const METER = { y: 0.085, z: 0.128, r: 0.038, tilt: -0.5 } as const;
const BASE_Y = 0.046;

const up = (r0: number, r1: number, y0: number, y1: number, z: number, seg: number, open = false) => new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, open).translate(0, (y0 + y1) / 2, z);

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 24 : 9;
  const p = new Parts();
  const ENAMEL: PartOpts = { pal: PAL.BODY, rough: 0.36, metal: 0.05 };
  const TRIM: PartOpts = { pal: PAL.METAL_LT, rough: 0.36, metal: 0.85 };
  const DARK: PartOpts = { pal: PAL.METAL, rough: 0.5, metal: 0.6 };
  const RUBBER: PartOpts = { col: 0x17130f, rough: 0.85, metal: 0 };

  // Receiver: a rounded loaf in enamel on a bright tray, with a speaker grille.
  p.add(stations([[0.12, 0.074, 0.076, 0.03], [0.09, 0.092, 0.094, 0.032], [-0.19, 0.092, 0.094, 0.032], [-0.24, 0.076, 0.078, 0.03]], 0.022), { ...ENAMEL, flat: true });
  p.add(stations([[0.135, 0.084, 0.018, -0.024], [-0.25, 0.084, 0.018, -0.024]], 0.006), { ...TRIM, flat: true });
  yield;
  p.add(chamferBox(0.058, 0.006, 0.17, 0.002), { ...DARK, zone: Z.GRILLE, at: [0, 0.0795, -0.075], flat: true });
  const mount = mountPad(p, { face: [-0.056, 0.006, -0.06], h: 0.052, depth: 0.024, pad: DARK, rim: TRIM, hi });
  yield;
  if (hi) {
    // Two knobs on the far flank.
    for (const z of [-0.02, -0.1]) p.add(new THREE.CylinderGeometry(0.012, 0.014, 0.012, 14).rotateZ(-Math.PI / 2), { ...TRIM, at: [0.05, 0.03, z] });
  }
  yield;
  addGrip(p, { grip: RUBBER, guard: TRIM, hi });

  // Meter: tipped back so the shooter reads it.
  const rot: [number, number, number] = [METER.tilt, 0, 0];
  const at: [number, number, number] = [0, METER.y, METER.z];
  p.add(lathe([[0, -0.05], [METER.r - 0.004, -0.05], [METER.r + 0.006, -0.012], [METER.r + 0.006, 0.004], [METER.r, 0.007], [METER.r - 0.002, 0.001]], S), { ...TRIM, at, rot });
  yield;
  p.add(new THREE.CircleGeometry(METER.r, S), { col: 0xf0dfb4, rough: 0.5, metal: 0, zone: Z.FACE, glow: 1, at, rot });
  // The needle turns in the meter's own plane; the hook tips it with the dial.
  p.add(chamferBox(0.0036, METER.r * 1.15, 0.0024, 0.0008), { col: 0x7c1512, rough: 0.5, metal: 0, zone: Z.NEEDLE, at: [0, METER.y + METER.r * 0.22, METER.z + 0.004], flat: true });
  yield;
  p.add(cylZ(0.006, 0.006, 0.006, 10), { ...DARK, at: [0, METER.y - 0.0135, METER.z + 0.011], rot });

  // Barrel: an enamel trough with bright lips.
  p.add(stations([[-0.23, 0.07, 0.056, 0.004], [-0.71, 0.062, 0.05, 0.006], [-0.735, 0.046, 0.038, 0.008]], 0.013), { ...ENAMEL, flat: true });
  yield;
  for (const sx of [-1, 1]) p.add(chamferBox(0.006, 0.01, 0.46, 0.002), { ...TRIM, at: [sx * 0.034, 0.03, -0.475], flat: true });
  for (let i = 0; i < VALVES.n; i++) {
    const z = VALVES.first + VALVES.step * i;
    p.add(up(0.035, 0.035, BASE_Y - 0.02, BASE_Y - 0.004, z, S), TRIM);
    p.add(up(0.03, 0.028, BASE_Y - 0.004, BASE_Y + 0.01, z, S), { ...DARK, rough: 0.4 });
    if (hi) {
      // Inside the glass: a plate, and the wire that warms.
      p.add(up(0.0125, 0.0125, BASE_Y + 0.012, BASE_Y + 0.046, z, 8), { col: 0x3b3f46, rough: 0.35, metal: 0.8, zone: Z.TUBE, glow: 0.5, at: [0, 0, 0] });
      for (const [dx, dz] of [[-0.0175, 0], [0.0175, 0], [0, 0.0175], [0, -0.0175]]) p.add(up(0.0028, 0.0028, BASE_Y + 0.01, BASE_Y + 0.051, z + dz, 5), { col: 0x2a1c12, rough: 0.5, metal: 0.2, zone: Z.WIRE, glow: 1, at: [dx, 0, 0] });
      p.add(up(0.0205, 0.0205, BASE_Y + 0.051, BASE_Y + 0.0535, z, 12), { col: 0x3b3f46, rough: 0.35, metal: 0.8, zone: Z.TUBE, glow: 0.7 });
    } else {
      p.add(up(0.029, 0.024, BASE_Y + 0.01, BASE_Y + 0.068, z, 8), { col: 0x20262c, rough: 0.12, metal: 0, zone: Z.WIRE, glow: 1 });
    }
    yield;
  }
  // Muzzle: a dark nozzle in one bright collar.
  p.add(lathe([[0.026, -0.9], [0.038, -0.9], [0.043, -0.888], [0.047, -0.8], [0.04, -0.72], [0, -0.72]], S), { ...DARK, at: [0, BARREL_Y - 0.004, 0] });
  p.add(lathe([[0.044, -0.8], [0.056, -0.793], [0.056, -0.762], [0.044, -0.755]], S), { ...TRIM, at: [0, BARREL_Y - 0.004, 0] });
  yield;
  p.add(torusZ(0.031, 0.006, 6, S), { col: 0x2a160c, rough: 0.4, metal: 0, zone: Z.RING, glow: 1, at: [0, BARREL_Y - 0.004, -0.902] });
  p.add(stations([[-0.19, 0.064, 0.04, -0.044], [-0.32, 0.058, 0.034, -0.042]], 0.011), RUBBER);
  yield;

  // Stock: two bright rods into an enamel butt.
  for (const y of [0.016, -0.046]) p.add(cylZ(0.0115, 0.0115, 0.25, hi ? 10 : 6), { ...TRIM, at: [0, y, 0.24] });
  p.add(stations([[0.335, 0.046, 0.112, -0.018], [0.41, 0.054, 0.146, -0.024]], 0.017), { ...ENAMEL, flat: true });
  yield;
  p.add(chamferBox(0.052, 0.148, 0.024, 0.01), { ...RUBBER, at: [0, -0.024, 0.422] });
  if (hi) bolts(p, [[-0.047, 0.055, 0.075], [-0.047, 0.055, -0.18]], 0.004, '-x', TRIM);
  return { geo: yield* p.merge(`valve-${lod}`), mount };
}
const bodyOf = modelBody('valve', buildBody);

// The four glass envelopes, one geometry.
function glassGeo(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const pts = ([[0.024, 0.01], [0.031, 0.019], [0.0315, 0.046], [0.028, 0.06], [0.016, 0.071], [0.005, 0.075], [0.004, 0.082], [0, 0.0835]] as const).map(([r, y]) => new THREE.Vector2(r, BASE_Y + y));
  for (let i = 0; i < VALVES.n; i++) g.push(new THREE.LatheGeometry(pts, 22).translate(0, 0, VALVES.first + VALVES.step * i));
  const m = mergeGeometries(g, false);
  g.forEach((x) => x.dispose());
  m.computeBoundingSphere();
  m.userData.shared = true;
  return m;
}

// How warm the valve at z is: rear first.
const WARM = /* glsl */ `
  float vlFill() { return clamp((uCharge - 0.08) / 0.9, 0.0, 1.0); }
  float vlWarm(float z) {
    float i = clamp(floor((${(VALVES.first - VALVES.step / 2).toFixed(4)} - z) / ${(-VALVES.step).toFixed(3)}), 0.0, 3.0);
    return clamp(vlFill() * 4.0 - i, 0.0, 1.0);
  }
`;

const VERT = /* glsl */ `
  if (vZone == ${Z.NEEDLE}) {
    // Low left to high right with the charge; a shot throws it over first.
    float kick = exp(-uShot * 7.0) * step(uShot, 1.0) * (1.0 - uCalm);
    float jit = (1.0 - uCalm) * (0.025 + 0.05 * uStreak) * sin(uTime * 17.0);
    float ang = mix(0.85, -0.85, clamp((uCharge - 0.08) / 0.9, 0.0, 1.0)) - 0.4 * kick + jit;
    // Spin about the pin, then tip back with the dial about its centre.
    vec3 pin = vec3(0.0, ${(METER.y - METER.r * 0.4).toFixed(4)}, ${(METER.z + 0.004).toFixed(4)});
    vec3 mid = vec3(0.0, ${METER.y.toFixed(4)}, ${METER.z.toFixed(4)});
    mat3 tip = cgRotX(${METER.tilt.toFixed(3)});
    cgR = tip * cgRotZ(ang);
    cgPivot = pin;
    cgOff = tip * (pin - mid) + mid - pin;
  }
`;

const FRAG = /* glsl */ `
  float flash = uFire * uFire * uFire * uFire; // over at once: an empty gun looks empty
  float fill = vlFill();
  if (zone == ${Z.WIRE} || zone == ${Z.TUBE}) {
    float f = vlWarm(vOP.z);
    float full = smoothstep(0.8, 1.0, f);
    float hum = 0.92 + 0.08 * sin(uPhase * 11.0 + vOP.z * 40.0) * (1.0 - uCalm);
    glow += mix(uA, uB, 0.3 * full + 0.4 * flash) * gmask * (0.02 + 0.3 * f + 0.9 * full * hum + 0.4 * uStreak * full + 3.0 * flash);
  } else if (zone == ${Z.FACE}) {
    vec2 q = vec2(vOP.x, (vOP.y - ${METER.y.toFixed(4)}) / ${Math.cos(METER.tilt).toFixed(4)}) / ${METER.r.toFixed(4)};
    vec2 d = q + vec2(0.0, 0.4);
    float r = length(d);
    float a = atan(d.x, d.y);
    float arc = step(1.0, r) * step(r, 1.1) * step(abs(a), 0.86);
    float tick = step(0.86, r) * step(r, 1.1) * step(abs(fract(a * 3.5 + 0.5) - 0.5), 0.09) * step(abs(a), 0.92);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.03, 0.02), max(arc * 0.8, tick));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.03, 0.02), arc * step(0.5, a));
    glow += vec3(1.0, 0.72, 0.36) * diffuseColor.rgb * gmask * (0.01 + 0.3 * fill + 0.2 * step(0.995, fill) + 0.4 * flash);
  } else if (zone == ${Z.RING}) {
    glow += mix(uA, uB, 0.5) * gmask * (0.05 + 0.5 * fill * fill + 0.4 * uStreak + 4.0 * uFire);
  } else if (zone == ${Z.GRILLE}) {
    float s = step(0.6, fract(vOP.z * 78.0));
    diffuseColor.rgb = mix(vec3(0.004), uL * 0.55, s);
    // Behind the bars the works warm up, back to front.
    float w = clamp(fill * 1.25 - clamp((0.01 - vOP.z) / 0.17, 0.0, 1.0) * 0.25, 0.0, 1.0);
    glow += uA * (1.0 - s) * (0.01 + 0.5 * w * w + 0.2 * uStreak + 1.5 * flash);
  }
`;

// Glass: a rim that catches the light, and the warmth inside showing through.
const GLASS = /* glsl */ `
  float f = vlWarm(vP.z);
  float full = smoothstep(0.8, 1.0, f);
  float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float shine = smoothstep(0.93, 1.0, dot(normalize(vN), normalize(vec3(-0.45, 0.75, 0.5))));
  col = vec3(0.5, 0.56, 0.6) * (edge * 0.42 + shine * 0.5);
  col += mix(uA, uB, 0.12) * (0.06 * f + full * (0.4 + 0.35 * edge) + 0.15 * uStreak * full + 0.9 * uFire * uFire * uFire * uFire);
  a = 0.1 + 0.4 * edge;
`;

export const buildValve: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('valve', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'valve', vert: VERT, frag: FRAG, fragPars: WARM }));
  if (lod === 'high') rig.add(fxMesh(rig.drive, cached('valve-glass', glassGeo), { key: 'valve-glass', frag: GLASS, pars: WARM, premultiplied: true, side: THREE.FrontSide }));
  return rig.instance();
};
