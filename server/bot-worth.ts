// What the server's own bots are worth. On a quiet day a match with bots is the
// normal match, so it has to reward a regular player; a real opponent is always
// worth clearly more. All of it is decided here, one test per line of this table
// (tests/bot-rewards.test.ts).
//
//                          | a frag on a bot            | a match with nobody but bots
//  XP                      | 3 (30% of a real one)      | 30% of everything, from practice's daily allowance
//  Medals                  | shown, not paid            | the same
//  Daily and weekly goals  | counts                     | all of them, a win or top 3 over bots too *
//  Case meter              | counts as playing          | counts *
//  First Steps             | counts                     | counts
//  Achievements            | the starters and one-off   | those, movement, and simply having played
//                          | tricks (`bots`)            | (days, maps, matches)
//  Career, leaderboards,   | never                      | never
//  accuracy, ranked        |                            |
//  * the first BOT_MATCHES_A_DAY of a day.
//
// With at least one real opponent there it is a full match in every respect: only
// the frags on bots keep their own rate. "Top 3" is the place on the scoreboard,
// bots included; the achievement wants a real opponent, the goal does not.
// Offline matches are counted by the client and stay practice (progression.md).
//
// The numbers: BOT_MATCHES_A_DAY and METER in economy-numbers.ts, OFFLINE_XP_SCALE
// and OFFLINE_DAILY_XP_CAP in progression.ts.
import type { ChallengeDef } from '../src/game/challenges';
import { BOT_MATCHES_A_DAY } from '../src/game/economy-numbers';
import type { MatchDelta } from './db';

// Nobody real to play against.
export const practice = (d: MatchDelta): boolean => d.offline || !!d.bots?.only;

// The same match with the frags on bots in it, for whatever counts them.
export function withBots(d: MatchDelta): MatchDelta {
  const b = d.bots;
  if (!b) return d;
  return {
    ...d,
    offline: practice(d),
    kills: d.kills + b.kills,
    headshots: d.headshots + b.headshots,
    wins: b.only && b.won ? 1 : d.wins,
    shotsFired: Math.max(d.shotsFired, b.fired ?? 0),
    bestStreak: Math.max(d.bestStreak, b.streak ?? 0),
  };
}

// Does this match move that goal? `today` = matches without a real opponent that
// have counted today. (Offline: only the goals marked `bots`.)
export const movesGoal = (d: MatchDelta, goal: ChallengeDef, today: number): boolean =>
  d.offline ? !!goal.bots : !d.bots?.only || today < BOT_MATCHES_A_DAY;
