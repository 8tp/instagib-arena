// The server's fire-rate check. The client already waits out the reload, so an
// honest player's shots are always RAIL_COOLDOWN apart on their own clock; only
// the network makes one arrive "early", when the shot before it was held up.
//
// Measuring from the previous ARRIVAL drops those good shots. So a shot that shows
// up late doesn't push the next one back by more than it must: up to LATE_BANK_MS
// of its lateness is forgiven once. The average rate can never beat the reload.
import { RAIL_COOLDOWN } from '../src/game/constants';

const TOLERANCE_MS = 80; // clock / tick jitter
const LATE_BANK_MS = 170; // one lost packet's retransmit on a 120 ms link

// `readyAt` = when this player's next shot is due. Returns the next due time if
// the shot is accepted, or null if it came too soon.
export function acceptShot(readyAt: number, now: number): number | null {
  if (now < readyAt - TOLERANCE_MS) return null;
  return Math.max(readyAt, now - LATE_BANK_MS) + RAIL_COOLDOWN * 1000;
}
