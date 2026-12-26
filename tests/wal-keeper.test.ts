// The write-ahead log kept by a thread of its own (server/wal-worker.ts): the game's
// connection never folds it in and never starts it over, however much is written, and
// nothing is lost, also when the thread or the whole process is gone.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, fdatasyncSync, mkdtempSync, openSync, readSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';
import { pause, testEnv, until } from './helpers/server';

testEnv('wal');
await import('../server/db');
const { databasePath, sqlite } = await import('../server/sqlite');
const { keepWal, letGoOfWal, walIsBusy, walIsKept, walMayRest } = await import('../server/wal-keeper');
const { checkpoint } = await import('../server/write-buffer');

sqlite.exec('CREATE TABLE much (id INTEGER PRIMARY KEY, x BLOB)');
sqlite.pragma('wal_autocheckpoint = 4000');
const auto = () => sqlite.pragma('wal_autocheckpoint', { simple: true });
const write = (mb: number) => { for (let i = 0; i < mb * 4; i++) sqlite.prepare('INSERT INTO much (x) VALUES (randomblob(256000))').run(); };
const log = () => statSync(`${databasePath}-wal`).size / 1024 / 1024;
const times = () => { // how often it has been started over
  const [fd, four] = [openSync(`${databasePath}-wal`, 'r'), Buffer.alloc(4)];
  readSync(fd, four, 0, 4, 12);
  closeSync(fd);
  return four.readUInt32BE(0);
};
const SLOW_DISK = 60_000; // ms; it takes as long as the disk does
const inFile = () => statSync(databasePath).size / 1024 / 1024;

test('it folds the log in while the game writes on, and only it starts it over', async () => {
  keepWal({ everyMs: 100, foldMb: 1, mostMb: 1_000 });
  await until('the thread', walIsKept, SLOW_DISK);
  assert.equal(auto(), 0);
  const first = times();
  for (let i = 0; i < 12; i++) { write(1); await pause(60); }
  await until('most of it in the file', () => inFile() > 9, SLOW_DISK);
  await pause(300);
  for (let i = 0; i < 5; i++) { write(0.25); await pause(150); } // all of it is in, again and again
  assert.equal(times(), first, 'the game never had to begin a new one');
  assert.ok(log() > 12);
  walMayRest();
  await until('a new log', () => log() < 1, SLOW_DISK);
  assert.equal(times(), first + 1);
  write(1);
  assert.equal(times(), first + 1, 'begun by the thread, not by this write');
});

test('a quiet moment goes through it, too', async () => {
  const was = times();
  write(2);
  checkpoint();
  await until('a new log', () => times() > was && log() < 1, SLOW_DISK);
});

test('one that has grown too large is started over without waiting for a quiet moment', async () => {
  letGoOfWal();
  assert.equal(auto(), 4000);
  await pause(300);
  keepWal({ everyMs: 100, foldMb: 1, mostMb: 6 });
  await until('the thread', walIsKept, SLOW_DISK);
  const was = times();
  for (let i = 0; i < 10; i++) { write(1); await pause(40); }
  await until('a new log', () => times() > was && log() < 6, SLOW_DISK);
});

// The next three hold on any disk. They count the thread's turns (from "it is at the disk"
// until it no longer is) and what became of each: a slow disk makes a turn longer, not
// worse. Red means that the log is not kept, or that the game waits for more than the disk.
const MARK = 2; // MB
const FAR = 2 * MARK; // where the thread no longer waits for a gap
const begin = async () => {
  await letGoOfWal();
  keepWal({ everyMs: 50, foldMb: 1, mostMb: MARK });
  await until('the thread', walIsKept, SLOW_DISK);
};
// How long somebody may wait for the thread: a second, or on a slower disk forty of its own
// writes, measured beside the database before and after.
const slowest = () => {
  const fd = openSync(`${databasePath}-probe`, 'w');
  let most = 0;
  for (let i = 0; i < 5; i++) {
    const from = performance.now();
    writeSync(fd, Buffer.alloc(256_000, i + 1), 0, 256_000, 0);
    fdatasyncSync(fd);
    most = Math.max(most, performance.now() - from);
  }
  closeSync(fd);
  return most;
};
const mayWait = (before: number) => Math.max(1_000, 40 * before, 40 * slowest());

