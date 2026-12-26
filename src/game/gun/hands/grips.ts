import type { BodyId } from '../../character/robots/registry';
import { FINGER_COUNT, handEase } from './geometry';
import { THUMB, type HandPose } from './poses';

// Where the hands hold each gun, once per model (gun space, see weapon-model.ts):
// the point the palm touches, the way the fingers point, the way the palm faces,
// and how every finger is bent round it. First person and the robots other
// players see (character-anim.ts) hold a gun by the same numbers.
//
// The front hand lies under the fore-end, palm up, thumb along the near side,
// fingers up the far side; the right one is closed round the pistol grip.
// tests/grips.test.ts keeps them touching and out of the metal.

export type V3 = readonly [number, number, number];
export type Hold = { p: V3; f: V3; n: V3 };
export type Grip = Hold & { pose: HandPose; trigger?: true };
// What the left hand does on the last beat of the recharge.
export type Reload = 'pump' | 'slap';
// `flank`: how far out the left hand lies on the gun's side, where a clip puts it.
export type GunGrip = { right: Grip; left: Grip; reload: Reload; flank: number };

// Bends: three joints for each of the three fingers, their spread, the thumb
// (poses.ts).
const grip = (p: V3, f: V3, n: V3, fingers: readonly number[], spread: number, thumb: readonly number[]): Grip => ({
  p, f, n, pose: Float32Array.from([...fingers, spread, ...thumb]),
});

const RIGHT: Grip = {
  ...grip([0.033, -0.145, 0.112], [0.07, 0, -0.998], [-0.998, 0, -0.07],
    [-0.22, 1.28, 0.85, 1.066, 0.684, 0.564, 1.092, 0.62, 0.102], 0.24, [-0.5, -0.38, 0, 0]),
  trigger: true,
};
// The first finger rests on the trigger. That is a matter of millimetres, so every
// robot has its own bend.
const TRIGGER: Record<BodyId, readonly [number, number, number]> = {
  'body.classic': [-0.22, 1.28, 0.85],
  'body.chunk': [-0.07, 1.44, 1],
  'body.dart': [-0.26, 1.36, 0.85],
  'body.crumb': [-0.185, 1.28, 0.85],
};
// Its body hangs too low for a finger inside the guard: it lies along the outside.
const RIGHT_POPGUN = grip([0.031, -0.15, 0.112], [0, 0, -1], [-1, 0, 0],
    [-0.1, 0.65, 0.35, 0.946, 0.886, 0.324, 1.021, 0.729, 0.072], 0.05, [-0.5, -0.38, 0, 0]);

