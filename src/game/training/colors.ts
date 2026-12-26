import type { DrillId } from './drills';

// One color per place, on its gate, its signs and in the list.
export const PLACE = { warmup: '#f2b90c', range: '#d8432a', pit: '#2259b8', course: '#1c8a50' } as const;
export const COLOR: Record<DrillId, string> = {
  warmup: PLACE.warmup, flick: PLACE.range, strafe: PLACE.range, air: PLACE.range, doors: PLACE.range, heads: PLACE.range,
  behind: PLACE.pit, duel: PLACE.pit, course: PLACE.course,
};
