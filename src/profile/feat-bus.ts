// An achievement was earned: said once here, whoever heard it first (the match
// socket, a reply to equipping or opening something, the match's own bill). It
// waits until somebody has seen it: at once in the match (FeatToasts), with the
// results when it came with the last kill or in the replays (screens/results),
// and whatever is left in the menu, also after a reload.
import { achievementById } from '../game/achievements';

const KEY = 'ig-feats'; // [whose, ...ids]
let waiting: readonly string[] = [];
let whose = '';
let kept = true; // false: somebody the server keeps nothing for yet
const told = new Set<string>(); // the match names it, and its bill lists it again
const subs = new Set<(fresh: readonly string[]) => void>();

function keep(ids: readonly string[], fresh: readonly string[]): void {
  waiting = ids;
  try {
    if (whose && ids.length) localStorage.setItem(KEY, JSON.stringify([whose, ...ids]));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: lasts for the visit */
  }
  for (const f of [...subs]) f(fresh);
}

export function announceFeats(ids: unknown): void {
  if (!kept || !Array.isArray(ids)) return;
  const fresh: string[] = [];
  for (const x of ids) {
    const id: unknown = typeof x === 'string' ? x : (x as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || told.has(id) || !achievementById(id)) continue;
    told.add(id);
    fresh.push(id);
  }
  if (fresh.length) keep([...waiting, ...fresh], fresh);
}

export const featsWaiting = (): readonly string[] => waiting;
export function featsShown(ids: readonly string[]): void {
  if (waiting.some((id) => ids.includes(id))) keep(waiting.filter((id) => !ids.includes(id)), []);
}

// `fresh`: what was earned just now (nothing when some of it was shown).
export function onFeats(fn: (fresh: readonly string[]) => void): () => void {
  subs.add(fn);
  return () => void subs.delete(fn);
}

// Who is playing ('' = no account). Somebody else signing in here starts empty.
export function featsFor(name: string, known = true): void {
  kept = known;
  if (name === whose) return;
  if (whose) {
    told.clear();
    waiting = [];
  }
  whose = name;
  if (!name) return keep([], []);
  let left: unknown = null;
  try {
    left = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    /* nothing kept */
  }
  const had = Array.isArray(left) && left[0] === name ? left.slice(1).filter((x): x is string => typeof x === 'string' && !!achievementById(x)) : [];
  for (const id of had) told.add(id);
  keep([...new Set([...had, ...waiting])], had);
}
