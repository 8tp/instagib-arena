// The pose on the Winner and Play of the Game cards: the gun up across the chest.
// Every robot with every gun: both hands on it, nothing through the head, a hat or
// what is on the back, all of it in the picture, still when asked, taunts come back.
//   node --import tsx --test tests/hero.test.ts
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { CharacterAnimator } from '../src/game/character-anim';
import { getBodyGeometry, prepareBody } from '../src/game/character/body';
import { wearCloseHands } from '../src/game/character/close-hands';
import { Character } from '../src/game/character/character';
import { attachRailgun, disposeRailgun, type AttachedRailgun } from '../src/game/character/gun';
import { HERO } from '../src/game/character/hero';
import { GUN_SCALE } from '../src/game/character/hold';
import { B, REST_ABS } from '../src/game/character/rig';
import { BODY_IDS, type BodyId } from '../src/game/character/robots/registry';
import { WornGear, wearableIds } from '../src/game/wearables';
import { armsReady, prepareArms } from '../src/game/gun/hands/geometry';
import { GUNS } from './grip-measure';
import { pressHead } from './robot-wear';

before(() => Promise.all(BODY_IDS.map((id) => prepareBody(id))));

const pos = new THREE.Vector3();
const STEPS = Array.from({ length: 25 }, (_, i) => i * 0.04); // the way into it
function stand(ch: Character): CharacterAnimator {
  const anim = new CharacterAnimator(ch);
  anim.respawn(pos);
  return anim;
}
function at(anim: CharacterAnimator, t: number, dt = 1 / 60) {
  anim.hero = t;
  anim.update({ dt, yaw: 0, pitch: 0, pos });
  anim.character.root.updateMatrixWorld(true);
}

// ── What cuts into what ──────────────────────────────────────────────────────
const v = new THREE.Vector3();
function meshTris(root: THREE.Object3D): number[] {
  const out: number[] = [];
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m.material as THREE.Material).blending === THREE.AdditiveBlending || /flash|glow/.test(m.name)) return;
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    for (let i = 0; i < (ix ?? p).count; i++) v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld).toArray(out, out.length);
  });
  return out;
}
function bodyTris(ch: Character, bones: readonly number[]): number[] {
  const { position, skinIndex } = getBodyGeometry(ch.body).geometry.attributes;
  const out: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const b = skinIndex.getX(i);
    if (!bones.includes(b) || ch.rig.boneScale[b] < 0.5) continue;
    const r = REST_ABS[b];
    pressHead(b, v.fromBufferAttribute(position, i), ch.uniforms.uHat.value);
    v.set(v.x - r[0], v.y - r[1], v.z - r[2]).applyMatrix4(ch.rig.bones[b].matrixWorld).toArray(out, out.length);
  }
  return out;
}

const CELL = 0.03;
const [e1, e2, d, s, h, q] = Array.from({ length: 6 }, () => new THREE.Vector3());
// Where the edge a-b goes through triangle t of T.
function pierce(P: number[], a: number, b: number, T: number[], t: number, hits: THREE.Box3) {
  e1.set(T[t + 3] - T[t], T[t + 4] - T[t + 1], T[t + 5] - T[t + 2]);
  e2.set(T[t + 6] - T[t], T[t + 7] - T[t + 1], T[t + 8] - T[t + 2]);
  d.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
  const det = e1.dot(h.crossVectors(d, e2));
  if (Math.abs(det) < 1e-14) return;
  const u = s.set(P[a] - T[t], P[a + 1] - T[t + 1], P[a + 2] - T[t + 2]).dot(h) / det;
  const w = d.dot(q.crossVectors(s, e1)) / det;
  const k = e2.dot(q) / det;
  if (u < 0 || w < 0 || u + w > 1 || k < 0 || k > 1) return;
  hits.expandByPoint(h.set(P[a], P[a + 1], P[a + 2]).addScaledVector(d, k));
}
function cells(T: number[], t: number, f: (key: number) => void) {
  const lo = [0, 1, 2].map((c) => Math.floor(Math.min(T[t + c], T[t + 3 + c], T[t + 6 + c]) / CELL) + 200);
  const hi = [0, 1, 2].map((c) => Math.floor(Math.max(T[t + c], T[t + 3 + c], T[t + 6 + c]) / CELL) + 200);
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) f((x * 1000 + y) * 1000 + z);
}
type Cells = Map<number, number[]>;
function sorted(T: number[]): Cells {
  const grid: Cells = new Map();
  for (let t = 0; t < T.length; t += 9) cells(T, t, (key) => void (grid.get(key)?.push(t) ?? grid.set(key, [t])));
  return grid;
}
// The box round all the places where the two meet (empty = they don't).
function meet(A: number[], G: number[], grid: Cells): THREE.Box3 {
  const hits = new THREE.Box3();
  for (let t = 0; t < A.length; t += 9) {
    const seen = new Set<number>();
    cells(A, t, (key) => {
      for (const g of grid.get(key) ?? []) {
        if (seen.has(g)) continue;
        seen.add(g);
        for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
          pierce(A, t + a, t + b, G, g, hits);
          pierce(G, g + a, g + b, A, t, hits);
        }
      }
    });
  }
  return hits;
}
const mm = (b: THREE.Box3) => b.getSize(new THREE.Vector3()).toArray().map((x) => Math.round(x * 1000)).join(' x ');

