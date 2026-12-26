// The replays' rules that a picture can't show: which play is chosen, how long
// everything takes, where a camera may stand, what the recorder keeps, and that
// stored weekly runs are untouched.   node --import tsx --test tests/replays.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GOOD_PLAY, PlayLog, allPlays, killScore, pickPlay, playScore, shotFacts, type PlayKill, type ShotFacts } from '../src/game/replay-pick';
import { voteMs } from '../server/match-rules';
import { CINEMATIC_MAX_SEC, FINAL_SEC, INTRO_SEC, ORDINARY_PLAY_SEC, OUTRO_SEC, PLAY_SEC, REPLAYS_SEC, RESULTS_SEC, finalProgram, playProgram } from '../src/game/replay-program';
import { BOARD, boardAt, boardSpot, clearLine, leadIn, portraitSpot, room, shoulderView, victimView } from '../src/game/replay-camera';
import { EndCinematic, mapIsEmpty, starOf, type CinematicHost } from '../src/game/replay-cinematic';
import { NetClient, type NetEvents } from '../src/game/net';
import { finalOrder, winnerOf } from '../src/game/standings';
import { MatchRecorder } from '../src/game/replay-recorder';
import { decodeReplay, encodeReplay, type ReplayPose } from '../src/game/replay-codec';
import { MAPS } from '../src/game/arena-map-data';
import type { AABB, Vec3 } from '../src/game/types';

// Repeatable randomness.
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const PLAIN: ShotFacts = { dist: 14, speed: 6, air: 0, victimSpeed: 5, victimAir: 0, flick: 5 };
const kill = (killerId: string, victimId: string, t: number, more: Partial<PlayKill> = {}): PlayKill => ({ killerId, victimId, t, headshot: false, shot: PLAIN, ...more });

test('three quick kills beat two, and two beat one', () => {
  const one = [kill('a', 'x', 1)];
  const two = [kill('b', 'x', 10), kill('b', 'y', 12)];
  const three = [kill('c', 'x', 20), kill('c', 'y', 22), kill('c', 'z', 24)];
  assert.equal(pickPlay([...one, ...two, ...three])?.starId, 'c');
  assert.equal(pickPlay([...one, ...two])?.starId, 'b');
});

test('a hard single beats an easy one, and an easy one is marked ordinary', () => {
  const hard = kill('a', 'x', 5, { headshot: true, shot: { ...PLAIN, dist: 52, victimAir: 3, flick: 110 } });
  const easy = kill('b', 'y', 50);
  assert.equal(pickPlay([hard, easy])?.starId, 'a');
  assert.ok(playScore([hard]) >= GOOD_PLAY);
  assert.equal(pickPlay([easy])?.good, false);
});

test('a play ends when its player dies, and tight kills beat slow ones', () => {
  assert.equal(allPlays([kill('a', 'x', 1), kill('b', 'a', 2), kill('a', 'y', 3)]).filter((p) => p.starId === 'a').length, 2);
  assert.ok(playScore([kill('a', 'x', 0), kill('a', 'y', 1.6)]) > playScore([kill('a', 'x', 0), kill('a', 'y', 3.4)]));
});

test('everyone gets the same choice whatever order the kills are told in', () => {
  const r = rng(7);
  const ids = ['a', 'b', 'c', 'd'];
  const kills: PlayKill[] = [];
  for (let t = 0; t < 120; t += 0.6 + r() * 3) {
    const k = Math.floor(r() * 4);
    kills.push(kill(ids[k], ids[(k + 1 + Math.floor(r() * 3)) % 4], t, { shot: { ...PLAIN, dist: r() * 60 } }));
  }
  const want = pickPlay(kills);
  const shuffled = [...kills].sort(() => r() - 0.5);
  assert.deepEqual(pickPlay(shuffled), want);
});

