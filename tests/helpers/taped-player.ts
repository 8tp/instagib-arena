// Somebody at a drill with real keys: runs, jumps, boosts and dashes about, turns
// to a robot and shoots, all in the game's own order (Game.simStep), and a tape of
// it. Not a good player, but one who does everything a hand can do.
import { RAIL_COOLDOWN, TICK_DT } from '../../src/game/constants';
import { TRAINING } from '../../src/game/maps/training';
import { Player } from '../../src/game/player';
import type { DrillId, Rule } from '../../src/game/training/hud';
import { Dice } from '../../src/game/training/seed';
import { Session } from '../../src/game/training/session';
import { aimAt, between, wrap } from '../../src/game/training/shots';
import { rail, Tape } from '../../src/game/training/tape';
import type { InputState, Vec3 } from '../../src/game/types';

export const still = (): InputState => ({
  forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false,
  boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
});

// What the hands do this tick: turn `p`, press keys. True = fire.
export type Hands = (run: Session, p: Player, input: InputState, tick: number) => boolean;

export function restless(seed: number, about = 1): Hands {
  const d = new Dice(seed);
  let keys = 0;
  return (run, p, input, tick) => {
    const near = run.actors().sort((a, b) => between(p, aimAt(p.pos, a.pos)) - between(p, aimAt(p.pos, b.pos)))[0];
    if (near) {
      const goal = aimAt(p.pos, near.pos);
      p.yaw += wrap(goal.yaw - p.yaw) * 0.16 + (d.next() - 0.5) * 0.012;
      p.pitch += (goal.pitch - p.pitch) * 0.16 + (d.next() - 0.5) * 0.012;
    }
    if (tick % 24 === 0) keys = d.chance(about) ? Math.floor(d.next() * 16) : 0;
    input.forward = !!(keys & 1) && !(keys & 2);
    input.left = !!(keys & 4);
    input.right = !!(keys & 8) && !(keys & 4);
    input.jump = d.chance(0.3 * about);
    input.jumpPressed = d.chance(0.02 * about);
    input.dashPressed = d.chance(0.005 * about);
    if (d.chance(0.008 * about)) {
      input.boostPressed = true;
      if (d.chance(0.5)) input.boostAim = { yaw: p.yaw + 0.03, pitch: -1.2 };
    }
    return !!near && between(p, aimAt(p.pos, near.pos)) < 2.2;
  };
}

export type Taped = { run: Session; tape: Uint8Array };
export function taped(id: DrillId, seed: number, level: number, hands: Hands, rule: Rule | null = null): Taped {
  const run = new Session(id, seed, level, undefined, rule);
  const frames = new Dice(seed);
  const mark = run.mark();
  const p = new Player(mark.pos);
  p.yaw = mark.yaw;
  const tape = new Tape(run);
  let gun = 0;
  for (let tick = 0; tick < 64 * 200 && run.phase !== 'done'; tick++) {
    const input = still();
    const fire = hands(run, p, input, tick);
    tape.hands(input, p);
    const before: Vec3 = { ...p.pos };
    p.step(input, TICK_DT, TRAINING, run.frozen);
    gun = Math.max(0, gun - TICK_DT);
    run.step(TICK_DT, { pos: p.pos, yaw: p.yaw, pitch: p.pitch, onGround: p.onGround, gun });
    for (const e of run.events.splice(0)) {
      if (e.kind !== 'back') continue;
      p.pos = { ...e.pos };
      p.resetMotion();
      if (e.yaw !== null) {
        p.yaw = e.yaw;
        p.pitch = 0;
      }
      tape.moved();
      if (run.now() === 'duel') gun = 0;
    }
    if (!fire || !run.canFire || gun > 0) continue;
    // Drawn somewhere between the last two ticks; the view has moved on since the click.
    const k = frames.next();
    const eye = { x: before.x + (p.pos.x - before.x) * k, y: before.y + (p.pos.y - before.y) * k, z: before.z + (p.pos.z - before.z) * k };
    const shot = tape.shot(p.pos, eye, { yaw: p.yaw + (frames.next() - 0.5) * 0.01, pitch: p.pitch });
    const { hits, end } = rail(run, shot.feet, shot.aim);
    run.shoot(shot.feet, shot.aim, hits, end);
    gun = RAIL_COOLDOWN;
  }
  return { run, tape: tape.end() };
}
