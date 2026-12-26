import * as THREE from 'three';
import { DEFAULT_KILL_EFFECT, type KillEffectStyle } from './cosmetics';
import { Character } from './character/character';
import { B } from './character/rig';
import { PoseSpec, SIDE_L, SIDE_R, solvePose } from './character/pose';
import { clipTime, evalClip, type Clip } from './character/clip';
import { STANCE, carry, closed, frontHand, frontLive, opened } from './character/hold';
import { heroPose } from './character/hero';
import { GibBurst, type GibFloor } from './character/gibs';
import { Locomotion, type FootfallListener, type LocoInput } from './locomotion';
import { emoteClip, emoteStance, type AnyEmoteKind as EmoteKind } from './emotes';
import { EmoteProps } from './emote-props';

// Third-person animation for the code-built arena combatant, shared by
// networked remote players, offline bots, replays, the podium and the Locker.
//
// Pipeline each frame:
//   motion tracking (from the entity's world position — the server owns it)
//   → Locomotion (procedural gait, air, land, dash, wall-kick) → PoseSpec
//   → aim layer (pitch through spine/neck/head; gun hold on the aim line)
//   → optional full-body emote clip, blended in/out (+ its hard-light props)
//   → solver (FK + two-bone IK for all four limbs) → bone matrices.
// Death is an instagib: the body's own rigid parts fly apart (see gibs.ts).
// Purely visual — hitboxes and positions are never written.

export type CharacterModel = {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
};

export type CharacterAnimInput = {
  dt: number;
  // Model-root yaw (three.js Y rotation, radians); forward is (-sin, -cos).
  yaw: number;
  // View/aim pitch, radians, positive = looking up.
  pitch: number;
  // World-space feet position of the entity this frame (read, never written).
  pos: THREE.Vector3;
  // The floor under it moves this way (carry.ts): the legs only walk what is left.
  floor?: { x: number; z: number } | null;
};

const DEG = Math.PI / 180;
const MAX_DT = 0.1;
const TELEPORT_SPEED = 60;
const VERTICAL_SNAP_SPEED = 40;
const SPEED_SMOOTH_HZ = 10;
const PITCH_SMOOTH_HZ = 14;
const TAKEOFF_VY = 2.0;
const AIR_COMMIT_JUMP_SEC = 0.05;
const AIR_COMMIT_FALL_SEC = 0.22;
const GROUND_VY = 0.35;
const GROUND_COMMIT_SEC = 0.08;
const LAND_IMPACT_VY = -2.0;
const LAND_IMPACT_WINDOW_SEC = 0.05;
const AIM_PITCH_LIMIT = 70 * DEG;
const EMOTE_BLEND_HZ = 7;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
function wrapPi(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Enable shadow casting on every mesh under `root`.
export function enableShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) obj.castShadow = true;
  });
}

export type AnimatorOptions = {
  // Rotate the character root by the input yaw (live entities). Podium/Locker
  // characters are placed by their own outer group instead.
  driveYaw?: boolean;
  // Hold the railgun (live) — off for podium/Locker unless an emote wants it.
  holdGun?: boolean;
};

export class CharacterAnimator {
  readonly loco = new Locomotion();
  private readonly spec = new PoseSpec();
  private readonly emoteSpec = new PoseSpec();
  private readonly legs = new PoseSpec(); // for a clip that leaves them alone
  private readonly driveYaw: boolean;
  private readonly holdGun: boolean;
  private readonly gibs: GibBurst;
  private time = Math.random() * 100;
  private readonly li: LocoInput = { dt: 0, vx: 0, vz: 0, speed: 0, vy: 0, grounded: true, yawRate: 0, time: 0 };

  // Motion tracking.
  private readonly prev = new THREE.Vector3();
  private hasPrev = false;
  private vx = 0;
  private vz = 0;
  private prevVx = 0;
  private prevVz = 0;
  private prevVy = 0;
  private vyNow = 0;
  private speed = 0;
  private airborne = false;
  private airTimer = 0;
  private groundTimer = 0;
  private minVy = 0;
  private sinceFastFall = Infinity;
  private prevYaw = 0;
  private hasYaw = false;
  private aimPitch = 0;
  // Seconds into the hero pose (character/hero.ts); null = the live stance.
  hero: number | null = null;

