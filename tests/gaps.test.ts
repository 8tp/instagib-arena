// The speed gap on each map (real player code): a run and a jump falls short,
// a strafed run carries, and so does the air jump. Speed saves you the air jump;
// nobody is made to go round.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mapById } from '../src/game/arena-map-data';
import { TICK_DT } from '../src/game/constants';
import { Player } from '../src/game/player';
import type { InputState } from '../src/game/types';

const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };

// Take-off edge and landing edge, along the run; `run` = straight ground before it.
type Gap = { map: string; from: [number, number, number]; to: [number, number, number]; run: number };
const GAPS: Gap[] = [
  { map: 'deepend', from: [-5, 10.8, 0], to: [5, 9.6, 0], run: 19 },
  { map: 'causeway', from: [16, 10.5, 0], to: [8, 10.5, 0], run: 16 },
  { map: 'reactor', from: [-45.2, 10, 4.5], to: [-45.2, 10, -4.5], run: 17 },
  { map: 'lounge', from: [-13, 5, 32.6], to: [-4, 5, 32.6], run: 21 },
  { map: 'nuketown', from: [-9, 6, 30.8], to: [-18, 6, 30.8], run: 17.5 },
  { map: 'containeryard', from: [-29.5, 7.8, 12.5], to: [-29.5, 7.8, 21.5], run: 24 },
  { map: 'derrick', from: [13.8, 6, 4.5], to: [13.8, 6, 13.5], run: 24 },
  { map: 'backrooms', from: [-12, 8.2, 0], to: [-1.75, 8.2, 0], run: 11.5 },
  { map: 'backrooms', from: [12, 8.2, 0], to: [1.75, 8.2, 0], run: 11.5 },
];

// Runs at `speed`, jumps `early` metres before the edge; `fall` = take the air
// jump once falling that fast (m/s).
function crosses(g: Gap, speed: number, early: number, fall = Infinity): boolean {
  const map = mapById(g.map)!;
  const len = Math.hypot(g.to[0] - g.from[0], g.to[2] - g.from[2]);
  const dx = (g.to[0] - g.from[0]) / len;
  const dz = (g.to[2] - g.from[2]) / len;
  const p = new Player({ x: g.from[0] - dx * early, y: g.from[1] + 0.001, z: g.from[2] - dz * early });
  p.vel = { x: dx * speed, y: 0, z: dz * speed };
  p.yaw = Math.atan2(-dx, -dz);
  p.onGround = true;
  let used = false;
  for (let t = 0; t < 2.2; t += TICK_DT) {
    const first = t === 0;
    const again = !used && p.vel.y < -fall;
    if (again) used = true;
    p.step({ ...KEYS, forward: true, jumpPressed: first || again }, TICK_DT, map);
    const along = (p.pos.x - g.from[0]) * dx + (p.pos.z - g.from[2]) * dz;
    if (!first && p.onGround) return along > len - 0.5 && Math.abs(p.pos.y - g.to[1]) < 0.05;
  }
  return false;
}
const airJump = (g: Gap) => [1, 2, 4, 6, 8].filter((fall) => crosses(g, 10, 0.5, fall));

for (const g of GAPS) {
  test(`${g.map}: the gap pays for speed`, () => {
    const slowest = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].find((v) => crosses(g, v, 0.6));
    if (process.env.GAPS) console.log(`${g.map.padEnd(14)} plain jump from ${slowest} m/s · air jump falling at ${airJump(g)} m/s`);
    assert.equal(crosses(g, 10, 0), false, 'a plain running jump must fall short, even off the very edge');
    assert.ok(slowest && slowest <= 16, `a strafed run must carry (needed ${slowest})`);
    assert.ok(airJump(g).length > 0, 'the air jump must reach');
  });
  test(`${g.map}: the run-up is clear`, () => {
    const map = mapById(g.map)!;
    const len = Math.hypot(g.to[0] - g.from[0], g.to[2] - g.from[2]);
    const dx = (g.to[0] - g.from[0]) / len;
    const dz = (g.to[2] - g.from[2]) / len;
    const p = new Player({ x: g.from[0] - dx * g.run, y: g.from[1] + 0.001, z: g.from[2] - dz * g.run });
    p.yaw = Math.atan2(-dx, -dz);
    p.onGround = true;
    for (let t = 0; t < 4; t += TICK_DT) {
      p.step({ ...KEYS, forward: true }, TICK_DT, map);
      if ((p.pos.x - g.from[0]) * dx + (p.pos.z - g.from[2]) * dz > -0.5) return;
      assert.ok(Math.abs(p.pos.y - g.from[1]) < 0.05, 'left the runway');
    }
    assert.fail('something stands in the run-up');
  });
}
