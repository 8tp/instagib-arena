// What the range tells the screen (React) twenty times a second. Types only, and
// no imports: game/types.ts takes from here, and the server reads that.

export type DrillId = 'warmup' | 'flick' | 'strafe' | 'air' | 'doors' | 'behind' | 'heads' | 'duel' | 'course';
// Other ends for a drill, only in the weekly challenge (session.ts): the first miss
// ends it; bots that get better as long as you have lives; robots that come faster
// until three got away.
export type Rule = 'nomiss' | 'climb' | 'strikes';
export type WeeklyId = 'flick' | 'course' | 'nomiss' | 'climb' | 'doors' | 'air' | 'strikes'; // weekly.ts
export type FreeMoves = 'still' | 'strafe' | 'air' | 'mix';
export type Free = { robots: number; moves: FreeMoves; shoot: boolean; fast: boolean };
// x: + is too far (ahead of a robot that runs, past one you turned to), − is not
// far enough. y: metres above the feet.
export type ShotMark = { x: number; y: number; hit: boolean; head: boolean; wall: boolean }; // wall: right on it, but something was in front

export type Medal = 0 | 1 | 2 | 3 | 4; // none, bronze, silver, gold, the fourth
export type TrainingResult = {
  key: number;
  drill: DrillId;
  score: number; // hits; the course: seconds; the duel: your points
  against: number; // duel: the bot's points
  level: number | null; // duel: the level you fought
  next: number | null; // … and the one that comes now
  shots: number;
  landed: number;
  lost: number;
  falls: number;
  perHit: number | null;
  marks: ShotMark[];
  splits: { part: string; time: number; best: number | null }[]; // course, one per part
  medal: Medal;
  limits: readonly number[]; // bronze, silver, gold, the fourth
  best: number | null; // before this run
  isBest: boolean;
  tip: number | null; // sensitivity: 0.08 = 8 % faster
  tried: boolean; // the tip is on and can be taken back
};
// What became of the last try at the weekly challenge (weekly-run.ts).
export type WeeklyNews =
  | { is: 'saving' } // also while the server is busy or away for a moment
  | { is: 'saved' | 'kept'; place: number; of: number; guest: boolean; paid: number; over: boolean } // kept: your best was better. over: it counts for the week that just ended
  | { is: 'old game'; reload: boolean } // released since; it can't count any more
  | { is: 'away' } // no connection, gone
  | { is: 'refused' }; // the server did not take it
// The next thing above you: your own best, a medal, or somebody on the board.
export type WeeklyNext = { who: 'you' | 'medal' | 'player'; name: string; medal: Medal; score: number };
export type WeeklyLine = { place: number; name: string; score: number; me: boolean };
export type WeeklyHud = { id: WeeklyId; lives: number | null; best: number | null; next: WeeklyNext | null; news: WeeklyNews | null; board: readonly WeeklyLine[] };
export type TrainingHud = {
  weekly: WeeklyHud | null; // the drill is a try at this week's challenge
  drill: DrillId | null; // null = free practice
  phase: 'ready' | 'live' | 'done';
  left: number | null; // seconds left
  time: number | null; // the course's clock
  score: number;
  against: number | null; // duel
  level: number;
  best: number | null;
  split: number | null; // course: seconds behind (+) or ahead of (−) your ghost at the last gate
  miss: { n: number; side: number; up: number } | null;
  down: boolean; // shot in a duel
  result: TrainingResult | null;
  list: boolean; // the list of drills is open
  at?: number | null; // … and a pad is on this line
  bests: Partial<Record<DrillId, { score: number; medal: Medal }>>;
  free: Free;
  first: FirstStep | null; // the first minute
};
export type FirstStep = 'look' | 'shoot' | 'jump' | 'boost' | 'dash' | 'go';
