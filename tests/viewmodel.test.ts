import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VIEWMODEL_BASE } from '../src/game/constants';
import { CoilDriver } from '../src/game/gun/coil-driver';
import { ARM_BONES, J, PALM_AT, REST, palmX } from '../src/game/gun/hands/geometry';
import { POSES } from '../src/game/gun/hands/poses';
import { ARM_SCALE, ArmRig, HandTarget, handQuat } from '../src/game/gun/hands/rig';
import { ViewmodelMotion, type ViewmodelMotionFrame, type ViewmodelPose } from '../src/game/viewmodel-motion';

// The first-person gun: what it may never do to a player's aim, and what the
// hands promise. Run with: node --import tsx --test tests/viewmodel.test.ts

const STILL: ViewmodelMotionFrame = {
  dt: 1 / 60, yaw: 0, pitch: 0, groundSpeed: 0, lateralSpeed: 0, grounded: true, zoom: 0, reducedEffects: false, verticalSpeed: 0,
};
// Barrel tip in camera space.
function muzzle(p: ViewmodelPose): THREE.Vector3 {
  return new THREE.Vector3(0, 0.03, -0.9)
    .multiplyScalar(p.scale)
    .applyEuler(new THREE.Euler(p.rx, p.ry, p.rz))
    .add(new THREE.Vector3(VIEWMODEL_BASE.x + p.x, VIEWMODEL_BASE.y + p.y, VIEWMODEL_BASE.z + p.z));
}
// Distance of the barrel tip from the crosshair, in half picture heights at FOV 90.
const clear = (p: ViewmodelPose) => {
  const m = muzzle(p);
  return Math.hypot(m.x, m.y) / -m.z;
};
const run = (m: ViewmodelMotion, sec: number, f: Partial<ViewmodelMotionFrame> = {}, each?: (p: ViewmodelPose, t: number) => void, hz = 60) => {
  let p!: ViewmodelPose;
  for (let i = 0; i < Math.round(sec * hz); i++) {
    p = m.update({ ...STILL, ...f, dt: 1 / hz });
    each?.(p, (i + 1) / hz);
  }
  return { ...p };
};

test('hands on or off: the muzzle is on the same point, at rest', () => {
  const a = new ViewmodelMotion();
  const b = new ViewmodelMotion();
  a.setIntensity(0);
  b.setIntensity(0);
  assert.ok(muzzle(run(a, 0.1, { hands: true })).distanceTo(muzzle(run(b, 0.1))) < 1e-6);
});

test('the clear space round the crosshair is no smaller with the hands on', () => {
  const moves: [string, Partial<ViewmodelMotionFrame>, (m: ViewmodelMotion) => void][] = [
    ['shot', {}, (m) => m.onFire()],
    ['run', { groundSpeed: 9 }, () => {}],
    ['fall', { grounded: false, verticalSpeed: -12 }, () => {}],
    ['land', {}, (m) => m.onLand(12)],
    ['boost', { grounded: false, verticalSpeed: 14 }, (m) => m.onBoost()],
    ['dash', { groundSpeed: 14 }, (m) => m.onDash(0, 1)],
    ['multi-kill', {}, (m) => m.onMultiKill(false)],
  ];
  for (const [name, f, go] of moves) {
    const least = [true, false].map((hands) => {
      const m = new ViewmodelMotion();
      run(m, 0.5, { ...f, hands });
      go(m);
      let lo = 9;
      run(m, 1, { ...f, hands }, (p) => (lo = Math.min(lo, clear(p))));
      return lo;
    });
    assert.ok(least[0] > least[1] - 0.012, `${name}: ${least[0].toFixed(3)} with hands, ${least[1].toFixed(3)} without`);
  }
});

test('swimming moves the gun slowly and never closer to the crosshair than standing', () => {
  for (const hands of [true, false]) {
    const dry = run(new ViewmodelMotion(), 0.5, { hands });
    const m = new ViewmodelMotion();
    let lo = 9;
    let last = muzzle(run(m, 0.5, { hands }));
    let step = 0;
    run(m, 20, { hands, grounded: false, water: 1 }, (p) => {
      const at = muzzle(p);
      step = Math.max(step, at.distanceTo(last));
      last = at;
      lo = Math.min(lo, clear(p));
    });
    assert.ok(lo > clear(dry) - 0.012, `${lo.toFixed(3)} in the water, ${clear(dry).toFixed(3)} standing, hands ${hands}`);
    assert.ok(step < 0.004, `${step.toFixed(4)} m in one frame`); // jumping in is no jolt
  }
});

