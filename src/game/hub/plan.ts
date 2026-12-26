// What a map says about being the Plaza. A map that has a plan is one. Data only: the
// server reads maps too.
import type { Loadout } from '../items/types';
import type { Vec3 } from '../types';

// What a resident does all day (habits.ts has the movements).
export type Habit =
  | 'sweep' // goes along `path`, stops at its points and sweeps there
  | 'stroll' // goes along `path`, looks round at its points
  | 'dance'
  | 'tea' // stands with a cup of tea
  | 'rail' // forearms on a railing 1.05 m high, which stands 0.42 m in front of it
  | 'wall' // back to a wall, 0.3 m behind it
  | 'deal' // behind a counter 0.95 m high: gives cards, wipes, looks round
  | 'sit'; // on something 0.5 m high, its front edge 0.1 m in front of the hips

// One of our own robots who lives there. Only the browser draws it: the server doesn't know it,
// nobody bumps into it and no shot touches it.
export type Resident = {
  name: string; // shown with the "Bot" mark
  looks: Loadout;
  habit: Habit;
  at: Vec3; // the feet, on the floor; for 'sit' the floor under the hips
  yaw: number; // 0 looks to -z, a quarter turn (PI / 2) to -x
  path?: readonly Vec3[]; // floor points in a ring, at least two, nothing in between
};

export type HubPlan = { residents: readonly Resident[] };

// Who there is: a map gives each a habit and a place. Plain things only, nothing to envy.
const who = (name: string, body: string, dye: string, more: Loadout = {}) => ({ name, looks: { body: { d: `body.${body}` }, dye: { d: `skin.${dye}` }, ...more } });
export const CAST = {
  dusty: who('Dusty', 'chunk', 'amber', { hat: { d: 'hat.hardhat' } }),
  earl: who('Earl', 'classic', 'jade', { face: { d: 'face.monocle' } }),
  disco: who('Disco', 'dart', 'magenta', { face: { d: 'face.shades' } }),
  moss: who('Moss', 'classic', 'cobalt', { hat: { d: 'hat.beanie' } }),
  brick: who('Brick', 'chunk', 'blaze', { hat: { d: 'hat.bandana' } }),
  otis: who('Otis', 'classic', 'violet', { hat: { d: 'hat.fedora' }, face: { d: 'face.moustache' } }),
  flo: who('Flo', 'classic', 'magenta', { dye: { d: 'dye.bubblegum' }, hat: { d: 'hat.chef' } }),
  gus: who('Gus', 'chunk', 'jade', { hat: { d: 'hat.bottlecap' } }),
  pip: who('Pip', 'dart', 'sky', { hat: { d: 'hat.cap' } }),
} as const;