test('the log names the play by server time and counts the streak it ended', () => {
  const log = new PlayLog();
  for (let i = 0; i < 5; i++) log.add('a', `v${i}`, false, 1000 + i * 9000);
  assert.equal(log.add('b', 'a', true, 60_000), 5);
  log.add('b', 'c', false, 61_800);
  assert.deepEqual(log.pick(false), { starId: 'b', times: [60_000, 61_800], score: log.pick(false)!.score });
  log.reset();
  assert.equal(log.pick(true), null);
});

test('a shot is measured from the tracks', () => {
  const track = (x0: number, v: number) => Array.from({ length: 12 }, (_, i) => ({ t: i / 30, x: x0 + (v * i) / 30, y: 0, z: 0, yaw: 0 }));
  const f = shotFacts({ boxes: [{ min: { x: -99, y: -1, z: -99 }, max: { x: 99, y: 0, z: 99 } }], t: 11 / 30, from: { x: 0, y: 0, z: 0 }, at: { x: 0, y: 2.5, z: 30 }, shooter: track(0, 8), victim: track(0, 12) });
  assert.equal(f.speed, 8);
  assert.equal(f.victimSpeed, 12);
  assert.equal(f.victimAir, 2.5);
  assert.equal(f.air, 0);
  assert.equal(f.flick, 180); // they looked the other way
});

test('final kill + play of the game always leave the results their time', () => {
  assert.ok(CINEMATIC_MAX_SEC <= REPLAYS_SEC);
  assert.ok(REPLAYS_SEC + RESULTS_SEC <= voteMs(REPLAYS_SEC) / 1000);
  const r = rng(3);
  for (let n = 0; n < 400; n++) {
    const kills = [100];
    for (let i = Math.floor(r() * 7); i > 0; i--) {
      const next = kills[kills.length - 1] + 0.4 + r() * 3;
      if (next - 100 > 12) break;
      kills.push(next);
    }
    const good = r() > 0.3;
    const most = 2 + r() * 4;
    const p = playProgram(kills, 100 - r() * 3, good, r() > 0.5, most);
    assert.ok(p.moving <= Math.min(most, good ? PLAY_SEC : ORDINARY_PLAY_SEC) + 0.12, `play ${p.moving.toFixed(2)} of ${most.toFixed(2)} for ${kills.map((k) => k.toFixed(1))}`);
    // Time only runs forwards, and every kill is in it.
    let last = -1;
    for (let w = 0; w <= p.total; w += 0.02) {
      const t = p.at(w);
      assert.ok(t >= last);
      last = t;
    }
    assert.ok(p.startT <= kills[0] && p.endT > kills[kills.length - 1]);
    const f = finalProgram(100, 100 - r() * 5, true);
    assert.ok(f.total <= FINAL_SEC + 0.12);
    assert.ok(f.endT > 100);
  }
  assert.ok(FINAL_SEC + INTRO_SEC + PLAY_SEC + OUTRO_SEC <= 14.1 + 1e-9);
});

const inside = (boxes: readonly AABB[], p: Vec3, m: number) => boxes.some((b) => p.x > b.min.x - m && p.x < b.max.x + m && p.y > b.min.y - m && p.y < b.max.y + m && p.z > b.min.z - m && p.z < b.max.z + m);

test('an outside camera never stands in a wall, on any map', () => {
  const r = rng(11);
  for (const { id, map } of MAPS) {
    const spots = map.spawns.length ? map.spawns : [map.spawn];
    let views = 0;
    for (let n = 0; n < 250; n++) {
      const at = (): Vec3 => {
        const s = spots[Math.floor(r() * spots.length)];
        return { x: s.x + (r() - 0.5) * 6, y: s.y + r() * 3, z: s.z + (r() - 0.5) * 6 };
      };
      const a = at();
      const b = at();
      if (inside(map.boxes, { ...a, y: a.y + 1.1 }, 0.4) || inside(map.boxes, { ...b, y: b.y + 1.1 }, 0.4) || inside(map.boxes, { ...a, y: a.y + 1.6 }, 0.4)) continue;
      for (const [v, subject] of [[victimView(map.boxes, a, b), { ...b, y: b.y + 1.1 }], [shoulderView(map.boxes, a, b), { ...a, y: a.y + 1.55 }]] as const) {
        if (!v) continue;
        views++;
        assert.ok(!inside(map.boxes, v.from, 0.2), `${id}: lens in a wall`);
        assert.ok(clearLine(map.boxes, v.from, subject), `${id}: a wall in front of the lens`);
      }
    }
    assert.ok(views > 0 || spots.length < 2, `${id}: no views at all`);
  }
});