  // Emote override.
  private emote: Clip | null = null;
  private emoteKind: EmoteKind | null = null;
  private emoteT = 0;
  private emoteW = 0;
  private emoteTarget = 0;
  // Pending clip swap: blend out the old one first.
  private nextEmote: EmoteKind | null = null;
  // On a seat one clip goes over into the next: the one before, and how far it is.
  private seated: { clip: Clip; t: number; w: number } | null = null;
  private readonly seatedSpec = new PoseSpec();
  // The emote's props (L glyph, sign, mic…), made on the first clip that has any.
  private props: EmoteProps | null = null;

  constructor(
    readonly character: Character,
    opts: AnimatorOptions = {},
  ) {
    this.driveYaw = opts.driveYaw ?? true;
    this.holdGun = opts.holdGun ?? true;
    this.gibs = new GibBurst(character);
    this.character.root.rotation.order = 'YXZ';
    this.solve(0);
  }

  // ── Footfalls (for synced footstep audio) ─────────────────────────────────
  get footfalls(): number {
    return this.loco.footfalls;
  }
  set onFootfall(fn: FootfallListener | null) {
    this.loco.onFootfall = fn;
  }
  get isAirborne(): boolean {
    return this.airborne;
  }

  // ── Emotes ─────────────────────────────────────────────────────────────────
  // Play a full-body emote (null = back to the live/idle pose). Blends in/out.
  // `at`: s into the clip to begin with.
  playEmote(kind: EmoteKind | null, restart = false, at = 0): void {
    if (kind === this.emoteKind && !restart) return;
    if (kind === null) {
      this.emoteTarget = 0;
      this.nextEmote = null;
      this.seated = null;
      return;
    }
    if (this.emote?.seat && this.emoteTarget === 1 && emoteClip(kind).seat) {
      this.seated = this.emoteW > 0.9 ? { clip: this.emote, t: this.emoteT, w: 0 } : null;
      this.startEmote(kind);
      this.emoteT = at;
      return;
    }
    this.seated = null;
    if (this.emote && this.emoteW > 0.05 && kind !== this.emoteKind) {
      // Blend the current clip out, then start the new one.
      this.nextEmote = kind;
      this.emoteTarget = 0;
      return;
    }
    this.startEmote(kind);
    this.emoteT = at;
  }

  // Jump an active emote to time t (lab / deterministic previews).
  setEmoteTime(t: number, weight = 1): void {
    this.emoteT = t;
    this.emoteW = weight;
    this.emoteTarget = weight;
  }

  // A clip that is nobody's taunt (an intro, intros/stage.ts): the body exactly as it is
  // at `t`, nothing blended in. null = back to how it was before.
  perform(clip: Clip | null, t = 0, dt = 0): void {
    this.emote = clip;
    this.emoteKind = null;
    this.nextEmote = null;
    if (clip?.props.length && !this.props) this.props = new EmoteProps(this.character);
    this.setEmoteTime(Math.max(0, t - dt), clip ? 1 : 0);
    this.updateStatic(dt);
  }

  get currentEmote(): EmoteKind | null {
    return this.emoteKind;
  }

  get emoteShowsGun(): boolean {
    return !!this.emote?.gun && (this.holdGun || this.emoteW > 0.5);
  }

