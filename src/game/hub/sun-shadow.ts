// From farther away nobody misses the shadow at somebody's feet, and in a crowd the sun's pass
// costs as much as the people do: so only those near by cast one.
import type * as THREE from 'three';

const NEAR = 13, SLACK = 1.5; // m from the camera
const AGAIN = 0.4; // s between looks at what somebody puts on meanwhile

export class SunShadow {
  private on = true;
  private wait = 0;
  constructor(private readonly root: THREE.Object3D) {}

  step(far: number, dt: number): void {
    const on = far < (this.on ? NEAR + SLACK : NEAR);
    this.wait -= dt;
    if (on === this.on && (on || this.wait > 0)) return;
    this.on = on;
    this.wait = AGAIN;
    this.root.traverse((o) => {
      if (on ? !o.userData.casts : !o.castShadow) return;
      o.castShadow = on;
      o.userData.casts = !on; // (the big screen still wants to know: screen.ts)
    });
  }
}
