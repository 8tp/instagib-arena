// A lost password, from "Forgot password?" to being signed in again.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash } from 'node:crypto';
import { browser, mailBox, person, tokensIn, type MailBox } from './helpers/mail';
import { rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('password-reset');
const { sqlite } = await import('../server/sqlite');
const { createGuest } = await import('../server/guests');
const { privatePage } = await import('../server/password-reset');
let server: TestServer;
let box: MailBox;
before(async () => { box = await mailBox(); server = await startServer(box.env); });
after(async () => { await server.stop(); box.close(); });

const someone = () => browser(() => server);
const links = () => sqlite.prepare('SELECT * FROM instagib_password_links').all() as { user_id: string; token_hash: string; created_at: number }[];
const makeAdmin = (id: string) => sqlite.prepare('UPDATE instagib_users SET is_admin = 1 WHERE id = ?').run(id);
const secrets: string[] = []; // nothing of this may turn up in a log
async function linkFor(name: string, address: string, n = 1): Promise<string> {
  assert.equal((await someone().post('/auth/forgot', { who: name })).status, 200);
  const [token] = tokensIn((await box.to(address, n))[n - 1]);
  secrets.push(token);
  return token;
}

test('from the question to signed in', async () => {
  const home = someone();
  assert.equal((await home.post('/auth/register', { username: 'NovaReset', password: 'first-password', email: ' Nova@Reset.test ' })).status, 200);
  const school = someone();
  assert.equal((await school.post('/auth/login', { username: 'NovaReset', password: 'first-password' })).status, 200);
  const inGame = await rawClient(server, school.cookie);

  const token = await linkFor('novareset', 'Nova@Reset.test');
  const file = links();
  assert.equal(file.length, 1);
  assert.equal(file[0].token_hash, createHash('sha256').update(token).digest('hex'));
  assert.ok(!JSON.stringify(file).includes(token));

  // A mail scanner opens it, twice.
  const lost = someone();
  for (let i = 0; i < 2; i++) assert.deepEqual((await lost.post('/auth/reset/check', { token })).body, { username: 'NovaReset' });
  // Too short: refused, and the link still works.
  assert.deepEqual((await lost.post('/auth/reset', { token, password: 'short' })).body, { error: 'bad_password' });
  const done = await lost.post('/auth/reset', { token, password: 'second-password' });
  assert.equal(done.status, 200);
  assert.equal(done.body.user.username, 'NovaReset');
  assert.equal((await lost.get('/auth/me')).body.user.username, 'NovaReset');

  // Everybody else is out, in the menu and in the game.
  for (const b of [home, school]) assert.equal((await b.get('/auth/me')).body.user, null);
  await until('the socket to close', () => inGame.ws.readyState === inGame.ws.CLOSED);
  assert.equal((await someone().post('/auth/login', { username: 'NovaReset', password: 'first-password' })).status, 401);
  assert.equal((await someone().post('/auth/login', { username: 'NovaReset', password: 'second-password' })).status, 200);
  // Used.
  assert.equal(links().length, 0);
  assert.equal((await lost.post('/auth/reset/check', { token })).status, 410);
  assert.deepEqual((await lost.post('/auth/reset', { token, password: 'third-password' })).body, { error: 'link_old' });
});

test('one address on several accounts: one mail, a link for each', async () => {
  await person('Twin_A', 'password-a', 'twins@reset.test');
  await person('Twin_B', 'password-b', 'Twins@Reset.test');
  await someone().post('/auth/forgot', { who: 'TWINS@reset.TEST' });
  const [m] = await box.to('twins@reset.test');
  await box.quiet();
  assert.equal(box.sent.filter((x) => x.to.toLowerCase() === 'twins@reset.test').length, 1);
  const tokens = tokensIn(m);
  secrets.push(...tokens);
  assert.equal(tokens.length, 2);
  const b = someone();
  const names = await Promise.all(tokens.map(async (token) => (await b.post('/auth/reset/check', { token })).body.username));
  assert.deepEqual(names, ['Twin_A', 'Twin_B']);
  // One is used; the other account is left alone.
  assert.equal((await b.post('/auth/reset', { token: tokens[0], password: 'password-c' })).body.user.username, 'Twin_A');
  assert.equal((await b.post('/auth/reset/check', { token: tokens[1] })).status, 200);
  assert.equal((await someone().post('/auth/login', { username: 'Twin_B', password: 'password-b' })).status, 200);
  // Asked by name, only that one.
  await someone().post('/auth/forgot', { who: 'Twin_B' });
  const [only] = await box.to('Twins@Reset.test');
  assert.equal(tokensIn(only).length, 1);
});

test('old, replaced, invented and broken links are refused', async () => {
  await person('Rook_L', 'password-r', 'rook@reset.test');
  const b = someone();
  const first = await linkFor('Rook_L', 'rook@reset.test');
  const second = await linkFor('Rook_L', 'rook@reset.test', 2);
  assert.equal((await b.post('/auth/reset/check', { token: first })).status, 410);
  assert.equal((await b.post('/auth/reset/check', { token: second })).status, 200);
  for (const token of ['x'.repeat(43), second.slice(1), `${second}x`, '', null, 5, [second], { $gt: '' }]) assert.equal((await b.post('/auth/reset', { token, password: 'password-x' })).status, 410);
  sqlite.prepare(`UPDATE instagib_password_links SET created_at = created_at - 3600001 WHERE user_id = 'id-rook_l'`).run();
  assert.equal((await b.post('/auth/reset/check', { token: second })).status, 410);
  assert.equal((await b.post('/auth/reset', { token: second, password: 'password-x' })).status, 410);
  assert.equal((await someone().post('/auth/login', { username: 'Rook_L', password: 'password-r' })).status, 200);
});

test('an admin gets no link, and one from before opens nothing', async () => {
  const id = await person('Boss_1', 'password-b', 'boss@reset.test');
  const token = await linkFor('Boss_1', 'boss@reset.test');
  const b = someone();
  assert.equal((await b.post('/auth/reset/check', { token })).status, 200);
  makeAdmin(id);
  assert.equal((await b.post('/auth/reset/check', { token })).status, 410);
  assert.equal((await b.post('/auth/reset', { token, password: 'password-x' })).status, 410);
  assert.equal((await b.post('/auth/login', { username: 'Boss_1', password: 'password-b' })).status, 200);
  // The same address on a player's account: that one still gets its link, alone.
  await person('Player_1', 'password-p', 'boss@reset.test');
  for (const who of ['Boss_1', 'boss@reset.test']) assert.equal((await someone().post('/auth/forgot', { who })).status, 200);
  await box.quiet();
  const mails = await box.to('boss@reset.test', 2);
  assert.equal(mails.length, 2);
  const tokens = tokensIn(mails[1]);
  secrets.push(...tokens);
  assert.equal(tokens.length, 1);
  assert.ok(!mails[1].text.includes('Boss_1'));
  assert.deepEqual((await b.post('/auth/reset/check', { token: tokens[0] })).body, { username: 'Player_1' });
});

test('pressed twice at once, a link works once', async () => {
  await person('Wren_2', 'password-w', 'wren@reset.test');
  const token = await linkFor('Wren_2', 'wren@reset.test');
  const all = await Promise.all(['one-password', 'two-password'].map((password) => someone().post('/auth/reset', { token, password })));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 410]);
});

