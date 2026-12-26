// Moves the write-ahead log into the database file, on a thread of its own: that is where
// SQLite waits for the disk, and on the game's thread everybody would wait with it. Started
// by wal-keeper.ts when somebody writes all day long (the games corner).
//
// The log can be folded in at any time, but SQLite also starts it over once all of it is
// in, and then the next one to write waits for the disk once: the game. So a reader of
// ours always holds on to its end, and only this thread starts it over.
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { setPriority } from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';

export type WalJob = 'quiet' | 'stop';
export type WalOptions = { file: string; everyMs: number; foldMb: number; mostMb: number; writes: Int32Array };

const { file, everyMs, foldMb, mostMb, writes } = workerData as WalOptions;
const MB = 1024 * 1024;
if (process.platform === 'linux') setPriority(10); // of this thread alone, see run-worker.ts

const open = (): Database.Database => {
  const db = new Database(file, { fileMustExist: true });
  for (const p of ['synchronous = NORMAL', 'wal_autocheckpoint = 0', 'journal_size_limit = 0', 'cache_size = -256']) db.pragma(p);
  return db;
};
const work = open();
let [holds, free] = [open(), open()];
const hold = (db: Database.Database): void => {
  db.exec('BEGIN');
  db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get();
};
const letGo = (db: Database.Database): void => { if (db.inTransaction) db.exec('COMMIT'); };

let seen = -1; // the last commit of others we know of
const others = (): number => work.pragma('data_version', { simple: true }) as number;
const size = (): number => statSync(`${file}-wal`, { throwIfNoEntry: false })?.size ?? 0;
// Another number for every new log. SQLite's locks are on other files: closing this one is safe.
const four = Buffer.alloc(4);
const which = (): number => {
  const fd = openSync(`${file}-wal`, 'r');
  try {
    return readSync(fd, four, 0, 4, 16) === 4 ? four.readUInt32BE(0) : -1;
  } finally {
    closeSync(fd);
  }
};
let folded = 0; // of the log, in bytes, when it was last folded in
// Whoever reads or writes may go on meanwhile. But a disk that is busy writing the log out can
// keep others from adding to it: those who can come later look here first.
const atTheDisk = (go: () => void): void => {
  Atomics.store(writes, 0, 1);
  try {
    go();
  } finally {
    Atomics.store(writes, 0, 0);
  }
};
const fold = (): { log: number; checkpointed: number } => {
  const [r] = work.pragma('wal_checkpoint(PASSIVE)') as { log: number; checkpointed: number }[];
  folded = size();
  return r;
};

// A row of our own, so that there is something to hold on to. If all of the log is in the
// database, this is the write that starts it over and waits for the disk.
const mark = work.prepare(`INSERT INTO instagib_meta (k, v) VALUES ('wal', '1') ON CONFLICT (k) DO UPDATE SET v = CASE v WHEN '1' THEN '2' ELSE '1' END`);
const holdEnd = (): void => { // to where it ends now
  seen = others();
  hold(free);
  letGo(holds);
  [holds, free] = [free, holds];
};
let far = 2 * mostMb;
const startOver = (): void => atTheDisk(() => {
  holdEnd();
  fold(); // nearly all of it, and a new one can't begin meanwhile
  const was = which();
  letGo(holds);
  // Somebody who does not look may write while we fold: then not all of it is in yet, and the
  // mark only goes to its end.
  for (let i = 0; i < 5 && which() === was; i++) {
    fold();
    mark.run();
  }
  // They write more often than this disk takes for a fold, and it would grow for ever. The
  // last resort: nobody writes while the little that is left goes in. The game waits for it.
  if (which() === was && size() > far * MB) {
    for (let i = 0; i < 3 && which() === was; i++) {
      free.exec('BEGIN IMMEDIATE');
      try {
        fold();
      } finally {
        free.exec('COMMIT');
      }
      mark.run();
    }
    // Not even so: somebody is reading in it (a backup). Not again at every look, then.
    far = which() === was ? size() / MB + mostMb : 2 * mostMb;
  }
  holdEnd();
  folded = size();
});
function look(quiet: boolean): void {
  if (quiet ? size() > MB : size() > mostMb * MB) return startOver();
  if (others() === seen || size() - folded < foldMb * MB) return;
  atTheDisk(() => {
    holdEnd();
    fold();
  });
}

work.pragma('busy_timeout = 5000');
startOver(); // `writes` is 1 from the start, until this is done
const timer = setInterval(() => look(false), everyMs);
parentPort!.on('message', (job: WalJob) => {
  if (job === 'quiet') return look(true);
  clearInterval(timer);
  for (const db of [holds, free, work]) {
    letGo(db);
    db.close();
  }
  parentPort!.close();
});
parentPort!.postMessage('ready');
