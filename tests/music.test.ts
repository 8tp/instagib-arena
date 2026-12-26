import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { mergeKeybinds, DEFAULT_KEYBINDS } from '../src/game/constants';
import { CROSS_S, Player, turnOf, type Deck, type Desk } from '../src/music/player';
import { Rotation } from '../src/music/rotation';
import type { MusicNow } from '../src/music/signals';
import { SONGS, TUNES, type Song } from '../src/music/songs';
import { Tunes, type TuneDesk } from '../src/music/tunes';
import { tuneFor } from '../src/music/verdict';
import { cleanMusic, decodeSettings, DEFAULT_SETTINGS, encodeSettings } from '../src/settings/codec';
import { loadSettings } from '../src/settings/stored';

/** Numbers that look random and are the same every time. */
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const song = (id: string): Song => SONGS.find((s) => s.id === id)!;
const inMatch = (id: string) => song(id).for === 'match';
const tick = (ms: number) => { for (let t = 0; t < ms; t += 50) mock.timers.tick(50); };

// ── A desk without sound ─────────────────────────────────────────────────────
type Fake = Deck & { id: string; plays: boolean; goal: number; took: number; clock: number };
const LONG = 120;
function desk(refuses: () => boolean = () => false, awake = true) {
  const loads: string[] = [];
  const log: string[] = [];
  let up = awake;
  const deck = (): Fake => ({
    id: '', plays: false, goal: 0, took: 0, clock: 0,
    on: { time() {}, end() {}, fail() {} },
    load(url, at) { this.id = /music\/(.*)\.mp3/.exec(url)![1]; this.clock = at; this.plays = false; this.goal = 0; loads.push(this.id); },
    play() {
      if (refuses()) return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
      this.plays = true;
      return Promise.resolve();
    },
    pause() { this.plays = false; },
    drop() { this.plays = false; this.id = ''; },
    fade(to, s) { this.goal = to; this.took = s; if (this.id) log.push(`${to ? '+' : '-'}${this.id} ${s}`); },
    get at() { return this.clock; },
    get long() { return this.id ? LONG : Infinity; },
  });
  const decks = [deck(), deck()] as [Fake, Fake];
  let level = 0;
  const it: Desk = { decks, press() { up = true; }, awake: () => up, level: (v) => { level = v; }, room() {} };
  const timer = setInterval(() => {
    for (const d of decks) {
      if (!d.plays) continue;
      d.clock += 0.05;
      if (d.clock >= LONG) { d.plays = false; d.on.end(); } else if (Math.round(d.clock * 20) % 5 === 0) d.on.time();
    }
  }, 50);
  return { it, decks, loads, log, on: () => decks.filter((d) => d.plays && d.goal === 1).map((d) => d.id), level: () => level, stop: () => clearInterval(timer) };
}
const NOW: MusicNow = { mode: 'all', volume: 0.35, tunes: 0.7, shuffle: true, key: '', place: 'menu', map: 'reactor', quiet: 1, asks: false };

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
});

// ── Which song is next ───────────────────────────────────────────────────────
test('all of them are heard, and two takes of a piece are never within four songs', () => {
  for (let seed = 1; seed <= 200; seed++) {
    for (const ok of [inMatch, () => true]) {
      const r = new Rotation(SONGS, true, [], dice(seed));
      const heard = Array.from({ length: 60 }, () => r.next(ok)!);
      heard.forEach((id, i) => {
        const before = heard.slice(Math.max(0, i - 4), i).map((x) => song(x).piece);
        assert.ok(!before.includes(song(id).piece), `${heard.slice(Math.max(0, i - 4), i + 1)}`);
      });
      if (ok === inMatch) assert.equal(new Set(heard.slice(0, 10)).size, 10, 'every song once before any comes back');
      else assert.equal(new Set(heard.slice(0, 16)).size, 12);
    }
  }
});

test('also from the menu into matches and back, and into the next visit', () => {
  const menu: number[] = [];
  for (let seed = 1; seed <= 100; seed++) {
    const random = dice(seed);
    let r = new Rotation(SONGS, true, [], random);
    const heard: string[] = [];
    const again = new Set<number>(); // the menu song, going on where it was
    for (let match = 0; match < 12; match++) {
      const own = r.own(() => true, random() < 0.5);
      if (own && r.recent.includes(own)) again.add(heard.length);
      if (own) r.go(own);
      heard.push(own ?? r.next(() => true)!);
      for (let k = 0; k <= random() * 5; k++) heard.push(r.next(inMatch)!);
      if (match === 6) r = new Rotation(SONGS, true, r.recent, random);
    }
    heard.forEach((id, i) => assert.ok(again.has(i) || !heard.slice(Math.max(0, i - 4), i).some((x) => song(x).piece === song(id).piece), heard.join()));
    menu.push(new Set(heard.filter((id) => !inMatch(id))).size);
  }
  assert.ok(menu.every((n) => n === 2), 'both takes of the menu song');
});

