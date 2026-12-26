// What the emails leave behind, and when it goes: an IP address in the log after 90
// days, everything with the account.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { browser, mailBox, person, tokensIn, type MailBox } from './helpers/mail';
import { startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('email-privacy');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { ADDRESS_DAYS, clearOldAddresses } = await import('../server/addresses');
let server: TestServer;
let box: MailBox;
before(async () => { box = await mailBox(); server = await startServer(box.env); });
after(async () => { await server.stop(); box.close(); });

type Row = { event: string; actor_id: string; actor_name: string; ip: string; detail: string };
const EVENTS = ['email.removed', 'email.set', 'password.reset'];
const log = (id: string) => sqlite.prepare('SELECT event, actor_id, actor_name, ip, detail FROM instagib_audit WHERE actor_id = ? ORDER BY event').all(id) as Row[];
const links = (id: string) => sqlite.prepare('SELECT COUNT(*) FROM instagib_password_links WHERE user_id = ?').pluck().get(id);

// Sets an email, resets the password with a link, takes the email off again: one log row each.
async function everything(name: string) {
  const id = await person(name, 'password-1', null);
  const b = browser(() => server);
  b.cookie = randomBytes(32).toString('base64url');
  db.createSession(b.cookie, id, Date.now());
  const address = `${name.toLowerCase()}@post.test`;
  const link = async (n: number) => {
    await b.post('/auth/forgot', { who: name });
    return tokensIn((await box.to(address, n))[n - 1])[0];
  };
  assert.equal((await b.post('/auth/email', { email: address, password: 'password-1' })).status, 200);
  assert.equal((await b.post('/auth/reset', { token: await link(1), password: 'password-2' })).status, 200);
  assert.equal((await b.post('/auth/email', { email: '', password: 'password-2' })).status, 200);
  await until('the log', () => log(id).length === 3);
  return { id, b, address, link };
}

test('after 90 days the IP address is gone from the log, and an email was never in it', async () => {
  const { id, b, address } = await everything('Ninety_P');
  const was = log(id);
  assert.deepEqual(was.map((r) => [r.event, r.ip, r.actor_name]), EVENTS.map((e) => [e, b.ip, 'Ninety_P']));
  assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM instagib_audit').all()).includes('@'));
  assert.ok((sqlite.prepare("SELECT ip, actor_id, actor_name FROM instagib_audit WHERE event = 'mail'").all() as Row[]).every((r) => !r.ip && !r.actor_id && !r.actor_name));

  const age = (days: number) => sqlite.prepare('UPDATE instagib_audit SET ts = ? WHERE actor_id = ?').run(Date.now() - days * 86_400_000, id);
  age(ADDRESS_DAYS - 1);
  await clearOldAddresses();
  assert.deepEqual(log(id), was);
  age(ADDRESS_DAYS + 1);
  await clearOldAddresses();
  assert.deepEqual(log(id), was.map((r) => ({ ...r, ip: '' })));
  assert.ok(address && !server.logs().includes(address));
});

test('deleting the account takes the link, the email and the log rows along', async () => {
  const { id, b, address, link } = await everything('Leaver_P');
  const other = await person('Stays_P', 'password-1', 'stays@post.test');
  await browser(() => server).post('/auth/forgot', { who: 'Stays_P' });
  const [theirs] = tokensIn((await box.to('stays@post.test'))[0]);
  assert.equal((await b.post('/auth/email', { email: address, password: 'password-2' })).status, 200);
  const token = await link(3); // the second mail said that the email was removed
  assert.equal((await b.post('/auth/reset/check', { token })).status, 200);
  assert.equal(links(id), 1);

  const mails = box.sent.length;
  assert.deepEqual((await b.post('/auth/delete', { password: 'password-2' })).body, { ok: true });
  assert.equal(links(id), 0);
  assert.deepEqual(log(id), []);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_users WHERE id = ? OR email = ?').pluck().get(id, address), 0);
  assert.equal((await b.post('/auth/reset/check', { token })).status, 410);
  assert.equal((await b.post('/auth/reset', { token, password: 'password-3' })).status, 410);
  for (const who of ['Leaver_P', address]) assert.equal((await b.post('/auth/forgot', { who })).status, 200);
  await box.quiet();
  assert.equal(box.sent.length, mails); // no mail to them any more

  assert.equal(links(other), 1);
  assert.deepEqual((await b.post('/auth/reset/check', { token: theirs })).body, { username: 'Stays_P' });
});
