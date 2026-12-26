import * as THREE from 'three';
import { fitted, gripOf } from '../gun/hands/grips';
import { ARM_BONES, BONE_TOTAL, J, REST, WRIST, armsGeometry, armsReady, palmX, prepareArms } from '../gun/hands/geometry';
import { HAND_BONES, poseFingers, squeeze } from '../gun/hands/fingers';
import { POSES, POSE_LEN, mixPose, type HandPose } from '../gun/hands/poses';
import { getBodyGeometry } from './body';
import type { Character } from './character';
import { SIDE_R } from './pose';
import { B } from './rig';
import type { BodyId } from './robots/registry';

// ── Hands with fingers ───────────────────────────────────────────────────────
//
// In a match a robot has plain hands: from ten metres that is all there is to
// see. Where one fills the screen (killcam, winner, Locker, menu, cards) it wears
// these: the first-person hands on its own wrists, in its own material. One more
// draw; the fingers hang on the hand bones, so they only move when they bend.
//   await wearCloseHands(character);   // on; stays through a change of robot or gun
//   character.fingers?.off();          // back to the plain ones

// The body without its plain hands: the same buffers, fewer triangles.
const bare = new Map<BodyId, THREE.BufferGeometry>();
function withoutHands(id: BodyId): THREE.BufferGeometry {
  let g = bare.get(id);
  if (!g) {
    const body = getBodyGeometry(id).geometry;
    g = pick(body, (bone) => bone !== B.handL && bone !== B.handR);
    bare.set(id, g);
  }
  return g;
}
const hands = new Map<BodyId, THREE.BufferGeometry>();

function pick(from: THREE.BufferGeometry, keep: (bone: number) => boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
  const skin = from.attributes.skinIndex;
  const index: number[] = [];
  for (let i = 0; i < skin.count; i += 3) if (keep(skin.getX(i))) index.push(i, i + 1, i + 2);
  g.setIndex(index);
  g.boundingSphere = from.boundingSphere;
  g.boundingBox = from.boundingBox;
  g.userData.shared = true;
  return g;
}

export class CloseHands {
  private mesh: THREE.SkinnedMesh | null = null;
  private readonly bones: THREE.Bone[][] = [[], []]; // per side: thumb and fingers
  private readonly pose: HandPose[] = [new Float32Array(POSE_LEN), new Float32Array(POSE_LEN)];
  private readonly shown: HandPose[] = [new Float32Array(POSE_LEN).fill(9), new Float32Array(POSE_LEN).fill(9)];
  private readonly held: HandPose[] = [new Float32Array(POSE_LEN), new Float32Array(POSE_LEN)];
  private heldKey = '';
  private gone = false;
  private wanted = false;
  private now = false;
  private onGun: readonly [number, number] = [0, 0];
  private open = 0;
  private readonly p = Array.from({ length: HAND_BONES }, () => new THREE.Vector3());
  private readonly q = Array.from({ length: HAND_BONES }, () => new THREE.Quaternion());

  constructor(private readonly ch: Character) {
    ch.onBody.add(() => void (this.wanted && this.dress(this.now)));
  }

  get on(): boolean {
    return !!this.mesh?.visible;
  }
  // From the middle of the wrist to the palm (hold.ts).
  get palm(): number {
    return WRIST[0] - palmX(this.ch.body);
  }

  // Puts them on: at once if they were made before, else the plain hands stay
  // until they are built. `now`: no waiting, whatever is left of the work is done here.
  async dress(now = false): Promise<void> {
    this.wanted = true;
    this.now = now;
    const id = this.ch.body;
    if (this.on && this.worn === id) return;
    if (this.mesh) this.mesh.visible = false;
    const arms = armsReady(id) ?? (now ? armsGeometry(id) : await prepareArms(id));
    if (!arms || !this.wanted || this.gone || this.ch.body !== id) return;
    let g = hands.get(id);
    if (!g) hands.set(id, (g = pick(arms, (bone) => bone % ARM_BONES >= J.hand)));
    this.ch.mesh.geometry = withoutHands(id);
    const mesh = (this.mesh ??= this.build(g));
    mesh.geometry = g;
    mesh.visible = true;
    this.worn = id;
    this.heldKey = '';
    this.ch.holds();
    this.update(this.onGun, this.open);
  }
  private worn: BodyId | null = null;