test('a run-in opens on the first victim, not on a wall', () => {
  const wall: AABB = { min: { x: -5, y: 0, z: -6 }, max: { x: 3, y: 4, z: -5 } };
  // The shooter looks down −z all along; the victim steps out from behind the wall at 9.5.
  const shooter = Array.from({ length: 61 }, (_, i) => ({ t: 8 + i / 30, x: 0, y: 0, z: 0, yaw: 0 }));
  const victim = shooter.map((s) => ({ t: s.t, x: s.t < 9.3 ? 0 : 6, y: 0, z: -9 }));
  const open = leadIn([], shooter, shooter.map((s) => ({ t: s.t, x: 0, y: 0, z: -9 })), 10, 0.5, 1.15);
  assert.ok(Math.abs(open - 8.85) < 0.02, `always in view: the whole run-in, from ${open}`);
  const hidden = leadIn([wall], shooter, victim, 10, 0.5, 1.15);
  assert.ok(hidden > 9 && hidden < 9.35, `just before they come out, from ${hidden}`);
  const behind = leadIn([], shooter, shooter.map((s) => ({ t: s.t, x: 0, y: 0, z: 9 })), 10, 0.5, 1.15);
  assert.equal(behind, 9.5); // a flick from behind: the shortest one
  assert.equal(leadIn([], shooter, [], 10, 0.5, 1.15), 9.5);
});

test('a portrait always has room for the lens, on any map', () => {
  for (const { id, map } of MAPS) {
    const spots = map.spawns.length ? map.spawns : [map.spawn];
    for (let n = 0; n < spots.length; n++) {
      const places = [...spots.slice(n), ...spots.slice(0, n)].slice(0, 5);
      const s = portraitSpot(map.boxes, places, null, 5);
      const free = room(map.boxes, { x: s.feet.x, y: s.feet.y + 1.1, z: s.feet.z }, { x: Math.sin(s.yaw), y: 0, z: Math.cos(s.yaw) }, 5);
      assert.ok(free > 3, `${id}: ${free.toFixed(1)} m in front`);
    }
  }
});

test("the killer's board only stands where there is room for it, on any map", () => {
  const r = rng(5);
  for (const { id, map } of MAPS) {
    const spots = map.spawns.length ? map.spawns : [map.spawn];
    let stood = 0;
    for (let n = 0; n < 40; n++) {
      const s = spots[n % spots.length];
      const at = { x: s.x + (r() - 0.5) * 3, y: s.y, z: s.z + (r() - 0.5) * 3 };
      if (inside(map.boxes, { ...at, y: at.y + 1.1 }, 0.4)) continue;
      const b = boardSpot(map.boxes, at, r() * Math.PI * 2);
      if (!b) continue;
      stood++;
      const p = (x: number, y: number, z: number) => boardAt(b.feet, b.yaw, x, y, z);
      assert.ok(Math.hypot(b.feet.x - at.x, b.feet.z - at.z) <= 2.01, `${id}: the killer moved`);
      assert.ok(!inside(map.boxes, p(-BOARD.off, BOARD.eye, -b.dist), 0.1), `${id}: lens in a wall`);
      for (const y of [0.45, 1, 1.6]) {
        assert.ok(clearLine(map.boxes, p(0, y, 0), p(0, y, BOARD.wall - 0.05)), `${id}: a wall right behind them`);
        for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) assert.ok(!inside(map.boxes, p(BOARD.side + x * BOARD.w, y, BOARD.back), 0), `${id}: the board is in a wall`);
      }
    }
    assert.ok(stood >= 10, `${id}: a board ${stood} times`);
  }
});

