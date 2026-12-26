// A simulated person at the training drills, with errors we choose: how long it
// takes to react, how far a flick lands from where it should, how much it lags a
// moving robot. Plays a real Session, robots, walls and gun included. Where a drill
// is about moving, it runs left and right like the robots do.
import { rayAabb } from '../../src/game/collision';
import { BOT_HEADSHOT_THRESHOLD, EYE_HEIGHT, HIT_HEIGHT, HIT_RADIUS, RAIL_COOLDOWN, TICK_DT } from '../../src/game/constants';
import { TRAINING } from '../../src/game/maps/training';
import * as Math from '../../src/game/sim-math'; // the same person on every machine
import { Robot, sees, strafe, wallAt, type Me } from '../../src/game/training/robots';
import { cut, pitMap } from '../../src/game/training/layout';
import { Dice } from '../../src/game/training/seed';
import type { Session } from '../../src/game/training/session';
import { aimAt, between, wrap } from '../../src/game/training/shots';
import type { Vec3 } from '../../src/game/types';

export type Person = {
  react: number; // s from seeing a robot to moving the mouse
  gain: number; // 1 = flicks end on the robot, 0.92 = they stop 8 % short
  scatter: number; // spread of a flick's end, as a share of its size
  shake: number; // degrees of unsteadiness on top
  lag: number; // s a moving robot is behind in the person's head; below 0: the person aims that far ahead
  patience: number; // share of flicks corrected before the shot
};
export const PEOPLE: Record<'new' | 'fair' | 'good' | 'best', Person> = {
  new: { react: 0.38, gain: 1, scatter: 0.12, shake: 1.6, lag: 0.13, patience: 0.35 },
  fair: { react: 0.29, gain: 1, scatter: 0.08, shake: 0.95, lag: 0.085, patience: 0.45 },
  good: { react: 0.23, gain: 1, scatter: 0.055, shake: 0.55, lag: 0.05, patience: 0.55 },
  best: { react: 0.19, gain: 1, scatter: 0.035, shake: 0.3, lag: 0.025, patience: 0.65 },
};

const gauss = (d: Dice) => (d.next() + d.next() + d.next() + d.next() - 2) * 1.732;
const DEG = Math.PI / 180;

