// The email on an account: add, change, remove. And what happens when mail can't go out.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { browser, mailBox, person, tokensIn, type MailBox } from './helpers/mail';
import { startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('account-email');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { createGuest } = await import('../server/guests');
const ADMIN = randomBytes(32).toString('hex');
let server: TestServer;
let box: MailBox;
before(async () => { box = await mailBox(); server = await startServer(box.env); });
after(async () => { await server.stop(); box.close(); });

const someone = () => browser(() => server);
const stored = (id: string) => sqlite.prepare('SELECT email FROM instagib_users WHERE id = ?').pluck().get(id);
function signedIn(id: string) {
  const b = someone();
  b.cookie = randomBytes(32).toString('base64url');
  db.createSession(b.cookie, id, Date.now());
  return b;
}

test('add, change, remove, each with the password', async () => {
  const id = await person('Moth_E', 'password-m', null);
  const b = signedIn(id);
  assert.deepEqual((await b.get('/auth/email')).body, { email: null, reset: true });
  for (const password of ['password-n', '', undefined, 5]) assert.deepEqual((await b.post('/auth/email', { email: 'moth@one.test', password })).body, { error: 'wrong_password' });
  for (const email of ['moth', 'a@b.test,c@d.test', undefined, null]) assert.deepEqual((await b.post('/auth/email', { email, password: 'password-m' })).body, { error: 'bad_email' });
  assert.equal(stored(id), null);

  assert.deepEqual((await b.post('/auth/email', { email: ' moth@one.test ', password: 'password-m' })).body, { email: 'm…@o….test', reset: true });
  assert.deepEqual((await b.get('/auth/email')).body, { email: 'm…@o….test', reset: true });
  assert.equal(stored(id), 'moth@one.test');
  await box.quiet();
  assert.equal(box.sent.length, 0); // nothing before it, nobody to tell

  // A link on its way to the old mailbox is worth nothing after a change.
  await someone().post('/auth/forgot', { who: 'Moth_E' });
  const [token] = tokensIn((await box.to('moth@one.test'))[0]);
  assert.equal((await b.post('/auth/email', { email: 'moth@two.test', password: 'password-m' })).status, 200);
  assert.equal((await someone().post('/auth/reset/check', { token })).status, 410);
  const note = (await box.to('moth@one.test', 2))[1];
  assert.equal(note.subject, 'Moth_E: your email was changed');
  assert.ok(!JSON.stringify(note).includes('two.test')); // the old mailbox isn't told the new one

  // Only written differently: the same mailbox.
  assert.equal((await b.post('/auth/email', { email: 'Moth@Two.test', password: 'password-m' })).status, 200);
  await box.quiet();
  assert.equal(box.sent.length, 2);

  assert.deepEqual((await b.post('/auth/email', { email: '', password: 'password-m' })).body, { email: null, reset: true });
  assert.equal(stored(id), null);
  assert.match((await box.to('Moth@Two.test'))[0].subject, /removed/);
});

test('too many tries', async () => {
  const b = signedIn(await person('Tries_E', 'password-t', null));
  for (let i = 0; i < 10; i++) assert.equal((await b.post('/auth/email', { email: 'x@tries.test', password: 'no-idea' })).status, 403);
  assert.equal((await b.post('/auth/email', { email: 'x@tries.test', password: 'password-t' })).status, 429);
});

test('guests, strangers and Wavedash accounts have none', async () => {
  for (const b of [someone(), signedIn(createGuest('Wisp_E'))]) {
    assert.equal((await b.get('/auth/email')).status, 401);
    assert.equal((await b.post('/auth/email', { email: 'x@wisp.test', password: 'x' })).status, 401);
  }
  const id = await person('Portal_E', '', null);
  const b = signedIn(id);
  assert.deepEqual((await b.get('/auth/email')).body, { email: null, reset: false });
  for (const password of ['', 'x']) assert.deepEqual((await b.post('/auth/email', { email: 'x@portal.test', password })).body, { error: 'no_password' });
  assert.equal(stored(id), null);
});

test('an admin has no use for one, and can take an old one off', async () => {
  const id = await person('Chief_E', 'password-c', 'chief@one.test');
  sqlite.prepare('UPDATE instagib_users SET is_admin = 1 WHERE id = ?').run(id);
  const b = signedIn(id);
  assert.deepEqual((await b.get('/auth/email')).body, { email: 'c…@o….test', reset: false });
  assert.deepEqual((await b.post('/auth/email', { email: '', password: 'password-c' })).body, { email: null, reset: false });
  assert.equal(stored(id), null);
});

test('signing up: a real address is kept, anything else is as good as none', async () => {
  for (const [name, typed, kept] of [['Sign_1', ' Sign@up.test ', 'Sign@up.test'], ['Sign_2', 'later', null], ['Sign_3', undefined, null]] as const) {
    assert.equal((await someone().post('/auth/register', { username: name, password: 'password-s', email: typed })).status, 200);
    assert.equal(stored((db.findUserByName(name.toLowerCase()))!.id), kept);
  }
  const old = await person('Old_E', 'password-o', 'my mail'); // from before it was checked
  assert.deepEqual((await signedIn(old).get('/auth/email')).body, { email: null, reset: true });
});

test('Cloudflare has a bad day: counted, tried twice, and the log has only numbers', async () => {
  await person('Busy_E', 'password-b', 'busy@busy.test');
  box.status = 503;
  assert.deepEqual((await someone().post('/auth/forgot', { who: 'Busy_E' })).body, { ok: true, support: 'support@instagib.win' });
  await until('the log line', () => server.logs().includes('[mail] reset failed'), 8_000);
  box.status = 200;
  assert.match(server.logs(), /\[mail\] reset failed: 503 10004\n/);
  for (const s of ['busy.test', 'one.test', 'two.test', 'reset#', box.env.EMAIL_TOKEN]) assert.ok(!server.logs().includes(s));
});

test('no token on the server: it says so and names the address to write to', async () => {
  const off = await startServer({ TRUST_PROXY_HOPS: '1', EMAIL_ACCOUNT: '', EMAIL_TOKEN: '' });
  const b = browser(() => off);
  assert.deepEqual((await b.get('/auth/forgot')).body, { mail: false, support: 'support@instagib.win' });
  assert.deepEqual([(await b.post('/auth/forgot', { who: 'Moth_E' })).status, (await b.post('/auth/forgot', { who: 'Nobody_E' })).status], [503, 503]);
  assert.match(off.logs(), /\[mail\] off: no EMAIL_ACCOUNT, EMAIL_TOKEN/);
});

test('the day has a limit for everybody together; a restart does not start it over', async () => {
  const counted = () => sqlite.prepare(`SELECT COUNT(*) FROM instagib_audit WHERE event = 'mail'`).pluck().get() as number;
  await until('the counts of the first server', () => counted() === 5, 8_000); // every mail above; one that is counted later would move the limit
  const day = counted();
  const env = { ...box.env, EMAIL_PER_DAY: String(day + 2), ADMIN_API_TOKEN: ADMIN };
  const before = box.sent.length;
  let small = await startServer(env);
  const b = browser(() => small);
  for (let i = 0; i < 4; i++) await person(`Limit_${i}`, 'password-l', `limit${i}@limit.test`);
  const status = [];
  for (let i = 0; i < 4; i++) { status.push((await b.post('/auth/forgot', { who: `Limit_${i}` })).status); await box.quiet(); }
  assert.deepEqual(status, [200, 200, 503, 503]);
  assert.equal(box.sent.length - before, 2);
  assert.deepEqual((await b.get('/auth/forgot')).body, { mail: false, support: 'support@instagib.win' });
  await small.stop();
  small = await startServer(env);
  assert.equal((await b.get('/auth/forgot')).body.mail, false);
  const report = await (await fetch(`${small.http}/api/admin/metrics/report`, { headers: { Authorization: `Bearer ${ADMIN}` } })).json() as { mail: { today: number; perDay: number; on: boolean; days: { sent: number; failed: number }[] } };
  assert.deepEqual([report.mail.today, report.mail.perDay, report.mail.on], [day + 2, day + 2, true]);
  assert.equal(report.mail.days.reduce((n, d) => n + d.sent + d.failed, 0), day + 2);
  assert.ok(!JSON.stringify(report.mail).includes('@'));
});
