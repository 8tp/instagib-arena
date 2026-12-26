import * as THREE from 'three';
import { BARREL_Y, COIL_COUNT, COIL_R, COIL_Z, CORE_R, CORE_Y, CORE_Z, GunBuilder, MOVE, PART, WINDOW_Z, chamferBox, latheZ, stationPrism, type GunLod, type V3 } from './gun-geometry';

// ─────────────────────────────────────────────────────────────────────────
// The standard railgun: a dark receiver with a painted shoulder plate, a
// charge window in each flank, a breech on top that slides back over a hot
// chamber, heat sinks in front of it, a pump under the barrel, and four coils
// round an open-top accelerator ending in a pronged emitter.
//
// The first-person view looks at it from above, behind and to the left: the
// left shoulder plate, the breech, the window and the coils carry the look.
// Moving parts are tagged with `b.moving(...)`; see MOVE in gun-geometry.ts.
// ─────────────────────────────────────────────────────────────────────────

const X_AXIS: V3 = [0, 0, Math.PI / 2];

// Rotate a model-space offset by an Euler (parts placed along a tilted member).
function along(origin: V3, rot: V3, local: V3): V3 {
  const v = new THREE.Vector3(...local).applyEuler(new THREE.Euler(...rot));
  return [origin[0] + v.x, origin[1] + v.y, origin[2] + v.z];
}

function screw(b: GunBuilder, pos: V3, rot: V3, r = 0.0032) {
  const n = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...rot));
  const at = (d: number): V3 => [pos[0] + n.x * d, pos[1] + n.y * d, pos[2] + n.z * d];
  b.put(PART.RUBBER, new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.001, 10), at(0), rot, 'none');
  b.put(PART.METAL_LT, new THREE.CylinderGeometry(r * 0.86, r, 0.0026, 6), at(0.0012), rot, 'none');
}

function receiver(b: GunBuilder, hi: boolean) {
  const P = PART;
  // The dark block, tapering into the barrel mount.
  b.put(P.BODY, stationPrism([
    [0.14, 0.088, 0.092, 0.012],
    [0.09, 0.1, 0.106, 0.016],
    [-0.17, 0.1, 0.106, 0.016],
    [-0.245, 0.084, 0.09, 0.026],
  ], 0.014));
  // The spine the moving parts sit on.
  b.put(P.METAL, stationPrism([
    [0.13, 0.05, 0.03, 0.079],
    [-0.205, 0.05, 0.03, 0.079],
    [-0.24, 0.044, 0.022, 0.076],
  ], 0.006));
  // Shoulder plates, leaning in from flank to spine: a painted one in front and
  // a bare one behind it, with a gap between them and their own screws.
  const lean = 0.62;
  for (const sx of [-1, 1]) {
    const rot: V3 = [0, 0, -sx * lean];
    const at = (z: number): V3 => [sx * 0.0415, 0.0815, z];
    if (hi) {
      b.put(P.METAL, stationPrism([
        [0.115, 0.034, 0.008, 0],
        [0.1, 0.044, 0.011, 0],
        [-0.034, 0.044, 0.011, 0],
      ], 0.0032), at(0), rot);
      b.put(P.PAINT, stationPrism([
        [-0.042, 0.044, 0.011, 0],
        [-0.17, 0.044, 0.011, 0],
        [-0.232, 0.026, 0.008, 0],
      ], 0.0032), at(0), rot);
      for (const z of [0.088, -0.022, -0.054, -0.166]) screw(b, along(at(z), rot, [sx * 0.012, 0.0056, 0]), rot, 0.0028);
    } else {
      b.put(P.PAINT, stationPrism([
        [0.115, 0.036, 0.009, 0],
        [0.1, 0.044, 0.011, 0],
        [-0.17, 0.044, 0.011, 0],
        [-0.232, 0.026, 0.008, 0],
      ], 0.0032), at(0), rot);
    }
  }
  // Flanks: the charge window in a deep bezel, a lit strip under the plate,
  // vents, and the access plate the kill counter bolts to (TRACKER_MOUNT).
  const wz = (WINDOW_Z[0] + WINDOW_Z[1]) / 2;
  const wl = WINDOW_Z[0] - WINDOW_Z[1];
  for (const sx of [-1, 1]) {
    b.put(P.WINDOW, new THREE.BoxGeometry(0.006, 0.034, wl), [sx * 0.0485, 0.036, wz], undefined, 'none');
    b.put(P.GLOW, new THREE.BoxGeometry(0.004, 0.004, 0.23), [sx * 0.0505, 0.0635, -0.065], undefined, 'none');
    if (!hi) continue;
    b.put(P.METAL_LT, chamferBox(0.01, 0.008, wl + 0.022, 0.0028), [sx * 0.0505, 0.0565, wz]);
    b.put(P.METAL_LT, chamferBox(0.01, 0.008, wl + 0.022, 0.0028), [sx * 0.0505, 0.0155, wz]);
    b.put(P.METAL_LT, chamferBox(0.01, 0.034, 0.009, 0.0028), [sx * 0.0505, 0.036, WINDOW_Z[0] + 0.0065]);
    b.put(P.METAL_LT, chamferBox(0.01, 0.034, 0.009, 0.0028), [sx * 0.0505, 0.036, WINDOW_Z[1] - 0.0065]);
    for (let i = 0; i < 3; i++) {
      b.put(P.VENT, chamferBox(0.004, 0.036, 0.008, 0.0015), [sx * 0.0495, 0.036, -0.17 - i * 0.02], [0.25, 0, 0]);
      b.put(P.METAL, chamferBox(0.007, 0.04, 0.005, 0.0015), [sx * 0.0495, 0.036, -0.18 - i * 0.02], [0.25, 0, 0]);
    }
    b.put(P.METAL, chamferBox(0.003, 0.028, 0.136, 0.0012), [sx * 0.0505, -0.012, -0.035]);
    for (const [y, z] of [[-0.003, 0.027], [-0.003, -0.097], [-0.021, 0.027], [-0.021, -0.097]] as const) {
      b.put(P.METAL_LT, new THREE.CylinderGeometry(0.0024, 0.0024, 0.0028, 6), [sx * 0.052, y, z], X_AXIS, 'none');
    }
    for (const [y, z] of [[0.036, 0.074], [-0.016, 0.076], [-0.016, -0.204]] as const) screw(b, [sx * 0.05, y, z], [0, 0, -sx * Math.PI / 2], 0.0042);
  }
}