  off(): void {
    this.wanted = false;
    if (!this.on) return;
    this.mesh!.visible = false;
    this.ch.mesh.geometry = getBodyGeometry(this.ch.body).geometry;
    this.ch.holds();
  }

  private build(g: THREE.BufferGeometry): THREE.SkinnedMesh {
    const { rig, mesh: body, material, root } = this.ch;
    const mesh = new THREE.SkinnedMesh(g, material);
    mesh.name = 'combatant-hands';
    mesh.castShadow = body.castShadow;
    mesh.boundingSphere = body.boundingSphere;
    mesh.onBeforeRender = (...a) => body.onBeforeRender(...a);
    mesh.userData.shared = true;
    const list: THREE.Bone[] = [];
    const inverses: THREE.Matrix4[] = [];
    for (const [s, side] of [[0, -1], [1, 1]] as const) {
      const wrist = rig.bones[side < 0 ? B.handL : B.handR];
      // The arm's two bones are in the first-person geometry, not in this one.
      list.push(wrist, wrist, wrist);
      for (let j = 1; j < HAND_BONES; j++) {
        const b = new THREE.Bone();
        b.userData.shared = true;
        b.matrixAutoUpdate = false;
        wrist.add(b);
        this.bones[s].push(b);
        list.push(b);
      }
      for (const r of REST) inverses.push(new THREE.Matrix4().makeTranslation(-r[0] * side, -r[1], -r[2]));
    }
    if (list.length !== BONE_TOTAL) throw new Error('close hands: bones');
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(list, inverses), new THREE.Matrix4());
    return mesh;
  }

  // `gun`: how much each hand is round the gun; `open`: how far the front one has
  // opened for it; `held`: how they close round a taunt's prop. What is left hangs loose.
  update(gun: readonly [number, number], open = 0, held?: { fingers: readonly (HandPose | null)[]; closed: readonly number[] } | null): void {
    this.onGun = gun;
    this.open = open;
    if (!this.on) return;
    const { hold, body } = this.ch;
    const key = `${body}|${hold.key}`;
    if (key !== this.heldKey) {
      this.heldKey = key;
      const g = gripOf(hold.model);
      fitted(g.left, -1, body, this.held[0]);
      fitted(g.right, 1, body, this.held[SIDE_R]);
    }
    for (let s = 0; s < 2; s++) {
      const pose = mixPose(this.pose[s], POSES.loose, POSES.open, s === SIDE_R ? 0 : open);
      mixPose(pose, pose, this.held[s], gun[s]);
      const prop = held?.fingers[s];
      if (prop) mixPose(pose, pose, prop, held.closed[s]);
      if (s === SIDE_R) squeeze(pose, this.ch.trigger * gun[s]);
      if (!moved(pose, this.shown[s])) continue;
      this.shown[s].set(pose);
      const { p, q } = this;
      p[0].set(0, 0, 0);
      q[0].identity();
      poseFingers(s ? 1 : -1, pose, 1, p, q, 0);
      for (const [j, b] of this.bones[s].entries()) {
        b.matrix.compose(p[j + 1], q[j + 1], ONE);
        b.matrixWorldNeedsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.gone = true;
    this.mesh?.removeFromParent();
    this.mesh?.skeleton.dispose();
  }
}

const ONE = new THREE.Vector3(1, 1, 1);
const moved = (a: HandPose, b: HandPose): boolean => {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-4) return true;
  return false;
};

// For a robot that is about to be shown large. Resolves when they are on.
export function wearCloseHands(ch: Character, now = false): Promise<void> {
  ch.fingers ??= new CloseHands(ch);
  return ch.fingers.dress(now);
}
