// What the site says about the desktop game: only what its signed channel says, and
// never a button that leads nowhere.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import express from 'express';
import { testEnv } from './helpers/server';
import { megabytes, systemOf, type Visitor } from '../src/game/app-release';

const bare = (key: KeyObject, bytes: number) => key.export({ format: 'der', type: 'spki' }).subarray(-bytes).toString('hex');
function signer() {
  const pair = generateKeyPairSync('ed25519');
  const key = bare(pair.publicKey, 32);
  return {
    key: `ed25519:${key}`,
    seal(what: object): Buffer {
      const payload = Buffer.from(JSON.stringify(what));
      const signature = sign(null, Buffer.concat([Buffer.from('instagib update channel 1\n'), payload]), pair.privateKey);
      return Buffer.from(JSON.stringify({ keyId: key.slice(0, 16), payload: payload.toString('base64'), signature: signature.toString('base64') }));
    },
  };
}
const [first, spare] = [signer(), signer()];
const KEYS = `${first.key} ${spare.key}`;

const MB = 1024 * 1024;
const sum = (n: number) => createHash('sha256').update(String(n)).digest('hex');
const release = (serial: number, over: object = {}) => ({
  schema: 1, channel: 'public', serial, version: '1.2.0', date: '2027-01-05', notes: { en: ['First'] }, share: 100, paused: false,
  packages: [
    { system: 'windows-x64', path: '1.2.0/instagib-windows-x64.zip', size: 21 * MB, sha256: sum(1), build: '1a2b3c4' },
    { system: 'windows-x64-setup', path: '1.2.0/Instagib-Arena-Setup.exe', size: 20 * MB, sha256: sum(2), build: '1a2b3c4' },
    { system: 'macos-arm64', path: '1.2.0/instagib-macos-arm64.zip', size: 19 * MB, sha256: sum(3), build: '1a2b3c4' },
  ],
  ...over,
});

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
  mountSeoPages(site_);
  site = createServer(site_);
  base = `http://127.0.0.1:${await at(site)}`;
  Date.now = () => realNow() + later;
});
after(() => { Date.now = realNow; channel.close(); site.close(); });

test('the game itself and the site agree about every file on the list', () => {
  const list = JSON.parse(readFileSync(new URL('./fixtures/app-channel.json', import.meta.url), 'utf8')) as { channel: string; keys: string[]; cases: { what: string; counts: boolean; file: string }[] };
  const keys = app.keysOf(list.keys.join(' '));
  assert.equal(keys.length, 2);
  assert.ok(list.cases.length > 60);
  for (const { what, counts, file } of list.cases) {
    let why = '';
    try {
      app.readChannel(Buffer.from(file), from, keys, list.channel);
    } catch (e) {
      why = String(e);
    }
    assert.equal(why === '', counts, `${what}: ${why || 'it counted'}`);
  }
});

test('a channel says what is out and where', () => {
  const keys = app.keysOf(KEYS);
  const { release: out } = app.readChannel(first.seal(release(1)), from, keys);
  assert.deepEqual([out?.version, out?.date], ['1.2.0', '2027-01-05']);
  assert.deepEqual(Object.keys(out?.files ?? {}).sort(), ['macos-arm64', 'windows-x64', 'windows-x64-setup']);
  assert.deepEqual(out?.files['windows-x64-setup'], { url: new URL('/app/1.2.0/Instagib-Arena-Setup.exe', from).href, size: 20 * MB, sha256: sum(2) });
  // Paused, or for nobody we know: nothing.
  const other = [{ ...release(1).packages[0], system: 'playstation' }];
  for (const over of [{ paused: true }, { packages: other }]) assert.equal(app.readChannel(first.seal(release(1, over)), from, keys).release, null);
  // A month the page has no name for.
  assert.throws(() => app.readChannel(first.seal(release(1, { date: '2027-13-05' })), from, keys), /date/);
  assert.throws(() => app.readChannel(Buffer.alloc(70_000, 32), from, keys), /too long/);
});

