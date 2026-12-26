// What the machines sound like: every moment is known, nothing lies, and every file is there.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { GAMES, type GameId } from '../src/game/casino/rules';
import { HALL, hallFrom, winFrom } from '../src/game/hub/corner-ears';
import { battleHits, CORNER_FILES, knows, momentOf, mood, note, setsOf, type CornerFile, type Mood } from '../src/game/hub/corner-sounds';

const files = (m: Mood, name: string, d?: number) => (momentOf(m, name, d).hits ?? []).map((h) => h.file);
const dir = new URL('../sounds/corner/', import.meta.url);

test('one file per take, no strays', { skip: existsSync(dir) ? false : 'no recorded clips here' }, () => {
  const want = (Object.keys(CORNER_FILES) as CornerFile[]).filter((f) => CORNER_FILES[f][0] !== 'coins').flatMap((f) => Array.from({ length: CORNER_FILES[f][1] }, (_, i) => `${f}_${i + 1}.mp3`));
  assert.deepEqual(readdirSync(dir).filter((f) => f !== 'music').sort(), want.sort());
  assert.deepEqual(readdirSync(new URL('music/', dir)).sort(), ['film-monster.mp3', 'film-western.mp3', 'jackpot-band.mp3', 'night-shift.mp3']);
});

// The windows say what happens with cue('name'): each has a sound, or none on purpose.
test('every cue of the windows is known', () => {
  const src = new URL('../src/screens/casino/', import.meta.url);
  const said = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))
    .flatMap((f) => [...readFileSync(new URL(f, src), 'utf8').matchAll(/\bcue\(([^;]*?)\)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z-]+)'/g)].map((n) => n[1])));
  assert.ok(said.includes('stop') && said.includes('leader') && said.length > 40);
  assert.deepEqual([...new Set(said)].filter((name) => !GAMES.some((game) => knows(game, name))), []);
});

test('nothing rises while one waits, and only a win sounds like one', () => {
  for (const game of GAMES) {
    for (const name of ['roll', 'drumroll', 'nothing']) assert.deepEqual(momentOf(mood(game), name), { hits: [] }, `${game} ${name}`);
    for (const name of ['back', 'same', 'land', 'over', 'boom', 'stop', 'clap', 'reel-lands', 'show-small', 'nothing']) assert.ok(!files(mood(game), name).some((f) => /^(win|big)-|bell/.test(f)), `${game} ${name}`);
  }
  // A reel stops the same way every time, whatever stands on the others.
  for (const [game, reels] of [['popcorn', 3], ['double', 5], ['overcharge', 3]] as const) {
    const stops = Array.from({ length: reels }, (_, i) => momentOf(mood(game), 'stop', i));
    assert.ok(stops.every((s) => s.hits!.length === 1 && s.hits![0].st === undefined && s.hits![0].db === undefined));
    assert.deepEqual(stops.map((s) => s.reels), [...Array<undefined>(reels - 1).fill(undefined), 'stand']);
  }
});

test('each step of a win has the one before in it', () => {
  for (const game of GAMES) {
    const [win, good, big] = [1, 2, 3].map((d) => momentOf(mood(game), 'win', d));
    assert.deepEqual([win.hits!.length, good.hits!.length, big.hits!.length], [1, 1, 2], game);
    assert.equal(big.hits![1].file, good.hits![0].file);
    assert.ok(!win.room && good.room![0] > big.room![0]);
  }
});

test('all notes are the hall\'s five', () => {
  assert.deepEqual([-6, -5, -1, 0, 1, 2, 3, 4, 5, 9].map(note), [-15, -12, -3, 0, 2, 5, 7, 9, 12, 21]);
  const st = (d: number) => momentOf(mood('drop'), 'ping', d).hits![0].st!;
  const row = Array.from({ length: 33 }, (_, i) => st(i - 16));
  assert.ok(row.every((s, i) => !i || s >= row[i - 1]) && st(1) > st(0) && st(0) > st(-1), 'left is low, right is high');
  assert.ok(row.at(-1)! <= 17 && row[0] >= -17);
  const found = Array.from({ length: 24 }, (_, i) => momentOf(mood('mines'), 'found', i + 1).hits![0].st!);
  assert.ok(found.slice(1, 12).every((s, i) => s > found[i]) && found[23] === found[11]);
});

