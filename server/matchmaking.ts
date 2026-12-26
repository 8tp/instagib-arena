import type { GameMode } from '../src/game/constants';

// What quick match needs to know about a room. `humans` never counts bots.
export type QuickRoom = {
  isPublic: boolean;
  mode: GameMode;
  state: 'active' | 'voting';
  humans: number;
  capacity: number;
  openSlots: number;
  reserved: boolean; // just made for somebody who is still loading in
  createdAt: number;
};

// The room a quick-matching player should land in: the one with the most people
// in it, whatever it is doing. Refusing rooms between matches used to send the
// second player of the evening into an empty arena next door.
export function pickQuickRoom<R extends QuickRoom>(rooms: Iterable<R>, mode: GameMode | 'any'): R | null {
  let best: R | null = null;
  for (const r of rooms) {
    if (!r.isPublic || r.openSlots <= 0) continue;
    if (mode !== 'any' && r.mode !== mode) continue;
    if (r.humans === 0 && !r.reserved) continue;
    if (!best || better(r, best)) best = r;
  }
  return best;
}

function better(a: QuickRoom, b: QuickRoom): boolean {
  if (a.humans !== b.humans) return a.humans > b.humans;
  if (a.state !== b.state) return a.state === 'active'; // same crowd: the one already playing
  if (a.capacity !== b.capacity) return a.capacity > b.capacity; // more can follow
  return a.createdAt < b.createdAt;
}
