import type { Part } from '../body';
import { B } from '../rig';
import { Build, R, drum, eye, frontOf, hose, loft, move, panel, pill, pod, slab, resize, wrap, type Ring, type RobotDef } from './kit';

// A — Chunk. A bulldog built like a digger: bare steel jaw with two teeth, a
// frown for a brow, painted plates bolted over an iron chassis, rams down the
// backs of its legs, fists and toecaps a size too big.

const PI = Math.PI;
const SKULL: Ring[] = [
  [1.478, 0.14, 0.12, 4],
  [1.498, 0.188, 0.165, 4.4],
  [1.56, 0.202, 0.19, 4.6],
  [1.642, 0.197, 0.19, 4.6],
  [1.71, 0.189, 0.183, 4.4],
  [1.75, 0.168, 0.162, 4],
  [1.772, 0.12, 0.115, 3.4],
];
const HULL: Ring[] = [
  [1.105, 0.142, 0.118, 3.6],
  [1.14, 0.165, 0.142, 4],
  [1.26, 0.181, 0.156, 4.2, 0, -0.004],
  [1.39, 0.182, 0.148, 4],
  [1.446, 0.15, 0.116, 3.6],
  [1.505, 0.092, 0.082, 3],
];
const PELVIS: Ring[] = [
  [0.825, 0.08, 0.08, 3],
  [0.86, 0.138, 0.12, 3.6],
  [0.95, 0.17, 0.138, 4],
  [1.01, 0.166, 0.134, 4],
  [1.022, 0.14, 0.115, 3.6],
];
const THIGH: Ring[] = [
  [0.56, 0.06, 0.066, 3, 0.106],
  [0.6, 0.062, 0.074, 3.4, 0.106],
  [0.8, 0.074, 0.09, 3.6, 0.109],
  [0.92, 0.07, 0.08, 3, 0.106],
];
const SHIN: Ring[] = [
  [0.1, 0.064, 0.07, 3.4, 0.112],
  [0.18, 0.06, 0.074, 3.4, 0.111],
  [0.36, 0.074, 0.088, 3.6, 0.115],
  [0.46, 0.076, 0.088, 3.6, 0.115],
  [0.478, 0.066, 0.07, 3.2, 0.114],
];
const FORE: Ring[] = [
  [0.888, 0.056, 0.058, 3, 0.235],
  [0.91, 0.068, 0.07, 3.4, 0.235],
  [1.0, 0.078, 0.08, 3.6, 0.238],
  [1.09, 0.078, 0.08, 3.4, 0.238],
  [1.13, 0.05, 0.052, 2.8, 0.235],
];

