// What the site says about the desktop game: only what its signed channel says, and
// never a button that leads nowhere.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import express from 'express';
import { pause, testEnv, until } from './helpers/server';
import { megabytes, systemOf, type AppRelease } from '../src/game/app-release';

const ed = generateKeyPairSync('ed25519');
const p256 = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const bare = (key: KeyObject, bytes: number) => key.export({ format: 'der', type: 'spki' }).subarray(-bytes).toString('hex');
const KEYS = `p256:${bare(p256.publicKey, 65)} ed25519:${bare(ed.publicKey, 32)}`;
const ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');

const release = (over: object = {}) => ({
  schema: 1, channel: 'public', serial: 3, version: '1.2.0', date: '2027-01-05', notes: { en: ['First'] }, share: 100, paused: false,
  packages: [
    { system: 'windows-x64', path: '1.2.0/instagib-windows-x64.zip', size: 21 * 1024 * 1024, sha256: '0'.repeat(64), build: 'a' },
    { system: 'windows-x64-setup', path: '1.2.0/Instagib-Arena-Setup.exe', size: 20 * 1024 * 1024, sha256: '0'.repeat(64), build: 'a' },
    { system: 'macos-arm64', path: '1.2.0/instagib-macos-arm64.zip', size: 19 * 1024 * 1024, sha256: '0'.repeat(64), build: 'a' },
    { system: 'playstation', path: '../elsewhere', size: 1, sha256: '0'.repeat(64), build: 'a' },
  ],
  ...over,
});
function enveloped(what: object, by: 'ed25519' | 'p256' = 'p256', high = false): Buffer {
  const payload = Buffer.from(JSON.stringify(what));
  const signed = Buffer.concat([Buffer.from('instagib update channel 1\n'), payload]);
  let signature = by === 'ed25519' ? sign(null, signed, ed.privateKey) : sign('sha256', signed, { key: p256.privateKey, dsaEncoding: 'ieee-p1363' });
  const s = BigInt(`0x${signature.subarray(32).toString('hex')}`);
  // The same signature the other way round: s or order - s.
  if (by === 'p256' && s > ORDER / 2n !== high) signature = Buffer.concat([signature.subarray(0, 32), Buffer.from((ORDER - s).toString(16).padStart(64, '0'), 'hex')]);
  return Buffer.from(JSON.stringify({ keyId: 'whoever', payload: payload.toString('base64'), signature: signature.toString('base64') }));
}

let answer: { status: number; body: Buffer } = { status: 404, body: Buffer.alloc(0) };
let asked = 0;
let channel: Server;
let site: Server;
let base = '';
let from: URL;
let app: typeof import('../server/app-release');
const realNow = Date.now;
let later = 0;

before(async () => {
  const at = (s: Server) => new Promise<number>((r) => { s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)); });
  channel = createServer((_req, res) => { asked += 1; res.writeHead(answer.status).end(answer.body); });
  from = new URL(`http://127.0.0.1:${await at(channel)}/app/channel.json`);
  testEnv('app-release');
  process.env.APP_CHANNEL_URL = from.href;
  process.env.APP_CHANNEL_KEYS = KEYS;
  app = await import('../server/app-release');
  const { mountSeoPages } = await import('../server/seo-pages');
  const site_ = express();
  site_.get('/api/app-release', app.tellAppRelease);
  mountSeoPages(site_);
  site = createServer(site_);
  base = `http://127.0.0.1:${await at(site)}`;
  Date.now = () => realNow() + later;
});
after(() => { Date.now = realNow; channel.close(); site.close(); });

