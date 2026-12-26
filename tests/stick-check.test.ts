// The server's look at the stick behind a view (server/stick-check.ts): honest players with
// every odd stick are never doubted, and what does it notice when the view is turned by
// something else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StickCheck } from '../server/stick-check';
import { decodePos, encodePosTick, toView } from '../src/game/netcodec';
import { NO_PULL, PULL, readStrength, type Strength } from '../src/game/pull';
import { DEFAULT_STICK, stickLook, stickState, type StickSettings } from '../src/game/stick-look';
import { Assist, type Mark } from '../src/pad/assist';
import { Trail } from '../src/pad/trail';

const TICK = 1 / 64;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Stick = (t: number, rnd: () => number) => { x: number; y: number };
type Play = {
  stick: Stick;
  settings?: Partial<StickSettings>;
  strength?: Strength;
  fps?: number;
  shaky?: number; // how uneven the frames are
  secs?: number;
  zoom?: (t: number) => number;
  level?: (t: number) => boolean;
  lost?: number; // the share of uploads that never arrive
  silent?: (t: number) => boolean; // the page says nothing about the stick (a mouse was moved, they are dead)
  // A cheat: what really turns the view, and what it says about the stick.
  hand?: (t: number, dt: number, rnd: () => number) => { yaw: number; pitch: number } | null;
  claim?: (yaw: number, pitch: number, dt: number) => { x: number; y: number };
  shots?: (yaw: number, pitch: number, n: number) => { yaw: number; pitch: number };
};

// What the page does (hands.ts, game.ts) and what the server does with it.
function play(p: Play, seed = 1): StickCheck {
  const rnd = dice(seed);
  const s: StickSettings = { ...DEFAULT_STICK, ...p.settings };
  const strength = p.strength ?? PULL;
  const check = new StickCheck();
  check.fresh(strength);
  check.set(s);
  const help = new Assist();
  const trail = new Trail();
  const st = stickState();
  const mark: Mark = { id: 'a', x: 0, y: 0, z: -12 };
  const eye = { x: 0, y: 1.6, z: 0 };
  let yaw = 0;
  let pitch = 0;
  let tick = 0;
  let owed = 0;
  let shots = 0;
  let sent = { yaw: 0, pitch: 0, tick: 0, moved: false };
  for (let t = 0; t < (p.secs ?? 60);) {
    const dt = Math.min(0.1, (1 / (p.fps ?? 144)) * (1 + (p.shaky ?? 0.2) * (rnd() * 2 - 1)));
    t += dt;
    // Somebody is always right at the crosshair and never still: the most help there is.
    const off = yaw + 0.03 * Math.sin(t * 2.1);
    mark.x = -Math.sin(off) * 12;
    mark.z = -Math.cos(off) * 12;
    mark.y = 0.4 * Math.sin(t);
    const zoom = p.zoom?.(t) ?? 0;
    const at = p.stick(t, rnd);
    stickLook(st, at.x, at.y, s, zoom, dt);
    help.step({ eye, yaw, pitch, marks: [mark], n: 1, sees: () => true, strength }, st.yaw, st.pitch, Math.min(1, Math.hypot(at.x, at.y)), 1, dt);
    let [right, down] = [help.yaw, help.pitch];
    const level = p.level?.(t) ?? false;
    if (level) down += pitch * (1 - Math.exp(-22 * dt));
    const cheat = p.hand?.(t, dt, rnd);
    if (cheat) {
      right += cheat.yaw;
      down += cheat.pitch;
    }
    if (p.silent?.(t)) trail.drop();
    else {
      const c = cheat && p.claim ? p.claim(cheat.yaw, cheat.pitch, dt) : at;
      trail.add(c.x, c.y, zoom, dt, level);
    }
    yaw = wrap(yaw - right);
    pitch = Math.max(-1.55, Math.min(1.55, pitch - down));
    owed += dt;
    for (; owed >= TICK; owed -= TICK) {
      tick++;
      if (tick % 80 === 0) {
        const aim = p.shots?.(yaw, pitch, shots++) ?? { yaw, pitch };
        check.fired(-Math.sin(aim.yaw) * Math.cos(aim.pitch), Math.sin(aim.pitch), -Math.cos(aim.yaw) * Math.cos(aim.pitch));
      }
      // Nothing changed: nothing is sent, but for one upload that says so and a heartbeat.
      const stick = trail.take();
      const moved = Math.abs(yaw - sent.yaw) > 0.001 || Math.abs(pitch - sent.pitch) > 0.001;
      if (!moved && !sent.moved && tick - sent.tick < 32) continue;
      const held = tick - sent.tick > 1;
      sent = { yaw, pitch, tick, moved };
      const m = decodePos(toView(encodePosTick(0, 0, 0, yaw, pitch, tick, 0, stick)))!;
      if (rnd() < (p.lost ?? 0)) continue;
      check.look(m.tick!, m.yaw, m.pitch, m.stick, 0.15, held);
    }
  }
  return check;
}

