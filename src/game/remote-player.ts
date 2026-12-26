import * as THREE from 'three';
import { applyHighlight, type BotModel } from './bots';
import { CharacterAnimator, type CharacterAnimInput } from './character-anim';
import { Character, skinColorFor } from './character/character';
import { dyeById } from './dyes';
import { attachRailgun, disposeRailgun, type AttachedRailgun } from './character/gun';
import { probeGibFloor } from './character/gibs';
import type { FootfallListener } from './locomotion';
import { BodyGear, applyFinishLook, asV3, createTauntAura, emoteKindOfLook, resolveCosmetics, vfxHooks, type EyesLike, type ResolvedCosmetics, type TauntAuraLike } from './look-runtime';
import type { AnyEmoteKind } from './emotes';
import { emoteClip } from './emotes';
import type { PairPose } from './hub/pair-poses';
import type { SeatPose } from './hub/seat-poses';
import type { Loadout, Look } from './items/types';
import {
  DEFAULT_RAILGUN_FINISH,
  isRailgunFinish,
  nameColorById,
  railgunFinishById,
  type KillEffectStyle,
} from './cosmetics';
import type { RemotePlayerSnapshot } from './net';
import { BOT_HEADSHOT_THRESHOLD, BOT_HEIGHT, BOT_RADIUS, HIT_HEIGHT, HIT_RADIUS } from './constants';
import type { AABB } from './types';
import type { Carry } from './carry';
import { NameTag, type NameSide } from './name-tag';

// The combatant faces -Z at identity. A remote player at yaw=0 is looking down
// -Z too (forward = (-sin yaw, -cos yaw)), so the model already matches with
// NO offset — rotation.y = yaw faces the look direction exactly. (Bots use a
// +π offset, but only because they're fed atan2(dx,dz) of their MOVEMENT
// vector, a different angle convention — don't copy that offset here.)
const MODEL_YAW_OFFSET = 0;

// Window after a kill during which this avatar is "dead": the body bursts into
// gibs in place (see character/gibs.ts), hides once they've shrunk away, and
// un-hides at the server's new spawn when the window ends.
const DEAD_HIDE_DURATION_SEC = 1.4;

const DEFAULT_NAME_COLOR = '#c7e0ff';

export class RemotePlayer {
  // Reused animator input (no per-frame allocation) — see animInput().
  private readonly animIn: CharacterAnimInput = { dt: 0, yaw: 0, pitch: 0, pos: new THREE.Vector3() };
  private animInput(dt: number, yaw: number, pitch: number): CharacterAnimInput {
    const ai = this.animIn;
    ai.dt = dt;
    ai.yaw = yaw;
    ai.pitch = pitch;
    ai.pos = this.group.position;
    ai.floor = this.floor;
    return ai;
  }
  id: string;
  name: string;
  team: number | null = null; // TDM team index; null otherwise (set by Game)
  floor: Carry | null = null; // what they stand on carries them (set by Game, only on the Plaza)
  group: THREE.Group;
  private teamColor: string | null = null;
  // When > 0, the player is visually "dead" until it ticks down: the body plays
  // its death in place, then hides. Set by Game on a server `kill` broadcast.
  deadTimer = 0;
  // group.visible is the AND of these two independent reasons to hide the avatar:
  // dead-and-collapsed (killcam window) and first-person-spectated (the local
  // viewer is riding this player's eyes). Kept separate so neither clobbers the other.
  private deadHidden = false;
  private firstPersonHidden = false;
  private plateHidden = false; // nameplate off while the corpse is on screen
  private modelRoot: THREE.Object3D | null = null;
  private character: Character | null = null;
  // The combatant body (null on the capsule fallback) — for viewer-side
  // overlays such as the enemy outline.
  get body(): Character | null {
    return this.character;
  }
  // Look inputs: TDM team colour > the viewer's enemy highlight > own skin.
  private highlight: THREE.Color | null = null;
  private weaponGroup: AttachedRailgun | null = null; // the attached 3rd-person railgun (recoloured on finish change)
  private railgunFinishId = DEFAULT_RAILGUN_FINISH;
  private gear: BodyGear | null = null;
  private hatId = 'hat.none';
  private unusualId = 'unusual.none';
  // v3 Looks (from meta): re-resolved only when the reference changes.
  private looksRef: Loadout | undefined = undefined;
  private resolved: ResolvedCosmetics | null = null;
  private finishLook: Look | undefined = undefined;
  // Killstreak (this life): sheen on the gun + KillstreakEyes for Professional.
  private streak = 0;
  private eyes: EyesLike | null = null;
  private eyesKey = '';
  // Active taunt: clip plays for `tauntLeft` s; cancels if the body moves away.
  private tauntLeft = 0;
  private tauntOrigin = new THREE.Vector3();
  private tauntAura: TauntAuraLike | null = null;
  private nameColorId = 'name.default';
  private spawnEffectId = 'spawn.beam';
  // Shared third-person animator (gait, aim, jump/land, gibs). Null on the
  // capsule fallback, which has nothing to animate.
  private anim: CharacterAnimator | null = null;
  private readonly nameTag: NameTag;
  // The in-world nameplate (Game hides an enemy's plate for a frame when no
  // part of the body is in line of sight — see Game.gateEnemyPlates).
  get plate(): THREE.Sprite {
    return this.nameTag.sprite;
  }
  private fallbackBody: THREE.Mesh | null = null;
  private shieldMesh: THREE.Mesh;
  private shieldMaterial: THREE.MeshBasicMaterial;
  private facing = 0;
  private pitch = 0; // view pitch (radians, + up) — drives the spine aim layer