// Top: the breech block over its chamber, and the heat sinks in front.
function top(b: GunBuilder, hi: boolean) {
  const P = PART;
  if (!hi) {
    b.put(P.METAL_LT, chamferBox(0.034, 0.024, 0.08, 0.005), [0, 0.102, 0.012]);
    b.put(P.VENT, chamferBox(0.05, 0.014, 0.145, 0.004), [0, 0.099, -0.122]);
    return;
  }
  // Chamber: hot while the breech is open.
  b.put(P.VENT, chamferBox(0.03, 0.006, 0.07, 0.002), [0, 0.0945, 0.0]);
  for (const sx of [-1, 1]) {
    b.put(P.METAL, chamferBox(0.007, 0.014, 0.168, 0.002), [sx * 0.0215, 0.0995, 0.05]);
    b.put(P.METAL_LT, chamferBox(0.0036, 0.003, 0.164, 0.001), [sx * 0.0215, 0.1075, 0.05]);
  }
  // Rear stop with a notch sight.
  b.put(P.METAL, chamferBox(0.05, 0.02, 0.012, 0.003), [0, 0.1, 0.132]);
  for (const sx of [-1, 1]) b.put(P.METAL_LT, chamferBox(0.01, 0.012, 0.011, 0.002), [sx * 0.0125, 0.114, 0.132]);
  b.moving(MOVE.BREECH, () => {
    b.put(P.METAL_LT, stationPrism([
      [0.056, 0.034, 0.02, 0.105],
      [0.046, 0.034, 0.026, 0.106],
      [-0.022, 0.034, 0.026, 0.106],
      [-0.036, 0.03, 0.014, 0.101],
    ], 0.0045));
    // Grip serrations and a painted cap.
    for (let i = 0; i < 4; i++) b.put(P.RUBBER, chamferBox(0.035, 0.0225, 0.0032, 0.001), [0, 0.1085, 0.049 - i * 0.0078]);
    b.put(P.PAINT, chamferBox(0.022, 0.004, 0.036, 0.0014), [0, 0.1195, -0.004]);
    // Charging handle, out to the left where the shooter sees it.
    b.put(P.METAL_LT, new THREE.CylinderGeometry(0.0046, 0.0046, 0.036, 10), [-0.03, 0.1145, 0.03], X_AXIS, 'none');
    b.put(P.RUBBER, chamferBox(0.022, 0.0165, 0.0165, 0.005), [-0.056, 0.1145, 0.03]);
  });
  // Heat sinks: a hot plate with fins standing on it.
  b.put(P.VENT, chamferBox(0.048, 0.006, 0.15, 0.002), [0, 0.0945, -0.121]);
  b.moving(MOVE.FINS, () => {
    for (let i = 0; i < 9; i++) b.put(P.VENT, chamferBox(0.05, 0.017, 0.0056, 0.0015), [0, 0.1035, -0.052 - i * 0.0172]);
    for (const sx of [-1, 1]) b.put(P.METAL, chamferBox(0.0055, 0.012, 0.152, 0.0016), [sx * 0.0265, 0.103, -0.121]);
  });
}

