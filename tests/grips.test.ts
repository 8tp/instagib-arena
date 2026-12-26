// How the sixteen guns are held, by every robot, in first person and seen from
// outside.   node --import tsx --test tests/grips.test.ts
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { VIEWMODEL_BASE } from '../src/game/constants';
import { CARRY_HANDS, ViewmodelMotion, type ViewmodelMotionFrame } from '../src/game/viewmodel-motion';
import { CharacterAnimator } from '../src/game/character-anim';
import { Character } from '../src/game/character/character';
import { wearCloseHands } from '../src/game/character/close-hands';
import { GUN_SCALE } from '../src/game/character/hold';
import { attachRailgun, disposeRailgun } from '../src/game/character/gun';
import { B } from '../src/game/character/rig';
import { BODY_IDS } from '../src/game/character/robots/registry';
import { prepareBody } from '../src/game/character/body';
import { CoilDriver, type GunAction } from '../src/game/gun/coil-driver';
import { MOVE, TRAVEL } from '../src/game/gun/gun-geometry';
import { FirstPersonHands } from '../src/game/gun/hands';
import { FLOURISH, INSPECT, RAISE, touchOf, type Clip } from '../src/game/gun/hands/clips';
import { ARM_BONES, J } from '../src/game/gun/hands/geometry';
import { gripOf } from '../src/game/gun/hands/grips';
import { ARM_SCALE } from '../src/game/gun/hands/rig';
import { GUNS, closeUp, contact, inHands, seat, surface, type Lod } from './grip-measure';

const MM = 0.001;
const mm = (v: number) => `${(v / MM).toFixed(1)} mm`;

before(async () => {
  for (const id of BODY_IDS) assert.ok(await prepareBody(id));
});

test('there are sixteen guns, and each has its own place for the front hand', () => {
  assert.equal(GUNS.length, 16);
  assert.equal(new Set(GUNS.map((g) => gripOf(g.key).left.p.join())).size > 6, true);
});

// Gun-space sizes of a hand: first person, and on a robot (killcam, Locker, cards).
const VIEWS: [string, Lod, number][] = [
  ['first person', 'high', ARM_SCALE / CARRY_HANDS.scale],
  ['seen from outside', 'low', 1 / GUN_SCALE],
];
for (const [view, lod, scale] of VIEWS) {
  test(`${view}: the front palm carries every gun from below, and no hand cuts into it`, () => {
    for (const { key, finish } of GUNS) {
      const gun = surface(finish, lod);
      const { left, right } = gripOf(key);
      const [x, y, z] = left.p;
      let under = 1;
      for (let i = 0; i < gun.length; i += 3) if (Math.abs(gun[i] - x) < 0.03 && Math.abs(gun[i + 2] - z) < 0.03) under = Math.min(under, gun[i + 1]);
      const n = new THREE.Vector3(...left.n).normalize();
      assert.ok(n.y > 0.95, `${key}: the palm faces up`);
      assert.ok(y <= under + 3 * MM, `${key}: the palm at ${mm(y)} is below the gun's underside at ${mm(under)}`);
      for (const id of BODY_IDS) {
        const who = `${key}, ${id}`;
        const l = contact(left, -1, id, gun, scale);
        const r = contact(right, 1, id, gun, scale);
        assert.ok(Math.abs(l.palm) <= 3 * MM, `${who}: front palm ${mm(l.palm)} from the gun`);
        assert.ok(Math.abs(r.palm) <= 3 * MM, `${who}: right palm ${mm(r.palm)} from the grip`);
        assert.ok(l.cut <= 4 * MM, `${who}: the front ${l.where} is ${mm(l.cut)} in the gun`);
        assert.ok(r.cut <= 4 * MM, `${who}: the right ${r.where} is ${mm(r.cut)} in the gun`);
        // The Popgun's finger lies along the frame.
        if (right.trigger) assert.ok(Math.abs(r.trigger) <= 4 * MM, `${who}: the first finger is ${mm(-r.trigger)} from the trigger`);
      }
    }
  });
}

