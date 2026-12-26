import * as THREE from 'three';
import { BODY_ORDER, DYE_MODE, createCharacterMaterial, getBodyGeometry, bodyBuilt, prepareBody, resetDeathLook, tickDyeClock, type CharacterUniforms } from './body';
import type { DyeDef } from '../dyes';
import { FarEdge } from './far-edge';
import { B, Rig, SOCKETS, type SocketName } from './rig';
import { CLASSIC, toBodyId, type BodyId } from './robots/registry';
import { viewPos } from '../fx/fx-settings';
import { SKIN_PALETTE, ownSpots, skinColorFor } from './skin';
import { holdFor, type Hold } from './hold';
import type { CloseHands } from './close-hands';
import type { AttachedRailgun } from './gun';

// One arena combatant: a Rig (flat bones + FK/IK), ONE SkinnedMesh sharing the
// cached body geometry, a per-instance material (for the player colour), and
// named sockets (helmet crown, gun hand, chest) that ride their bones.
//
// `root` is the object callers place/yaw; bones + mesh are its children.
// Nothing here affects gameplay — it's all visual.

export { SKIN_PALETTE, skinColorFor };

// 'team' looks exactly like 'natural'; it only tells worn gear that the colour
// identifies a side (a cape then takes it too, like it does the highlight).
export type LookMode = 'natural' | 'highlight' | 'team';

// Socket → owning combatant (lets socket-based APIs like the legacy WornHat
// reach the whole character). Weak: no retention, nothing on userData.
const SOCKET_OWNER = new WeakMap<THREE.Object3D, Character>();
export function characterOfSocket(socket: THREE.Object3D): Character | undefined {
  return SOCKET_OWNER.get(socket);
}

const WHITE = new THREE.Color(1, 1, 1);

// Remember the viewer (finishers aim their debris away from them). Module
// scope: one shared function for every combatant.
function recordViewer(_r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera): void {
  tickDyeClock();
  const e = cam.matrixWorld.elements;
  viewPos.x = e[12];
  viewPos.y = e[13];
  viewPos.z = e[14];
  viewPos.set = true;
}

export class Character {
  readonly root = new THREE.Group();
  body: BodyId = CLASSIC; // what is drawn now (setBody)
  private wants: BodyId = CLASSIC;
  readonly rig: Rig;
  readonly mesh: THREE.SkinnedMesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms: CharacterUniforms;
  readonly sockets: Record<SocketName, THREE.Object3D>;
  private readonly color = new THREE.Color();
  private mode: LookMode = 'natural';
  private readonly far: FarEdge | null;
  private dye: DyeDef | null = null;
  private hatted = false;
  private hatKeeps = false;
  private press: readonly [number, number, number, number] | null = null;
  private hatLost = false;
  // How it holds the gun it was given last (gun.ts attachRailgun).
  hold: Hold = holdFor(null, CLASSIC);
  private gun: AttachedRailgun | null = null;
  // Hands with fingers, for a robot shown large (close-hands.ts).
  fingers: CloseHands | null = null;
  // Worn gear that re-seats itself when the robot under it changes.
  readonly onBody = new Set<() => void>();
  // The worn cape's cloth, if any (wearables/index.ts) — the enemy outline traces it.
  cape: THREE.Mesh | null = null;

  // `far`: a robot in a match (far-edge.ts).
  constructor(opts: { castShadow?: boolean; colorHex?: string; body?: string; far?: boolean } = {}) {
    this.root.name = 'combatant';
    const far = opts.far ? new FarEdge() : null;
    const { material, uniforms } = createCharacterMaterial(far?.uniform);
    if (far) far.worn = uniforms;
    this.far = far;
    this.material = material;
    this.uniforms = uniforms;
    this.rig = new Rig(this.root);
    this.mesh = new THREE.SkinnedMesh(getBodyGeometry(CLASSIC).geometry, material);
    this.mesh.name = 'combatant-body';
    this.mesh.castShadow = opts.castShadow ?? true;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = BODY_ORDER;
    // SkinnedMesh caches a bounding sphere computed ONCE from whatever pose the
    // bones hold at the first cull test (stale bones → a misplaced sphere → the
    // body culled while its shadow and nameplate still show). Give it a fixed,
    // generous local sphere instead: every pose and emote stays inside it (gibs
    // disable culling while they fly).
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.75);
    this.mesh.frustumCulled = true;
    this.mesh.onBeforeRender = !far ? recordViewer : (r, s, cam) => {
      recordViewer(r, s, cam);
      const e = this.root.matrixWorld.elements;
      far.frame(viewPos, { x: e[12], y: e[13], z: e[14] }, performance.now());
    };
    this.root.add(this.mesh);
    this.mesh.bind(this.rig.skeleton, new THREE.Matrix4());
    // The body geometry is a module-level cache shared by every character:
    // tag it so Game.disposeScene() never frees it.
    this.mesh.userData.shared = true;
    for (const b of this.rig.bones) b.userData.shared = true;

