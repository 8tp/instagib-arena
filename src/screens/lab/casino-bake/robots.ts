// The game's own robots for the oven: whole, only the head, or without it.
import * as THREE from 'three';
import { B } from '../../../game/character/rig';
import type { AnyEmoteKind } from '../../../game/emotes';
import type { RobotLook } from '../../look';
import { Robot } from '../../stage/robot';

export type Pose = { part?: 'all' | 'head' | 'headless' | 'hat'; taunt?: AnyEmoteKind; at?: number; turn?: number; nod?: number; tip?: number; size?: number; gun?: boolean; eyes?: number };

// Only the triangles that belong to the head, or only the others.
function split(m: THREE.SkinnedMesh, head: boolean) {
  const g = m.geometry.clone();
  const at = g.getAttribute('skinIndex');
  const by = g.getAttribute('skinWeight');
  const isHead = (v: number) => { let [best, w] = [0, -1]; for (let k = 0; k < 4; k++) if (by.getComponent(v, k) > w) { w = by.getComponent(v, k); best = at.getComponent(v, k); } return best === B.head; };
  const y = g.getAttribute('position');
  const above = (v: number) => y.getY(v) > 1.62;
  const n = g.index ? g.index.count : at.count;
  const keep: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const t = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
    if (head ? t.some(isHead) : !t.some(isHead) && !t.every(above)) keep.push(...t);
  }
  g.setIndex(keep);
  m.geometry = g;
}

// `size`: units per metre. The middle of the head (or of the body) lies at 0.
export async function robotModel(look: RobotLook, p: Pose = {}): Promise<THREE.Object3D> {
  const part = p.part ?? 'all';
  const items = { ...look.items };
  if (part === 'head' || part === 'hat') delete items.back;
  if (part === 'headless') { delete items.hat; delete items.face; }
  const r = new Robot({ ...look, items }, { gun: !!p.gun, shadow: true, hands: part === 'all' || part === 'headless' });
  await r.dressed;
  await new Promise((f) => setTimeout(f, 250)); // hats come by themselves
  if (p.taunt) r.pose(p.taunt, p.at ?? 0.5);
  else { r.settle(0.4); }
  if (part === 'hat') r.ch.mesh.visible = false;
  else if (part !== 'all') r.ch.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) { if (o === r.ch.mesh) split(o, part === 'head'); else if (part === 'head') o.visible = false; } });
  if (part === 'headless') r.ch.rig.bones[B.head].traverse((o) => { if (o instanceof THREE.Mesh) o.visible = false; });
  r.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
  const out = new THREE.Group();
  const mid = new THREE.Vector3(0, part === 'head' ? 1.72 : 1, 0);
  if (part === 'head' || part === 'hat') {
    r.group.updateMatrixWorld(true);
    r.ch.rig.bones[B.head].getWorldPosition(mid);
    mid.y += 0.13;
  }
  r.group.position.copy(mid).negate();
  const spin = new THREE.Group();
  spin.add(r.group);
  spin.rotation.set(p.nod ?? 0, Math.PI + (p.turn ?? 0), p.tip ?? 0, 'XYZ');
  out.add(spin);
  out.scale.setScalar(p.size ?? 100);
  return out;
}
