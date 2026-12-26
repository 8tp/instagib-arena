// The browser's side of a case battle (src/game/hub/battle-talk.ts) against the server's real
// rules (server/hub-battle.ts), without sockets; and what is shown when (battle-beats.ts), and
// where the two are drawn (battle-stand.ts).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, mock, test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv('hub-battle-talk');
const { HubBattles } = await import('../server/hub-battle');
const { sqlite } = await import('../server/sqlite');
const { HubBattle } = await import('../src/game/hub/battle-talk');
const { BEAT, beatAt, coversNames, knownAt, spunAt, cuesOf } = await import('../src/game/hub/battle-beats');
const { APART, BattleStands, groundFor, poseOf } = await import('../src/game/hub/battle-stand');
const { wholeView } = await import('../src/game/hub/trade-view');
const { PLAZA } = await import('../src/game/maps/plaza');
const { clearLine } = await import('../src/game/replay-camera');
const { HUB_BATTLE } = await import('../src/game/hub/protocol');
const { fairDouble, player, things } = await import('./helpers/battle');
import type { BattleEvent } from '../src/game/hub/battle-talk';
import type { HubBattleSeen, HubClientMessage, HubServerMessage } from '../src/game/hub/protocol';
import type { AABB, Vec3 } from '../src/game/types';

const PING = 40; // ms, each way
type Side = { talk: InstanceType<typeof HubBattle>; sent: HubClientMessage[]; events: BattleEvent[]; id: string };
const sides: Record<string, Side> = {};
let server: InstanceType<typeof HubBattles>;
let ahead = 0; // the server's clock, of the browser's
const now = () => Date.now() + ahead;
const kinds = (s: Side) => s.events.map((e) => (e.kind === 'theirs' ? `theirs ${e.what}` : e.kind));
const agrees = (s: Side) => s.sent.filter((m) => m.type === 'hub-battle-agree');

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 }));
afterEach(() => mock.timers.reset());
after(() => sqlite.close());

const wait = (ms: number) => { for (let i = 0; i < ms; i += 20) { mock.timers.tick(20); server.tick(now()); } };
// a and b at the terms page, c looks on.
function sit(clock = 0): [Side, Side, Side] {
  ahead = clock;
  const fair = fairDouble();
  const hear = (conn: string, m: HubServerMessage) => void setTimeout(() => sides[conn].talk.hear(structuredClone(m)), PING);
  server = new HubBattles({
    send: hear, all: (_plaza, m) => { for (const c of 'abc') hear(c, m); }, friends: () => false, blocked: () => false, busy: () => {}, open: () => true,
    where: (conn) => ({ plaza: 'one', pos: { x: conn === 'a' ? 0 : 2, y: 0, z: 0 } }),
  });
  server.run(fair);
  const who = 'abc'.split('').map((conn) => {
    const id = player();
    const talk = new HubBattle();
    const s: Side = (sides[conn] = { talk, sent: [], events: [], id });
    talk.plug((m) => { s.sent.push(m); setTimeout(() => server.take(conn, { ...m }, now()), PING); }, now);
    talk.on((e) => s.events.push(e));
    return { conn, id, name: `Player ${conn}`, admin: false, verified: false, card: null };
  });
  assert.ok(server.begin(who[0], who[1], now()));
  wait(100);
  return [sides.a, sides.b, sides.c];
}
function fight(a: Side, b: Side): void {
  wait(HUB_BATTLE.waitMs + 100);
  a.talk.agree(a.talk.now.terms!.no);
  b.talk.agree(b.talk.now.terms!.no);
  wait(200);
}

test('new terms: both see the same, whose they are, and nobody has agreed any more', () => {
  const [a, b] = sit();
  assert.deepEqual([a.talk.now.terms!.rounds, kinds(a), kinds(b)], [3, ['open'], ['open']]);
  wait(HUB_BATTLE.waitMs);
  a.talk.agree(a.talk.now.terms!.no);
  wait(200);
  assert.deepEqual([a.talk.now.terms!.you, b.talk.now.terms!.they, kinds(b).at(-1)], [true, true, 'theirs agree']);
  b.talk.change('weapon', 5);
  wait(200);
  assert.deepEqual([a.talk.now.terms!.caseId, a.talk.now.terms!.rounds, a.talk.now.terms!.you, kinds(a).at(-1)], ['weapon', 5, false, 'theirs terms']);
  const n = b.sent.length;
  b.talk.change('weapon', 5); // the same again
  assert.equal(b.sent.length, n);
});