const pose = (x: number): ReplayPose => ({ x, y: 0, z: 0, yaw: 0, pitch: 0, visible: true });

test('the recorder keeps the best plays of a long match and drops the rest', () => {
  const rec = new MatchRecorder();
  rec.ensureProfile({ id: 'a', name: 'A', kind: 'remote', hat: '', unusual: '', nameColor: '', team: null });
  const names = { killerName: 'A', victimName: 'V' };
  let next = 20;
  for (let i = 0; i < 60 * 600; i++) {
    rec.tick(1 / 60, () => ({ a: pose(i / 60), v: pose(0) }));
    if (rec.durationSec > next) {
      rec.logKill({ killerId: 'a', victimId: 'v', headshot: false, ...names });
      next += next > 60 && next < 68 ? 2 : 11;
    }
  }
  assert.ok(rec.durationSec > 599);
  assert.ok(rec.frames.length < 30 * 200, `${rec.frames.length} frames kept`);
  const play = rec.selectPlay(null, false)!;
  assert.ok(play.kills.length >= 3 && play.startT < 70, 'the early run is still there');
  assert.ok(rec.recordedFrom(play.startT, 'a') <= play.startT - 1);
  assert.ok(rec.selectFinale());
});

test('a replay shows the hill as it was then', () => {
  const rec = new MatchRecorder();
  const hill = (by: string | null) => ({ hill: { id: 'h', x: 0, y: 0, z: 0, w: 6, d: 6 }, next: null, movesInMs: 9_000, by, vs: null, team: null, contested: false });
  assert.equal(rec.hillAt(0), null);
  for (let i = 0; i < 300; i++) {
    rec.tick(1 / 60, () => ({ a: pose(0) }));
    rec.logHill(hill(i < 100 ? null : i < 200 ? 'a' : 'b'));
  }
  assert.deepEqual([1, 2.5, 4.5].map((t) => rec.hillAt(t)?.by), [null, 'a', 'b']);
});

test('on the hill: clearing it counts, a stand is one play, and the clear that won the match is the final kill', () => {
  assert.ok(killScore(kill('a', 'x', 1, { hill: 'clear' })) > killScore(kill('a', 'x', 1)));
  assert.equal(allPlays([kill('a', 'x', 1, { hill: 'hold' }), kill('a', 'y', 6, { hill: 'hold' })]).length, 1);
  assert.equal(allPlays([kill('a', 'x', 1), kill('a', 'y', 6)]).length, 2);
  const log = new PlayLog();
  log.add('b', 'x', false, 50_000);
  log.add('a', 'y', false, 55_000, undefined, 'clear');
  assert.equal(log.pick(false, { won: (id) => id === 'a', at: 60_000 })?.starId, 'a');
  const [won, lost, early] = [true, false, true].map((w, i) => log.pick(false, { won: () => w, at: i === 2 ? 90_000 : 60_000 })!.score);
  assert.ok(won > lost && early === lost);
});

test('a run-in never starts while its player was still dead', () => {
  const rec = new MatchRecorder();
  for (let i = 0; i < 240; i++) rec.tick(1 / 60, () => ({ a: { ...pose(0), visible: rec.durationSec < 1 || rec.durationSec > 2.5 }, b: pose(1) }));
  assert.ok(Math.abs(rec.recordedFrom(3.5, 'a') - 2.5) < 0.05);
  assert.ok(rec.recordedFrom(3.5, 'b') < 0.1);
});