// ── First person, on the move ────────────────────────────────────────────────
type Play = { name: string; sec: number; go?: (m: ViewmodelMotion) => void; f?: Partial<ViewmodelMotionFrame>; shot?: boolean; clip?: Clip };
const PLAYS: Play[] = [
  { name: 'a shot and the reload', sec: 1.5, go: (m) => m.onFire(), shot: true },
  { name: 'running', sec: 0.5, f: { groundSpeed: 9, lateralSpeed: 5 } },
  { name: 'falling', sec: 0.5, f: { grounded: false, verticalSpeed: -12 } },
  { name: 'landing', sec: 0.6, go: (m) => m.onLand(12) },
  { name: 'swimming', sec: 1, f: { grounded: false, water: 1 } },
  { name: 'raising the gun', sec: 0.8, go: (m) => m.onSpawn(false), clip: RAISE },
  { name: 'a multi-kill', sec: 0.8, go: (m) => m.onMultiKill(false), clip: FLOURISH },
  { name: 'the inspect', sec: 3.2, go: (m) => m.startInspect(false, true), clip: INSPECT },
];

// Plays it at 60 Hz and looks at every `every`th frame.
function watch(model: string | null, hands: FirstPersonHands, p: Play, every: number, look: (t: number, group: THREE.Group, a: GunAction) => void): void {
  const m = new ViewmodelMotion();
  m.setGun(model);
  hands.setGun(model);
  const coil = new CoilDriver(null);
  const group = new THREE.Group();
  let now = 1000;
  const step = (f: Partial<ViewmodelMotionFrame>, charge: number) => {
    now += 1000 / 60;
    coil.external = true;
    coil.externalMs = now;
    coil.charge = charge;
    coil.sample(now, true);
    const v = m.update({ dt: 1 / 60, yaw: 0, pitch: 0, groundSpeed: 0, lateralSpeed: 0, grounded: true, zoom: 0, reducedEffects: false, hands: true, action: coil.action, ...f });
    group.position.set(VIEWMODEL_BASE.x + v.x, VIEWMODEL_BASE.y + v.y, VIEWMODEL_BASE.z + v.z);
    group.rotation.set(v.rx, v.ry, v.rz);
    group.scale.setScalar(v.scale);
    hands.update(1 / 60, group, coil.action, m);
  };
  for (let i = 0; i < 12; i++) step({}, 1);
  look(0, group, coil.action);
  p.go?.(m);
  if (p.shot) coil.fire(now);
  for (let i = 1; i <= p.sec * 60; i++) {
    step(p.f ?? {}, p.shot ? Math.min(1, i / 72) : 1);
    if (i % every === 0) look(i / 60, group, coil.action);
  }
  for (let i = 0; i < 40; i++) step({}, 1);
  look(p.sec + 0.6, group, coil.action);
}

test('first person: no hand goes through a gun on the move, and both come back to the same spot', async () => {
  const hands = new FirstPersonHands();
  await hands.setBody('body.classic');
  for (const { key, finish } of GUNS) {
    const model = key === 'standard' ? null : key;
    const still = surface(finish, 'high', 'hands', (m) => m !== MOVE.PUMP && m !== MOVE.TRIGGER);
    const pump = surface(finish, 'high', 'hands', (m) => m === MOVE.PUMP);
    const gun = new Float32Array(still.length + pump.length);
    gun.set(still);
    const touchClip = touchOf(model);
    const plays = touchClip ? [...PLAYS, { name: 'its own touch', sec: touchClip.sec, clip: touchClip, go: (m: ViewmodelMotion) => m['play'](touchClip) }] : PLAYS;
    for (const p of plays) {
      let start: { left: THREE.Vector3; right: THREE.Vector3 } | null = null;
      watch(model, hands, p, p.clip ? 8 : 6, (t, group, a) => {
        for (let i = 0; i < pump.length; i++) gun[still.length + i] = pump[i] + (i % 3 === 2 ? a.pump * TRAVEL.pump : 0);
        const { left, right } = inHands(hands, group, 'body.classic', gun);
        const who = `${key}, ${p.name}, ${t.toFixed(2)} s`;
        // A clip that takes the hand away may brush the gun on the way.
        assert.ok(left.cut <= (p.clip ? 8 : 5) * MM, `${who}: the front ${left.where} is ${mm(left.cut)} in the gun`);
        assert.ok(right.cut <= 7 * MM, `${who}: the right ${right.where} is ${mm(right.cut)} in the gun`);
        assert.ok(Math.abs(right.palm) <= 4 * MM, `${who}: the right palm is ${mm(right.palm)} off the grip`);
        if (p.f || !p.clip && !p.shot) assert.ok(Math.abs(left.palm) <= 4 * MM, `${who}: the front palm is ${mm(left.palm)} off the gun`);
        const at = wrists(hands, group);
        if (!start) start = at;
        else if (t > p.sec) for (const side of ['left', 'right'] as const) assert.ok(at[side].distanceTo(start[side]) < 2 * MM, `${who}: the ${side} hand comes back ${mm(at[side].distanceTo(start[side]))} off`);
      });
    }
  }
});
const wrists = (hands: FirstPersonHands, group: THREE.Group) => {
  const inv = group.matrix.clone().invert();
  const at = (i: number) => new THREE.Vector3().setFromMatrixPosition(hands.mesh.skeleton.bones[i].matrix).applyMatrix4(inv);
  return { left: at(J.hand), right: at(ARM_BONES + J.hand) };
};