test('Agree: only to what is on the page, not before the wait, and it can be taken back', () => {
  const [a, b] = sit();
  const { no } = a.talk.now.terms!;
  a.talk.agree(no);
  assert.equal(agrees(a).length, 0, 'the wait is not over');
  wait(HUB_BATTLE.waitMs);
  b.talk.change('vault', 1);
  wait(200);
  a.talk.agree(no); // held while they changed it
  assert.equal(agrees(a).length, 0, 'agreed to terms that are gone');
  wait(HUB_BATTLE.waitMs);
  a.talk.agree(a.talk.now.terms!.no);
  wait(200);
  assert.ok(b.talk.now.terms!.they);
  a.talk.back();
  wait(200);
  assert.deepEqual([b.talk.now.terms!.they, kinds(b).at(-1)], [false, 'theirs back']);
});

test('a clock that is off changes nothing: Agree comes through by itself', () => {
  for (const clock of [-4_000, 0, 4_000]) {
    const [a, b] = sit(clock);
    fight(a, b);
    wait(1_000);
    assert.ok(a.talk.now.fight && b.talk.now.fight, `${clock}`);
  }
});

test('the show: what this browser agreed to is kept, and the things come at the end', () => {
  const [a, b, c] = sit();
  const { hash, caseId, rounds, first } = a.talk.now.terms!;
  fight(a, b);
  const f = a.talk.now.fight!;
  assert.deepEqual(f.agreed, { hash, caseId, rounds, first, mine: (agrees(a)[0] as { mine: string }).mine });
  assert.equal(a.talk.now.terms, null);
  assert.equal(b.talk.now.fight!.agreed!.first, !first);
  assert.ok(c.talk.now.seen.has(f.battle) && !c.talk.now.fight);
  wait(knownAt(f.startAt, 0) - BEAT.spins - now() - 200);
  assert.equal(c.talk.now.seen.get(f.battle)!.drops.length, 0, 'nothing is said before its reel begins');
  wait(400);
  assert.equal(c.talk.now.seen.get(f.battle)!.drops.length, 1);
  assert.equal(a.talk.now.got, false);
  wait(f.endAt - now() + 300);
  assert.ok(a.talk.now.got && b.talk.now.got && kinds(a).includes('got'));
  a.talk.leave();
  assert.deepEqual([a.talk.now.fight, kinds(a).at(-1), a.sent.some((m) => m.type === 'hub-battle-skip')], [null, 'over', false]);
  wait(6_000);
  assert.equal(c.talk.now.seen.size, 0);
});

test('skipped: by the loser only for themselves; by the winner for all, and nothing falls twice', () => {
  let [a, b, c] = sit();
  fight(a, b);
  while (a.talk.now.fight!.won === 'both') { [a, b, c] = sit(); fight(a, b); } // a tie now and then: their numbers are real ones
  const id = a.talk.now.fight!.battle;
  const { won } = a.talk.now.fight!;
  const [win, lose] = won === 'you' ? [a, b] : [b, a];
  const beat = (s: Side) => { const f = s.talk.now.seen.get(id)!; return beatAt(f.startAt, f.rounds, now()); };
  lose.talk.skip();
  wait(300);
  assert.deepEqual([lose.talk.now.jump > 0, win.talk.now.jump, c.talk.now.seen.get(id)!.won], [true, 0, undefined]);
  win.talk.skip();
  wait(200);
  assert.ok(win.talk.now.got && lose.talk.now.got);
  assert.equal(beat(c).known, 3, 'whoever looks on sees what the last ones were');
  assert.ok(beat(c).t >= 0 && beat(c).t < 400);
  wait(BEAT.takes);
  assert.ok(beat(c).takes);
  assert.ok(things(win.id).length === 6 && !things(lose.id).length);
});