    const sockets = {} as Record<SocketName, THREE.Object3D>;
    for (const name of Object.keys(SOCKETS) as SocketName[]) {
      const def = SOCKETS[name];
      const o = new THREE.Object3D();
      o.name = `socket.${name}`;
      o.position.set(def.pos[0], def.pos[1], def.pos[2]);
      this.rig.bones[def.bone].add(o);
      sockets[name] = o;
      SOCKET_OWNER.set(o, this);
    }
    this.sockets = sockets;
    // Hats report equip changes through the crown socket: hide the crest fin
    // under a hat so it never pokes through the brim.
    sockets.headTop.userData.onHatChange = (hasHat: boolean) => this.setCrestHidden(hasHat);
    this.setLook(opts.colorHex ?? SKIN_PALETTE[0], 'natural');
    if (opts.body) void this.setBody(opts.body);
  }

  // Which robot this is (robots/registry.ts ids; anything unknown is Classic). A
  // robot that still has to load or be built replaces the current one when it is
  // done (body.ts prepareBody).
  async setBody(id: string | null | undefined): Promise<void> {
    const want = toBodyId(id);
    this.wants = want;
    const built = bodyBuilt(want) || (await prepareBody(want));
    if (this.wants !== want) return;
    if (built) this.putOn(want);
    else this.wants = this.body; // (its file never came: it stays who it is)
  }

  // The robot it should be, with its fingers: ready to be shown large.
  get closeUp(): boolean {
    return this.body === this.wants && !!this.fingers?.on;
  }

  private putOn(id: BodyId): void {
    if (id === this.body) return;
    this.body = id;
    this.mesh.geometry = getBodyGeometry(id).geometry;
    this.setCrestHidden(this.hatted, this.hatKeeps);
    this.holds();
    for (const f of this.onBody) f();
  }

  // A gun was attached, its model changed, or the hands that hold it did.
  holds(gun: AttachedRailgun | null = this.gun): void {
    this.gun = gun;
    this.hold = holdFor(gun?.modelKey ?? null, this.body, this.fingers?.on ? this.fingers.palm : undefined);
    gun?.position.copy(this.hold.gunP);
    gun?.quaternion.copy(this.hold.gunQ);
  }

  // How far a shot just now has the trigger pulled (0..1).
  get trigger(): number {
    return this.gun?.trigger ?? 0;
  }

  // Recolour the armour. `natural` = the player's own bright skin with a
  // subtle rim; `highlight` = the viewer's enemy-highlight / team colour,
  // pushed toward full-bright (Quake Live bright skins).
  setLook(color: THREE.Color | string, mode: LookMode = 'natural'): void {
    if (typeof color === 'string') this.color.set(color);
    else this.color.copy(color);
    this.mode = mode;
    if (this.far) this.far.team = mode !== 'natural';
    const u = this.uniforms;
    u.uPlayer.value.copy(this.color);
    // Visor: a hot near-white core (blooms) fading to a saturated player-
    // colour edge; the light slits use the edge colour.
    u.uVisorCore.value.copy(this.color).lerp(WHITE, 0.8).multiplyScalar(mode === 'highlight' ? 3.0 : 2.6);
    u.uVisorEdge.value.copy(this.color).multiplyScalar(mode === 'highlight' ? 2.4 : 2.0);
    // Readability rim: a light tint of the skin colour, strong enough to read
    // as a thin outline at 30 m on same-hue walls. Same for every player.
    u.uRim.value.copy(this.color).lerp(WHITE, 0.15).multiplyScalar(1.15);
    u.uLift.value = mode === 'highlight' ? 0.55 : 0.22;
    u.uRimStr.value = mode === 'highlight' ? 1.6 : 1.15;
    // A plain look carries no dye pattern (highlight / team colours win).
    u.uDyeP.value.x = 0;
    u.uDyeF.value.set(-1, -1);
    this.dye = null;
  }

  // The natural look with a dye (dyes.ts): `null` = the name-keyed skin
  // `skinHex`. Callers only use this when neither a TDM team colour nor the
  // viewer's enemy highlight applies — those go through setLook and clear it.
  // `who`: whose robot it is, for dyes that no two wear alike.
  wearDye(dye: DyeDef | null, skinHex: string, who = skinHex): void {
    if (!dye) {
      this.setLook(skinHex, 'natural');
      return;
    }
    this.setLook(dye.a, 'natural');
    this.dye = dye;
    const u = this.uniforms;
    u.uDyeP.value.set(DYE_MODE[dye.pattern], dye.speed ?? 1, dye.scale ?? 1, ownSpots(who));
    u.uDyeA.value.set(dye.a);
    u.uDyeB.value.set(dye.b ?? dye.a);
    u.uDyeC.value.set(dye.c ?? dye.b ?? dye.a);
    if (dye.finish === 'matte') u.uDyeF.value.set(0.8, 0.04);
    else if (dye.finish === 'metal') u.uDyeF.value.set(0.26, 0.92);
    // Dark / glowing patterns: a stronger, lighter rim + visor so the
    // silhouette reads at least as well as a natural skin.
    switch (dye.pattern) {
      case 'void':
      case 'horizon':
        u.uRim.value.set(dye.b ?? '#e8f0ff').lerp(WHITE, 0.5).multiplyScalar(1.3);
        u.uRimStr.value = 1.25;
        u.uVisorEdge.value.set(dye.b ?? '#e8f0ff').multiplyScalar(2.2);
        break;
      case 'spectre':
      case 'hologram':
        u.uRim.value.set(dye.a).multiplyScalar(1.3);
        u.uRimStr.value = 1.3;
        break;
      case 'magma':
      case 'circuit':
      case 'nebula':
        u.uRim.value.set(dye.b ?? dye.a).lerp(WHITE, 0.2).multiplyScalar(1.3);
        u.uRimStr.value = 1.6;
        u.uVisorEdge.value.set(dye.b ?? dye.a).multiplyScalar(2.2);
        break;
      case 'chroma':
        u.uRim.value.set('#ffffff').multiplyScalar(1.1);
        break;
    }
  }

  get dyeId(): string | null {
    return this.dye?.id ?? null;
  }

  // `keep`: a hat that leaves Classic's fin showing (cat ears, headphones). The
  // other robots' whole top is their crest, so any hat replaces it.
  setCrestHidden(hidden: boolean, keep = false): void {
    this.hatted = hidden;
    this.hatKeeps = hidden && keep;
    this.rig.boneScale[B.crest] = hidden && !(keep && this.body === CLASSIC) ? 0.0001 : 1;
    this.rig.writeBones();
  }

  // What is under a hat is pressed flat inside it (body.ts uHat, null = nothing) —
  // unless the hat itself is hidden, as in a burst (gibs.ts).
  setHeadPress(p: readonly [number, number, number, number] | null): void {
    this.press = p;
    this.syncPress();
  }

  showHat(on: boolean): void {
    this.sockets.headTop.visible = on;
    this.syncPress();
  }

  // The hat flew off (flying-hat.ts): the head under it has its own shape again.
  loseHat(gone: boolean): void {
    this.hatLost = gone;
    this.syncPress();
  }

  private syncPress(): void {
    const p = this.sockets.headTop.visible && !this.hatLost ? this.press : null;
    if (p) this.uniforms.uHat.value.set(p[0], p[1], p[2], p[3]);
    else this.uniforms.uHat.value.set(1e3, 0, 0, 1);
  }

  getColor(out: THREE.Color): THREE.Color {
    return out.copy(this.color);
  }

  get lookMode(): LookMode {
    return this.mode;
  }

  // Gib heat: glowing seams/silhouette in `color` (energy discharge on death).
  setGlow(v: number, color?: THREE.Color): void {
    this.uniforms.uGlow.value = v;
    if (color) this.uniforms.uGlowCol.value.copy(color);
  }

  // Gib char: 0 = clean paint … 1 = scorched plates.
  setBurn(v: number): void {
    this.uniforms.uBurn.value = v;
  }

  // Back to a living body: clears every death-animation look (glow, char,
  // dissolve, ash, crystal, derez bands, overload veins, rainbow).
  resetDeathLook(): void {
    resetDeathLook(this.uniforms);
  }

  dispose(): void {
    this.wants = this.body; // a robot still loading has nobody left to wear it
    this.fingers?.dispose();
    this.root.parent?.remove(this.root);
    this.material.dispose();
    this.rig.skeleton.dispose();
  }
}
