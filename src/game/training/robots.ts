// The robots of the drills: a real Player each (the same physics you have), with
// a pilot at the keys. THREE-free; bodies.ts draws them.

import { EYE_HEIGHT } from '../constants';
import type { ArenaMap } from '../arena-map-data';
import { rayAabb } from '../collision';
import { Player } from '../player';
import * as Math from '../sim-math';
import type { InputState, Vec3 } from '../types';
import type { Dice } from './seed';
import type { FlickWatch } from './shots';

// The person (or the simulated one) in the drill, as of this tick.
export type Me = { pos: Vec3; yaw: number; pitch: number; onGround: boolean; gun: number }; // gun: seconds until it is loaded

// What a pilot wants this tick: a flat direction (0, 0 = let go) and buttons.
export type Order = { x: number; z: number; jump?: boolean; dash?: boolean; boost?: { yaw: number; pitch: number } };
export type Pilot = (r: Robot, dt: number, me: Me) => Order;

const KEYS: InputState = {
  forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false,
  boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
};

export class Robot {
  readonly body: Player;
  // Where it looks: yaw as bots have it (0 looks along +z), pitch up.
  yaw = 0;
  pitch = 0;
  age = 0;
  seenAt: number | null = null; // drill time it came into view …
  watch: FlickWatch | null = null; // … and your view from then on
  inView = false;
  look = 0; // seconds until it is checked again whether you see it
  fires: number | null = null; // drill time it will shoot at you
  due = Infinity; // drill time it goes back to where it came from
  state: 'in' | 'out' | 'gone' = 'in'; // on its way or in place / leaving / out of the drill

  constructor(readonly id: string, readonly name: string, at: Vec3, readonly pilot: Pilot, readonly headsOnly = false) {
    this.body = new Player(at);
    this.body.holdToHop = false;
  }

  get pos(): Vec3 {
    return this.body.pos;
  }

  step(dt: number, map: ArenaMap, me: Me) {
    this.age += dt;
    const o = this.pilot(this, dt, me);
    const go = Math.hypot(o.x, o.z) > 0.01;
    if (go) this.body.yaw = Math.atan2(-o.x, -o.z);
    this.body.step({ ...KEYS, forward: go, jumpPressed: !!o.jump, dashPressed: !!o.dash, boostPressed: !!o.boost, boostAim: o.boost }, dt, map);
    this.body.didBoost = false;
    const dx = me.pos.x - this.pos.x;
    const dz = me.pos.z - this.pos.z;
    this.yaw = Math.atan2(dx, dz);
    this.pitch = Math.atan2(me.pos.y - this.pos.y, Math.hypot(dx, dz) || 1);
  }
}

// ── seeing ──────────────────────────────────────────────────────────────────
const SPOTS: readonly [number, number][] = [[0, 1.1], [0, 1.7], [0.32, 1.3], [-0.32, 1.3]]; // to the side, up
export function wallAt(map: ArenaMap, from: Vec3, dir: Vec3, max: number): number {
  let best = max;
  for (const b of map.boxes) {
    const t = rayAabb(from, dir, b);
    if (t !== null && t > 0 && t < best) best = t;
  }
  return best;
}
export function sees(map: ArenaMap, feet: Vec3, robot: Vec3): boolean {
  const eye = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z };
  const flat = Math.hypot(robot.x - eye.x, robot.z - eye.z) || 1;
  const rx = -(robot.z - eye.z) / flat;
  const rz = (robot.x - eye.x) / flat;
  for (const [side, up] of SPOTS) {
    const d = { x: robot.x + rx * side - eye.x, y: robot.y + up - eye.y, z: robot.z + rz * side - eye.z };
    const len = Math.hypot(d.x, d.y, d.z);
    if (wallAt(map, eye, { x: d.x / len, y: d.y / len, z: d.z / len }, len) >= len - 0.05) return true;
  }
  return false;
}

// ── pilots ──────────────────────────────────────────────────────────────────
export type Area = { x0: number; x1: number; z0: number; z1: number };
const toward = (r: Robot, x: number, z: number): Order => {
  const dx = x - r.pos.x;
  const dz = z - r.pos.z;
  const d = Math.hypot(dx, dz);
  const v = Math.hypot(r.body.vel.x, r.body.vel.z);
  return d < 0.15 + v * 0.07 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d };
};
const within = (a: Area, x: number, z: number, pad = 0) => x > a.x0 + pad && x < a.x1 - pad && z > a.z0 + pad && z < a.z1 - pad;

// Steps out from `hide` to `show`; once told to leave (state 'out') it goes back.
export function peek(hide: Vec3, show: Vec3, via?: Vec3): Pilot {
  let past = !via;
  return (r) => {
    if (r.state === 'out') {
      if (Math.hypot(hide.x - r.pos.x, hide.z - r.pos.z) < 0.6) r.state = 'gone';
      if (via && past && Math.hypot(via.x - r.pos.x, via.z - r.pos.z) > 0.7) return toward(r, via.x, via.z);
      past = false;
      return toward(r, hide.x, hide.z);
    }
    if (via && !past) {
      if (Math.hypot(via.x - r.pos.x, via.z - r.pos.z) < 0.7) past = true;
      else return toward(r, via.x, via.z);
    }
    return toward(r, show.x, show.z);
  };
}