function rear(b: GunBuilder, hi: boolean, seg: number) {
  const P = PART;
  // Capacitor in a strut cage.
  const z0 = 0.14;
  const z1 = 0.27;
  const y = 0.014;
  b.lathe(P.CAP, [[0, z0], [0.03, z0], [0.03, z1], [0, z1]], seg, y);
  for (const [a, c] of [[z0 - 0.006, z0 + 0.024], [z1 - 0.024, z1 + 0.006]] as const) {
    b.lathe(P.METAL, [[0, a], [0.042, a], [0.05, a + 0.008], [0.05, c - 0.008], [0.042, c], [0, c]], seg, y);
    if (hi) b.lathe(P.METAL_LT, [[0.0495, a + 0.011], [0.0525, a + 0.013], [0.0525, c - 0.013], [0.0495, c - 0.011]], seg, y);
  }
  const struts = hi ? 6 : 3;
  for (let i = 0; i < struts; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / struts;
    b.put(P.METAL_LT, chamferBox(0.012, 0.01, z1 - z0 - 0.034, 0.003), [Math.cos(a) * 0.037, y + Math.sin(a) * 0.037, (z0 + z1) / 2], [0, 0, a - Math.PI / 2]);
  }
  // Skeletal stock.
  b.put(P.CARBON, chamferBox(0.032, 0.03, 0.17, 0.006), [0, 0.042, 0.358]);
  b.put(P.CARBON, stationPrism([[0.16, 0.032, 0.038, -0.058], [0.42, 0.032, 0.032, -0.088]], 0.006));
  b.put(P.METAL, chamferBox(0.048, 0.18, 0.008, 0.003), [0, -0.025, 0.419]);
  b.put(P.RUBBER, chamferBox(0.044, 0.17, 0.032, 0.01), [0, -0.025, 0.438]);
  b.put(P.PAINT, stationPrism([
    [0.29, 0.038, 0.016, 0.063],
    [0.32, 0.042, 0.022, 0.066],
    [0.4, 0.042, 0.022, 0.066],
    [0.412, 0.036, 0.016, 0.063],
  ], 0.005));
  if (!hi) return;
  for (const [py, pz] of [[0.042, 0.405], [-0.084, 0.405]] as const) {
    b.put(P.METAL_LT, new THREE.CylinderGeometry(0.0045, 0.0045, 0.038, 8), [0, py, pz], X_AXIS, 'none');
  }
  // A power lead from the capacitor over the shoulder into the receiver.
  const lead = new THREE.CatmullRomCurve3([[-0.03, 0.05, 0.262], [-0.054, 0.07, 0.235], [-0.056, 0.078, 0.18], [-0.036, 0.066, 0.128]].map((p) => new THREE.Vector3(...(p as V3))));
  b.put(P.RUBBER, new THREE.TubeGeometry(lead, 14, 0.0062, 8), undefined, undefined, 'none');
  b.put(P.METAL_LT, new THREE.CylinderGeometry(0.009, 0.009, 0.014, 10), [-0.03, 0.049, 0.262], [0, 0, 0.7], 'none');
}

