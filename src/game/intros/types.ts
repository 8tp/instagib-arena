// What an intro is made of. One intro is one file in defs/: who stands where when (the
// body's keys and the camera's), the light, and what is built around it. Everything that
// all of them need (clock, lens, floor, smoke, sparks, lamps, stone) is in set.ts and stage.ts.

import type { Ease, KeyDef, OscDef, PropDef } from '../character/clip';
import type { IntroSet } from './set';

export type V3 = readonly [number, number, number];

// Each part of a key may be left out: it then goes on from the key before to the next one
// that has it, as in the body's keys (character/clip.ts).
export type CamKey = { t: number; e?: Ease; pos?: V3; look?: V3; fov?: number; roll?: number };

export type Tick = (t: number, dt: number, real: number) => void; // `dt` of the set's clock, `real` of the wall's

export type IntroLight = {
  sky: readonly [above: string, below: string, power: number];
  key: readonly [color: string, power: number, from: V3]; // casts the shadow
  rim: readonly [color: string, power: number, from: V3];
  // What armour, gold and guns mirror: lit panels around the robot, everything else is `dark`.
  room: { dark: string; panels: readonly (readonly [color: string, power: number, at: V3, size: number])[]; power?: number };
  fog?: readonly [color: string, near: number, far: number];
  back: string; // behind everything
  blur?: number; // of what is far away, in shares of the picture's height
  mirror?: number; // a wet or polished floor: how much of what stands on it comes back
  ink?: boolean; // drawn: ink lines, a few tones, dots in the shade
  grade?: Partial<Grade>;
};
export type Grade = {
  exposure: number;
  contrast: number;
  sat: number;
  shadows: string; // a color for the darks
  lights: string; // and one for the lights
  corners: number; // darker corners
  bloom: number;
};

export type IntroDef = {
  id: string;
  sec: number; // until the cut to the play
  name: number; // when the name slams in (s)
  words: 'left' | 'right'; // the side that stays free for it
  gun?: boolean; // in the hands (default) or not there
  // What is heard, both from the first picture on (sfx/intro-sound.ts): where the files are.
  // Either may be missing; one mix goes into `sfx`.
  sfx?: string;
  bare?: string; // in place of `sfx` on a robot without a hat
  music?: string;
  body: { keys: KeyDef[]; osc?: OscDef[]; both?: readonly [number, number, number, number]; props?: PropDef[] };
  camera: readonly CamKey[];
  light: IntroLight;
  // Builds the little world; what comes back is called every frame. `dt` goes at the set's own
  // rate, `real` doesn't slow down with it.
  // Puts the set up and gives back what moves it. `yield` where the work can pause: it is done a
  // little per frame while a match is still on the screen.
  build(s: IntroSet): Generator<void, Tick>;
};