test('they leave, or the connection does: said once, and nothing stays open', () => {
  const [a, b] = sit();
  b.talk.close();
  wait(200);
  assert.deepEqual([a.talk.now.terms, a.events.at(-1)], [null, { kind: 'end', end: { type: 'hub-battle-end', id: (a.events.at(-1) as { end: { id: number } }).end.id, why: 'closed', by: 'they' }, name: 'Player b' }]);
  const [c] = sit();
  c.talk.unplug();
  assert.deepEqual([c.talk.now.terms, c.talk.now.seen.size, kinds(c)], [null, 0, ['open', 'end']]);
});

test('the beats: in order, and what is to be seen goes with them', () => {
  for (const rounds of HUB_BATTLE.rounds) {
    const cues = cuesOf(0, rounds);
    assert.deepEqual(cues.map((c) => c.at), cues.map((c) => c.at).sort((x, y) => x - y));
    for (const { at, what, round } of cues) {
      const [was, is] = [beatAt(0, rounds, at - 1), beatAt(0, rounds, at)];
      if (what === 'known') assert.deepEqual([was.known, is.known, is.round, is.t], [round, round + 1, round, 0]);
      if (what === 'spin') assert.deepEqual([spunAt(0, rounds, at - 1), spunAt(0, rounds, at)], [round, round + 1]);
      if (what === 'count') assert.deepEqual([was.counted, is.counted], [round, round + 1]);
      if (what === 'call') assert.deepEqual([was.called, is.called], [false, true]);
      if (what === 'take') assert.deepEqual([was.takes, is.takes], [false, true]);
      if (what === 'fall') assert.deepEqual([was.falls, is.falls], [round - 1, round]);
      if (what === 'spin') assert.ok(is.t < 0 && is.round === round);
    }
  }
  assert.ok(BEAT.fall < HUB_BATTLE.firstMs && BEAT.land + BEAT.keeps <= HUB_BATTLE.roundMs, 'the things of one round are over their heads when the next cases lie there');
  assert.ok(BEAT.takes + 1_000 < HUB_BATTLE.lastMs);
  // The names: to be read before the first round, between two of them and when it is said who won.
  const names = (ms: number) => !coversNames(0, 3, knownAt(0, 1) + ms);
  assert.deepEqual([names(-BEAT.fall), names(-BEAT.land), names(-BEAT.spins + 50), names(-50), names(BEAT.keeps - 50), names(BEAT.keeps + 50)], [false, true, false, false, false, true]);
  assert.ok(!coversNames(0, 3, 0) && !coversNames(0, 3, knownAt(0, 2) + BEAT.call));
});

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const FLOOR: AABB = { min: v(-50, -1, -50), max: v(50, 0, 50) };
const seen = (more: Partial<HubBattleSeen> = {}): HubBattleSeen => ({ id: 1, a: { id: 'a', name: 'A' }, b: { id: 'b', name: 'B' }, at: v(1, 0, 0), yaw: -Math.PI / 2, caseId: 'hat', rounds: 1, startAt: 0, drops: [], ...more });