// Grip, guard and trigger: where the right hand goes.
function handle(b: GunBuilder, hi: boolean) {
  const P = PART;
  const rot: V3 = [-0.24, 0, 0]; // the base sits back, toward the palm
  const at: V3 = [0, -0.142, 0.098];
  b.put(P.RUBBER, stationPrism([[0.13, 0.066, 0.05, -0.06], [0.03, 0.066, 0.05, -0.06]], 0.012));
  if (hi) {
    const grip = stationPrism([
      [-0.1, 0.056, 0.086, 0.004],
      [-0.08, 0.06, 0.084, 0.002],
      [-0.02, 0.063, 0.078, -0.002],
      [0.05, 0.059, 0.074, 0.0],
      [0.1, 0.056, 0.07, 0.0],
    ], 0.014);
    grip.rotateX(-Math.PI / 2); // built along Z, stood up
    b.put(P.RUBBER, grip, at, rot);
    b.put(P.METAL, chamferBox(0.036, 0.165, 0.006, 0.002), along(at, rot, [0, 0, 0.041]), rot);
    for (const sx of [-1, 1]) b.put(P.METAL_LT, new THREE.CylinderGeometry(0.0034, 0.0034, 0.003, 6), along(at, rot, [sx * 0.0305, 0.045, 0.008]), X_AXIS, 'none');
  } else {
    b.put(P.RUBBER, chamferBox(0.06, 0.2, 0.08, 0.014), at, rot);
  }
  b.put(P.PAINT, chamferBox(0.064, 0.014, 0.09, 0.005), along(at, rot, [0, -0.104, 0.002]), rot);
  b.put(P.METAL, chamferBox(0.014, 0.008, 0.11, 0.003), [0, -0.098, -0.006]);
  b.put(P.METAL, chamferBox(0.014, 0.06, 0.01, 0.003), [0, -0.07, -0.06]);
  b.moving(MOVE.TRIGGER, () => b.put(P.METAL_LT, hi ? chamferBox(0.01, 0.036, 0.01, 0.0025) : new THREE.BoxGeometry(0.01, 0.036, 0.01), [0, -0.064, 0.0], [0.24, 0, 0]));
}

// The pump: a ribbed sleeve on two rods under the barrel mount.
function pump(b: GunBuilder, hi: boolean) {
  const P = PART;
  if (hi) for (const sx of [-1, 1]) b.put(P.METAL_LT, new THREE.CylinderGeometry(0.0062, 0.0062, 0.24, 8), [sx * 0.02, -0.036, -0.27], [Math.PI / 2, 0, 0], 'none');
  b.moving(MOVE.PUMP, () => {
    b.put(P.CARBON, stationPrism([
      [-0.186, 0.07, 0.046, -0.05],
      [-0.2, 0.08, 0.056, -0.052],
      [-0.335, 0.078, 0.054, -0.051],
      [-0.352, 0.068, 0.044, -0.049],
    ], 0.013));
    if (!hi) return;
    for (let i = 0; i < 6; i++) b.put(P.RUBBER, chamferBox(0.084, 0.044, 0.009, 0.0035), [0, -0.057, -0.215 - i * 0.021]);
    b.put(P.METAL_LT, chamferBox(0.082, 0.06, 0.007, 0.0028), [0, -0.051, -0.196]);
    b.put(P.METAL_LT, chamferBox(0.078, 0.056, 0.007, 0.0028), [0, -0.0505, -0.342]);
  });
}

