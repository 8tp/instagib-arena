// The production build fetches the recorded clips as one packed file: only with
// the right token and checksum, and never at the price of the build.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const box = mkdtempSync(join(tmpdir(), 'instagib-sounds-'));
const script = new URL('../scripts/sounds.mjs', import.meta.url).pathname;
const run = (args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; said: string }>((done) => {
    const { SOUNDS_FROM: _a, SOUNDS_KEY: _b, SOUNDS_SHA256: _c, ...rest } = process.env;
    execFile(process.execPath, [script, ...args], { env: { ...rest, ...env } }, (e, out, err) => done({ code: e ? Number(e.code) : 0, said: out + err }));
  });
const put = (path: string, text: string) => {
  mkdirSync(join(box, path, '..'), { recursive: true });
  writeFileSync(join(box, path), text);
};
let packed: Buffer;
let sum = '';
let address = '';
const server = createServer((q, r) => {
  if (q.headers.authorization !== 'Bearer open') { r.writeHead(403).end(); return; }
  r.end(packed);
});
before(async () => {
  put('mine/CREDITS.txt', 'credits');
  put('mine/sfx/potg_1.mp3', 'a sound '.repeat(200));
  put('mine/voice/arena/first-blood_1.mp3', 'first blood');
  put('mine/corner/clap_1.mp3', 'clap');
  put('mine/corner/music/night-shift.mp3', 'a song');
  put('mine/voice/arena/pack.json', '{}');
  put('mine/trailer.mp4', 'the trailer');
  put('mine/notes.md', 'not a clip');
  const { said } = await run(['--pack', join(box, 'clips.tar.gz')], { SOUNDS_DIR: join(box, 'mine') });
  sum = /SOUNDS_SHA256=(\w{64})/.exec(said)![1];
  packed = readFileSync(join(box, 'clips.tar.gz'));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  address = `http://127.0.0.1:${(server.address() as { port: number }).port}/clips.tar.gz`;
});
after(() => { server.close(); rmSync(box, { recursive: true, force: true }); });

const inside = (dir: string) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort() : []);

test('the packed file arrives whole, clips, credits and trailer only', async () => {
  const to = join(box, 'to');
  const { code, said } = await run(['--if-set'], { SOUNDS_DIR: to, SOUNDS_FROM: address, SOUNDS_KEY: 'open', SOUNDS_SHA256: sum });
  assert.equal(code, 0, said);
  assert.deepEqual(inside(to), ['CREDITS.txt', 'clap_1.mp3', 'first-blood_1.mp3', 'night-shift.mp3', 'pack.json', 'potg_1.mp3', 'trailer.mp4']);
  assert.equal(readFileSync(join(to, 'sfx/potg_1.mp3'), 'utf8'), 'a sound '.repeat(200));
});

test('wrong token, wrong or no checksum, nobody there: the build goes on, the old clips stay, the address is not told', async () => {
  const to = join(box, 'kept');
  put('kept/sfx/hill_1.mp3', 'old');
  const good = { SOUNDS_DIR: to, SOUNDS_FROM: address, SOUNDS_KEY: 'open', SOUNDS_SHA256: sum };
  const cases = [{ SOUNDS_KEY: 'shut' }, { SOUNDS_SHA256: '0'.repeat(64) }, { SOUNDS_SHA256: '' }, { SOUNDS_FROM: 'http://127.0.0.1:1/clips.tar.gz' }];
  for (const wrong of cases) {
    const { code, said } = await run(['--if-set'], { ...good, ...wrong });
    assert.equal(code, 0);
    assert.match(said, /not copied/);
    assert.ok(!said.includes('127.0.0.1') && !said.includes('open'), said);
    assert.deepEqual(inside(to), ['hill_1.mp3']);
  }
});

test('nothing set: nothing said, nothing done', async () => {
  const { code, said } = await run(['--if-set'], { SOUNDS_DIR: join(box, 'none') });
  assert.deepEqual([code, said, inside(join(box, 'none'))], [0, '', []]);
});