test('fidgets leave the clear space alone and stop at the first input', () => {
  for (const model of [null, 'prism', 'dragon', 'tesla', 'reaper', 'seraph', 'oblivion', 'celestial', 'sovereign', 'popgun', 'fork', 'valve', 'rosewindow', 'shipinabottle', 'repeater', 'pencil']) {
    const m = new ViewmodelMotion();
    m.setGun(model);
    const rest = clear(run(m, 1, { hands: true }));
    let lo = 9;
    let seen = 0;
    run(m, 40, { hands: true }, (p) => {
      lo = Math.min(lo, clear(p));
      if (m.handClip) seen++;
    });
    assert.ok(seen > 200, `${model}: a fidget plays`);
    assert.ok(lo > rest - 0.012, `${model}: ${lo.toFixed(3)} against ${rest.toFixed(3)} at rest`);
  }
  for (const [name, f, go] of [
    ['look', { yaw: 0.01 }, null],
    ['move', { groundSpeed: 3 }, null],
    ['zoom', { zoom: 0.5 }, null],
    ['shot', {}, (m: ViewmodelMotion) => m.onFire()],
  ] as [string, Partial<ViewmodelMotionFrame>, ((m: ViewmodelMotion) => void) | null][]) {
    const m = new ViewmodelMotion();
    run(m, 7, { hands: true });
    assert.ok(m.handClip, 'a fidget is on');
    go?.(m);
    let yaw = 0;
    for (let i = 0; i < 24; i++) m.update({ ...STILL, hands: true, ...f, yaw: f.yaw ? (yaw += f.yaw) : 0 });
    assert.ok(!m.handClip, `${name} stops it within 0.4 s`);
  }
});

test('an inspect goes low with the first step or turn, and a shot, jump, dash or zoom ends it', () => {
  const apart = (p: ViewmodelPose, q: ViewmodelPose) => muzzle(p).distanceTo(muzzle(q));
  for (const hands of [true, false]) {
    const rest = { ...run(new ViewmodelMotion(), 0.3, { hands }) };
    const start = (f: Partial<ViewmodelMotionFrame> = {}, moving = false, reduced = false) => {
      const m = new ViewmodelMotion();
      m.setIntensity(0.51); // little but the clip moves the gun
      run(m, 0.1, { hands, ...f });
      m.startInspect(reduced, hands, moving);
      return m;
    };
    // Started on the move (calm or not): never nearer to the crosshair than at rest.
    for (const reduced of [false, true]) {
      const m = start({ groundSpeed: 9 }, true, reduced);
      let n = 0;
      run(m, 2.6, { hands, groundSpeed: 9 }, (p) => {
        assert.ok(clear(p) > clear(rest) - 0.012, `${clear(p).toFixed(3)} against ${clear(rest).toFixed(3)}`);
        if (m.inspecting) n++;
      });
      assert.ok(n > (reduced ? 90 : 140), 'it plays on');
    }
    // Moving off or turning in the middle of one: down within 0.15 s, and it stays down.
    for (const [name, f] of [['a step', { groundSpeed: 3 }], ['a fall', { grounded: false }], ['a turn', { yaw: 0.02 }]] as [string, Partial<ViewmodelMotionFrame>][]) {
      const m = start();
      const up = { ...run(m, 1.1, { hands }) };
      let yaw = 0;
      let p = up;
      for (let i = 0; i < 9; i++) p = m.update({ ...STILL, hands, ...f, yaw: f.yaw ? (yaw += f.yaw) : 0 });
      assert.ok(m.inspecting, `${name} does not end it`);
      assert.ok(clear(p) > clear(rest) - 0.02, `${name}: ${clear(p).toFixed(3)}`);
      run(m, 1.2, { hands, yaw }, (q) => assert.ok(clear(q) > clear(rest) - 0.02, `${name}, then still`));
    }
    for (const [name, go, f] of [
      ['a jump', (m) => m.onJump(), { grounded: false }],
      ['a dash', (m) => m.onDash(1, 0), { groundSpeed: 14 }],
      ['a boost', (m) => m.onBoost(), { grounded: false }],
      ['zoom', () => {}, { zoom: 0.5 }],
    ] as [string, (m: ViewmodelMotion) => void, Partial<ViewmodelMotionFrame>][]) {
      const m = start();
      run(m, 1.2, { hands });
      go(m);
      run(m, 0.2, { hands, ...f });
      assert.ok(!m.inspecting, `${name} ends it within 0.2 s`);
    }
    const shot = new ViewmodelMotion();
    run(shot, 0.3, { hands });
    shot.onFire();
    const plain = { ...run(shot, 1 / 60, { hands }) };
    const m = new ViewmodelMotion();
    run(m, 0.1, { hands });
    m.startInspect(false, hands);
    run(m, 1.2, { hands });
    assert.ok(apart(m.update({ ...STILL, hands }), rest) > 0.1);
    m.onFire();
    assert.ok(apart(run(m, 1 / 60, { hands }), plain) < 0.004);
    assert.equal(m.handClip, null);
  }
});

