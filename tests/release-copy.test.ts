// The pre-v2 schema and made-up accounts from the live branch.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import Database from 'better-sqlite3';

function setup(t: TestContext, accounts = true) {
  const dir = mkdtempSync(join(tmpdir(), 'release-copy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'instagib.sqlite');
  const old = new Database(file);
  old.exec(readFileSync(new URL('./fixtures/production-accounts.sql', import.meta.url), 'utf8'));
  if (!accounts) old.exec('DELETE FROM instagib_users');
  old.close();
  const boot = (skip = '', fail = false) => spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import fs from 'node:fs';
    if (${fail}) fs.statfsSync = () => ({ bavail: 0, bsize: 4096 });
    await import('./server/db.ts');
  `], { env: { ...process.env, DATABASE_PATH: file, DATA_DIR: dir, SKIP_COPY: skip }, encoding: 'utf8' });
  const copies = () => readdirSync(dir).filter((f) => f.startsWith('instagib-before-'));
  return { dir, file, boot, copies };
}

test('the only copy predates every migration, even after a restart before the letter', (t) => {
  const { dir, file, boot, copies } = setup(t);
  assert.equal(boot().status, 0);
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.tmp')), [], 'nothing half done is left');
  assert.equal(copies().length, 1);
  assert.match(copies()[0], /^instagib-before-v2-until-\d{4}-\d\d-\d\d\.sqlite$/);
  const copy = new Database(join(dir, copies()[0]), { readonly: true });
  assert.equal(copy.prepare("SELECT 1 FROM pragma_table_info('instagib_users') WHERE name = 'is_guest'").get(), undefined);
  assert.ok(copy.prepare('SELECT 1 FROM instagib_users').get());
  copy.close();
  const earlier = 'instagib-before-v2-until-2099-01-01.sqlite';
  renameSync(join(dir, copies()[0]), join(dir, earlier));
  const db = new Database(file);
  db.exec("DELETE FROM instagib_meta WHERE k = 'letter_v2_at'");
  db.close();
  assert.equal(boot().status, 0);
  assert.deepEqual(copies(), [earlier]);
  rmSync(join(dir, earlier));
  assert.equal(boot().status, 0);
  assert.deepEqual(copies(), []);
});

test('no space stops the start before migration unless explicitly skipped', (t) => {
  const { file, boot, copies } = setup(t);
  const failed = boot('', true);
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /SKIP_COPY=1/);
  const db = new Database(file);
  assert.equal(db.prepare("SELECT 1 FROM pragma_table_info('instagib_users') WHERE name = 'is_guest'").get(), undefined);
  db.close();
  assert.equal(boot('1', true).status, 0);
  assert.deepEqual(copies(), []);
});

test('a database without accounts needs no copy', (t) => {
  const { boot, copies } = setup(t, false);
  assert.equal(boot().status, 0);
  assert.deepEqual(copies(), []);
});
