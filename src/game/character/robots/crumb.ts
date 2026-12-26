import type { Part } from '../body';
import { B } from '../rig';
import { Build, R, drum, eye, hose, loft, move, panel, pill, resize, type Ring, type RobotDef } from './kit';

// Crumb. A shop toaster drafted into the arena: steel ends, a slot with the
// slice sunk in it, two hard little lamps under one brow bar, enamel plates
// bolted over an iron pot, gooseneck limbs.

const PI = Math.PI;
const BOX: Ring[] = [
  [1.482, 0.168, 0.13, 5, 0, 0.006],
  [1.496, 0.19, 0.158, 6, 0, 0.006],
  [1.622, 0.191, 0.167, 6, 0, 0.006],
  [1.7, 0.189, 0.16, 6, 0, 0.006],
  [1.728, 0.18, 0.146, 5, 0, 0.006],
  [1.74, 0.16, 0.122, 4.6, 0, 0.006],
];
const POT: Ring[] = [
  [1.02, 0.12, 0.105, 3.2],
  [1.05, 0.155, 0.13, 3.6],
  [1.14, 0.174, 0.146, 3.8],
  [1.3, 0.176, 0.142, 3.8],
  [1.426, 0.158, 0.122, 3.6],
  [1.505, 0.088, 0.08, 3],
];
const PELVIS: Ring[] = [
  [0.825, 0.08, 0.08, 3],
  [0.86, 0.142, 0.118, 3.4],
  [0.95, 0.166, 0.13, 3.6],
  [1.01, 0.158, 0.126, 3.6],
  [1.025, 0.13, 0.105, 3.2],
];
const THIGH: Ring[] = [
  [0.63, 0.072, 0.076, 3, 0.105],
  [0.66, 0.08, 0.086, 3.4, 0.106],
  [0.84, 0.084, 0.09, 3.4, 0.108],
  [0.93, 0.07, 0.078, 3, 0.104],
];
const SHIN: Ring[] = [
  [0.1, 0.066, 0.072, 3.2, 0.106],
  [0.14, 0.074, 0.08, 3.6, 0.108],
  [0.3, 0.066, 0.074, 3.4, 0.107],
  [0.43, 0.064, 0.072, 3.4, 0.106],
  [0.45, 0.052, 0.058, 3, 0.105],
];
const FORE: Ring[] = [
  [0.89, 0.05, 0.052, 3, 0.235],
  [0.91, 0.062, 0.064, 3.4, 0.235],
  [1.05, 0.066, 0.068, 3.4, 0.236],
  [1.13, 0.05, 0.052, 2.8, 0.235],
];

