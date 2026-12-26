// The Plaza's games corner in the browser: who sits where, how they sit, and what others see of it.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { mapById } from '../src/game/arena-map-data';
import { compileClip, evalClip } from '../src/game/character/clip';
import { PoseSpec, solvePose } from '../src/game/character/pose';
import { B, Rig } from '../src/game/character/rig';
import { emoteStance } from '../src/game/emotes';
import { faceOf } from '../src/game/hub/board';
import { closeCasino, outOf } from '../src/game/hub/casino';
import { HubCornerNow, seatBefore, type CornerEvent } from '../src/game/hub/corner';
import { HUB_MAP, type HubClientMessage } from '../src/game/hub/protocol';
import { SEAT_POSES, type SeatPose } from '../src/game/hub/seat-poses';
import { seatShot, SeatView, Sitters } from '../src/game/hub/seating';
import { onPicture, type Shot } from '../src/game/hub/trade-view';
import { clearLine } from '../src/game/replay-camera';
import type { Vec3 } from '../src/game/types';

const map = mapById(HUB_MAP);
const seats = map.hub!.seats!;
const inside = (p: Vec3) => map.boxes.find((b) => p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z);
const ME = 'me', YOU = 'you';

function corner() {
  const c = new HubCornerNow();
  const sent: HubClientMessage[] = [], heard: CornerEvent[] = [];
  c.on((e) => heard.push(e));
  c.plug((m) => sent.push(m), ME);
  return { c, sent, heard };
}

describe('who sits where', () => {
  it('all of it on arriving, then only news', () => {
    const { c, heard } = corner();
    assert.equal(c.now.open, false, 'shut until the server says otherwise');
    c.hear({ type: 'hub-corner', open: true, seats: [{ seat: 3, who: YOU }], pots: { popcorn: 900, double: 50 } });
    c.hear({ type: 'hub-corner', seats: [{ seat: 3, who: YOU, on: true }, { seat: 4, who: 'x' }], pots: { double: 60 } });
    assert.deepEqual([...c.now.seats], [[3, { who: YOU, on: true }], [4, { who: 'x', on: false }]]);
    assert.deepEqual(c.now.pots, { popcorn: 900, double: 60 });
    c.hear({ type: 'hub-corner', seats: [{ seat: 3, who: null }] });
    assert.deepEqual([...c.now.seats.keys()], [4]);
    c.hear({ type: 'hub-corner', open: false });
    assert.equal(c.now.seats.size, 0);
    assert.deepEqual(heard, [], 'nothing of it was about you');
  });
  it('you: asked once, down when the server says so, up again', () => {
    const { c, sent, heard } = corner();
    c.hear({ type: 'hub-corner', open: true });
    c.stand();
    c.sit(5, 1_000);
    c.sit(5, 1_100);
    assert.deepEqual(sent, [{ type: 'hub-sit', seat: 5 }]);
    assert.equal(c.now.mine, null);
    c.hear({ type: 'hub-sit-no', seat: 5, why: 'taken' });
    c.sit(6, 1_200);
    c.hear({ type: 'hub-corner', seats: [{ seat: 6, who: ME }] });
    assert.equal(c.now.mine, 6);
    c.sit(7, 9_000);
    c.stand();
    c.hear({ type: 'hub-corner', seats: [{ seat: 6, who: null }] });
    assert.deepEqual(sent.slice(1), [{ type: 'hub-sit', seat: 6 }, { type: 'hub-stand' }]);
    assert.deepEqual(heard.map((e) => e.kind), ['no', 'sit', 'up']);
  });
  it('a win says whose it is; a lost connection gets you up', () => {
    const { c, heard } = corner();
    c.hear({ type: 'hub-corner', open: true, seats: [{ seat: 1, who: ME }, { seat: 2, who: YOU }] });
    c.hear({ type: 'hub-corner', wins: [{ seat: 2, who: YOU, name: 'Y', what: 'big', coins: 90 }, { seat: 1, who: ME, name: 'M', what: 'win' }] });
    assert.deepEqual(heard.map((e) => (e.kind === 'win' ? e.yours : e.kind)), ['sit', false, true]);
    c.gone(YOU);
    assert.deepEqual([...c.now.seats.keys()], [1]);
    c.unplug();
    assert.deepEqual([heard.at(-1), c.now.mine, c.now.open], [{ kind: 'up', seat: 1 }, null, false]);
  });
});

