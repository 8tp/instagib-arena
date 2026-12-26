import type { Part } from '../body';
import { B } from '../rig';
import { Build, R, drum, hose, loft, move, panel, pill, pod, slab, resize, wrap, type Ring, type RobotDef } from './kit';

// B — Dart. A racer that wears its boosters: teardrop helmet with a long tail,
// a jet on each shoulder and one in each calf, all pointing back. Plates are
// split down the middle over a dark suit.

const PI = Math.PI;
const HELM: Ring[] = [
  [1.545, 0.06, 0.075, 2.2, 0, -0.03],
  [1.572, 0.106, 0.128, 2.3, 0, -0.022],
  [1.63, 0.13, 0.168, 2.4, 0, -0.008],
  [1.69, 0.131, 0.178, 2.4, 0, 0.004],
  [1.745, 0.108, 0.156, 2.3, 0, 0.012],
  [1.782, 0.062, 0.1, 2.2, 0, 0.012],
  [1.795, 0.02, 0.04, 2, 0, 0.012],
];
const CHEST: Ring[] = [
  [1.17, 0.122, 0.09, 2.8],
  [1.25, 0.156, 0.115, 3, 0, -0.008],
  [1.36, 0.196, 0.13, 3.2, 0, -0.01],
  [1.43, 0.186, 0.114, 3.2],
  [1.468, 0.118, 0.086, 2.8],
];
const PELVIS: Ring[] = [
  [0.85, 0.075, 0.08, 3],
  [0.88, 0.13, 0.108, 3],
  [0.96, 0.17, 0.126, 3.2],
  [1.015, 0.152, 0.118, 3.2],
  [1.03, 0.115, 0.095, 3],
];
const THIGH: Ring[] = [
  [0.5, 0.058, 0.066, 2.6, 0.104],
  [0.62, 0.08, 0.08, 2.8, 0.109],
  [0.82, 0.098, 0.096, 3, 0.116],
  [0.93, 0.072, 0.084, 2.8, 0.106],
];
const CALF: Ring[] = [
  [0.12, 0.044, 0.052, 2.6, 0.106, 0.006],
  [0.19, 0.056, 0.074, 2.8, 0.11, 0.014],
  [0.34, 0.102, 0.116, 3.2, 0.126, 0.028],
  [0.45, 0.106, 0.116, 3.2, 0.127, 0.018],
  [0.53, 0.076, 0.09, 2.9, 0.117, -0.004],
];
const FORE: Ring[] = [
  [0.89, 0.05, 0.052, 2.6, 0.235],
  [0.93, 0.06, 0.062, 2.8, 0.236],
  [1.05, 0.08, 0.08, 2.8, 0.238, 0.004],
  [1.13, 0.062, 0.066, 2.6, 0.236, 0.004],
];

