// The light front door, in the main bundle, of what only the Plaza draws (as doors/handle.ts
// is the doors'): buildMapMesh hangs one on the map, whoever runs the game tells it who is there.
import * as THREE from 'three';
import type { Character } from '../character/character';
import type { HubCar, HubPerson, HubStall } from './protocol';
import type { PlazaScenery } from './scenery';
import type { Lit } from './shapes';

export class SceneryHandle {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  private view: PlazaScenery | null = null;
  private gone = false;
  private casino = true;
  private calm = false;

  constructor(low: boolean, lit: Lit) {
    this.group.name = 'plaza-root';
    this.ready = import('./scenery').then(({ PlazaScenery }) => {
      if (this.gone) return;
      this.view = new PlazaScenery(low, lit);
      this.view.setCasino(this.casino);
      this.view.setCalm(this.calm);
      this.group.add(this.view.group);
    }).catch((e: unknown) => console.warn('[plaza] without its scenery:', e)); // one can still walk there
  }

  // Before a frame is drawn. `self`: your own body, which casts a shadow also when it isn't drawn.
  update(dt: number, people: Iterable<Character>, renderer: THREE.WebGLRenderer, self: Character | null = null): void {
    this.view?.update(dt, people, renderer, self);
  }
  // Whose cars stand on the market's spots, and what is on the free ones. Every frame, if one
  // likes. `clock`: the server's, ms.
  park(cars: ReadonlyMap<number, HubCar>, stalls: readonly HubStall[], people: ReadonlyMap<string, HubPerson>, clock: number): void {
    this.view?.park(cars, stalls, people, clock);
  }
  lights(x: number, y: number, z: number): boolean {
    return this.view?.screen.lights(x, y, z) ?? false;
  }
  // Less motion: no film, a still of it.
  setCalm(calm: boolean): void {
    if (calm === this.calm) return;
    this.calm = calm;
    this.view?.setCalm(calm);
  }
  setCasino(on: boolean): void {
    this.casino = on;
    this.view?.setCasino(on);
  }
  dispose(): void {
    this.gone = true;
    this.view?.dispose();
    this.view = null;
  }
}

export const sceneryOf = (map: THREE.Object3D): SceneryHandle | null => (map.userData.plaza as SceneryHandle | undefined) ?? null;