test('without shuffle they come in order; previous goes back the way it came', () => {
  const r = new Rotation(SONGS, false, []);
  const order = SONGS.map((s) => s.id);
  assert.deepEqual(order.map(() => r.next(() => true)), order);
  assert.equal(r.next(() => true), order[0]);
  assert.equal(r.prev(() => true), order.at(-1));
  assert.equal(r.prev(() => true), order.at(-2));
  assert.equal(r.peek(() => true), order.at(-1));
  assert.equal(r.next(() => true), order.at(-1));
});

// ── The player, on a fake clock ──────────────────────────────────────────────
test('one song changes over into the next on a bar line, and only two are ever there', () => {
  const d = desk();
  const p = new Player(d.it, () => ({ ...NOW, place: 'match' }), { recent: [], random: dice(4) });
  const first = d.on()[0];
  const turn = turnOf(LONG, song(first).bpm);
  const bar = 240 / song(first).bpm;
  assert.ok(Math.abs(turn / bar - Math.round(turn / bar)) < 1e-6 && LONG - turn >= CROSS_S && LONG - turn < CROSS_S + bar);

  tick((turn - 21) * 1000);
  assert.equal(d.loads.length, 1, 'the next one is not fetched yet');
  tick(2000);
  assert.equal(d.loads.length, 2, 'now it is');
  tick(18_500);
  assert.deepEqual(d.on(), [first], 'still the first');
  tick(1000);
  const [second] = d.on();
  assert.equal(second, d.loads[1]);
  assert.ok(d.log.includes(`-${first} ${CROSS_S}`) && d.log.includes(`+${second} ${CROSS_S}`), d.log.join());
  assert.equal(d.decks.filter((x) => x.plays).length, 2, 'both, while they change over');
  tick(CROSS_S * 1000);
  assert.deepEqual(d.decks.filter((x) => x.plays).map((x) => x.id), [second]);
  assert.equal(p.playing?.id, second);
  d.stop();
});

test('skipping takes a second; a third song waits until the first is gone', () => {
  const d = desk();
  const p = new Player(d.it, () => ({ ...NOW, place: 'match' }), { recent: [], random: dice(9) });
  const first = d.on()[0];
  p.skip();
  const second = d.on()[0];
  assert.notEqual(second, first);
  assert.ok(d.log.includes(`-${first} 1`) && d.log.includes(`+${second} 1`));
  p.skip();
  assert.deepEqual(d.on(), [second], 'not at once');
  tick(100);
  const third = d.on()[0];
  assert.ok(third !== second && third !== first);
  tick(1500);
  assert.deepEqual(d.decks.filter((x) => x.plays).map((x) => x.id), [third]);
  p.back();
  tick(1500);
  assert.deepEqual(d.on(), [second]);
  d.stop();
});

test('into a match and back it fades; a quick trip finds the menu song where it was', () => {
  const now = { ...NOW };
  const d = desk();
  const p = new Player(d.it, () => now, { recent: [], random: dice(2) });
  const menu = d.on()[0];
  assert.equal(song(menu).for, 'menu');
  tick(30_000);
  now.place = null; p.update();
  assert.deepEqual(d.on(), []);
  assert.ok(d.log.includes(`-${menu} 1.4`));
  tick(5000);
  assert.ok(d.decks.every((x) => !x.plays), 'silence while the match loads');
  now.place = 'match'; p.update();
  assert.ok(inMatch(d.on()[0]));
  tick(10_000);
  now.place = 'menu'; p.update();
  tick(100);
  assert.deepEqual(d.on(), [menu]);
  assert.ok(Math.abs(d.decks.find((x) => x.goal)!.at - 30) < 0.5);
  d.stop();
});

