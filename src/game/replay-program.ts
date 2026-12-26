// The clock of the end-of-match replays: which moment of the match is on screen
// at each second, and how long every part takes. Pure data, THREE-free.
//
// The results come after it, in what is left of the break between two matches,
// and that break is made to fit (voteMs in server/match-rules.ts), so every length
// lives here:
//
//   final kill     ≤ 2.8 s   1.5 run-in · 1.1 slow motion · 0.2 still
//   the winner       2.2 s
//   intro            2.6 s
//   the play       ≤ 5.8 s   (an ordinary play ≤ 2.6 s)
//   last frame       0.7 s
//   ────────────────────────
//   most            14.1 s

export const REPLAYS_SEC = 15; // the most all of it may take
export const RESULTS_SEC = 8; // the results are up at least this long before the vote closes
export const FINAL_RUN_IN_SEC = 1.5;
export const FINAL_SLOW_SEC = 1.1;
const FINAL_STILL_SEC = 0.2;
export const WINNER_SEC = 2.2; // the winner, full screen
export const FINAL_SEC = FINAL_RUN_IN_SEC + FINAL_SLOW_SEC + FINAL_STILL_SEC + WINNER_SEC;
export const INTRO_SEC = 2.6;
export const PLAY_SEC = 5.8;
export const ORDINARY_PLAY_SEC = 2.6;
export const OUTRO_SEC = 0.7;
export const CINEMATIC_MAX_SEC = FINAL_SEC + INTRO_SEC + PLAY_SEC + OUTRO_SEC;

const SLOW_RATE = 0.3; // the instant the rail connects
const CUT_BEFORE_SEC = 0.07; // match-seconds before the shot the view leaves the eyes
export const LEAD_SEC = 1.15;
export const ORDINARY_LEAD_SEC = 0.95;
// Around each kill the play runs at real speed; the stretches between can hurry.
const NEAR_BEFORE_SEC = 0.6;
const NEAR_AFTER_SEC = 0.25;
const MAX_HURRY = 4;
const PLAY_SLOW_SEC = 0.75; // wall seconds of slow motion on the last kill
const EASE_SEC = 0.07; // rate changes glide over this much match time

export type Span = { from: number; to: number; rate: number };

const STEP = 1 / 240;

export class Program {
  private readonly ts: number[] = []; // match time per STEP_W of wall time
  private readonly stepW = 1 / 120;
  readonly total: number;
  // Wall seconds until the picture stands still.
  readonly moving: number;
  readonly startT: number;
  readonly endT: number;

  // `cut` = the match time from which the outside camera has the picture.
  constructor(spans: readonly Span[], hold: number, readonly cut: number | null = null) {
    this.startT = spans[0].from;
    this.endT = spans[spans.length - 1].to;
    const raw = (t: number) => (spans.find((s) => t < s.to) ?? spans[spans.length - 1]).rate;
    const rate = (t: number) => {
      let sum = 0;
      for (let i = -3; i <= 3; i++) sum += 1 / raw(Math.max(this.startT, Math.min(this.endT, t + (i / 3) * EASE_SEC)));
      return 7 / sum;
    };
    // Walk match time, laying down wall time, resampled to an even wall step.
    let wall = 0;
    let nextW = 0;
    for (let t = this.startT; t < this.endT; t += STEP) {
      const d = STEP / rate(t);
      while (nextW <= wall + d) {
        this.ts.push(Math.min(this.endT, t + ((nextW - wall) / d) * STEP));
        nextW += this.stepW;
      }
      wall += d;
    }
    this.moving = wall;
    this.total = wall + hold;
  }

  at(wall: number): number {
    if (wall >= this.moving) return this.endT;
    const x = Math.max(0, wall) / this.stepW;
    const i = Math.floor(x);
    if (i >= this.ts.length - 1) return this.endT;
    return this.ts[i] + (this.ts[i + 1] - this.ts[i]) * (x - i);
  }
}

// The match-ending shot: run in at real speed through the shooter's eyes, cut to
// the outside as they pull the trigger, slow motion through the hit, stand still.
// `earliest`: the run-in starts no sooner (see leadIn in replay-camera.ts).
export function finalProgram(killT: number, earliest: number, outside: boolean): Program {
  const from = Math.max(earliest, killT - FINAL_RUN_IN_SEC);
  const slowFrom = killT - CUT_BEFORE_SEC;
  return new Program(
    [
      { from, to: Math.max(from + 0.02, slowFrom), rate: 1 },
      { from: slowFrom, to: slowFrom + FINAL_SLOW_SEC * SLOW_RATE, rate: SLOW_RATE },
    ],
    FINAL_STILL_SEC,
    outside ? slowFrom : null,
  );
}

// The play: a lead-in, every kill at real speed, quicker between kills when the
// run is long, slow motion on the last one, then the last frame held.
export function playProgram(
  kills: readonly number[],
  earliest: number,
  good: boolean,
  outside: boolean,
  most = PLAY_SEC, // a break that is already running out allows less
): Program {
  const first = kills[0];
  const last = kills[kills.length - 1];
  const budget = Math.min(most, good ? PLAY_SEC : ORDINARY_PLAY_SEC);
  const from = Math.max(earliest, first - (good ? LEAD_SEC : ORDINARY_LEAD_SEC));
  const slowFrom = last - CUT_BEFORE_SEC;
  // Real-speed stretches, then what is left between them.
  const near: [number, number][] = [];
  for (const k of kills) {
    const a = Math.max(from, k - NEAR_BEFORE_SEC);
    const b = Math.min(slowFrom, k + NEAR_AFTER_SEC);
    const prev = near[near.length - 1];
    if (prev && a <= prev[1] + 0.1) prev[1] = Math.max(prev[1], b);
    else near.push([k === first ? from : a, b]);
  }
  let real = 0;
  for (const [a, b] of near) real += Math.max(0, b - a);
  const between = Math.max(0, slowFrom - from - real);
  const room = budget - PLAY_SLOW_SEC - real;
  const hurry = between > 0.01 ? Math.max(1, Math.min(MAX_HURRY, between / Math.max(0.05, room))) : 1;
  const spans: Span[] = [];
  for (let i = 0; i < near.length; i++) {
    if (i > 0 && near[i][0] > near[i - 1][1]) spans.push({ from: near[i - 1][1], to: near[i][0], rate: hurry });
    if (near[i][1] > near[i][0]) spans.push({ from: near[i][0], to: near[i][1], rate: 1 });
  }
  spans.push({ from: slowFrom, to: slowFrom + PLAY_SLOW_SEC * SLOW_RATE, rate: SLOW_RATE });
  // Many kills at real speed can still run over: the whole body speeds up a touch.
  const over = spans.slice(0, -1).reduce((s, x) => s + (x.to - x.from) / x.rate, 0) / (budget - PLAY_SLOW_SEC);
  if (over > 1) for (const s of spans.slice(0, -1)) s.rate *= over;
  return new Program(spans, OUTRO_SEC, outside ? slowFrom : null);
}

// What the replays of a match end take at most, as far as it can be known without
// having seen it: the match had a kill, and which play was chosen. The server
// makes the break long enough for it.
export function replaysSec(anyKill: boolean, play: { times: readonly number[]; good: boolean } | null): number {
  const parts = (anyKill ? FINAL_SEC : 0) + (play ? INTRO_SEC + playProgram(play.times, -Infinity, play.good, true).total : 0);
  return parts && Math.min(REPLAYS_SEC, parts + REPLAYS_SEC - CINEMATIC_MAX_SEC); // cuts and pictures take a moment too
}