test('a page needs an address and a key, and half of it is told once', () => {
  const url = 'https://dl.example/app/channel.json';
  const said: string[] = [];
  const warn = console.warn;
  console.warn = (words: string) => said.push(words);
  try {
    assert.equal(app.placeOf({}), null);
    assert.equal(said.length, 0);
    assert.equal(app.placeOf({ APP_CHANNEL_URL: url, APP_CHANNEL_KEYS: KEYS })?.keys.length, 2);
    assert.equal(said.length, 0);
    for (const [env, word] of [
      [{ APP_CHANNEL_URL: url }, /KEYS/],
      [{ APP_CHANNEL_KEYS: KEYS }, /URL/],
      [{ APP_CHANNEL_URL: 'http://dl.example/channel.json', APP_CHANNEL_KEYS: KEYS }, /URL/],
      [{ APP_CHANNEL_URL: 'dl.example', APP_CHANNEL_KEYS: KEYS }, /URL/],
    ] as const) {
      said.length = 0;
      assert.equal(app.placeOf(env), null);
      assert.equal(said.length, 1);
      assert.match(said[0], word);
    }
    assert.equal(app.keysOf(`ed25519:12, p256:04${'ab'.repeat(64)}, ${KEYS}`).length, 2);
  } finally {
    console.warn = warn;
  }
});

