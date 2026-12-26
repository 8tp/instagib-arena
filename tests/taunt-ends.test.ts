// Somebody else's taunt, on your screen: it ends by its time, when they walk off and
// when they die, and each time the body is back in the movement of one that never taunted.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';

registerHooks({
  resolve: (id, from, next) => (/^virtual:|\/custom\/load$|\.(css|webp|png|jpg|svg|woff2)$|\?(url|raw)$/.test(id) ? { url: 'data:text/javascript,export default ""', shortCircuit: true } : next(id, from)),
});
// The name over a head is drawn on a canvas.
const pen: object = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 80 }) : () => pen), set: () => true });
Object.assign(globalThis, { Path2D: class { addPath() {} }, document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }), fonts: { check: () => true, load: async () => [], add: () => {} } } });

const { loadBotModel } = await import('../src/game/bots');
const { emoteClip } = await import('../src/game/emotes');
const { RemotePlayer } = await import('../src/game/remote-player');
type Snapshot = Parameters<InstanceType<typeof RemotePlayer>['apply']>[0];

const model = await loadBotModel();
const DT = 1 / 60;
const KIND = 'cheer'; // both hands up, the gun away
const LONG = emoteClip(KIND).duration;
const RUN = 6; // m/s
const STANDING = 0.1;

type Anim = { currentEmote: string | null; playEmote: (kind: string | null, restart?: boolean) => void };
const inside = (p: InstanceType<typeof RemotePlayer>) => p as unknown as { anim: Anim; weaponGroup: THREE.Object3D };

// Two of the same robot on the same way; only one of them taunts.
function pair() {
  const scene = new THREE.Scene();
  const [one, twin] = ['a', 'b'].map((id) => new RemotePlayer(id, 'Somebody', scene, model));
  let x = 0;
  const step = (seconds: number, speed = 0) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      x += speed * DT;
      for (const p of [one, twin]) {
        p.apply({
          id: p.id, name: p.name, pos: { x, y: 0, z: 0 }, yaw: 0, pitch: 0, frags: 0, deaths: 0, invulnMs: 0, team: null,
          hat: 'hat.none', unusual: 'unusual.none', emote: 'emote.cheer', nameColor: 'name.default', spawnEffect: 'spawn.beam', title: 'title.none', titleText: '',
          railColor: 'rail.cyan', railgunFinish: 'gun.stock', crosshair: '', ping: 0, admin: false, verified: false, receivedAt: 0,
        } as unknown as Snapshot, DT);
      }
    }
  };
  // The furthest any part of the one is from the same part of the other, in metres.
  const apart = () => {
    const parts = [one, twin].map((p) => {
      p.group.updateMatrixWorld(true);
      const at: THREE.Vector3[] = [];
      p.body!.root.traverse((o) => {
        const s = o as THREE.SkinnedMesh;
        if (s.isSkinnedMesh) for (const b of s.skeleton.bones) at.push(new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
        at.push(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
      });
      return at;
    });
    assert.equal(parts[0].length, parts[1].length);
    return Math.max(...parts[0].map((v, i) => v.distanceTo(parts[1][i])));
  };
  // Standing, everybody breathes at their own beat, a few centimetres; running they are the same.
  const back = (when: string, near = 0.01) => {
    assert.equal(one.isTaunting, false, `${when}: the taunt is over`);
    assert.equal(inside(one).anim.currentEmote, null, `${when}: no taunt's movement is left`);
    assert.equal(inside(one).weaponGroup.visible, true, `${when}: the gun is in the hands again`);
    assert.ok(apart() < near, `${when}: moves like one that never taunted (${(apart() * 100).toFixed(1)} cm apart)`);
  };
  step(0.5);
  return { one, twin, step, apart, back };
}
const taunt = (p: ReturnType<typeof pair>, seconds: number) => {
  p.one.playTaunt(KIND, undefined, LONG);
  p.step(seconds);
  assert.equal(p.one.isTaunting, true);
  assert.ok(p.apart() > 0.5, 'the taunt is to be seen');
};

test('a taunt nobody breaks off ends by its time, and then they run like everybody', () => {
  const p = pair();
  taunt(p, LONG - 0.1);
  p.step(1);
  p.back('standing after it', STANDING);
  p.step(1, RUN);
  p.back('running after it');
});

test('walking off ends it', () => {
  const p = pair();
  taunt(p, 0.6);
  p.step(1.5, RUN);
  p.back('running');
});

test('dying ends it, and one that had run out before does not come back', () => {
  for (const seconds of [0.6, LONG + 1]) {
    const p = pair();
    p.one.playTaunt(KIND, undefined, LONG);
    p.step(seconds);
    for (const who of [p.one, p.twin]) who.markDead();
    p.step(4);
    p.back(`alive again, dead ${seconds.toFixed(1)} s into it`, STANDING);
    p.step(1, RUN);
    p.back('and running');
  }
});

test('ending an ended taunt does nothing', () => {
  const p = pair();
  taunt(p, LONG - 0.1);
  p.step(1);
  p.step(0.5, RUN);
  p.one.endTaunt();
  p.step(DT, RUN);
  p.back('in the middle of a run');
  // Nor does it keep the next one from starting.
  p.step(1);
  taunt(p, 0.6);
});
