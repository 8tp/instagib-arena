// The things in an open trunk as one sees them from near by: a hat on a small robot, the seller's,
// a gun on its plate, a beam that runs in a loop. Anything else stays a picture (boards.ts).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { instLook } from '../../economy/display';
import { Character } from '../character/character';
import { CharacterAnimator } from '../character-anim';
import { AttachedRailgun } from '../character/gun';
import { GUN_SCALE } from '../character/hold';
import { emoteById, railColorById, railgunFinishById } from '../cosmetics';
import { dyeById } from '../dyes';
import { emoteClip } from '../emotes';
import { itemDef } from '../items/catalog';
import type { ItemSlot, Loadout } from '../items/types';
import { applyFinishLook, BodyGear } from '../look-runtime';
import { placeOf, type Booth } from './booth';
import { SHOW } from './car-bodies';

const SMALL = 0.6; // of a robot's size
const BACK = 0.75; // rad past showing its back, for what it wears there
const TURN = 0.45; // rad/s
const REST = 1.6; // s between two rounds of a taunt
const STEP = 1 / 24; // s between two poses of a robot
const WORN: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['hat', 'face', 'back', 'dye', 'emote']);

// A beam that runs in a loop: bright at its head, gone where it began. One mesh, both colors in it.
class Coil extends THREE.Curve<THREE.Vector3> {
  constructor() { super(); }
  override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const a = t * Math.PI * 2, b = a * 17, r = 0.25 + Math.cos(b) * 0.045;
    return out.set(Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * 0.045);
  }
}
function loop(core: number, helix: number): THREE.BufferGeometry {
  const parts = [[new THREE.TorusGeometry(0.25, 0.02, 6, 56), new THREE.Color(core), 3], [new THREE.TubeGeometry(new Coil(), 260, 0.01, 4, true), new THREE.Color(helix), 2.4]] as const;
  const at: number[] = [], tint: number[] = [];
  for (const [made, c, level] of parts) {
    const g = made.toNonIndexed(), uv = g.getAttribute('uv');
    at.push(...(g.getAttribute('position').array as Float32Array));
    for (let i = 0; i < uv.count; i++) {
      const k = Math.pow(uv.getX(i) % 1.0001, 1.4) * level;
      tint.push(c.r * k, c.g * k, c.b * k);
    }
    made.dispose();
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return g;
}

// Painted as if light fell on it from above.
function steel(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const up = g.getAttribute('normal'), tint = new Float32Array(up.count * 3);
  for (let i = 0; i < up.count; i++) tint.set([0.09, 0.1, 0.13].map((c) => c * (1.15 + 0.9 * up.getY(i))), i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
}

// Where one thing lies. What is in it is worked out anew only when it has moved: a robot is many parts.
class Place extends THREE.Group {
  moved = true;
  override updateMatrixWorld(force?: boolean): void {
    if (!this.moved) return;
    this.moved = false;
    super.updateMatrixWorld(force);
  }
}
type Robot = { ch: Character; anim: CharacterAnimator; gear: BodyGear; does: Parameters<CharacterAnimator['playEmote']>[0]; every: number; in: number };
type Thing = { place: Place; top: THREE.Object3D; runs?: THREE.Object3D; robot?: Robot; wait: number };

export class BoothThings {
  readonly group = new THREE.Group();
  // Which places have a thing of their own by now; the others keep their picture.
  readonly real = new Set<number>();
  private readonly things: Thing[] = [];
  private readonly todo: (() => void)[] = []; // one a frame, so that nobody feels it
  private readonly own: { dispose(): void }[] = [];
  // As the lamps of the lot are made, so that nothing has to be compiled when one walks up.
  private readonly steel = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private readonly at = new THREE.Vector3();
  private gone = false;
  private sec = 0;

  constructor(booth: Booth, spot: THREE.Matrix4, private readonly changed: () => void) {
    this.group.applyMatrix4(spot);
    for (const [i, t] of booth.show.entries()) {
      const n = placeOf(i, booth.show.length), slot = itemDef(t.item.def)?.slot, look = instLook(t.item);
      const place = new Place();
      place.position.set(SHOW.x[n], SHOW.y + 0.05, SHOW.z);
      place.visible = false;
      this.group.add(place);
      const there = () => {
        if (this.gone) return;
        place.visible = true;
        this.real.add(n);
        this.changed();
      };
      if (slot && WORN.has(slot)) this.todo.push(() => this.worn(place, booth, { ...(booth.looks.body && { body: booth.looks.body }), ...(booth.looks.dye && { dye: booth.looks.dye }), ...(slot !== 'emote' && { [slot]: look }) }, slot === 'emote' ? t.item.def : booth.looks.emote?.d, slot === 'back', there));
      else if (slot === 'finish') this.todo.push(() => this.gun(place, t.item.def, look, there));
      else if (slot === 'beam') this.todo.push(() => this.beam(place, t.item.def, there));
    }
  }
  private worn(place: Place, booth: Booth, looks: Loadout, emote: string | undefined, back: boolean, there: () => void): void {
    const ch = new Character({ colorHex: booth.plain, castShadow: false });
    ch.wearDye(dyeById(looks.dye?.d), booth.plain);
    const gear = new BodyGear(ch.sockets.headTop);
    gear.setLooks(looks);
    ch.root.traverse((o) => (o.castShadow = false));
    const anim = new CharacterAnimator(ch, { driveYaw: false, holdGun: false });
    ch.root.scale.setScalar(SMALL);
    const top = new THREE.Group();
    ch.root.rotation.y = back ? BACK : Math.PI; // it looks out of the trunk
    top.add(ch.root);
    place.add(top);
    const does = emoteById(emote ?? 'emote.wave').kind;
    this.add({ place, top, robot: { ch, anim, gear, does, every: emoteClip(does).duration + REST, in: 0 } });
    void ch.setBody(looks.body?.d).then(there, there);
  }
  private gun(place: Place, id: string, look: Loadout['finish'], there: () => void): void {
    const gun = new AttachedRailgun(railgunFinishById(id).data, 'low');
    applyFinishLook(gun, look);
    gun.traverse((o) => (o.castShadow = false));
    gun.scale.setScalar(GUN_SCALE);
    gun.position.sub(new THREE.Box3().setFromObject(gun).getCenter(new THREE.Vector3()));
    const slope = new THREE.Group(), side = new THREE.Group(), top = new THREE.Group(); // its muzzle up, seen from the side
    slope.add(gun);
    slope.rotation.x = 0.78;
    slope.position.set(0, 0.67, 0.02);
    side.rotation.y = Math.PI / 2;
    side.add(slope);
    top.add(side);
    place.add(this.post(0.018, 0.62), top);
    this.add({ place, top });
    this.own.push(gun);
    there();
  }
  private beam(place: Place, id: string, there: () => void): void {
    const { core, helix } = railColorById(id).data;
    const m = new THREE.Mesh(loop(core, helix), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    const top = new THREE.Group();
    top.position.y = 0.32;
    top.scale.setScalar(0.84);
    // Its track and what that stands on: one part, a post looks the same however it turns.
    const track = new THREE.Mesh(steel(mergeGeometries([new THREE.TorusGeometry(0.33, 0.012, 6, 40), new THREE.CylinderGeometry(0.019, 0.019, 0.072, 8).translate(0, -0.345, 0)])), this.steel);
    top.add(m, track);
    place.add(top);
    this.add({ place, top, runs: m });
    this.own.push(m.geometry, m.material, track.geometry);
    there();
  }
  private post(r: number, tall: number): THREE.Mesh {
    const m = new THREE.Mesh(steel(new THREE.CylinderGeometry(r, r, tall, 8).translate(0, tall / 2, 0)), this.steel);
    this.own.push(m.geometry);
    return m;
  }

  private add(t: Omit<Thing, 'wait'>): void {
    this.things.push({ ...t, wait: (this.things.length * STEP) / 3 }); // not all in the same frame
  }
  update(dt: number): void {
    this.sec += dt;
    this.todo.shift()?.();
    for (const [i, t] of this.things.entries()) {
      t.wait += dt;
      if (t.runs) t.runs.rotation.z = -this.sec * 3.2;
      else if (t.wait < STEP) continue;
      t.place.moved = true;
      t.top.rotation.y = Math.sin(this.sec * TURN + i * 1.9) * 0.6;
      if (t.robot) this.pose(t.robot, t.wait);
      t.wait = 0;
    }
  }
  private pose(r: Robot, dt: number): void {
    if ((r.in -= dt) <= 0) {
      r.in = r.every;
      r.anim.playEmote(r.does, true);
    }
    r.anim.update({ dt, yaw: 0, pitch: 0, pos: this.at });
    r.gear.update(dt);
  }
  dispose(): void {
    this.gone = true;
    for (const { robot } of this.things) { robot?.gear.dispose(); robot?.ch.dispose(); }
    for (const o of this.own) o.dispose();
    this.steel.dispose();
    this.group.removeFromParent();
  }
}