test('The Late Show: a roll in the show has no lever, and the film goes on until the end', () => {
  const m = mood('double');
  assert.deepEqual(files(m, 'run'), ['double-start']);
  assert.equal(momentOf(m, 'film-western').film, 'western');
  assert.deepEqual(momentOf(m, 'run'), { reels: 'run', hits: [] });
  assert.deepEqual(files(m, 'tick', 0.5), ['bet-step'], 'rolls are added');
  assert.equal(momentOf(m, 'iris').film, null);
  assert.deepEqual(files(m, 'tick', 0.5), ['coin-in'], 'the total counts');
  assert.deepEqual(files(m, 'final'), ['big-end']);
  assert.deepEqual(files(m, 'tick', 0.5), ['bet-step']);
  momentOf(m, 'sign-back');
  assert.deepEqual([files(m, 'tick', 0.5), files(m, 'run')], [[], ['double-start']], 'a win has its coins in it');
  // The jackpot: it gets still, three counts, and then.
  assert.equal(momentOf(m, 'whoosh').pot, undefined, 'a big win is none');
  assert.ok(momentOf(m, 'dark').hush);
  assert.ok(momentOf(m, 'whoosh').pot && momentOf(m, 'final').paid && !m.pot);
});

test('a machine asks for its own files only', () => {
  const all = new Set(Object.values(CORNER_FILES).map(([set]) => set));
  for (const game of GAMES) {
    const sets = setsOf(game);
    assert.ok(sets.every((s) => all.has(s)), game);
    assert.ok(!GAMES.some((o: GameId) => o !== game && (sets.includes(o) || sets.includes(`win-${o}`))), game);
    // Whatever it may play is in them.
    for (const name of ['press', 'bet', 'bet-step', 'limit', 'win', 'final', 'run', 'stop', 'special', 'clap', 'reel', 'leader', 'slam', 'step', 'times', 'more', 'ping', 'land', 'deal', 'card', 'hold', 'strip', 'dig', 'pop']) {
      for (const f of files(mood(game), name, 2)) assert.ok(sets.includes(CORNER_FILES[f][0]), `${game} ${name} ${f}`);
    }
  }
  assert.deepEqual([battleHits('count', 3)[0].take, battleHits('count', -3)[0].take], [1, 2]);
  assert.ok((['land', 'count', 'sweep', 'equal'] as const).every((c) => CORNER_FILES[battleHits(c)[0].file][0] === 'battle'));
});

test('the hall: from the lot only its bass, and never two songs at once', () => {
  const hall = { room: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 5, z: 10 } }, shutters: [{ min: { x: 5, y: 0, z: 10 }, max: { x: 9, y: 3, z: 10.2 } }] };
  const at = (x: number, z: number, seated = false) => hallFrom({ x, y: 1.6, z }, hall, seated);
  for (let off = 0; off < 20; off += 0.25) for (const h of [at(7, 10 + off), at(-off, 5)]) assert.ok(h.gain === 0 || h.songs === 0, `${off} m`);
  assert.deepEqual(at(7, 10 + HALL.far + 1), { gain: 0, hz: HALL.wallHz, songs: 1 });
  assert.ok(Math.abs(at(-6, 5).hz - HALL.wallHz) < 1e-9 && at(7, 10.5).hz > 4_000);
  assert.ok(at(7, 5, true).gain > at(7, 5).gain && at(7, 5).hz === 20_000);
  // Others' wins: a small one near by, a big one in the whole hall, a jackpot everywhere.
  const ear = { pos: { x: 0, y: 1.6, z: 0 }, yaw: 0 };
  const seat = (x: number, z: number) => ({ x, y: 0, z });
  assert.ok(winFrom(ear, seat(3, 0), 'win', true).pan > 0.5 && winFrom(ear, seat(-3, 0), 'win', true).pan < -0.5, 'looking along -z, +x is on the right');
  assert.equal(winFrom(ear, seat(9, 0), 'win', true).gain, 0);
  assert.ok(winFrom(ear, seat(9, 0), 'good', true).gain > 0);
  assert.deepEqual([winFrom(ear, seat(9, 0), 'big', false).gain, winFrom(ear, seat(90, 0), 'jackpot', false).gain], [0, 1]);
});
