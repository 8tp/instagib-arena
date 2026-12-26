// Hands are keyed on the chest and go along with it (character/clip.ts). For a back that is
// bent: where on the chest a point of the room is. Used by the robots who live in the Plaza
// (habits.ts) and by whoever sits at a machine (seat-poses.ts).
import type { KeyDef } from '../character/clip';

export type Bent = readonly [hips: number, spine: number, chest: number]; // degrees, + leans back
type P = readonly [x: number, y: number, z: number];
const HIPS = 0.97, SPINE = 0.1, CHEST = 0.15;

export function rest(back: Bent, hips: P, p: P): [number, number, number] {
  const rad = Math.PI / 180;
  const a = back[0] * rad, b = a + back[1] * rad, c = b + back[2] * rad;
  const y = p[1] - (HIPS + hips[1] + SPINE * Math.cos(a) + CHEST * Math.cos(b));
  const z = p[2] - (hips[2] + SPINE * Math.sin(a) + CHEST * Math.sin(b));
  return [p[0] - hips[0], y * Math.cos(c) + z * Math.sin(c) + HIPS + SPINE + CHEST, -y * Math.sin(c) + z * Math.cos(c)];
}
export const bend = (b: Bent): NonNullable<KeyDef['r']> => ({ hips: [b[0], 0, 0], spine: [b[1], 0, 0], chest: [b[2], 0, 0] });

// On something half a metre high.
export const SEAT = { back: [4, -5, -4], hips: [0, -0.35, 0] } as const;
