// The one list of what changed: the page in the game, /changelog and the notes for
// Wavedash are made from it, so it has to be right by itself.
//   node --import tsx --test tests/whats-new.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { LETTER_PICS } from '../src/game/letters';
import { VERSION } from '../src/game/version';
import { WHATS_NEW, whatsNew } from '../src/game/whats-new';

const [now, ...before] = WHATS_NEW;
const lines = WHATS_NEW.flatMap((v) => [...(v.added ?? []), ...(v.changed ?? []), ...(v.fixed ?? [])]);

// Width and height out of a .webp file.
function sizeOf(src: string): [number, number] {
  const b = readFileSync(`public${src}`);
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  const n = b.readUInt32LE(21);
  return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1];
}

test('the newest entry is this version, and every one is older than the one above it', () => {
  assert.equal(now.id, VERSION);
  for (const [i, v] of before.entries()) assert.ok(v.date < WHATS_NEW[i].date && Number(v.id) < Number(WHATS_NEW[i].id), v.id);
  for (const v of WHATS_NEW) assert.ok(/^\d{4}-\d\d-\d\d$/.test(v.date) && v.title && v.added?.length, v.id);
});

test('tiles have a picture of the size they say and three to six words', () => {
  assert.ok(now.tiles && now.tiles.length > 8);
  for (const t of now.tiles) {
    assert.deepEqual(sizeOf(t.pic.src), [t.pic.width, t.pic.height], t.name);
    const words = t.line.split(' ').length;
    assert.ok(words >= 3 && words <= 6, `${t.name}: ${words}`);
    assert.ok(t.pic.alt.length > 10, t.name);
  }
  // Five columns, the first is 2 x 2: mail.css lets the last one fill one or two free places.
  for (const { tiles } of [now, whatsNew(false)[0]]) assert.ok([0, 1, 2].includes(tiles!.length % 5), `${tiles!.length} tiles leave a hole`);
});

test('while the games hall is closed nothing speaks of it or of case battles', () => {
  const closed = whatsNew(false);
  assert.equal(whatsNew(true), WHATS_NEW);
  assert.match(JSON.stringify(now), /games hall/i);
  assert.doesNotMatch(JSON.stringify(closed), /games hall|battle/i);
  assert.deepEqual([now.tiles!.length - closed[0].tiles!.length, now.added!.length - closed[0].added!.length], [2, 2]);
  const pages = `const { SITE, wordsOf } = await import('./server/seo-pages.ts'); console.log(JSON.stringify(SITE.filter((p) => /games hall|case battle/i.test(wordsOf(p) ?? '')))); process.exit(0)`;
  const dir = mkdtempSync(join(tmpdir(), 'instagib-news-'));
  const speak = (CASINO: string) => JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', pages], { env: { ...process.env, DATA_DIR: dir, CASINO }, encoding: 'utf8' }).trim().split('\n').at(-1)!) as string[];
  try {
    assert.deepEqual(speak('all'), ['/faq', '/drive-in', '/changelog', '/privacy', '/terms']);
    assert.deepEqual(speak('off'), ['/privacy', '/terms']); // they say what holds whenever it is open
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('every picture a letter can have is there', () => {
  for (const [name, src] of Object.values(LETTER_PICS)) assert.ok(readFileSync(`public${src}`).length > 100, name);
});

test('words for players: short lines, no sentence joined by a dash, nothing twice', () => {
  for (const l of lines) assert.ok(l.length <= 110 && !/[–—]| - |credits/i.test(l) && !l.endsWith('.'), l);
  assert.equal(new Set(lines).size, lines.length);
});

test('the notes for Wavedash say the same', () => {
  const out = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/wavedash-notes.ts', 'build_1'], { encoding: 'utf8' });
  assert.match(out, /^wavedash publish build_1 /);
  const count = (flag: string) => out.split(`--${flag} "`).length - 1;
  assert.deepEqual([count('title'), count('summary'), count('added'), count('fixed'), count('adjusted')], [1, 1, now.added!.length, now.fixed!.length, now.changed!.length]);
});
