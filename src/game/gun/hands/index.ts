import * as THREE from 'three';
import { Character } from '../../character/character';
import { CLASSIC, toBodyId, type BodyId } from '../../character/robots/registry';
import { dyeById } from '../../dyes';
import { VIEWMODEL_BASE } from '../../constants';
import { CARRY_HANDS, type ViewmodelMotion } from '../../viewmodel-motion';
import type { GunAction } from '../coil-driver';
import { TRAVEL } from '../gun-geometry';
import { sampleTrack, slapLift, type HandKey, type Sample } from './clips';
import { FINGER_COUNT, palmX, prepareArms } from './geometry';
import { fitted, gripOf, type GunGrip } from './grips';
import { POSES, POSE_LEN, THUMB, mixPose, type HandPose, type PoseName } from './poses';
import { ArmRig, HandTarget, handQuat } from './rig';
import { squeeze } from './fingers';

// ─────────────────────────────────────────────────────────────────────────
// The player's own robot arms, holding the first-person gun. Lives under the
// viewmodel camera next to the gun; one skinned draw.
//
// The colours go through Character (setLook / wearDye), so a dye, a pattern or
// a team colour looks exactly as it does on the body other players see.
// ─────────────────────────────────────────────────────────────────────────

export type HandsLook = {
  body?: string | null;
  dye?: string | null; // a dyes.ts id
  skin: string; // the colour this player has without a dye
  who?: string; // their name (Character.wearDye)
  team?: string | null; // team colour, wins over everything
};

// Shoulders and elbow poles, camera space. Both shoulders sit under the
// picture at every field of view, so the end of an arm never shows.
const SHOULDER_R = new THREE.Vector3(0.42, -0.42, 0.12);
const SHOULDER_L = new THREE.Vector3(-0.14, -0.66, -0.3);
const POLE_R = new THREE.Vector3(0.8, -0.6, 0);
const POLE_UP = new THREE.Vector3(0.35, -1, 0.35);
const POLE_UP_L = new THREE.Vector3(-0.3, -1, 0.4);
const POLE_L = new THREE.Vector3(-0.35, -1, 0.1);

// How far the front hand drops off the gun before it goes anywhere (gun space).
const AWAY = { x: -0.14, y: -0.11 };

const _turn = new THREE.Quaternion();
const _pole = new THREE.Vector3();
const _sh = new THREE.Vector3();
const _d = new THREE.Vector3();
const ZERO3 = { x: 0, y: 0, z: 0 };
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

// A wrist follows the gun a moment later, by at most this angle: more, and the
// fingers wrapped round the gun would turn into it.
const WRIST_LAG = 0.04;
function follow(lag: THREE.Quaternion, to: THREE.Quaternion, k: number): void {
  lag.slerp(to, k);
  const a = lag.angleTo(to);
  if (a > WRIST_LAG) lag.slerp(to, 1 - WRIST_LAG / a);
}

// Dye patterns are drawn for a whole body, where one cloud of a nebula is as
// big as a forearm. On the arms they are this much finer (stripes keep their width).
const PATTERN_SCALE = 3.2;

// The body's shader, tuned for half a metre from the eye.
function upClose(m: THREE.Material): void {
  const inject = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    inject.call(m, shader, renderer);
    const cut = shader.fragmentShader.indexOf('void main()');
    const main = shader.fragmentShader
      .slice(cut)
      .replace(/\bvRest\b/g, 'fpRest')
      .replace(
        '{',
        `{ float fpFine = uDyeP.x > 1.5 && uDyeP.x < 2.5 ? 1.0 : ${PATTERN_SCALE.toFixed(1)};
        vec3 fpRest = (vRest - vec3(0.0, 0.95, 0.0)) * fpFine + vec3(0.0, 0.95, 0.0);`,
      )
      // A dye's bright outline is there to be seen across the arena.
      .replace('float igFr2 =', 'igFres *= 0.55; float igFr2 =')
      .replace('igEdge * 0.65', 'igEdge * 0.3')
      // Nebula: more night, less cloud.
      .replace('igDyeBody = 0.6;', 'igDyeBody = 0.6; igTint = mix(uDyeA * 0.6, igTint, 0.45);')
      // Nothing on the arms may bloom, whatever the sun, the lacquer or a dye does.
      .replace(
        '#include <opaque_fragment>',
        `float fpPk = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        if (fpPk > 0.8) outgoingLight *= (0.8 + 0.45 * (1.0 - exp(-(fpPk - 0.8) * 1.4))) / fpPk;
        #include <opaque_fragment>`,
      );
    shader.fragmentShader = shader.fragmentShader.slice(0, cut) + main;
  };
}