// The front of the card (replay-stage.ts): the lens, 24 degrees and a metre of robot.
const FAR = 0.5 / Math.tan((12 * Math.PI) / 180);
function across(T: number[]): [number, number] {
  let [min, max] = [9, -9];
  const [c, n] = [Math.cos(HERO.turn), Math.sin(HERO.turn)];
  for (let i = 0; i < T.length; i += 3) {
    const x = ((-T[i] * c - T[i + 2] * n) * FAR) / (FAR + T[i + 2] * c - T[i] * n);
    min = Math.min(min, x);
    max = Math.max(max, x);
  }
  return [min, max];
}

const each = (f: (ch: Character, gun: AttachedRailgun, who: string, anim: CharacterAnimator) => void, bodies: readonly BodyId[] = BODY_IDS, guns = GUNS) => {
  for (const body of bodies) {
    for (const { key, finish } of guns) {
      const ch = new Character({ body });
      const gun = attachRailgun(ch, finish);
      const anim = stand(ch);
      f(ch, gun, `${body}, ${key}`, anim);
      anim.dispose();
      disposeRailgun(gun);
      ch.dispose();
    }
  }
};

test('both hands are on the gun all the way into the pose', () => {
  const want = new THREE.Vector3();
  each((ch, gun, who, anim) => {
    for (const t of STEPS) {
      at(anim, t);
      for (const [side, bone] of [B.handL, B.handR].entries()) {
        gun.localToWorld(want.copy(ch.hold.wrist[side]).divideScalar(GUN_SCALE));
        const off = v.setFromMatrixPosition(ch.rig.bones[bone].matrixWorld).distanceTo(want);
        assert.ok(off < 0.002, `${who}, ${t.toFixed(2)} s: ${side ? 'right' : 'left'} hand ${(off * 1000).toFixed(1)} mm off`);
      }
    }
  });
});

test('the gun is up, clear of head and shoulders, all of it in the picture', () => {
  const NEVER = [B.head, B.crest, B.neck, B.clavicleL, B.clavicleR, B.upperArmL, B.upperArmR, B.foreArmL, B.hips, B.thighL, B.thighR];
  each((ch, gun, who, anim) => {
    at(anim, HERO.still);
    const G = meshTris(gun);
    const grid = sorted(G);
    const cut = meet(bodyTris(ch, NEVER), G, grid);
    assert.ok(cut.isEmpty(), `${who}: the gun goes through the robot (${mm(cut)} mm)`);
    // On the chest it only rests; the cuff may press on it where the cuff itself hides it.
    for (const [where, bones, deep] of [['chest', [B.chest, B.spine], 0.012], ['right cuff', [B.foreArmR], 0.032]] as const) {
      const cut = meet(bodyTris(ch, bones), G, grid);
      assert.ok(cut.isEmpty() || cut.max.z - cut.min.z < deep, `${who}: too deep in the ${where} (${mm(cut)} mm)`);
    }
    const up = gun.localToWorld(new THREE.Vector3(0, 0, -1)).sub(gun.localToWorld(new THREE.Vector3())).normalize();
    assert.ok(up.y > 0.7, `${who}: the muzzle isn't up`);
    // 1440x810 is the narrowest: 300 px to the right of them, the words end 390 px to the left.
    const [min, max] = across(G);
    assert.ok(max < 292 / 810, `${who}: the muzzle ends ${Math.round(300 - max * 810)} px from the edge`);
    const elbow = across(bodyTris(ch, [B.foreArmR, B.upperArmR]))[0];
    assert.ok(Math.min(min, elbow) > -365 / 810, `${who}: ${Math.round(390 + Math.min(min, elbow) * 810)} px to the words`);
  });
});