function* parts(): Generator<void, Part[]> {
  const k = new Build();

  // Head
  k.add(B.neck, hose(0, 0.006, 1.45, 1.575, 0.062, 2, 0.16, 9), R.rubber);
  k.add(B.head, loft(HELM, 16), R.paint);
  k.add(B.head, wrap(HELM.slice(1, 5), PI - 1.25, PI + 1.25, 0.005, 12, (a, v) => {
    const d = Math.abs(a - PI) / 1.25;
    return 1.592 + d * 0.05 + v * (0.112 - 0.062 * d);
  }), R.glass);
  yield;
  // The eye: one line, swept back like a wing.
  k.add(B.head, wrap(HELM.slice(1, 5), PI - 1.12, PI + 1.12, 0.009, 14, (a, v) => {
    const d = Math.abs(a - PI) / 1.12;
    return 1.62 + d * 0.056 + v * (0.056 - 0.038 * d);
  }, true), R.eye);
  k.add(B.head, loft([[1.535, 0.03, 0.03, 3, 0, -0.105], [1.55, 0.058, 0.05, 3, 0, -0.118], [1.592, 0.068, 0.05, 3, 0, -0.142], [1.604, 0.05, 0.03, 3, 0, -0.146]], 10), R.steel);
  k.add(B.head, wrap(HELM.slice(0, 3), -1.5, 1.5, 0.004, 10), R.iron); // nape guard
  yield;
  // Tail: lifts off the brow and sweeps back (crest bone: hats replace it).
  k.add(B.crest, slab([[-0.165, 1.738], [-0.1, 1.784], [0, 1.802], [0.11, 1.794], [0.2, 1.762], [0.262, 1.706], [0.256, 1.688], [0.17, 1.712], [0.1, 1.74], [0, 1.77]], 0, 0.05, 0.008), R.bone);
  yield;

  // Trunk: two breastplates over a dark wedge, a lamp in the split.
  k.add(B.chest, loft(CHEST, 14, 0.5), R.iron);
  k.plateLR(B.chest, panel(CHEST, 1.75, PI - 0.13, (t) => 1.325 - 0.11 * t, (t) => 1.415 + 0.03 * t, { off: 0.026, seg: 5, rows: 3, bevel: 0.009 }));
  k.plate(B.chest, panel(CHEST, -1.0, 1.0, (t) => 1.2 + 0.08 * Math.abs(t * 2 - 1), 1.435, { off: 0.026, seg: 6, rows: 2, bevel: 0.009 }));
  yield;
  k.add(B.chest, drum('z', 0, 1.375, -0.15, 0.036, 0.03, 0.04, 6), R.light);
  k.lr(B.chest, pill(0.034, 1.33, 0.146, 0.016, 0.11, 0.014, 0.004, 6, 3), R.light);
  k.add(B.spine, hose(0, 0, 0.99, 1.2, 0.144, 3, 0.1, 12), R.hose);
  yield;
  k.add(B.hips, loft(PELVIS, 12, 0.5), R.iron);
  k.plateLR(B.hips, panel(PELVIS, 0.5, 2.5, (t) => 0.87 + 0.07 * t, (t) => 1.0 + 0.012 * t, { off: 0.022, seg: 5, rows: 2, bevel: 0.009 }));
  k.add(B.hips, pill(0, 0.985, -0.124, 0.1, 0.05, 0.026, 0.008, 8, 5), R.steel);
  yield;

  // Shoulder jets: a cowl round a shock cone, a steel nozzle burning behind.
  const jet = (r: Ring[], seg = 12) => pod(r, 0.274, 1.43, 0.012, seg, -0.12, -0.06);
  k.lr(B.clavicleR, jet([[-0.11, 0.07, 0.07], [-0.05, 0.102, 0.102], [0.03, 0.111, 0.111], [0.1, 0.096, 0.096]], 14), R.paint);
  k.lr(B.clavicleR, jet([[0.09, 0.101, 0.101], [0.118, 0.089, 0.089]]), R.steel);
  k.lr(B.clavicleR, jet([[0.114, 0.079, 0.079], [0.1195, 0.079, 0.079]], 10), R.rubber);
  yield;
  k.lr(B.clavicleR, jet([[0.1, 0.064, 0.064], [0.13, 0.054, 0.054], [0.205, 0.008, 0.008]], 10), R.steel);
  k.lr(B.clavicleR, jet([[-0.178, 0.084, 0.084], [-0.1, 0.062, 0.062]]), R.steel);
  k.lr(B.clavicleR, jet([[-0.181, 0.066, 0.066], [-0.17, 0.066, 0.066]], 10), R.light);
  yield;
  k.lr(B.clavicleR, slab([[-0.03, 1.535], [0.13, 1.592], [0.19, 1.588], [0.11, 1.5]], 0.274, 0.03, 0.007), R.bone);
  yield;

  // Arms
  k.lr(B.upperArmR, hose(0.235, 0, 1.1, 1.36, 0.06, 3, 0.12, 7, 0.03), R.rubber);
  k.lr(B.foreArmR, loft(FORE, 10, 0.5), R.iron);
  k.plateLR(B.foreArmR, panel(FORE, -0.7, PI + 0.3, (t) => 0.95 - 0.02 * t, (t) => 1.145 - 0.05 * t, { off: 0.018, seg: 6, rows: 2 }));
  yield;
  k.lr(B.foreArmR, slab([[0.05, 0.94], [0.115, 1.09], [0.11, 1.13], [0.05, 1.12]], 0.246, 0.03, 0.006), R.steel);
  k.lr(B.handR, loft([[0.738, 0.024, 0.046, 3, 0.2, -0.012], [0.76, 0.034, 0.06, 3, 0.212, -0.012], [0.83, 0.04, 0.064, 3, 0.231, -0.008], [0.89, 0.036, 0.046, 2.8, 0.235, 0]], 10), R.glove);
  k.lr(B.handR, move(pill(0.202, 0.836, -0.066, 0.036, 0.076, 0.036, 0.012, 7, 3), 0.25, 0, 0.2, [0.202, 0.85, -0.06]), R.glove);
  yield;
  k.lr(B.handR, pill(0.266, 0.83, -0.01, 0.022, 0.06, 0.09, 0.007, 7, 5), R.paint);
  yield;

  // Legs: a plate down the front of each thigh, then a calf built round a jet.
  k.lr(B.thighR, loft(THIGH, 10, 0.5), R.iron);
  k.plateLR(B.thighR, panel(THIGH, 1.3, PI + 0.55, (t) => 0.6 + 0.05 * (1 - t), (t) => 0.875 - 0.02 * t, { off: 0.02, seg: 5, rows: 3 }));
  k.lr(B.shinR, loft([...CALF, [0.56, 0.044, 0.054, 2.6, 0.112, -0.016]], 12, 0.5), R.iron);
  yield;
  k.plateLR(B.shinR, panel(CALF, 0.55, PI + 0.95, (t) => 0.17 + 0.06 * Math.abs(t * 2 - 1), (t) => 0.5 + 0.045 * Math.sin(t * PI), { off: 0.022, seg: 8, rows: 3, bevel: 0.009 }));
  const calf = (r: Ring[], seg = 10) => pod(r, 0.12, 0.395, 0.1, seg, -0.25);
  k.lr(B.shinR, calf([[-0.12, 0.072, 0.072], [-0.05, 0.052, 0.052], [0.02, 0.05, 0.05]]), R.steel);
  k.lr(B.shinR, calf([[-0.125, 0.05, 0.05], [-0.115, 0.05, 0.05]], 8), R.light);
  yield;
  k.lr(B.footR, loft([[0.028, 0.066, 0.18, 2.6, 0.108, -0.066], [0.07, 0.07, 0.174, 2.5, 0.108, -0.06], [0.115, 0.064, 0.11, 2.4, 0.107, -0.02], [0.165, 0.054, 0.064, 2.4, 0.106, 0.004]], 12, 0.5), R.paintDark);
  k.lr(B.footR, slab([[-0.262, 0.04], [-0.247, 0.008], [0.112, 0.008], [0.16, 0.1], [0.135, 0.104], [0.098, 0.044]], 0.108, 0.09, 0.008), R.steel);
  // Drawn a size up, then brought to Classic's outline.
  return resize(k.parts, {
    [B.head]: { s: [1.03, 1, 0.94], at: [0, 1.7, 0.004] },
    [B.clavicleR]: { s: [0.72, 0.72, 0.64], at: [0.262, 1.44, 0] },
    [B.foreArmR]: { s: [0.86, 1, 0.84], at: [0.235, 1, 0] },
    [B.handR]: { s: 0.86, at: [0.232, 0.875, 0] },
    [B.shinR]: { s: [0.8, 1, 0.68], at: [0.1, 0.3, 0] },
    [B.footR]: { s: [1, 1, 0.84], at: [0.1, 0, 0] },
  });
}

export const DART: RobotDef = {
  parts,
};
