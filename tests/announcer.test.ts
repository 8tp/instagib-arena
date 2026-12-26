// The announcer's queue on a fake clock: what is said, when, and what it leaves out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Announcer, FADE_SEC, GAP_SEC, SHOW_WAIT_SEC, type Clock, type PlayingLine, type VoiceOut } from '../src/game/announcer/announcer';
import { CLIP_RULES, LATE_SEC, type AnnouncerClip } from '../src/game/announcer/clips';
import { MULTI_VOICE, MedalTracker, medalCallouts } from '../src/game/medals';

class FakeClock implements Clock {
  t = 0;
  private timers: { at: number; id: number; fn: () => void }[] = [];
  private micro: (() => void)[] = [];
  private id = 0;
  now = () => this.t;
  after = (sec: number, fn: () => void) => {
    const id = this.id++;
    this.timers.push({ at: this.t + sec, id, fn });
    return () => { this.timers = this.timers.filter((x) => x.id !== id); };
  };
  soon = (fn: () => void) => { this.micro.push(fn); };
  flush() { while (this.micro.length) this.micro.shift()!(); }
  run(to: number) {
    this.flush();
    for (;;) {
      const next = this.timers.filter((x) => x.at <= to + 1e-9).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      this.timers = this.timers.filter((x) => x !== next);
      this.t = Math.max(this.t, next.at);
      next.fn();
      this.flush();
    }
    this.t = to;
  }
}

type Said = { clip: AnnouncerClip; pack: string; from: number; to: number; full: number; edges: readonly number[] };

class FakeOut implements VoiceOut {
  said: Said[] = [];
  awake = true;
  pack = 'arena';
  missing = new Set<string>();
  loading = new Set<string>();
  dur = 0.95;
  constructor(private clock: FakeClock) {}
  ready = () => this.awake;
  lengths: Partial<Record<AnnouncerClip, number>> = {};
  length = (clip: AnnouncerClip) => this.lengths[clip] ?? this.dur;
  start(clip: AnnouncerClip): PlayingLine | 'wait' | null {
    if (this.missing.has(clip)) return null;
    if (this.loading.has(clip)) return 'wait';
    const dur = this.length(clip);
    const edges = [dur * 0.45];
    this.said.push({ clip, pack: this.pack, from: this.clock.t, to: this.clock.t + dur, full: dur, edges });
    return { dur, edges };
  }
  fade(delay: number, sec: number) {
    const cur = this.said.at(-1);
    if (cur) cur.to = Math.min(cur.to, this.clock.t + delay + sec);
  }
  get clips() { return this.said.map((s) => s.clip); }
}

function rig() {
  const clock = new FakeClock();
  const out = new FakeOut(clock);
  return { clock, out, a: new Announcer(out, clock) };
}

/** No overlap, and every early ending is a fade that starts where a word ends. */
function assertClean(out: FakeOut) {
  out.said.forEach((s, i) => {
    const next = out.said[i + 1];
    if (next) assert.ok(next.from >= s.to - 1e-6, `${next.clip} starts at ${next.from} over ${s.clip} (ends ${s.to})`);
    const early = s.from + s.full - s.to > 1e-6;
    if (early) assert.ok(s.edges.some((e) => Math.abs(s.from + e + FADE_SEC - s.to) < 1e-6), `${s.clip} was cut mid-word at ${s.to - s.from}`);
  });
}

for (let kills = 2; kills <= 8; kills++) {
  test(`${kills} kills, 0.3 s apart`, () => {
    const { clock, out, a } = rig();
    const medals = new MedalTracker();
    const asked = new Map<AnnouncerClip, number>();
    const shown: string[] = [];
    for (let i = 0; i < kills; i++) {
      clock.run(i * 0.3);
      for (const c of medalCallouts(medals.onKill(clock.t, { midAir: false, headshot: false })).slice(0, 1)) {
        asked.set(c.clip, clock.t);
        a.say(c.clip, { onShow: () => shown.push(c.clip) });
      }
      clock.flush();
    }
    clock.run(20);
    assertClean(out);
    assert.equal(out.clips[0], 'double-kill');
    assert.equal(out.clips.at(-1), MULTI_VOICE[kills], 'the last word is the size of the chain');
    const ladder = out.clips.map((c) => CLIP_RULES[c].rank);
    assert.deepEqual(ladder, [...ladder].sort((x, y) => x - y), 'the callouts only climb');
    assert.equal(new Set(out.clips).size, out.clips.length, 'nothing is said twice');
    for (const s of out.said) assert.ok(s.from - asked.get(s.clip)! <= LATE_SEC, `${s.clip} is old news`);
    assert.equal(shown.at(-1), MULTI_VOICE[kills]);
  });
}