function* parts(): Generator<void, Part[]> {
  const k = new Build();

  // Head
  k.add(B.neck, hose(0, 0.005, 1.43, 1.56, 0.07, 2, 0.14, 10), R.rubber);
  k.add(B.head, loft(SKULL, 14), R.paint);
  yield;
  k.add(B.head, wrap(SKULL.slice(2, 4), PI - 1.02, PI + 1.02, 0.006, 10, (_, v) => 1.572 + v * 0.07), R.glass);
  k.lr(B.head, eye(0.08, 1.634, 0.092, 0.092, 5, (x, y) => frontOf(SKULL, x, Math.min(y, 1.642)) - 0.012, (x) => 0.42 + x * 0.34, 14), R.eye);
  // Brow: one plate, cut to a V so it frowns.
  k.lr(B.head, move(pill(0.1, 1.708, -0.18, 0.222, 0.052, 0.085, 0.014, 10, 6), 0.12, -0.1, 0.13, [0.02, 1.697, -0.185]), R.paint);
  yield;
  // Jaw: a digger bucket, wider than the skull, with two teeth.
  k.add(B.head, loft([[1.476, 0.15, 0.08, 4, 0, -0.122], [1.492, 0.19, 0.114, 5, 0, -0.13], [1.55, 0.203, 0.122, 5.4, 0, -0.137], [1.572, 0.195, 0.114, 5, 0, -0.133]], 14, 0.5), R.steel);
  k.lr(B.head, pill(0.115, 1.588, -0.236, 0.046, 0.052, 0.03, 0.009, 8, 4), R.bone);
  // Ears: hinge bolts, holding the jaw on.
  k.lr(B.head, drum('x', 0.212, 1.6, 0.02, 0.062, 0.058, 0.046, 8), R.iron);
  yield;
  k.lr(B.head, drum('x', 0.24, 1.6, 0.02, 0.034, 0.03, 0.014, 6), R.steel);
  k.add(B.head, pill(0, 1.62, 0.184, 0.2, 0.09, 0.03, 0.01, 10, 6), R.iron); // vent at the back
  // A carry handle on top; it folds away under a hat.
  k.add(B.crest, slab([[-0.1, 1.752], [-0.078, 1.8], [0.078, 1.8], [0.1, 1.752], [0.072, 1.752], [0.06, 1.778], [-0.06, 1.778], [-0.072, 1.752]], 0, 0.052, 0.004), R.steel);
  yield;

  // Trunk: iron, with a breastplate cut to the belly, flank plates and a hatch.
  k.add(B.chest, loft(HULL, 12, 0.5), R.iron);
  k.plate(B.chest, panel(HULL, PI - 1.28, PI + 1.28, (t) => 1.225 - 0.09 * (1 - Math.abs(t * 2 - 1)), 1.425, { off: 0.024, seg: 8, rows: 2, bevel: 0.009 }));
  k.plate(B.chest, panel(HULL, -1.12, 1.12, 1.16, 1.425, { off: 0.026, seg: 6, rows: 2, bevel: 0.009 }));
  yield;
  k.add(B.chest, drum('z', 0, 1.315, -0.184, 0.07, 0.062, 0.022, 8), R.steel);
  k.add(B.chest, drum('z', 0, 1.315, -0.198, 0.04, 0.036, 0.012, 10), R.light);
  k.add(B.spine, hose(0, 0, 0.98, 1.14, 0.15, 2, 0.09, 12), R.rubber);
  yield;
  k.add(B.hips, loft(PELVIS, 10, 0.5), R.iron);
  k.add(B.hips, pill(0, 0.985, -0.142, 0.11, 0.062, 0.03, 0.008, 8, 5), R.steel);
  k.plateLR(B.hips, panel(PELVIS, 0.6, 2.5, 0.875, (t) => 1.0 - Math.abs(t - 0.5) * 0.04, { off: 0.018, seg: 4, rows: 2 }));
  yield;

  // Shoulders: wedge plates that overhang the arm, with a bolt.
  k.lr(B.clavicleR, loft([[1.34, 0.066, 0.09, 5, 0.286], [1.452, 0.09, 0.1, 5, 0.256], [1.498, 0.076, 0.084, 5, 0.24], [1.508, 0.05, 0.06, 4, 0.23]], 12, 0.5), R.paint);
  k.lr(B.clavicleR, loft([[1.326, 0.06, 0.084, 5, 0.29], [1.35, 0.071, 0.095, 5, 0.285]], 12, 0.5), R.steel);
  k.lr(B.clavicleR, drum('x', 0.352, 1.4, 0, 0.03, 0.026, 0.02, 6), R.steel);
  yield;

  // Arms: a hose with a ram behind it, then plated forearms.
  k.lr(B.upperArmR, hose(0.236, -0.008, 1.1, 1.38, 0.058, 3, 0.14, 7, 0.03), R.rubber);
  k.lr(B.upperArmR, drum('z', 0, 0, 0, 0.02, 0.02, 0.17, 6).rotateX(PI / 2).translate(0.24, 1.23, 0.066), R.steel);
  k.lr(B.foreArmR, loft(FORE, 10, 0.5), R.iron);
  yield;
  k.plateLR(B.foreArmR, panel(FORE, -0.5, PI + 0.5, 0.95, (t) => 1.105 + 0.03 * Math.sin(t * PI), { off: 0.018, seg: 7, rows: 2, bevel: 0.009 }));
  k.lr(B.foreArmR, loft([[0.892, 0.074, 0.076, 3.6, 0.235], [0.906, 0.082, 0.084, 3.6, 0.235], [0.932, 0.082, 0.084, 3.6, 0.235]], 10, 0.5), R.steel);
  // Fists: light, so they show against the gun.
  k.lr(B.handR, loft([[0.728, 0.034, 0.058, 3, 0.2, -0.012], [0.748, 0.05, 0.08, 4, 0.208, -0.012], [0.83, 0.056, 0.086, 4, 0.23, -0.01], [0.89, 0.046, 0.062, 3, 0.236, 0]], 10), R.glove);
  yield;
  k.lr(B.handR, move(pill(0.192, 0.83, -0.09, 0.05, 0.09, 0.048, 0.016, 8, 3), 0.25, 0, 0.2, [0.192, 0.85, -0.08]), R.glove);
  k.lr(B.handR, pill(0.278, 0.822, -0.01, 0.034, 0.07, 0.126, 0.01, 8, 5), R.paint);
  yield;

  // Legs: thigh plates, steel knees, shin plates that flare to the knee, a ram
  // behind each, and steel toecaps.
  k.lr(B.thighR, loft(THIGH, 10, 0.5), R.iron);
  k.plateLR(B.thighR, panel(THIGH, 0.95, PI + 1.0, (t) => 0.605 + 0.03 * Math.abs(t * 2 - 1), 0.88, { off: 0.022, seg: 6, rows: 2, bevel: 0.009 }));
  k.lr(B.thighR, hose(0.104, 0, 0.45, 0.6, 0.066, 2, 0.14, 8), R.rubber);
  yield;
  k.lr(B.shinR, loft([[0.45, 0.05, 0.03, 4, 0.116, -0.092], [0.475, 0.062, 0.042, 4.4, 0.116, -0.098], [0.535, 0.058, 0.04, 4.4, 0.114, -0.092], [0.56, 0.036, 0.024, 4, 0.113, -0.08]], 8, 0.5), R.steel);
  k.lr(B.shinR, loft(SHIN, 10, 0.5), R.iron);
  k.plateLR(B.shinR, panel(SHIN, 0.75, PI + 1.4, 0.165, (t) => 0.43 + 0.035 * Math.sin(t * PI), { off: 0.024, seg: 7, rows: 3, bevel: 0.009 }));
  yield;
  k.lr(B.shinR, drum('z', 0, 0, 0, 0.022, 0.022, 0.2, 7).rotateX(PI / 2).translate(0.12, 0.3, 0.1), R.steel);
  k.lr(B.footR, loft([[0.03, 0.098, 0.18, 3.8, 0.124, -0.056], [0.09, 0.098, 0.178, 3.6, 0.124, -0.056], [0.14, 0.09, 0.13, 3.2, 0.124, -0.02], [0.17, 0.076, 0.09, 3, 0.12, 0.004]], 10, 0.5), R.iron);
  k.lr(B.footR, pod([[0, 0.1, 0.058, 4, 0, 0], [0.09, 0.104, 0.064, 4, 0, 0], [0.13, 0.092, 0.05, 3.6, 0, 0.008], [0.145, 0.07, 0.032, 3, 0, 0.018]], 0.125, 0.074, -0.118, 10), R.paint);
  yield;
  k.lr(B.footR, loft([[0, 0.099, 0.194, 4, 0.125, -0.066], [0.036, 0.105, 0.2, 4, 0.125, -0.066]], 10, 0.5), R.rubber);
  // Drawn a size up, then brought to Classic's outline.
  return resize(k.parts, {
    [B.head]: { s: 0.77, at: [0, 1.785, 0], up: 0.01 },
    [B.crest]: { s: 0.77, at: [0, 1.785, 0], up: 0.01 },
    [B.clavicleR]: { s: 0.86, at: [0.25, 1.46, 0] },
    [B.chest]: { s: [0.98, 1, 0.94], at: [0, 1.3, 0] },
    [B.foreArmR]: { s: [0.82, 1, 0.78], at: [0.235, 1, 0] },
    [B.handR]: { s: [0.7, 0.68, 0.61], at: [0.232, 0.875, 0] },
    [B.thighR]: { s: [0.95, 1, 0.92], at: [0.1, 0.7, 0] },
    [B.shinR]: { s: [0.79, 1, 0.74], at: [0.1, 0.3, 0] },
    [B.footR]: { s: [0.76, 0.95, 0.72], at: [0.1, 0, 0] },
  });
}

export const CHUNK: RobotDef = {
  parts,
};
