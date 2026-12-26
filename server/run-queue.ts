// The line in front of the thread that plays runs again. One at a time, in order;
// a full line says no at once. The thread starts with the first run and is let go
// when nobody has finished one for a while, so its memory is only used when needed.
import { Worker } from 'node:worker_threads';
import type { Answer, Checked, Job } from './run-worker';

export const LINE = 64;
const LONGEST_MS = 5_000; // for one run. The longest a tape can be takes well under one
const STARTING_MS = 20_000; // on top for the first, on a slow machine
const IDLE_MS = 60_000;

type Waiting = { tape: Uint8Array; week: number; done: (a: Checked | { bad: string }) => void };
const line: Waiting[] = [];
let now: Waiting | null = null;
let worker: Worker | null = null;
let ready = false; // it has started and read its code
let count = 0;
let limit: NodeJS.Timeout | undefined;
let idle: NodeJS.Timeout | undefined;

function answered(a: Checked | { bad: string }) {
  clearTimeout(limit);
  const job = now;
  now = null;
  job?.done(a);
  next();
}

function stop() {
  const w = worker;
  worker = null;
  ready = false;
  w?.removeAllListeners();
  w?.on('error', () => {}); // whatever it still says
  void w?.terminate();
}

// Beside this file: as its source, or as built (vite.server.config.ts).
const CODE = new URL(import.meta.url.endsWith('.ts') ? './run-worker.ts' : './run-worker.js', import.meta.url);

// Nobody's run is at fault, so all in the line hear that they should come again.
function cannotStart(why: unknown) {
  console.error('[weekly] the replay thread did not start', why);
  stop();
  const all = [...(now ? [now] : []), ...line.splice(0)];
  clearTimeout(limit);
  now = null;
  for (const job of all) job.done({ bad: 'away' });
}

function start(): Worker {
  // It needs about 10 MB, whatever is on the tape; more is for the loader of the sources.
  // Live the limits of the whole server count instead: V8 puts its flags above these.
  const w = new Worker(CODE, { resourceLimits: { maxOldGenerationSizeMb: 48, maxYoungGenerationSizeMb: 4 } });
  const lost = (why: unknown) => {
    if (w !== worker) return;
    if (!ready) return cannotStart(why);
    console.error('[weekly] the replay thread stopped', why);
    stop();
    answered({ bad: 'broke' });
  };
  w.on('message', (a: Answer | 'ready') => {
    if (a === 'ready') ready = true;
    else if (a.n === count) answered('run' in a ? a.run : a);
  });
  w.on('error', lost);
  w.on('exit', lost);
  w.unref();
  return w;
}

function next() {
  clearTimeout(idle);
  if (now) return;
  now = line.shift() ?? null;
  if (!now) {
    idle = setTimeout(stop, IDLE_MS).unref();
    return;
  }
  const fresh = worker === null;
  try {
    worker ??= start();
  } catch (e) {
    return cannotStart(e); // no memory or no thread left
  }
  limit = setTimeout(() => {
    if (!ready) return cannotStart('in time');
    console.error('[weekly] a run took too long to play again');
    stop();
    answered({ bad: 'slow' });
  }, LONGEST_MS + (fresh ? STARTING_MS : 0)).unref();
  const job: Job = { n: ++count, tape: now.tape, week: now.week };
  worker.postMessage(job);
}

// null: the line is full.
export function playAgain(tape: Uint8Array, week: number): Promise<Checked | { bad: string }> | null {
  if (line.length >= LINE) return null;
  return new Promise((done) => {
    line.push({ tape, week, done });
    next();
  });
}
export const inLine = (): number => line.length + (now ? 1 : 0);
