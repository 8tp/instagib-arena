// The calendar of events, in UTC. They are on for everybody who plays online, without
// anything to know or to do. Two repeat by rule: a double XP weekend every second week,
// and one hour a day that pays twice the coins. The others are set by staff, once each. Stopping either is a row here.

import { EVENT_KINDS, EVENT_LIMITS, eventName, twiceIn, type EventKind, type EventPast, type EventsNow, type GameEvent, type Twice } from '../src/game/events';
import { randomBytes } from 'node:crypto';
import { ONLINE_MAP_POOL } from '../src/game/arena-data';
import { count, daysBetween, dayOf } from './day-totals';
import { audit, pluck, q } from './economy';
import { sqlite } from './sqlite';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const RUSH_AT = 20; // 3 pm in New York and 9 pm in Berlin (winter): after school there, still awake here
const WEEKEND = { first: Date.UTC(2027, 0, 8, 18), every: 14 * DAY, long: 54 * HOUR }; // Friday 18:00 to Monday 00:00

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_events (
  id      TEXT PRIMARY KEY, -- a rule's own ("rush-2027-01-08") only when it was stopped
  kind    TEXT NOT NULL,
  starts  INTEGER NOT NULL,
  ends    INTEGER NOT NULL,
  map     TEXT NOT NULL DEFAULT '',
  stopped INTEGER NOT NULL DEFAULT 0
);
`);

const day = (at: number): string => new Date(at).toISOString().slice(0, 10);
export function byRule(from: number, to: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let d = Math.floor(from / DAY) - 1; d * DAY < to; d++) {
    const at = d * DAY + RUSH_AT * HOUR;
    all.push({ id: `rush-${day(at)}`, kind: 'rush', from: at, to: at + HOUR });
  }
  for (let n = Math.max(0, Math.floor((from - WEEKEND.first) / WEEKEND.every)); WEEKEND.first + n * WEEKEND.every < to; n++) {
    const at = WEEKEND.first + n * WEEKEND.every;
    all.push({ id: `xp-${day(at)}`, kind: 'xp', from: at, to: at + WEEKEND.long });
  }
  return all.filter((e) => e.to > from && e.from < to);
}

type Row = { id: string; kind: EventKind; starts: number; ends: number; map: string; stopped: number };
// Everything that is on at some moment between the two, the first one first.
export function eventsBetween(from: number, to: number): GameEvent[] {
  // A stopped one also when it is over: the rule would bring it back.
  const rows = q('SELECT * FROM instagib_events WHERE (ends > ? OR stopped > 0) AND starts < ?').all(from, to) as Row[];
  const mine = new Set(rows.map((r) => r.id));
  return [
    ...byRule(from, to).filter((e) => !mine.has(e.id)),
    ...rows.filter((r) => r.kind in EVENT_KINDS && r.ends > r.starts && r.ends > from).map((r) => ({ id: r.id, kind: r.kind, from: r.starts, to: r.ends, ...(r.map && { map: r.map }) })),
  ].sort((a, b) => a.from - b.from || a.to - b.to);
}

// One that is on right now, for what it changes outside of the pay: a map in every
// vote, and where Play leads.
export const eventOn = (kind: EventKind, now = Date.now()): GameEvent | undefined => eventsBetween(now, now + 1).find((e) => e.kind === kind);

const AHEAD = 15 * DAY; // so the next double XP weekend is always among them
export function eventsNow(now = Date.now()): EventsNow {
  since(); // from the first time anybody looks
  return { now, events: eventsBetween(now, now + AHEAD) };
}

// What a match pays twice.
export const twiceNow = (from: number, to: number): Twice => twiceIn(eventsBetween(from, to + 1), from, to);

// The Rush hour a match was played in, if any, by the same rule.
export const rushIn = (from: number, to: number): string | undefined => eventsBetween(from, to + 1).find((e) => e.kind === 'rush')?.id;

// What was given out because of events, for the staff page: matches, coins, XP.
export function countEvents(more: { xp: number; coins: number }, now: number): void {
  for (const [what, n] of Object.entries(more)) if (n > 0) {
    count(`event.${what}`, n, now);
    count(`event.${what}.n`, 1, now);
  }
}

// ── Staff ────────────────────────────────────────────────────────────────────
type No = { ok: false; error: string };
export function addEvent(actor: string, raw: { kind?: unknown; from?: unknown; to?: unknown; map?: unknown }, now = Date.now()): { ok: true; event: GameEvent } | No {
  const kind = String(raw.kind) as EventKind;
  if (!(kind in EVENT_KINDS) || kind === 'rush') return { ok: false, error: 'bad_kind' };
  const from = Math.max(now, Number(raw.from));
  const to = Number(raw.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < EVENT_LIMITS.least || to - from > EVENT_LIMITS.days[kind] * DAY + HOUR || from - now > EVENT_LIMITS.ahead) return { ok: false, error: 'bad_time' };
  const map = kind === 'map' ? String(raw.map ?? '') : '';
  if (kind === 'map' && !ONLINE_MAP_POOL.includes(map)) return { ok: false, error: 'bad_map' };
  const { twice } = EVENT_KINDS[kind];
  if (eventsBetween(from, to).some((e) => e.kind === kind || (twice && e.kind !== 'rush' && EVENT_KINDS[e.kind].twice === twice))) return { ok: false, error: 'at_once' };
  const event: GameEvent = { id: `${kind}-${randomBytes(4).toString('hex')}`, kind, from, to, ...(map && { map }) };
  q('INSERT INTO instagib_events (id, kind, starts, ends, map) VALUES (?, ?, ?, ?, ?)').run(event.id, kind, from, to, map);
  audit({ event: 'admin.event', actorId: actor, targetId: event.id, detail: { name: eventName(event), when: `${new Date(from).toISOString().slice(0, 16)} to ${new Date(to).toISOString().slice(0, 16)} UTC`, map } });
  return { ok: true, event };
}

// Now, if it is on; else it doesn't come. The matches that saw it still get what it
// promised, and the rule goes on with the next one.
export function stopEvent(actor: string, id: string, now = Date.now()): { ok: true } | No {
  const e = eventsBetween(now, now + EVENT_LIMITS.ahead).find((x) => x.id === id);
  if (!e) return { ok: false, error: 'not_found' };
  q(`INSERT INTO instagib_events (id, kind, starts, ends, map, stopped) VALUES (@id, @kind, @from, @ends, @map, @now)
     ON CONFLICT (id) DO UPDATE SET ends = excluded.ends, stopped = excluded.stopped`).run({ id, kind: e.kind, from: e.from, ends: Math.max(e.from, Math.min(e.to, now)), map: e.map ?? '', now });
  audit({ event: 'admin.event_stop', actorId: actor, targetId: id, detail: { name: eventName(e) } });
  return { ok: true };
}

// The first day there were events, so that nothing older is listed as one, and so
// that Rush hour, there every day, is not compared with itself.
function since(): number {
  const known = pluck(`SELECT v FROM instagib_meta WHERE k = 'events_since'`).get();
  if (known !== undefined) return Number(known);
  const now = Date.now();
  q(`INSERT INTO instagib_meta (k, v) VALUES ('events_since', ?)`).run(String(now));
  return now;
}

const WEEK = 7 * DAY;
const here = (from: number, to: number): number | null => pluck('SELECT AVG(online) FROM instagib_concurrency WHERE ts >= ? AND ts < ?').get(from, to) as number | null;
const middle = (all: (number | null)[]): number | null => { const n = all.filter((x) => x !== null); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
// The last ones, with how many people were here then and in the same hours of the
// same weekdays, four weeks of them, before there was any: whether it brings anybody.
// Rush hours by sevens.
export function eventsPast(now = Date.now(), days = 28): EventPast[] {
  const first = since();
  const past = eventsBetween(Math.max(first, now - days * DAY), now).filter((e) => e.to <= now && e.from >= first).reverse();
  const hours = past.filter((e) => e.kind === 'rush');
  const groups = past.filter((e) => e.kind !== 'rush').map((e) => [e]);
  for (let i = 0; i < hours.length; i += 7) groups.push(hours.slice(i, i + 7));
  return groups.sort((a, b) => b[0].to - a[0].to).map((g) => {
    const { twice } = EVENT_KINDS[g[0].kind];
    const usual = g.map((e) => {
      const back = Math.ceil((e.to - first) / WEEK);
      return middle([0, 1, 2, 3].map((w) => here(e.from - (back + w) * WEEK, e.to - (back + w) * WEEK)));
    });
    const sum = (key: string): number => g.reduce((n, e) => n + daysBetween(dayOf(e.from), dayOf(e.to - 1) + 1, true).reduce((m, d) => m + (d.totals?.[key] ?? 0), 0), 0);
    return {
      ...g[0], from: g[g.length - 1].from, times: g.length, online: middle(g.map((e) => here(e.from, e.to))), usual: middle(usual),
      matches: twice ? sum(`event.${twice}.n`) : null, more: twice ? sum(`event.${twice}`) : null,
    };
  });
}
