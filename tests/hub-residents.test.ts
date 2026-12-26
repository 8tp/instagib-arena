// The Plaza: our own robots there. Their day follows from the clock, and it fits the map.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { solvePose, PoseSpec } from '../src/game/character/pose';
import { evalClip } from '../src/game/character/clip';
import { B, Rig } from '../src/game/character/rig';
import { emoteStance } from '../src/game/emotes';
import { Day, GREETING, type Motion } from '../src/game/hub/habits';
import type { Habit, HubPlan, Resident } from '../src/game/hub/plan';
import { itemDef } from '../src/game/items/catalog';
import { MAPS, type ArenaMap } from '../src/game/arena-map-data';
import * as THREE from 'three';

const PLACES: [string, ArenaMap, HubPlan][] = [
  ...MAPS.flatMap(({ id, map }): [string, ArenaMap, HubPlan][] => (map.hub ? [[id, map, map.hub]] : [])),
];
const EVERYBODY = PLACES.flatMap(([, , plan]) => plan.residents);
const HALF = 0.35;

describe('the residents of the Plaza', () => {
  for (const [id, map, { residents }] of PLACES) {
    it(`${id}: nobody stands in a wall or walks through one, and everybody has a floor`, () => {
      for (const r of residents) {
        const day = new Day(r);
        for (let t = 0; t < day.sec; t += 0.1) {
          const { pos } = day.at(t);
          const inside = map.boxes.find((b) => pos.x > b.min.x - HALF && pos.x < b.max.x + HALF && pos.z > b.min.z - HALF && pos.z < b.max.z + HALF && pos.y + 1.7 > b.min.y && pos.y + 0.3 < b.max.y);
          const mayTouch = r.habit === 'wall' || r.habit === 'sit' || r.habit === 'rail';
          assert.ok(!inside || mayTouch, `${r.name} is in a wall at ${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}`);
          assert.ok(map.boxes.some((b) => pos.x > b.min.x && pos.x < b.max.x && pos.z > b.min.z && pos.z < b.max.z && Math.abs(b.max.y - pos.y) < 0.12), `${r.name} floats at ${pos.x.toFixed(1)}, ${pos.y}, ${pos.z.toFixed(1)}`);
        }
      }
    });
    it(`${id}: names of their own, and things that exist`, () => {
      assert.equal(new Set(residents.map((r) => r.name)).size, residents.length);
      for (const r of residents) for (const look of Object.values(r.looks)) if (look) assert.ok(itemDef(look.d), look.d);
    });
  }

  it('no jumps in their day, also from its end to its beginning', () => {
    for (const r of EVERYBODY) {
      const day = new Day(r);
      let was = day.at(-0.02);
      for (let t = 0; t < day.sec + 1; t += 0.02) {
        const now = day.at(t);
        const step = Math.hypot(now.pos.x - was.pos.x, now.pos.z - was.pos.z);
        const turn = Math.abs(now.yaw - was.yaw - Math.round((now.yaw - was.yaw) / (Math.PI * 2)) * Math.PI * 2);
        assert.ok(step < 0.04, `${r.name} jumps ${step.toFixed(2)} m at ${t.toFixed(1)} s`);
        assert.ok(turn < 0.12, `${r.name} spins ${turn.toFixed(2)} at ${t.toFixed(1)} s`);
        was = now;
      }
    }
  });
  it('the same day for everybody', () => {
    const [r] = EVERYBODY;
    assert.deepEqual(new Day(r).at(1234.5).pos, new Day({ ...r }).at(1234.5).pos);
  });

  // The poses: hands on the railing, the seat under it, both feet on the ground.
  const rig = new Rig(new THREE.Object3D());
  const pose = (m: Motion, t: number) => {
    const spec = emoteSpec();
    for (const c of m.always) evalClip(c, t, spec);
    if (m.once) evalClip(m.once, t, spec);
    solvePose(rig, spec);
    return (bone: number) => rig.modelPos(bone, new THREE.Vector3());
  };
  const emoteSpec = () => {
    const s = new PoseSpec();
    emoteStance(s);
    return s;
  };
  const at = (habit: Habit): Motion => new Day({ name: 'x', looks: {}, habit, at: { x: 0, y: 0, z: 0 }, yaw: 0 } as Resident).at(0).motion;
  it('leans on a railing, sits on a seat, stands at a wall', () => {
    for (let t = 0; t < 5; t += 0.25) {
      const rail = pose(at('rail'), t);
      for (const h of [B.handL, B.handR]) {
        const p = rail(h);
        assert.ok(p.y > 1.08 && p.y < 1.25 && p.z < -0.38, `hand at ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`);
      }
      const sit = pose(at('sit'), t);
      assert.ok(Math.abs(sit(B.thighL).y - 0.57) < 0.04 && Math.abs(sit(B.footL).y - 0.095) < 0.03);
      const wall = pose(at('wall'), t);
      assert.ok(wall(B.chest).z > 0 && wall(B.footR).z > 0.1 && wall(B.footR).y > 0.3);
    }
  });
  it('everybody has a greeting', () => {
    for (const greet of Object.values(GREETING)) assert.ok(greet().always.length);
  });
});
