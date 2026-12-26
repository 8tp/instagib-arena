// One robot wearing a look: the game's own body, gear, gun and animation. Used
// by the street, the dressing room and the pictures.

import * as THREE from 'three';
import { CharacterAnimator } from '../../game/character-anim';
import { Character } from '../../game/character/character';
import { wearCloseHands } from '../../game/character/close-hands';
import { HeelTrail, trailRank } from '../../game/character/heel-trail';
import { attachRailgun, disposeRailgun, type AttachedRailgun } from '../../game/character/gun';
import { emoteById, railgunFinishById, type KillEffectStyle } from '../../game/cosmetics';
import { dyeById } from '../../game/dyes';
import { coilMarks } from '../../game/gun/coil-marks';
import type { Look } from '../../game/items/types';
import { emoteClip, type AnyEmoteKind } from '../../game/emotes';
import { unusualKindOf, WornGear } from '../../game/wearables';
import { changed } from '../../juice/stage/parts';
import { RobotActs } from '../../juice/stage/robot-acts';
import type { RobotLook } from '../look';

const HERE = new THREE.Vector3();
const AHEAD = new THREE.Vector3(0, 0, -1);
const STILL = new THREE.Vector3();
const STEP = 1 / 60;
const SPRINT = 14.5; // m/s: fast enough for a full trail
const HANDS_BACK = 0.5; // seconds after a taunt until they can take the gun again

export class Robot {
  readonly group = new THREE.Group();
  readonly ch: Character;
  readonly anim: CharacterAnimator;
  readonly gear: WornGear;
  gun: AttachedRailgun | null = null;
  pitch = 0;
  private look: RobotLook | null = null;
  dressed: Promise<void> = Promise.resolve(); // its shape is on, and its hands
  private gone = false;
  private emoteLeft = 0;
  private gunIn = 0;
  private trail: HeelTrail | null = null;
  private sprintLeft = 0;
  private readonly way = new THREE.Vector3();
  private readonly wind = new THREE.Vector3();
  readonly acts: RobotActs;

  // `hands: false`: too far away, or out of the picture, for hands with fingers.
  constructor(look: RobotLook, private readonly opts: { gun?: boolean; shadow?: boolean; runs?: boolean; hands?: boolean } = {}) {
    const castShadow = opts.shadow ?? true;
    this.ch = new Character({ colorHex: look.color, castShadow });
    this.group.add(this.ch.root);
    this.anim = new CharacterAnimator(this.ch, { driveYaw: !!opts.runs, holdGun: opts.gun !== false });
    this.gear = new WornGear(this.ch, { castShadow, close: opts.hands !== false });
    this.acts = new RobotActs(this);
    this.setLook(look);
  }

  setLook(look: RobotLook) {
    const was = this.look;
    this.look = look;
    const { items } = look;
    if (was?.color !== look.color || was.who !== look.who || was.items.dye?.d !== items.dye?.d) this.ch.wearDye(dyeById(items.dye?.d), look.color, look.who);
    if (!was || was.body !== look.body) this.dressed = this.dress(look.body);
    this.gear.setLook('hat', items.hat ?? null);
    this.gear.setLook('face', items.face ?? null);
    this.gear.setLook('back', items.back ?? null);
    this.gear.setUnusual(unusualKindOf(items.hat ?? null));
    if (this.opts.gun !== false && (!this.gun || was?.items.finish?.d !== items.finish?.d)) {
      const shown = this.gun?.visible ?? true;
      disposeRailgun(this.gun);
      this.gun = attachRailgun(this.ch, railgunFinishById(items.finish?.d ?? 'gun.stock').data);
      this.gun.visible = shown;
    }
    this.gun?.setMarks(coilMarks(items.mark));
    const part = was && changed(was, look);
    if (part) this.acts.land(part);
  }

  private async dress(body: string | undefined) {
    await this.ch.setBody(body);
    if (this.gone || this.opts.hands === false) return;
    await wearCloseHands(this.ch);
    if (!this.gone) this.anim.updateStatic(0); // they hold the gun a little differently
  }

  // Settle into the standing pose (first frame, still pictures).
  settle(seconds = 0.6) {
    for (let t = 0; t < seconds; t += STEP) this.update(STEP);
  }

  // Freeze a taunt at `t` seconds.
  pose(kind: AnyEmoteKind, t: number) {
    this.anim.playEmote(kind, true);
    this.anim.setEmoteTime(t, 1);
    this.anim.updateStatic(0);
    this.showGun(emoteClip(kind).gun);
    for (let i = 0; i < 30; i++) this.gear.update(STEP);
  }

  // Play a taunt from the start; twice when it is short.
  taunt(id: string) {
    const kind = emoteById(id).kind;
    const clip = emoteClip(kind);
    this.anim.playEmote(kind, true);
    this.emoteLeft = clip.duration * (clip.duration < 2.8 ? 2 : 1);
    this.showGun(clip.gun);
  }

  // Run on the spot, side on, with this trail behind the heels.
  sprint(look: Look | undefined, seconds = 1.9) {
    const rank = trailRank(look);
    if (!rank) return;
    if (this.trail?.rank !== rank) {
      this.trail?.dispose();
      this.trail = new HeelTrail(this.ch, rank);
    }
    this.sprintLeft = seconds;
    this.acts.face(1.15, seconds - 0.25);
  }

  get taunting() {
    return this.emoteLeft > 0;
  }

  update(dt: number, pos: THREE.Vector3 = HERE, yaw = 0) {
    if (this.emoteLeft > 0) {
      this.emoteLeft -= dt;
      if (this.emoteLeft <= 0) {
        this.anim.playEmote(null);
        this.gunIn = HANDS_BACK;
      }
    } else if (this.gunIn > 0 && (this.gunIn -= dt) <= 0) this.showGun(true);
    if (this.sprintLeft > 0 && dt > 0) {
      this.sprintLeft -= dt;
      const pace = SPRINT * Math.min(1, this.sprintLeft / 0.25);
      pos = this.way.addScaledVector(AHEAD, pace * dt);
      this.wind.copy(AHEAD).transformDirection(this.ch.root.matrixWorld).multiplyScalar(-pace);
    } else this.way.set(0, 0, 0);
    this.anim.update({ dt, yaw, pitch: this.pitch, pos });
    if (!this.opts.runs) this.acts.step(dt);
    this.gear.update(dt);
    this.trail?.update(dt, this.sprintLeft > 0 ? this.wind : STILL);
  }

  // Top of whatever is on the head, in metres above the feet.
  get top() {
    return Math.max(1.86, this.gear.headTopY() || 0);
  }

  // Blown apart it has the plain hands; the fingers come back with the rest.
  die(style: KillEffectStyle, floor: number) {
    this.ch.fingers?.off();
    this.anim.die({ y: floor }, style);
  }
  back() {
    this.anim.respawn();
    if (this.ch.fingers) void wearCloseHands(this.ch);
  }

  private showGun(on: boolean) {
    if (this.gun) this.gun.visible = on;
  }

  dispose() {
    this.gone = true;
    this.group.removeFromParent();
    this.gear.dispose();
    this.trail?.dispose();
    disposeRailgun(this.gun);
    this.gun = null;
    this.anim.dispose();
    this.ch.dispose();
  }
}
