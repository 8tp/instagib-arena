// The one button for ranked, wherever it stands: look for a match, stop looking,
// or wait after two that were found and not taken.
import { useNow } from '../../kit';
import { rankedLine } from '../../game/ranked-line';
import { useRanked } from '../../use-ranked';

const SAY_AFTER = 4000; // ms: "nobody else" isn't the first thing to hear

export type Find = { since: number | null; wait: number; alone: boolean; press: () => void };
export function useFind(): Find {
  const { searching, again } = useRanked();
  const now = useNow(again !== null || searching !== null);
  return {
    since: searching?.since ?? null,
    wait: again ? Math.max(0, Math.ceil((again - now) / 1000)) : 0,
    alone: !!searching?.alone && now - searching.since > SAY_AFTER,
    press: () => (searching ? rankedLine.cancel() : rankedLine.join()),
  };
}
