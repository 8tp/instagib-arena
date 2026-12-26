// The table of the games corner on a thread of its own, with its own connection to the
// database (casino-thread.ts starts it). What it plays and writes: casino-table.ts.
import { setPriority } from 'node:os';
import { workerData, type MessagePort } from 'node:worker_threads';
import { CasinoTable, type Table } from './casino-table';
import { sqlite } from './sqlite';

export type TableJob = { [K in keyof Table]: [K, ...Parameters<Table[K]>] }[keyof Table];
// `disk`: 1 while the log's thread is at it (wal-keeper.ts). `gone`: 1 once this one has let go,
// 2 when nobody waits for that any more.
export type TableData = { port: MessagePort; open: boolean; disk: Int32Array; gone: Int32Array };

const { port, open, disk, gone } = workerData as TableData;
if (process.platform === 'linux') setPriority(10); // of this thread alone, see run-worker.ts
sqlite.pragma('cache_size = -4096');
sqlite.pragma('wal_autocheckpoint = 50000'); // the log's thread folds it in long before that

const table = new CasinoTable({ open, waits: () => Atomics.load(disk, 0) === 1, over: () => Atomics.load(gone, 0) === 2, out: (o) => port.postMessage(o) });
port.on('message', ([what, ...args]: TableJob) => {
  (table[what] as (...x: unknown[]) => void)(...args);
  if (what !== 'stop') return;
  sqlite.close();
  Atomics.store(gone, 0, 1);
  Atomics.notify(gone, 0);
  port.close();
});