// A thumb: goes somewhere, stays a while, trembles, lets go.
function thumb(quick = 0.05, tremble = 0.03, most = 1): Stick {
  let [x, y, tx, ty, next, was] = [0, 0, 0, 0, 0, 0];
  return (t, rnd) => {
    const dt = t - was;
    was = t;
    if (t > next) {
      next = t + 0.08 + rnd() * 0.5;
      const far = rnd() < 0.25 ? 0 : rnd() < 0.3 ? most : rnd() * most;
      const way = rnd() * 2 * Math.PI;
      [tx, ty] = [Math.cos(way) * far, Math.sin(way) * far * 0.5];
    }
    const k = 1 - Math.exp(-dt / quick);
    x += (tx - x) * k;
    y += (ty - y) * k;
    return { x: Math.max(-1, Math.min(1, x + (rnd() - 0.5) * tremble)), y: Math.max(-1, Math.min(1, y + (rnd() - 0.5) * tremble)) };
  };
}
const HIGH: Partial<StickSettings> = { turn: 600, tilt: 480, edge: 300, edgeWait: 0, edgeRise: 0, dead: 0, full: 0.6, zoom: 1 };
const SLOWER: Strength = { pull: 0.25, slow: 0.25 };

test('an honest stick is never doubted, however odd it is', () => {
  const sticks: [string, () => Play][] = [
    ['an ordinary one', () => ({ stick: thumb() })],
    ['one that drifts', () => ({ stick: (() => { const h = thumb(); return (t, r) => { const p = h(t, r); return { x: Math.min(1, p.x + 0.16), y: p.y - 0.07 }; }; })() })],
    ['a worn one that trembles', () => ({ stick: thumb(0.05, 0.14, 0.93) })],
    ['one that is all or nothing', () => ({ stick: thumb(0.0001, 0) })],
    ['one held against the edge and trembling there', () => ({ stick: (t, r) => ({ x: Math.sin(t / 3) > 0 ? 0.9 + r() * 0.06 : -(0.9 + r() * 0.06), y: 0 }) })],
    ['a very quick thumb', () => ({ stick: thumb(0.012, 0.02) })],
    ['upside down', () => ({ stick: thumb(), settings: { invert: true } })],
    ['zooming in and out', () => ({ stick: thumb(), zoom: (t) => Math.max(0, Math.min(1, Math.sin(t * 3) * 4)) })],
    ['Center view all the time', () => ({ stick: thumb(), level: (t) => t % 2 < 0.25 })],
    ['looking straight up', () => ({ stick: (t, r) => ({ x: Math.sin(t) * 0.7, y: -0.9 + r() * 0.05 }) })],
    ['a mouse in between, a death, the pause menu', () => ({ stick: thumb(), silent: (t) => t % 5 < 1.2 })],
    ['uploads that get lost', () => ({ stick: thumb(), lost: 0.05 })],
  ];
  let most = 0;
  for (const [what, make] of sticks) {
    for (const fps of [30, 60, 144, 360]) {
      for (const [how, settings] of [['as it comes', {}], ['as quick as it goes', HIGH]] as const) {
        for (const strength of [PULL, SLOWER, NO_PULL]) {
          const p = make(); // a thumb remembers where it was
          const c = play({ ...p, fps, strength, settings: { ...settings, ...p.settings }, shaky: 0.5, secs: 40 }, fps + 3);
          most = Math.max(most, c.worst);
          if (!process.env.SHOW) assert.equal(c.out, false, `${what}, ${fps} frames, ${how}, slower ${strength.slow}: ${c.worst.toFixed(2)} was left over`);
          if (process.env.SHOW) console.log(what, fps, how, strength.slow, 'rounds', c.rounds, 'worst', c.worst.toFixed(3), c.out);
          else assert.ok(c.rounds > 3, `${what}: there was something to look at`);
        }
      }
    }
  }
  assert.ok(most < 0.1, `there is room left: ${most.toFixed(2)} at most`);
});

