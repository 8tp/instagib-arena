import { rankedTierName } from '../src/game/constants';
import { placementTitle } from '../src/game/ranked';
import { getRankedProfile } from './db';

// The live "ranked" title: '#N' for the top ten, else the tier name; how
// far along they are in placement; '' if they never played ranked. Shown with every kill, so it must not read the disk each
// time: standings only move when a ranked match ends, which clears this.
const KEEP_MS = 10 * 60_000; // renames, bans and deletions show up within this
const cache = new Map<string, { text: string; at: number }>();

export function rankedTitle(playerId: string, now = Date.now()): string {
  const hit = cache.get(playerId);
  if (hit && now - hit.at < KEEP_MS) return hit.text;
  const p = getRankedProfile(playerId);
  const text = !p || p.games === 0 ? '' : p.provisional ? placementTitle(p.games) : p.rank >= 1 && p.rank <= 10 ? `#${p.rank}` : rankedTierName(p.rating);
  if (cache.size > 5_000) cache.clear();
  cache.set(playerId, { text, at: now });
  return text;
}

export function clearRankedTitles(): void {
  cache.clear();
}
