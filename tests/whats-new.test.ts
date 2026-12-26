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
import { newsPage, WHATS_NEW } from '../src/game/whats-new';

const { now, since, before } = newsPage(true);
const big = WHATS_NEW.find((v) => v.id === '2.0')!; // the one that speaks of the games hall
const [newest, ...older] = WHATS_NEW;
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

test('every entry is newer than the one below it', () => {
  const after = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0;
  for (const [i, v] of older.entries()) assert.ok(v.date <= WHATS_NEW[i].date && after(WHATS_NEW[i].id, v.id), v.id);
  for (const v of WHATS_NEW) assert.ok(/^\d{4}-\d\d-\d\d$/.test(v.date) && v.title && (v.added ?? v.changed ?? v.fixed)?.length, v.id);
});

test('the page and the dot are for the last update with pictures, a patch after it is only a line', () => {
  assert.equal(now.id, VERSION);
  for (const v of since) assert.ok(v.id.startsWith(`${VERSION}.`) && !v.tiles, v.id);
  for (const v of before) assert.ok(!v.id.startsWith(`${VERSION}.`), v.id);
  assert.deepEqual([...since, now, ...before].map((v) => v.id), WHATS_NEW.map((v) => v.id), 'each once, newest first');
});

test('tiles have a picture of the size they say and three to six words', () => {
  assert.ok(now.tiles);
  for (const t of WHATS_NEW.flatMap((v) => v.tiles ?? [])) {
    assert.deepEqual(sizeOf(t.pic.src), [t.pic.width, t.pic.height], t.name);
    const words = t.line.split(' ').length;
    assert.ok(words >= 3 && words <= 6, `${t.name}: ${words}`);
    assert.ok(t.pic.alt.length > 10, t.name);
  }
  // Three: one big and two beside it. Else five columns, the first is 2 x 2: mail.css lets the last one fill one or two free places.
  for (const { tiles } of [now, newsPage(false).now]) assert.ok(tiles!.length === 3 || (tiles!.length > 6 && [0, 1, 2].includes(tiles!.length % 5)), `${tiles!.length} tiles leave a hole`);
});

test('while the games hall is closed nothing speaks of it or of case battles', () => {
  const closed = newsPage(false);
  const quiet = [closed.now, ...closed.before].find((v) => v.id === big.id)!;
  assert.match(JSON.stringify(big), /games hall/i);
  assert.doesNotMatch(JSON.stringify(closed), /games hall|battle/i);
  assert.deepEqual([big.tiles!.length - quiet.tiles!.length, big.added!.length - quiet.added!.length], [2, 2]);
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
  assert.deepEqual([count('title'), count('summary'), count('added'), count('fixed'), count('adjusted')], [1, newest.summary ? 1 : 0, newest.added?.length ?? 0, newest.fixed?.length ?? 0, newest.changed?.length ?? 0]);
});