function* parts(): Generator<void, Part[]> {
  const k = new Build();

  // Head
  k.add(B.neck, hose(0, 0.004, 1.43, 1.59, 0.062, 2, 0.16, 9), R.hose);
  k.add(B.head, loft(BOX, 14), R.paint);
  yield;
  k.lr(B.head, loft([[1.482, 0.014, 0.134, 5, 0.19, 0.006], [1.496, 0.022, 0.162, 6, 0.196, 0.006], [1.706, 0.022, 0.162, 6, 0.194, 0.006], [1.735, 0.014, 0.14, 5, 0.182, 0.006]], 9, 0.5), R.steel);
  k.lr(B.head, drum('x', 0.222, 1.6, 0.006, 0.04, 0.036, 0.016, 6), R.iron);
  yield;
  k.add(B.head, pill(0, 1.739, 0.006, 0.26, 0.018, 0.092, 0.005, 8, 6), R.steel); // slot
  // Face: lamps sunk in one dark plate, a brow bar cut to a frown, a vent below.
  k.add(B.head, pill(0, 1.616, -0.156, 0.34, 0.1, 0.024, 0.008, 10, 7), R.iron);
  k.lr(B.head, drum('z', 0.082, 1.612, -0.17, 0.052, 0.047, 0.03, 10), R.steel);
  yield;
  k.lr(B.head, eye(0.082, 1.612, 0.08, 0.08, 2.4, () => -0.189, (x) => 0.3 + x * 0.34, 14), R.eye);
  k.lr(B.head, move(pill(0.092, 1.672, -0.17, 0.2, 0.034, 0.058, 0.01, 10, 6), 0, 0, 0.16, [0.02, 1.66, -0.17]), R.paint);
  k.add(B.head, pill(0, 1.519, -0.156, 0.24, 0.05, 0.026, 0.007, 10, 7), R.iron);
  yield;
  for (const x of [-0.06, 0, 0.06]) k.add(B.head, pill(x, 1.519, -0.17, 0.014, 0.036, 0.01, 0.003, 6, 5), R.steel);
  // The slice, sunk to its crust; it goes when a hat goes on.
  k.add(B.crest, pill(0, 1.748, 0.006, 0.2, 0.034, 0.05, 0.01, 10, 5), R.crust);
  k.add(B.crest, pill(0, 1.7655, 0.006, 0.176, 0.004, 0.034, 0.001, 8, 5), R.toast);
  yield;

  // Trunk: an iron pot with enamel plates front and back, one gauge.
  k.add(B.chest, loft(POT, 12, 0.5), R.iron);
  k.plate(B.chest, panel(POT, PI - 1.28, PI + 1.28, (t) => 1.075 + 0.04 * Math.abs(t * 2 - 1), 1.4, { off: 0.024, seg: 7, rows: 2, bevel: 0.01 }));
  k.plate(B.chest, panel(POT, -1.16, 1.16, (t) => 1.1 + 0.03 * Math.abs(t * 2 - 1), 1.4, { off: 0.024, seg: 6, rows: 2, bevel: 0.01 }));
  yield;
  k.add(B.chest, drum('z', 0, 1.27, -0.176, 0.062, 0.056, 0.02, 10), R.steel);
  k.add(B.chest, drum('z', 0, 1.27, -0.188, 0.042, 0.04, 0.006, 10), R.light);
  k.add(B.chest, move(pill(0, 1.285, -0.193, 0.01, 0.052, 0.005, 0.002, 4, 6), 0, 0, -0.7, [0, 1.27, -0.193]), R.rubber);
  yield;
  k.add(B.spine, hose(0, 0, 0.985, 1.07, 0.138, 1, 0.1, 12), R.hose);
  k.add(B.hips, loft(PELVIS, 12, 0.5), R.iron);
  k.add(B.hips, pill(0, 0.985, -0.132, 0.11, 0.056, 0.026, 0.008, 8, 5), R.steel);
  yield;
  k.plateLR(B.hips, panel(PELVIS, 0.5, 2.6, 0.87, 0.998, { off: 0.018, seg: 4, rows: 2 }));
  yield;

  // Arms: goosenecks out of enamel caps, plated gauntlets with a steel cuff.
  k.lr(B.clavicleR, loft([[1.345, 0.066, 0.078, 3.4, 0.28], [1.37, 0.074, 0.086, 3.6, 0.278], [1.45, 0.068, 0.078, 3.6, 0.252], [1.488, 0.044, 0.054, 3, 0.232]], 12, 0.5), R.paint);
  k.lr(B.clavicleR, loft([[1.33, 0.068, 0.08, 3.4, 0.283], [1.352, 0.0745, 0.0865, 3.6, 0.281]], 12, 0.5), R.steel);
  k.lr(B.upperArmR, hose(0.235, 0, 1.1, 1.38, 0.058, 3, 0.16, 7, 0.03), R.hose);
  yield;
  k.lr(B.foreArmR, loft(FORE, 10, 0.5), R.iron);
  k.plateLR(B.foreArmR, panel(FORE, -0.5, PI + 0.5, 0.94, 1.11, { off: 0.016, seg: 7, rows: 2, bevel: 0.009 }));
  k.lr(B.foreArmR, loft([[0.89, 0.056, 0.058, 3.4, 0.235], [0.902, 0.066, 0.068, 3.6, 0.235], [0.926, 0.066, 0.068, 3.6, 0.235]], 10, 0.5), R.steel);
  yield;
  k.lr(B.handR, loft([[0.752, 0.024, 0.044, 3, 0.206, -0.012], [0.772, 0.038, 0.062, 3.6, 0.214, -0.012], [0.84, 0.041, 0.066, 3.6, 0.23, -0.009], [0.89, 0.036, 0.05, 3, 0.235, 0]], 10), R.glove);
  k.lr(B.handR, move(pill(0.204, 0.844, -0.07, 0.04, 0.076, 0.038, 0.012, 7, 3), 0.25, 0, 0.2, [0.204, 0.855, -0.062]), R.glove);
  k.lr(B.handR, pill(0.268, 0.836, -0.009, 0.024, 0.06, 0.092, 0.008, 7, 5), R.paint);
  yield;

  // Legs: gooseneck knees, plated thighs, bell gaiters, steel-capped boots.
  k.lr(B.thighR, hose(0.104, 0, 0.47, 0.68, 0.066, 2, 0.16, 8), R.hose);
  k.lr(B.thighR, loft(THIGH, 10, 0.5), R.iron);
  k.plateLR(B.thighR, panel(THIGH, 0.75, PI + 1.05, 0.655, 0.9, { off: 0.018, seg: 6, rows: 2, bevel: 0.009 }));
  yield;
  k.lr(B.shinR, loft([[0.45, 0.04, 0.024, 3.4, 0.107, -0.07], [0.472, 0.052, 0.036, 3.8, 0.107, -0.074], [0.53, 0.05, 0.036, 3.8, 0.106, -0.07], [0.552, 0.03, 0.022, 3.4, 0.106, -0.062]], 8, 0.5), R.steel);
  k.lr(B.shinR, loft(SHIN, 10, 0.5), R.iron);
  k.plateLR(B.shinR, panel(SHIN, 0.55, PI + 1.35, 0.125, 0.435, { off: 0.018, seg: 7, rows: 2, bevel: 0.009 }));
  yield;
  k.lr(B.footR, loft([[0.03, 0.078, 0.146, 3.4, 0.11, -0.046], [0.085, 0.078, 0.142, 3.2, 0.11, -0.044], [0.13, 0.068, 0.1, 3, 0.108, -0.014], [0.16, 0.056, 0.066, 2.8, 0.106, 0.004]], 10, 0.5), R.iron);
  k.lr(B.footR, loft([[0.03, 0.082, 0.05, 3.4, 0.11, -0.148], [0.07, 0.083, 0.05, 3.2, 0.11, -0.146], [0.092, 0.06, 0.032, 3, 0.11, -0.136]], 10, 0.6), R.paint);
  k.lr(B.footR, loft([[0, 0.08, 0.15, 3.4, 0.11, -0.048], [0.034, 0.085, 0.155, 3.4, 0.11, -0.048]], 10, 0.5), R.rubber);
  // Drawn a size up, then brought to Classic's outline.
  return resize(k.parts, {
    [B.head]: { s: 0.82, at: [0, 1.785, 0], up: 0.032 },
    [B.crest]: { s: 0.82, at: [0, 1.785, 0], up: 0.032 },
    [B.foreArmR]: { s: [0.98, 1, 0.92], at: [0.235, 1, 0] },
    [B.handR]: { s: [0.9, 0.9, 0.84], at: [0.232, 0.875, 0] },
    [B.shinR]: { s: [0.98, 1, 0.84], at: [0.1, 0.3, 0] },
    [B.footR]: { s: [0.96, 1, 0.96], at: [0.1, 0, 0] },
  });
}

export const CRUMB: RobotDef = {
  parts,
};
