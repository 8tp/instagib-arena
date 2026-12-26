// When a casual match ends, per mode: a score to reach, a clock, and what a tie
// means. No sockets, no rooms, so it can be read and tested on its own.
//
// A new mode adds a row to RULES and says what its sides and their scores are
// (`sidesOf` in instagib-game.ts); everything else (the clock, overtime, the
// messages, the break) follows. Ranked is a duel here, and ends in a rating instead
// of a vote.
import { DUEL_FRAG_LIMIT, MATCH_FRAG_LIMIT, TDM_FRAG_LIMIT, type GameMode } from '../src/game/constants';
import { POST_MATCH_RESET_SEC } from '../src/game/arena-data';
import { hillLimit, TEAMS_FROM } from '../src/game/hill/rules';
import { RESULTS_SEC } from '../src/game/replay-program';

export const TIME_LIMIT_MS = Math.max(1, Number(process.env.MATCH_TIME_LIMIT_SEC) || 300) * 1000;
const RESUME_MIN_MS = 60_000; // a match that had stopped for want of an opponent gets at least this long
export const FEW = 3; // this few fighters play to…
export const FEW_LIMIT = 15; // …this, in kills
const TOO_LATE = 10; // once somebody has this many, more people joining no longer moves the finish line away

// From the last frag to the next match: the vote (under the replays and then the
// results), then the get-ready on the new map. It is longer only when the replays
// need it, so that the results always get their RESULTS_SEC.
export const BREAK_SEC = 24;
export const BREAK_MOST_SEC = 27; // the longest replays (15 s)
export const voteMs = (replays: number): number =>
  Math.round((Math.min(BREAK_MOST_SEC, Math.max(BREAK_SEC, replays + RESULTS_SEC + POST_MATCH_RESET_SEC)) - POST_MATCH_RESET_SEC) * 1000);

type Rule = { limit: number };
export const RULES: Record<Exclude<GameMode, 'hill'>, Rule> = {
  ffa: { limit: MATCH_FRAG_LIMIT },
  tdm: { limit: TDM_FRAG_LIMIT },
  duel: { limit: DUEL_FRAG_LIMIT },
};

// Two teams or everyone for themselves? Asked when a match starts, and it stays
// so to its end: a sixth player on the hill plays along until the next one.
export const teamsIn = (mode: GameMode, people: number): boolean => mode === 'tdm' || (mode === 'hill' && people >= TEAMS_FROM);

// One contestant: a person, or a team.
export type Side = { key: string; score: number };

export type MatchState = {
  limit: number;
  fighters: number;
  teams: boolean;
  endsAt: number; // server clock; 0 = stopped (nobody to play against)
  leftMs: number; // what was on the clock when it stopped
  overtime: boolean; // time is up and it is a tie: the next kill that breaks it wins
};

const limitFor = (mode: GameMode, fighters: number, teams: boolean): number => {
  if (mode === 'hill') return hillLimit(fighters, teams);
  return fighters <= FEW ? Math.min(FEW_LIMIT, RULES[mode].limit) : RULES[mode].limit;
};

export function newMatch(mode: GameMode, fighters: number, startsAt: number, teams = mode === 'tdm'): MatchState {
  const running = fighters > 1;
  return { limit: limitFor(mode, fighters, teams), fighters, teams, endsAt: running ? startsAt + TIME_LIMIT_MS : 0, leftMs: TIME_LIMIT_MS, overtime: false };
}

// Somebody came or went.
export function setFighters(m: MatchState, mode: GameMode, fighters: number, sides: Side[], now: number): void {
  if (fighters === m.fighters) return;
  m.fighters = fighters;
  const best = Math.max(0, ...sides.map((s) => s.score));
  const limit = limitFor(mode, fighters, m.teams);
  if (mode === 'hill') m.limit = best < TOO_LATE ? limit : m.limit; // more people, fewer points each: the line only moves early on
  else if (limit < m.limit) m.limit = Math.max(limit, best + 1);
  else if (limit > m.limit && best < TOO_LATE) m.limit = limit;
  if (fighters < 2 && m.endsAt > 0) {
    m.leftMs = Math.max(0, m.endsAt - now);
    m.endsAt = 0;
    m.overtime = false;
  } else if (fighters > 1 && m.endsAt === 0) {
    m.endsAt = now + Math.max(RESUME_MIN_MS, m.leftMs);
  }
}

// Has anybody won? Puts the match into overtime when time runs out on a tie.
export function winnerOf(m: MatchState, sides: Side[], now: number): string | null {
  let top: Side | null = null;
  let tied = false;
  for (const s of sides) {
    if (!top || s.score > top.score) {
      top = s;
      tied = false;
    } else if (s.score === top.score) tied = true;
  }
  if (!top || tied) {
    if (m.endsAt > 0 && now >= m.endsAt) m.overtime = true;
    return null;
  }
  return top.score >= m.limit || m.overtime || (m.endsAt > 0 && now >= m.endsAt) ? top.key : null;
}

// Who was alone in front when a match had to stop early, if they had come far
// enough for it to count.
export function clearLeader(sides: Side[], atLeast: number): string | null {
  const [first, second] = [...sides].sort((a, b) => b.score - a.score);
  return first && first.score >= Math.max(1, atLeast) && first.score > (second?.score ?? 0) ? first.key : null;
}
