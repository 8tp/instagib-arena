// Everything a match can bring into view for the first time, drawn once before
// it starts: a stand-in player wearing one of each kind of thing, every bot, one
// of each gun, every effect. Shaders are linked first (warm.ts), then a single frame
// behind the loading screen uploads the geometry and textures. After that a
// first shot, a first kill or a player joining in a hat costs nothing extra.
//
// The probes are kept (detached) for the length of the match: the browser
// frees a program with the last material that uses it.

import * as THREE from 'three';
import { BOTS } from './bot-looks';
import type { BotModel } from './bots';
import { Character } from './character/character';
import { GibBurst } from './character/gibs';
import { CharacterOutline, type OutlineStyle } from './character/outline';
import { DEFAULT_NAME_COLOR, type KillEffectStyle } from './cosmetics';
import { getFxContext } from './fx-pool';
import { DOWN } from './fx/cuts';
import { killBlast } from './fx/finishers';
import { fxWorld } from './fx/fx-settings';
import { muzzleBlast } from './fx/shot-fx';
import { UnusualEffect } from './fx/unusuals';
import { buildGunNow } from './gun/custom/prepare';
import { gunProbes } from './gun/prewarm';
import { BodyGear } from './look-runtime';
import type { RemotePlayer } from './remote-player';
import type { PostFxPipeline } from './renderer';
import { buildReplayActor } from './replay';
import type { ArenaMap } from './map';
import { painted, programsReady } from './warm';
import { Railgun } from './weapon';

const AHEAD = 5; // metres in front of the camera

export class Rehearsal {
  private readonly world = new THREE.Group();
  private readonly gun: THREE.Object3D;
  private readonly unusual = new UnusualEffect('storm');
  private readonly standIn: RemotePlayer | null;
  private readonly bots: { body: Character; gear: BodyGear }[] = []; // each bot's robot and what it wears

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly postFx: PostFxPipeline,
    model: BotModel | null,
    lowSpec: boolean,
    outline: OutlineStyle | null,
  ) {
    const guns = gunProbes(lowSpec);
    this.gun = guns.viewmodel;
    this.world.add(guns.world, this.unusual.group);
    this.standIn = model && dressStandIn(scene, model);
    if (this.standIn) this.world.add(this.standIn.group);
    if (outline && this.standIn?.body) new CharacterOutline(this.standIn.body, outline); // goes with the body
    for (const { looks } of model ? BOTS : []) {
      const body = new Character();
      const gear = new BodyGear(body.sockets.headTop);
      gear.setLooks(looks);
      if (outline) new CharacterOutline(body, outline);
      this.bots.push({ body, gear });
      this.world.add(body.root);
    }
  }

  // Never throws: a match without a warm-up only hitches.
  async run(alive: () => boolean, map: ArenaMap, finisher: KillEffectStyle): Promise<void> {
    const { scene, postFx } = this;
    const restoreFx = getFxContext(scene).prewarmBegin();
    scene.add(this.world);
    postFx.viewmodel.camera.add(this.gun);
    this.world.visible = false;
    this.gun.visible = false;
    try {
      await postFx.warm(alive);
      await programsReady(this.renderer, alive);
      if (alive()) this.draw(map, finisher);
      await painted();
    } catch (err) {
      console.warn('[game] warm-up skipped', err);
    } finally {
      restoreFx();
      this.world.removeFromParent();
      this.gun.removeFromParent();
    }
  }

  private draw(map: ArenaMap, finisher: KillEffectStyle) {
    this.camera.updateWorldMatrix(true, false);
    this.world.position.set(0, 0, -AHEAD).applyMatrix4(this.camera.matrixWorld);
    this.shootOnce(map, finisher);
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    for (const root of [this.world, this.gun]) {
      root.traverse((o) => {
        if (!o.visible) hidden.push(o);
        if (o.frustumCulled) culled.push(o);
        o.visible = true;
        o.frustumCulled = false;
      });
    }
    this.postFx.render();
    getFxContext(this.scene).clear();
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  }

  // A shot into the floor and a kill, for real: their code has run once, and their beams,
  // buffers and shaders are there before anybody fires.
  private shootOnce(map: ArenaMap, finisher: KillEffectStyle) {
    const ctx = getFxContext(this.scene);
    ctx.step(0); // (takes over the quality, which empties it)
    const at = this.world.position, eye = this.camera.position;
    const to = fxWorld.ray?.(eye, DOWN, 60) ?? at; // (ahead there may be no floor)
    const c = new THREE.Color(1, 0.5, 0.1);
    new Railgun().spawnBeam(eye.clone(), new THREE.Vector3(to.x, to.y, to.z), this.scene, undefined, undefined, map);
    muzzleBlast(ctx, at.x, at.y, at.z, null, c, false);
    const styles = finisher === 'pulse' ? [finisher] : (['pulse', finisher] as const);
    styles.forEach((style, i) => {
      killBlast(ctx, style, { x: at.x, y: at.y, z: at.z, dx: 0, dy: 0, dz: -1, far: AHEAD }, c, c, true, 1);
      const body = this.bots[i]?.body; // (nobody ever sees it whole again)
      if (!body) return;
      const burst = new GibBurst(body);
      burst.start(0, 0, 0, { y: to.y }, style);
      burst.update(1 / 60);
    });
    ctx.step(1 / 60);
  }

  dispose() {
    this.standIn?.dispose(this.scene);
    for (const { body, gear } of this.bots) {
      gear.dispose();
      body.dispose();
    }
    this.unusual.dispose();
  }
}

function dressStandIn(scene: THREE.Scene, model: BotModel): RemotePlayer {
  buildGunNow('prism', 'far'); // gun.spectrum: every special gun on a player shares its material
  const body = buildReplayActor(
    {
      id: 'stand-in',
      kind: 'remote',
      name: ' ',
      team: null,
      hat: 'hat.cap',
      unusual: 'unusual.none',
      nameColor: DEFAULT_NAME_COLOR,
      looks: {
        hat: { d: 'hat.cap', f: 1 },
        face: { d: 'face.aviators' },
        back: { d: 'back.cape.crimson' },
        finish: { d: 'gun.spectrum', s: 'sheen.team', k: 'ks.fire' },
      },
    },
    scene,
    model,
  );
  body.setStreak(10);
  body.playTauntLook({ d: 'emote.gg', e: 'fx.sunbeams' }, 3);
  body.driveLocal(0, 0, 0, 0, 0.2); // far enough into the clip for the sign to be out
  body.driveLocal(0, 0, 0, 0, 0.2);
  return body;
}