it('switched off in the settings: shut, you get up, no win is told; on again, all of it is there', () => {
  const { c, sent, heard } = corner();
  c.hear({ type: 'hub-corner', open: true, seats: [{ seat: 1, who: ME }, { seat: 2, who: YOU }], pots: { popcorn: 5 } });
  c.show(false);
  assert.deepEqual([c.now.open, c.now.seats.size, c.now.mine, c.now.pots, sent.at(-1)], [false, 0, null, {}, { type: 'hub-stand' }]);
  c.hear({ type: 'hub-corner', seats: [{ seat: 1, who: null }], wins: [{ seat: 2, who: YOU, name: 'Y', what: 'jackpot', coins: 900 }], pots: { popcorn: 7 } });
  assert.deepEqual(heard.map((e) => e.kind), ['sit', 'up']);
  c.show(true);
  assert.deepEqual([c.now.open, [...c.now.seats.keys()], c.now.pots], [true, [2], { popcorn: 7 }]);
});

describe('which machine you mean', () => {
  const from = (n: number, back: number, turn = 0, taken = new Map<number, unknown>()) => {
    const s = seats[n];
    return seatBefore({ x: s.x + Math.sin(s.yaw) * back, y: s.y, z: s.z + Math.cos(s.yaw) * back }, s.yaw + turn, seats, taken, map.boxes, null);
  };
  it('the one before you, for every seat; not with your back to it, not from far away', () => {
    for (const n of seats.keys()) {
      assert.equal(from(n, 0.7), n, `seat ${n}`);
      assert.notEqual(from(n, 0.9, Math.PI), n, `seat ${n} from behind`);
    }
    const others = new Map([...seats.keys()].slice(1).map((n) => [n, 1]));
    assert.equal(from(0, 2, 0, others), 0);
    assert.equal(from(0, 2.6, 0, others), null);
  });
  it('one that is taken is none', () => {
    const s = seats[2];
    assert.notEqual(seatBefore({ x: s.x, y: 0, z: s.z }, s.yaw, seats, new Map([[2, 1]]), map.boxes, null), 2);
  });
});

describe('others see it', () => {
  const now = (on: boolean, who = YOU) => ({ open: true, pots: {}, mine: null, seats: new Map([[2, { who, on }]]) });
  it('a step to the seat without a jump, then they sit, play, win', () => {
    const all = new Sitters();
    const s = seats[2];
    const at = { x: s.x + 1.5, y: 0, z: s.z + 0.5, yaw: 2 };
    all.step({ ...now(false), seats: new Map() }, seats, () => null, 0.016);
    let was = { ...at };
    for (let i = 0; i < 60; i++) {
      all.step(now(false), seats, () => at, 0.016);
      const { pos } = all.of(YOU)!;
      assert.ok(Math.hypot(pos.x - was.x, pos.z - was.z) < 0.1, `jumps at ${i}`);
      was = { ...pos, yaw: 0 };
    }
    const sitter = all.of(YOU)!;
    assert.deepEqual(sitter.pos, { x: s.x, y: s.y, z: s.z });
    assert.ok(Math.abs(Math.cos(sitter.yaw) - Math.cos(s.yaw)) < 1e-9);
    assert.equal(sitter.pose, 'seat');
    all.step(now(true), seats, () => at, 0.016);
    assert.equal(sitter.pose, 'seat-play');
    sitter.won('jackpot');
    sitter.won('win');
    assert.equal(sitter.pose, 'seat-cheer', 'a small win does not end a large one');
    for (let i = 0; i < 200; i++) all.step(now(true), seats, () => at, 0.016);
    assert.equal(sitter.pose, 'seat-play');
    all.step({ ...now(false), seats: new Map() }, seats, () => at, 0.016);
    assert.equal(all.of(YOU), null);
  });
  it('whoever sat there before you came just sits', () => {
    const all = new Sitters();
    all.step(now(false), seats, () => ({ x: 0, y: 0, z: 0, yaw: 0 }), 0.016);
    assert.deepEqual(all.of(YOU)!.pos, { x: seats[2].x, y: seats[2].y, z: seats[2].z });
  });
});