  constructor(id: string, name: string, scene: THREE.Scene, model: BotModel | null) {
    this.id = id;
    this.name = name;
    this.group = new THREE.Group();
    if (model) this.installModel(model);
    else this.installFallback();
    this.nameTag = new NameTag({ name, pointer: skinColorFor(name) });
    this.group.add(this.nameTag.sprite);

    // Spawn-protection shield bubble — visible only during invuln window.
    // depthTest:true so walls hide it correctly; depthWrite:false so it
    // doesn't occlude things behind it through its own translucency.
    this.shieldMaterial = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.18,
      depthTest: true,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 18, 14),
      this.shieldMaterial,
    );
    this.shieldMesh.position.y = BOT_HEIGHT * 0.55;
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    scene.add(this.group);
  }

  setInvuln(remainingMs: number) {
    // The server grants respawn invuln at the moment of death; keep the bubble
    // off the corpse and let it show once the player is back at their spawn.
    const active = remainingMs > 0 && this.deadTimer <= 0;
    this.shieldMesh.visible = active;
    if (active) {
      // Slight pulse so it reads as "active". Range ~0.14-0.26 opacity.
      const phase = (performance.now() / 220) % (Math.PI * 2);
      this.shieldMaterial.opacity = 0.2 + 0.06 * Math.sin(phase);
    }
  }

  // Replay: the killer's finisher for this actor's next recorded death (set by
  // the replay just before it snaps the pose that hides the body).
  replayFinisher: KillEffectStyle | null = null;

  // `style` = the killer's finisher (how this body breaks apart).
  markDead(style?: KillEffectStyle) {
    this.deadTimer = DEAD_HIDE_DURATION_SEC;
    this.shieldMesh.visible = false;
    const p = this.group.position;
    if (this.anim?.die(probeGibFloor(p.x, p.y, p.z) ?? undefined, style)) {
      // Instagib: the body bursts into gibs where it stood (the killer's kill
      // effect plays on top from Game); it hides once the chunks are gone.
      this.deadHidden = false;
      this.setPlateHidden(true);
    } else {
      // Capsule fallback: vanish at once.
      this.deadHidden = true;
    }
    this.applyVisibility();
  }

  private setPlateHidden(hidden: boolean) {
    this.plateHidden = hidden;
    this.plate.visible = !hidden && !this.plateSuppressed;
  }

  // Replay framing: a compact plate (`k` × the live size) so first-person
  // cinematics aren't crowded by labels; `setPlateSuppressed` turns it off until
  // cleared (respawns don't bring it back) — replays, and the killcam showcase.
  private plateSuppressed = false;
  setPlateScale(k: number) {
    this.nameTag.setScale(k > 0 ? k : 1);
  }
  setPlateSuppressed(off: boolean) {
    this.plateSuppressed = off;
    this.plate.visible = !this.plateHidden && !off;
  }

  // Hide this avatar because the local viewer is spectating it in first person
  // (riding its eyes) — independent of the death-hide. Idempotent.
  setFirstPersonHidden(hidden: boolean) {
    if (hidden === this.firstPersonHidden) return;
    this.firstPersonHidden = hidden;
    this.applyVisibility();
  }

  private applyVisibility() {
    this.group.visible = !this.deadHidden && !this.firstPersonHidden;
  }

  // Bright-enemy highlight / TDM team colour (from Game). null = natural skin.
  setHighlight(color: THREE.Color | null) {
    if (color) (this.highlight ??= new THREE.Color()).copy(color);
    else this.highlight = null;
    if (this.fallbackBody) applyHighlight(this.fallbackBody.material, color);
    this.resolveLook();
  }

  // Armour colour: a TDM team colour reads as identification (natural look);
  // otherwise the viewer's enemy-highlight colour goes full-bright; otherwise
  // the player's equipped dye, or their own stable bright skin.
  private resolveLook() {
    const ch = this.character;
    if (!ch) return;
    if (this.teamColor) ch.setLook(this.teamColor, 'team');
    else if (this.highlight) ch.setLook(this.highlight, 'highlight');
    else ch.wearDye(dyeById(this.resolved?.looks.dye?.d), skinColorFor(this.name), this.name);
    this.nameTag?.set({ pointer: this.ownColor() }); // (none yet while the constructor runs)
  }
  private ownColor(): string {
    return dyeById(this.resolved?.looks.dye?.d)?.a ?? skinColorFor(this.name);
  }

  // Footfall events for synced footstep audio: a monotonically increasing
  // count, and/or a callback fired as each foot plants (side 0 = left).
  get footfalls(): number {
    return this.anim?.footfalls ?? 0;
  }
  set onFootfall(fn: FootfallListener | null) {
    if (this.anim) this.anim.onFootfall = fn;
  }

  // Returns true on the single frame this player un-hides (respawns), so the
  // Game can play their spawn-in effect at the new position.
  apply(snapshot: RemotePlayerSnapshot, dt: number): boolean {
    let justRespawned = false;
    if (this.deadTimer > 0) {
      this.deadTimer -= dt;
      if (this.deadTimer <= 0) {
        // Snap to the latest network position (which is already the new
        // spawn the server picked), reset the pose and un-hide.
        this.group.position.set(snapshot.pos.x, snapshot.pos.y, snapshot.pos.z);
        this.anim?.respawn(this.group.position);
        this.deadHidden = false;
        this.setPlateHidden(false);
        this.applyVisibility();
        justRespawned = true;
      } else {
        // Corpse phase: the body plays its death where it fell (the server has
        // already moved this player to their spawn, so the snapshot position is
        // deliberately ignored), then hides for the rest of the window (#26h).
        if (!this.deadHidden) this.driveCorpse(dt);
        return false;
      }
    }

    // NetClient.interpolate() already produced a smooth, render-rate, render-
    // delayed pose (and dead-reckons short gaps), so render it DIRECTLY. A second
    // smoothing lerp here only added lag and made motion read as stepped at the
    // snapshot rate instead of tracking the viewer's framerate. The server clock
    // is slewed (see net.ts) so renderT advances smoothly frame to frame. The
    // animator measures ground speed / jumps from this position each frame.
    this.group.position.set(snapshot.pos.x, snapshot.pos.y, snapshot.pos.z);

    this.facing = snapshot.yaw; // already angle-interpolated in NetClient.interpolate()
    this.pitch = snapshot.pitch;

    // v3: cosmetics resolve from the server's Looks when present (the legacy ids
    // on the snapshot are the fallback for an older server / replays).
    let cos: {
      hat: string; unusual: string; railgunFinish: string; nameColor: string; title: string; spawnEffect: string;
    } = snapshot;
    if (snapshot.looks) {
      if (snapshot.looks !== this.looksRef || !this.resolved) {
        this.looksRef = snapshot.looks;
        this.resolved = resolveCosmetics(snapshot.looks);
        this.gear?.setLooks(snapshot.looks, dt > 0); // (0 = made ready out of sight)
        this.hatId = this.resolved.hat;
        this.unusualId = this.resolved.unusual;
        this.finishLook = snapshot.looks.finish;
        this.applyFinishLook();
        if ((snapshot.looks.dye?.d ?? null) !== this.character?.dyeId) this.resolveLook();
      }
      cos = this.resolved;
    } else {
      // Equipped hat + unusual (echoed from the server). Swap on change, re-seat.
      if (snapshot.hat !== this.hatId || snapshot.unusual !== this.unusualId) {
        this.hatId = snapshot.hat;
        this.unusualId = snapshot.unusual;
        this.gear?.setLegacy(this.hatId, this.unusualId);
      }
    }
    // Equipped railgun finish (gun skin, echoed from the server) — rebuild the
    // 3rd-person gun on change so other players + spectators see the right skin.
    if (cos.railgunFinish !== this.railgunFinishId) {
      this.railgunFinishId = cos.railgunFinish;
      this.rebuildWeapon();
    }
    // Equipped name color (echoed from the server) — resolve under any team
    // override. No-ops when unchanged so the sprite isn't rebuilt per frame.
    if (cos.nameColor !== this.nameColorId) {
      this.nameColorId = cos.nameColor;
      this.nameTag.set({ color: this.nameColorId === DEFAULT_NAME_COLOR ? undefined : nameColorById(this.nameColorId).color });
    }
    this.nameTag.set({ font: snapshot.looks?.nameFont?.d, pad: snapshot.aim === 'pad' }); // draws only when it is another one
    this.spawnEffectId = cos.spawnEffect; // remembered for the spawn-in burst

    this.drive(dt);
    return justRespawned;
  }

  // Exact-pose playback for the Play-of-the-Match replay: place the actor at a
  // recorded pose directly (no network lerp) and drive its animation from the
  // measured frame-to-frame movement. Cosmetics are seeded once at replay start
  // (via a single apply()), so we don't touch them here. dt is the replay frame.
  // (Recorded poses carry visibility, not kill events, so a replayed death is a
  // hide, not a collapse.)
  snap(pose: { x: number; y: number; z: number; yaw: number; pitch?: number; visible: boolean }, dt: number) {
    this.deadTimer = 0;
    const wasHidden = this.deadHidden;
    const anim = this.anim;
    if (!pose.visible) {
      // Visible → hidden while playing forward is a death: gib in place (the
      // group stays where they died), then hide once the chunks are gone.
      if (!wasHidden && anim && !anim.isDying() && dt > 0 && dt < 0.25) {
        anim.die(undefined, this.replayFinisher ?? undefined);
        this.replayFinisher = null;
        this.setPlateHidden(true);
      }
      if (anim?.isDying() && !anim.deathDone()) {
        anim.update(this.animInput(dt, this.facing, this.pitch));
        return;
      }
      this.deadHidden = true;
      this.applyVisibility();
      this.group.position.set(pose.x, pose.y, pose.z);
      // Keep the motion history current so reappearing doesn't read as a move.
      anim?.resetMotion(this.group.position);
      return;
    }
    this.group.position.set(pose.x, pose.y, pose.z);
    if (wasHidden || anim?.isDying()) {
      anim?.respawn(this.group.position); // reappear standing, no stale pose
      this.setPlateHidden(false);
    }
    this.deadHidden = false;
    this.applyVisibility();
    this.facing = pose.yaw;
    this.pitch = pose.pitch ?? 0;
    this.drive(dt);
  }

  // Per-frame animation update shared by live (apply) and replay (snap): the
  // animator measures ground speed / jumps from the group position, blends the
  // gait, aims the spine by `pitch`, orients the model to `facing`, and then
  // the hat is re-seated on the (possibly rotated) head bone. The caller must
  // have already positioned the group + set `facing`/`pitch`.
  private drive(dt: number) {
    this.anim?.update(this.animInput(dt, this.facing + MODEL_YAW_OFFSET, this.pitch));
    this.gear?.update(dt);
    this.eyes?.update?.(dt);
    if (this.tauntLeft > 0) this.tickTaunt(dt);
    // A non-gun emote hides the held railgun (it would ride the raised hand).
    const anim = this.anim;
    if (this.weaponGroup && anim) this.weaponGroup.visible = !anim.currentEmote || anim.emoteShowsGun;
  }

  // Dead but still on screen: the gibs fly where the body burst; hide once
  // they've shrunk away.
  private driveCorpse(dt: number) {
    if (this.anim) {
      this.drive(dt);
      if (!this.anim.deathDone()) return;
    }
    this.deadHidden = true;
    this.applyVisibility();
  }

  // The equipped spawn-effect cosmetic id (for the Game to resolve + play).
  get equippedSpawnEffect(): string {
    return this.spawnEffectId;
  }

  bounds(): AABB {
    return {
      min: {
        x: this.group.position.x - HIT_RADIUS,
        y: this.group.position.y,
        z: this.group.position.z - HIT_RADIUS,
      },
      max: {
        x: this.group.position.x + HIT_RADIUS,
        y: this.group.position.y + HIT_HEIGHT,
        z: this.group.position.z + HIT_RADIUS,
      },
    };
  }

  centerY(): number {
    return this.group.position.y + BOT_HEIGHT * 0.5;
  }

  headshotY(): number {
    return this.group.position.y + BOT_HEIGHT * BOT_HEADSHOT_THRESHOLD;
  }

  // True once the combatant is installed (vs the fallback capsule). The Game
  // upgrades a fallback → model when the model token arrives after the socket
  // already connected (so a late model load never leaves "pills").
  hasModel(): boolean {
    return this.modelRoot !== null;
  }

  setName(name: string) {
    this.name = name;
    this.nameTag.set({ name, pointer: this.ownColor() });
    this.resolveLook(); // the natural skin is keyed by name
  }

  // TDM (set by Game): the armour's color, and whose side the name is on; null
  // for their own colors.
  setTeamColor(hex: string | null, side: NameSide | null = null) {
    this.nameTag.set({ side });
    if (hex === this.teamColor) return;
    this.teamColor = hex;
    this.resolveLook();
  }

  dispose(scene: THREE.Scene) {
    this.gear?.dispose();
    this.clearTaunt();
    this.eyes?.dispose();
    this.eyes = null;
    this.disposeWeaponGroup();
    this.character?.dispose();
    scene.remove(this.group);
    if (this.fallbackBody) {
      this.fallbackBody.geometry.dispose();
      (this.fallbackBody.material as THREE.Material).dispose();
    }
    this.shieldMesh.geometry.dispose();
    this.shieldMaterial.dispose();
    this.nameTag.dispose();
    this.anim?.dispose();
  }

  private installModel(_model: BotModel) {
    // The code-built combatant (see character/): one skinned mesh, a clean
    // rig, sockets for the hat (helmet crown) and the railgun (right hand).
    const ch = new Character({ colorHex: skinColorFor(this.name), far: true });
    this.group.add(ch.root);
    this.character = ch;
    this.modelRoot = ch.root;
    this.gear = new BodyGear(ch.sockets.headTop);
    if (this.resolved) this.gear.setLooks(this.resolved.looks);
    else this.gear.setLegacy(this.hatId, this.unusualId);
    this.weaponGroup = attachRailgun(ch, railgunFinishById(this.railgunFinishId).data, 'far');
    // Gait, aim, gun hold, jumps/landings and gibs all live in the animator —
    // the same implementation bots use.
    this.anim = new CharacterAnimator(ch, { driveYaw: true, holdGun: true });
    this.resolveLook();
    this.syncEyes();
  }

  // Swap the 3rd-person railgun for one with the current finish.
  private rebuildWeapon() {
    if (!this.character) return; // fallback capsule has no gun
    const finishId = isRailgunFinish(this.railgunFinishId) ? this.railgunFinishId : DEFAULT_RAILGUN_FINISH;
    const finish = railgunFinishById(finishId).data;
    if (this.weaponGroup) this.weaponGroup.setFinish(finish); // shared geometry: recolour only
    else this.weaponGroup = attachRailgun(this.character, finish, 'far');
    this.applyFinishLook();
  }

  // v3 finish qualities (killstreak sheen / festive) + the current streak.
  // The setters belong to the VFX track's gun model — optional until it merges.
  private applyFinishLook() {
    if (!this.weaponGroup) return;
    applyFinishLook(this.weaponGroup, this.finishLook, this.looksRef);
    asV3(this.weaponGroup).setStreak?.(this.streak);
    this.syncEyes();
  }

  // The killer's current streak (Game tracks it from kill events): drives the gun
  // sheen and — for a Professional Killstreak look — the KillstreakEyes.
  setStreak(n: number) {
    if (n === this.streak) return;
    this.streak = n;
    if (this.weaponGroup) asV3(this.weaponGroup).setStreak?.(n);
    this.syncEyes();
  }

  // Professional Killstreak eyes: exist while the finish Look has an eye effect, the
  // streak is 5+ and a body is installed. Re-run whenever any of those change (the
  // body can arrive after the streak, and the finish Look can change under us).
  private syncEyes() {
    const ks = this.finishLook?.k;
    const on = !!ks && this.streak >= 5 && !!this.character;
    const key = on ? ks : '';
    if (key !== this.eyesKey) {
      this.eyes?.dispose();
      this.eyes = null;
      this.eyesKey = key;
      if (on && this.character) this.eyes = vfxHooks.createKillstreakEyes?.(this.character.sockets.headTop, ks) ?? null;
    }
    this.eyes?.setActive(on);
    this.eyes?.setStreak?.(this.streak);
  }

  // ── Taunts ──────────────────────────────────────────────────────────────
  // Play an emote clip (the taunt) on this body for `seconds`, with the emote
  // Look's Unusual effect (if any) as an aura. Cancels early if the body moves.
  playTaunt(kind: AnyEmoteKind, look: Look | undefined, seconds: number) {
    if (!this.anim || this.deadTimer > 0 || this.deadHidden) return;
    this.anim.playEmote(kind, true);
    this.tauntLeft = seconds;
    this.tauntOrigin.copy(this.group.position);
    this.tauntAura?.group.removeFromParent();
    this.tauntAura?.dispose();
    this.tauntAura = createTauntAura(look?.e);
    const aura = this.tauntAura;
    if (aura?.start) {
      // The VFX track's whole-body aura: on the character root, for the clip's length.
      (this.character?.root ?? this.group).add(aura.group);
      aura.start(seconds);
    } else if (aura) {
      // Legacy emitter kinds crown the head (scaling it breaks the world-space particles).
      aura.group.position.y = BOT_HEIGHT + 0.05;
      this.group.add(aura.group);
    }
  }
  // Convenience: the remote's taunt from the server's relayed emote Look.
  playTauntLook(look: Look | undefined, seconds: number) {
    this.playTaunt(emoteKindOfLook(look), look, seconds);
  }

  get isTaunting(): boolean {
    return this.tauntLeft > 0;
  }

  endTaunt() {
    this.anim?.playEmote(null); // (also when its time is just up: tauntLeft is 0 or less then)
    this.clearTaunt();
  }

  private clearTaunt() {
    this.tauntLeft = 0;
    if (this.tauntAura) {
      this.tauntAura.group.removeFromParent();
      this.tauntAura.dispose();
      this.tauntAura = null;
    }
  }

  private tickTaunt(dt: number) {
    this.tauntLeft -= dt;
    this.tauntAura?.update(dt);
    if (this.floor) this.tauntOrigin.add({ x: this.floor.x * dt, y: 0, z: this.floor.z * dt } as THREE.Vector3);
    const p = this.group.position;
    const moved = Math.hypot(p.x - this.tauntOrigin.x, p.z - this.tauntOrigin.z) > 0.6 || p.y - this.tauntOrigin.y > 0.5;
    if (this.tauntLeft <= 0 || moved || this.deadTimer > 0) this.endTaunt();
  }

  // The local player's own body (shown only during a taunt): place it directly
  // at the sim pose. Same path replays use, so motion tracking starts clean.
  driveLocal(x: number, y: number, z: number, yaw: number, dt: number) {
    if (this.deadHidden || this.anim?.isDying()) {
      this.anim?.respawn(this.group.position);
      this.deadHidden = false;
    }
    this.group.position.set(x, y, z);
    this.facing = yaw;
    this.pitch = 0;
    this.applyVisibility();
    this.drive(dt);
  }
  // Snap-hide/show + re-seed motion tracking (start/end of a local taunt).
  setLocalShown(shown: boolean) {
    this.firstPersonHidden = !shown;
    this.applyVisibility();
    if (shown) this.anim?.resetMotion(this.group.position);
  }
  hidePlate(hidden = true) {
    if (hidden !== this.plateHidden) this.setPlateHidden(hidden);
  }
  // How they stand while they trade (hub/pair-poses.ts) or sit at a machine (hub/seat-poses.ts);
  // null: as always. `at`: s into it, so that two don't move alike.
  private posed: PairPose | SeatPose | null = null;
  setPose(pose: PairPose | SeatPose | null, at = 0): void {
    if (pose === this.posed || !this.anim || (pose && this.tauntLeft > 0)) return;
    this.posed = pose;
    this.anim.playEmote(pose, false, pose && emoteClip(pose).loop ? at : 0);
  }

  // Their shot: the 3rd-person gun's claw flashes in their rail colour and its
  // glow refills over the recharge.
  notifyFire(railColor?: number) {
    this.weaponGroup?.notifyFire(railColor);
  }

  // The muzzle of the gun they hold, in the world (null while there is none).
  gunMuzzle(out: THREE.Vector3): THREE.Vector3 | null {
    return this.weaponGroup?.visible ? this.weaponGroup.muzzleWorld(out) : null;
  }
  // In a portrait what they wear shows its fine details (look-runtime.ts).
  setCloseUp(on: boolean): void {
    this.gear?.setClose(on);
  }
  // The pose of the Winner card, `t` seconds in (null = as in a match).
  setHero(t: number | null): void {
    if (this.anim) this.anim.hero = t;
  }
  warmCloseUp(until: number): boolean {
    return this.gear?.warmClose(until) ?? false;
  }
  // The top of what they wear on their head, above the feet.
  headTopY(): number {
    return this.gear?.headTopY() ?? 0;
  }

  private disposeWeaponGroup() {
    disposeRailgun(this.weaponGroup);
    this.weaponGroup = null;
  }

  private installFallback() {
    const bodyGeom = new THREE.CapsuleGeometry(
      BOT_RADIUS,
      BOT_HEIGHT - BOT_RADIUS * 2 - 0.35,
      4,
      16,
    );
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x6699ff,
      emissive: 0x1a3470,
      emissiveIntensity: 0.4,
      roughness: 0.5,
    });
    this.fallbackBody = new THREE.Mesh(bodyGeom, bodyMat);
    this.fallbackBody.position.y = (BOT_HEIGHT - 0.35) / 2;
    this.fallbackBody.castShadow = true;
    this.group.add(this.fallbackBody);
  }
}
