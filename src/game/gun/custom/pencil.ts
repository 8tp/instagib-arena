import * as THREE from 'three';
import type { CustomGunBuild } from './types';
import { BARREL_Y, GunRig, PAL, Parts, addGrip, bolts, cached, chamferBox, cylZ, fxMesh, lathe, modelBody, motes, mountPad, stations, surfaceMaterial, type GunBody, type Lod, type PartOpts, type V3 } from './kit';

// ─────────────────────────────────────────────────────────────────────────
// CARPENTER (the Top Shelf, level 10): a big yellow pencil. Six sides, a gold band, a
// crimped ferrule and a used eraser towards the shooter. A steel sharpener rides on the
// barrel: every shot blunts the point, the sharpener turns, peels one shaving and pushes
// the lead out again. A folding rule under the barrel fills with the charge, in chalk-line
// blue, and the bubble of the level on top comes to rest in the middle when it is ready.
// Draws: body · shaving · dust = 3.
// ─────────────────────────────────────────────────────────────────────────

const Z = { POINT: 1, SHARPENER: 2, RULE: 3, LEVEL: 4, PAINT: 5, WOOD: 6, ERASER: 7, BOARD: 8 } as const;
const R = 0.05; // the pencil, over its edges
const FLAT = R * Math.cos(Math.PI / 6);
const CONE = { z0: -0.69, z1: -0.862, r1: 0.0125 } as const;
const coneZ = (r: number) => CONE.z0 + ((R - r) / (R - CONE.r1)) * (CONE.z1 - CONE.z0);
const SHARP = -0.6; // the middle of the sharpener
const RULE = { z0: -0.2, z1: -0.68 } as const;
const VIAL = { y: BARREL_Y + 0.0665, z: 0.012, half: 0.034 } as const;

