// The colours heat leaves on steel, for Coil Marks: straw-orange, or the violet
// and blue of steel that got hotter still. A finish wears the orange unless its
// own metal or its lit coils come close to it, where the marks would vanish or
// look like charge. Measured, so a new finish sorts itself.
import * as THREE from 'three';

// `keep` = how much of the metal's own brightness stays under it.
export type Stain = { atBand: THREE.Color; ranOut: THREE.Color; keep: number };
export const STRAW: Stain = { atBand: new THREE.Color(0xff9a1a), ranOut: new THREE.Color(0xffe3a0), keep: 0.95 };
export const VIOLET: Stain = { atBand: new THREE.Color(0x34508f), ranOut: new THREE.Color(0x5c3f86), keep: 0.85 };

// Today's finishes: nearest 9 to 34 (Olive, Hazard, Midas, Urban, Desert), the rest 45 and up.
export const TOO_CLOSE = 40;

// How bright the shader takes a metal to be: between luminance and the mean,
// which holds for grey and for purple metal.
export const STAIN_WEIGHTS = [0.26, 0.53, 0.21] as const;

const weigh = (c: THREE.Color) => Math.max(c.r * STAIN_WEIGHTS[0] + c.g * STAIN_WEIGHTS[1] + c.b * STAIN_WEIGHTS[2], 1e-5);
const cube = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
// CIE a, b at one shared brightness: a stain keeps the metal's, so only hue and strength tell them apart.
function hue(c: THREE.Color): [number, number] {
  const k = 0.18 / weigh(c);
  const x = cube(((0.4124 * c.r + 0.3576 * c.g + 0.1805 * c.b) * k) / 0.9505);
  const y = cube((0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * k);
  const z = cube(((0.0193 * c.r + 0.1192 * c.g + 0.9505 * c.b) * k) / 1.089);
  return [500 * (x - y), 200 * (y - z)];
}

export function hueGap(a: THREE.Color, b: THREE.Color): number {
  const p = hue(a);
  const q = hue(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

// `near` = what the stain sits against: the housing, the claws, the lit band.
export function pickStain(near: readonly THREE.Color[]): Stain {
  return near.some((c) => hueGap(STRAW.atBand, c) < TOO_CLOSE) ? VIOLET : STRAW;
}