// ── On a robot ───────────────────────────────────────────────────────────────
type Move = { name: string; v?: [number, number]; pitch?: number; air?: boolean };
const DEG = Math.PI / 180;
const MOVES: Move[] = [
  { name: 'standing' },
  { name: 'running', v: [0, 8] },
  { name: 'strafing left', v: [-8, 0] },
  { name: 'strafing right', v: [8, 0] },
  { name: 'running back', v: [0, -8] },
  { name: 'in the air', v: [0, 8], air: true },
  { name: 'looking up', pitch: 35 * DEG },
  { name: 'looking down', pitch: -35 * DEG },
  { name: 'looking far up', pitch: 70 * DEG },
  { name: 'looking far down', pitch: -70 * DEG },
  { name: 'running, looking up', v: [0, 8], pitch: 45 * DEG },
];

// One robot with one gun, a second of one move; `look` runs on a few frames.
function play(ch: Character, move: Move, look: (frame: number) => void): void {
  const anim = new CharacterAnimator(ch);
  const pos = new THREE.Vector3();
  anim.respawn(pos);
  for (let i = 0; i < 60; i++) {
    pos.x += (move.v?.[0] ?? 0) / 60;
    pos.z -= (move.v?.[1] ?? 0) / 60;
    if (move.air) pos.y = i < 20 ? 0 : Math.max(0, 6 * ((i - 20) / 60) - 9 * ((i - 20) / 60) ** 2);
    anim.update({ dt: 1 / 60, yaw: 0, pitch: move.pitch ?? 0, pos });
    if (i < 30 || i % 5) continue;
    ch.root.updateMatrixWorld(true);
    look(i);
  }
  anim.dispose();
}

test('both hands stay on the gun and the barrel on the aim, whatever the robot does', () => {
  const at = new THREE.Vector3();
  const want = new THREE.Vector3();
  for (const id of BODY_IDS) {
    for (const { key, finish } of GUNS) {
      const ch = new Character({ body: id });
      assert.equal(ch.body, id);
      const gun = attachRailgun(ch, finish, 'far');
      for (const m of MOVES) {
        const pitch = m.pitch ?? 0;
        play(ch, m, (i) => {
          const who = `${key}, ${id}, ${m.name}, frame ${i}`;
          const aim = new THREE.Vector3(0, 0, -1).applyQuaternion(gun.getWorldQuaternion(new THREE.Quaternion()));
          if (i === 55) assert.ok(aim.angleTo(want.set(0, Math.sin(pitch), -Math.cos(pitch))) < 0.2 * DEG, `${who}: barrel off the aim`);
          // The front hand is where this gun's hold wants it.
          gun.localToWorld(want.copy(ch.hold.wrist[0]).divideScalar(GUN_SCALE));
          at.setFromMatrixPosition(ch.rig.bones[B.handL].matrixWorld);
          // (At 70° the arm is as long as it gets.)
          assert.ok(at.distanceTo(want) < (Math.abs(pitch) > 60 * DEG ? 8 : 3) * MM, `${who}: front hand ${mm(at.distanceTo(want))} off`);
        });
      }
      disposeRailgun(gun);
      ch.dispose();
    }
  }
});

