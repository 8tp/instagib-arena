// Numbers per day for the staff page, in one small table. Counts only: no row says
// anything about one person.
//
// Two sources. What the log can tell is added up once a day is over, and for today
// as it goes on. What the log can't tell (which maps, which browsers, how long the
// game took to load) is counted as it happens: count().
//
// SQLite runs on the game's thread, so a day is read in slices and the game goes on
// between them.

import { SITS } from '../src/game/count-groups';
import './casino-book'; // makes its table
import { firstSteps, WEEK_AFTER } from './first-days';
import { q } from './economy';
import { sqlite } from './sqlite';
import { flushWrites, writeLater } from './write-buffer';

export const DAY = 86_400_000;
export const dayOf = (ts: number): number => Math.floor(ts / DAY); // UTC
export const KEEP_DAYS = 180; // as far back as days are added up: twice the longest span on the page

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_day_totals (
  day INTEGER NOT NULL, -- days since 1970, UTC
  key TEXT NOT NULL,
  n   REAL NOT NULL,
  PRIMARY KEY (day, key)
);
`);

export type Totals = Record<string, number>;

// ── Counted as it happens ────────────────────────────────────────────────────
// They wait in memory and go out with the other rows that can wait.
let waiting = new Map<string, number>(); // `day key`
const MAX_KEYS = 500; // a day; whatever a browser sends can't make more

export function count(key: string, n = 1, now = Date.now()): void {
  if (waiting.size === 0) writeLater(write);
  const at = `${dayOf(now)} ${key}`;
  if (!waiting.has(at) && waiting.size >= MAX_KEYS) return;
  waiting.set(at, (waiting.get(at) ?? 0) + n);
}
function write(): void {
  const all = waiting;
  waiting = new Map();
  q(`INSERT OR IGNORE INTO instagib_meta (k, v) VALUES ('counted_since', ?)`).run(String(dayOf(Date.now()) + 1));
  for (const [at, n] of all) {
    const cut = at.indexOf(' ');
    q('INSERT INTO instagib_day_totals (day, key, n) VALUES (?, ?, ?) ON CONFLICT (day, key) DO UPDATE SET n = n + excluded.n').run(Number(at.slice(0, cut)), at.slice(cut + 1), n);
  }
}

// Older days know nothing of these: not a zero, and nothing to compare with. Guests came
// with the same release.
const COUNTED = /^(guests$|first\.named$|(map|mode|from|browser|system|fps|fpslow|look|menuload|matchload|tech|step\.new|event|ranked\.(wait|apart|gaveup))\b)/;
// The first whole day they were counted.
export function countedSince(now = Date.now()): number {
  const row = q(`SELECT v FROM instagib_meta WHERE k = 'counted_since'`).get() as { v: string } | undefined;
  return row ? Number(row.v) : dayOf(now) + 1;
}
export const onlyKnown = (day: number, totals: Totals, since: number): Totals => (day >= since ? totals : Object.fromEntries(Object.entries(totals).filter(([key]) => !COUNTED.test(key))));

// ── Added up from the log ────────────────────────────────────────────────────
const SLICE = 600; // rows at a time: well under 10 ms
const breath = (): Promise<void> => new Promise((r) => setImmediate(r));
type LogRow = { id: number; ts: number; event: string; actor_id: string; detail: string };

// A piece of a day, however much of it there is yet: `to` can be moved on.
export class Tally {
  readonly totals: Totals = {};
  private who = new Set<string>();
  private guests = 0;
  private asked = 0; // of `who`, how many were looked up
  private at: { ts: number; id: number };
  private going: Promise<void> | null = null;
  private sits = new Map<string, { at: number; n: number }>(); // whoever plays: their last match, and how many in a row
  constructor(from: number) {
    this.at = { ts: from, id: 0 };
  }

  async readTo(to: number): Promise<Totals> {
    while (this.going) await this.going;
    this.going = this.read(to);
    try {
      await this.going;
    } finally {
      this.going = null;
    }
    const totals: Totals = { ...this.totals, players: this.who.size - this.guests, guests: this.guests };
    for (const { n } of this.sits.values()) sitting(totals, n); // the ones that may go on
    return totals;
  }

  private async read(to: number): Promise<void> {
    for (;;) {
      const rows = q('SELECT id, ts, event, actor_id, detail FROM instagib_audit WHERE (ts, id) > (@ts, @id) AND ts < @to ORDER BY ts, id LIMIT @n').all({ ...this.at, to, n: SLICE }) as LogRow[];
      for (const r of rows) this.add(r);
      if (rows.length > 0) this.at = { ts: rows[rows.length - 1].ts, id: rows[rows.length - 1].id };
      await breath();
      if (rows.length < SLICE) break;
    }
    const ids = [...this.who].slice(this.asked);
    for (let i = 0; i < ids.length; i += SLICE) {
      this.guests += (q('SELECT COUNT(*) AS n FROM instagib_users WHERE is_guest = 1 AND id IN (SELECT value FROM json_each(?))').get(JSON.stringify(ids.slice(i, i + SLICE))) as { n: number }).n;
      await breath();
    }
    this.asked = this.who.size;
  }

  // Matches with less than half an hour between them are one sitting.
  private sit(id: string, at: number): void {
    const had = this.sits.get(id);
    if (had && at - had.at < SITTING) return void this.sits.set(id, { at, n: had.n + 1 });
    if (had) sitting(this.totals, had.n);
    this.sits.set(id, { at, n: 1 });
  }

  private plus(key: string, n: unknown): void {
    if (typeof n === 'number' && Number.isFinite(n) && n !== 0) this.totals[key] = (this.totals[key] ?? 0) + n;
  }

  private add(r: LogRow): void {
    const of = MEANS[r.event];
    if (!of) return;
    let d: Record<string, unknown> = {};
    try {
      d = JSON.parse(r.detail) as Record<string, unknown>;
    } catch {
      /* cut off or empty: it still counts as one */
    }
    if (r.actor_id && (r.event === 'match' || r.event === 'login')) this.who.add(r.actor_id);
    if (r.actor_id && r.event === 'match') {
      this.sit(r.actor_id, r.ts);
      this.plus('sat', 1);
      if (d.offline !== true) this.plus('ms.who', d.durationMs); // of those in `players` and `guests`
    }
    of((key) => this.plus(key, 1), (key, n) => this.plus(key, n), d, !r.actor_id);
  }
}
const SITTING = 30 * 60_000;
function sitting(t: Totals, n: number): void {
  for (const key of ['sits', `sits.${n >= SITS[2] ? 3 : n >= SITS[1] ? 2 : n >= SITS[0] ? 1 : 0}`]) t[key] = (t[key] ?? 0) + 1;
}

type One = (key: string) => void;
type Sum = (key: string, n: unknown) => void; // nothing if the row doesn't say
const word = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9_-]{1,24}$/i.test(v) ? v : 'other');
// Only what is known: a value can't invent a key.
const MEANS: Record<string, (one: One, sum: Sum, d: Record<string, unknown>, nobody: boolean) => void> = {
  match(one, sum, d) {
    sum('in.matches', d.credits);
    if (d.offline === true) {
      one('practice');
      sum('practice.ms', d.durationMs);
      return;
    }
    one('played');
    one(`played.${word(d.mode)}`);
    sum('ms', d.durationMs);
    if (d.botsOnly === true) one('played.bots');
    if (d.partial === true && d.called !== true) {
      one('left');
      one(`left.${word(d.mode)}`);
    }
    if (typeof d.matchMs === 'number') {
      for (const key of ['long', `long.${word(d.mode)}`]) {
        one(`${key}.n`);
        sum(`${key}.ms`, d.matchMs);
      }
    }
  },
  register: (one) => one('accounts'),
  guest: (one) => one('new.guests'),
  login: (one) => one('logins'),
  'account.deleted': (one) => one('deleted'),
  funnel(one, _, d, nobody) {
    const src = d.src === 'wavedash' ? 'wavedash' : 'web';
    one(`step.${word(d.step)}.${src}`);
    if (nobody && d.step === 'menu') one(`step.new.${src}`); // no robot chosen yet
    if (d.step === 'practice_start' || (d.step === 'match_start' && (d.mode === 'training' || d.mode === 'solo' || d.mode === 'challenge'))) one(`alone.${word(d.mode)}`);
  },
  'case.open'(one, sum, d) {
    one('cases');
    one(`cases.${word(d.case)}`);
    sum('out.cases', d.cost);
    if (d.repeat) one('cases.repeat');
  },
  'item.buy'(one, sum, d) {
    one('bought');
    sum('out.items', d.price);
  },
  'item.salvage'(_, sum, d) {
    sum('salvaged', d.n);
    sum('in.salvage', d.gained);
  },
  'code.redeem': (_, sum, d) => sum('in.codes', d.credits),
  'inbox.claim': (_, sum, d) => sum('in.gifts', d.credits),
  'weekly.medal': (_, sum, d) => sum('in.weekly', d.credits),
  'admin.grant_econ': (_, sum, d) => sum('in.staff', d.credits),
  'market.list': (_, sum, d) => sum('out.fees', d.fee),
  'market.sale'(one, sum, d) {
    one('sales');
    sum('sales.coins', d.price);
    sum('out.tax', d.tax);
  },
  'trade.accept': (one) => one('trades'),
  battle(one, sum, d) { // its cases are not among `cases`: they are drawn by other rules
    one('battles');
    sum('out.battles', 2 * Number(d.cost));
  },
  'ranked.match'(one, _, d) {
    one('ranked');
    const [won, lost] = [Number(d.winnerRating) - Number(d.dW), Number(d.loserRating) - Number(d.dL)]; // before it
    if (Number.isFinite(won - lost) && won !== lost) one(won > lost ? 'ranked.expected' : 'ranked.upset');
  },
  mail: (one, _, d) => one(`mail.${word(d.result)}`),
};

// What other tables know about a piece of a day.
export function besides(from: number, to: number): Totals {
  const one = (sql: string): number => ((q(sql).get(from, to) as { n: number | null }).n ?? 0);
  return {
    reports: one('SELECT COUNT(*) AS n FROM instagib_reports WHERE at >= ? AND at < ?'),
    feedback: one('SELECT COUNT(*) AS n FROM instagib_feedback WHERE ts >= ? AND ts < ?'),
    peak: one('SELECT MAX(online) AS n FROM instagib_concurrency WHERE ts >= ? AND ts < ?'),
    minutes: one('SELECT SUM(online) AS n FROM instagib_concurrency WHERE ts >= ? AND ts < ?'), // everybody's, together: one sample a minute
    // What the games corner kept: bets less what was paid out. Below nothing on a day people won.
    'out.casino': one(`SELECT ROUND(SUM(bet) - SUM(won) / 100.0 - SUM(jackpots)) AS n FROM instagib_casino_days WHERE day * ${DAY} >= ? AND day * ${DAY} < ?`),
  };
}

// ── The days that are over ───────────────────────────────────────────────────
const DONE = 'done'; // this day was added up
let filling: Promise<number> | null = null;
let reached = Infinity; // while it goes on: the oldest day that is done
export const isFilling = (): boolean => filling !== null;
// The newest first, so the page has something to show at once.
export function fillDays(now = Date.now(), back = KEEP_DAYS): Promise<number> {
  filling ??= fill(now, back).finally(() => { filling = null; });
  return filling;
}
// The last `days` are there; the older ones may still be on their way.
export async function haveDays(now: number, days: number): Promise<void> {
  fillDays(now).catch((err) => console.error('[day-totals]', err));
  while (filling && reached > dayOf(now) - days) await new Promise((r) => setTimeout(r, 10));
}
function set(day: number, totals: Totals): void {
  for (const [key, v] of Object.entries(totals)) q('INSERT INTO instagib_day_totals (day, key, n) VALUES (?, ?, ?) ON CONFLICT (day, key) DO UPDATE SET n = excluded.n').run(day, key, v);
}
async function fill(now: number, back: number): Promise<number> {
  reached = Infinity;
  flushWrites();
  const today = dayOf(now);
  const first = (q('SELECT MIN(ts) AS ts FROM instagib_audit').get() as { ts: number | null }).ts;
  if (first === null) return 0;
  const done = new Set((q('SELECT day FROM instagib_day_totals WHERE key = ? AND day >= ?').all(DONE, today - back) as { day: number }[]).map((r) => r.day));
  let n = 0;
  const oldest = Math.max(today - back, dayOf(first));
  for (let day = today - 1; day >= oldest; day--) {
    if (done.has(day)) {
      reached = day;
      continue;
    }
    const totals = { ...(await new Tally(day * DAY).readTo((day + 1) * DAY)), ...besides(day * DAY, (day + 1) * DAY), [DONE]: 1 };
    // What became of whoever came on an earlier day is known by now.
    const next = day - 1 >= oldest ? await firstSteps(day - 1, 'next') : {};
    const week = day - WEEK_AFTER >= oldest ? await firstSteps(day - WEEK_AFTER, 'week') : {};
    sqlite.transaction(() => {
      set(day, totals);
      set(day - 1, next);
      set(day - WEEK_AFTER, week);
    })();
    n++;
    reached = day;
    await breath();
  }
  return n;
}

// Days from `from` up to and without `to`. A day nobody has added up yet is null;
// with `partly`, what was counted as it happened is there already.
export function daysBetween(from: number, to: number, partly = false): { day: number; totals: Totals | null }[] {
  const rows = q('SELECT day, key, n FROM instagib_day_totals WHERE day >= ? AND day < ?').all(from, to) as { day: number; key: string; n: number }[];
  const by = new Map<number, Totals>();
  for (const r of rows) {
    const t = by.get(r.day) ?? {};
    t[r.key] = r.n;
    by.set(r.day, t);
  }
  return Array.from({ length: Math.max(0, to - from) }, (_, i) => {
    const totals = by.get(from + i);
    return { day: from + i, totals: totals && (partly || totals[DONE]) ? totals : null };
  });
}
