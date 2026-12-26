// How Backrooms sounds, room by room. Upstairs the lamps hum, and never quite
// the same: closer and rougher under the low ceilings, two of them a hair apart
// by the EXIT, and a semitone off in the room where the wallpaper is wrong.
// Damp carpet underfoot. Downstairs it is all tile: long, bright and nearly
// silent, water somewhere behind a wall. (Doors and lamps: rooms-sfx.ts.)
import { glide, perc, vary, type NoiseBank, type Voice } from './core';
import type { AmbLayer } from './map-audio';
import type { RoomProfile } from './mixer';
import type { SurfaceProfile } from './movement-sfx';

// Water in the carpet: a squelch under the foot, 0..1.
const squelch = (wet: number) => (v: Voice, bank: NoiseBank) => {
  const t = v.t + 0.02;
  const n = v.noise(bank.pink, t, t + 0.2);
  const sq = v.filter('bandpass', 700, 3.2);
  glide(sq.frequency, t, vary(1500, 0.15), vary(420, 0.15), 0.08);
  n.connect(sq);
  const g = v.gain(0, v.out);
  sq.connect(g);
  perc(g.gain, t, 2.6 * wet, 0.012, 0.1);
};

const CARPET: SurfaceProfile = { thump: 80, body: 620, click: 1700, grit: 0.12, ring: 0, ringQ: 1, ringAmt: 0, extra: squelch(0.25) };
const SOAKED: SurfaceProfile = { ...CARPET, body: 760, extra: squelch(0.9) };
const TILE: SurfaceProfile = { thump: 82, body: 1500, click: 4600, grit: 0.35, ring: 2600, ringQ: 9, ringAmt: 0.04 };
const PLY: SurfaceProfile = { thump: 98, body: 820, click: 1500, grit: 0.25, ring: 210, ringQ: 5, ringAmt: 0.08 };

const AIR: AmbLayer = { k: 'noise', color: 'pink', type: 'lowpass', f: 700, level: 0.035, gust: { rate: 0.05, depth: 0.25 } };
// A ballast: twice the mains, its overtones, and a buzz on top.
const hum = (f: number[], level: number, buzz: number, throb = 0.12): AmbLayer[] => [
  { k: 'tone', type: 'sine', f: f.flatMap((q) => [q, q * 2, q * 3]), amps: f.flatMap(() => [1, 0.55, 0.22]), level: level / f.length, throb: { rate: 0.11, depth: throb } },
  { k: 'tone', type: 'sawtooth', f, lp: 1500, level: buzz / f.length, throb: { rate: 0.17, depth: throb * 2 } },
];

const POOLS: AmbLayer[] = [
  { k: 'noise', color: 'pink', type: 'bandpass', f: 540, q: 1.2, level: 0.034, gust: { rate: 0.21, depth: 0.85 }, sweep: { rate: 0.17, depth: 200 } },
  { k: 'noise', color: 'brown', type: 'lowpass', f: 190, level: 0.05 },
  { k: 'tone', type: 'sine', f: [174.6, 261.6, 349.2], amps: [1, 0.6, 0.35], level: 0.0035, throb: { rate: 0.045, depth: 0.7 } },
];

// Per room: the floor, the bed, and how much of the second reverb is heard.
export const LIST = [
  { surface: CARPET, bed: [AIR, ...hum([120], 0.02, 0.0045)], far: 0 }, // 0 the pit and the two halls
  { surface: CARPET, bed: [AIR, ...hum([120], 0.03, 0.011, 0.3)], far: 0 }, // 1 under the low ceiling, by the bad tube
  { surface: CARPET, bed: [AIR, ...hum([119.3, 121.1], 0.024, 0.006)], far: 0 }, // 2 by the EXIT
  { surface: CARPET, bed: [AIR, ...hum([127.1], 0.024, 0.0055)], far: 0 }, // 3 the wrong room
  { surface: SOAKED, bed: [AIR, ...hum([120], 0.012, 0.003, 0.4), { k: 'noise', color: 'brown', type: 'lowpass', f: 240, level: 0.05 } as AmbLayer], far: 0.15 }, // 4 the wet corner
  { surface: PLY, bed: [{ k: 'noise', color: 'brown', type: 'lowpass', f: 160, level: 0.09 } as AmbLayer, ...hum([120], 0.012, 0)], far: 0 }, // 5 over the ceiling
  { surface: TILE, bed: POOLS, far: 1 }, // 6 the pools
];

export function roomAt(x: number, y: number, z: number): number {
  if (y < 8) return 6;
  if (y > 15.3) return 5;
  if (z < -10) return x > 6 ? 2 : x > -6 ? 1 : 0;
  if (z > 10) return x > 6 ? 3 : x < -9 ? 4 : 0;
  return 0;
}

export const NEAR_ROOM: RoomProfile = { seconds: 0.7, predelay: 0.012, damp: 0.85, wet: 0.2 };
export const FAR_ROOM: RoomProfile = { seconds: 2.6, predelay: 0.024, damp: 0.3, wet: 0.38 };
