import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { account, startServer, testEnv, type TestServer } from './helpers/server';

const dir = testEnv('backup');
const { sqlite } = await import('../server/sqlite');
const { default: Database } = await import('better-sqlite3');
let server: TestServer;
before(async () => {
  for (let i = 0; i < 20; i++) await account(`p${i}`, `Player_${i}`);
  server = await startServer();
});
after(async () => { await server.stop(); });

const backup = (...args: string[]) => new Promise<{ code: number; out: string }>((resolve) => {
  execFile(process.execPath, ['--import', 'tsx', 'scripts/backup-db.ts', ...args], { env: process.env }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code) || 1 : 0, out: stdout + stderr }));
});

test('copies a database that is being written to, without holding the writer up', { timeout: 60_000 }, async () => {
  const file = join(dir, 'copy.sqlite');
  const write = sqlite.prepare("INSERT INTO instagib_audit (ts, event) VALUES (?, 'backup-test')");
  let slowest = 0;
  let written = 0;
  const timer = setInterval(() => {
    const t = performance.now();
    write.run(++written);
    slowest = Math.max(slowest, performance.now() - t);
  }, 5);
  const r = await backup(file);
  clearInterval(timer);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /20 accounts/);
  assert.ok(written > 20 && slowest < 500, `${written} writes, the slowest ${Math.round(slowest)} ms`);
  const copy = new Database(file, { readonly: true });
  const seen = copy.prepare("SELECT ts FROM instagib_audit WHERE event = 'backup-test' ORDER BY ts").pluck().all() as number[];
  assert.deepEqual(seen, seen.map((_, i) => i + 1)); // one moment in time: no gaps
  assert.equal(copy.prepare("SELECT username FROM instagib_users WHERE id = 'p7'").pluck().get(), 'Player_7');
  copy.close();
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(existsSync(`${file}.partial`), false);

  const again = await backup(file);
  assert.equal(again.code, 1);
  assert.match(again.out, /already exists/);
});

test('--keep removes only its own oldest files', { timeout: 60_000 }, async () => {
  const folder = join(dir, 'daily');
  mkdirSync(folder);
  for (const f of ['instagib-20260101T000000Z.sqlite', 'instagib-20260102T000000Z.sqlite', 'notes.txt', 'instagib.sqlite']) writeFileSync(join(folder, f), 'x');
  const r = await backup(folder, '--keep', '2');
  assert.equal(r.code, 0, r.out);
  const left = readdirSync(folder).sort();
  assert.equal(left.length, 4);
  assert.ok(!left.includes('instagib-20260101T000000Z.sqlite') && left.includes('notes.txt') && left.includes('instagib.sqlite'));
});

test('a broken database is an error and leaves no file behind', { timeout: 60_000 }, async () => {
  const bad = join(dir, 'bad.sqlite');
  writeFileSync(bad, 'this is not a database, but it is long enough to look at'.repeat(100));
  const was = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = bad;
  const r = await backup(join(dir, 'never.sqlite'));
  if (was === undefined) delete process.env.DATABASE_PATH; else process.env.DATABASE_PATH = was;
  assert.equal(r.code, 1);
  assert.match(r.out, /FAILED/);
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('never')), []);
});
