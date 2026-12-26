// "Size" and "Side" of the first-person gun: one more step after its pose, for the gun
// and the arms alike, turned round the place where the gun is held. A left-handed one is
// the mirrored picture. null: as it comes.
import * as THREE from 'three';
import type { GunSide } from '../../settings/play';
import { VIEWMODEL_BASE } from '../constants';
import { CARRY_HANDS } from '../viewmodel-motion';

const GRIP = [VIEWMODEL_BASE.x + CARRY_HANDS.x, VIEWMODEL_BASE.y + CARRY_HANDS.y, VIEWMODEL_BASE.z + CARRY_HANDS.z] as const;

export function holdOf(size: number, side: GunSide): THREE.Matrix4 | null {
  if (size === 1 && side === 'right') return null;
  const [x, y, z] = GRIP;
  return new THREE.Matrix4()
    .makeScale(side === 'left' ? -size : size, size, size)
    .multiply(new THREE.Matrix4().makeRotationY(side === 'middle' ? -CARRY_HANDS.yaw : 0))
    .setPosition(side === 'middle' ? 0 : side === 'left' ? -x : x, y, z)
    .multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z));
}

// Where your own beam is seen to leave, half a metre ahead of the eye: metres right and up.
export function beamFrom(hold: THREE.Matrix4 | null, offset: { x: number; y: number }): readonly [number, number] {
  if (!hold) return [0.16 + offset.x, -0.16 + offset.y];
  const at = new THREE.Vector3(0.38 + offset.x, -0.38 + offset.y, -1.18).applyMatrix4(hold); // the muzzle
  return [(at.x / -at.z) * 0.5, (at.y / -at.z) * 0.5];
}