// Six flat sides, cut off by the cone: that is what gives the paint its scallops.
function hexagon(z0: number, per: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = 6 * per;
  const at = (i: number): [V3, V3] => {
    const a = (i / n) * Math.PI * 2;
    const side = (Math.floor(i / per) + 0.5) * (Math.PI / 3);
    const r = FLAT / Math.cos(a - side);
    return [[Math.sin(a) * r, Math.cos(a) * r, z0], [Math.sin(a) * r, Math.cos(a) * r, coneZ(r)]];
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = at(i);
    // (The end of a side is a corner: it belongs to the side before it.)
    const last = (i + 1) % per === 0;
    const e = ((i + 1) / n) * Math.PI * 2;
    const [c, d] = last ? ([[Math.sin(e) * R, Math.cos(e) * R, z0], [Math.sin(e) * R, Math.cos(e) * R, coneZ(R)]] as [V3, V3]) : at(i + 1);
    pos.push(...a, ...d, ...b, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function* buildBody(lod: Lod): Generator<void, GunBody> {
  const hi = lod === 'high';
  const S = hi ? 36 : 12;
  const p = new Parts();
  const PAINT: PartOpts = { pal: PAL.BODY, rough: 0.26, metal: 0.02, zone: Z.PAINT };
  const BRASS: PartOpts = { pal: PAL.METAL_LT, rough: 0.27, metal: 0.95 };
  const DARK: PartOpts = { pal: PAL.METAL, rough: 0.5, metal: 0.4 };
  const STEEL: PartOpts = { col: 0xc3c9d1, rough: 0.28, metal: 0.9, zone: Z.SHARPENER };
  const WOOD: PartOpts = { col: 0xe0ac6c, rough: 0.78, metal: 0, zone: Z.WOOD };
  const RUBBER: PartOpts = { col: 0x1a2230, rough: 0.85, metal: 0 };
  const axis = { at: [0, BARREL_Y, 0] as V3 };

  // The pencil: paint, wood, lead.
  p.add(hexagon(0.088, hi ? 8 : 2), { ...PAINT, ...axis, flat: true });
  yield;
  p.add(lathe([[CONE.r1, CONE.z1], [R + 0.0002, CONE.z0]], S), { ...WOOD, ...axis });
  p.add(lathe(hi ? [[0, -0.9], [0.0026, -0.899], [0.0044, -0.894], [CONE.r1 + 0.0006, CONE.z1 - 0.0005], [CONE.r1 - 0.003, -0.82]] : [[0, -0.9], [CONE.r1 + 0.0006, CONE.z1], [CONE.r1 - 0.003, -0.83]], hi ? 24 : 8), { col: 0x2b2f38, rough: 0.34, metal: 0.55, zone: Z.POINT, glow: 1, ...axis });
  yield;
  // The gold bands under the ferrule, the ferrule itself with its crimps, the eraser.
  for (const [z, h] of [[0.07, 0.006], [0.054, 0.0025]]) p.add(lathe([[R + 0.0004, z - h], [R + 0.0012, z - h * 0.6], [R + 0.0012, z + h * 0.6], [R + 0.0004, z + h]], S), { ...BRASS, ...axis });
  const crimp: [number, number][] = [[0.049, 0.08], [0.0535, 0.083]];
  if (hi) for (let i = 0; i < 4; i++) crimp.push([0.0535, 0.0905 + i * 0.013], [0.0505, 0.0935 + i * 0.013], [0.0505, 0.0965 + i * 0.013], [0.0535, 0.0995 + i * 0.013]);
  crimp.push([0.0535, 0.146], [0.0545, 0.1485], [0.052, 0.151], [0.046, 0.151]);
  p.add(lathe(crimp, S), { ...BRASS, ...axis });
  yield;
  if (hi) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; p.add(chamferBox(0.0055, 0.0045, 0.012, 0.0015), { ...BRASS, at: [Math.sin(a) * 0.0525, BARREL_Y + Math.cos(a) * 0.0525, 0.1405], rot: [0, 0, -a] }); }
  p.add(lathe(hi ? [[0.047, 0.146], [0.0485, 0.156], [0.0485, 0.18], [0.0455, 0.1905], [0.038, 0.1965], [0.02, 0.199], [0, 0.1995]] : [[0.047, 0.146], [0.0485, 0.18], [0.036, 0.197], [0, 0.1995]], S), { col: 0xf08a86, rough: 0.9, metal: 0, zone: Z.ERASER, ...axis });
  yield;

  // The sharpener: a block with grooved flanks round the barrel, its blade and the screw.
  const s = SHARP;
  p.add(lathe([[0.051, s - 0.046], [0.0605, s - 0.044], [0.0635, s - 0.038], [0.0635, s - 0.024], [0.059, s - 0.02], [0.059, s + 0.02], [0.0635, s + 0.024], [0.0635, s + 0.038], [0.0605, s + 0.044], [0.051, s + 0.046]], S), { ...STEEL, ...axis });
  if (hi) for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; p.add(chamferBox(0.006, 0.006, 0.034, 0.0018), { ...STEEL, at: [Math.sin(a) * 0.0605, BARREL_Y + Math.cos(a) * 0.0605, s], rot: [0, 0, -a] }); }
  yield;
  p.add(chamferBox(0.05, 0.009, 0.07, 0.002), { ...STEEL, col: 0xe6eaf0, rough: 0.16, at: [0.006, BARREL_Y + 0.0665, s - 0.002], rot: [0, 0.16, -0.12], flat: true });
  p.add(lathe([[0, 0.0055], [0.0085, 0.0045], [0.01, 0], [0.01, -0.004]], hi ? 18 : 6), { ...STEEL, col: 0xd9a441, at: [0.006, BARREL_Y + 0.0715, s], rot: [-Math.PI / 2, 0, 0] });
  if (hi) p.add(chamferBox(0.016, 0.002, 0.0026, 0.0006), { ...STEEL, col: 0x3a2a12, at: [0.006, BARREL_Y + 0.0768, s], rot: [0, 0.7, 0] });
  yield;

  // The folding rule under it, and its brass hinges.
  p.add(chamferBox(0.013, 0.042, RULE.z0 - RULE.z1, 0.002), { col: 0xf2dfae, rough: 0.6, metal: 0, zone: Z.RULE, glow: 1, at: [0, BARREL_Y - 0.069, (RULE.z0 + RULE.z1) / 2], flat: true });
  for (const z of [RULE.z1 + 0.004, -0.36]) p.add(chamferBox(0.0165, 0.045, 0.03, 0.003), { ...BRASS, at: [0, BARREL_Y - 0.069, z] });
  if (hi) for (const z of [RULE.z1 + 0.004, -0.36]) bolts(p, [[-0.0085, BARREL_Y - 0.069, z]], 0.007, '-x', BRASS);
  yield;
  for (const z of [-0.665, -0.4]) p.add(chamferBox(0.022, 0.034, 0.018, 0.004), { ...DARK, at: [0, BARREL_Y - 0.05, z] });

  // Chin and grip.
  // (High over the trigger: Chunk's finger is a thick one. The guard hangs from a foot.)
  p.add(stations([[0.13, 0.054, 0.048, -0.03], [-0.2, 0.054, 0.048, -0.03]], 0.012), { ...DARK, zone: Z.PAINT, rough: 0.42, metal: 0.1 });
  p.add(chamferBox(0.018, 0.02, 0.022, 0.004), { ...BRASS, at: [0, -0.059, -0.064] });
  const mount = mountPad(p, { face: [-0.074, -0.022, -0.05], h: 0.05, depth: 0.04, pad: DARK, rim: BRASS, hi });
  yield;
  addGrip(p, { grip: RUBBER, guard: BRASS, hi });
  yield;
  p.add(stations([[-0.185, 0.07, 0.052, -0.0465], [-0.32, 0.064, 0.05, -0.0445]], 0.014), RUBBER);

  // The level on top: a glass vial in a brass cradle.
  p.add(chamferBox(0.086, 0.012, 0.03, 0.004), { ...BRASS, at: [0, VIAL.y - 0.0125, VIAL.z] });
  for (const x of [-1, 1]) p.add(chamferBox(0.01, 0.027, 0.027, 0.005), { ...BRASS, at: [x * 0.0395, VIAL.y - 0.001, VIAL.z] });
  yield;
  p.add(cylZ(0.0115, 0.0115, VIAL.half * 2, hi ? 22 : 8), { col: 0xc6e83a, rough: 0.08, metal: 0, zone: Z.LEVEL, glow: 1, at: [0, VIAL.y, VIAL.z], rot: [0, Math.PI / 2, 0] });

  // Stock: a plank, and an eraser as the butt, red for pencil and blue for ink.
  p.add(chamferBox(0.026, 0.05, 0.27, 0.006), { ...WOOD, col: 0xc98f52, zone: Z.BOARD, at: [0, -0.034, 0.23], flat: true });
  p.add(chamferBox(0.03, 0.056, 0.022, 0.004), { ...BRASS, at: [0, -0.034, 0.345] });
  yield;
  if (hi) for (const z of [0.16, 0.29]) bolts(p, [[-0.0135, -0.034, z]], 0.0065, '-x', BRASS);
  p.add(stations([[0.335, 0.044, 0.1, -0.03], [0.4, 0.056, 0.148, -0.03]], 0.012), { col: 0x2b5fb4, rough: 0.88, metal: 0, zone: Z.ERASER, flat: true });
  p.add(stations([[0.4, 0.056, 0.148, -0.03], [0.436, 0.058, 0.156, -0.032]], 0.012), { col: 0xe4655c, rough: 0.88, metal: 0, zone: Z.ERASER, flat: true });
  yield;
  return { geo: yield* p.merge(`pencil-${lod}`), mount };
}
const bodyOf = modelBody('pencil', buildBody);

const VERT = /* glsl */ `
  if (vZone == ${Z.POINT}) {
    // Shot away, and pushed out again as the sharpener goes round.
    cgOff.z = 0.03 * (1.0 - smoothstep(0.25, 0.92, uCharge));
  } else if (vZone == ${Z.SHARPENER}) {
    float turn = -12.56637 * (1.0 - pow(1.0 - clamp((uCharge - 0.06) / 0.86, 0.0, 1.0), 2.0));
    float c = cos(turn), s = sin(turn);
    cgR = mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
    cgPivot = vec3(0.0, ${BARREL_Y.toFixed(3)}, 0.0);
  }
`;

const FRAG = /* glsl */ `
  float flash = uFire * uFire * uFire;
  float fill = clamp((uCharge - 0.05) / 0.92, 0.0, 1.0);
  if (zone == ${Z.PAINT}) {
    // A little worn where hands have been; the maker's stripes on the sides you see.
    float wear = cgNoise(vOP * vec3(90.0, 90.0, 30.0));
    diffuseColor.rgb *= 0.94 + 0.1 * wear;
    roughnessFactor += 0.16 * step(0.72, wear);
  } else if (zone == ${Z.WOOD} || zone == ${Z.BOARD}) {
    float grain = cgNoise(vOP * (zone == ${Z.WOOD} ? vec3(150.0, 150.0, 16.0) : vec3(60.0, 130.0, 9.0)));
    diffuseColor.rgb *= 0.78 + 0.34 * grain;
    // What the blade left: fine rings on the cone.
    if (zone == ${Z.WOOD}) diffuseColor.rgb *= 0.95 + 0.07 * sin(vOP.z * 900.0);
  } else if (zone == ${Z.POINT}) {
    glow += mix(uA, uB, 0.25) * smoothstep(-0.872, -0.9, vOP.z) * (0.25 * fill + 0.5 * uStreak) + uB * 3.0 * flash;
  } else if (zone == ${Z.ERASER}) {
    float n = cgNoise(vOP * 210.0) * 0.6 + cgNoise(vOP * 60.0) * 0.4;
    diffuseColor.rgb *= 0.86 + 0.24 * n;
    // Used on one side: smudged with lead.
    if (vOP.z < 0.25) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.15), 0.62 * smoothstep(0.182, 0.199, vOP.z + 0.16 * (vOP.x * 0.6 + vOP.y - ${BARREL_Y.toFixed(3)})) * smoothstep(0.3, 0.75, n));
  } else if (zone == ${Z.RULE}) {
    // Marks: millimetres are too fine, so halves, fives and tens. They fill rear to front.
    float side = step(0.6, abs(vON.x));
    float z = (${RULE.z0.toFixed(3)} - vOP.z) / 0.012;
    float y = (vOP.y - ${(BARREL_Y - 0.069).toFixed(4)}) / 0.021;
    float id = floor(z);
    float ten = step(mod(id, 5.0), 0.5);
    float mark = (1.0 - smoothstep(0.1, 0.17, abs(fract(z) - 0.5))) * step(mix(0.45, -0.1, ten), y) * side;
    float on = 1.0 - smoothstep(fill - 0.012, fill, (${RULE.z0.toFixed(3)} - vOP.z) / ${(RULE.z0 - RULE.z1).toFixed(3)});
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.04, 0.035), mark * (1.0 - on));
    diffuseColor.rgb = mix(diffuseColor.rgb, uA * 0.5, mark * on);
    float line = (1.0 - smoothstep(0.05, 0.13, abs(y + 0.62))) * side;
    glow += (mark * 0.75 + line * 0.9) * on * mix(uA, uB, 0.12 + 0.5 * uStreak) * (0.8 + 0.4 * uStreak) + uB * mark * 1.6 * flash;
  } else if (zone == ${Z.LEVEL}) {
    // The bubble: off to one side after a shot, and home when it is ready.
    float off = (1.0 - smoothstep(0.1, 0.97, uCharge)) * 0.021 * cos(uCharge * 9.0);
    vec2 q = vec2((vOP.x - off) / 0.0098, (vOP.y - ${VIAL.y.toFixed(4)} - 0.0075) / 0.0085);
    float b = length(q);
    float marks = 1.0 - smoothstep(0.0007, 0.0012, abs(abs(vOP.x) - 0.0118));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 1.0, 0.72), (1.0 - smoothstep(0.82, 0.92, b)));
    diffuseColor.rgb *= 1.0 - 0.75 * (smoothstep(0.78, 0.9, b) * (1.0 - smoothstep(0.98, 1.1, b)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), marks);
    glow += diffuseColor.rgb * (0.22 + 0.1 * step(0.995, uCharge));
  }
`;

// One shaving: a cone peeled in a spiral, the edge still painted.
const curl = () => cached('pencil-curl', () => {
  const [n, m] = [46, 3];
  const [pos, uv, idx]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * Math.PI * 3.6;
    for (let j = 0; j <= m; j++) {
      const v = j / m;
      const r = 0.016 + 0.014 * t + 0.017 * v;
      const wave = 0.0028 * v * Math.sin(a * 6);
      pos.push(Math.cos(a) * (r + wave), Math.sin(a) * (r + wave), 0.024 * t - 0.012 * v);
      uv.push(t, v);
      if (i < n && j < m) { const q = i * (m + 1) + j; idx.push(q, q + m + 1, q + 1, q + 1, q + m + 1, q + m + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, SHARP), 0.6);
  g.userData.shared = true;
  return g;
});
const CURL_VERT = /* glsl */ `
  float k = max(0.0, uShot - 0.05);
  // It grows out of the blade, hangs on for a moment, then drops and turns over.
  float grown = clamp(k / 0.34, 0.0, 1.0);
  float free = max(0.0, k - 0.36);
  float spin = -k * 9.0;
  p.xy = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * p.xy;
  float tip = free * 4.0;
  p.yz = mat2(cos(tip), sin(tip), -sin(tip), cos(tip)) * p.yz;
  p *= (0.35 + 0.65 * grown) * (1.0 - smoothstep(0.3, 0.46, free));
  p += vec3(0.074 + 0.03 * grown + free * 0.16, ${(BARREL_Y + 0.05).toFixed(3)} + 0.02 * grown + free * 0.22 - free * free * 2.4, ${SHARP.toFixed(3)} + free * 0.1);
  if (uShot > 0.95) p = vec3(0.0, 0.0, 10.0);
`;
const CURL_FRAG = /* glsl */ `
  float k = max(0.0, uShot - 0.05);
  if (vUv.x > clamp(k / 0.34, 0.0, 1.0)) discard;
  float grain = cgNoise(vec3(vUv.x * 70.0, vUv.y * 7.0, 3.0));
  vec3 wood = vec3(0.79, 0.5, 0.24) * (0.8 + 0.3 * grain);
  col = mix(wood, uC, step(0.8, vUv.y + 0.06 * sin(vUv.x * 68.0)));
  col *= 0.42 + 0.62 * abs(dot(normalize(vN), normalize(vec3(0.3, 0.8, 0.5))));
  a = 1.0;
`;

const DUST = /* glsl */ `
  float k = uShot;
  float ang = seed.x * 6.283;
  float out1 = 1.0 - exp(-k * 8.0);
  vec3 dir = vec3(cos(ang) * (0.4 + seed.y * 0.5), sin(ang) * 0.45 + 0.1, -0.3 * seed.z);
  p = vec3(0.0, ${BARREL_Y.toFixed(3)}, -0.88) + dir * out1 * 0.1 - vec3(0.0, 0.25 * k * k, 0.0);
  size = 0.005 + 0.004 * seed.z;
  col = (seed.y < 0.4 ? vec3(0.75, 0.48, 0.24) : (seed.y < 0.7 ? uC : uA)) * 1.2;
  a = step(k, 0.7) * (1.0 - smoothstep(0.2, 0.65, k)) * (1.0 - uCalm);
`;

export const buildPencil: CustomGunBuild = ({ lod, finish }) => {
  const rig = new GunRig('pencil', lod, finish);
  const body = bodyOf(lod);
  rig.trackerMount = body.mount;
  rig.body(body.geo, surfaceMaterial(rig.drive, { key: 'pencil', vert: VERT, frag: FRAG }));
  if (lod === 'high') {
    rig.add(fxMesh(rig.drive, curl(), { key: 'pencil-curl', vert: CURL_VERT, frag: CURL_FRAG, premultiplied: true, depthWrite: true }));
    rig.add(motes(rig.drive, { key: 'pencil', count: 20, motion: DUST, soft: 1.5 }));
  }
  return rig.instance();
};