const LEFT: Record<string, Grip> = {
  standard: grip([-0.02, -0.083, -0.264], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.334, 0.706, 0.05, 0.2, 1.2, 0.9, 0.986, 0.298, 0.076], 0.03, [0.8, -0.5, 0, 0]),
  prism: grip([-0.01, -0.076, -0.243], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.551, 0.391, 0.05, 0.964, 0.215, 0.061, 1.226, 0.084, 0.065], 0.03, [0.56, -0.35, 0, 0.3]),
  dragon: grip([-0.02, -0.08, -0.243], [0.809, 0.156, -0.567], [-0.156, 0.988, 0],
    [0.506, 0.425, 0.279, 0.795, 0.095, 0.058, 1.237, 0.084, 0.065], 0.03, [0.8, -0.95, 0, 0.3]),
  tesla: grip([-0.02, -0.076, -0.243], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.585, 0.061, 0.054, 0.765, 0.054, 0.061, 0.975, 0.08, 0.072], 0.03, [0.56, -0.35, 0, 0]),
  reaper: grip([-0.01, -0.074, -0.208], [0.984, 0.156, -0.086], [-0.156, 0.988, 0],
    [1.046, 0.061, 0.058, 1.155, 0.14, 0.17, 1.114, 0.087, 0.226], 0.03, [0.56, 0.25, 0, 0.6]),
  seraph: grip([-0.02, -0.077, -0.222], [0.895, 0.156, -0.417], [-0.156, 0.988, 0],
    [0.502, 0.061, 0.058, 0.701, 0.054, 0.061, 1.076, 0.087, 0.864], 0.03, [0.56, -0.35, 0, 0.3]),
  oblivion: grip([-0.02, -0.075, -0.243], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.844, 0.065, 0.05, 0.836, 0.47, 0.058, 1.23, 0.08, 0.031], 0.03, [0.68, -0.65, 0, 0.3]),
  celestial: grip([-0.01, -0.075, -0.222], [0.809, 0.156, -0.567], [-0.156, 0.988, 0],
    [0.724, 0.121, 0.89, 0.945, 0.05, 0.058, 1.204, 0.084, 0.913], 0.03, [0.2, -0.2, 0, 0.45]),
  sovereign: grip([-0.01, -0.075, -0.243], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.746, 0.421, 0.054, 1.016, 0.132, 0.058, 1.237, 0.084, 0.065], 0.03, [0.68, -0.5, 0, 0.3]),
  popgun: grip([-0.02, -0.075, -0.246], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.57, 0.065, 0.054, 0.859, 0.534, 0.463, 1.219, 0.084, 0.072], 0.03, [0.8, -0.8, 0, 0.3]),
  fork: grip([-0.02, -0.074, -0.24], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.379, 0.83, 0.129, 0.784, 1.081, 0.376, 1.41, 0.091, 0.061], 0.03, [0.68, -0.95, 0, 0.6]),
  rosewindow: grip([-0.02, -0.074, -0.24], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.379, 0.83, 0.294, 0.8, 0.44, 0.765, 1.241, 0.084, 0.455], 0.03, [-0.04, -0.47, -0.105, -0.21]),
  shipinabottle: grip([-0.02, -0.074, -0.24], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.4, 0.505, 0.58, 0.795, 0.35, 0.313, 1.114, 0.117, 0.406], 0.03, [0.29, -0.365, 0.375, -0.255]),
  repeater: grip([-0.02, -0.074, -0.24], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.24, 0.96, 0.865, 0.8, 0.77, 0.855, 1.252, 0.054, 0.335], 0.03, [0.68, -0.95, 0, 0.48]),
  pencil: grip([-0.02, -0.075, -0.246], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.476, 0.485, 0.489, 0.77, 0.5, 0.355, 1.237, 0.084, 0.26], 0.03, [0.02, -0.35, 0.18, -0.42]),
  valve: grip([-0.01, -0.066, -0.246], [0.817, 0.07, -0.572], [-0.07, 0.998, 0],
    [0.615, 0.477, 0.076, 0.986, 0.485, 0.058, 1.365, 0.091, 0.387], 0.03, [0.8, -0.5, 0, 0]),
};

const FLANK: Record<string, number> = {
  standard: 0.085, prism: 0.081, dragon: 0.08, tesla: 0.09, reaper: 0.08, seraph: 0.11,
  oblivion: 0.104, celestial: 0.081, sovereign: 0.08, popgun: 0.092, fork: 0.072, valve: 0.066,
  rosewindow: 0.072, shipinabottle: 0.072, repeater: 0.072, pencil: 0.092,
};

// The poses are made for Classic; the other robots' fingers are thicker or thinner
// and open a touch, so they close on the gun and not in it.
export function fitted(hold: Grip, side: 1 | -1, id: BodyId | null, out: HandPose = new Float32Array(hold.pose.length)): HandPose {
  out.set(hold.pose);
  const ease = handEase(id);
  for (let k = 0; k < FINGER_COUNT; k++) out[k * 3] -= ease;
  if (side < 0) out[THUMB + 1] += ease * 1.6;
  else out[THUMB] -= ease * 0.6;
  if (hold.trigger) out.set(TRIGGER[id ?? 'body.classic']);
  return out;
}

const cache = new Map<string, GunGrip>();
export function gripOf(model: string | null | undefined): GunGrip {
  const key = model && LEFT[model] ? model : 'standard';
  let g = cache.get(key);
  if (!g) cache.set(key, (g = { right: key === 'popgun' ? RIGHT_POPGUN : RIGHT, left: LEFT[key], reload: key === 'standard' ? 'pump' : 'slap', flank: FLANK[key] }));
  return g;
}