test('the stock rests in the shoulder pocket: flat on the armour, not in it', () => {
  for (const { key, finish } of GUNS) {
    const stock = surface(finish, 'low', 'stock');
    for (const id of BODY_IDS) {
      const ch = new Character({ body: id });
      const gun = attachRailgun(ch, finish);
      for (const m of MOVES) {
        const pitch = Math.abs(m.pitch ?? 0);
        // Standing: a few millimetres, and breathing, which starts anywhere, moves the plate by
        // one more (Pencil on Dart: 11.2 to 12.1). A step or a look tips it a little.
        const [inside, gap, plate] = m.name === 'standing' ? [5, 5, 13] : pitch < 1 * DEG ? [12, 14, 22] : pitch < 40 * DEG ? [20, 30, 60] : [35, 55, 100];
        play(ch, m, (i) => {
          if (i % 10) return;
          const s = seat(ch, gun, stock);
          const who = `${key}, ${id}, ${m.name}, frame ${i}`;
          assert.ok(s.gap >= -inside * MM, `${who}: the stock is ${mm(-s.gap)} in the armour`);
          assert.ok(s.gap <= gap * MM, `${who}: the stock ends ${mm(s.gap)} short`);
          assert.ok(s.plate <= plate * MM, `${who}: the butt plate is ${mm(s.plate)} off on average`);
        });
      }
      disposeRailgun(gun);
      ch.dispose();
    }
  }
});

// The two taunts with the gun, played through and stopped at any moment: it stays in
// the right hand and in sight, the front hand comes and goes from below.
test('a taunt with the gun: the hands stay on it, and come back to the same spot', async () => {
  const TAUNTS = [['flourish', 2, 3.5], ['railspin', 1.8, 2.7], ['flourish', 2, 0.6], ['railspin', 1.8, 1.9]] as const;
  const pos = new THREE.Vector3();
  for (const [n, { key, finish }] of GUNS.entries()) {
    const metal = surface(finish, 'low');
    const id = BODY_IDS[n % BODY_IDS.length];
    const ch = new Character({ body: id });
    const gun = attachRailgun(ch, finish);
    await wearCloseHands(ch);
    for (const [kind, held, stop] of TAUNTS) {
      const anim = new CharacterAnimator(ch);
      anim.respawn(pos);
      for (let i = 0; i < 20; i++) anim.update({ dt: 1 / 60, yaw: 0, pitch: 0, pos });
      ch.root.updateMatrixWorld(true);
      const before = closeUp(ch, gun, metal).left.palm;
      anim.playEmote(kind);
      for (let i = 0; i <= (stop + 0.7) * 60; i++) {
        if (i === Math.round(stop * 60)) anim.playEmote(null);
        anim.update({ dt: 1 / 60, yaw: 0, pitch: 0, pos });
        const t = i / 60;
        const last = i + 1 > (stop + 0.7) * 60;
        if (i % 6 && !last && t !== held) continue;
        const who = `${key}, ${id}, ${kind} stopped at ${stop}, ${t.toFixed(2)} s`;
        assert.ok(!anim.currentEmote || anim.emoteShowsGun, `${who}: the gun is gone`);
        ch.root.updateMatrixWorld(true);
        const { left, right } = closeUp(ch, gun, metal);
        assert.ok(left.cut < 10 * MM, `${who}: front hand cuts in, ${left.where} ${mm(left.cut)}`);
        assert.ok(right.cut < 4 * MM && Math.abs(right.palm) < 3 * MM, `${who}: right hand ${mm(right.palm)}, ${right.where} ${mm(right.cut)}`);
        if (t === held && stop > held) assert.ok(Math.abs(left.palm) < 3 * MM, `${who}: front palm ${mm(left.palm)} off`);
        if (last) assert.ok(Math.abs(left.palm - before) < 1 * MM, `${who}: the front hand came back ${mm(left.palm - before)} off`);
      }
      anim.dispose();
    }
    disposeRailgun(gun);
    ch.dispose();
  }
});
