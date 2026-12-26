// A robot on a menu stage: the game's own body, gear, gun and emotes, plus what
// menus need: it looks at things, jumps and lands with weight, shoots at a point,
// and reacts to each kind of item it is given.
import * as THREE from 'three';
import { CharacterAnimator } from '../../game/character-anim';
import { Character, skinColorFor } from '../../game/character/character';
import { bodyOfLooks } from '../../game/character/robots/registry';
import { prepareBody } from '../../game/character/body';
import { wearCloseHands } from '../../game/character/close-hands';
import { attachRailgun, disposeRailgun, type AttachedRailgun } from '../../game/character/gun';
import { B } from '../../game/character/rig';
import type { GibFloor } from '../../game/character/gibs';
import { emoteById, killEffectById, railColorById, railgunFinishById, spawnEffectById, type EmoteKind, type KillEffectStyle } from '../../game/cosmetics';
import { emoteClip } from '../../game/emotes';
import { dyeById } from '../../game/dyes';
import type { ItemSlot, Loadout, Look } from '../../game/items/types';
import { itemDef } from '../../game/items/catalog';
import { WornGearCtor, wearLook, type GearLike } from '../../economy/gear';
import { clamp01, ease, FEEL, Spring } from '../spring';
import { sound } from '../sound';
import type { StageFx } from './street';

export type ActorLook = { name: string; color?: string; looks?: Loadout; gun?: boolean };

const GEAR = ['hat', 'face', 'back'] as const;
const V = new THREE.Vector3();
const V2 = new THREE.Vector3();
const G = 15; // m/s², a little floaty: this is the menu
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

type Later = { t: number; fn: () => void };

