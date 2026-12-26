// Numbers for the water's feel, from the real player code (dev tooling).
//   npx tsx scripts/water-lab.ts
import { DEEPEND } from '../src/game/maps/deepend';
import type { ArenaMap } from '../src/game/arena-map-data';
import { Player } from '../src/game/player';
import { TICK_DT } from '../src/game/constants';
import type { InputState, Vec3 } from '../src/game/types';

const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const T = DEEPEND.water!;
export function body(pos: Vec3, vel: Vec3, level: number, yaw = -Math.PI / 2): Player {
  const p = new Player(pos);
  p.vel = { ...vel };
  p.yaw = yaw; // facing +x
  p.medium = { surfaceY: level, x0: T.x0, z0: T.z0, x1: T.x1, z1: T.z1 };
  return p;
}
const run = (p: Player, sec: number, keys: (t: number, p: Player) => Partial<InputState>, on?: (t: number, p: Player) => void, map: ArenaMap = DEEPEND) => {
  for (let t = 0; t < sec; t += TICK_DT) { p.step({ ...KEYS, ...keys(t, p) }, TICK_DT, map); on?.(t, p); }
};
const f = (n: number) => n.toFixed(2);
const HI = T.tide.high;
{
  const p = body({ x: 9, y: 3.4, z: 0 }, { x: 0, y: 0, z: 0 }, HI); let top = -9;
  run(p, 4, () => ({ jump: true }), (_t, q) => { top = Math.max(top, q.pos.y); });
  console.log(`hold jump: settles with eyes ${f(p.pos.y + 1.6 - HI)} m above the surface, overshoot ${f(top - p.pos.y)} m`);
  let t0 = 0; const y0 = p.pos.y; run(p, 2, () => ({}), (t, q) => { if (y0 - q.pos.y < 1.5) t0 = t; });
  console.log(`let go: 1.5 m down in ${f(t0)} s, sinking at ${f(-p.vel.y)} m/s`);
}
{
  const p = body({ x: 6, y: HI - 1.15, z: -16 }, { x: 0, y: 0, z: 0 }, HI, Math.PI);
  let v = 0; run(p, 1.4, () => ({ forward: true, jump: true }), (_t, q) => { v = q.vel.z; });
  console.log(`swim: ${f(v)} m/s after 1.4 s`);
}
const OPEN: ArenaMap = { ...DEEPEND, boxes: [{ min: { x: -99, y: -9, z: -99 }, max: { x: 99, y: 0, z: 99 } }], bounds: { minX: -99, maxX: 99, minZ: -99, maxZ: 99 } };
for (const v of [8, 12, 16, 20, 24]) {
  const p = body({ x: 6, y: HI + 0.4, z: -16.5 }, { x: 0, y: -3, z: v }, HI, Math.PI); let under = -1, x = 0, vx = 0;
  p.medium = { ...p.medium!, z0: -99, z1: 99 };
  run(p, 3.6, () => ({ forward: true }), (t, q) => { if (under < 0 && HI - q.pos.y > 0.9) { under = t; x = q.pos.z + 16.5; vx = q.vel.z; } }, OPEN);
  console.log(`enter flat at ${v} m/s: ${under < 0 ? 'never sinks past the waist in 1.6 s (hits the wall)' : `skims ${f(under)} s, ${f(x)} m, still ${f(vx)} m/s`}`);
}
{
  const p = body({ x: 9, y: HI - 1.15, z: 0 }, { x: 0, y: 0, z: 0 }, HI); let top = -9, pressed = false, second = false;
  p.pos.z = 4; // clear of the high board
  run(p, 1.5, (t, q) => { const o = { jumpPressed: !pressed || (!second && t > 0.2 && q.vel.y < 0.4) }; if (pressed && o.jumpPressed) second = true; pressed = true; return o; }, (_t, q) => { top = Math.max(top, q.pos.y); });
  console.log(`leap + air jump: feet reach ${f(top)} (surface ${HI}; deck 6, side board 8.4, high board 9.6)`);
}
{
  const p = body({ x: 9, y: HI - 1.15, z: 4 }, { x: 0, y: 0, z: 0 }, HI); let top = -9, pressed = false;
  run(p, 1.2, () => { const o = { jumpPressed: !pressed }; pressed = true; return o; }, (_t, q) => { top = Math.max(top, q.pos.y); });
  console.log(`leap alone: feet reach ${f(top)}`);
}
{
  const p = body({ x: 2, y: 2.41, z: 6.8 }, { x: 0, y: 0, z: 0 }, HI); p.pitch = -1.5; p.onGround = true; let top = -9, pressed = false;
  run(p, 2, () => { const o = { boostPressed: !pressed }; pressed = true; return o; }, (_t, q) => { top = Math.max(top, q.pos.y); });
  console.log(`boost off the pool floor, 3.3 m down: feet reach ${f(top)}`);
}
{
  const p = body({ x: 9, y: 9.65, z: 4 }, { x: 0, y: 0, z: 0 }, HI); let low = 99;
  run(p, 2.5, () => ({}), (_t, q) => { low = Math.min(low, q.pos.y); });
  console.log(`drop off the high board: down to ${f(HI - low)} m under`);
}
{
  const p = body({ x: 9, y: 0.01, z: 4 }, { x: 0, y: 0, z: 0 }, T.tide.low, -Math.PI / 2); let ok = -1, pressed = 0;
  run(p, 4, (t, q) => { const go = (pressed === 0) || (pressed === 1 && t > 0.3 && q.vel.y < 1); if (go) pressed++; return { forward: true, jump: true, jumpPressed: go }; }, (t, q) => { if (ok < 0 && q.onGround && Math.abs(q.pos.y - 2.4) < 0.05) ok = t; });
  console.log(`low tide, out of the well: ${ok < 0 ? 'NOT in one go' : `${f(ok)} s`}`);
}
