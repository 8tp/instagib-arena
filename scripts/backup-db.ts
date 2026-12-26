// A copy of the live database, checked by restoring it.
//
//   node --import tsx scripts/backup-db.ts <file | directory> [--keep N]
//
// Safe while the server runs: it reads one consistent snapshot over its own
// read-only connection and never blocks the game's writes. The database is found
// the way the server finds it (DATABASE_PATH, or DATA_DIR). Given a directory it
// writes instagib-<UTC time>.sqlite there, and --keep N then deletes all but the
// newest N of those files.
//
// The copy holds everything, password hashes and emails included: keep it
// somewhere private, and not only on the disk it protects. To restore, stop the
// server, put the file where the database was, remove the old -wal and -shm
// files beside it, and start.

import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const TABLES = ['instagib_users', 'instagib_stats', 'instagib_items', 'instagib_ranked', 'instagib_wavedash_accounts'];
const OURS = /^instagib-\d{8}T\d{6}Z\.sqlite$/;

const fail = (message: string): never => {
  console.error(`[backup] FAILED: ${message}`);
  process.exit(1);
};

const args = process.argv.slice(2);
let keep = 0;
const flag = args.indexOf('--keep');
if (flag >= 0) {
  keep = Number(args.splice(flag, 2)[1]);
  if (!Number.isInteger(keep) || keep < 1) fail('--keep needs a number, 1 or more');
}
if (args.length !== 1) fail('usage: backup-db.ts <file | directory> [--keep N]');

const source = path.resolve(process.env.DATABASE_PATH || path.join(process.env.DATA_DIR || 'data', 'instagib.sqlite'));
if (!existsSync(source)) fail(`no database at ${source}`);
const given = path.resolve(args[0]);
const isDir = existsSync(given) && statSync(given).isDirectory();
if (keep && !isDir) fail('--keep needs a directory');
const target = isDir ? path.join(given, `instagib-${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}.sqlite`) : given;
if (existsSync(target)) fail(`${target} already exists`);

const count = (db: Database.Database): number[] =>
  TABLES.map((t) => (db.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(t) ? (db.prepare(`SELECT COUNT(*) FROM ${t}`).pluck().get() as number) : 0));

const partial = `${target}.partial`;
const scratch = mkdtempSync(path.join(tmpdir(), 'instagib-restore-'));
process.on('exit', () => {
  rmSync(scratch, { recursive: true, force: true });
  rmSync(partial, { force: true });
});

try {
  const t0 = Date.now();
  rmSync(partial, { force: true }); // left by a run that was killed
  const live = new Database(source, { readonly: true });
  live.pragma('busy_timeout = 10000');
  const before = count(live);
  live.prepare('VACUUM INTO ?').run(partial);
  chmodSync(partial, 0o600);
  live.close();

  const copy = new Database(partial, { readonly: true });
  const verdict = copy.pragma('integrity_check', { simple: true });
  if (verdict !== 'ok') throw new Error(`the copy is damaged: ${String(verdict)}`);
  const after = count(copy);
  copy.close();
  const short = TABLES.filter((_, i) => i < 2 && after[i] < before[i] * 0.99); // a few guests may have been cleaned up meanwhile
  if (short.length > 0) throw new Error(`rows are missing from ${short.join(', ')}`);

  // Restore it for real: the server's own database code has to open a copy of
  // the copy, bring it up to date and read it.
  const restored = path.join(scratch, 'instagib.sqlite');
  copyFileSync(partial, restored);
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
    `const db = await import('./server/db.ts'); db.getLeaderboard({ sort: 'kills', limit: 5 }); db.getMetricsOverview(); process.exit(0);`],
  { env: { ...process.env, DATA_DIR: scratch, DATABASE_PATH: restored, NODE_ENV: 'production' }, stdio: ['ignore', 'ignore', 'pipe'], timeout: 120_000 });

  renameSync(partial, target);
  if (keep) {
    const old = readdirSync(given).filter((f) => OURS.test(f)).sort().slice(0, -keep);
    for (const f of old) rmSync(path.join(given, f));
  }
  const size = (statSync(target).size / 1_048_576).toFixed(1);
  console.log(`[backup] ${target} (${size} MB, ${after[0]} accounts, ${after[2]} items) copied and restored in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}