test('the song goes before the winner is shown, waits for the tune, and the next one comes with the results', () => {
  const now: MusicNow = { ...NOW, place: 'match' };
  let tune = false;
  const d = desk();
  const p = new Player(d.it, () => now, { recent: [], random: dice(3) }, () => tune);
  const first = d.on()[0];
  tick(20_000);
  now.place = 'end'; p.update();
  tick(1500);
  assert.ok(d.decks.every((x) => !x.plays));
  tune = true; now.place = 'after'; p.update();
  tick(500);
  assert.deepEqual(d.on(), []);
  tune = false; p.update();
  tick(500);
  assert.ok(d.on().length === 1 && d.on()[0] !== first);
  d.stop();
});

test('at the default volume a match gets no more than was measured to leave steps audible', () => {
  const d = desk();
  new Player(d.it, () => ({ ...NOW, volume: DEFAULT_SETTINGS.musicVolume, place: 'match' }), { recent: [] });
  assert.ok(d.level() > 0 && d.level() <= 0.15 + 1e-9, String(d.level())); // docs/audio.md
  d.stop();
});

test('off, silent, or not in matches: nothing is fetched', () => {
  for (const patch of [{ mode: 'off' }, { volume: 0 }, { mode: 'menu', place: 'match' }, { place: 'match', map: 'backrooms' }, { place: null }] as Partial<MusicNow>[]) {
    const d = desk();
    const p = new Player(d.it, () => ({ ...NOW, ...patch }), { recent: [] });
    p.press();
    tick(5000);
    assert.deepEqual(d.loads, [], JSON.stringify(patch));
    d.stop();
  }
});

test('no song before the first press, and it says what a press will bring', () => {
  const d = desk(undefined, false);
  const p = new Player(d.it, () => NOW, { recent: [] });
  tick(3000);
  assert.deepEqual(d.loads, []);
  assert.ok(p.playing && !p.playing.on);
  const { id } = p.playing;
  p.press();
  assert.deepEqual(d.on(), [id]);
  d.stop();
});

test('a browser that refuses is asked again with the next press', async () => {
  let refuses = true;
  const d = desk(() => refuses);
  const p = new Player(d.it, () => NOW, { recent: [] });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(p.playing?.on, false);
  p.update();
  assert.equal(d.on().length, 0, 'it does not keep asking');
  refuses = false;
  p.press();
  await Promise.resolve();
  assert.equal(p.playing?.on, true);
  assert.equal(d.on().length, 1);
  d.stop();
});

test('a song that is not there is passed over, and with none there is silence', () => {
  const d = desk();
  const p = new Player(d.it, () => ({ ...NOW, place: 'match' }), { recent: [] });
  const first = d.on()[0];
  d.decks.find((x) => x.id === first)!.on.fail();
  assert.ok(d.on()[0] && d.on()[0] !== first);
  for (let k = 0; k < 40; k++) { d.decks.find((x) => x.goal === 1 && x.plays)?.on.fail(); tick(200); }
  assert.ok(d.loads.length <= 10, 'none is asked for twice');
  assert.equal(p.playing?.on ?? false, false);
  d.stop();
});

// ── Win and lose ─────────────────────────────────────────────────────────────
test('who hears what', () => {
  const m = { won: false, place: 5, people: 8, sides: false, seconds: 300 };
  assert.equal(tuneFor({ ...m, won: true, place: 1 }), 'win');
  assert.equal(tuneFor({ ...m, place: 2 }), 'bright');
  assert.equal(tuneFor({ ...m, place: 3 }), 'bright');
  assert.equal(tuneFor({ ...m, place: 4 }), 'lose');
  assert.equal(tuneFor({ ...m, place: 2, people: 2 }), 'lose', 'a duel');
  assert.equal(tuneFor({ ...m, place: 2, sides: true }), 'lose', 'best of the team that lost');
  assert.equal(tuneFor({ ...m, won: true, place: 6, sides: true }), 'win');
  assert.equal(tuneFor({ ...m, won: true, seconds: 44 }), null, 'only just here');
  assert.equal(tuneFor({ ...m, won: true, people: 1 }), null, 'everybody left');
});

function tuneDesk() {
  const got: string[] = [];
  const started: { id: string; at: number; level: number; over: () => void; stopped: boolean }[] = [];
  const it: TuneDesk = {
    get: (url) => { got.push(url); return Promise.resolve({ url } as unknown as AudioBuffer); },
    start(buffer, at, over) {
      const s = { id: /music\/(.*)\.mp3/.exec((buffer as unknown as { url: string }).url)![1], at, level: 0, over, stopped: false };
      started.push(s);
      return { level: (v) => { s.level = v; }, stop: () => { s.stopped = true; } };
    },
  };
  return { it, got, started };
}