test('the two are drawn apart, facing each other, and let go when they walk off or it is over', () => {
  const s = new BattleStands();
  const at = { a: v(0, 0, 0), b: v(2, 0, 0) };
  const all = new Map([[1, seen({ won: 'a', drops: [] })]]);
  const step = (id: 'a' | 'b', battles: ReadonlyMap<number, HubBattleSeen>, sec: number, clock = 0) => { let r = null; for (let t = 0; t < sec; t += 1 / 60) r = s.place(id, at[id], 0, battles, clock, [FLOOR], 1 / 60); return r; };
  const [a, b] = [step('a', all, 2)!, step('b', all, 2)!];
  assert.ok(Math.abs(b.pos.x - a.pos.x - APART) < 0.02 && Math.abs(a.pos.z) < 1e-6);
  assert.ok(Math.abs(a.yaw + Math.PI / 2) < 0.01 && Math.abs(b.yaw - Math.PI / 2) < 0.01, `${a.yaw} ${b.yaw}`);
  assert.equal(step('a', all, 0.02, knownAt(0, 0) + 100)!.pose, 'trade', 'nobody cheers before it is said');
  const poses = (ms: number) => [step('a', all, 0.02, knownAt(0, 0) + ms)!.pose, step('b', all, 0.02, knownAt(0, 0) + ms)!.pose];
  assert.deepEqual(poses(BEAT.call), ['trade', 'lost'], 'whoever has lost knows it at once');
  assert.deepEqual(poses(BEAT.arrives - 200), ['won', 'lost'], 'both arms are up when the first thing arrives');
  assert.deepEqual(poses(BEAT.call + 3_000), ['won', 'claps']);
  assert.equal(s.place('c', v(9, 0, 0), 0, all, 0, [FLOOR], 1 / 60), null);
  at.a = v(-1.5, 0, 0);
  assert.equal(step('a', all, 2), null, 'whoever walks off is drawn where they are');
  assert.equal(step('b', new Map(), 2), null);
  assert.deepEqual([poseOf(0, 1, knownAt(0, 0) + BEAT.call, 'both'), poseOf(0, 1, 1e6, 'both')], ['even', 'trade']);
});

test('no room for that: closer together, or somewhere beside it; without a floor they stay', () => {
  const wall: AABB = { min: v(2.4, 0, -30), max: v(2.8, 3, 30) };
  const here = { at: v(1, 0, 0), yaw: -Math.PI / 2 };
  const far = (g: ReturnType<typeof groundFor>) => g && Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z);
  assert.ok(Math.abs(far(groundFor(here, [FLOOR]))! - APART) < 1e-6);
  const beside = groundFor(here, [FLOOR, wall])!;
  assert.ok(beside.a.x < 2.1 && beside.b.x < 2.1 && far(beside)! > 2, JSON.stringify(beside));
  assert.equal(groundFor(here, []), null);
  const s = new BattleStands();
  let r = null;
  for (let i = 0; i < 120; i++) r = s.place('a', v(0, 0, 0), 0, new Map([[1, seen()]]), 0, [], 1 / 60);
  assert.ok(r && r.pos.x === 0 && Math.abs(r.yaw + Math.PI / 2) < 0.01, 'they turn, and that is all');
});

// Wherever two can stand in the Drive-in: both of them and both cases whole, nothing of the map before them.
test('on the whole lot nothing stands before a battle', () => {
  const { boxes, bounds } = PLAZA;
  const floor = (x: number, z: number) => boxes.reduce((t, b, i) => (i !== 1 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y <= 0.6 ? Math.max(t, b.max.y) : t), -9);
  const stands = (p: Vec3) => p.y > -0.5 && !boxes.some((o) => p.x > o.min.x - 0.3 && p.x < o.max.x + 0.3 && p.z > o.min.z - 0.3 && p.z < o.max.z + 0.3 && p.y + 1.8 > o.min.y && p.y + 0.3 < o.max.y);
  let n = 0, whole = 0, most = 0;
  for (let x = bounds.min.x + 1; x < bounds.max.x; x += 3.7) for (let z = bounds.min.z + 1; z < bounds.max.z; z += 3.7) for (const [turn, far] of [[0.1, 1.3], [1.3, 2], [2.4, 2.7]]) {
    const [a, b] = [v(x, floor(x, z), z), v(x + Math.cos(turn) * far, floor(x + Math.cos(turn) * far, z + Math.sin(turn) * far), z + Math.sin(turn) * far)];
    if (!stands(a) || !stands(b) || !clearLine(boxes, { ...a, y: a.y + 1.3 }, { ...b, y: b.y + 1.3 })) continue;
    const g = groundFor({ at: v((a.x + b.x) / 2, Math.min(a.y, b.y), (a.z + b.z) / 2), yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) }, boxes);
    const is = wholeView(g?.a ?? a, g?.b ?? b, boxes, 16 / 9).whole;
    n++;
    if (is > 0.999) whole++;
    if (is > 0.9) most++;
  }
  console.log(`${n} places: all of it ${whole}, nearly ${most - whole}`);
  assert.ok(n > 700 && whole > n * 0.98 && most > n * 0.99);
});
