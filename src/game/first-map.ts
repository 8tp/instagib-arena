// Which map a fresh match opens on when Play finds nobody playing. The very
// first one in this browser is on FIRST_MAP_ID; after that any small one, but
// not the same twice in a row.
import { FIRST_MAP_ID, mapPoolForMode } from './arena-data';

const KEY = 'instagib-played'; // '1' from before the map was kept

export function freshMap(): string {
  let last: string | null = null;
  try {
    last = window.localStorage.getItem(KEY);
  } catch {
    last = '1'; // storage blocked: just another match
  }
  if (!last) return FIRST_MAP_ID;
  const pool = mapPoolForMode('ffa', 1).filter((m) => m !== last);
  return pool[Math.floor(Math.random() * pool.length)];
}

export function played(map: string) {
  try {
    window.localStorage.setItem(KEY, map);
  } catch {
    /* storage blocked */
  }
}
