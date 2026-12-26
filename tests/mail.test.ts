// Sending mail, against a small stand-in for Cloudflare's address.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { ORIGIN, testEnv } from './helpers/server';

testEnv('mail');
const { cleanEmail, sameEmail, shortEmail } = await import('../src/game/email-address');
const { deliver, emailChangedMail, mailSettings, resetMail } = await import('../server/mail');

const ACCOUNT = 'a'.repeat(32);
const TOKEN = 'secret-token-for-the-test-0123456789';
let api: Server;
let base = '';
type Got = { path: string; auth: string; body: Record<string, unknown> };
let got: Got[] = [];
let answers: { status: number; body?: unknown; hang?: boolean }[] = [];
const ok = (more: object = {}) => ({ status: 200, body: { success: true, errors: [], messages: [], result: { message_id: '<x@y>', delivered: ['nova@example.test'], permanent_bounces: [], queued: [], suppressed_recipients: [], ...more } } });
const bad = (status: number, code: number) => ({ status, body: { success: false, errors: [{ code, message: 'about nova@example.test' }], messages: [], result: null } });
const read = async (req: IncomingMessage) => { let s = ''; for await (const c of req) s += c; return s; };

before(async () => {
  api = createServer((req, res) => {
    void read(req).then((s) => {
      got.push({ path: req.url ?? '', auth: req.headers.authorization ?? '', body: JSON.parse(s) });
      const a = answers.shift() ?? ok();
      if (a.hang) return req.socket.destroy();
      res.writeHead(a.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(a.body));
    });
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
});
after(() => { api.closeAllConnections(); api.close(); });
beforeEach(() => { got = []; answers = []; });

const settings = () => mailSettings({ NODE_ENV: 'test', EMAIL_API: base, EMAIL_ACCOUNT: ACCOUNT, EMAIL_TOKEN: TOKEN, APP_BASE_URL: 'https://arena.test' });
const send = () => deliver(resetMail('nova@example.test', [{ name: 'Nova', token: 't'.repeat(43) }]), settings(), 5);

test('addresses: what is one, what is not', () => {
  for (const good of ['nova@example.com', 'a.b+c@mail.example.co.uk', "o'neil@x.org", 'x@y-z.io', 'N0VA@Example.COM', 'x@xn--mnchen-3ya.de', 'nova@gmail.con']) assert.equal(cleanEmail(` ${good}\n`), good);
  for (const no of [undefined, 7, '', 'nova', '@x.com', 'nova@', 'nova@x', 'nova@x.c', 'no va@x.com', 'a@x.com,b@x.com', 'a@x.com\nBcc: b@x.com', 'a@@x.com', 'a@b@x.com', '.a@x.com', 'a..b@x.com', 'a@-x.com', 'a@x..com', '<a@x.com>', `${'a'.repeat(65)}@x.com`, `a@${'b.'.repeat(130)}com`, 'a@127.0.0.1']) assert.equal(cleanEmail(no), null, String(no));
  assert.equal(shortEmail('hop@game.example.com'), 'h…@g….com');
  assert.equal(shortEmail('a@mail.example.co.uk'), 'a…@m….uk');
  assert.ok(sameEmail('Nova@X.com', 'nova@x.COM'));
});

test('settings: off without them, the address of the API only changes outside production', () => {
  const full = { EMAIL_ACCOUNT: ACCOUNT, EMAIL_TOKEN: TOKEN, APP_BASE_URL: 'https://arena.test/x', EMAIL_API: 'http://127.0.0.1:1' };
  const live = mailSettings({ ...full, NODE_ENV: 'production' });
  assert.deepEqual([live.how, live.url, live.site, live.from, live.perDay], ['send', `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/email/sending/send`, 'https://arena.test', 'support@instagib.win', 300]);
  assert.match(mailSettings({ ...full, NODE_ENV: 'test' }).url, /^http:\/\/127\.0\.0\.1:1\//);
  for (const key of ['EMAIL_ACCOUNT', 'EMAIL_TOKEN', 'APP_BASE_URL'] as const) {
    const s = mailSettings({ ...full, NODE_ENV: 'production', [key]: '' });
    assert.deepEqual([s.how, s.missing], ['off', [key]]);
  }
  assert.equal(mailSettings({}).how, 'file'); // development
  assert.equal(mailSettings({ EMAIL_PER_DAY: '12' }).perDay, 12);
  assert.equal(mailSettings({ EMAIL_PER_DAY: 'many' }).perDay, 300);
});

test('what Cloudflare gets', async () => {
  assert.deepEqual(await send(), { result: 'sent', why: '200' });
  assert.equal(got.length, 1);
  assert.equal(got[0].path, `/accounts/${ACCOUNT}/email/sending/send`);
  assert.equal(got[0].auth, `Bearer ${TOKEN}`);
  const { to, from, reply_to, subject, text, html, attachments, ...rest } = got[0].body as Record<string, string>;
  // The picture is in the image, too: the Dockerfile copies all of server/.
  assert.deepEqual(attachments, [{ content: readFileSync(new URL('../server/mail.jpg', import.meta.url)).toString('base64'), filename: 'instagib.jpg', type: 'image/jpeg', disposition: 'inline', content_id: 'top' }]);
  assert.ok(JSON.stringify(got[0].body).length < 100_000, 'a mail stays small');
  assert.deepEqual([to, from, reply_to, subject, rest], ['nova@example.test', { address: 'support@instagib.win', name: 'Instagib Arena' }, 'support@instagib.win', 'Set a new password for Nova', {}]);
  for (const part of [text, html]) {
    assert.ok(part.includes(`${ORIGIN}/reset#${'t'.repeat(43)}`));
    assert.match(part, /Nova/);
    assert.match(part, /1 hour/);
  }
});

test('busy: once more, not more often', async () => {
  for (const busy of [bad(429, 10004), bad(409, 10206), bad(500, 10002), bad(503, 10100), { status: 200, hang: true }]) {
    got = [];
    answers = [busy, ok()];
    assert.equal((await send()).result, 'sent');
    assert.equal(got.length, 2);
    got = [];
    answers = [busy, busy, ok()];
    assert.equal((await send()).result, 'failed');
    assert.equal(got.length, 2);
  }
});

test('refused, bounced, suppressed: no second try, and only numbers to show for it', async () => {
  for (const [answer, result] of [
    [bad(401, 10101), 'failed'], [bad(403, 10203), 'failed'], [bad(400, 10202), 'failed'], [bad(400, 10205), 'bounced'],
    [ok({ delivered: [], permanent_bounces: ['nova@example.test'] }), 'bounced'],
    [ok({ delivered: [], suppressed_recipients: ['nova@example.test'] }), 'bounced'],
  ] as const) {
    got = [];
    answers = [answer];
    const r = await send();
    assert.equal(r.result, result);
    assert.match(r.why, /^[\d ]+$/);
    assert.equal(got.length, 1);
  }
});

test('taken in and queued, as Cloudflare answered the first real mail: sent', async () => {
  answers = [{ status: 200, body: { success: true, errors: [], messages: [], result: { message_id: '<x@y>', delivered: [], permanent_bounces: [], queued: ['nova@example.test'], suppressed_recipients: [] } } }];
  assert.deepEqual(await send(), { result: 'sent', why: '200' });
  assert.equal(got.length, 1);
});

test('the words: one name, several names, nothing loaded from outside', () => {
  const several = resetMail('x@y.test', [{ name: 'Nova', token: 'a'.repeat(43) }, { name: 'Rook', token: 'b'.repeat(43) }]);
  assert.equal(several.subject, 'Set a new password');
  for (const part of [several.text, several.html]) {
    assert.ok(part.indexOf('Nova') < part.indexOf('a'.repeat(43)) && part.indexOf('a'.repeat(43)) < part.indexOf('Rook') && part.indexOf('Rook') < part.indexOf('b'.repeat(43)));
    assert.match(part, /Each works for 1 hour/);
  }
  const changed = emailChangedMail('x@y.test', '<b>&"', false);
  assert.ok(!changed.html.includes('<b>&'));
  assert.match(changed.text, /Not you\? Write to support@instagib\.win/);
  assert.match(emailChangedMail('x@y.test', 'Nova', true).text, /removed/);
  for (const { html } of [several, changed]) {
    assert.deepEqual([...html.matchAll(/(?:src|background)="([^"]*)"/g)].map((x) => x[1]), ['cid:top']);
    assert.match(html, /<img [^>]*alt="Instagib Arena"/);
    assert.doesNotMatch(html, /<script|<link|url\(|@import/i);
  }
});