test('a tune by chance, never the same twice running, all of them in time', async () => {
  const d = tuneDesk();
  const now: MusicNow = { ...NOW, place: 'match' };
  let last: string[] = [];
  const heard = { win: [] as string[], lose: [] as string[] };
  for (let k = 0; k < 60; k++) {
    const t = new Tunes(d.it, () => now, last, () => {}, dice(k * 7919 + 3)); // (another visit every time)
    assert.equal(t.play('win'), false, 'not fetched: the sting has to do');
    t.fetch();
    await Promise.resolve();
    for (const v of ['win', 'lose'] as const) {
      assert.ok(t.play(v));
      heard[v].push(d.started.at(-1)!.id);
    }
    last = t.last;
  }
  for (const v of ['win', 'lose'] as const) {
    assert.ok(heard[v].every((id, i) => id !== heard[v][i - 1] && TUNES.find((t) => t.id === id)!.for === v));
    assert.equal(new Set(heard[v]).size, TUNES.filter((t) => t.for === v).length);
  }
});

test('second and third hear the end of a win tune', async () => {
  const d = tuneDesk();
  const t = new Tunes(d.it, () => ({ ...NOW, place: 'match' }), [], () => {});
  t.fetch();
  await Promise.resolve();
  assert.ok(t.play('bright'));
  const tune = TUNES.find((x) => x.id === d.started[0].id)!;
  assert.equal(tune.for, 'win');
  assert.equal(d.started[0].at, tune.turn);
  assert.ok(TUNES.every((x) => (x.for === 'win') === !!x.turn));
});

test('a tune goes under a voice, and does not come along to the menu or the next match', async () => {
  const now: MusicNow = { ...NOW, place: 'match' };
  const d = tuneDesk();
  const t = new Tunes(d.it, () => now, [], () => {});
  t.fetch();
  await Promise.resolve();
  t.play('win');
  const full = d.started[0].level;
  now.place = 'after'; t.level();
  now.quiet = 0.25; t.level();
  assert.ok(Math.abs(d.started[0].level - full / 4) < 1e-9 && !d.started[0].stopped && t.busy);
  now.place = 'match'; t.level();
  assert.ok(d.started[0].stopped && !t.busy);
});

test('switched off, or no music in matches: no tune is fetched', () => {
  for (const patch of [{ tunes: 0 }, { mode: 'off' }, { mode: 'menu' }, { volume: 0 }] as Partial<MusicNow>[]) {
    const d = tuneDesk();
    const t = new Tunes(d.it, () => ({ ...NOW, ...patch }), [], () => {});
    t.fetch();
    assert.deepEqual(d.got, []);
    assert.equal(t.play('win'), false);
  }
});

// ── Settings ─────────────────────────────────────────────────────────────────
test('broken music settings are the defaults, from this browser and from a code', () => {
  const { music, musicVolume, musicShuffle, matchTunes } = DEFAULT_SETTINGS;
  const good = { music, musicVolume, musicShuffle, matchTunes };
  const pick = (s: typeof good) => ({ music: s.music, musicVolume: s.musicVolume, musicShuffle: s.musicShuffle, matchTunes: s.matchTunes });
  const store = new Map<string, string>();
  const g = globalThis as { window?: unknown };
  g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null } };
  try {
    for (const broken of [{ music: 'loud' }, { music: null }, { musicVolume: 'x' }, { musicVolume: -1 }, { musicVolume: null }, { musicShuffle: 'no' }, { matchTunes: 0 }]) {
      const bad = { ...DEFAULT_SETTINGS, ...broken } as unknown as typeof DEFAULT_SETTINGS;
      store.set('instagib-settings-v2', JSON.stringify(bad));
      assert.deepEqual(pick(loadSettings()), good, JSON.stringify(broken));
      assert.deepEqual(pick(decodeSettings(encodeSettings(bad))!), good, JSON.stringify(broken));
    }
  } finally {
    delete g.window;
  }
  assert.equal(cleanMusic({ musicVolume: 7 }).musicVolume, 1);
  assert.deepEqual(cleanMusic({ music: 'off', musicVolume: 0, musicShuffle: false, matchTunes: false }), { music: 'off', musicVolume: 0, musicShuffle: false, matchTunes: false });
});

test('keys saved before there was a next-song key all stay, and it is unset', () => {
  const { nextSong: _, ...before } = { ...DEFAULT_KEYBINDS, fire: 'KeyQ', chat: 'KeyN' };
  assert.deepEqual(mergeKeybinds(before), { ...before, nextSong: '' });
});
