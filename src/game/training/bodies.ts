// The robots of the drills as you see them: the match's bots, model, dye, hat,
// gun and animations. Built once when the range opens, reused for every robot.

import * as THREE from 'three';
import { BOTS, looksOfBot } from '../bot-looks';
import { MODEL_YAW_OFFSET } from '../bots';
import { CharacterAnimator, type CharacterAnimInput } from '../character-anim';
import { Character, skinColorFor } from '../character/character';
import { attachRailgun, disposeRailgun, type AttachedRailgun } from '../character/gun';
import { BOT_HEIGHT, RAIL_HELIX_COLOR } from '../constants';
import { railgunFinishById, type KillEffectStyle } from '../cosmetics';
import { dyeById } from '../dyes';
import { fxFlags } from '../fx/fx-settings';
import { BodyGear, resolveCosmetics } from '../look-runtime';
import type { Vec3 } from '../types';
import type { Actor } from './session';

type Body = {
  name: string;
  character: Character;
  anim: CharacterAnimator;
  gun: AttachedRailgun;
  gear: BodyGear;
  group: THREE.Group;
  id: string | null;
  dying: boolean;
  late: number; // seconds since its limbs last moved
};

const SPARE = 2; // for robots that are still falling apart

export class Bodies {
  private readonly all: Body[] = [];
  private tick = 0;
  private readonly input: CharacterAnimInput = { dt: 0, yaw: 0, pitch: 0, pos: new THREE.Vector3() };

  constructor(private readonly scene: THREE.Scene) {
    for (let i = 0; i < BOTS.length + SPARE; i++) this.all.push(this.build(BOTS[i % BOTS.length].name));
  }

  private build(name: string): Body {
    const looks = looksOfBot(name);
    const character = new Character({ colorHex: skinColorFor(name), far: true });
    character.wearDye(dyeById(looks.dye?.d), skinColorFor(name), name);
    const gear = new BodyGear(character.sockets.headTop);
    gear.setLooks(looks);
    const finish = railgunFinishById(resolveCosmetics(looks).railgunFinish).data;
    const gun = attachRailgun(character, fxFlags.low ? { ...finish, model: undefined } : finish, 'far');
    const anim = new CharacterAnimator(character, { driveYaw: true, holdGun: true });
    const group = new THREE.Group();
    group.add(character.root);
    return { name, character, anim, gun, gear, group, id: null, dying: false, late: 0 };
  }

  // Off the stage it is out of the scene: a hidden one would still cost its 35 matrices a frame.
  private free(b: Body) {
    b.id = null;
    b.dying = false;
    b.group.removeFromParent();
  }

  private body(id: string): Body | undefined {
    return this.all.find((b) => b.id === id && !b.dying);
  }

  private take(a: Actor): Body {
    const b =
      this.all.find((x) => x.id === null && x.name === a.name) ?? this.all.find((x) => x.id === null) ?? this.all.find((x) => x.dying) ?? this.all[0];
    b.id = a.id;
    b.dying = false;
    b.late = 0;
    this.scene.add(b.group);
    b.group.position.set(a.pos.x, a.pos.y, a.pos.z);
    b.anim.respawn(b.group.position);
    return b;
  }

  // One tick: everybody where the session has them; who is no longer there is gone.
  sync(dt: number, actors: readonly Actor[], stepped: (id: string, pos: Vec3, plants: number) => void) {
    for (const a of actors) {
      const b = this.body(a.id) ?? this.take(a);
      b.group.position.set(a.pos.x, a.pos.y, a.pos.z);
      this.input.yaw = a.yaw + MODEL_YAW_OFFSET;
      this.input.pitch = a.pitch;
    }
    this.tick++;
    for (const [i, b] of this.all.entries()) {
      if (b.id === null) continue;
      const a = b.dying ? undefined : actors.find((x) => x.id === b.id);
      if (!a && (!b.dying || b.anim.deathDone())) {
        this.free(b);
        continue;
      }
      // On the low tier the limbs take every second tick, in turns; where it stands is always exact.
      b.late += dt;
      if (fxFlags.low && a && (this.tick + i) % 2) continue;
      this.input.dt = b.late;
      b.late = 0;
      this.input.yaw = a ? a.yaw + MODEL_YAW_OFFSET : b.group.rotation.y;
      this.input.pitch = a ? a.pitch : 0;
      this.input.pos = b.group.position;
      b.anim.update(this.input);
      b.gear.update(this.input.dt);
      if (a) stepped(a.id, a.pos, b.anim.footfalls);
    }
  }

  // Shot: it breaks apart where it stands. Returns its middle, for the burst.
  kill(id: string, style: KillEffectStyle | undefined, floor: number | null): THREE.Vector3 | null {
    const b = this.body(id);
    if (!b) return null;
    b.dying = true;
    b.id = `${id} †`;
    b.anim.die(floor === null ? null : { y: floor }, style);
    return b.group.position.clone().setY(b.group.position.y + BOT_HEIGHT * 0.5);
  }

  // It shoots: where its beam starts.
  muzzle(id: string, out: THREE.Vector3): THREE.Vector3 | null {
    const b = this.body(id);
    if (!b) return null;
    b.gun.notifyFire(RAIL_HELIX_COLOR);
    return b.gun.muzzleWorld(out);
  }

  // For the outline, and the color you chose for enemies.
  outlined(each: (body: Character, show: boolean) => void) {
    for (const b of this.all) each(b.character, b.id !== null && !b.dying);
  }
  highlight(color: THREE.Color | null) {
    for (const b of this.all) {
      if (color) b.character.setLook(color, 'highlight');
      else b.character.wearDye(dyeById(looksOfBot(b.name).dye?.d), skinColorFor(b.name), b.name);
    }
  }

  clear() {
    for (const b of this.all) this.free(b);
  }

  dispose() {
    for (const b of this.all) {
      b.gear.dispose();
      disposeRailgun(b.gun);
      b.anim.dispose();
      b.character.dispose();
      b.group.removeFromParent();
    }
    this.all.length = 0;
  }
}
