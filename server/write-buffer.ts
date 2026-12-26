// Disk writes that can wait, and the housekeeping SQLite would otherwise do in
// the middle of a match.
//
// SQLite runs on the game thread, so while it waits for the disk nobody moves.
// Telemetry rows (funnel steps, the once-a-minute player count) don't need the
// disk now: they queue here and go out in ONE transaction the next time no match
// is being played. The same moment moves the write-ahead log into the database
// file: that is where the fsyncs are, and by default SQLite does it inside
// whichever commit happens to fill the log.
//
// A crash loses at most the queued telemetry. Accounts, items, XP and money
// never come through here. Shutdown flushes (server/shutdown.ts).

import { guardTimer } from './guard-timer';
import { sqlite } from './sqlite';
import { walIsKept, walMayRest } from './wal-keeper';

const CHECK_MS = 2_000;
const CHECKPOINT_GAP_MS = 10_000; // a busy menu must not mean an fsync every two seconds
const MAX_AGE_MS = 6 * 60_000; // longer than a match, so a match always ends before we must write
const MAX_ROWS = 2_000;
// Backstop when matches overlap for hours: SQLite checkpoints itself at ~16 MB
// of log (its default is 4 MB).
const WAL_BACKSTOP_PAGES = 4_000;

let queue: (() => void)[] = [];
let oldest = 0;
let checkpointed = 0; // total_changes() at the last checkpoint
let checkpointedAt = 0;
let busy: () => boolean = () => false;
let timer: ReturnType<typeof setInterval> | null = null;

export const matchIsLive = (): boolean => busy();

const changes = sqlite.prepare('SELECT total_changes() AS n').pluck();

// Queue one row's insert. Values must already be fixed: it runs later.
export function writeLater(write: () => void): void {
  if (queue.length === 0) oldest = Date.now();
  queue.push(write);
  if (queue.length >= MAX_ROWS) flushWrites();
}

// Everything queued, in one transaction. Admin reads call this first, so a
// dashboard is never behind.
export function flushWrites(): number {
  if (queue.length === 0) return 0;
  const jobs = queue;
  queue = [];
  try {
    sqlite.transaction(() => {
      for (const job of jobs) {
        try {
          job();
        } catch (err) {
          console.error('[write-buffer] row dropped', err);
        }
      }
    })();
  } catch (err) {
    console.error('[write-buffer] flush failed', err);
    return 0;
  }
  return jobs.length;
}

// Fold the write-ahead log into the database and empty it.
export function checkpoint(): void {
  const n = changes.get() as number;
  if (n === checkpointed) return;
  checkpointed = n;
  checkpointedAt = Date.now();
  if (walIsKept()) return walMayRest(); // a thread of its own does it
  const wait = sqlite.pragma('busy_timeout', { simple: true }) as number;
  try {
    // Another process reading the file (a backup, a shell) is no reason to stand
    // still: try once, and come back to it later.
    sqlite.pragma('busy_timeout = 0');
    const [result] = sqlite.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
    if (result?.busy) checkpointed = -1;
  } catch (err) {
    console.error('[write-buffer] checkpoint failed', err);
  } finally {
    sqlite.pragma(`busy_timeout = ${wait}`);
  }
}

// `isBusy`: a match with people in it is being played right now.
export function startWriteBuffer(isBusy: () => boolean): void {
  busy = isBusy;
  sqlite.pragma(`wal_autocheckpoint = ${WAL_BACKSTOP_PAGES}`);
  if (timer) return;
  timer = setInterval(guardTimer('flush', () => {
    if (!busy()) {
      flushWrites();
      if (Date.now() - checkpointedAt > CHECKPOINT_GAP_MS) checkpoint();
    } else if (queue.length > 0 && Date.now() - oldest > MAX_AGE_MS) {
      flushWrites();
    }
  }), CHECK_MS);
  timer.unref();
}
