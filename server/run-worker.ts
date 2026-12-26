// Plays taped runs again (src/game/training/tape.ts), on a thread of its own: the
// game's thread has 15 ms a tick for every match there is.
import { setPriority } from 'node:os';
import { parentPort } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { BadTape, playTape } from '../src/game/training/tape';
import { medalOf, pointsFor, weeklyOf } from '../src/game/training/weekly';

export type Job = { n: number; tape: Uint8Array; week: number };
export type Checked = {
  points: number;
  score: number; // hits, bots beaten; the course: seconds
  medal: number;
  ticks: number;
  parted: number | null; // the tick from which the browser saw another run. Should not happen
  gz: Uint8Array; // the tape, packed
};
export type Answer = { n: number; run: Checked } | { n: number; bad: string };

// With one core for everything, the game goes first. On Linux this is the priority of
// this thread alone; elsewhere it would be the whole server's (tests/weekly.test.ts).
if (parentPort && process.platform === 'linux') setPriority(10);

parentPort?.on('message', ({ n, tape, week }: Job) => {
  let answer: Answer;
  try {
    const { id, drill, seed, level, rule } = weeklyOf(week);
    const { run, ticks, parted } = playTape(tape, drill, seed, level, rule);
    const score = id === 'course' ? run.t : run.score;
    answer = { n, run: { points: pointsFor(id, run), score, medal: medalOf(id, score), ticks, parted, gz: gzipSync(tape) } };
  } catch (e) {
    if (!(e instanceof BadTape)) console.error('[weekly] a tape broke the replay', e);
    answer = { n, bad: e instanceof BadTape ? e.message : 'broke' };
  }
  parentPort!.postMessage(answer);
});
parentPort?.postMessage('ready');
