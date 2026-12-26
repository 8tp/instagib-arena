// Events: what is on and what comes, as the server says it (its calendar is
// server/events.ts), and what of it shows. Times are the server's; a player reads
// them in their own.

export type EventKind = 'xp' | 'rush' | 'coins' | 'map' | 'hill';
export type GameEvent = { id: string; kind: EventKind; from: number; to: number; map?: string };
export type EventsNow = { now: number; events: GameEvent[] }; // `now`: the server's clock
export type Twice = { xp: boolean; coins: boolean };

export const EVENT_KINDS: Record<EventKind, { name: string; twice?: keyof Twice }> = {
  xp: { name: 'Double XP', twice: 'xp' },
  rush: { name: 'Rush hour', twice: 'coins' },
  coins: { name: 'Coin day', twice: 'coins' },
  map: { name: 'Map of the week' },
  hill: { name: 'Hill night' },
};

export const isOn = (events: readonly GameEvent[], kind: EventKind, now: number): boolean => events.some((e) => e.kind === kind && e.from <= now && e.to > now);

export const eventName = (e: GameEvent): string => (e.kind === 'xp' && e.to - e.from > 1.5 * 86_400_000 ? 'Double XP weekend' : EVENT_KINDS[e.kind].name);

// What a match pays twice. It counts if the event was on at any moment of it, so
// the sign in a match never says more than the results. Yes or no, not a number:
// two events at once are still twice.
export function twiceIn(events: readonly GameEvent[], from: number, to: number): Twice {
  const on = (what: keyof Twice) => events.some((e) => EVENT_KINDS[e.kind].twice === what && e.from <= to && e.to > from);
  return { xp: on('xp'), coins: on('coins') };
}

const DAY = 86_400_000;
// What staff can put on: at least so long, at most so many days, at most so far ahead.
export const EVENT_LIMITS = { least: 30 * 60_000, ahead: 60 * DAY, days: { xp: 3, rush: 0, coins: 1, map: 7, hill: 1 } satisfies Record<EventKind, number> };
export type EventPast = GameEvent & {
  times: number; // Rush hours come by sevens
  online: number | null; usual: number | null; // people here, on average: then, and in the same hours before there were events
  matches: number | null; more: number | null; // that it paid in, and how much on top. null: it pays nothing
};

export const known = (e: EventsNow) => ({ list: e.events, skew: e.now - Date.now() }); // skew: the server's clock against this one

const HOUR = 3_600_000;
const SOON = 3 * HOUR;
const AHEAD = 48 * HOUR;
// The one Home has room for. What is on goes first, and of that what ends first.
// Then whatever comes next, but something rare two days ahead of the hour that is
// there every day, until that is close.
export function eventToShow(events: readonly GameEvent[], now: number): { event: GameEvent; on: boolean } | null {
  const on = events.filter((e) => e.from <= now && e.to > now).sort((a, b) => a.to - b.to)[0];
  if (on) return { event: on, on: true };
  const next = events.filter((e) => e.from > now).sort((a, b) => a.from - b.from);
  const rare = next.find((e) => e.kind !== 'rush' && e.from - now < AHEAD);
  const event = next[0] && next[0].from - now > SOON && rare ? rare : next[0];
  return event ? { event, on: false } : null;
}