test('a shot takes the gun back to where it belongs at once', () => {
  const kick = new ViewmodelMotion();
  run(kick, 0.3, { hands: true });
  kick.onFire();
  const plain = run(kick, 1 / 60, { hands: true });
  for (const start of ['onSpawn', 'onMultiKill'] as const) {
    const m = new ViewmodelMotion();
    run(m, 0.1, { hands: true });
    m[start](false);
    run(m, 0.2, { hands: true });
    m.onFire();
    assert.ok(muzzle(run(m, 1 / 60, { hands: true })).distanceTo(muzzle(plain)) < 0.004, start);
  }
});

test('after a death or a replay the gun is as new, whatever it was doing, and it comes up', () => {
  const act = (charge: number, sinceFire: number) => ({ charge, sinceFire, sinceReady: 1e3, left: 1 - charge, work: 0, breech: 0, pump: 0 });
  const doing: [string, number, Partial<ViewmodelMotionFrame>, ((m: ViewmodelMotion) => void)?][] = [
    ['inspect, side-on', 1.1, {}, (m) => m.startInspect(false, true)],
    ['inspect, its top', 2.2, {}, (m) => m.startInspect(false, true)],
    ['inspect on the run', 1.2, { groundSpeed: 9 }, (m) => m.startInspect(false, true, true)],
    ['inspect, let go', 0.03, { groundSpeed: 9 }, (m) => (m.startInspect(false, true), m.onDash(0, 1))],
    ['fidget', 7.2, {}],
    ['multi-kill', 0.2, {}, (m) => m.onMultiKill(false)],
    ['spawn clip', 0.1, {}, (m) => m.onSpawn(false)],
    ['dash', 0.05, { groundSpeed: 14, lateralSpeed: 14 }, (m) => m.onDash(0, 1)],
    ['wall jump', 0.05, { grounded: false, verticalSpeed: 8 }, (m) => m.onWallJump(1)],
    ['boost', 0.05, { grounded: false, verticalSpeed: 14, pitch: -1, boostReady: true }, (m) => m.onBoost()],
    ['landing', 0.05, {}, (m) => m.onLand(14)],
    ['swimming', 3.3, { grounded: false, water: 1 }],
    ['slide', 0.4, { groundSpeed: 12, slide: 1 }],
    ['recharge', 0.1, { action: act(0.1, 0.1) }, (m) => m.onFire()],
    ['zoom, or the lens of a killcam', 1, { zoom: 1 }],
  ];
  for (const hands of [true, false]) for (const [name, sec, f, go] of doing) {
    if (!hands && (name === 'fidget' || name === 'multi-kill')) continue; // these need the hands
    const m = new ViewmodelMotion();
    const rest = run(m, 0.2, { hands });
    go?.(m);
    const p = run(m, sec, { hands, ...f });
    const off = Math.max(...(['x', 'y', 'z', 'rx', 'ry', 'rz'] as const).map((k) => Math.abs(p[k] - rest[k])));
    assert.ok(off > 0.01, `${name}: the gun is somewhere else (${off.toFixed(3)})`);
    const other = {};
    assert.ok(m.heldBy(other) && !m.heldBy(other), 'once, as it changes hands');
    run(m, 2.4, { hands, zoom: 1, idle: false }); // the killcam has a long lens
    assert.ok(m.heldBy(null));
    const fresh = new ViewmodelMotion();
    for (const g of [m, fresh]) g.onSpawn(false);
    for (let i = 0; i < 180; i++) {
      const at = { ...STILL, hands, yaw: 2, groundSpeed: i > 40 ? 9 : 0 };
      const now = { ...m.update(at) };
      assert.deepEqual(now, { ...fresh.update(at) }, `${name}, frame ${i}`);
      if (i === 0) assert.ok(now.rz > 0.3 && now.y < rest.y - 0.15, 'from below');
      if (i < 36) assert.ok(m.handClip, 'the spawn clip plays');
      else if (i > 38) assert.ok(!m.handClip && Math.abs(now.rz) < 0.1 && Math.abs(now.ry - rest.ry) < 0.1, `${name}: straight again`);
    }
  }
});

