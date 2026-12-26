// The kinds of thing in the Locker, by the names the game stores them under.
export type LockerPart = 'body' | 'dye' | 'hat' | 'face' | 'back' | 'finish' | 'beam' | 'finisher' | 'spawn' | 'emote' | 'announcer' | 'name' | 'nameColor' | 'nameFont' | 'title' | 'card' | 'cardBorder' | 'cardFx' | 'emblem' | (string & {});

// What changed between two looks, the one worth showing first.
type LookLike = { color: string; body?: string; items: Partial<Record<string, { d: string } | null | undefined>> };
export function changed(was: LookLike, now: LookLike): LockerPart | null {
  if ((was.body ?? 'body.classic') !== (now.body ?? 'body.classic')) return 'body';
  for (const s of ['hat', 'face', 'back', 'finish', 'dye'] as const) if (was.items[s]?.d !== now.items[s]?.d) return s;
  return was.color !== now.color ? 'dye' : null;
}
