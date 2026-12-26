// The pool's light front door, in the main bundle: buildMapMesh hangs one on a
// map with water (map.userData.pool), and whoever runs the match feeds it the
// match clock and what happens near the water. The heavy part (view.ts, the
// loops, splashes) loads on its own, only when such a map is shown.
//
// Nobody feeding it (menu backdrop, thumbnails)? It runs on its own clock.

import * as THREE from 'three';
import type { ArenaMap } from '../arena-map-data';
import type { Vec3 } from '../types';
import type { PoolShade } from './shade';
import type { PoolLook, PoolView } from './view';

export type PoolEvent =
  | { kind: 'body'; id: string; x: number; y: number; z: number; alive: boolean }
  | { kind: 'shot'; from: Vec3; to: Vec3 }
  | { kind: 'boost'; at: Vec3 };

export class PoolHandle {
  readonly group = new THREE.Group();
  private view: PoolView | null = null;
  private matchMs: number | null = null;
  private readonly born = performance.now();
  private scene: THREE.Scene | null = null;
  private gone = false;
  ready: Promise<void> = Promise.resolve(); // the water itself is there to draw
  private reduced = false;

  constructor(
    private readonly map: ArenaMap,
    private readonly shade: PoolShade,
    private readonly look: PoolLook,
    private readonly mats: THREE.Material[],
    private low: boolean,
    private plain = false,
  ) {
    this.group.name = 'pool-root';
    this.load();
  }

  private load() {
    const { low, plain } = this;
    this.ready = import('./view').then(({ PoolView }) => {
      if (this.gone || low !== this.low || plain !== this.plain) return;
      this.view?.group.removeFromParent();
      this.view?.dispose();
      this.view = new PoolView(this.map, this.shade, this.look, low, plain);
      this.view.lens.reduced = this.reduced;
      this.group.add(this.view.group);
    });
  }

  // The match clock, ms since it went live (see water/tide.ts).
  setClock(matchMs: number) {
    this.matchMs = matchMs;
  }

  event(e: PoolEvent) {
    this.view?.event(e);
  }

  // The reduced-effects setting: no drops on the lens, no light shafts.
  setReduced(on: boolean) {
    this.reduced = on;
    if (this.view) this.view.lens.reduced = on;
  }

  setLow(low: boolean, plain: boolean) {
    if (low === this.low && plain === this.plain) return;
    this.low = low;
    this.plain = plain;
    for (const m of this.mats) {
      if (low) delete m.defines!.POOL_RICH;
      else m.defines!.POOL_RICH = '';
      m.needsUpdate = true;
    }
    this.load();
  }

  attach(scene: THREE.Scene) {
    this.scene = scene;
    live.add(this);
    scene.onBeforeRender = (renderer, _s, camera, target) => {
      const ms = this.matchMs ?? performance.now() - this.born;
      this.view?.frame(ms, camera, !target, renderer.toneMappingExposure, scene.fog instanceof THREE.Fog ? scene.fog : null);
    };
  }

  dispose() {
    this.gone = true;
    live.delete(this);
    if (this.scene) this.scene.onBeforeRender = () => {};
    this.view?.dispose();
    this.view = null;
  }
}

const live = new Set<PoolHandle>();
// Graphics level changed while the map is up.
export function setPoolQuality(low: boolean, plain = false): void {
  for (const p of live) p.setLow(low, plain);
}

export const poolOf = (map: THREE.Object3D): PoolHandle | null => (map.userData.pool as PoolHandle | undefined) ?? null;