export class Actor {
  readonly root = new THREE.Group(); // feet, on the ground
  private readonly squash = new THREE.Group();
  readonly ch: Character;
  readonly anim: CharacterAnimator;
  gear: GearLike | null = null;
  gun: AttachedRailgun | null = null;
  looks: Loadout;
  yaw: number;
  private readonly turn: Spring;
  private readonly body = new Spring(1, FEEL.land.hz, 0.38);
  private readonly headYaw = new Spring(0, 2.6, 0.8);
  private readonly headPitch = new Spring(0, 2.6, 0.8);
  private readonly aim = new Spring(-0.22, 3.4, 0.8);
  private readonly heat = new Spring(0, 1.6, 0.98);
  private readonly heatColor = new THREE.Color('#fff');
  private look: THREE.Vector3 | (() => THREE.Vector3 | null) | null = null;
  private jumpFrom = new THREE.Vector3();
  private jumpTo = new THREE.Vector3();
  private jumpT = -1;
  private jumpD = 0;
  private jumpV = 0;
  private jumpDone: (() => void) | null = null;
  private queue: Later[] = [];
  private emoteLeft = 0;
  private holdsGun: boolean;
  dead = false;
  private gone = false;
  readonly skin: string;
  // Its own robot is on. Until then it stands there as Classic, so wait for this
  // before showing it.
  ready: Promise<void>;

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly fx: StageFx,
    o: ActorLook & { pos: [number, number, number]; yaw?: number; shadows?: boolean },
  ) {
    this.skin = o.color ?? skinColorFor(o.name);
    this.looks = { ...o.looks };
    this.ch = new Character({ colorHex: this.skin, castShadow: o.shadows ?? true });
    this.holdsGun = o.gun !== false;
    this.squash.add(this.ch.root);
    this.root.add(this.squash);
    this.root.position.set(...o.pos);
    this.yaw = o.yaw ?? Math.PI;
    this.turn = new Spring(this.yaw, 2.2, 0.85);
    this.root.rotation.y = this.yaw;
    this.anim = new CharacterAnimator(this.ch, { driveYaw: false, holdGun: this.holdsGun });
    if (WornGearCtor) {
      this.gear = new WornGearCtor(this.ch, { close: true });
      for (const s of GEAR) wearLook(this.gear, s, this.looks[s] ?? null);
    }
    this.ready = this.becomeBody();
    this.paint();
    if (this.holdsGun) this.takeGun();
    scene.add(this.root);
    // Settle the pose so the first frame isn't a rest pose.
    for (let i = 0; i < 10; i++) this.update(0.05);
  }

  // ── Looks ────────────────────────────────────────────────────────────────
  // Loaded and built a little per frame first, then swapped in one go.
  private async becomeBody(): Promise<void> {
    const id = bodyOfLooks(this.looks);
    if (await prepareBody(id)) await this.ch.setBody(id);
    if (!this.gone) await wearCloseHands(this.ch);
  }
  private paint(): void {
    const dye = dyeById(this.looks.dye?.d);
    if (dye) this.ch.wearDye(dye, this.skin);
    else this.ch.setLook(this.skin);
  }
  private takeGun(): void {
    const l = this.looks.finish;
    if (!this.gun) this.gun = attachRailgun(this.ch, railgunFinishById(l?.d ?? 'gun.stock').data);
    else this.gun.setFinish(railgunFinishById(l?.d ?? 'gun.stock').data);
    this.gun.setKillstreak(l?.s ?? null, l?.k ?? null);
    this.gun.setFestive(!!l?.f);
    this.gun.setCharge(1);
  }

  wear(slot: ItemSlot, look: Look | null): void {
    this.looks = { ...this.looks, [slot]: look ?? undefined };
    if (this.gear && (slot === 'hat' || slot === 'face' || slot === 'back')) wearLook(this.gear, slot, look);
    if ((slot as string) === 'body') this.ready = this.becomeBody();
    if (slot === 'dye') this.paint();
    if (slot === 'finish' && this.holdsGun) this.takeGun();
  }

  // ── Motion ───────────────────────────────────────────────────────────────
  after(s: number, fn: () => void): void {
    this.queue.push({ t: s, fn });
  }

  face(yaw: number, now = false): void {
    this.turn.to = this.turn.x + wrap(yaw - this.turn.x);
    if (now) this.turn.snap(yaw);
  }
  faceAt(p: THREE.Vector3, now = false): void {
    this.face(Math.atan2(-(p.x - this.root.position.x), -(p.z - this.root.position.z)), now);
  }

  // Eyes on a point (world), or null for straight ahead.
  watch(p: THREE.Vector3 | (() => THREE.Vector3 | null) | null): void {
    this.look = p;
  }

  setPitch(p: number): void {
    this.aim.to = p;
  }

  // A push down on the whole body; negative stretches.
  hit(v = 1): void {
    this.body.v -= 2.4 * v;
  }

  // Jump to a place; lands with weight.
  jump(to: THREE.Vector3, height = 0.7, done?: () => void): void {
    this.jumpFrom.copy(this.root.position);
    this.jumpTo.copy(to);
    const top = Math.max(this.jumpFrom.y, to.y) + height;
    const up = Math.sqrt(2 * G * (top - this.jumpFrom.y));
    const down = Math.sqrt((2 * (top - to.y)) / G);
    this.jumpV = up;
    this.jumpD = up / G + down;
    this.jumpT = 0;
    this.jumpDone = done ?? null;
    this.body.v += 1.6;
  }
  get jumping(): boolean {
    return this.jumpT >= 0;
  }

  heatUp(color: THREE.ColorRepresentation, k = 1.3): void {
    this.heatColor.set(color);
    this.heat.x = k;
    this.heat.v = 0;
  }

  emote(kind: EmoteKind | null, loops = 1): void {
    this.anim.playEmote(kind, true);
    if (!kind) {
      this.emoteLeft = 0;
      if (this.gun) this.gun.visible = true;
      return;
    }
    const clip = emoteClip(kind);
    this.emoteLeft = loops === Infinity ? Infinity : clip.duration * loops - 0.18;
    if (this.gun && !clip.gun) this.after(0.08, () => this.gun && this.emoteLeft > 0 && (this.gun.visible = false));
  }

  muzzle(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.gun ? this.gun.muzzleWorld(out) : this.root.getWorldPosition(out).add(V.set(0, 1.3, 0));
  }
  head(out = new THREE.Vector3()): THREE.Vector3 {
    this.ch.rig.modelPos(B.head, out);
    out.y += 0.16;
    this.squash.updateWorldMatrix(true, false);
    return out.applyMatrix4(this.squash.matrixWorld);
  }
  // Where an item of this slot sits on the body, world.
  seat(slot: ItemSlot, out = new THREE.Vector3()): THREE.Vector3 {
    if (slot === 'finish' || slot === 'beam') return this.muzzle(out).lerp(this.head(V2).setY(V2.y - 0.45), 0.55);
    const h = this.head(out);
    if (slot === 'hat') out.y += 0.1;
    else if (slot === 'face') out.y -= 0.06;
    else if (slot !== 'nameColor' && slot !== 'title') h.y -= 0.5;
    return out;
  }

  // The robot's own shot, in its own beam.
  shoot(at: THREE.Vector3, o: { past?: number } = {}): void {
    const from = this.muzzle(V);
    const to = V2.copy(at);
    if (o.past) to.addScaledVector(to.clone().sub(from).normalize(), o.past);
    const rc = railColorById(this.looks.beam?.d ?? 'rail.cyan');
    this.fx.context.beams.spawn(from, to, rc.data.core, rc.data.helix, false, { mode: rc.mode });
    this.fx.fx.spawnMuzzleFlash(this.scene as THREE.Scene, from, rc.data.helix, to.clone().sub(from), false);
    this.gun?.notifyFire(rc.data.helix);
    this.body.v -= 0.9;
    this.aim.v += 2.6; // kick
    sound('crateShot');
  }

  die(style: KillEffectStyle, floor: GibFloor = { y: 0 }): void {
    if (this.dead) return;
    this.dead = true;
    const at = this.root.getWorldPosition(new THREE.Vector3());
    at.y += 0.95;
    this.fx.fx.spawnKillBurst(this.scene as THREE.Scene, at, false, style, new THREE.Color(this.skin));
    if (this.gun) this.gun.visible = false;
    this.ch.fingers?.off(); // blown apart it has the plain hands
    this.anim.die(floor, style);
  }
  back(): void {
    this.dead = false;
    this.anim.respawn(this.root.position);
    if (this.ch.fingers) void wearCloseHands(this.ch);
    if (this.gun) this.gun.visible = true;
  }

  // ── Given something ──────────────────────────────────────────────────────
  // What it does with an item it just got. Returns how long that takes.
  react(slot: ItemSlot, look: Look, o: { calm?: boolean } = {}): number {
    const def = itemDef(look.d);
    switch (slot) {
      case 'hat':
        // Weight on the head, then it tries to see it.
        this.hit(1.5);
        sound('equipHat');
        if (o.calm) return 0.3;
        this.after(0.16, () => this.watch(() => this.head(new THREE.Vector3()).add(V.set(0, 1.2, 0.35))));
        this.after(0.95, () => this.watch(null));
        return 1.1;
      case 'face':
        this.hit(0.7);
        sound('equipHat');
        if (o.calm) return 0.3;
        this.after(0.12, () => (this.headYaw.v += 9));
        this.after(0.42, () => (this.headYaw.v -= 13));
        return 0.9;
      case 'back': {
        this.hit(1.2);
        sound('equipHat');
        if (o.calm) return 0.3;
        const y = this.turn.to;
        this.face(-0.7); // its back to you, a little to the side
        this.after(1.15, () => this.face(y));
        return 1.7;
      }
      case 'finish':
        sound('equipGun');
        this.hit(0.5);
        if (o.calm) return 0.3;
        this.emote('railspin' as EmoteKind);
        return 2.4;
      case 'beam': {
        sound('equipGun');
        if (o.calm) return 0.3;
        // One into the sky, over its shoulder.
        this.aim.to = 0.75;
        this.after(0.34, () => this.shoot(this.muzzle(new THREE.Vector3()).add(V2.set(-Math.sin(this.turn.x) * 5, 6, -Math.cos(this.turn.x) * 5)), { past: 8 }));
        this.after(0.85, () => (this.aim.to = -0.22));
        return 1.3;
      }
      case 'emote':
        this.emote(emoteById(look.d).kind);
        return o.calm ? 0.3 : 1.6;
      case 'spawn': {
        const at = this.root.position.clone();
        this.fx.fx.spawnInBurst(this.scene as THREE.Scene, at, spawnEffectById(look.d).style);
        this.squash.visible = false;
        this.after(0.16, () => {
          this.squash.visible = true;
          this.body.x = 0.2;
          this.body.v = 0;
        });
        return 0.9;
      }
      case 'dye':
        this.hit(-0.9);
        this.heatUp(dyeById(look.d)?.a ?? '#ffffff', 1.5);
        sound('equipName');
        if (!o.calm) {
          const y = this.turn.to;
          this.turn.v += 14;
          this.turn.to = y + Math.PI * 2;
          this.after(1.1, () => {
            this.turn.x -= Math.PI * 2;
            this.turn.to -= Math.PI * 2;
          });
        }
        return 1.2;
      case 'finisher':
        // Shown on the one volunteer there is.
        if (o.calm) return 0.3;
        this.after(0.12, () => this.die(killEffectById(look.d).id, { y: this.root.position.y }));
        this.after(1.35, () => {
          this.fx.fx.spawnInBurst(this.scene as THREE.Scene, this.root.position.clone(), 'beam');
          this.back();
          this.body.x = 0.3;
          this.body.v = 0;
        });
        return 1.9;
      default:
        // A name, a title, a card: it is above its head, so it looks up.
        sound('equipName');
        this.hit(0.4);
        if (o.calm) return 0.3;
        this.watch(() => this.head(new THREE.Vector3()).add(V.set(0, 1.1, 0.4)));
        this.after(0.8, () => this.watch(null));
        return def ? 0.9 : 0.5;
    }
  }

  // ── Frame ────────────────────────────────────────────────────────────────
  update(dt: number): void {
    if (this.queue.length) {
      const due: Later[] = [];
      this.queue = this.queue.filter((q) => ((q.t -= dt) <= 0 ? (due.push(q), false) : true));
      for (const q of due) q.fn();
    }
    if (this.emoteLeft > 0 && this.emoteLeft !== Infinity) {
      this.emoteLeft -= dt;
      if (this.emoteLeft <= 0) {
        this.anim.playEmote(null);
        this.after(0.5, () => this.gun && !this.dead && (this.gun.visible = true));
      }
    }
    if (this.jumpT >= 0) {
      this.jumpT += dt;
      const k = clamp01(this.jumpT / this.jumpD);
      const t = Math.min(this.jumpT, this.jumpD);
      const u = ease.linear(k);
      this.root.position.set(
        this.jumpFrom.x + (this.jumpTo.x - this.jumpFrom.x) * u,
        this.jumpFrom.y + this.jumpV * t - 0.5 * G * t * t,
        this.jumpFrom.z + (this.jumpTo.z - this.jumpFrom.z) * u,
      );
      if (k >= 1) {
        this.root.position.copy(this.jumpTo);
        this.jumpT = -1;
        this.body.v -= 5.2;
        const d = this.jumpDone;
        this.jumpDone = null;
        d?.();
      }
    }
    this.yaw = this.turn.step(dt);
    this.root.rotation.y = this.yaw;
    const b = Math.max(0.55, Math.min(1.5, this.body.step(dt)));
    // Keeps its volume: lower means wider.
    const w = 1 / Math.sqrt(b);
    this.squash.scale.set(w, b, w);

    const p = typeof this.look === 'function' ? this.look() : this.look;
    if (p) {
      this.head(V2);
      const dx = p.x - V2.x;
      const dy = p.y - V2.y;
      const dz = p.z - V2.z;
      const yaw = wrap(Math.atan2(-dx, -dz) - this.yaw);
      this.headYaw.to = Math.max(-1.15, Math.min(1.15, yaw));
      this.headPitch.to = Math.max(-0.75, Math.min(0.85, Math.atan2(dy, Math.hypot(dx, dz))));
    } else {
      this.headYaw.to = 0;
      this.headPitch.to = 0;
    }
    const pitch = this.aim.step(dt);
    this.anim.update({ dt, yaw: this.yaw, pitch, pos: this.root.position });
    const hy = this.headYaw.step(dt);
    const hp = this.headPitch.step(dt);
    if (!this.dead && (Math.abs(hy) > 0.004 || Math.abs(hp) > 0.004)) {
      const rig = this.ch.rig;
      rig.pose.preEuler(B.neck, hp * 0.3, hy * 0.35, 0);
      rig.pose.preEuler(B.head, hp * 0.7, hy * 0.65, 0);
      rig.solveFK(B.neck);
      rig.writeBones();
    }
    this.ch.setGlow(Math.max(0, this.heat.step(dt)), this.heatColor);
    this.gear?.update(dt);
  }

  dispose(): void {
    this.gone = true;
    this.gear?.dispose();
    disposeRailgun(this.gun);
    this.gun = null;
    this.anim.dispose();
    this.ch.dispose();
    this.root.removeFromParent();
  }
}
