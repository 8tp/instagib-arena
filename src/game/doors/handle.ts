// The doors' light front door in the main bundle (the way water/pool-handle.ts
// is the pool's): buildMapMesh hangs one on a map with noclip doors, and whoever
// runs the match tells it where everybody is.

import * as THREE from 'three';
import type { ArenaMap } from '../arena-map-data';
import type { DoorsView } from './view';

export class DoorsHandle {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  private view: DoorsView | null = null;
  private gone = false;

  constructor(map: ArenaMap, glow: (x: number, y: number, z: number) => number) {
    this.group.name = 'doors-root';
    this.ready = import('./view').then(({ DoorsView }) => {
      if (this.gone) return;
      this.view = new DoorsView(map, glow);
      this.group.add(this.view.mesh);
    }, () => {}); // no black sheet: the doorway still works
  }

  body(id: string, x: number, y: number, z: number, alive: boolean) {
    this.view?.body(id, x, y, z, alive);
  }

  dispose() {
    this.gone = true;
    this.view?.dispose();
    this.view = null;
  }
}

export const doorsOf = (map: THREE.Object3D): DoorsHandle | null => (map.userData.doors as DoorsHandle | undefined) ?? null;