test('no inspect while the gun is still coming up, with or without the clip', () => {
  for (const motion of [1, 0]) {
    const m = new ViewmodelMotion();
    m.setIntensity(motion);
    run(m, 3);
    assert.ok(m.inHand);
    m.onSpawn(false);
    run(m, 0.9, {}, () => assert.ok(!m.inHand));
    run(m, 0.2);
    assert.ok(m.inHand && !m.handClip);
  }
});

test('motion 0 holds the gun still except for the shot; reduced effects never fidget', () => {
  const m = new ViewmodelMotion();
  m.setIntensity(0);
  const at = run(m, 0.1, { hands: true });
  m.onLand(12);
  m.onDash(1, 1);
  m.onBoost();
  m.onSpawn(false);
  m.onMultiKill(false);
  run(m, 20, { hands: true, groundSpeed: 9, lateralSpeed: 9 }, (p) => {
    for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz'] as const) assert.ok(Math.abs(p[k] - at[k]) < 1e-9, k);
  });
  m.onFire();
  assert.ok(run(m, 1 / 60, { hands: true }).z > at.z + 0.03);
  const r = new ViewmodelMotion();
  run(r, 30, { hands: true, reducedEffects: true }, () => assert.equal(r.handClip, null));
});

test('the same motion at 30, 60 and 240 fps', () => {
  const ends = [30, 60, 240].map((hz) => {
    const m = new ViewmodelMotion();
    run(m, 0.5, { hands: true, groundSpeed: 6 }, undefined, hz);
    m.onFire();
    m.onBoost();
    return muzzle(run(m, 0.2, { hands: true, grounded: false, verticalSpeed: 6 }, undefined, hz));
  });
  assert.ok(ends[0].distanceTo(ends[2]) < 0.004 && ends[1].distanceTo(ends[2]) < 0.002);
});

test('the last part locks home on the frame the rail is ready, whatever the recharge', () => {
  for (const cooldown of [0.4, 0.8, 1.2, 2]) {
    const d = new CoilDriver(null);
    let now = 1000;
    const step = (charge: number) => {
      now += 1000 / 60;
      d.external = true;
      d.externalMs = now;
      d.charge = charge;
      d.sample(now, false);
      return d.action;
    };
    for (let i = 0; i < 2; i++) {
      step(1);
      d.fire(now);
      let back = 0;
      let last = 0;
      for (let t = 0; t < cooldown - 1e-6; t += 1 / 60) {
        const a = step(Math.min(1, t / cooldown));
        back = Math.max(back, a.pump);
        last = a.pump;
      }
      const home = step(1);
      if (i === 0) continue; // the first recharge teaches it the rate
      assert.ok(back > 0.98, `${cooldown} s: drawn all the way back (${back.toFixed(2)})`);
      assert.ok(last > 0.02 && last < 0.5, `${cooldown} s: still closing one frame before (${last.toFixed(2)})`);
      assert.equal(home.pump, 0);
      step(1);
    }
  }
});

test('both palms land on their targets, at every offset, and no shoulder shows', () => {
  const rig = new ArmRig(new THREE.Group());
  const rest = new THREE.Vector3(...REST[J.hand]);
  for (const side of [1, -1] as const) {
    for (const x of [-0.5, 0, 0.5]) for (const y of [-0.5, 0, 0.5]) for (const z of [-0.5, 0, 0.5]) {
      const t = new HandTarget();
      t.p.set(0.4 + x, -0.4 + y, -0.6 + z);
      handQuat(side, [0.3, 0.2, -0.9], [side > 0 ? -1 : 0.5, 0.6, 0.1], t.q);
      t.pose.set(POSES.cradle);
      rig.solve(side, t, new THREE.Vector3(side * 0.35 + x, -0.5 + y, z), new THREE.Vector3(side, -1, 0));
      const o = side > 0 ? ARM_BONES : 0;
      const palm = new THREE.Vector3(palmX(null) * side - rest.x * side, PALM_AT[0] - rest.y, PALM_AT[1] - rest.z).multiplyScalar(ARM_SCALE);
      const at = palm.applyQuaternion(t.q).add(rig.wristPos(side, new THREE.Vector3()));
      assert.ok(at.distanceTo(t.p) < 1e-6);
      const s = new THREE.Vector3().setFromMatrixPosition(rig.bones[o + J.upper].matrix);
      assert.ok(s.z >= 0 || -s.y / -s.z > Math.tan((65 * Math.PI) / 180), 'under the picture at FOV 130');
    }
  }
});