export class FirstPersonHands {
  readonly group = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  // False until the first robot's arms are built (a few frames after the start).
  ready = false;
  private readonly ch: Character;
  private readonly rig: ArmRig;
  private grip: GunGrip = gripOf(null);
  private body: BodyId | null = null;
  private wants: BodyId = CLASSIC;
  private readonly right = new HandTarget();
  private readonly left = new HandTarget();
  private readonly ka = new HandTarget();
  private readonly kb = new HandTarget();
  private readonly holdL: HandPose = new Float32Array(POSE_LEN);
  private readonly holdR: HandPose = new Float32Array(POSE_LEN);
  private readonly frame: HandPose = new Float32Array(POSE_LEN); // … with the trigger finger along the frame
  private readonly gripRQ = new THREE.Quaternion();
  private readonly gripLQ = new THREE.Quaternion();
  private readonly lagR = new THREE.Quaternion();
  private readonly lagL = new THREE.Quaternion();
  // The gun's movement as it arrives at the elbow and then at the shoulder.
  private readonly atElbow = new THREE.Vector3();
  private readonly atShoulder = new THREE.Vector3();
  private claim = 0; // the recharge wants the left hand
  private off = 0; // finger off the trigger
  private fresh = true;
  private life = 0; // of the motion it follows
  private readonly sL: Sample<HandKey> = { a: { on: 'grip' }, b: { on: 'grip' }, k: 0 };
  private readonly sR: Sample<PoseName> = { a: 'trigger', b: 'trigger', k: 0 };