export function play(s: Session, who: Person, seed: number, seconds = 90): Session {
  const d = new Dice(seed);
  const mark = s.mark();
  const me: Me = { pos: { ...mark.pos }, yaw: mark.yaw, pitch: 0, onGround: true, gun: 0 };
  let target: string | null = null;
  let known = 0; // s since it was noticed
  let from = { yaw: 0, pitch: 0 };
  let err = { yaw: 0, pitch: 0 }; // where the hand is, off the robot
  let moveFor = 0;
  let settle = 0;
  let click = 0; // s until the finger follows a correction
  let drift = { yaw: 0, pitch: 0 };
  let phase: 'react' | 'flick' | 'on' = 'react';
  const past: { id: string; pos: Vec3 }[][] = [];
  let legs: Robot | null = null;
  let where: string = '';
  const range = cut({ min: { x: -37, y: 3, z: -28.5 }, max: { x: 4, y: 24, z: 29 } });
  const pit = pitMap();
  for (let i = 0; i < seconds / TICK_DT && s.phase !== 'done'; i++) {
    me.gun = Math.max(0, me.gun - TICK_DT);
    s.step(TICK_DT, me);
    const drill = s.now();
    if (drill !== where) {
      where = drill;
      const at = s.mark().pos;
      legs = drill === 'roam' ? new Robot('me', 'me', at, strafe({ x0: -23.6, x1: -11.4, z0: 6.4, z1: 16.6 }, d.fork())) : drill === 'duel' ? new Robot('me', 'me', at, strafe({ x0: at.x - 6, x1: at.x + 6, z0: at.z - 6, z1: at.z + 6 }, d.fork())) : null;
      me.pos = { ...at };
      me.yaw = s.mark().yaw;
    }
    for (const e of s.events) if (e.kind === 'back' && legs) legs = new Robot('me', 'me', e.pos, strafe({ x0: e.pos.x - 6, x1: e.pos.x + 6, z0: e.pos.z - 6, z1: e.pos.z + 6 }, d.fork()));
    s.events.length = 0;
    if (legs && !s.frozen) {
      const look = s.actors()[0]?.pos ?? { x: me.pos.x, y: me.pos.y, z: me.pos.z - 5 };
      legs.step(TICK_DT, drill === 'duel' ? pit : range, { ...me, pos: look });
      me.pos = { ...legs.pos };
      me.onGround = legs.body.onGround;
    }
    const actors = s.actors();
    past.push(actors.map((a) => ({ id: a.id, pos: { ...a.pos } })));
    if (past.length > 20) past.shift();
    if (s.t < 0) continue;
    const visible = drill === 'duel' ? (i % 4 && target ? actors.filter((a) => a.id === target) : actors.filter((a) => sees(pit, me.pos, a.pos))) : s.robots.filter((r) => r.inView && r.state === 'in');
    const there = (id: string): Vec3 | null => {
      const now = past[past.length - 1].find((x) => x.id === id)?.pos;
      const old = past[past.length - 5]?.find((x) => x.id === id)?.pos;
      if (who.lag < 0 && now && old) return { x: now.x - ((now.x - old.x) / 4 / TICK_DT) * who.lag, y: now.y, z: now.z - ((now.z - old.z) / 4 / TICK_DT) * who.lag };
      const frame = past[Math.max(0, past.length - 1 - Math.round(Math.max(0, who.lag) / TICK_DT))];
      return (frame.find((x) => x.id === id) ?? past[past.length - 1].find((x) => x.id === id))?.pos ?? null;
    };
    const up = s.robots.find((r) => r.id === target)?.headsOnly ? 1.6 : 1.05;
    if (!target || !visible.some((r) => r.id === target)) {
      const next = visible.sort((a, b) => between(me, aimAt(me.pos, a.pos)) - between(me, aimAt(me.pos, b.pos)))[0];
      target = next?.id ?? null;
      known = 0;
      phase = 'react';
      if (!target) continue;
    }
    known += TICK_DT;
    const seen = there(target);
    if (!seen) continue;
    const goal = aimAt(me.pos, seen, up);
    const miss = (size: number, gain: number) => {
      const s1 = size * who.scatter;
      return { along: size * (gain - 1) + gauss(d) * s1, across: gauss(d) * s1 * 0.4 };
    };
    const land = (gain: number) => {
      const c = Math.cos(goal.pitch);
      const gy = wrap(goal.yaw - from.yaw) * c;
      const gp = goal.pitch - from.pitch;
      const size = Math.hypot(gy, gp) || 1e-6;
      const m = miss(size, gain);
      err = { yaw: ((gy / size) * m.along - (gp / size) * m.across) / c, pitch: (gp / size) * m.along + (gy / size) * m.across };
      moveFor = 0.07 + 0.045 * Math.round(globalThis.Math.log2(1 + size / (2 * DEG)) * 1e6) / 1e6;
    };
    if (phase === 'react') {
      if (known < who.react) continue;
      from = { yaw: me.yaw, pitch: me.pitch };
      land(who.gain);
      phase = 'flick';
    }
    if (phase === 'flick') {
      moveFor -= TICK_DT;
      const k = Math.min(1, TICK_DT / Math.max(TICK_DT, moveFor + TICK_DT));
      me.yaw += wrap(goal.yaw + err.yaw - me.yaw) * k;
      me.pitch += (goal.pitch + err.pitch - me.pitch) * k;
      if (moveFor > 0) continue;
      phase = 'on';
      settle = d.chance(who.patience) ? 0.13 : 0;
      if (settle) known = -1; // has seen it is off, will put it right
    }
    // On it, or nearly: follow, correct once if there is the patience for it.
    const c = Math.exp(-6 * TICK_DT);
    const kick = who.shake * DEG * 0.7 * Math.sqrt(1 - c * c);
    drift = { yaw: drift.yaw * c + gauss(d) * kick, pitch: drift.pitch * c + gauss(d) * kick };
    me.yaw = goal.yaw + err.yaw + drift.yaw;
    me.pitch = goal.pitch + err.pitch + drift.pitch;
    if (settle > 0) {
      settle -= TICK_DT;
      if (settle <= 0) {
        err = { yaw: err.yaw * (1 - who.gain) + gauss(d) * who.shake * DEG * 0.4, pitch: err.pitch * (1 - who.gain) + gauss(d) * who.shake * DEG * 0.4 };
        click = 0.07;
      }
      continue;
    }
    if (click > 0) {
      click -= TICK_DT;
      continue;
    }
    if (me.gun > 0) {
      // Waiting for the gun: the hand creeps back onto the robot.
      const k = 1 - Math.exp(-5 * TICK_DT);
      err = { yaw: err.yaw * (1 - k), pitch: err.pitch * (1 - k) };
      continue;
    }
    const cp = Math.cos(me.pitch);
    const eye = { x: me.pos.x, y: me.pos.y + EYE_HEIGHT, z: me.pos.z };
    const dir = { x: -Math.sin(me.yaw) * cp, y: Math.sin(me.pitch), z: -Math.cos(me.yaw) * cp };
    const wall = wallAt(drill === 'duel' ? pit : TRAINING, eye, dir, 200);
    const hits = actors
      .map((a) => ({ a, t: rayAabb(eye, dir, { min: { x: a.pos.x - HIT_RADIUS, y: a.pos.y, z: a.pos.z - HIT_RADIUS }, max: { x: a.pos.x + HIT_RADIUS, y: a.pos.y + HIT_HEIGHT, z: a.pos.z + HIT_RADIUS } }) }))
      .filter((h) => h.t !== null && h.t > 0 && h.t < wall)
      .sort((x, y) => x.t! - y.t!)
      .map((h) => ({ id: h.a.id, head: eye.y + dir.y * h.t! >= h.a.pos.y + HIT_HEIGHT * BOT_HEADSHOT_THRESHOLD }));
    if (!s.canFire) continue;
    s.shoot(me.pos, me, hits, { x: eye.x + dir.x * wall, y: eye.y + dir.y * wall, z: eye.z + dir.z * wall });
    me.gun = RAIL_COOLDOWN;
    if (hits.length) target = null;
    else {
      from = { yaw: me.yaw, pitch: me.pitch };
      phase = 'react'; // look again, move again
      known = who.react * 0.4;
    }
  }
  return s;
}
