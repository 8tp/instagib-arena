// Every sound the game can ask for is on disk, and nothing else is shipped. The clips
// are not in the repository (docs/audio.md), so without them there is nothing to check.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { ANNOUNCER_CLIPS } from '../src/game/announcer/clips';
import { ANNOUNCER_PACKS } from '../src/game/announcer/packs';
import { CARS } from '../src/game/hub/cars';
import { CAR_CUES, carNo, CASE_CUES, NearestBattles } from '../src/game/sfx/case-at';
import { SAMPLES, SAMPLE_NAMES, sampleOf, type SampleName } from '../src/game/sfx/samples';
import { SONGS, TUNES } from '../src/music/songs';
import { UI_SAMPLES, UI_SOUND_NAMES, isGestureUiSound } from '../src/game/sfx/ui-sounds';

const dir = (p: string) => new URL(`../sounds/${p}`, import.meta.url);
const clips = { skip: existsSync(dir('sfx')) ? false : 'no recorded clips here' };

test('effects: one file per variant, no strays', clips, () => {
  const files = (names: SampleName[]) => names.flatMap((n) => Array.from({ length: SAMPLES[n].n }, (_, i) => `${n}_${i + 1}.mp3`)).sort();
  assert.deepEqual(readdirSync(dir('sfx')).sort(), files(SAMPLE_NAMES.filter((n) => !sampleOf(n).from)));
  for (const f of files(SAMPLE_NAMES.filter((n) => sampleOf(n).from))) assert.ok(existsSync(dir(`corner/${f}`)), f);
});

test('every voice pack can say every line', clips, () => {
  for (const { id } of ANNOUNCER_PACKS) {
    const man = JSON.parse(readFileSync(dir(`voice/${id}/pack.json`), 'utf8')) as { clips: Record<string, number[][]> };
    const files: string[] = [];
    for (const clip of ANNOUNCER_CLIPS) {
      assert.ok(man.clips[clip]?.length, `${id} has no ${clip}`);
      man.clips[clip].forEach((_, i) => files.push(`${clip}_${i + 1}.mp3`));
    }
    assert.deepEqual(readdirSync(dir(`voice/${id}`)).filter((f) => f !== 'pack.json').sort(), files.sort(), id);
  }
});

test('menu cues: recorded ones are listed, climb where they should, and stay in range', () => {
  for (const cue of Object.keys(UI_SAMPLES)) assert.ok((UI_SOUND_NAMES as readonly string[]).includes(cue), cue);
  const { coinIn, coinOut, reveal } = UI_SAMPLES;
  const run = Array.from({ length: 13 }, (_, i) => i);
  assert.ok(run.slice(1).every((i) => coinIn!.st!(i) > coinIn!.st!(i - 1)), 'coins in climb');
  assert.ok(run.slice(1).every((i) => coinOut!.st!(i) < coinOut!.st!(i - 1)), 'coins out fall');
  assert.equal(coinIn!.st!(500), coinIn!.st!(12), 'a long run stops climbing');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((t) => reveal!.which!(t)), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(reveal!.which!(99), SAMPLES.reveal.n);
  assert.ok([1, 2, 3, 4, 5, 6].every((t) => reveal!.vol!(t) > reveal!.vol!(t - 1)), 'each tier is louder');
  // The vote borrows files; your own head is louder and higher than the others'.
  const { headLand, mapWins, matchOn } = UI_SAMPLES;
  assert.ok(headLand!.vol!(1) > headLand!.vol!(0) && headLand!.st!(1) > headLand!.st!(0));
  assert.deepEqual([headLand!.file, mapWins!.file, matchOn!.file], ['pip', 'pip-full', 'equip-gun']);
  // Sounds that come from timers must never wake the audio by themselves.
  for (const cue of ['coinIn', 'reveal', 'levelUp', 'slabHover', 'menuWhoosh', 'headLand', 'mapWins', 'matchOn'] as const) assert.equal(isGestureUiSound(cue), false, cue);
});

// A match only loads its own sets: anything else would be a stand-in the first time it is heard.
test('what plays by name in a match is loaded before it is needed', () => {
  const src = new URL('../src/', import.meta.url);
  const names = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .flatMap((f) => [...readFileSync(new URL(f, src), 'utf8').matchAll(/\baudio\.(?:ui|world|loop)\('([\w-]+)'/g)].map((m) => m[1]));
  assert.ok(names.includes('achievement'));
  for (const n of new Set(names)) assert.ok(['match', 'feat', 'hill', 'water'].includes(SAMPLES[n as keyof typeof SAMPLES].set), n);
});

test('every song and tune is there, and no other', { skip: existsSync(dir('music')) ? false : 'no music here' }, () => {
  assert.deepEqual(readdirSync(dir('music')).sort(), [...SONGS, ...TUNES].map((s) => `${s.id}.mp3`).sort());
});

test('credits ship with the sounds', clips, () => assert.ok(existsSync(dir('CREDITS.txt'))));

test('no recorded clip is in the repository', { skip: existsSync(new URL('../.git', import.meta.url)) ? false : 'not a git checkout' }, () => {
  const tracked = execFileSync('git', ['ls-files', 'sounds', 'public/sounds'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  // (The old voices there have open licences: NOTICE.)
  assert.deepEqual(tracked.split('\n').filter((f) => f && !/^public\/sounds\/instagib\/[^/]+$/.test(f)), []);
});

test('case battles of others: gone at 25 m, the tier picks the file, and only the three nearest are heard', () => {
  for (const { file } of Object.values(CASE_CUES)) assert.equal(sampleOf(file).space.max, 25, file);
  assert.deepEqual([0, 6, 7].map((t) => CASE_CUES.reveal.which!(t)), [1, 7, 8]);
  // Six motors, one for each car there is.
  assert.deepEqual(['car.hatchback', 'car.pickup', 'car.muscle', 'car.sports', 'car.super', 'car.monster'].map((id) => CARS.some((c) => c.id === id) && CAR_CUES.carIn.which!(carNo(id))), [1, 2, 3, 4, 5, 6]);
  for (const n of ['car-in', 'car-off', 'car-honk'] as const) assert.equal(SAMPLES[n].n, 6, n);
  const few = new NearestBattles();
  assert.deepEqual([[0, 20], [10, 8], [20, 12]].map(([x, far]) => few.near(x, 0, far, 0)), [true, true, true]);
  assert.equal(few.near(30, 0, 22, 1), false, 'a fourth, further away');
  assert.equal(few.near(40, 0, 5, 1), true, 'a fourth, nearer: in the place of the furthest');
  assert.equal(few.near(0, 0, 20, 2), false, '… which is not heard any more');
  assert.equal(few.near(10.7, 0, 8, 2), true, 'its second case is no battle of its own');
  assert.equal(few.near(0, 0, 20, 8.5), true, 'one is over: there is room again');
});