// A mouse, roughly: quick swipes with nothing in between.
const mouse = (): NonNullable<Play['hand']> => {
  let [x, y, left] = [0, 0, 0];
  return (_t, dt, rnd) => {
    left -= dt;
    if (left < -0.25) {
      left = 0.12;
      [x, y] = [(rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.2];
    }
    return left > 0 ? { yaw: (x * dt) / 0.12, pitch: (y * dt) / 0.12 } : { yaw: 0, pitch: 0 };
  };
};
const still: Stick = () => ({ x: 0, y: 0 });

test('a view that a mouse turns while a stick is claimed is noticed soon', () => {
  const lazy = play({ stick: still, hand: mouse(), secs: 30 });
  assert.equal(lazy.out, true, 'nothing said about the stick');
  const rough = play({ stick: thumb(), hand: mouse(), secs: 30 });
  assert.equal(rough.out, true, 'some stick or other claimed');
});

test('nobody turns quicker than the quickest stick', () => {
  // Swipes of 25° in two frames, and the stick that would come closest is claimed.
  let left = 0;
  const c = play({
    stick: still, settings: HIGH, secs: 40,
    hand: (_t, dt, rnd) => {
      left -= dt;
      if (left < -0.3) { left = 0.012; return { yaw: (rnd() < 0.5 ? -1 : 1) * 0.44, pitch: 0 }; }
      return { yaw: 0, pitch: 0 };
    },
    claim: (yaw) => ({ x: Math.sign(yaw), y: 0 }),
  });
  assert.equal(c.out, true);
});

test('shots that leave another way than the view are noticed', () => {
  const c = play({ stick: thumb(), secs: 40, shots: (yaw, pitch) => ({ yaw: yaw + 0.2, pitch }) });
  assert.equal(c.out, true);
});

test('told as it is: a stick made up to fit a mouse passes, as long as a stick could do it', () => {
  // Somebody changed the page. This check can't see it; what it gets them is in the bench.
  const s = { ...DEFAULT_STICK, ...HIGH, curve: [0.3, 0.7] as const };
  const c = play({
    stick: still, settings: s, secs: 30, hand: mouse(),
    claim: (yaw, pitch, dt) => {
      const [x, y] = [yaw / dt / ((s.turn * Math.PI) / 180), pitch / dt / ((s.tilt * Math.PI) / 180)];
      return { x: Math.max(-1, Math.min(1, x * s.full)), y: Math.max(-1, Math.min(1, y * s.full)) };
    },
  });
  assert.equal(c.out, false);
});

test('it looks without any help too, and a new match believes everybody again', () => {
  assert.equal(play({ stick: still, hand: mouse(), secs: 30, strength: NO_PULL }).out, true);
  const c = play({ stick: still, hand: mouse(), secs: 30 });
  assert.equal(c.out, true);
  const again = new StickCheck();
  again.carry(c);
  assert.equal(again.out, true, 'the same match under a new connection');
  again.fresh(PULL);
  assert.equal(again.out, false);
});

test('the numbers from outside are kept in bounds', () => {
  assert.deepEqual(readStrength(undefined, NO_PULL), { pull: 0, slow: 0 });
  assert.deepEqual(readStrength({ pull: 9, slow: -1 }, PULL), { pull: 0.4, slow: 0 });
  assert.deepEqual(readStrength({ pull: 'x', slow: NaN }, PULL), PULL);
});