test('those who look first: bets every few ms, and each turn over the mark ends with a new log', async () => {
  await begin();
  const disk = slowest();
  let longest = 0;
  for (let logs = 0; logs < 5; logs++) {
    const was = times();
    let [late, turns] = [0, 0];
    while (times() === was) {
      if (!walIsBusy()) {
        write(0.25);
        if (log() > MARK) late++;
        assert.ok(late < 50, `${log()} MB, and the thread, which looks every 50 ms, does not come`);
        await pause(5);
        continue;
      }
      const over = log() > MARK;
      const from = performance.now();
      await until('the end of its turn', () => !walIsBusy(), 60_000);
      longest = Math.max(longest, performance.now() - from);
      if (over) turns++;
      assert.ok(times() !== was || turns < 2, `${turns} turns, nobody wrote meanwhile, and still the same log: ${log()} MB`); // the first may have looked just before
    }
    assert.ok(log() < 1, `a new one, of ${log()} MB`);
  }
  assert.ok(longest < mayWait(disk), `waited ${longest} ms, a write on this disk takes ${disk}`);
});

// Writes, and never looks whether the thread is at the disk, until there are so many new logs.
const nobody = new Int32Array(new SharedArrayBuffer(4));
const writeOn = (logs: number, bytes: number, gapMs: number, far = FAR) => {
  const add = sqlite.prepare('INSERT INTO much (x) VALUES (randomblob(?))');
  let longest = 0;
  for (let i = 0; i < logs; i++) {
    const was = times();
    let [turns, busy, over] = [0, false, false];
    while (times() === was) {
      const from = performance.now();
      add.run(bytes);
      longest = Math.max(longest, performance.now() - from);
      const now = walIsBusy();
      if (now && !busy) over = log() > far;
      if (busy && !now && over) turns++;
      busy = now;
      assert.ok(times() !== was || turns < 2, `${turns} turns far over the mark, and still the same log: ${log()} MB`);
      assert.ok(log() < 500, 'the thread does not come');
      Atomics.wait(nobody, 0, 0, gapMs);
    }
  }
  return longest;
};

test('those who never look: far over the mark each turn ends with a new log, so it does not grow for ever', async () => {
  await begin();
  const disk = slowest();
  const longest = Math.max(
    writeOn(3, 64_000, 4), // ten times what a full corner writes
    writeOn(3, 3_000, 0.2), // no disk is done with a fold between two of these
  );
  assert.ok(longest < mayWait(disk), `a write of the game waited ${longest} ms, one on this disk takes ${disk}`);
});

test('somebody reads for a long time (a backup): it grows meanwhile, and is started over once they are done', async () => {
  await begin();
  const reads = new Database(databasePath, { readonly: true });
  reads.exec('BEGIN');
  reads.prepare('SELECT COUNT(*) FROM much').get();
  const was = times();
  const add = sqlite.prepare('INSERT INTO much (x) VALUES (randomblob(64000))');
  while (log() < 3 * FAR) { add.run(); await pause(4); }
  assert.equal(times(), was, 'not while somebody reads in it');
  reads.close();
  writeOn(1, 3_000, 0.2, log() + MARK);
});

test('nothing is lost: another process reads all of it, and the file is sound', () => {
  const rows = sqlite.prepare('SELECT COUNT(*) FROM much').pluck().get();
  const code = `const D=require('better-sqlite3');const d=new D(${JSON.stringify(databasePath)});console.log(d.prepare('SELECT COUNT(*) FROM much').pluck().get(), d.pragma('integrity_check',{simple:true}))`;
  assert.equal(execFileSync(process.execPath, ['-e', code], { env: { ...process.env, NODE_OPTIONS: '' } }).toString().trim(), `${rows} ok`);
});

