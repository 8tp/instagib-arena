// The shared SQLite connection (one file, WAL). db.ts and the economy modules
// (economy.ts / market.ts / trades.ts) all import it from here so there is a
// single handle and no import cycle between them.

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { beforeV2 } from './copies';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

export const databasePath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(dataDir, 'instagib.sqlite');

export const sqlite = new Database(databasePath);
// Other modules change tables as soon as they import this connection.
beforeV2(sqlite);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');
// WAL + NORMAL: fsync only at checkpoint instead of on every commit. Still crash-
// safe (only an OS/power loss in the small WAL window can lose the last few
// transactions — acceptable for game stats), and it removes a synchronous fsync
// from the shared event loop on every write. Match-end stat writes and logins no
// longer risk stalling the 64Hz game tick on a slow (e.g. network-backed) disk.
sqlite.pragma('synchronous = NORMAL');
// Empty the write-ahead log file whenever SQLite starts it over. Otherwise it
// keeps its largest size and new commits overwrite old pages, which the kernel
// may have to read back from disk first — the likely cause of the freezes seen
// in production, where the disk is throttled.
sqlite.pragma('journal_size_limit = 0');
// Keep the pages in our own memory (up to 32 MB) rather than hoping the kernel
// still has them: a read that reaches the disk stops the game just as a write does.
sqlite.pragma('cache_size = -32768');
sqlite.pragma('temp_store = MEMORY');
// Overwrite what is deleted (accounts, addresses): SQLite would leave it lying in
// the file. FAST isn't enough for that, and ON costs a match's writes nothing.
sqlite.pragma('secure_delete = ON');
// Whoever begins a transaction gets its turn to write there and then. Begun as a reader,
// it could be told at its first write that somebody else has written since it began
// (SQLITE_BUSY_SNAPSHOT), and waiting doesn't help. The log's thread writes (wal-worker.ts).
const make = sqlite.transaction.bind(sqlite);
sqlite.transaction = ((fn: Parameters<typeof make>[0]) => make(fn).immediate) as unknown as typeof sqlite.transaction;