// Left and right in front of you, a new direction every few tenths, sometimes a
// hop or a dash: how people dodge.
export function strafe(area: Area, d: Dice): Pilot {
  let side = d.sign();
  let left = d.range(0.2, 0.7);
  let depth = 0;
  let hop = false;
  let dash = false;
  return (r, dt, me) => {
    left -= dt;
    const fx = me.pos.x - r.pos.x;
    const fz = me.pos.z - r.pos.z;
    const f = Math.hypot(fx, fz) || 1;
    if (left <= 0) {
      side = d.chance(0.82) ? (-side as 1 | -1) : side;
      left = d.range(0.22, 0.85);
      depth = d.chance(0.35) ? d.range(-0.7, 0.7) : 0;
      hop = d.chance(0.22);
      dash = !hop && d.chance(0.14);
    }
    let x = (-fz / f) * side + (fx / f) * depth;
    let z = (fx / f) * side + (fz / f) * depth;
    const reach = 0.9;
    if (!within(area, r.pos.x + x * reach, r.pos.z + z * reach)) {
      if (within(area, r.pos.x - (-fz / f) * side * reach, r.pos.z - (fx / f) * side * reach)) {
        side = -side as 1 | -1;
        left = d.range(0.25, 0.8);
        x = (-fz / f) * side;
        z = (fx / f) * side;
      } else {
        x = (area.x0 + area.x1) / 2 - r.pos.x;
        z = (area.z0 + area.z1) / 2 - r.pos.z;
      }
    }
    const o: Order = { x, z, jump: hop && r.body.onGround, dash: dash && r.body.onGround };
    if (o.jump) hop = false;
    if (o.dash) dash = false;
    return o;
  };
}

// Hardly ever on the ground: a short run-up, then hops, air jumps, boosts.
export function flier(area: Area, d: Dice): Pilot {
  const spot = () => ({ x: d.range(area.x0, area.x1), z: d.range(area.z0, area.z1) });
  let to = spot();
  let second = -1; // seconds until the air jump
  let run = 0.45; // … it may still spend on the ground
  const go = (r: Robot): Order => {
    const dx = to.x - r.pos.x;
    const dz = to.z - r.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, z: dz / l };
  };
  const far = (r: Robot) => {
    for (let i = 0; i < 6; i++) {
      to = spot();
      if (Math.hypot(to.x - r.pos.x, to.z - r.pos.z) > 5) return;
    }
  };
  return (r, dt) => {
    const left = Math.hypot(to.x - r.pos.x, to.z - r.pos.z);
    if (r.body.onGround) {
      if (left < 3) far(r);
      run -= dt;
      const w = go(r);
      const speed = r.body.vel.x * w.x + r.body.vel.z * w.z;
      if (speed < 7.5 && run > 0) return w;
      run = 0.45;
      if (d.chance(0.25)) {
        second = -1;
        return { ...w, boost: { yaw: Math.atan2(-w.x, -w.z), pitch: -1.35 } };
      }
      second = d.chance(0.5) ? d.range(0.12, 0.5) : -1;
      return { ...w, jump: true };
    }
    if (left < 1.5) far(r);
    if (second > 0 && (second -= dt) <= 0) {
      if (d.chance(0.5)) far(r);
      return { ...go(r), jump: true };
    }
    return go(r);
  };
}

// Runs off a ledge, then lives on as a flier below or up there again.
export function drop(edge: Vec3, area: Area, d: Dice): Pilot {
  const fly = flier(area, d);
  let off = false;
  const floor = edge.y - 1;
  return (r, dt, me) => {
    if (!off && (r.pos.y < floor || Math.hypot(edge.x - r.pos.x, edge.z - r.pos.z) < 0.4)) off = true;
    if (!off) {
      const dx = edge.x - r.pos.x;
      const dz = edge.z - r.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      return { x: dx / l, z: dz / l, jump: r.body.onGround && l < 2.4 && d.chance(0.05) };
    }
    return fly(r, dt, me);
  };
}

// Behind a low wall, on the move in short steps, with a stop between them.
export function shuffle(from: Vec3, to: Vec3, d: Dice): Pilot {
  let k = d.next();
  let wait = 0;
  return (r, dt) => {
    const x = from.x + (to.x - from.x) * k;
    const z = from.z + (to.z - from.z) * k;
    if (Math.hypot(x - r.pos.x, z - r.pos.z) < 0.6) {
      wait -= dt;
      if (wait <= 0) {
        wait = d.range(0.25, 0.7);
        const step = d.range(0.25, 0.6) * d.sign();
        k = k + step < 0 || k + step > 1 ? k - step : k + step;
        k = Math.max(0, Math.min(1, k));
      }
      return { x: 0, z: 0 };
    }
    return toward(r, x, z);
  };
}

// Around you, at the distance it came from: you hear the steps. After `stop`
// seconds it stands still to aim.
export function circle(d: Dice, stop: number): Pilot {
  const side = d.sign();
  return (r, _dt, me) => {
    if (r.age > stop) return { x: 0, z: 0 };
    const fx = me.pos.x - r.pos.x;
    const fz = me.pos.z - r.pos.z;
    const f = Math.hypot(fx, fz) || 1;
    return { x: (-fz / f) * side + (fx / f) * 0.25, z: (fx / f) * side + (fz / f) * 0.25 };
  };
}

export const still: Pilot = () => ({ x: 0, z: 0 });
