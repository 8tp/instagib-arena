// The Plaza: who you are looking at.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Facing, type Person } from '../src/game/hub/facing';
import type { AABB, Vec3 } from '../src/game/types';

const DT = 1 / 60;
const me = { x: 0, y: 0, z: 0 };
const eye = { x: 0, y: 1.6, z: 0 };
const at = (id: string, x: number, z: number, more: Partial<Person> = {}): Person => ({ id, name: id, bot: false, pos: { x, y: 0, z }, ...more });
const yawTo = (p: Vec3) => Math.atan2(-p.x, -p.z);
const look = (f: Facing, people: Person[], yaw = 0, pitch = 0, sec = DT, boxes: AABB[] = [], from: Vec3 = eye) => {
  let got: Person | null = null;
  for (let t = 0; t < sec - 1e-9; t += DT) got = f.update(me, from, yaw, pitch, people, boxes, DT);
  return got?.id ?? null;
};

describe('who you are looking at', () => {
  it('somebody in front of you within three meters, wherever on them you look', () => {
    const f = () => new Facing();
    assert.equal(look(f(), [at('a', 0, -2.5)]), 'a');
    assert.equal(look(f(), [at('a', 0, -2.5)], 0, -0.5), 'a', 'at their knees');
    assert.equal(look(f(), [at('a', 0, -3.2)]), null, 'too far');
    assert.equal(look(f(), [at('a', 0, 2)]), null, 'behind you');
    assert.equal(look(f(), [at('a', 2, -1)]), null, 'beside you');
    assert.equal(look(f(), [at('a', 0, -2)], 0, 1.2), null, 'you look at the sky');
  });
  it('over the shoulder it is the same person, and nobody who stands behind you', () => {
    const cam = { x: 0.72, y: 1.8, z: 2.5 };
    assert.equal(look(new Facing(), [at('a', 0, -2)], 0, 0, DT, [], cam), 'a');
    assert.equal(look(new Facing(), [at('a', 0.7, 1)], 0, 0, DT, [], cam), null);
  });
  it('not through a wall', () => {
    const wall: AABB = { min: { x: -2, y: 0, z: -1.2 }, max: { x: 2, y: 3, z: -1 } };
    assert.equal(look(new Facing(), [at('a', 0, -2)], 0, 0, DT, [wall]), null);
    assert.equal(look(new Facing(), [at('a', 0, -2)], 0, 0, DT, [{ ...wall, max: { ...wall.max, y: 1.3 } }]), 'a', 'over a counter');
  });
  it('stays with one of two while the aim shakes between them', () => {
    const [a, b] = [at('a', -0.45, -2), at('b', 0.45, -2)];
    const f = new Facing();
    const first = look(f, [a, b], yawTo(a.pos));
    assert.equal(first, 'a');
    let changes = 0;
    let was = first;
    for (let i = 0; i < 600; i++) {
      const now = look(f, [a, b], Math.sin(i / 3) * 0.12);
      if (now !== was) changes++;
      was = now;
    }
    assert.equal(changes, 0);
  });
  it('goes over to the other one when you look at them', () => {
    const [a, b] = [at('a', -0.8, -2), at('b', 0.8, -2)];
    const f = new Facing();
    look(f, [a, b], yawTo(a.pos));
    assert.equal(look(f, [a, b], yawTo(b.pos), 0, 0.3), 'b');
  });
  it('a glance aside does not lose them, turning away does', () => {
    const f = new Facing();
    const a = [at('a', 0, -2)];
    look(f, a);
    assert.equal(look(f, a, 1.2, 0, 0.2), 'a');
    assert.equal(look(f, a, 1.2, 0, 0.3), null);
    look(f, a);
    assert.equal(look(f, []), null, 'who is gone is gone at once');
  });
  it('a player goes before one of ours, however near', () => {
    assert.equal(look(new Facing(), [at('ours', 0, -1, { bot: true }), at('a', 0.5, -2.8)]), 'a');
    assert.equal(look(new Facing(), [at('ours', 0, -1, { bot: true })]), 'ours');
  });
});