describe('the channel', () => {
  const read = (bytes: Buffer) => app.readChannel(bytes, from, app.keysOf(KEYS));

  test('signed with either kind of key, it says what is out and where', () => {
    for (const by of ['ed25519', 'p256'] as const) {
      const out = read(enveloped(release(), by));
      assert.equal(out?.version, '1.2.0');
      assert.equal(out?.date, '2027-01-05');
      assert.deepEqual(Object.keys(out?.files ?? {}).sort(), ['macos-arm64', 'windows-x64', 'windows-x64-setup']);
      assert.equal(out?.files['windows-x64-setup']?.url, new URL('/app/1.2.0/Instagib-Arena-Setup.exe', from).href);
    }
  });

  test('a changed word, a key of somebody else and the other half of a signature do not count', () => {
    const good = JSON.parse(enveloped(release()).toString()) as { payload: string; signature: string };
    const changed = Buffer.from(Buffer.from(good.payload, 'base64').toString().replace('1.2.0', '1.2.1')).toString('base64');
    assert.throws(() => read(Buffer.from(JSON.stringify({ ...good, payload: changed }))), /not ours/);
    assert.throws(() => read(Buffer.from(JSON.stringify({ ...good, signature: '' }))), /not ours/);
    assert.throws(() => read(enveloped(release(), 'p256', true)), /not ours/);
    assert.throws(() => app.readChannel(enveloped(release()), from, []), /not ours/);
    const other = createHash('sha256').update('x').digest('hex');
    assert.throws(() => app.readChannel(enveloped(release(), 'ed25519'), from, app.keysOf(`ed25519:${other}`)), /not ours/);
  });

  test('a file that lies anywhere else, or is no file, spoils all of it', () => {
    for (const path of ['https://evil.example/a.exe', '//evil.example/a.exe', '/a.exe', '../a.exe', 'a/../b.exe', 'a b.exe', 'a"b.exe', '.a', 'a//b', 'a/b/c/d/e', '', 7]) {
      assert.throws(() => read(enveloped(release({ packages: [{ system: 'linux-x64', path, size: 1 }] }))), /somewhere else/, String(path));
    }
    for (const size of [0, -1, 1.5, '12', 600 * 1024 * 1024]) assert.throws(() => read(enveloped(release({ packages: [{ system: 'linux-x64', path: 'a', size }] }))), /size/);
    for (const over of [{ schema: 2 }, { channel: 'test' }, { version: '1.2' }, { version: '<b>' }, { date: '5 January' }, { packages: 'all' }]) assert.throws(() => read(enveloped(release(over))));
    assert.throws(() => read(Buffer.alloc(70_000, 32)), /too long/);
  });

  test('paused, or for nobody we know: nothing is out', () => {
    assert.equal(read(enveloped(release({ paused: true }))), null);
    assert.equal(read(enveloped(release({ packages: [] }))), null);
  });

  test('what is no key is left out', () => {
    assert.equal(app.keysOf(undefined).length, 0);
    assert.equal(app.keysOf(`ed25519:12, p256:04${'ab'.repeat(64)}, ${KEYS}`).length, 2);
  });
});

describe('the site', () => {
  const api = async () => (await fetch(`${base}/api/app-release`)).json() as Promise<Partial<AppRelease>>;
  const page = async (headers: Record<string, string> = {}) => {
    const r = await fetch(`${base}/download`, { headers });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('vary') ?? '', /User-Agent, Sec-CH-UA-Platform/);
    return r.text();
  };

  test('nothing out yet: soon, and no button. Then asked again after a minute, not before', async () => {
    assert.deepEqual(await api(), {});
    const html = await page();
    assert.match(html, /<b>Soon\.<\/b>/);
    assert.doesNotMatch(html, /class="(play )?get/);
    assert.equal(asked, 1);
    answer = { status: 200, body: enveloped(release()) };
    later += 61_000;
    assert.equal((await api()).version, '1.2.0');
    assert.equal(asked, 2);
  });

  test('the visitor\'s own system stands first', async () => {
    const windows = await page({ 'sec-ch-ua-platform': '"Windows"' });
    assert.match(windows, /Version 1\.2\.0, 5 January 2027/);
    assert.match(windows, /class="play get" href="http:\/\/127\.0\.0\.1:\d+\/app\/1\.2\.0\/Instagib-Arena-Setup\.exe"><span>Download for Windows<\/span> <small>20 MB/);
    assert.match(windows, /Run anyway/);
    assert.doesNotMatch(windows, /Open Anyway/);
    const mac = await page({ 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15' });
    assert.match(mac, /Download for macOS/);
    assert.match(mac, /Open Anyway/);
    // No program for it, or nobody knows: all of them, none in front.
    for (const ua of ['Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'curl']) {
      const html = await page({ 'user-agent': ua });
      assert.doesNotMatch(html, /Download for/);
      assert.equal(html.match(/class="get"/g)?.length, 2);
    }
  });

  test('a channel that is gone or not ours takes nothing away, and a pause does', async () => {
    const then = async (status: number, body: Buffer, minutes: number) => {
      answer = { status, body };
      later += minutes * 60_000 + 1;
      const before = asked;
      await api(); // has what was known, and sets somebody off
      await until('the channel was asked', () => asked > before);
      await pause(30);
      return api();
    };
    assert.equal((await then(500, Buffer.alloc(0), 10)).version, '1.2.0');
    assert.equal((await then(200, Buffer.from('{"payload":"","signature":""}'), 1)).version, '1.2.0');
    assert.deepEqual(await then(200, enveloped(release({ paused: true })), 1), {});
    assert.match(await page(), /<b>Soon\.<\/b>/);
  });
});

test('systems, and sizes as people read them', () => {
  assert.equal(systemOf('"macOS"', 'Windows'), 'macos-arm64');
  assert.equal(systemOf('"Android"', undefined), null);
  assert.equal(systemOf(undefined, 'Mozilla/5.0 (Linux; Android 15) Mobile'), null);
  assert.equal(systemOf('', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows-x64');
  assert.equal(systemOf(undefined, undefined), null);
  assert.deepEqual([21 * 1024 * 1024, 9.44 * 1024 * 1024, 10].map(megabytes), ['21 MB', '9.4 MB', '0.1 MB']);
});
