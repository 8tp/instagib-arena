// Where things stand in the Plaza. The map fills this in (`ArenaMap.hub`), the server
// and the client read it. Positions are on the floor; `yaw` as everywhere in the game.
import type { AABB, Vec3 } from '../types';
import type { HubPlan } from './plan';

export type HubSpot = Vec3 & { yaw: number };

// A seat at one of the machines (docs/hub.md, "The corner"). The floor under the hips, facing the
// machine; a body can stand there too, so the stool has no collision box.
export type HubSeat = HubSpot & {
  game: string; // which one, as docs/casino.md names it. Seats of one kind share its jackpot
  stand?: true; // no stool: one stands there
  screen?: Sign; // the cabinet's picture. The table and the large board have none
  lamp?: Vec3; // where its light goes on while somebody plays
};
// Something flat: its middle, and which way it looks. w and h in metres.
export type Sign = HubSpot & { w: number; h: number };

export type HubPlaces = HubPlan & { // (and our own robots: plan.ts)
  look?: Vec3; // what everybody looks at on arriving
  stalls: readonly HubSpot[]; // pedestals, in the order the server fills them. At most HUB.stalls
  // ^ Where one stands at the trunk of a parked car; on a free one something from the Market is shown.
  //   Players are remembered as having seen them by number: never reorder.
  statues: { weekly: HubSpot; ranked: HubSpot; kills: HubSpot };
  board: Sign; // who plays where
  // The course over the roofs. The clock starts on leaving `start` and stops in `finish`;
  // the gates have to be passed in their order. Boxes in the air, a person high or more.
  course?: { start: AABB; gates: readonly AABB[]; finish: AABB; medals: readonly [bronze: number, silver: number, gold: number] }; // ms
  secrets: readonly { id: string; box: AABB }[]; // found by standing in it
  seats?: readonly HubSeat[]; // at the machines. Messages name them by their number in here
  casino?: Casino;
};

// The hall the machines stand in. It can be switched off: hub/casino.ts closes it then.
export type Casino = {
  pots: readonly (Sign & { game: string })[]; // the field for the number, in the frame above each kind of slot machine
  most?: Sign; // on the roof: the field for the largest of these numbers
  board: Sign; // where the balls drop, inside its frame
  fountain: Vec3; // on the roof: where a jackpot's coins come out
  dealer: HubSpot;
  room: AABB; // inside, for its music
  shutters: readonly AABB[]; // what fills each opening while it is off, solid then. They come down from `max.y`
};