test('the answer never says who has an account: same words, same time', async () => {
  await person('Known_1', 'password-k', 'known@reset.test');
  await person('NoMail_1', 'password-k', null);
  await person('OldMail_1', 'password-k', 'not an address'); // typed long ago, never checked
  await person('Portal_1', '', 'portal@reset.test'); // signs in through Wavedash, no password
  createGuest('Guest_77');
  makeAdmin(await person('Staff_1', 'password-k', 'staff@reset.test'));
  const before = box.sent.length;
  const cases = { known: 'Known_1', address: 'known@reset.test', nobody: 'Nobody_1', nowhere: 'nobody@reset.test', noMail: 'NoMail_1', oldMail: 'OldMail_1', portal: 'Portal_1', portalMail: 'portal@reset.test', guest: 'Guest_77', admin: 'Staff_1', adminMail: 'staff@reset.test', odd: '§ % \' OR 1=1' };
  const times: Record<string, number[]> = {};
  const answers = new Set<string>();
  for (let round = 0; round < 25; round++) {
    for (const [what, who] of Object.entries(cases)) {
      const r = await someone().post('/auth/forgot', { who });
      const headers = [...r.headers].filter(([k]) => k !== 'date').map(([k, v]) => `${k}: ${v}`).join('\n');
      answers.add(JSON.stringify([r.status, r.body, headers]));
      if (round > 2) (times[what] ??= []).push(r.ms);
    }
  }
  assert.equal(answers.size, 1, [...answers].join('\n'));
  const median = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.sort((a, b) => a - b)[v.length >> 1]]));
  console.log('median ms:', Object.entries(median).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
  assert.ok(Math.max(...Object.values(median)) - Math.min(...Object.values(median)) < 5, // looking a name up would not show, a mail or a hash would
     JSON.stringify(median));
  await box.quiet();
  const mails = box.sent.slice(before);
  // Only the one with an account, a password and an address; and only three an hour.
  assert.deepEqual(mails.map((m) => m.to), Array(3).fill('known@reset.test'));
  assert.equal(links().filter((l) => ['id-nomail_1', 'id-oldmail_1', 'id-portal_1', 'id-staff_1'].includes(l.user_id)).length, 0);
  // The last mail's link still works, though more were asked for since.
  assert.equal((await someone().post('/auth/reset/check', { token: tokensIn(mails[2])[0] })).status, 200);
});

