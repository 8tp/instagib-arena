// What the staff page and the server tell each other about people: reports, what was
// done, and who somebody is. Types only, the server reads them too.
import type { ActionReason, ReportReason } from '../game/moderation';
import type { ActionKind, Length } from '../game/staff-lists';

export type ActError = 'bad_request' | 'not_found' | 'staff' | 'bad_name' | 'taken' | 'unranked' | 'already' | 'undone';
export type ActAsk = { player: string; kind: ActionKind; reason?: ActionReason; length?: Length; note?: string; name?: string; reports?: number[] };

export type ActionView = {
  id: number;
  at: number;
  kind: ActionKind;
  reason: ActionReason | '';
  until: number; // 0 = for good, or it has no length
  note: string;
  old: string; // kind 'name': the one before
  by: string;
  undoneAt: number;
  undoneBy: string;
  on: boolean; // still counts
};

// A match as the server saw it when somebody was reported.
export type MatchFacts = {
  mode: string;
  map: string;
  ranked: boolean;
  began: number;
  secs: number;
  frags: number; // as on the scoreboard, bots included
  best: number; // the leader's
  kills: number; // people only, like the four below
  deaths: number;
  headshots: number;
  shots: number;
  hits: number;
  streak: number;
  sight: { n: number; ms: number } | null; // from first being able to see them to the shot, the middle one of n frags
  ping: number;
  left: 'quit' | 'dropped' | ''; // gone before the end
  idle: number; // seconds without moving or shooting, at that moment
  sameNet: boolean; // reporter and reported behind one address
  odd?: true; // the third match in a row whose view didn't turn like their stick
};
export type ChatLine = { at: number; text: string; menu?: true };
export type CareerFacts = { level: number; games: number; kills: number; deaths: number; headshots: number; accuracy: number | null; since: number };
export type ReportFacts = { match?: MatchFacts; career?: CareerFacts; chat?: ChatLine[] };

export type SeenReason = ReportReason | 'stick'; // 'stick': the server's own
export type ReportView = {
  id: number;
  at: number;
  reason: SeenReason;
  weight: number;
  by: { id: string; name: string; made: number; useful: number }; // id '' = a guest we don't know
  facts: ReportFacts;
  said?: number; // in a list: how many lines there are to read
  closedAt: number;
  closedBy: string;
  outcome: 'acted' | 'nothing' | '';
};
// Everything open about one player, or everything that was closed together.
export type ReportCase = {
  key: string;
  player: { id: string; name: string; guest: boolean; gone: boolean };
  score: number;
  last: number;
  reports: ReportView[];
};
export type Queue = { cases: ReportCase[]; open: number };

// Somebody who has played from the same address. Shown to staff, never acted on by itself.
export type MaybeSame = { id: string; name: string; since: number; last: number; shared: number; behind: number; suspended: boolean; muted: boolean };
export type PersonView = {
  id: string;
  name: string;
  guest: boolean;
  admin: boolean;
  verified: boolean;
  career: CareerFacts;
  rating: { rating: number; games: number } | null;
  standing: { muted: number | null; suspended: number | null; offBoards: boolean }; // until; null = no
  recent: { n: number; kills: number; perMinute: number; accuracy: number | null; headshots: number; left: number } | null; // the last 30 matches against people
  actions: ActionView[];
  reports: ReportView[];
  made: { all: number; useful: number };
  maybe: MaybeSame[];
};