test('late news lands in time order, and a named play is found by server time', () => {
  const rec = new MatchRecorder();
  const names = { killerName: '', victimName: '' };
  const o = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 120; i++) rec.tick(1 / 60, () => ({ a: pose(0), b: pose(1) }));
  rec.logShot({ origin: o, end: o, killerId: 'a' }, 0.2);
  rec.logKill({ killerId: 'a', victimId: 'x', headshot: false, st: 5000, ...names }, 0.2);
  rec.logShot({ origin: o, end: o, killerId: 'b' });
  rec.logKill({ killerId: 'b', victimId: 'y', headshot: false, st: 4990, ...names });
  for (let i = 0; i < 30; i++) rec.tick(1 / 60, () => ({ a: pose(0), b: pose(1) }));
  assert.deepEqual(rec.kills.map((k) => k.killerId), ['b', 'a']);
  assert.equal(rec.kills[1].t, rec.shots[1].t); // a frag is the instant of its shot
  assert.equal(rec.selectPlay({ starId: 'a', times: [5000] }, true)?.kills.length, 1);
  assert.equal(rec.selectPlay({ starId: 'a', times: [9000] }, true), null);
});

test('stored runs are the same bytes as before the live-only fields', () => {
  const rec = new MatchRecorder();
  rec.keepAll = true;
  rec.ensureProfile({ id: 'you', name: 'You', kind: 'local', hat: 'hat.none', unusual: '', nameColor: 'name.default', team: null });
  for (let i = 0; i < 200; i++) rec.tick(1 / 60, () => ({ you: pose(i / 100) }));
  const names = { killerName: 'You', victimName: 'B' };
  rec.logKill({ killerId: 'you', victimId: 'b', headshot: true, ...names });
  const plain = Buffer.from(encodeReplay(rec.export('you', 'causeway', true)));
  Object.assign(rec.profiles.get('you')!, { card: { name: 'You', level: 3 }, titleText: 'T', crosshair: 'abc', admin: true });
  Object.assign(rec.kills[0], { st: 1, hit: { x: 1, y: 2, z: 3 }, shot: PLAIN, streakEnded: 4 });
  assert.ok(plain.equals(Buffer.from(encodeReplay(rec.export('you', 'causeway', true)))));
  const back = decodeReplay(plain);
  assert.equal(back.kills.length, 1);
  assert.equal(back.profiles[0].name, 'You');
});

