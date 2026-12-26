import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VIEWMODEL_BASE } from '../src/game/constants';
import { RAILGUN_FINISHES } from '../src/game/cosmetics';
import '../src/game/gun/custom/index';
import { ViewmodelMotion, type ViewmodelMotionFrame, type ViewmodelPose } from '../src/game/viewmodel-motion';
import { buildRailgun } from '../src/game/weapon-model';

// Skins may not buy or cost anybody a view: every gun leaves the crosshair as
// clear as the standard one and covers about as much of the screen. A new gun
// is picked up by itself. If it fails here, slim down the part that sticks out.
// Run with: node --import tsx --test tests/gun-cover.test.ts
const CLOSER = 0.012; // half picture heights (~4 px at 720p)
const MORE = 1.5; // % of the screen
const TODAY = 3.12; // % at FOV 90: the standard gun before the hands came

const H = 540;
const W = 960;
type Seen = { pct: number; clear: number };

// Draws the gun's triangles into a mask; the nearest covered pixel and the share.
function look(group: THREE.Object3D, p: ViewmodelPose, fov: number): Seen {
  group.position.set(VIEWMODEL_BASE.x + p.x, VIEWMODEL_BASE.y + p.y, VIEWMODEL_BASE.z + p.z);
  group.rotation.set(p.rx, p.ry, p.rz);
  group.scale.setScalar(p.scale);
  group.updateMatrixWorld(true);
  const mask = new Uint8Array(W * H);
  const f = H / 2 / Math.tan((fov * Math.PI) / 360);
  const near = 0.01;
  group.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    // Light on top (particles, arcs, flames) is placed by its shader: see the last test.
    if (!m.isMesh || m.name === 'gun-ticker' || (m.material as THREE.Material).blending === THREE.AdditiveBlending) return;
    const pos = m.geometry.attributes.position;
    const v = new THREE.Vector3();
    const s = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      s[i * 3] = W / 2 + (v.x / -v.z) * f;
      s[i * 3 + 1] = H / 2 - (v.y / -v.z) * f;
      s[i * 3 + 2] = -v.z;
    }
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k) * 3);
      if (s[a + 2] < near || s[b + 2] < near || s[c + 2] < near) continue; // behind the eye
      const [ax, ay, bx, by, cx, cy] = [s[a], s[a + 1], s[b], s[b + 1], s[c], s[c + 1]];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) continue;
      const y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)));
      const x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)));
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= x1; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
          const w = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
          if (u >= 0 && w >= 0 && u + w <= 1) mask[y * W + x] = 1;
        }
      }
    }
  });
  let count = 0;
  let lo = 1e9;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      count++;
      lo = Math.min(lo, Math.hypot(x + 0.5 - W / 2, y + 0.5 - H / 2));
    }
  }
  return { pct: (count / (W * H)) * 100, clear: lo / (H / 2) };
}

const STILL: ViewmodelMotionFrame = { dt: 1 / 60, yaw: 0, pitch: 0, groundSpeed: 0, lateralSpeed: 0, grounded: true, zoom: 0, reducedEffects: false };
const POSES = [true, false].flatMap((hands) =>
  (['standing', 'firing'] as const).map((state) => {
    const m = new ViewmodelMotion();
    let p = m.update({ ...STILL, hands });
    if (state === 'firing') {
      m.onFire();
      p = m.update({ ...STILL, hands });
    }
    return { name: `${state}, hands ${hands ? 'on' : 'off'}`, hands, state, p: { ...p } };
  }),
);

// One finish of every model there is; no model = the standard gun.
const GUNS = new Map<string, (typeof RAILGUN_FINISHES)[number]>();
for (const f of RAILGUN_FINISHES) {
  const key = f.data.model ?? 'standard';
  if (!GUNS.has(key)) GUNS.set(key, f);
}
const measure = (key: string) => {
  const g = buildRailgun(GUNS.get(key)!.data);
  const out = POSES.flatMap((q) => [90, 120].map((fov) => ({ at: `${q.name}, FOV ${fov}`, q, fov, ...look(g.group, q.p, fov) })));
  g.dispose();
  return out;
};
const standard = measure('standard');

test('no gun comes closer to the crosshair or covers clearly more than the standard one', () => {
  assert.ok(GUNS.size >= 12);
  for (const key of GUNS.keys()) {
    if (key === 'standard') continue;
    measure(key).forEach((r, i) => {
      const s = standard[i];
      assert.ok(r.clear > s.clear - CLOSER, `${key}, ${r.at}: ${r.clear.toFixed(3)} from the crosshair, the standard gun ${s.clear.toFixed(3)}`);
      assert.ok(r.pct < s.pct + MORE, `${key}, ${r.at}: ${r.pct.toFixed(2)} % of the screen, the standard gun ${s.pct.toFixed(2)} %`);
    });
  }
});

test('with the hands off there is no more gun than there used to be', () => {
  const r = standard.find((s) => !s.q.hands && s.q.state === 'standing' && s.fov === 90)!;
  assert.ok(r.pct < TODAY, `${r.pct.toFixed(2)} %`);
  assert.ok(r.clear > 0.385, r.clear.toFixed(3));
});

test('sparks, arcs and flames stay on the outer side of the muzzle', () => {
  for (const [key, f] of GUNS) {
    const g = buildRailgun(f.data);
    g.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !/(motes|strips|fx)$/.test(m.name)) return;
      const src = (m.material as THREE.ShaderMaterial).vertexShader;
      assert.match(src, /cgAside\(.*modelViewMatrix\[2\]/, `${key}: ${m.name}`);
    });
    g.dispose();
  }
});
