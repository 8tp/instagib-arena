// What stands on each spot of the market, put together from what the server says: somebody's
// car with their things on it, or a car of the house with one thing from the Market.
// Data only; booths.ts draws it.
import type { ItemInstanceWire, Loadout, Tier } from '../items/types';
import { DEFAULT_CAR } from './cars';
import type { HubCar, HubStall } from './protocol';

export type BoothThing = { item: ItemInstanceWire; tier: Tier; price: number };
export type Booth = {
  place: number;
  who?: string; // nobody's: a car of the house
  at?: number; // server clock: when it was parked
  car: string;
  name: string; // on the sign
  plain: string; // the robot's color without a dye
  looks: Loadout;
  sale: number; // how many are for sale. 0: no number on the sign
  show: readonly BoothThing[]; // at most three. One alone stands in the middle
};
type Owner = { name: string; plain: string; looks: Loadout };

export const HOUSE = 'MARKET';
const QUIET = ['#8fa3b8', '#b59a78', '#8aa58c', '#a88f9f'];

// `owner`: who somebody is, by their id; nobody yet: their car waits until we know.
export function boothsOf(spots: number, cars: Iterable<HubCar>, stalls: readonly HubStall[], owner: (id: string) => Owner | null | undefined): Booth[] {
  const parked = new Map([...cars].map((c) => [c.place, c]));
  const free = new Map(stalls.map((s) => [s.place, s]));
  return Array.from({ length: spots }, (_, place): Booth => {
    const c = parked.get(place), who = c && owner(c.who);
    if (c && who) return { place, who: c.who, at: c.at, car: c.car, name: who.name, plain: who.plain, looks: who.looks, sale: c.sale, show: c.show.slice(0, 3) };
    const s = free.get(place);
    return { place, car: DEFAULT_CAR, name: HOUSE, plain: QUIET[place % QUIET.length], looks: {}, sale: 0, show: s ? [s] : [] };
  });
}
// Which of the three places a thing stands on.
export const placeOf = (i: number, of: number): number => (of === 1 ? 1 : of === 2 ? i * 2 : i);