test('no hat and nothing on the back meets the gun', () => {
  const guns = GUNS.filter((g) => ['standard', 'celestial', 'reaper'].includes(g.key));
  each((ch, gun, who, anim) => {
    const gear = new WornGear(ch);
    for (const slot of ['hat', 'back'] as const) {
      for (const id of wearableIds(slot)) {
        gear.setLook(slot, { d: id });
        at(anim, HERO.still);
        gear.update(1 / 60, { camDist: 1 });
        ch.root.updateMatrixWorld(true);
        const G = meshTris(gun);
        const cut = meet(meshTris(ch.sockets[slot === 'hat' ? 'headTop' : 'back']), G, sorted(G));
        assert.ok(cut.isEmpty(), `${who}: the gun goes through ${id} (${mm(cut)} mm)`);
      }
      gear.setLook(slot, null);
    }
    gear.dispose();
  }, BODY_IDS, guns);
});

const snapshot = (ch: Character) => ch.rig.bones.flatMap((b) => b.matrixWorld.toArray());
const apart = (a: number[], b: number[]) => a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0);

test('reduced motion: nothing moves', () => {
  each((ch, _gun, who, anim) => {
    at(anim, HERO.still);
    const first = snapshot(ch);
    for (let i = 0; i < 90; i++) at(anim, HERO.still);
    assert.ok(apart(first, snapshot(ch)) < 1e-6, `${who}: moves`);
  }, BODY_IDS, GUNS.slice(0, 1));
});

test('a taunt starts from the pose and comes back to it without a jump', () => {
  // In steps this short a fast hand moves 20 mm; a jump would be as big as ever.
  const DT = 1 / 960;
  for (const kind of ['flourish', 'railspin', 'laugh', 'wave'] as const) {
    each((ch, _gun, who, anim) => {
      for (let i = 0; i < 10; i++) at(anim, HERO.still);
      const pose = snapshot(ch);
      const hands = () => [B.handL, B.handR, B.head, B.chest].map((b) => new THREE.Vector3().setFromMatrixPosition(ch.rig.bones[b].matrixWorld));
      let last = hands();
      anim.playEmote(kind);
      for (let i = 0; i < 2400; i++) {
        if (i === 1200) anim.playEmote(null);
        at(anim, HERO.still, DT);
        const now = hands();
        for (const [k, p] of now.entries()) assert.ok(p.distanceTo(last[k]) < 0.025, `${who}, ${kind}, frame ${i}: a jump of ${(p.distanceTo(last[k]) * 1000).toFixed(0)} mm`);
        last = now;
      }
      assert.equal(anim.currentEmote, null);
      assert.ok(apart(pose, snapshot(ch)) < 1e-3, `${who}, ${kind}: it doesn't come back`);
    }, ['body.classic', 'body.chunk'], GUNS.slice(0, 1));
  }
});

test('in a match nothing changes: the live stance is back the moment the card is gone', () => {
  each((ch, _gun, who, anim) => {
    const live = () => {
      anim.hero = null;
      anim.update({ dt: 0, yaw: 0, pitch: 0, pos });
      ch.root.updateMatrixWorld(true);
      return snapshot(ch);
    };
    const before = live();
    at(anim, HERO.still, 0);
    assert.ok(apart(before, snapshot(ch)) > 0.05);
    assert.ok(apart(before, live()) < 1e-6, `${who}: the stance is another one`);
  }, BODY_IDS, GUNS.slice(0, 1));
});

test('fingers that are not ready yet are finished on the spot, never missing', async () => {
  for (const body of BODY_IDS) {
    const ch = new Character({ body });
    const slow = prepareArms(body); // a few milliseconds per frame...
    void wearCloseHands(ch);
    assert.equal(ch.closeUp, false); // ...so the card waits (replay-stage.ts),
    void wearCloseHands(ch, true); // but not for ever.
    assert.equal(ch.closeUp, true, body);
    assert.equal(await slow, armsReady(body)); // (both made the same one)
    assert.equal(ch.closeUp, true, body);
    ch.fingers!.off();
    assert.equal(ch.closeUp, false);
    ch.dispose();
  }
});
