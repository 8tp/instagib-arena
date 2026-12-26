// What a vote after a match offers: three maps, and on one of them another mode.
//
// A room has a home mode, the one it was made with: two of the three choices are
// that, the third is King of the Hill (or free-for-all in a room made for the
// hill). So the hill comes up after every match and nobody has to leave their
// room for it: a handful of people is never split over two rooms by mode.
// Duels stay duels.
//
// The map of the week (`week`, server/events.ts) is always one of the three, for however
// many people and also right after it was played: that is what its sign says. A duel has
// it if it is one of the duel arenas.
import { mapAllowed, mapPoolForMode, MAP_VOTE_OPTIONS } from '../src/game/arena-data';
import type { GameMode } from '../src/game/constants';

export type Choice = { mapId: string; mode: GameMode };

const shuffled = <T>(l: readonly T[]): T[] => l.map((v) => ({ v, k: Math.random() })).sort((a, b) => a.k - b.k).map((x) => x.v);

export function ballot(o: { home: GameMode; mapId: string; people: number; hasMap: (id: string) => boolean; hill: boolean; week?: string }): Choice[] {
  // The map just played is left out, unless that leaves no choice (duels).
  const maps = (mode: GameMode): string[] => {
    const pool = mapPoolForMode(mode, o.people).filter(o.hasMap);
    const others = pool.filter((m) => m !== o.mapId);
    return shuffled(others.length < 2 && pool.length >= 2 ? pool : others);
  };
  const week = o.week && mapAllowed(o.home, o.week) && o.hasMap(o.week) ? [o.week] : [];
  const same = [...new Set([...week, ...maps(o.home)])].slice(0, MAP_VOTE_OPTIONS).map((mapId): Choice => ({ mapId, mode: o.home }));
  if (same.length === 0) return [{ mapId: o.mapId, mode: o.home }];
  if (o.home === 'duel' || !o.hill || same.length < 2) return shuffled(same);
  const mode: GameMode = o.home === 'hill' ? 'ffa' : 'hill';
  const kept = same.slice(0, MAP_VOTE_OPTIONS - 1);
  const mapId = maps(mode).find((m) => !kept.some((c) => c.mapId === m));
  return mapId ? shuffled([...kept, { mapId, mode }]) : shuffled(same);
}