describe('how they sit', () => {
  const rig = new Rig(new THREE.Object3D());
  const pose = (name: SeatPose, t: number) => {
    const spec = new PoseSpec();
    emoteStance(spec);
    evalClip(compileClip(SEAT_POSES[name]), t, spec);
    solvePose(rig, spec);
    return (bone: number) => rig.modelPos(bone, new THREE.Vector3());
  };
  for (const name of Object.keys(SEAT_POSES) as SeatPose[]) {
    it(`${name}: on the stool, feet on the floor, hands before the cabinet and not in it`, () => {
      const { duration } = SEAT_POSES[name];
      for (let t = 0; t <= duration; t += duration / 40) {
        const p = pose(name, t);
        for (const b of [B.handL, B.handR, B.footL, B.footR]) assert.ok(p(b).z > -0.72, `${b} at ${p(b).z.toFixed(2)}, ${t.toFixed(2)} s`);
        for (const b of [B.footL, B.footR]) assert.ok(p(b).y > 0.07 && p(b).y < (name === 'seat-cheer' ? 0.2 : 0.13), `foot at ${p(b).y.toFixed(3)}, ${t.toFixed(2)} s`);
        const hip = p(B.thighL).y;
        assert.ok(name.startsWith('seat') ? Math.abs(hip - 0.57) < 0.04 : hip > 0.8, `hip at ${hip.toFixed(2)}`);
      }
    });
  }
});

describe('the picture of you there', () => {
  it('at every seat: never in a wall, you and the machine in it', () => {
    for (const [n, s] of seats.entries()) {
      const shot = seatShot(s, map.boxes);
      assert.ok(!inside(shot.at), `seat ${n}: in a wall`);
      const head = { x: s.x, y: s.y + 1.5, z: s.z };
      assert.ok(clearLine(map.boxes, shot.at, head), `seat ${n}: something before your head`);
      for (const p of [head, s.screen ?? { x: s.x - Math.sin(s.yaw) * 0.75, y: s.y + 1.2, z: s.z - Math.cos(s.yaw) * 0.75 }]) {
        const at = onPicture(p, shot, 16 / 9);
        assert.ok(at && at.x > 0.1 && at.x < 0.9 && at.y > 0.05 && at.y < 0.95, `seat ${n}: ${JSON.stringify(at)}`);
      }
    }
  });
  it('goes there and back in one go, never through a wall', () => {
    for (const s of seats) {
      const eye: Shot = { at: { x: s.x + Math.sin(s.yaw), y: 1.62, z: s.z + Math.cos(s.yaw) }, yaw: s.yaw, pitch: 0, fov: 74 };
      const you: Shot = { ...eye, at: { x: s.x, y: 1.62, z: s.z } };
      const view = new SeatView();
      view.start(s, eye, map.boxes);
      let was = eye.at;
      for (let i = 0; i < 240; i++) {
        if (i === 120) view.on = false;
        const { at } = view.place(you, map.boxes, 1 / 60);
        assert.ok(!inside(at), `in a wall at ${i}`);
        assert.ok(Math.hypot(at.x - was.x, at.y - was.y, at.z - was.z) < 0.25, `jumps at ${i}`);
        was = at;
      }
      assert.ok(Math.hypot(was.x - you.at.x, was.y - you.at.y, was.z - you.at.z) < 0.01);
    }
  });
});

it('the closed hall has no seats, and its doors are walls', () => {
  const shut = closeCasino(map);
  assert.equal(shut.hub!.seats, undefined);
  assert.equal(shut.boxes.length, map.boxes.length + map.hub!.casino!.shutters.length);
});

it('nobody is shut in: whoever is in there stands before it, and in nothing', () => {
  const { boxes, hub } = closeCasino(map);
  const { room } = map.hub!.casino!;
  for (let x = room.min.x; x <= room.max.x; x += 0.5) for (const z of [room.min.z + 0.5, room.max.z, room.max.z + 0.4]) {
    const p = outOf(hub!.casino ?? map.hub!.casino!, { x, y: 0, z }, boxes)!;
    assert.ok(p.z > room.max.z + 1);
    assert.ok(!boxes.some((b) => p.x > b.min.x - 0.4 && p.x < b.max.x + 0.4 && p.z > b.min.z - 0.4 && p.z < b.max.z + 0.4 && b.max.y > 0.1 && b.min.y < 1.8), `in something at ${p.x}, ${p.z}`);
  }
  assert.equal(outOf(map.hub!.casino!, { x: 0, y: 0, z: 20 }, boxes), null);
});

