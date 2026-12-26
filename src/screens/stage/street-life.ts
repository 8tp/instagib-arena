// What goes on in the street behind the menu: somebody runs in, jumps and gets
// shot out of the air, somebody else dances. Every shot, beam and burst is the
// game's own.

import * as THREE from 'three';
import { railColorById } from '../../game/cosmetics';
import { EffectsManager } from '../../game/effects';
import { getFxContext } from '../../game/fx-pool';
import type { Loadout } from '../../game/items/types';
import type { RobotLook } from '../look';
import { ahead } from './places';
import { Robot } from './robot';

const LOOP = 9; // seconds from one shot to the next
const RUN = 1.15; // seconds in view before the shot
const SPEED = 8.5;
const JUMP = 10.6;
const GRAVITY = 25;
const AIR = 0.4; // seconds in the air when hit
const BEAT = 0.5; // seconds of quiet street before anybody runs in
const DRAWN = 1.25; // seconds into its dance the shipped picture has the dancer

const wear = (color: string, hat: string, more: Loadout = {}): RobotLook => ({ color, items: { hat: { d: hat }, ...more } });
const SLATE = wear('#5a86b0', 'hat.cowboy');
const SAND = wear('#e3bd80', 'hat.viking');
const ROSE = wear('#cb6a80', 'hat.beanie');
// A new player's first visit: everybody else is gray, so theirs is the only color.
const GRAY = ['hat.beanie', 'hat.cap', 'hat.hardhat'].map((h) => wear('#8b8496', h));

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const d = new THREE.Vector3();
const TAU = Math.PI * 2;
const near = (from: number, to: number) => from + ((((to - from) % TAU) + TAU * 1.5) % TAU) - Math.PI;

export class StreetLife {
  readonly fx = new EffectsManager();
  private readonly shooter: Robot;
  private readonly runner: Robot;
  private readonly dancer: Robot;
  private readonly hit = new THREE.Vector3(); // where the runner is when it is hit
  private readonly at = new THREE.Vector3();
  private t: number;
  private shot = false;
  private on = true;

  constructor(private readonly scene: THREE.Scene, plain: boolean) {
    getFxContext(scene).managed = true;
    this.fx.warm(scene);
    const [who, runs, dances] = plain ? GRAY : [SLATE, SAND, ROSE];
    this.shooter = new Robot(who, { hands: false });
    this.runner = new Robot(runs, { runs: true, hands: false });
    this.dancer = new Robot(dances, { gun: false, hands: false });
    for (const r of [this.shooter, this.runner, this.dancer]) scene.add(r.group);
    this.dancer.anim.playEmote('airguitar', true);
    this.runner.group.visible = false;
    this.t = LOOP - RUN - BEAT;
  }

  // Places are chosen by eye on the picture, so they follow the window.
  layout(cam: THREE.PerspectiveCamera) {
    const k = Math.min(1, cam.aspect / 1.6); // narrow windows: closer to the middle
    const u = (x: number) => Math.min(0.93, 0.5 + (x - 0.5) * (k < 1 ? 1.25 : 1));
    // Clear of the podium and of Live now.
    this.shooter.group.position.copy(ahead(cam, u(0.9), 0.8, 12, a)).setY(0);
    this.dancer.group.position.copy(ahead(cam, u(0.4), 0.8, 15, a)).setY(0);
    this.dancer.group.rotation.y = Math.PI + 0.3;
    ahead(cam, u(0.58), 0.36, 10.5, this.hit);
    this.aimAt(this.hit, 1);
  }

  show(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.shooter.group.visible = this.dancer.group.visible = on;
    this.quiet();
  }

  // The moment the shipped picture shows. Nobody has run in yet: whoever sees
  // pieces fly has seen who was hit.
  begin() {
    if (!this.on) return;
    this.quiet();
    this.t -= DRAWN;
    for (let s = 0; s < DRAWN; s += 1 / 60) this.update(1 / 60);
  }

  private quiet() {
    this.t = LOOP - RUN - BEAT;
    this.shot = false;
    this.runner.group.visible = false;
    this.fx.clear(this.scene);
  }

  update(dt: number) {
    if (!this.on) return this.fx.step(dt, this.scene);
    this.t += dt;
    const run = this.t - (LOOP - RUN); // seconds since the runner came in
    const r = this.runner;
    if (run >= 0 && !this.shot) {
      if (!r.group.visible) {
        r.anim.respawn();
        r.group.visible = true;
        r.ch.root.visible = true;
      }
      const left = RUN - run; // until the shot
      const air = AIR - left;
      this.at.set(this.hit.x + left * SPEED, air > 0 ? JUMP * air - (GRAVITY / 2) * air * air : 0, this.hit.z);
      r.group.position.copy(this.at);
      this.aimAt(d.copy(this.at).setY(this.at.y + 1), 1 - Math.exp(-14 * dt));
      if (run >= RUN) this.fire();
      else r.anim.update({ dt, yaw: Math.PI / 2, pitch: 0, pos: this.at });
      r.ch.root.position.set(0, 0, 0);
      r.gear.update(dt);
    } else if (this.shot) {
      r.anim.update({ dt, yaw: Math.PI / 2, pitch: 0, pos: this.at });
      if (r.anim.deathDone()) r.group.visible = false;
    }
    if (this.t >= LOOP + 4) {
      this.t -= LOOP;
      this.shot = false;
      r.group.visible = false;
    }
    if (!this.shot && run < -1) this.aimAt(d.copy(this.hit).setY(1.2), 1 - Math.exp(-2 * dt));
    this.shooter.update(dt);
    this.dancer.anim.updateStatic(dt);
    this.dancer.gear.update(dt);
    this.fx.step(dt, this.scene);
  }

  private fire() {
    this.shot = true;
    const gun = this.shooter.gun;
    if (!gun) return;
    this.shooter.group.updateMatrixWorld(true);
    gun.muzzleWorld(a);
    b.copy(this.at).setY(this.at.y + 1);
    d.copy(b).sub(a).normalize();
    b.addScaledVector(d, 1.5);
    const rail = railColorById('rail.cyan');
    getFxContext(this.scene).beams.spawn(a, b, rail.data.core, rail.data.helix, false, { mode: rail.mode });
    this.fx.spawnMuzzleFlash(this.scene, a, rail.data.helix, d, false);
    gun.notifyFire(rail.data.helix);
    const chest = d.copy(this.at).setY(this.at.y + 0.95);
    this.fx.spawnKillBurst(this.scene, chest, false, 'gibstorm', this.runner.ch.getColor(new THREE.Color()));
    this.runner.anim.die({ y: 0 }, 'gibstorm');
  }

  private aimAt(p: THREE.Vector3, k: number) {
    const g = this.shooter.group;
    const dx = p.x - g.position.x;
    const dz = p.z - g.position.z;
    const yaw = near(g.rotation.y, Math.atan2(-dx, -dz));
    g.rotation.y += (yaw - g.rotation.y) * k;
    this.shooter.pitch += (Math.atan2(p.y - 1.45, Math.hypot(dx, dz)) - this.shooter.pitch) * k;
  }

  dispose() {
    for (const r of [this.shooter, this.runner, this.dancer]) r.dispose();
    this.fx.dispose(this.scene);
  }
}