test('nobody floods a mailbox, and a school is let through', async () => {
  for (let i = 0; i < 6; i++) await person(`Crowd_${i}`, 'password-f', 'crowd@reset.test');
  const before = box.sent.length;
  for (let i = 0; i < 6; i++) assert.equal((await someone().post('/auth/forgot', { who: `Crowd_${i}` })).status, 200);
  await box.quiet();
  assert.equal(box.sent.length - before, 4); // an hour, to one address
  const school = someone();
  const all = [];
  for (let i = 0; i < 31; i++) all.push((await school.post('/auth/forgot', { who: `Pupil_${i}` })).status);
  assert.deepEqual([all.filter((s) => s === 200).length, all[30]], [30, 429]);
  assert.equal((await someone().post('/auth/forgot', { who: '' })).status, 400);
});

test('the page behind the link keeps its address to itself', () => {
  const headers = new Map<string, unknown>([['Content-Security-Policy', `script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' blob: https://cloudflareinsights.com`]]);
  privatePage({ setHeader: (k: string, v: unknown) => headers.set(k, v), getHeader: (k: string) => headers.get(k) } as never);
  assert.deepEqual(Object.fromEntries(headers), { 'Content-Security-Policy': `script-src 'self'; connect-src 'self' blob:`, 'Cache-Control': 'no-store, no-transform', 'Referrer-Policy': 'no-referrer' });
});

test('nothing private in the logs', () => {
  const log = `${server.logs()}\n${JSON.stringify(sqlite.prepare('SELECT * FROM instagib_audit').all())}`;
  assert.match(log, /password\.reset/);
  assert.ok(secrets.length > 5);
  for (const s of [...secrets, ...secrets.map((t) => createHash('sha256').update(t).digest('hex')), 'reset.test', 'reset#', box.env.EMAIL_TOKEN, box.env.EMAIL_ACCOUNT, 'password-']) assert.ok(!log.toLowerCase().includes(s.toLowerCase()), 'something private is in a log');
});
