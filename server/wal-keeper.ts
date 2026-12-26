// The game's side of wal-worker.ts. While that thread runs, SQLite never tidies up on this
// one; if it stops, everything is as it was without it (write-buffer.ts).
import { Worker } from 'node:worker_threads';
import { databasePath, sqlite } from './sqlite';
import type { WalJob, WalOptions } from './wal-worker';

const CODE = new URL(import.meta.url.endsWith('.ts') ? './wal-worker.ts' : './wal-worker.js', import.meta.url);
const EVERY: Omit<WalOptions, 'file' | 'writes'> = { everyMs: 2_000, foldMb: 4, mostMb: 128 };

const GONE_MS = 1_000;

let worker: Worker | null = null;
let ready = false;
let backstop = 0; // pages, as it was
let gone: Promise<void> = Promise.resolve(); // the last one that was let go
export const walFlag = new Int32Array(new SharedArrayBuffer(4)); // 1: it is at the disk

export const walIsKept = (): boolean => ready;
// A write now might wait for the disk with it. Whatever can wait a little asks this first.
export const walIsBusy = (): boolean => Atomics.load(walFlag, 0) === 1;

export function keepWal(options: Partial<WalOptions> = {}): void {
  if (worker) return;
  Atomics.store(walFlag, 0, 1); // it begins with a write
  const w = new Worker(CODE, { workerData: { file: databasePath, ...EVERY, ...options, writes: walFlag } satisfies WalOptions, resourceLimits: { maxOldGenerationSizeMb: 48, maxYoungGenerationSizeMb: 4 } });
  worker = w;
  const lost = (why: unknown): void => {
    if (worker !== w) return;
    console.error('[wal] the thread stopped, back to the game\'s own', why);
    if (ready) sqlite.pragma(`wal_autocheckpoint = ${backstop}`);
    [worker, ready] = [null, false];
    Atomics.store(walFlag, 0, 0);
  };
  w.on('message', () => {
    if (worker !== w) return; // let go before it was ready
    backstop = sqlite.pragma('wal_autocheckpoint', { simple: true }) as number;
    sqlite.pragma('wal_autocheckpoint = 0');
    ready = true;
  });
  w.on('error', lost);
  w.on('exit', lost);
  w.unref();
}
// Nobody is in a match: a good moment to start the log over.
export const walMayRest = (): void => { if (ready) worker?.postMessage('quiet' satisfies WalJob); };
// The server stops: let go, so that the last to close the database can empty the log. Wait
// for this before closing it; a thread that hangs is not waited for.
export function letGoOfWal(): Promise<void> {
  const w = worker;
  if (!w) return gone;
  if (ready) sqlite.pragma(`wal_autocheckpoint = ${backstop}`);
  [worker, ready] = [null, false];
  gone = new Promise((done) => {
    w.once('exit', () => done());
    setTimeout(done, GONE_MS);
  });
  w.postMessage('stop' satisfies WalJob);
  return gone;
}
