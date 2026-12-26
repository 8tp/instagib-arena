// Parting Shots: what a kill puts on the screen of whoever it hit. The killer wears one like
// anything else (the `parting` slot; the server checks it and sends it with their looks), and only
// the page of the player it killed shows it, over the first second of the killcam.
import type { Loadout } from './items/types';

// Their looks on the page are in ui/kill-screen.tsx, their sounds in sfx/parting-sfx.ts.
export const PARTING_KINDS = ['red', 'shattered', 'splat', 'frostbite', 'signal', 'denied', 'bite', 'ducks', 'swallowed', 'curtains'] as const;
export type PartingKind = (typeof PARTING_KINDS)[number];

/** What somebody wears. None, or one this version doesn't know: the red border. */
export function partingOf(looks: Loadout | undefined): PartingKind {
  const id = looks?.parting?.d;
  return PARTING_KINDS.find((k) => id === `parting.${k}`) ?? 'red';
}

// How the hit goes through the camera, -1 to 1, `sec` after the shot: the stamp, the bites, the paint.
const BLOWS: Partial<Record<PartingKind, readonly (readonly [sec: number, much: number])[]>> = {
  denied: [[0.09, 1]],
  bite: [[0.03, 0.45], [0.16, 0.5], [0.29, 0.6]],
  splat: [[0.04, 0.4]],
};
export const partingBlow = (kind: PartingKind, sec: number): number =>
  (BLOWS[kind] ?? []).reduce((sum, [at, much]) => (sec < at ? sum : sum + much * Math.exp((at - sec) * 18) * Math.cos((sec - at) * 80)), 0);