// The whole end of a match against stand-ins for the picture: what the overlays
// are told and what is drawn, part by part, while the vote runs.
type Shown = { phase: string; id: string; name: string; card: string; drawn: string | null; said: string[] };
// `own`: whoever's play it is has an intro of their own, ready or not.
function film(kills: [string, number][], winnerId: string | null, won: boolean, skipAt = Infinity, own: 'ready' | 'late' | null = null) {
  const rec = new MatchRecorder();
  for (const id of ['a', 'b', 'gone']) {
    rec.ensureProfile({ id, name: `N-${id}`, kind: 'remote', hat: '', unusual: '', nameColor: '', team: null });
    rec.setCard(id, { name: `N-${id}`, level: 3, style: '', stats: [{ label: 'KILLS', value: id }] });
  }
  for (let i = 0; i < 60 * 8; i++) {
    rec.tick(1 / 60, () => ({ a: pose(0), b: pose(3), gone: pose(6), v: pose(9) }));
    for (const [id, t] of kills) if (Math.abs(rec.durationSec - t) < 1 / 120) rec.logKill({ killerId: id, victimId: 'v', headshot: false, killerName: '', victimName: '' });
  }
  // What each part drew: the clip's star, the body lent, the gun in hand.
  let gun: string | null = null;
  let body: string | null = null;
  let stageOn = false;
  let clipStar = '';
  let said: string[] = [];
  let air = 'live'; // whose beams and pieces are flying
  const seen: Shown[] = [];
  let wanted = '';
  let introT = -1; // of their own intro; -1 = none is on
  let called: number | null = null; // "Play of the game"
  let time = 0; // and how long it may take
  let cut: number | null = null; // the intro's first picture
  const named: number[] = []; // when their name is up
  const heard: string[] = [];
  const cine: EndCinematic = new EndCinematic({
    recorder: rec,
    stage: { get active() { return stageOn; }, begin() { assert.equal(air, ''); stageOn = true; }, update() {}, end() { stageOn = false; return null; } },
    audio: { replayBegin() {}, replayEnd() {}, replayTitle: () => heard.push('title'), introBegin: () => heard.push('own'), introEnd: (fade: number) => heard.push(`out ${fade}`) },
    opening: {
      get time() { return introT; },
      begin(id: string) { return own === 'ready' && id === wanted ? ((introT = 0), body = id, { name: 1.7, words: 'left', music: 'x' }) : null; },
      step: () => INTRO_SEC - (introT += 1 / 60),
      end: () => { introT = -1; },
    },
    prepareOpening: (id: string) => { wanted = id; },
    announcePlay: (within: number) => { assert.equal(called, null, 'said once'); called = sec; time = within; },
    verdict: (w: boolean) => { said.push(w ? 'victory' : 'defeat'); },
    makePlayer: () => {
      let t = 0;
      let total = 1;
      return {
        start(clip: { starId: string }, _r: unknown, o: { program: (out: boolean) => { total: number } }) { assert.equal(air, '', 'a replay starts with nothing in the air'); air = 'replay'; clipStar = clip.starId; total = o.program(false).total; },
        update(dt: number) { t += dt; },
        get done() { return t >= total; }, get isFrozen() { return t > total - 0.15; },
        get wallRemaining() { return total - t; }, get totalWall() { return total; },
        isSlow: false, isOutside: false, dispose() {},
      };
    },
    borrowBody: (id: string) => { body = id; return { setStreak() {} }; },
    returnBody() {},
    starGun: (id: string | null) => { gun = id; },
    clearFx: () => { air = ''; },
    boxes: () => [],
    killsOf: (id: string) => (id === 'a' ? 9 : null),
    headOf: (id: string) => `head-${id}`,
    wantHeads: () => {},
    wantPictures: () => {},
    crosshairOf: (id: string) => `x-${id}`,
    reduced: () => false,
    changed: () => {},
  } as unknown as CinematicHost);
  let done = false;
  let sec = 0;
  assert.ok(cine.begin({ won, winnerId, play: undefined, endedByKill: true, endsAt: Date.now() + voteMs(REPLAYS_SEC), tailSec: 0.1, onDone: () => { done = true; } }));
  for (; !done && sec < 30; sec += 1 / 60) {
    cine.update(1 / 60);
    if (sec > skipAt && cine.skip()) skipAt = Infinity;
    const p = cine.pom;
    if (p?.phase === 'tail') assert.equal(air, 'live', 'the last kill itself plays out');
    if (!p?.star) continue;
    const portrait = p.phase === 'winner' || p.phase === 'intro';
    if (p.phase === 'intro') cut ??= sec;
    if (p.opening?.named) named.push(introT);
    assert.equal(!!p.opening, introT >= 0);
    if (!portrait) assert.equal(gun, clipStar);
    assert.equal(p.crosshairCode, `x-${p.star.id}`);
    // The heads over the plate are the ones this clip hits, nobody else.
    assert.deepEqual(p.targets, p.phase === 'finale' || p.phase === 'potg' || p.phase === 'outro' ? p.targets.map(() => ({ id: 'v', head: 'head-v' })) : []);
    if (p.phase === 'finale') assert.equal(p.targets.length, 1);
    assert.equal(p.star.kills, p.star.id === 'a' ? 9 : kills.filter(([id]) => id === p.star!.id).length); // the board's number, else what was seen
    if (seen[seen.length - 1]?.phase !== p.phase) {
      seen.push({ phase: p.phase, id: p.star.id, name: p.star.name, card: p.star.card.name, drawn: portrait ? body : clipStar, said });
      said = [];
    }
  }
  for (const s of seen) assert.deepEqual(s, { ...s, name: `N-${s.id}`, card: `N-${s.id}`, drawn: s.id });
  return { seen, sec, called: called as number | null, time, cut: cut as number | null, named, heard };
}
const order = (f: { seen: Shown[] }) => f.seen.map((s) => `${s.phase} ${s.id}`);
const words = (f: { seen: Shown[] }) => f.seen.flatMap((s) => s.said.map((w) => `${s.phase} ${w}`));
const row = (id: string, frags: number, deaths = 0, team: number | null = null) => ({ id, name: id, frags, deaths, team });