// In a process as it runs in production: the helpers here make every transaction begin as a
// writer, and what a reader would run into would never show.
const alone = (code: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'wal-alone-'));
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_OPTIONS: '', DATA_DIR: dir };
  delete env.DATABASE_PATH;
  try {
    const file = join(dir, 'alone.mjs');
    const at = (path: string) => JSON.stringify(pathToFileURL(resolve(path)).href);
    writeFileSync(file, `
      const Database = (await import(${at('node_modules/better-sqlite3/lib/index.js')})).default;
      const { sqlite, databasePath } = await import(${at('server/sqlite.ts')});
      const { keepWal, letGoOfWal, walIsKept } = await import(${at('server/wal-keeper.ts')});
      const { stopOnSignal } = await import(${at('server/shutdown.ts')});
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      sqlite.exec('CREATE TABLE t (a); CREATE TABLE IF NOT EXISTS instagib_meta (k TEXT PRIMARY KEY, v TEXT)');
      const count = sqlite.prepare('SELECT COUNT(*) FROM t').pluck();
      const add = sqlite.prepare('INSERT INTO t VALUES (?)');
      ${code}`);
    return execFileSync(process.execPath, ['--import', 'tsx', file], { env, timeout: 15_000 }).toString().trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('a transaction that reads first can write afterwards, whoever else writes', () => {
  assert.equal(alone(`
    const other = new Database(databasePath, { timeout: 0 });
    let who = 'nobody';
    const go = () => { count.get(); try { other.exec('INSERT INTO t VALUES (1)'); } catch (err) { who = err.code; } add.run(2); };
    sqlite.transaction(go)();
    sqlite.transaction(() => sqlite.transaction(() => { count.get(); add.run(3); })())(); // one in another
    console.log(who, count.get());
    process.exit(0);`), 'SQLITE_BUSY 2', 'the other one waits, not we');
  // The thread itself, which does nothing here but begin a new log again and again.
  assert.equal(alone(`
    keepWal({ everyMs: 1, foldMb: 0, mostMb: 0 });
    while (!walIsKept()) await pause(5);
    let [n, failed] = [0, 0];
    const spin = new Int32Array(new SharedArrayBuffer(4));
    for (const end = Date.now() + 1500; Date.now() < end; await pause(0)) {
      try { sqlite.transaction(() => { count.get(); Atomics.wait(spin, 0, 0, 2); add.run(n); })(); n++; } catch (err) { failed++; }
    }
    console.log(failed, n > 100, n === count.get());
    process.exit(0);`), '0 true true');
});

test('the server stops: it waits for the thread, and leaves an empty log', () => {
  assert.equal(alone(`
    const { existsSync } = await import('node:fs');
    keepWal({ everyMs: 100, foldMb: 1, mostMb: 1000 });
    while (!walIsKept()) await pause(5);
    stopOnSignal({ close: (f) => f(), closeIdleConnections() {} }, { close: (f) => f(), clients: [] }, () => {});
    for (let i = 0; i < 300; i++) add.run('x'.repeat(20000));
    console.log = () => {};
    process.on('exit', () => process.stdout.write(String(existsSync(databasePath + '-wal'))));
    setTimeout(() => {}, 10_000); // a server that listens
    process.kill(process.pid, 'SIGTERM');`), 'false');
});

test('let go before it was ready, it changes nothing any more', async () => {
  letGoOfWal();
  sqlite.pragma('wal_autocheckpoint = 4000');
  keepWal({ everyMs: 100 });
  await letGoOfWal();
  await pause(100);
  assert.deepEqual([walIsKept(), auto()], [false, 4000]);
});

test('let go, the last one to close empties the log', async () => {
  keepWal();
  await until('the thread', walIsKept);
  await letGoOfWal();
  sqlite.close();
  assert.equal(statSync(`${databasePath}-wal`, { throwIfNoEntry: false }), undefined);
});