describe('the site', () => {
  const load = async (headers: Record<string, string> = {}) => {
    const r = await fetch(`${base}/download`, { headers });
    assert.equal(r.status, 200);
    return { html: await r.text(), headers: r.headers, keep: Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') ?? '')?.[1]) };
  };
  const page = async (headers: Record<string, string> = {}) => (await load(headers)).html;
  // What the server does by itself every ten minutes.
  const look = async (status: number, body = Buffer.alloc(0)) => {
    answer = { status, body };
    await app.look();
  };

  test('nothing out yet: soon, and no button; nobody who visits asks anybody', async () => {
    const { html, keep } = await load();
    assert.match(html, /<b>Soon\.<\/b>/);
    assert.doesNotMatch(html, /class="(play )?get/);
    assert.equal(app.appSizes(), undefined);
    assert.ok(keep >= 0 && keep <= 60, `until the next look, not longer: ${keep}`);
    await page();
    assert.equal(asked, 1);
  });

  test('the visitor\'s own system stands first, and big only where the program surely runs', async () => {
    await look(200, first.seal(release(3)));
    assert.deepEqual(app.appSizes(), { 'windows-x64': 20 * MB, 'macos-arm64': 19 * MB });
    const { html, headers, keep } = await load({ 'sec-ch-ua-platform': '"Windows"', 'sec-ch-ua-arch': '"x86"', 'sec-ch-ua-bitness': '"64"', 'sec-ch-ua-mobile': '?0' });
    assert.match(html, /Version 1\.2\.0, 5 January 2027/);
    assert.match(html, /class="play get" href="http:\/\/127\.0\.0\.1:\d+\/app\/1\.2\.0\/Instagib-Arena-Setup\.exe"><span>Download for Windows<\/span> <small>64-bit, 20 MB/);
    assert.equal(keep, 300);
    assert.match(headers.get('accept-ch') ?? '', /Sec-CH-UA-Arch/);
    for (const name of ['User-Agent', 'Platform', 'Mobile', 'Arch', 'Bitness']) assert.match(headers.get('vary') ?? '', new RegExp(name));

    const mac = await page({ 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15' });
    assert.doesNotMatch(mac, /Download for/);
    assert.match(mac, /<ul class="files"><li><a class="get" href="[^"]+macos-arm64\.zip"><span>macOS<\/span> <small>Apple silicon, 19 MB/);
    assert.match(await page({ 'sec-ch-ua-platform': '"macOS"', 'sec-ch-ua-arch': '"arm"' }), /Download for macOS<\/span> <small>Apple silicon/);
    // No program for it, or nobody knows: all of them, none in front.
    for (const ua of ['Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'curl']) {
      const all = await page({ 'user-agent': ua });
      assert.doesNotMatch(all, /Download for/);
      assert.equal(all.match(/class="get"/g)?.length, 2);
    }
  });

  test('every file has its checksum on the page, and a warning is never waved through without it', async () => {
    const html = await page({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
    for (const n of [1, 2, 3]) assert.ok(html.includes(`<code>${sum(n)}</code>`));
    assert.match(html, /certutil -hashfile Instagib-Arena-Setup\.exe SHA256/);
    assert.match(html, /First compare <a href="#checksums">its checksum<\/a>\. If it is the same, [^.]*<b>Run anyway<\/b>/);
    assert.doesNotMatch(html, /Open Anyway/);
  });

  test('an older file does not come back, after a pause or a later key least of all', async () => {
    const isOut = async () => (await app.appRelease()).release?.version;
    await look(200, first.seal(release(4, { version: '1.3.0' })));
    assert.equal(await isOut(), '1.3.0');
    await look(200, first.seal(release(3)));
    assert.equal(await isOut(), '1.3.0');
    await look(200, first.seal(release(5, { paused: true })));
    assert.equal(await isOut(), undefined);
    assert.match(await page(), /<b>Not right now\.<\/b>/);
    for (const old of [release(4, { version: '1.3.0' }), release(5, { version: '1.4.0' })]) {
      await look(200, first.seal(old));
      assert.equal(await isOut(), undefined);
    }
    // The spare ends the first key for good, and its own numbers begin anew.
    await look(200, spare.seal(release(1, { version: '1.4.1' })));
    assert.equal(await isOut(), '1.4.1');
    await look(200, first.seal(release(99, { version: '9.0.0' })));
    assert.equal(await isOut(), '1.4.1');
    // It is kept in the database: a server that starts anew knows it too.
    const { pluck } = await import('../server/economy');
    const kept = JSON.parse(pluck(`SELECT v FROM instagib_meta WHERE k = 'app_channel'`).get() as string) as { key: string; serial: number };
    assert.deepEqual([kept.key, kept.serial], [spare.key.slice(8, 24), 1]);
  });

  test('a channel that is gone takes nothing away for an hour, and then all of it', async () => {
    const has = async () => [(await app.appRelease()).release !== null, app.appSizes() !== undefined];
    await look(200, spare.seal(release(2)));
    later += 50 * 60_000;
    for (const body of ['', '{"payload":"","signature":""}', '<html>']) {
      await look(body ? 200 : 500, Buffer.from(body));
      assert.deepEqual(await has(), [true, true]);
    }
    // Only a plain answer is one.
    await look(201, spare.seal(release(3, { paused: true })));
    assert.deepEqual(await has(), [true, true]);
    // Nobody goes by the page for longer than it counts.
    later += 9 * 60_000 + 55_000;
    await look(503);
    assert.deepEqual(await has(), [true, true]);
    assert.ok((await load()).keep <= 5);
    later += 65_000;
    await look(500);
    assert.deepEqual(await has(), [false, false]);
    const { html, keep } = await load();
    assert.match(html, /<b>Not right now\.<\/b>/);
    assert.ok(keep <= 60);
    // The same file as before is as good as a newer one.
    await look(200, spare.seal(release(2)));
    assert.deepEqual(await has(), [true, true]);
    // A pause counts at once, whether or not the database takes it.
    const { q } = await import('../server/economy');
    q(`CREATE TRIGGER app_full BEFORE UPDATE ON instagib_meta BEGIN SELECT RAISE(ABORT, 'full'); END`).run();
    await look(200, spare.seal(release(4, { paused: true })));
    q('DROP TRIGGER app_full').run();
    assert.deepEqual(await has(), [false, false]);
  });
});

describe('the newest file', () => {
  const list = JSON.parse(readFileSync(new URL('./fixtures/app-channel.json', import.meta.url), 'utf8')) as { channel: string; keys: string[]; cases: { what: string; file: string }[] };
  const known = () => ({ keys: app.keysOf(list.keys.join(' ')), kept: () => row() && JSON.parse(row()!) as { key: string; serial: number } });
  let economy: typeof import('../server/economy');
  const row = () => economy.pluck(`SELECT v FROM instagib_meta WHERE k = 'app_channel'`).get() as string | undefined;
  const write = (v: string) => economy.q(`INSERT INTO instagib_meta (k, v) VALUES ('app_channel', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v`).run(v);
  before(async () => { economy = await import('../server/economy'); });

  test('a later key is kept although it signs the same words', () => {
    economy.q(`DELETE FROM instagib_meta WHERE k = 'app_channel'`).run();
    const { keys, kept } = known();
    const of = (what: string) => app.readChannel(Buffer.from(list.cases.find((c) => c.what === what)!.file), from, keys, list.channel);
    const [early, late] = [of('signed by the chip'), of('signed by the spare')].sort((a, b) => keys.findIndex((k) => k.id === a.key) - keys.findIndex((k) => k.id === b.key));
    assert.equal(early.digest, late.digest);
    const seen = app.memory();
    for (const channel of [early, late]) {
      seen.inOrder(channel, keys);
      seen.save();
      assert.equal(kept()?.key, channel.key);
    }
    // After a new start too, and by a list that has lost the last key nothing is offered.
    assert.throws(() => app.memory().inOrder(early, keys), /followed by another/);
    assert.throws(() => app.memory().inOrder(early, keys.slice(0, 1)), /lacks the key/);
  });

  test('what the database does not take counts all the same, and is kept later', () => {
    const keys = app.keysOf(KEYS);
    const of = (serial: number) => app.readChannel(first.seal(release(serial)), from, keys);
    economy.q(`DELETE FROM instagib_meta WHERE k = 'app_channel'`).run();
    const seen = app.memory();
    seen.inOrder(of(1), keys);
    seen.save();
    economy.q(`CREATE TRIGGER app_full BEFORE UPDATE ON instagib_meta BEGIN SELECT RAISE(ABORT, 'full'); END`).run();
    seen.inOrder(of(2), keys);
    assert.throws(() => seen.save(), /full/);
    assert.throws(() => seen.inOrder(of(1), keys), /older/);
    economy.q('DROP TRIGGER app_full').run();
    seen.inOrder(of(2), keys);
    seen.save();
    assert.equal((JSON.parse(row()!) as { serial: number }).serial, 2);
  });

  test('a note nobody can read is no first start', () => {
    const keys = app.keysOf(KEYS);
    const say = console.error;
    console.error = () => {};
    try {
      for (const odd of ['{', '{}', 'null', '{"key":"a","serial":"2","digest":"b"}']) {
        write(odd);
        const seen = app.memory();
        assert.equal(seen.ever(), true);
        assert.throws(() => seen.inOrder(app.readChannel(first.seal(release(1)), from, keys), keys), /nobody can say/);
        seen.save();
        assert.equal(row(), odd);
      }
    } finally {
      console.error = say;
    }
  });
});

test('an address is written the way HTML wants it', async () => {
  const { downloadPage } = await import('../server/pages/download');
  const { release: out } = app.readChannel(first.seal(release(1)), new URL('https://dl.example/builds&amp;apps/channel.json'), app.keysOf(KEYS));
  const { body } = downloadPage({ release: out, ever: true, keep: 1 }, { system: null, sure: false }, false);
  assert.equal(body.match(/href="https:\/\/dl\.example\/builds&amp;amp;apps\//g)?.length, 3);
  assert.doesNotMatch(body, /builds&amp;apps/);
});

test('which system it is, and whether the program runs there', () => {
  const agents = {
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    windows32: 'Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0',
    mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
    linuxArm: 'Mozilla/5.0 (X11; Linux aarch64; rv:130.0) Gecko/20100101 Firefox/130.0',
    bsd: 'Mozilla/5.0 (X11; FreeBSD amd64; rv:130.0) Gecko/20100101 Firefox/130.0',
    chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36',
    android: 'Mozilla/5.0 (Linux; Android 15) Mobile',
  };
  const all: [Visitor, string | null, boolean][] = [
    [{ agent: agents.windows }, 'windows-x64', true],
    [{ platform: 'Windows', agent: agents.windows }, 'windows-x64', false], // one with an ARM chip writes the same
    [{ platform: 'Windows', chip: 'x86', bits: '64', agent: agents.windows }, 'windows-x64', true],
    [{ platform: 'Windows', chip: 'arm', bits: '64', agent: agents.windows }, null, false],
    [{ platform: 'Windows', chip: 'x86', bits: '32', agent: agents.windows32 }, null, false],
    [{ agent: agents.windows32 }, null, false],
    [{ agent: agents.mac }, 'macos-arm64', false],
    [{ platform: 'macOS', chip: 'arm', bits: '64', agent: agents.mac }, 'macos-arm64', true],
    [{ platform: 'macOS', chip: 'x86', bits: '64', agent: agents.mac }, null, false],
    [{ agent: agents.mac, fingers: 5 }, null, false], // an iPad
    [{ agent: agents.linux }, 'linux-x64', true],
    [{ platform: 'Linux', agent: agents.linux }, 'linux-x64', false],
    [{ platform: 'Linux', chip: 'arm', agent: agents.linux }, null, false],
    [{ agent: agents.linuxArm }, null, false],
    [{ agent: agents.bsd }, null, false],
    [{ platform: 'Chrome OS', agent: agents.chromebook }, null, false],
    [{ agent: agents.android }, null, false],
    [{ platform: 'Linux', mobile: true, agent: agents.linux }, null, false],
    [{}, null, false],
  ];
  for (const [who, system, sure] of all) assert.deepEqual(systemOf(who), { system, sure }, JSON.stringify(who));
});

test('sizes as people read them', () => {
  assert.deepEqual([21 * MB, 9.44 * MB, 10].map(megabytes), ['21 MB', '9.4 MB', '0.1 MB']);
});
