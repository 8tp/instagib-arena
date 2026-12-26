// What the staff page asks the server for: Today, the queue, players, the log and
// the search. Types only, the server reads them too.
import type { ItemInstanceWire } from '../game/items/types';
import type { ActionView, CareerFacts, PersonView, ReportCase } from './people';

// Counts of one day by name ("played", "accounts", ...). server/day-totals.ts makes
// them; what each one means is in src/admin/numbers.ts.
export type Totals = Record<string, number>;
export type Day = { day: number; totals: Totals | null }; // days since 1970, UTC. null: not added up yet

// ── Today ────────────────────────────────────────────────────────────────────
export type Here = { id: string; name: string; at: 'menu' | 'match' | 'watching' | 'hub'; mode: string; map: string; ranked: boolean; since: number }; // id '' = a guest without an account
export type Check = { id: string; state: 'good' | 'look' | 'bad'; what: string; more?: string };
export type Today = {
  at: number;
  live: { online: number; inMatch: number; rooms: number; bots: number; hidden: number }; // hidden: chose to appear offline
  here: Here[];
  soFar: Totals;
  before: Totals; // the same day last week, up to the same time
  days: Day[]; // the last 14 that are over, oldest first
  online: { from: number; step: number; now: (number | null)[]; before: (number | null)[] }; // the most in each step, and a week before
  checks: Check[];
};

// ── Several days ─────────────────────────────────────────────────────────────
// All days that are over in a span added up, and the same number of days before it.
// `known`: how many of them were added up. `counted`: how many of those are from `since`
// on, the first whole day with guests, maps, votes, sources and speed in it.
export type Span = { sum: Totals; known: number; counted: number };
export type Days = { at: number; back: number; since: number; filling: boolean; now: Span; before: Span; days: Day[]; soFar: Totals }; // days: both, oldest first, only what a chart or a share needs
export type BrowserError = { what: string; place: string; n: number; first: number; last: number };
export type Tech = {
  up: number; // ms
  memory: { now: number; most: number }; // bytes
  database: number;
  disk: { free: number; all: number } | null;
  download: { name: string; bytes: number }[]; // what a first visit loads, packed
  live: { online: number; rooms: number; loopLagMs: number; loopLagMaxMs: number };
  errors: BrowserError[];
};
export type Price = { def: string; sold: number; middle: number; low: number; high: number; offer: number | null; offers: number };
export type OddSale = { at: number; def: string; price: number; usual: number; from: { id: string; name: string }; to: { id: string; name: string } };
// What new players have by so many hours of play, next to what the simulation says.
export type PaceAt = { opens: number; repeats: number; paid: number };
export type Pace = { since: number; marks: (PaceAt & { hours: number; players: number; expected: PaceAt })[] };
export type Economy = {
  coins: number; holders: number; cases: number;
  richest: { id: string; name: string; coins: number; items: number; made: number }[];
  held: { items: number; listed: number; tiers: Record<string, number>; top: { def: string; n: number }[] };
  prices: Price[];
  odd: OddSale[];
};

// ── The queue ────────────────────────────────────────────────────────────────
export type NameDoubt = { id: string; name: string; since: number; why: 'staff' | 'word' };
export type MailStop = { day: number; kind: string; refused: number; failed: number; sent: number };
export type FeedbackRow = { id: number; ts: number; playerId: string; playerName: string; type: string; title: string; body: string; status: string; userAgent: string; updatedAt: number };
export type Desk = { reports: ReportCase[]; feedback: FeedbackRow[]; names: NameDoubt[]; mail: MailStop[]; waiting: number };

// ── Players ──────────────────────────────────────────────────────────────────
export type PlayerLine = {
  id: string;
  name: string;
  guest: boolean;
  admin: boolean;
  verified: boolean;
  made: number;
  seen: number;
  level: number;
  games: number;
  kills: number;
  deaths: number;
  accuracy: number | null;
  coins: number;
  rating: number | null;
  reports: number; // open ones
  muted: boolean;
  suspended: boolean;
  offBoards: boolean;
};
export type Players = { players: PlayerLine[]; all: number };

// ── Everything about one ─────────────────────────────────────────────────────
export type PersonMatch = { id: number; at: number; mode: string; offline: boolean; won: boolean; kills: number; deaths: number; accuracy: number; headshots: number; ms: number | null; left: boolean; bots: boolean };
export type PersonMore = {
  coins: number;
  rolls: number;
  seen: number;
  hasMail: boolean; // an email address to set a new password with; the address itself stays on the server
  wavedash: boolean;
  friends: number;
  look: { slot: string; def: string }[];
  items: { n: number; listed: number; best: ItemInstanceWire[] };
  matches: PersonMatch[];
  weekly: { week: number; score: number; medal: number; tries: number; hidden: boolean }[];
  letters: { id: number; at: number; title: string; kind: string; read: boolean }[];
  log: LogLine[];
};
export type Person = PersonView & { more: PersonMore };

// ── The log ──────────────────────────────────────────────────────────────────
export type LogLine = { id: number; at: number; event: string; by: { id: string; name: string }; to: { id: string; name: string } | null; detail: Record<string, unknown> };
export type Log = { lines: LogLine[]; more: boolean; staff: { id: string; name: string }[]; kinds: string[] };

// ── The search ───────────────────────────────────────────────────────────────
export type Found = {
  players: { id: string; name: string; guest: boolean; level: number; seen: number }[];
  codes: { code: string; note: string }[];
  feedback: { id: number; title: string; name: string }[];
};
export type { ActionView, CareerFacts };
