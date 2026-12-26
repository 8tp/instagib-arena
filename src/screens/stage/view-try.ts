// The live picture as the spot where a controller is tried out (pad/tryout.ts): the same
// street seen from its middle, turned by the pad, with robots that run and can be hit.
import * as THREE from 'three';
import type { Settings } from '../../app-types';
import { EYE, type Tryout } from '../../pad/tryout';
import type { Live } from '../pictures';
import { View } from './view';

const COLORS = ['#e3bd80', '#5a86b0', '#c8674b', '#7fa05a', '#d9a03c', '#8a6fb0', '#4f9a94'];

export class TryView extends View {
  private readonly was: boolean[];
  private stale = true;
  private again = 0; // s until it is drawn anyway: hands and shapes come late

  constructor(host: Extract<Live, { renderer: THREE.WebGLRenderer }>, out: HTMLCanvasElement, s: Settings, shown: () => void, private readonly game: Tryout) {
    super(host, out, s, shown, {
      eye: { x: EYE.x, z: EYE.z, yaw: game.yaw, pitch: game.pitch }, run: true,
      robots: game.targets.map((t, i) => ({ color: COLORS[i % COLORS.length], at: [t.x, 0, t.z], turn: 0 })),
    });
    this.was = game.targets.map(() => false);
  }

  fired(hit: number | null): void {
    this.shoot();
    const b = hit === null ? null : this.robots[hit];
    if (!b) return;
    this.fx.spawnKillBurst(this.scene, b.group.position.clone().setY(0.95), false, this.s.killEffect, b.ch.getColor(new THREE.Color()));
    b.die(this.s.killEffect, 0);
  }

  // Once a frame, by whoever shows it. `live`: something moves.
  frame(dt: number, live: boolean): void {
    this.again -= dt;
    if (!live && !this.stale && this.again > 0) return;
    this.stale = false;
    this.again = 0.5;
    this.step(live ? dt : 0);
    if (this.mesh) this.draw();
  }
  // It has no clock of its own.
  protected redraw(): void {
    this.stale = true;
  }
  protected zooms(): boolean {
    return this.game?.zoomed ?? false;
  }
  protected isDown(i: number): boolean {
    return this.game.targets[i].gone > 0;
  }

  protected act(dt: number): void {
    const { eye } = this.cast;
    eye.yaw = this.game.yaw;
    eye.pitch = this.game.pitch;
    this.cam.rotation.set(eye.pitch + this.kick, eye.yaw, 0);
    this.game.targets.forEach((t, i) => {
      const b = this.robots[i];
      const gone = t.gone > 0;
      if (this.was[i] && !gone) b.back();
      this.was[i] = gone;
      b.group.position.set(t.x, 0, t.z);
      b.update(dt, b.group.position, t.yaw);
      b.ch.root.position.set(0, 0, 0);
    });
  }
}