  private startEmote(kind: EmoteKind) {
    this.emote = emoteClip(kind);
    if (this.emote.props.length && !this.props) this.props = new EmoteProps(this.character);
    this.emoteKind = kind;
    this.emoteT = 0;
    this.emoteTarget = 1;
    this.nextEmote = null;
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  // Instagib: burst the body into its rigid parts. Always succeeds (even in
  // mid-air — chunks just fall and shrink without a floor to bounce on).
  // `style` = the killer's finisher: it picks how the body breaks apart.
  die(floor?: GibFloor, style: KillEffectStyle = DEFAULT_KILL_EFFECT): boolean {
    if (this.gibs.active) return true;
    this.props?.hide();
    this.gibs.start(this.vx, this.vyNow, this.vz, floor ?? this.guessFloor(), style);
    return true;
  }

  isDying(): boolean {
    return this.gibs.active;
  }

  deathDone(): boolean {
    return this.gibs.active && this.gibs.done;
  }

  respawn(pos?: THREE.Vector3): void {
    this.gibs.stop();
    this.loco.reset();
    this.aimPitch = 0;
    this.hasYaw = false;
    this.character.root.position.set(0, 0, 0);
    this.resetMotion(pos);
    this.solve(0);
  }

  resetMotion(pos?: THREE.Vector3): void {
    if (pos) {
      this.prev.copy(pos);
      this.hasPrev = true;
    } else {
      this.hasPrev = false;
    }
    this.vx = this.vz = this.prevVx = this.prevVz = 0;
    this.prevVy = 0;
    this.vyNow = 0;
    this.speed = 0;
    this.airborne = false;
    this.airTimer = 0;
    this.groundTimer = 0;
    this.minVy = 0;
    this.sinceFastFall = Infinity;
    this.lastGroundY = pos ? pos.y : this.lastGroundY;
  }

  dispose(): void {
    this.gibs.dispose();
    this.props?.dispose();
    this.props = null;
  }

  // ── Per-frame ──────────────────────────────────────────────────────────────

  update(inp: CharacterAnimInput): void {
    const dt = inp.dt > 0 ? Math.min(inp.dt, MAX_DT) : 0;
    this.time += dt;
    if (this.gibs.active) {
      this.gibs.update(dt);
      return;
    }
    const fx = inp.floor?.x ?? 0;
    const fz = inp.floor?.z ?? 0;
    this.trackMotion(inp.pos, dt, fx, fz);

    // Aim yaw rate (for turn-in-place steps); the root carries the aim yaw.
    let yawRate = 0;
    if (this.hasYaw && dt > 0) yawRate = wrapPi(inp.yaw - this.prevYaw) / dt;
    this.prevYaw = inp.yaw;
    this.hasYaw = true;
    if (this.driveYaw) this.character.root.rotation.set(0, inp.yaw, 0);

    // World velocity → model space.
    const cy = Math.cos(inp.yaw);
    const sy = Math.sin(inp.yaw);
    const mvx = (this.vx - fx) * cy - (this.vz - fz) * sy;
    const mvz = (this.vx - fx) * sy + (this.vz - fz) * cy;

    const target = clamp(inp.pitch, -AIM_PITCH_LIMIT, AIM_PITCH_LIMIT);
    this.aimPitch += (target - this.aimPitch) * (1 - Math.exp(-PITCH_SMOOTH_HZ * dt));

    const spec = this.spec;
    spec.reset();
    const li = this.li;
    li.dt = dt;
    li.vx = mvx;
    li.vz = mvz;
    li.speed = this.speed;
    li.vy = this.vyNow;
    li.grounded = !this.airborne;
    li.yawRate = clamp(yawRate, -30, 30);
    li.time = this.time;
    this.loco.update(li, spec);
    if (this.emote?.legs) this.legs.copy(spec);
    if (this.hero !== null) heroPose(spec, this.character.hold, this.hero);
    else if (this.holdGun) this.applyAim(spec, this.aimPitch);
    this.solve(dt);
  }

  // Emote-only update for podium/Locker characters (no motion tracking).
  updateStatic(dt: number): void {
    dt = Math.max(0, Math.min(dt, MAX_DT));
    this.time += dt;
    if (this.gibs.active) {
      this.gibs.update(dt);
      return;
    }
    const spec = this.spec;
    spec.reset();
    const li = this.li;
    li.dt = dt;
    li.vx = li.vz = li.speed = li.vy = li.yawRate = 0;
    li.grounded = true;
    li.time = this.time;
    this.loco.update(li, spec);
    if (this.holdGun) this.applyAim(spec, 0);
    else this.relaxedArms(spec);
    this.solve(dt);
  }

  // Aim layer: pitch spread through the spine, rifle-bladed chest, gun hold.
  private applyAim(spec: PoseSpec, pitch: number) {
    // Only the chest turns: the head and the gun stay on the aim.
    const down = clamp(-pitch / AIM_PITCH_LIMIT, 0, 1);
    const twist = STANCE.twist + STANCE.down.twist * down;
    const tip = STANCE.tip[this.character.body];
    spec.addR(B.spine, pitch * 0.2, 0, 0);
    spec.addR(B.chest, pitch * 0.3, -twist, 0);
    spec.addR(B.neck, pitch * 0.15, twist * 0.4, 0);
    spec.addR(B.head, pitch * 0.35, twist * 0.6, 0);
    spec.addR(B.clavicleL, 0, -STANCE.down.forward * down, STANCE.down.drop * down);
    spec.handSpace = 'aim';
    spec.aimPitch = pitch;
    // The gun sits on the aim line; both hands hold it where hold.ts says.
    const { gunAt, wrist, handQ } = this.character.hold;
    const out = tip.up * clamp(pitch / AIM_PITCH_LIMIT, 0, 1) + tip.down * down;
    const aside = tip.aside * Math.min(1, down * 2);
    spec.anchor.copy(STANCE.pocket[this.character.body]);
    for (let s = 0; s < 2; s++) {
      spec.hand[s].copy(gunAt).add(wrist[s]);
      spec.hand[s].x += aside;
      spec.hand[s].z -= out;
      spec.handQ[s].copy(handQ[s]);
      spec.handQOn[s] = true;
    }
    // Landing: the gun dips with the body.
    spec.hand[SIDE_R].y -= 0.05 * this.loco.land;
    spec.hand[SIDE_L].y -= 0.05 * this.loco.land;
    spec.elbow[SIDE_R].set(0.4, -1, 0.15);
    spec.elbow[SIDE_L].set(0.1, -1, 0.3);
  }

  private relaxedArms(spec: PoseSpec) {
    spec.hand[SIDE_L].set(-0.27, 0.9, -0.02);
    spec.hand[SIDE_R].set(0.27, 0.9, -0.02);
    spec.elbow[SIDE_L].set(-0.3, 0, 1);
    spec.elbow[SIDE_R].set(0.3, 0, 1);
    spec.setR(B.handL, 0, 0, -6 * DEG);
    spec.setR(B.handR, 0, 0, 6 * DEG);
  }

  private solve(dt: number) {
    // Emote blend.
    if (this.emote) {
      this.emoteW += (this.emoteTarget - this.emoteW) * (1 - Math.exp(-EMOTE_BLEND_HZ * dt));
      if (this.emoteTarget === 0 && this.emoteW < 0.02) {
        if (this.nextEmote) this.startEmote(this.nextEmote);
        else {
          this.emote = null;
          this.emoteKind = null;
          this.emoteW = 0;
        }
      }
    }
    const rig = this.character.rig;
    if (this.emote && this.emoteW > 0.001) {
      this.emoteT += dt;
      if (this.emote.legs) this.emoteSpec.copy(this.legs);
      else emoteStance(this.emoteSpec);
      evalClip(this.emote, this.emoteT, this.emoteSpec);
      this.front = 0;
      if (this.emote.gun) {
        this.front = Math.max(this.holdGun ? frontLive(this.emoteW) : 0, frontHand(this.emote.both, clipTime(this.emote, this.emoteT)));
        carry(this.emoteSpec, this.character.hold, this.front);
      }
      const was = this.seated;
      if (was && (was.w += (1 - was.w) * (1 - Math.exp(-EMOTE_BLEND_HZ * dt))) < 0.98) {
        if (was.clip.legs) this.seatedSpec.copy(this.legs);
        else emoteStance(this.seatedSpec);
        evalClip(was.clip, (was.t += dt), this.seatedSpec);
        solvePose(rig, this.seatedSpec, this.emoteSpec, was.w);
      } else {
        this.seated = null;
        solvePose(rig, this.spec, this.emoteSpec, this.emoteW);
      }
    } else {
      solvePose(rig, this.spec);
    }
    rig.writeBones();
    this.props?.update(this.emote, this.emoteT, this.emoteW);
    this.bendFingers();
  }

  // Only a robot shown large has fingers.
  private bendFingers() {
    const hands = this.character.fingers;
    if (!hands) return;
    const w = this.emote ? this.emoteW : 0;
    const live = this.holdGun ? 1 - w : 0;
    const { onGun } = this;
    if (this.emote?.gun) {
      onGun[SIDE_L] = closed(this.front) * (this.holdGun ? 1 : w);
      onGun[SIDE_R] = this.holdGun ? 1 : w;
    } else onGun[SIDE_L] = onGun[SIDE_R] = live;
    hands.update(onGun, this.emote?.gun ? opened(this.front) : 0, this.props);
  }
  private readonly onGun: [number, number] = [0, 0];
  private front = 0; // a taunt with the gun: how far the front hand has come

  // ── Motion tracking ────────────────────────────────────────────────────────
  private lastGroundY = 0;
  private sinceGround = 0;

  private guessFloor(): GibFloor {
    // Grounded (or just left the ground a moment ago, not far above it) → the
    // victim's last standing height is a good floor for the chunks to bounce on.
    const y = this.prev.y;
    if (!this.airborne) return { y };
    if (this.sinceGround < 0.7 && y - this.lastGroundY < 2.5 && y >= this.lastGroundY - 0.1) return { y: this.lastGroundY };
    return null;
  }

  private trackMotion(pos: THREE.Vector3, dt: number, fx: number, fz: number): void {
    if (dt <= 0) return;
    if (!this.hasPrev) {
      this.prev.copy(pos);
      this.hasPrev = true;
      this.lastGroundY = pos.y;
      return;
    }
    const dx = pos.x - this.prev.x;
    const dy = pos.y - this.prev.y;
    const dz = pos.z - this.prev.z;
    this.prev.copy(pos);
    const hs = Math.hypot(dx, dz) / dt;
    const vyRaw = dy / dt;
    if (hs > TELEPORT_SPEED || Math.abs(vyRaw) > TELEPORT_SPEED) {
      this.resetMotion(pos);
      return;
    }
    this.prevVx = this.vx;
    this.prevVz = this.vz;
    this.vx = dx / dt;
    this.vz = dz / dt;
    const walked = fx || fz ? Math.hypot(this.vx - fx, this.vz - fz) : hs;
    this.speed += (walked - this.speed) * (1 - Math.exp(-SPEED_SMOOTH_HZ * dt));
    const vy = Math.abs(vyRaw) > VERTICAL_SNAP_SPEED ? this.prevVy : vyRaw;
    this.vyNow = vy;
    this.sinceFastFall = vy < LAND_IMPACT_VY ? 0 : this.sinceFastFall + dt;

    const still = Math.abs(vy) < GROUND_VY;
    if (!this.airborne) {
      this.sinceGround = 0;
      this.lastGroundY = pos.y;
      if (still) {
        this.airTimer = 0;
      } else {
        this.airTimer += dt;
        const launch = vy > TAKEOFF_VY;
        if (this.airTimer >= (launch ? AIR_COMMIT_JUMP_SEC : AIR_COMMIT_FALL_SEC)) {
          this.airborne = true;
          this.groundTimer = 0;
          this.minVy = Math.min(0, vy);
          this.loco.takeoff(launch);
        }
      }
    } else {
      this.sinceGround += dt;
      if (vy < this.minVy) this.minVy = vy;
      const impact = still && this.sinceFastFall <= LAND_IMPACT_WINDOW_SEC;
      this.groundTimer = still ? this.groundTimer + dt : 0;
      if (impact || this.groundTimer >= GROUND_COMMIT_SEC) {
        this.airborne = false;
        this.airTimer = 0;
        this.loco.landed(-this.minVy);
        this.minVy = 0;
      } else if (vy > TAKEOFF_VY && vy - this.prevVy > TAKEOFF_VY) {
        // Mid-air relaunch: double jump / boost / wall jump. A sharp
        // horizontal redirect at the same instant means a wall kicked us. The
        // push (8 m/s) is often split over two frames; steering alone stays
        // under 2.5 m/s a frame.
        const dvx = this.vx - this.prevVx;
        const dvz = this.vz - this.prevVz;
        const wall = Math.hypot(dvx, dvz) > 2.5;
        const yaw = this.character.root.rotation.y;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        this.loco.relaunch(dvx * c - dvz * s, dvx * s + dvz * c, wall);
        this.minVy = 0;
      }
    }
    this.prevVy = vy;
  }
}

const _e = new THREE.Euler();
const _v = new THREE.Vector3();

// Build a character + animator pair (the common case for live entities).
export function createCombatant(opts: { colorHex?: string; castShadow?: boolean } & AnimatorOptions = {}) {
  const character = new Character({ colorHex: opts.colorHex, castShadow: opts.castShadow });
  const anim = new CharacterAnimator(character, opts);
  return { character, anim };
}
