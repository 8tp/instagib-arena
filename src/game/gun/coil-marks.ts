// Coil Marks: what your frags left on the gun, an earned look with four ranks
// (progression's list says which frags give which). Rank n marks n coils, the
// one nearest the eye first.
//
//   • The standard gun wears them as heat stains in the coils' own metal: the
//     housings and claws, in the gun's shader (uMarks). What glows stays exactly
//     as it was, so a reload reads the same with four marks as with none.
//   • The custom guns have no such coils: one gold stud per rank, on the seat of
//     the kill counter, or along its top edge while the counter is there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../items/types';
import { COIL_COUNT, TRACKER_MOUNT, type TrackerMount } from './gun-geometry';
import { TRACKER_TOP } from './tracker';

// 0 … 4 marked coils for a `mark` look.
export function coilMarks(look: Look | undefined): number {
  if (look?.d !== 'mark.coil') return 0;
  const r = Math.round((look as { r?: number }).r ?? 1);
  return Number.isFinite(r) ? Math.min(COIL_COUNT, Math.max(1, r)) : 1;
}

const PITCH = 0.03;
const studGeo: THREE.BufferGeometry[] = [];
// n domed studs in a row along Z, standing on x = 0 and facing −X.
function studGeometry(n: number): THREE.BufferGeometry {
  if (!studGeo[n]) {
    const profile = [[0, 0.0048], [0.0024, 0.0044], [0.0044, 0.0032], [0.005, 0.0018], [0.0064, 0.0013], [0.0064, 0]];
    const studs = Array.from({ length: n }, (_, i) => {
      const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 14);
      g.rotateZ(Math.PI / 2);
      return g.translate(0, 0, ((COIL_COUNT - 1) / 2 - i) * PITCH);
    });
    studGeo[n] = mergeGeometries(studs);
    studGeo[n].name = `railgun-studs-${n}`;
    studGeo[n].userData.shared = true;
    for (const g of studs) g.dispose();
  }
  return studGeo[n];
}

let studMat: THREE.MeshStandardMaterial | null = null;

export class MarkStuds {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;

  constructor(mount: TrackerMount = TRACKER_MOUNT) {
    if (!studMat) {
      studMat = new THREE.MeshStandardMaterial({ color: 0xffb53a, metalness: 1, roughness: 0.3 });
      studMat.name = 'railgun-studs';
      studMat.userData.shared = true;
    }
    this.group.name = 'railgun-marks';
    this.group.position.set(...mount.position);
    this.group.rotation.y = mount.rotationY ?? 0;
    this.group.scale.setScalar(mount.scale ?? 1);
    // In the gun from the start, hidden: it compiles with the gun, not mid-match.
    this.mesh = new THREE.Mesh(studGeometry(COIL_COUNT), studMat);
    this.mesh.name = 'railgun-studs';
    this.mesh.userData.shared = true;
    this.mesh.visible = false;
    this.group.add(this.mesh);
  }

  set(n: number, counter: boolean): void {
    this.mesh.visible = n > 0;
    if (!n) return;
    this.mesh.geometry = studGeometry(n);
    this.mesh.position.set(counter ? TRACKER_TOP.x : 0, counter ? TRACKER_TOP.y : 0, 0);
    this.mesh.rotation.z = counter ? -Math.PI / 2 : 0;
    this.mesh.scale.setScalar(counter ? 0.72 : 1);
  }
}
