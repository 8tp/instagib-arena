// The cars one parks at the Drive-in and sells from (docs/hub.md, "Your car is your booth").
// Data only, client and server. A car is a thing one owns, bound for good: never traded,
// sold, salvaged or in a case. All of them show and sell the same; what one has to do for
// which one stands on the Top Shelf.
import type { Tier } from '../items/types';

export type Car = { id: string; name: string; blurb: string; tier: Tier };

export const DEFAULT_CAR = 'car.hatchback'; // everybody has it
export const CARS: readonly Car[] = [
  { id: DEFAULT_CAR, name: 'Hatchback', blurb: 'Starts every time. Almost.', tier: 'common' },
  { id: 'car.pickup', name: 'Pickup', blurb: 'Smells of hay.', tier: 'uncommon' },
  { id: 'car.muscle', name: 'Muscle Car', blurb: 'Heard before it is seen.', tier: 'epic' },
  { id: 'car.sports', name: 'Sports Car', blurb: 'Mind the speed bump.', tier: 'legendary' },
  { id: 'car.super', name: 'Supercar', blurb: 'Room for one hat.', tier: 'relic' },
  { id: 'car.monster', name: 'Monster Truck', blurb: 'Parks where it wants.', tier: 'legendary' },
];