test('at the rail\'s real pace every step of the chain is said in full', () => {
  const { clock, out, a } = rig();
  const medals = new MedalTracker();
  for (let i = 0; i < 9; i++) {
    clock.run(i * 1.2);
    for (const c of medalCallouts(medals.onKill(clock.t, { midAir: false, headshot: false })).slice(0, 1)) a.say(c.clip);
    clock.flush();
  }
  clock.run(30);
  assert.deepEqual(out.clips, ['double-kill', 'triple-kill', 'quad-kill', 'penta-kill', 'overload', 'meltdown', 'blackout', 'extinction']);
  for (const s of out.said) assert.equal(Number((s.to - s.from).toFixed(6)), s.full);
});

test('banner and voice arrive together', () => {
  const { clock, out, a } = rig();
  let shownAt = -1;
  let voiced = false;
  clock.run(1);
  a.say('double-kill', { onShow: (v) => { shownAt = clock.t; voiced = v; } });
  clock.flush();
  assert.equal(shownAt, 1);
  assert.equal(voiced, true);
  assert.equal(out.said[0].from, 1);
});

test('a banner never waits long for a busy voice', () => {
  const { clock, out, a } = rig();
  out.dur = 1.1;
  let shownAt = -1;
  a.say('double-kill');
  clock.run(0.3);
  a.say('killing-spree', { onShow: () => { shownAt = clock.t; } });
  clock.run(5);
  assert.deepEqual(out.clips, ['double-kill', 'killing-spree']);
  assert.ok(shownAt <= 0.3 + SHOW_WAIT_SEC + 1e-6, `shown at ${shownAt}`);
  assertClean(out);
});

test('one kill, several medals: the biggest first, the streak after it, the small ones never', () => {
  const { clock, out, a } = rig();
  const banners: string[] = [];
  const calls = medalCallouts(['headshot', 'mid-air', 'multi-kill', 'killing-spree']);
  calls.forEach((c, i) => a.say(c.clip, { onShow: () => banners.push(`${c.clip}@${clock.t.toFixed(2)}`), showOnlyVoiced: i > 0 }));
  clock.run(5);
  assert.deepEqual(out.clips, ['triple-kill', 'killing-spree']);
  assertClean(out);
  assert.deepEqual(banners, ['triple-kill@0.00', `killing-spree@${(0.95 + GAP_SEC).toFixed(2)}`]);
});

test('two kills with one rail are compared before anything is said', () => {
  const { clock, out, a } = rig();
  a.say('first-blood');
  a.say('double-kill');
  clock.run(0.01);
  assert.deepEqual(out.clips, ['double-kill']);
});

const HILL_LINES = ['hill-captured', 'hill-lost', 'hill-moved'] as const;
const MULTI_LINES = (Object.keys(CLIP_RULES) as AnnouncerClip[]).filter((c) => CLIP_RULES[c].group === 'multi');
test('a line about the hill never cuts a multi-kill short, whenever it comes', () => {
  for (const multi of MULTI_LINES) for (const hill of HILL_LINES) for (const at of [0, 0.03, 0.2, 0.7]) for (const dur of [0.95, 1.8]) {
    const { clock, out, a } = rig();
    out.dur = dur;
    a.say(multi);
    clock.run(at);
    a.say(hill);
    clock.run(6);
    const what = `${hill} ${at} s after ${multi} of ${dur} s`;
    assert.equal(out.clips[0], multi, what);
    assert.ok(Math.abs(out.said[0].to - out.said[0].from - dur) < 1e-6, `cut short: ${what}`);
    assertClean(out);
  }
});

test('dying mid-line: the line is finished, a respawn line does not talk over it', () => {
  const { clock, out, a } = rig();
  a.say('triple-kill');
  clock.run(0.4);
  a.say('spawn');
  clock.run(5);
  assert.deepEqual(out.clips, ['triple-kill']);
  assert.equal(out.said[0].to, out.said[0].full);
});

test('match end mid-line: the medal fades at a word end, victory follows, nothing after it', () => {
  const { clock, out, a } = rig();
  a.say('quad-kill');
  clock.run(0.1);
  a.say('match-point');
  a.say('killing-spree');
  a.say('victory');
  clock.run(10);
  assert.deepEqual(out.clips, ['quad-kill', 'victory']);
  assertClean(out);
  const start = out.said[1].from;
  assert.ok(start < 0.6, `victory started at ${start}`);
});

test('"Play of the game" is over before the name lands: after the result if there is time, else in its place', () => {
  const within = 1.65;
  // The result has begun 2.2 s before the opening. [result, line, when the line begins]
  for (const [result, line, at] of [[1.1, 1.2, 2.2], [2.5, 1.2, 2.5 + GAP_SEC], [2.9, 1.2, 2.2 + FADE_SEC], [2.9, 1.62, null]] as const) {
    const { clock, out, a } = rig();
    out.lengths = { victory: result, 'play-of-the-game': line };
    a.say('victory');
    clock.run(2.2);
    a.say('play-of-the-game', { within });
    clock.run(10);
    const [won, play] = out.said;
    if (at === null) {
      assert.equal(play, undefined);
      assert.equal(won.to, won.full, 'nothing is cut for a line that comes too late anyway');
      continue;
    }
    assert.ok(Math.abs(play.from - at) < 0.002, `${result}: ${play.from}`);
    assert.ok(play.to <= 2.2 + within + 1e-6 && Math.abs(play.to - play.from - line) < 1e-9, 'said in full');
    assert.ok(won.to <= play.from + 1e-6);
  }
});

