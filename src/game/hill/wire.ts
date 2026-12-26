// What the server says about the hill, whenever any of it changes and once to
// everybody who arrives. Points are not in it: they are the players' scores.
import type { Hill } from './hills';

export type HillWire = {
  type: 'hill';
  hill: Hill;
  next: Hill | null; // while it shows
  movesAt: number; // server clock
  by: string | null; // who gets the points
  team: number | null; // whose it is, in a team match
  contested: boolean;
  vs: string | null; // while contested: one of those who fight them for it
};