test('the intro, the play and the card are always the same player', () => {
  for (const [killer, star] of [['a', 'b'], ['b', 'b'], ['gone', 'a']] as const) {
    const f = film(star === 'a' ? [['a', 2], ['a', 3], [killer, 6]] : [['b', 2], ['b', 3], ['b', 3.8], [killer, 6]], killer, false);
    assert.deepEqual(order(f), [`finale ${killer}`, `winner ${killer}`, `intro ${star}`, `potg ${star}`, `outro ${star}`]);
    assert.ok(f.sec < 14.5, `${f.sec.toFixed(1)} s in all`);
  }
});

test('their own intro takes the place of the plain opening, as long and as easily skipped', () => {
  const kills: [string, number][] = [['b', 2], ['b', 3], ['b', 3.8], ['a', 6]];
  const [plain, own, late] = ([null, 'ready', 'late'] as const).map((o) => film(kills, 'a', false, Infinity, o));
  assert.deepEqual(order(own), order(plain));
  assert.ok(Math.abs(own.sec - plain.sec) < 0.05, `${own.sec} s, not ${plain.sec}`);
  assert.ok(Math.abs(own.named[0] - 1.7) < 0.02 && own.named.at(-1)! > 2.5, 'their name comes when the intro says, and stays');
  assert.deepEqual([plain.heard, own.heard, late.heard], [['title'], ['own', 'out 0.5'], ['title']]);
  assert.deepEqual(late.named, []);
  for (const f of [plain, own, late]) assert.ok(Math.abs(f.cut! - f.called!) < 0.02, 'called on the first picture');
  assert.ok(Math.abs(own.time - 1.65) < 1e-6 && plain.time < INTRO_SEC, 'and over before the name lands');
  const skipped = film(kills, 'a', false, own.cut! + 1, 'ready');
  assert.deepEqual(order(skipped), ['finale a', 'winner a', 'intro b']);
  assert.deepEqual(skipped.heard, ['own', 'out 0.1']);
});

// Who won comes off the final standings, which is what the podium draws.
const PLAYS: [string, number][] = [['b', 2], ['b', 3], ['b', 3.8]];
test('last kill by the winner: their picture follows', () => {
  const board = finalOrder([row('b', 7, 0), row('a', 8, 5)], 'a');
  assert.equal(winnerOf(board, null), 'a');
  const f = film([...PLAYS, ['a', 6]], winnerOf(board, null), true);
  assert.deepEqual(order(f).slice(0, 3), ['finale a', 'winner a', 'intro b']);
  assert.deepEqual(words(f), ['winner victory']);
});

test('last kill by somebody else: their clip shows no result, the winner comes after it', () => {
  // Time ran out on a tie; the server named b.
  const board = finalOrder([row('a', 7, 1), row('b', 7, 3)], 'b');
  assert.deepEqual(board.map((s) => s.id), ['b', 'a']);
  const f = film([...PLAYS, ['a', 6]], winnerOf(board, null), false);
  assert.deepEqual(order(f), ['finale a', 'winner b', 'intro b', 'potg b', 'outro b']);
  assert.deepEqual(words(f), ['winner defeat']);
  assert.ok(f.sec < REPLAYS_SEC, `${f.sec.toFixed(1)} s in all`);
});