test('match point gets through a long line', () => {
  const { clock, out, a } = rig();
  out.dur = 2.4;
  a.say('godlike');
  clock.run(0.2);
  a.say('match-point');
  clock.run(10);
  assert.deepEqual(out.clips, ['godlike', 'match-point']);
  assertClean(out);
  assert.ok(out.said[1].from < 1.3);
});

test('switching packs mid-line: the old voice finishes, the new one speaks next', () => {
  const { clock, out, a } = rig();
  a.say('double-kill');
  clock.run(0.5);
  out.pack = 'pirate';
  a.say('triple-kill');
  clock.run(5);
  assert.deepEqual(out.said.map((s) => s.pack), ['arena', 'pirate']);
  assertClean(out);
});

test('muted: silent, but the banner still comes at once; muting mid-line fades it', () => {
  const { clock, out, a } = rig();
  a.setEnabled(false);
  let shown = 0;
  assert.equal(a.say('double-kill', { onShow: (v) => { shown++; assert.equal(v, false); } }), false);
  assert.equal(shown, 0, 'never inside the caller');
  clock.flush();
  assert.equal(shown, 1);
  a.setEnabled(true);
  a.say('double-kill');
  clock.run(0.2);
  a.say('triple-kill', { onShow: () => { shown++; } });
  clock.flush();
  a.setEnabled(false);
  clock.run(5);
  assert.deepEqual(out.clips, ['double-kill']);
  assert.ok(Math.abs(out.said[0].to - (0.2 + FADE_SEC)) < 1e-6);
  assert.equal(shown, 2);
  a.setEnabled(true);
  a.say('quad-kill');
  clock.run(9);
  assert.equal(out.clips.at(-1), 'quad-kill', 'not stuck after being muted');
});

test('a sleeping audio device: medals are dropped, not saved up; victory waits for it', () => {
  const { clock, out, a } = rig();
  out.awake = false;
  let shownAt = -1;
  a.say('double-kill', { onShow: () => { shownAt = clock.t; } });
  clock.run(2);
  assert.ok(shownAt >= 0 && shownAt <= SHOW_WAIT_SEC + 1e-6);
  a.say('victory');
  clock.run(4);
  out.awake = true;
  a.kick();
  clock.run(9);
  assert.deepEqual(out.clips, ['victory']);
});

test('the device falls asleep mid-line: the announcer is not stuck afterwards', () => {
  const { clock, out, a } = rig();
  a.say('double-kill');
  clock.run(0.3);
  out.awake = false;
  clock.run(30);
  out.awake = true;
  a.kick();
  a.say('triple-kill');
  clock.run(40);
  assert.deepEqual(out.clips, ['double-kill', 'triple-kill']);
});

test('a missing file is skipped, a late one is waited for', () => {
  const { clock, out, a } = rig();
  let voiced: boolean | null = null;
  out.missing.add('overload');
  a.say('overload', { onShow: (v) => { voiced = v; } });
  clock.run(0.01);
  assert.equal(voiced, false);
  out.loading.add('double-kill');
  a.say('double-kill');
  clock.run(0.5);
  out.loading.clear();
  a.kick();
  clock.run(3);
  assert.deepEqual(out.clips, ['double-kill']);
  out.loading.add('triple-kill');
  a.say('triple-kill');
  clock.run(6);
  out.loading.clear();
  a.kick();
  clock.run(9);
  assert.deepEqual(out.clips, ['double-kill'], 'it came too late to be news');
});

test('the medal chain: any pace inside the window counts up, a pause or a death ends it', () => {
  for (const gap of [0.3, 1.2, 2, 3.4]) {
    const m = new MedalTracker();
    const said: string[] = [];
    for (let i = 0; i < 10; i++) {
      for (const c of medalCallouts(m.onKill(i * gap, { midAir: false, headshot: false }))) if (CLIP_RULES[c.clip].group === 'multi') said.push(c.clip);
    }
    assert.deepEqual(said, ['double-kill', 'triple-kill', 'quad-kill', 'penta-kill', 'overload', 'meltdown', 'blackout', 'extinction'], `${gap} s apart`);
  }
  const m = new MedalTracker();
  const quiet = { midAir: false, headshot: false };
  m.onKill(0, quiet);
  assert.deepEqual(m.onKill(4, quiet), []);
  assert.deepEqual(m.onKill(5, quiet), ['double-kill']);
  m.onDeath();
  assert.deepEqual(m.onKill(6, quiet), []);
});
