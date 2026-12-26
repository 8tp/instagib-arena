// The numbers on /movement, measured again with the game's own player. If this
// fails, the movement has changed: correct server/pages/movement.ts, then run
// scripts/page-dates.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { ArenaMap } from '../src/game/arena-map-data';
import { TICK_DT } from '../src/game/constants';
import { MOVE } from '../src/game/move-tuning';
import { Player } from '../src/game/player';
import type { InputState } from '../src/game/types';
import { MOVES, STRAFE } from '../server/pages/movement';

const NONE: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const field = { boxes: [{ min: { x: -900, y: -1, z: -900 }, max: { x: 900, y: 0, z: 900 } }] } as unknown as ArenaMap;
const speed = (p: Player) => Math.hypot(p.vel.x, p.vel.z);

function runner(): Player {
  const p = new Player({ x: 0, y: 0.001, z: 0 });
  p.holdToHop = false;
  for (let i = 0; i < 80; i++) p.step({ ...NONE, forward: true }, TICK_DT, field);
  return p;
}

// From the first press to the landing.
function fly(keys: (i: number, p: Player) => Partial<InputState>, pitch = 0) {
  const p = runner();
  p.pitch = pitch;
  const from = p.pos.z;
  let high = 0;
  let up = false;
  for (let i = 0; i < 600; i++) {
    p.step({ ...NONE, forward: true, ...keys(i, p) }, TICK_DT, field);
    high = Math.max(high, p.pos.y);
    if (!p.onGround) up = true;
    else if (up) return { far: Math.abs(p.pos.z - from), high };
  }
  throw new Error('never landed');
}
const near = (got: number, said: number, slack: number, what: string) => assert.ok(Math.abs(got - said) <= slack, `${what}: the page says ${said}, measured ${got.toFixed(2)}`);
const atTop = (i: number, p: Player) => i > 6 && p.vel.y < 0 && p.airJumpsLeft > 0;

test('how far and how high each move goes', () => {
  const measured = {
    jump: fly((i) => ({ jumpPressed: i === 0 })),
    double: fly((i, p) => ({ jumpPressed: i === 0 || atTop(i, p) })),
    dash: fly((i) => ({ dashPressed: i === 0, jumpPressed: i === 1 })),
    dashDouble: fly((i, p) => ({ dashPressed: i === 0, jumpPressed: i === 2 || atTop(i, p) })),
    boost: fly((i) => ({ boostPressed: i === 0 }), -1.55),
  };
  for (const m of MOVES) {
    near(measured[m.id].far, m.far, 0.3, `${m.name}, far`);
    near(measured[m.id].high, m.high, 0.1, `${m.name}, high`);
  }
});

function strafe(turn: number): number[] {
  const p = runner();
  const at: number[] = [];
  let side = 1;
  for (let i = 0; i < 64 * 12 && at.length < STRAFE.speeds.length; i++) {
    const landed = p.onGround;
    if (landed) {
      at.push(speed(p));
      side = -side;
    }
    p.yaw -= side * ((turn * Math.PI) / 180) * TICK_DT;
    p.step({ ...NONE, jumpPressed: landed, right: side > 0, left: side < 0 }, TICK_DT, field);
  }
  return at;
}

test('strafe-jumping: speed at each landing', () => {
  strafe(STRAFE.turn).forEach((v, i) => near(v, STRAFE.speeds[i], 0.15, `hop ${i}`));
  const last = STRAFE.speeds.length - 1;
  const gain = (turn: number) => strafe(turn)[last] - 10;
  near(gain(75) / gain(STRAFE.turn), 0.5, 0.12, 'half the turn, share of the gain');
});

test('the ground eats speed, a wall-jump keeps it, a boost carries highest', () => {
  const p = runner();
  p.vel.z = -18;
  p.step({ ...NONE, jumpPressed: true }, TICK_DT, field);
  while (!p.onGround) p.step(NONE, TICK_DT, field);
  for (let i = 0; i < 4; i++) p.step(NONE, TICK_DT, field); // 4 ticks = 1/16 s
  near(speed(p), 12, 0.3, 'after a sixteenth of a second on the ground');
  assert.equal(MOVE.wallKeep, 0.93);
  let best = { far: 0, high: 0 };
  for (const pitch of [-1.55, -1, -0.8, -0.6]) {
    const f = fly((i, q) => ({ jumpPressed: i === 0 || (i > 20 && atTop(i, q)), boostPressed: i === 5 }), pitch);
    best = { far: Math.max(best.far, f.far), high: Math.max(best.high, f.high) };
  }
  near(best.high, 15, 1, 'jump, boost, jump: high');
  near(best.far, 48.5, 2, 'jump, boost, jump: far');
});