it('the board at the gate: wins, else who plays where, else the name of the place', () => {
  const [win, top] = [{ name: 'Ann', game: 'mines', coins: 1_250 }, { name: 'Bo', game: 'popcorn', coins: 412.4, jackpot: true as const }];
  assert.deepEqual(faceOf([top, win], null), { title: 'BIG WINS', lines: [['Bo', 'Popcorn', '412', true], ['Ann', 'The Minefield', '1,250', undefined]] });
  const room = (mode: string, players: string[], more: number, ranked = false) => ({ id: mode, mode, mapId: 'plaza', players, more, bots: 3, seats: 8, ranked, join: true });
  const now = { type: 'hub-board' as const, online: 9, here: 2, searching: 0, rooms: [room('ffa', ['Ann'], 0), room('duel', ['Ann', 'Bo'], 0, true), room('teams', [], 5)] };
  for (const none of [[], null]) {
    const { title, lines } = faceOf(none, now);
    assert.deepEqual([title, lines.map(([mode, , n]) => [mode, n])], ['NOW PLAYING', [['Team match', '5'], ['Ranked', '2'], ['Free for all', '1']]]);
    assert.deepEqual(faceOf(none, { ...now, rooms: [] }), faceOf(none, null));
    assert.deepEqual(faceOf(none, null), { title: 'DRIVE-IN', lines: [] });
  }
  assert.equal(faceOf(Array(9).fill(win), now).lines.length, 5);

  // The store: always the whole list; gone with the corner, for the setting too.
  const c = new HubCornerNow();
  c.hear({ type: 'hub-corner', open: true, last: [win] });
  c.hear({ type: 'hub-corner', pots: { popcorn: 5 } });
  assert.deepEqual(c.now.last, [win]);
  c.show(false);
  c.hear({ type: 'hub-corner', last: [top, win] });
  assert.deepEqual(c.now.last, []);
  c.show(true);
  assert.deepEqual(c.now.last, [top, win]);
  c.hear({ type: 'hub-corner', open: false });
  assert.deepEqual(c.now.last, []);
});

it('shut by the server: nothing of the machines gets out, whatever else arrives', () => {
  const c = new HubCornerNow();
  const told: CornerEvent[] = [];
  c.on((e) => told.push(e));
  c.plug(() => {}, 'me');
  const news = { type: 'hub-corner', seats: [{ seat: 1, who: 'you', on: true }], pots: { popcorn: 5 }, wins: [{ who: 'you', game: 'popcorn', times: 900, coins: 9000 }], last: [{ name: 'You', game: 'popcorn', coins: 9000 }] } as const;
  const hear = () => c.hear({ ...news, seats: [...news.seats], wins: [...news.wins], last: [...news.last] } as Parameters<typeof c.hear>[0]);
  const empty = () => assert.deepEqual([c.now.open, c.now.seats.size, c.now.pots, c.now.last, told], [false, 0, {}, [], []]);
  hear(); // before its first word
  empty();
  c.hear({ type: 'hub-corner', open: false });
  hear();
  empty();
  // Opened while you are there: all of it comes with the word, and the rest counts again.
  c.hear({ type: 'hub-corner', open: true, pots: { popcorn: 7 } });
  hear();
  assert.deepEqual([c.now.open, c.now.seats.size, c.now.pots, c.now.last.length, told.map((e) => e.kind)], [true, 1, { popcorn: 5 }, 1, ['win']]);
  // Shut with you in a seat: you are up.
  c.hear({ type: 'hub-corner', seats: [{ seat: 0, who: 'me' }] });
  assert.equal(c.now.mine, 0);
  c.hear({ type: 'hub-corner', open: false });
  assert.deepEqual([c.now.mine, c.now.seats.size, told.map((e) => e.kind)], [null, 0, ['win', 'sit', 'up']]);
});
