// scripts/set-password.ts, beside a running server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { browser, person } from './helpers/mail';
import { startServer, testEnv, type TestServer } from './helpers/server';

testEnv('set-password');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { createGuest } = await import('../server/guests');
let server: TestServer;
before(async () => { server = await startServer({ TRUST_PROXY_HOPS: '1' }); });
after(async () => { await server.stop(); });

const run = (args: string[], input: string) => new Promise<{ code: number | null; out: string }>((resolve) => {
  const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/set-password.ts', ...args], { env: process.env });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.stdin.on('error', () => undefined); // it may be gone before it has read anything
  p.on('close', (code) => resolve({ code, out }));
  p.stdin.end(input);
});
const signIn = async (username: string, password: string) => (await browser(() => server).post('/auth/login', { username, password })).status;
const session = (id: string) => { const b = browser(() => server); b.cookie = randomBytes(32).toString('base64url'); db.createSession(b.cookie, id, Date.now()); return b; };

test('an admin gets back in, and nobody else stays in', async () => {
  const id = await person('Chief_S', 'old-password', null);
  const other = await person('Other_S', 'old-password', null);
  sqlite.prepare('UPDATE instagib_users SET is_admin = 1 WHERE id = ?').run(id);
  const [phone, desk, theirs] = [session(id), session(id), session(other)];
  assert.equal((await phone.get('/auth/me')).body.user.username, 'Chief_S');

  const r = await run(['chief_s'], ' new password ü\r\n');
  assert.deepEqual(r, { code: 0, out: '[password] set. Sessions ended: 2\n' });
  for (const b of [phone, desk]) assert.equal((await b.get('/auth/me')).body.user, null);
  assert.equal((await theirs.get('/auth/me')).body.user.username, 'Other_S');
  assert.equal(await signIn('Chief_S', 'old-password'), 401);
  assert.equal(await signIn('Chief_S', ' new password ü'), 200); // every character counts, the line's end doesn't
  assert.equal(await signIn('Other_S', 'old-password'), 200);
  const log = sqlite.prepare("SELECT actor_id, actor_name, detail, ip FROM instagib_audit WHERE event = 'password.reset'").all();
  assert.deepEqual(log, [{ actor_id: id, actor_name: 'Chief_S', detail: '{"from":"script"}', ip: '' }]);
});

test('a wrong call changes nothing', async () => {
  const id = await person('Calm_S', 'old-password', null);
  createGuest('Guest_S');
  const b = session(id);
  const all = await Promise.all([
    run(['Calm_S'], ''), run(['Calm_S'], 'short\n'), run(['Calm_S'], 'x'.repeat(201)), // no password, not a password
    run(['Calm_S', 'secret-password'], 'secret-password\n'), run([], 'secret-password\n'), // the password doesn't go there
    run(['Nobody_S'], 'secret-password\n'), run(['Guest_S'], 'secret-password\n'),
  ]);
  assert.deepEqual(all.map((r) => r.code), all.map(() => 1));
  for (const { out } of all) assert.ok(/^\[password\] FAILED: /.test(out) && !out.includes('secret'), out);
  assert.equal((await b.get('/auth/me')).body.user.username, 'Calm_S');
  assert.equal(await signIn('Calm_S', 'old-password'), 200);
});