  constructor() {
    this.group.name = 'first-person-hands';
    this.ch = new Character();
    this.rig = new ArmRig(this.group);
    this.mesh = this.ch.mesh;
    this.mesh.name = 'first-person-arms';
    this.mesh.visible = false;
    upClose(this.ch.material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.mesh.bind(this.rig.skeleton, new THREE.Matrix4());
    this.setGun(null);
  }

  setLook(look: HandsLook): void {
    if (look.team) this.ch.setLook(look.team, 'team');
    else this.ch.wearDye(dyeById(look.dye), look.skin, look.who);
    // The rim and lift that make a body readable across the arena are far too
    // much half a metre from the eye.
    const u = this.ch.uniforms;
    u.uRimStr.value *= 0.18;
    u.uLift.value *= 0.15;
    void this.setBody(look.body);
  }

  // Resolves once the arms on show are that robot's (or it never loaded).
  async setBody(id: string | null | undefined): Promise<void> {
    const want = toBodyId(id);
    this.wants = want;
    if (this.body === want) return;
    const geometry = (await prepareArms(want)) ?? (this.body ? null : await prepareArms(CLASSIC));
    if (!geometry || this.wants !== want) return;
    this.body = want;
    this.rig.palm = palmX(want);
    this.fit();
    this.mesh.geometry = geometry;
    this.mesh.visible = this.ready = true;
  }

  // The gun being held (its custom-model key; null = the standard rail).
  setGun(model: string | null): void {
    this.grip = gripOf(model);
    this.fit();
    handQuat(1, this.grip.right.f, this.grip.right.n, this.gripRQ);
    handQuat(-1, this.grip.left.f, this.grip.left.n, this.gripLQ);
    this.fresh = true;
  }

  // The bends of this gun's hold for this robot's fingers.
  private fit(): void {
    fitted(this.grip.left, -1, this.body, this.holdL);
    fitted(this.grip.right, 1, this.body, this.holdR);
    this.frame.set(this.holdR);
    this.frame.set(POSES.rest.subarray(0, 3));
  }

  private gunPoint(out: THREE.Vector3, gun: THREE.Object3D, x: number, y: number, z: number): void {
    out.set(x, y, z).multiplyScalar(gun.scale.x).applyQuaternion(gun.quaternion).add(gun.position);
  }

  private key(out: HandTarget, key: HandKey, gun: THREE.Object3D, offset: { x: number; y: number; z: number }): HandTarget {
    if (key.on === 'grip') return out.copy(this.left);
    handQuat(-1, key.f, key.n, out.q);
    if (key.on !== 'view') {
      this.gunPoint(out.p, gun, key.p[0] - (key.on === 'flank' ? this.grip.flank : 0), key.p[1], key.p[2]);
      out.q.premultiply(gun.quaternion);
    } else out.p.set(key.p[0] + offset.x, key.p[1] + offset.y, key.p[2] + offset.z);
    out.pose.set(POSES[key.pose]);
    return out;
  }

  // The left hand between its grip (0) and somewhere else (1). It is wrapped round
  // the gun from below, so first the fingers open and the palm drops away, then it
  // goes; the same way back. Never through the gun.
  private leave(to: HandTarget, k: number, gun: THREE.Object3D): void {
    if (k <= 0) return;
    const h = this.left;
    const open = smooth(k / 0.3);
    const go = smooth((k - 0.26) / 0.74);
    const down = open * (1 - smooth((k - 0.4) / 0.5));
    const aside = smooth((k - 0.2) / 0.25) * (1 - smooth((k - 0.65) / 0.35));
    mixPose(h.pose, h.pose, POSES.open, open);
    const q = _turn.copy(h.q).slerp(to.q, smooth((k - 0.42) / 0.58)); // turns last: some guns hang low in front
    h.lerp(to, go).q.copy(q);
    h.p.add(_d.set(AWAY.x * aside, AWAY.y * down, 0).multiplyScalar(gun.scale.x).applyQuaternion(gun.quaternion));
  }

  // Poses both arms. `gun` = the viewmodel group (same parent as this one),
  // already placed for this frame; `offset` = the player's viewmodel offset.
  update(dt: number, gun: THREE.Object3D, action: GunAction, motion: ViewmodelMotion, offset: { x: number; y: number; z: number } = ZERO3): void {
    const m = motion.body;
    const g = this.grip;
    const t = m.t;
    const calm = m.motion;
    if (m.life !== this.life) {
      this.life = m.life;
      this.fresh = true;
      this.claim = this.off = 0;
    }

    // The kick (and every other move) reaches the wrists first, then the elbows,
    // then the shoulders, each later and smaller.
    _d.set(
      gun.position.x - VIEWMODEL_BASE.x - offset.x - CARRY_HANDS.x,
      gun.position.y - VIEWMODEL_BASE.y - offset.y - CARRY_HANDS.y,
      gun.position.z - VIEWMODEL_BASE.z - offset.z - CARRY_HANDS.z,
    );
    if (this.fresh) {
      this.fresh = false;
      this.atElbow.copy(_d);
      this.atShoulder.copy(_d);
      this.lagR.copy(gun.quaternion);
      this.lagL.copy(gun.quaternion);
    }
    this.atElbow.lerp(_d, ease(19, dt));
    this.atShoulder.lerp(this.atElbow, ease(10, dt));
    follow(this.lagR, gun.quaternion, ease(42, dt));
    follow(this.lagL, gun.quaternion, ease(26, dt));

    // ── Right hand: on the grip, always. ──
    this.gunPoint(this.right.p, gun, g.right.p[0], g.right.p[1], g.right.p[2]);
    this.right.q.copy(this.lagR).multiply(this.gripRQ);
    const clip = motion.handClip;
    let off = m.quiet > 3 ? 0.8 : 0;
    if (clip?.clip.right) {
      const s = sampleTrack(clip.clip.right, clip.t, this.sR);
      off = Math.max(off, ((s.a === 'rest' ? 1 - s.k : 0) + (s.b === 'rest' ? s.k : 0)) * clip.weight);
    }
    this.off += (off * calm - this.off) * ease(off > this.off ? 6 : 24, dt);
    const rp = mixPose(this.right.pose, this.holdR, this.frame, this.off);
    const pull = Math.exp(-action.sinceFire * 14);
    squeeze(rp, pull);

    // ── Left hand: cupped under the gun, or working it. ──
    const w = action.work;
    let dx = 0, dy = 0, dz = 0, lift = 0;
    if (g.reload === 'pump') dz = action.pump * TRAVEL.pump;
    else {
      lift = slapLift(w);
      dx = -0.03 * lift;
      dy = -0.09 * lift;
      dz = 0.01 * lift;
    }
    this.gunPoint(this.left.p, gun, g.left.p[0] + dx, g.left.p[1] + dy, g.left.p[2] + dz);
    this.left.q.copy(this.lagL).multiply(this.gripLQ);
    const lp = this.left.pose;
    lp.set(this.holdL);
    if (lift > 0) for (let i = 0; i < THUMB; i++) lp[i] += (POSES.flat[i] - lp[i]) * lift;
    else lp[THUMB + 1] += 0.15 * action.pump; // clear of the collar, all the way back
    // Shut round the gun while it works the pump, and on the kick; otherwise the
    // fingers are never quite still, and in the air they open a little.
    const grab = Math.min(1, (g.reload === 'pump' ? smooth(w * 5) * (w < 1 ? 1 : 0) : 0) + 0.7 * Math.exp(-action.sinceReady * 9) + 0.6 * pull);
    this.fingers(lp, t, calm * (1 - grab) * (1 - lift), m.quiet, m.air);

    // A clip takes the hand somewhere else, unless the recharge wants it.
    const wanted = action.charge < 1 && action.left < 0.62 ? 1 : 0;
    this.claim += (wanted - this.claim) * ease(wanted ? 15 : 7, dt);
    if (clip) {
      const { a, b, k } = sampleTrack(clip.clip.left, clip.t, this.sL);
      const gone = clip.weight * (1 - this.claim);
      if (a.on === 'grip' && b.on !== 'grip') this.leave(this.key(this.kb, b, gun, offset), k * gone, gun);
      else if (a.on !== 'grip' && b.on === 'grip') this.leave(this.key(this.ka, a, gun, offset), (1 - k) * gone, gun);
      else if (a.on !== 'grip') this.leave(this.key(this.ka, a, gun, offset).lerp(this.key(this.kb, b, gun, offset), k), gone, gun);
    }

    // ── Shoulders and elbows ──
    const breath = Math.sin(t * Math.PI * 2 * 0.27 - 0.5) * 0.006 * calm;
    _sh.set(SHOULDER_R.x + offset.x, SHOULDER_R.y + offset.y + breath, SHOULDER_R.z + offset.z).addScaledVector(this.atShoulder, 0.75);
    _pole.copy(POLE_R).addScaledVector(this.atElbow, 5);
    // A gun held up in front of the face: the elbow hangs under it, out of the way.
    const up = smooth((this.right.p.y - offset.y + 0.4) / 0.16);
    _sh.y -= 0.34 * up;
    _sh.z -= 0.3 * up;
    _pole.lerp(POLE_UP, up);
    this.rig.solve(1, this.right, _sh, _pole);
    _sh.set(SHOULDER_L.x + offset.x - m.bob * 0.02, SHOULDER_L.y + offset.y + breath, SHOULDER_L.z + offset.z).addScaledVector(this.atShoulder, 0.75);
    _pole.copy(POLE_L).addScaledVector(this.atElbow, 5);
    _pole.x -= 0.25 * action.pump;
    const upL = smooth((this.left.p.y - offset.y + 0.36) / 0.14);
    _sh.y -= 0.36 * upL;
    _sh.x += 0.1 * upL;
    _pole.lerp(POLE_UP_L, upL);
    this.rig.solve(-1, this.left, _sh, _pole);
  }

  // Never quite still: the fingers breathe, and now and then roll their grip.
  // They only ever open: shut, they already touch the gun.
  private fingers(p: HandPose, t: number, k: number, quiet: number, air: number): void {
    if (k <= 0) return;
    const roll = (t % 5.3) / 0.7;
    for (let f = 0; f < FINGER_COUNT; f++) {
      const wave = roll - f * 0.13;
      const lifted = quiet > 1 && wave > 0 && wave < 0.6 ? Math.sin((wave / 0.6) * Math.PI) : 0;
      const d = (0.025 * (Math.sin(t * 1.3 + f * 1.1) - 1) - 0.3 * lifted - 0.12 * air) * k;
      p[f * 3] += d;
      p[f * 3 + 1] += d * 0.8;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.rig.skeleton.dispose();
    this.ch.dispose();
  }
}