test('a team win: the best of the winning team, whoever leads the board or shot last', () => {
  const board = finalOrder([row('a', 14, 2, 0), row('b', 20, 9, 1), row('gone', 26, 1, 0)], null);
  assert.equal(winnerOf(board, 0), 'gone');
  assert.equal(winnerOf(board, 1), 'b');
  const last = film([...PLAYS, ['a', 6]], winnerOf(board, 1), true);
  assert.deepEqual(order(last).slice(0, 2), ['finale a', 'winner b']);
  const best = film([...PLAYS, ['b', 6]], winnerOf(board, 1), true);
  assert.deepEqual(order(best).slice(0, 2), ['finale b', 'winner b']);
});

test('nobody known to have won: the last killer, and no result', () => {
  const f = film([...PLAYS, ['a', 6]], null, false);
  assert.deepEqual(order(f).slice(0, 2), ['finale a', 'intro b']);
  assert.deepEqual(words(f), []);
});

test('skipping the final kill still tells the result, once', () => {
  const f = film([...PLAYS, ['a', 6]], 'a', true, 1.5);
  assert.deepEqual(order(f), ['finale a', 'intro b', 'potg b', 'outro b']);
  assert.deepEqual(words(f), ['intro victory']);
});

test('the results stand on an empty map, and only they do', () => {
  const now = { over: false, filming: false, results: false, watching: false };
  assert.equal(mapIsEmpty(now), false, 'in the match');
  assert.equal(mapIsEmpty({ ...now, over: true, filming: true }), false, 'the replays have their own');
  assert.equal(mapIsEmpty({ ...now, over: true }), true, 'before the row is there');
  assert.equal(mapIsEmpty({ ...now, over: true, filming: true, results: true }), true, 'over the last picture of the replay');
  assert.equal(mapIsEmpty({ ...now, over: true, watching: true }), false, 'a spectator goes on watching');
});

test('the final standings count the frag that ended the match', () => {
  let told: [number, Record<string, number>] | null = null;
  const net: NetClient = new NetClient({ url: '', name: '', roomId: '', events: { onVoteStart: () => { told = [net.localFrags, Object.fromEntries(net.roster().map((r) => [r.id, r.frags]))]; } } as unknown as NetEvents });
  const hear = (m: object) => (net as unknown as { handle(m: object): void }).handle(m);
  const at = (id: string, frags: number) => ({ id, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, frags, deaths: 0, invulnMs: 0, ping: 0 });
  net.clientId = 'me';
  hear({ type: 'meta', players: [{ id: 'me', name: 'me' }, { id: 'a', name: 'a' }, { id: 'b', name: 'b' }] });
  hear({ type: 'state', t: 1000, players: [at('me', 2), at('a', 7), at('b', 7)], resumeAt: 0 });
  hear({ type: 'vote-start', options: [], endsAt: 0, durationMs: 0, winnerId: 'a', standings: [{ id: 'a', frags: 8, deaths: 0 }, { id: 'b', frags: 7, deaths: 1 }, { id: 'me', frags: 2, deaths: 0 }] });
  assert.deepEqual(told, [2, { a: 8, b: 7 }]);
});

test('what somebody wears on their card is known before they first kill you, and stays the same after', () => {
  const r = new MatchRecorder();
  const looks = { card: { d: 'card.koi' }, cardBorder: { d: 'border.rope' }, cardFx: { d: 'cardfx.snow' }, emblem: { d: 'emblem.star' } };
  r.ensureProfile({ id: 'a', name: 'A', kind: 'net', team: null, looks } as unknown as Parameters<MatchRecorder['ensureProfile']>[0]);
  const parts = () => {
    const { style, border, fx, emblem } = starOf(r, 'a').card;
    return { style, border, fx, emblem };
  };
  const before = parts();
  assert.deepEqual(before, { style: 'card.koi', border: 'border.rope', fx: 'cardfx.snow', emblem: 'emblem.star' });
  r.setCard('a', { name: 'A', level: 9, stats: [], ...before } as unknown as Parameters<MatchRecorder['setCard']>[1]);
  assert.deepEqual(parts(), before);
});