function barrel(b: GunBuilder, hi: boolean, seg: number) {
  const P = PART;
  // Mount collar where the barrel leaves the receiver.
  b.lathe(P.METAL, [[0.03, -0.3], [0.058, -0.3], [0.065, -0.29], [0.065, -0.246], [0.056, -0.236], [0.022, -0.236]], seg);
  if (hi) {
    b.lathe(P.METAL_LT, [[0.064, -0.284], [0.068, -0.28], [0.068, -0.256], [0.064, -0.252]], seg);
    b.put(P.METAL, chamferBox(0.016, 0.008, 0.022, 0.002), [0, BARREL_Y + 0.069, -0.268]);
    b.put(P.METAL_LT, chamferBox(0.004, 0.014, 0.007, 0.0012), [0, BARREL_Y + 0.079, -0.268]);
  }
  // The energy core, in an open-top channel: two side walls on a keel.
  b.lathe(P.CORE, [[0, CORE_Z[0]], [CORE_R, CORE_Z[0]], [CORE_R, CORE_Z[1]], [0, CORE_Z[1]]], hi ? 14 : 8, CORE_Y);
  const s0 = -0.246;
  const s1 = -0.772;
  const sl = s0 - s1;
  const sc = (s0 + s1) / 2;
  for (const sx of [-1, 1]) {
    b.put(P.METAL, chamferBox(0.015, 0.064, sl, 0.004), [sx * 0.027, BARREL_Y, sc]);
    if (!hi) continue;
    b.put(P.METAL_LT, chamferBox(0.01, 0.005, sl - 0.012, 0.0016), [sx * 0.027, BARREL_Y + 0.0335, sc]);
    for (let i = 0; i < COIL_COUNT; i++) b.put(P.RUBBER, chamferBox(0.004, 0.028, 0.03, 0.0015), [sx * 0.0347, BARREL_Y - 0.002, COIL_Z[i] - 0.0475]);
  }
  b.put(P.METAL, chamferBox(0.054, 0.016, sl, 0.005), [0, BARREL_Y - 0.03, sc]);
  // Coils: a fixed housing, and a rotor of glowing band and six metal claws
  // that spins up as the coil charges and locks when it is full.
  const ring = hi ? 48 : 12;
  COIL_Z.forEach((c, i) => {
    b.lathe(P.METAL, hi ? [
      [0.052, c - 0.027], [0.057, c - 0.027], [0.062, c - 0.022], [0.062, c - 0.017], [0.058, c - 0.017],
      [0.058, c + 0.017], [0.062, c + 0.017], [0.062, c + 0.022], [0.057, c + 0.027], [0.052, c + 0.027],
      [0.052, c - 0.027],
    ] : [
      [0.052, c - 0.025], [0.063, c - 0.025], [0.063, c - 0.015], [0.059, c - 0.015],
      [0.059, c + 0.015], [0.063, c + 0.015], [0.063, c + 0.025], [0.052, c + 0.025],
    ], ring);
    b.moving(MOVE.COIL0 + i, () => {
      b.lathe(P.COIL0 + i, [[0.058, c - 0.016], [COIL_R, c - 0.012], [COIL_R, c + 0.012], [0.058, c + 0.016]], ring);
      const n = hi ? 6 : 0;
      for (let k = 0; k < n; k++) {
        const a = Math.PI / 2 + (k * Math.PI * 2) / n;
        b.put(P.METAL_LT, chamferBox(0.013, 0.008, 0.031, 0.0024), [Math.cos(a) * 0.0655, BARREL_Y + Math.sin(a) * 0.0655, c], [0, 0, a - Math.PI / 2]);
      }
    });
  });
  // Emitter: a shroud with hot slots, a glowing ring, three prongs.
  b.lathe(P.METAL, [[0.026, -0.872], [0.047, -0.872], [0.059, -0.861], [0.059, -0.795], [0.052, -0.777], [0.04, -0.766], [0.03, -0.766]], seg);
  if (hi) {
    b.lathe(P.METAL_LT, [[0.058, -0.812], [0.0615, -0.809], [0.0615, -0.797], [0.058, -0.794]], seg);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      b.put(P.VENT, chamferBox(0.003, 0.015, 0.034, 0.001), [Math.cos(a) * 0.0585, BARREL_Y + Math.sin(a) * 0.0585, -0.837], [0, 0, a]);
    }
  }
  b.put(P.RUBBER, latheZ([[0, -0.868], [0.027, -0.868]], seg), [0, BARREL_Y, 0], undefined, 'none');
  b.put(P.GLOW, new THREE.TorusGeometry(0.036, 0.006, 6, hi ? 40 : 12), [0, BARREL_Y, -0.873], undefined, 'none');
  b.moving(MOVE.PRONGS, () => {
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
      b.put(P.METAL_LT, chamferBox(0.015, 0.02, 0.13, 0.004), [Math.cos(a) * 0.054, BARREL_Y + Math.sin(a) * 0.054, -0.855], [0, 0, a - Math.PI / 2]);
    }
  });
}

export function buildStandard(lod: GunLod): THREE.BufferGeometry {
  const hi = lod === 'high';
  const seg = hi ? 32 : 10;
  const b = new GunBuilder();
  receiver(b, hi);
  top(b, hi);
  rear(b, hi, seg);
  handle(b, hi);
  pump(b, hi);
  barrel(b, hi, seg);
  return b.merge();
}
