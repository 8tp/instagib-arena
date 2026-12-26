import * as THREE from 'three';
import type { UnusualKind } from '../cosmetics';
import { UnusualEffect } from '../fx/unusuals';
import { fxFlags, viewPos } from '../fx/fx-settings';
import { UNUSUAL_EFFECTS, type Look } from '../items/types';
import { B, REST_ABS, SOCKETS } from '../character/rig';
import type { Character } from '../character/character';
import { CLASSIC, type BodyId } from '../character/robots/registry';
import { CapeSim, type Wind } from './cape';
import { AXIS_Z, blockOf, formOf, formReady, hatMap, pressOf } from './form';
import { atOnce, CREST_TOP, Kit, pressFor, pressY, type Detail, type V3 } from './kit';
import { createWearMaterial, type WearUniforms } from './material';
import type { SubAnim, WearSpec } from './spec';
import { HAT_SPECS } from './hats';
import { FACE_SPECS } from './faces';
import { BACK_SPECS } from './backs';

// ── Worn gear: code-built hats / face items / back items ─────────────────────
//
//   const gear = new WornGear(character);
//   gear.setLook('hat', { d: 'hat.tophat', f: 1 });   // festive top hat
//   gear.setLook('back', { d: 'back.cape.crimson' });
//   gear.setUnusual('embers');                        // effect kind (or null)
//   …each frame: gear.update(dt);                     // capes, bells, rotors
//   gear.dispose();
//
// Each slot's item rides its socket (hat → headTop, face → face, back → back),
// so it follows every pose, emote and gib with no follow code; update() only
// drives the secondary motion (cape cloth, swinging bells/tassels/antenna,
// spinning rotors, hovering hard light). Geometry is built once per item, robot
// (form.ts) and quality tier and shared by every wearer; each worn item has its own small
// material (accent = the wearer's armour colour, or the admin tint Look.t).

export type GearSlot = 'hat' | 'face' | 'back';
// The wearer's world velocity, only needed when the rig moves IN PLACE (labs,
// previews, a treadmill) — in the world the gear measures its own motion.
// `camDist` (m) overrides the viewer distance used for the secondary-motion
// LOD (by default: the last camera that rendered a combatant, fx-settings viewPos).
export type GearMotion = { vx?: number; vy?: number; vz?: number; camDist?: number };

// Secondary motion (cape cloth, swinging parts) freezes beyond this distance
// from the viewer, or when the item hasn't been drawn recently (off-screen /
// culled). It resumes from rest.
const SIM_RANGE = 30;
const SEEN_GRACE = 0.3; // s

const SPECS: Record<GearSlot, Record<string, WearSpec>> = { hat: HAT_SPECS, face: FACE_SPECS, back: BACK_SPECS };
const SOCKET_OF: Record<GearSlot, 'headTop' | 'face' | 'back'> = { hat: 'headTop', face: 'face', back: 'back' };

// Rest model-space origin of a socket.
function socketOrigin(name: 'headTop' | 'face' | 'back'): V3 {
  const s = SOCKETS[name];
  const b = REST_ABS[s.bone];
  return [b[0] + s.pos[0], b[1] + s.pos[1], b[2] + s.pos[2]];
}
const ORIGIN: Record<GearSlot, V3> = { hat: socketOrigin('headTop'), face: socketOrigin('face'), back: socketOrigin('back') };

// Every buildable wearable id (the catalog's hat/face/back defs).
export function wearableIds(slot?: GearSlot): string[] {
  const out: string[] = [];
  for (const s of SLOTS) if (!slot || s === slot) out.push(...Object.keys(SPECS[s]));
  return out;
}
export function hasWearable(id: string): boolean {
  return id in HAT_SPECS || id in FACE_SPECS || id in BACK_SPECS;
}
function slotOfId(id: string): GearSlot | null {
  if (id in HAT_SPECS) return 'hat';
  if (id in FACE_SPECS) return 'face';
  if (id in BACK_SPECS) return 'back';
  return null;
}

// The unusual effect KIND for a Look's `e` (an effect id like 'fx.embers').
export function unusualKindOf(look: Look | null | undefined): string | null {
  if (!look?.e) return null;
  return UNUSUAL_EFFECTS.find((u) => u.id === look.e)?.kind ?? null;
}

// ── Shared geometry cache (per item × robot × quality tier) ──────────────────

type BuiltSub = { geo: THREE.BufferGeometry; pivot: THREE.Vector3; anim: SubAnim };
type Built = {
  main: THREE.BufferGeometry | null;
  subs: BuiltSub[];
  festive: THREE.BufferGeometry | null | undefined; // undefined = not built yet
  top: number; // rest model-space top
  crown: number; // … of what stands over the middle of the head (hats: effects start there)
  press: number; // vertical press for hats over the ceiling; 1 = as drawn
  base: number; // … above this height
  tris: number;
};
const CACHE = new Map<string, Built>();

// What a hat has behind the head, socket-local: its furthest corner per 2 cm of height
// and 10° round.
const NAPES = new Map<Built, THREE.Vector3[]>();
function napeOf(b: Built): THREE.Vector3[] {
  let out = NAPES.get(b);
  if (out) return out;
  const far = new Map<number, THREE.Vector3>();
  for (const s of [{ geo: b.main, pivot: null }, ...b.subs]) {
    const p = s.geo?.getAttribute('position');
    for (let i = 0; p && i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      if (s.pivot) v.add(s.pivot);
      const z = v.z + ORIGIN.hat[2] - AXIS_Z;
      if (z < 0.03) continue;
      const key = Math.round(v.y / 0.02) * 100 + Math.round((Math.atan2(v.x, z) * 18) / Math.PI);
      const was = far.get(key);
      if (!was || v.z > was.z) far.set(key, v);
    }
  }
  NAPES.set(b, (out = [...far.values()]));
  return out;
}

// The highest corner of a piece within 6 cm of the head's middle axis (`at`: where the
// piece hangs, socket-local).
function crownOf(g: THREE.BufferGeometry, o: V3, at: { x: number; y: number; z: number }): number {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  let top = -Infinity;
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) + at.x + o[0], p.getZ(i) + at.z + o[2] - AXIS_Z) < 0.06) top = Math.max(top, p.getY(i) + at.y + o[1]);
  return top;
}

// Where the lower edge of a hat runs, every 30° from the brow to the back of the head,
// in steps of 2 mm (few hats differ, so few versions of a mask are built). Null = no
// face item reaches it.
type Rim = readonly number[];
const FREE = 9; // m: no hat here
const RIMS = new Map<Built, Rim | null>();
export function rimOf(hat: string, detail: Detail, body: BodyId): Rim | null {
  const b = build('hat', hat, detail, body);
  if (!b?.main) return null;
  let r = RIMS.get(b);
  if (r !== undefined) return r;
  const f = formOf(body);
  const low: number[] = new Array(7).fill(FREE);
  const p = b.main.getAttribute('position') as THREE.BufferAttribute;
  const [ox, oy, oz] = ORIGIN.hat;
  for (let i = 0; i < b.main.userData.brim; i++) {
    const x = p.getX(i) + ox;
    const z = p.getZ(i) + oz - AXIS_Z;
    const y = p.getY(i) + oy;
    const k = Math.round((Math.abs(Math.atan2(x, -z)) / Math.PI) * 6);
    if (y < low[k] && Math.hypot(x, z) < f.reach(Math.atan2(x, z), Math.min(y, f.face.brow)) + 0.03) low[k] = y;
  }
  const ey = f.face.eye[1];
  r = low.map((y) => (y > ey + 0.095 ? FREE : Math.floor(y * 500) / 500));
  if (r.every((y) => y === FREE)) r = null;
  RIMS.set(b, r);
  return r;
}

const keyOf = (id: string, body: BodyId, detail: Detail, rim: Rim | null): string => `${id}|${body}|${detail}|${rim ?? ''}`;
function build(slot: GearSlot, id: string, detail: Detail, body: BodyId, rim: Rim | null = null): Built | null {
  return atOnce(building(slot, id, detail, body, rim));
}
// In pieces of a millisecond or so, for a match (warmClose).
function* building(slot: GearSlot, id: string, detail: Detail, body: BodyId, rim: Rim | null = null): Generator<void, Built | null> {
  const spec = SPECS[slot][id];
  if (!spec) return null;
  const key = keyOf(id, body, detail, rim);
  const hit = CACHE.get(key);
  if (hit) return hit;
  const o = ORIGIN[slot];
  const form = formOf(body);
  const seat = spec.seat ?? 'on';
  const k = new Kit(detail, form, rim);
  spec.build(k);
  yield;
  const bent = slot === 'hat' && !spec.fitted;
  const map = bent ? hatMap(form, seat) : null;
  const p = new THREE.Vector3();
  const subKits: { sk: Kit; pivot: V3 }[] = [];
  for (const s of spec.subs ?? []) {
    const sk = new Kit(detail, form, rim);
    s.build(sk);
    const at = typeof s.pivot === 'function' ? s.pivot(form) : s.pivot;
    const by = s.with ?? at;
    if (!s.bend) sk.pin(0, by);
    p.set(by[0], by[1], by[2]);
    map?.(p);
    const pivot: V3 = [p.x + at[0] - by[0], p.y + at[1] - by[1], p.z + at[2] - by[2]];
    yield;
    if (bent) yield* sk.seating(seat);
    subKits.push({ sk, pivot });
  }
  if (bent) yield* k.seating(seat);
  const base = blockOf(form, seat).front + 0.01;
  const press = slot === 'hat' ? pressFor(Math.max(k.topY(), ...subKits.map((s) => s.sk.topY())), base) : 1;
  k.press(press, base);
  yield;
  let top = -Infinity;
  let tris = 0;
  const main = k.empty ? null : yield* k.building(o);
  if (main) {
    top = Math.max(top, main.boundingBox!.max.y + o[1]);
    tris += main.getAttribute('position').count / 3;
  }
  const subs: BuiltSub[] = [];
  for (const [i, s] of (spec.subs ?? []).entries()) {
    const { sk, pivot: at } = subKits[i];
    const pivot: V3 = [at[0], pressY(at[1], press, base), at[2]];
    const geo = yield* sk.press(press, base).building(pivot);
    top = Math.max(top, geo.boundingBox!.max.y + pivot[1]);
    tris += geo.getAttribute('position').count / 3;
    subs.push({ geo, pivot: new THREE.Vector3(pivot[0] - o[0], pivot[1] - o[1], pivot[2] - o[2]), anim: s.anim });
  }
  yield;
  const crown = slot === 'hat' ? Math.max(CREST_TOP, main ? crownOf(main, o, { x: 0, y: 0, z: 0 }) : 0, ...subs.map((s) => crownOf(s.geo, o, s.pivot))) : top;
  // Somebody couldn't wait and built it all meanwhile: theirs is on show, so it stays.
  const first = CACHE.get(key);
  if (first) {
    for (const g of [main, ...subs.map((s) => s.geo)]) g?.dispose();
    return first;
  }
  const b: Built = { main, subs, festive: spec.festive ? undefined : null, top: Number.isFinite(top) ? top : CREST_TOP, crown, press, base, tris };
  CACHE.set(key, b);
  return b;
}

function festiveGeo(slot: GearSlot, id: string, detail: Detail, body: BodyId, b: Built): THREE.BufferGeometry | null {
  if (b.festive !== undefined) return b.festive;
  const spec = SPECS[slot][id];
  const k = new Kit(detail, formOf(body));
  spec?.festive?.(k);
  if (!spec?.fitted) k.seat(spec?.seat ?? 'on');
  b.festive = k.empty ? null : k.press(b.press, b.base).build(ORIGIN[slot]);
  return b.festive;
}

// Dev/lab: rest model-space bounds of an item (main + animated parts; capes
// excluded — they're simulated). For the silhouette caps.
export function wearableBounds(id: string, body: BodyId = CLASSIC): THREE.Box3 | null {
  const slot = slotOfId(id);
  if (!slot) return null;
  const b = build(slot, id, 2, body);
  if (!b) return null;
  const o = ORIGIN[slot];
  const box = new THREE.Box3();
  if (b.main) box.union(b.main.boundingBox!.clone().translate(new THREE.Vector3(o[0], o[1], o[2])));
  for (const s of b.subs) {
    s.geo.computeBoundingBox();
    box.union(s.geo.boundingBox!.clone().translate(new THREE.Vector3(o[0] + s.pivot.x, o[1] + s.pivot.y, o[2] + s.pivot.z)));
  }
  return box;
}

// Dev/lab: triangle count of an item (all parts).
export function wearableTris(id: string, detail: Detail = 1, body: BodyId = CLASSIC): number {
  const slot = slotOfId(id);
  if (!slot) return 0;
  return build(slot, id, detail, body)?.tris ?? 0;
}

// ── Runtime ─────────────────────────────────────────────────────────────────

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _m = new THREE.Matrix4();
const TIME0 = typeof performance !== 'undefined' ? performance.now() : 0;
const nowSec = () => ((typeof performance !== 'undefined' ? performance.now() : 0) - TIME0) / 1000;
const MAX_H = 1 / 60;

type SubRt = {
  mesh: THREE.Mesh;
  anim: SubAnim;
  base: THREE.Vector3; // socket-local rest position
  angle: number;
  t: number;
  // swing
  dirL: THREE.Vector3; // rest direction (socket-local, unit)
  tip: THREE.Vector3; // world
  vel: THREE.Vector3; // world m/s
  pivPrev: THREE.Vector3;
  fresh: boolean;
};

type SlotRt = {
  id: string;
  look: Look;
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  uniforms: WearUniforms;
  mesh: THREE.Mesh | null;
  festive: THREE.Mesh | null;
  subs: SubRt[];
  cape: CapeSim | null;
  top: number;
  crown: number;
  detail: Detail; // how finely it was built (made again when that changes)
  body: BodyId; // … and robot
  under: Rim | null; // … and the hat edge it was shaped for (face items)
  seen: number; // last draw time (s)
  frozen: boolean;
};

const WIND0: Wind = { x: 0, y: 0, z: 0 };
// The piece warmClose is at (one at a time, whoever wears it).
let warming: { key: string; work: Generator<void, unknown> } | null = null;
// Items built in turn: one a frame, whoever they are for (ms since the last one).
const TURN_MS = 10;
let lastTurn = 0;
const SLOTS: readonly GearSlot[] = ['hat', 'face', 'back'];
const LEGS: readonly (readonly [number, number, number])[] = [
  [B.thighL, B.shinL, B.footL],
  [B.thighR, B.shinR, B.footR],
];

export class WornGear {
  private readonly ch: Character;
  private readonly slots: Record<GearSlot, SlotRt | null> = { hat: null, face: null, back: null };
  private readonly unusualAnchor = new THREE.Group();
  private unusual: UnusualEffect | null = null;
  private unusualKind: string | null = null;
  private visible = true;
  private inTurn = false;
  private readonly waiting: Partial<Record<GearSlot, Look>> = {};
  private readonly castShadow: boolean;
  private close: boolean;
  // Motion measurement (socket world position → speed for rotors).
  private readonly lastPos = new THREE.Vector3();
  private hasLast = false;
  private speed = 0;
  private readonly spheres = new Float32Array(11 * 4);
  private readonly wind: Wind = { x: 0, y: 0, z: 0 };
  private disposed = false;

  // `close`: the wearer is looked at from near by (see setClose).
  constructor(character: Character, opts: { castShadow?: boolean; close?: boolean } = {}) {
    this.ch = character;
    this.close = opts.close ?? false;
    this.castShadow = opts.castShadow ?? true;
    this.unusualAnchor.name = 'unusual-anchor';
    character.sockets.headTop.add(this.unusualAnchor);
    this.layoutUnusual();
    character.onBody.add(this.refit);
  }

  // Another robot: everything worn is made again for its head and back.
  private readonly refit = (): void => {
    for (const s of SLOTS) {
      const rt = this.slots[s];
      if (!rt || rt.body === this.ch.body) continue;
      if (this.inTurn) this.waiting[s] ??= rt.look;
      else this.remake(s);
    }
  };

  private remake(slot: GearSlot): void {
    const look = this.slots[slot]?.look;
    if (!look) return;
    this.clearSlot(slot);
    this.put(slot, look);
  }

  get character(): Character {
    return this.ch;
  }

  // Looked at from near by (Locker, podium, killcam): items show their fine details.
  setClose(on: boolean): void {
    this.close = on;
  }
  // Go on with what setClose(true) will show, until `until` (performance.now()), so that
  // costs nothing then. False = it is all there.
  warmClose(until: number): boolean {
    const detail = (fxFlags.low ? 1 : 2) as Detail;
    const { hat } = this.slots;
    for (const s of SLOTS) {
      const rt = this.slots[s];
      if (!rt) continue;
      const rim = s === 'face' && hat && SPECS.face[rt.id].tucks ? rimOf(hat.id, detail, hat.body) : null;
      const key = keyOf(rt.id, rt.body, detail, rim);
      if (CACHE.has(key)) continue;
      if (warming?.key !== key) warming = { key, work: building(s, rt.id, detail, rt.body, rim) };
      do if (warming.work.next().done) {
        warming = null;
        return true;
      }
      while (performance.now() < until);
      return true;
    }
    return false;
  }
  private get detail(): Detail {
    return ((fxFlags.low ? 0 : 1) + (this.close ? 1 : 0)) as Detail;
  }

  // Equip `look` in a slot; null (or '*.none' / an unknown id) = bare. `inTurn`: in the
  // middle of a match, what has to be built first follows in the next frames (update),
  // one piece at a time.
  setLook(slot: GearSlot, look: Look | null, inTurn = false): void {
    if (this.disposed) return;
    this.inTurn = inTurn;
    delete this.waiting[slot];
    const cur = this.slots[slot];
    const same = cur?.id === look?.d && cur?.body === this.ch.body;
    if (inTurn && look && SPECS[slot][look.d] && !same && !this.stands(slot, look.d)) this.waiting[slot] = { ...look };
    else this.put(slot, look);
  }

  // Built already, for this robot and this hat?
  private stands(slot: GearSlot, id: string): boolean {
    if (slot === 'face' && this.waiting.hat) return false;
    return formReady(this.ch.body) && CACHE.has(keyOf(id, this.ch.body, this.detail, slot === 'face' ? this.rimOver(id) : null));
  }

  private takeTurn(): void {
    const slot = SLOTS.find((s) => this.waiting[s]);
    const look = slot && this.waiting[slot];
    if (!slot || !look) return;
    if (!this.stands(slot, look.d)) {
      if (performance.now() - lastTurn < TURN_MS) return;
      if (!formReady(this.ch.body)) {
        formOf(this.ch.body);
        lastTurn = performance.now();
        return;
      }
    }
    delete this.waiting[slot];
    if (this.slots[slot]) this.clearSlot(slot);
    this.put(slot, look);
    lastTurn = performance.now();
  }

  private put(slot: GearSlot, look: Look | null): void {
    const id = look && SPECS[slot][look.d] ? look.d : null;
    const cur = this.slots[slot];
    if (cur && id === cur.id && cur.body === this.ch.body && look) {
      // Same item: only the look's attributes may have changed.
      cur.look = { ...look };
      this.applyAttrs(slot, cur);
      return;
    }
    if (cur) this.clearSlot(slot);
    if (!id || !look) {
      if (slot === 'hat') {
        this.ch.setCrestHidden(false);
        this.ch.setHeadPress(null);
        this.layoutUnusual();
        this.retuck();
      }
      return;
    }
    const { detail } = this;
    const { body } = this.ch;
    const under = slot === 'face' ? this.rimOver(id) : null;
    const built = build(slot, id, detail, body, under);
    if (!built) return;
    const socket = this.ch.sockets[SOCKET_OF[slot]];
    const { material, uniforms } = createWearMaterial();
    const group = new THREE.Group();
    group.name = `gear.${slot}`;
    group.userData.shared = true;
    socket.add(group);
    const rt: SlotRt = { id, look: { ...look }, group, material, uniforms, mesh: null, festive: null, subs: [], cape: null, top: built.top, crown: built.crown, detail, body, under, seen: nowSec(), frozen: false };
    const sync = this.syncFn(rt);
    const mk = (geo: THREE.BufferGeometry, name: string) => {
      const m = new THREE.Mesh(geo, material);
      m.name = name;
      m.castShadow = this.castShadow;
      m.receiveShadow = false;
      m.userData.shared = true; // cached geometry: never freed by Game.disposeScene()
      m.onBeforeRender = sync;
      return m;
    };
    if (built.main) {
      rt.mesh = mk(built.main, id);
      group.add(rt.mesh);
    }
    for (const s of built.subs) {
      const m = mk(s.geo, `${id}.sub`);
      m.position.copy(s.pivot);
      group.add(m);
      const dirL = new THREE.Vector3();
      if (s.anim.kind === 'swing') dirL.set(s.anim.dir[0], s.anim.dir[1], s.anim.dir[2]).normalize();
      rt.subs.push({ mesh: m, anim: s.anim, base: s.pivot.clone(), angle: 0, t: Math.random() * 10, dirL, tip: new THREE.Vector3(), vel: new THREE.Vector3(), pivPrev: new THREE.Vector3(), fresh: true });
    }
    const spec = SPECS[slot][id];
    if (spec.cape) {
      rt.cape = new CapeSim(spec.cape, ORIGIN[slot], detail === 0, material, formOf(body));
      rt.cape.mesh.castShadow = this.castShadow;
      rt.cape.mesh.onBeforeRender = sync;
      group.add(rt.cape.mesh);
      this.ch.cape = rt.cape.mesh;
    }
    this.slots[slot] = rt;
    this.applyAttrs(slot, rt);
    if (slot === 'hat') {
      this.ch.setCrestHidden(true, spec.keepCrest);
      const form = formOf(body);
      this.ch.setHeadPress(spec.press?.(form) ?? pressOf(form, spec.seat ?? 'on'));
      this.layoutUnusual();
      this.retuck();
    }
    group.visible = this.visible;
  }

  // A hat came or went: a mask that reaches under it is shaped for that.
  private retuck(): void {
    const face = this.slots.face;
    if (!face || String(face.under) === String(this.rimOver(face.id))) return;
    if (this.inTurn && !this.stands('face', face.id)) this.waiting.face ??= face.look;
    else this.remake('face');
  }
  private rimOver(face: string): Rim | null {
    const hat = this.slots.hat;
    return hat && SPECS.face[face]?.tucks ? rimOf(hat.id, hat.detail, hat.body) : null;
  }

  getLook(slot: GearSlot): Look | null {
    return this.waiting[slot] ?? this.slots[slot]?.look ?? null;
  }

  // Look attributes: admin tint, festive lights.
  private applyAttrs(slot: GearSlot, rt: SlotRt): void {
    const u = rt.uniforms;
    if (rt.look.t && /^#?[0-9a-f]{6}$/i.test(rt.look.t)) {
      u.uHasTint.value = 1;
      u.uTint.value.set(rt.look.t.startsWith('#') ? rt.look.t : `#${rt.look.t}`);
    } else u.uHasTint.value = 0;
    const wantFestive = rt.look.f === 1;
    if (wantFestive && !rt.festive) {
      const built = build(slot, rt.id, rt.detail, rt.body, rt.under);
      const g = built ? festiveGeo(slot, rt.id, rt.detail, rt.body, built) : null;
      if (g) {
        const m = new THREE.Mesh(g, rt.material);
        m.name = `${rt.id}.festive`;
        m.castShadow = false;
        m.userData.shared = true;
        m.onBeforeRender = this.syncFn(rt);
        rt.festive = m;
        rt.group.add(m);
      }
    }
    if (rt.festive) rt.festive.visible = wantFestive;
  }

  // Per-draw uniform sync: the accent follows the wearer's armour colour
  // (team / highlight changes land without an update() call), the clock
  // drives twinkle + hard light everywhere (previews included).
  private syncFn(rt: SlotRt): () => void {
    const ch = this.ch;
    return () => {
      const u = rt.uniforms;
      if (u.uHasTint.value > 0) u.uAccent.value.copy(u.uTint.value);
      else u.uAccent.value.copy(ch.uniforms.uPlayer.value);
      u.uLift.value = ch.uniforms.uLift.value * 0.8;
      u.uEye.value.copy(ch.uniforms.uVisorCore.value);
      u.uTime.value = nowSec();
      u.uCalm.value = fxFlags.reduced ? 1 : 0;
      // A cape is the biggest thing a player wears: under a team colour or the
      // viewer's enemy highlight its cloth takes that colour, or it would hide it.
      const forced = rt.cape !== null && ch.lookMode !== 'natural';
      u.uForce.value = forced ? 1 : 0;
      if (forced) u.uAccent.value.copy(ch.uniforms.uPlayer.value);
      rt.seen = u.uTime.value;
    };
  }

  // Equip an unusual effect by KIND ('embers', 'halo', …) — seated above the
  // hat top / helmet crown. null = off. Unknown kinds are ignored.
  setUnusual(kind: string | null): void {
    if (this.disposed) return;
    const k = kind && kind !== 'none' ? kind : null;
    if (k === this.unusualKind) return;
    this.unusualKind = k;
    this.unusual?.dispose();
    this.unusual = null;
    if (!k) return;
    try {
      this.unusual = new UnusualEffect(k as Exclude<UnusualKind, 'none'>);
      this.unusualAnchor.add(this.unusual.group);
    } catch {
      this.unusual = null; // renderer doesn't know this kind (yet)
    }
  }

  // Rest model-space height of the top of the worn hat (bare: the crest).
  headTopY(): number {
    const h = this.slots.hat;
    return h ? Math.max(h.top, CREST_TOP) : CREST_TOP;
  }

  private layoutUnusual(): void {
    // Just over the hat, but never lower than over a bare head.
    const hat = this.slots.hat;
    this.unusualAnchor.position.y = Math.max(0.09, hat ? hat.crown - ORIGIN.hat[1] + 0.015 : 0);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    for (const s of SLOTS) {
      const rt = this.slots[s];
      if (rt) rt.group.visible = v;
    }
    this.unusualAnchor.visible = v;
  }

  // Snap secondary motion back to rest (respawn / teleport).
  resetMotion(): void {
    this.hasLast = false;
    for (const s of SLOTS) {
      const rt = this.slots[s];
      if (!rt) continue;
      rt.cape?.invalidate();
      for (const sub of rt.subs) sub.fresh = true;
    }
  }

  // Animate: unusual particles, cape cloth, swinging / spinning parts.
  update(dt: number, motion?: GearMotion): void {
    if (this.disposed) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.unusual?.update(dt);
    this.takeTurn();
    // Closer or further, or other graphics: worn items are made again for it.
    for (const s of SLOTS) {
      const rt = this.slots[s];
      if (rt && rt.detail !== this.detail) this.remake(s);
    }
    this.tipHat();
    const any = this.slots.hat?.subs.length || this.slots.face?.subs.length || this.slots.back?.subs.length || this.slots.back?.cape;
    if (!any) return;
    const w = this.wind;
    w.x = motion?.vx ?? 0;
    w.y = motion?.vy ?? 0;
    w.z = motion?.vz ?? 0;
    // Wearer speed (rotors): measured from the chest socket + in-place motion.
    const back = this.ch.sockets.back;
    back.updateWorldMatrix(true, false);
    _p.setFromMatrixPosition(back.matrixWorld);
    if (this.hasLast && dt > 0) {
      const d = _p.distanceTo(this.lastPos);
      const inst = d > 2 ? 0 : d / dt + Math.hypot(w.x, w.y, w.z);
      this.speed += (inst - this.speed) * (1 - Math.exp(-6 * dt));
    }
    this.lastPos.copy(_p);
    this.hasLast = true;
    // Viewer distance for the LOD.
    let camDist = motion?.camDist ?? 0;
    if (motion?.camDist === undefined && viewPos.set) camDist = Math.hypot(_p.x - viewPos.x, _p.y - viewPos.y, _p.z - viewPos.z);
    const now = nowSec();
    for (const s of SLOTS) {
      const rt = this.slots[s];
      if (!rt || (!rt.subs.length && !rt.cape)) continue;
      const socket = this.ch.sockets[SOCKET_OF[s]];
      socket.updateWorldMatrix(true, false);
      const active = this.visible && socket.visible && this.ch.root.visible;
      // LOD: far away or not drawn lately → freeze (the frozen shape still
      // rides the socket); resume from rest.
      const far = camDist > SIM_RANGE || now - rt.seen > SEEN_GRACE;
      if (active && far) {
        if (!rt.frozen) {
          rt.frozen = true;
          rt.cape?.invalidate();
          for (const sub of rt.subs) sub.fresh = true;
        }
        continue;
      }
      rt.frozen = false;
      if (rt.cape) {
        const n = active ? this.bodySpheres() : 0;
        rt.cape.update(dt, socket, active ? w : WIND0, this.spheres, n, active);
      }
      if (rt.subs.length) this.animateSubs(rt, socket, dt, active);
    }
  }

  // Looking far up, the back of the hat meets what is worn on the back: that pushes it
  // up. It turns about its front edge, so that never comes down over the eyes.
  private tipHat(): void {
    const { hat, back } = this.slots;
    if (!hat) return;
    const nape = SPECS.hat[hat.id].nape ?? 0;
    const g = hat.group;
    g.rotation.x = 0;
    g.position.set(0, 0, 0);
    if (!nape || !back || back.cape) return;
    const { bones } = this.ch.rig;
    const c = bones[B.chest].matrix.elements;
    const h = bones[B.head].matrix.elements;
    // The head's up against the chest's up and back; 0.53 = as far up as anybody looks.
    const lean = Math.atan2(h[4] * c[8] + h[5] * c[9] + h[6] * c[10], h[4] * c[4] + h[5] * c[5] + h[6] * c[6]);
    const a = -nape * (Math.PI / 180) * Math.min(1, Math.max(0, (lean - 0.15) / 0.38));
    const y = blockOf(formOf(hat.body), SPECS.hat[hat.id].seat ?? 'on').front - ORIGIN.hat[1];
    const z = hat.mesh?.geometry.boundingBox?.min.z ?? 0;
    g.rotation.x = a;
    g.position.set(0, y - y * Math.cos(a) + z * Math.sin(a), z - y * Math.sin(a) - z * Math.cos(a));
  }

  // How far a part hovering at `at` (socket-local) must go back for the hat to pass.
  private giveWay(at: THREE.Vector3, r: number, socket: THREE.Object3D): number {
    const { hat } = this.slots;
    const b = hat && build('hat', hat.id, hat.detail, hat.body);
    if (!b) return 0;
    hat.group.updateWorldMatrix(true, false);
    _m.copy(socket.matrixWorld).invert().multiply(hat.group.matrixWorld);
    let back = 0;
    for (const p of napeOf(b)) {
      _v2.copy(p).applyMatrix4(_m);
      const out = Math.max(0, Math.hypot(_v2.x - at.x, _v2.y - at.y) - r);
      back = Math.max(back, _v2.z + 0.015 - at.z - out * 4);
    }
    return back;
  }

  // World-space colliders for capes: the head (it leans back when the wearer looks
  // up), waist and seat (they move against the chest), then thigh, knee and shin per leg.
  private bodySpheres(): number {
    const bones = this.ch.rig.bones;
    let n = 0;
    _v.set(0, 0.11, 0.03).applyMatrix4(bones[B.head].matrixWorld);
    n = this.sphere(n, _v.x, _v.y, _v.z, 0.165);
    const lower = formOf(this.ch.body).lower;
    for (const [bone, y, z] of [[B.spine, 1.06, lower[0]], [B.hips, 0.96, lower[1]]] as const) {
      const r = REST_ABS[bone];
      _v.set(-r[0], y - r[1], z + 0.016 - 0.26 - r[2]).applyMatrix4(bones[bone].matrixWorld);
      n = this.sphere(n, _v.x, _v.y, _v.z, 0.26);
    }
    for (const [th, sh, ft] of LEGS) {
      bones[th].updateWorldMatrix(false, false);
      bones[sh].updateWorldMatrix(false, false);
      bones[ft].updateWorldMatrix(false, false);
      _v.setFromMatrixPosition(bones[th].matrixWorld);
      _v2.setFromMatrixPosition(bones[sh].matrixWorld);
      n = this.sphere(n, (_v.x + _v2.x) / 2, (_v.y + _v2.y) / 2, (_v.z + _v2.z) / 2, 0.136);
      n = this.sphere(n, _v2.x, _v2.y, _v2.z, 0.105);
      _v.setFromMatrixPosition(bones[ft].matrixWorld);
      n = this.sphere(n, (_v.x + _v2.x) / 2, (_v.y + _v2.y) / 2, (_v.z + _v2.z) / 2, 0.075);
      n = this.sphere(n, _v.x, _v.y + 0.05, _v.z, 0.07);
    }
    return n;
  }

  private sphere(n: number, x: number, y: number, z: number, r: number): number {
    const o = n * 4;
    this.spheres[o] = x;
    this.spheres[o + 1] = y;
    this.spheres[o + 2] = z;
    this.spheres[o + 3] = r;
    return n + 1;
  }

  private animateSubs(rt: SlotRt, socket: THREE.Object3D, dt: number, active: boolean): void {
    const calm = fxFlags.reduced ? 0.5 : 1;
    socket.matrixWorld.decompose(_v, _q, _s);
    const sockQ = _q;
    for (const sub of rt.subs) {
      const a = sub.anim;
      if (a.kind === 'spin') {
        sub.angle += (a.rate + (a.move ?? 0) * Math.min(this.speed, 14)) * dt * calm;
        _axis.set(a.axis[0], a.axis[1], a.axis[2]).normalize();
        sub.mesh.quaternion.setFromAxisAngle(_axis, sub.angle);
        if (a.clear) sub.mesh.position.z = sub.base.z + this.giveWay(sub.base, a.clear, socket);
      } else if (a.kind === 'bob') {
        sub.t += dt * calm;
        sub.mesh.position.y = sub.base.y + a.amp * Math.sin(sub.t * Math.PI * 2 * a.freq);
        if (a.spin) {
          sub.angle += a.spin * dt * calm;
          sub.mesh.quaternion.setFromAxisAngle(_axis.set(0, 1, 0), sub.angle);
        }
      } else {
        this.swing(sub, a, socket, sockQ, dt, active);
      }
    }
  }

  // Damped spring/pendulum on a world-space tip point; the part is turned
  // from its rest direction to the tip direction. Fixed ≤1/60 s sub-steps.
  private swing(sub: SubRt, a: Extract<SubAnim, { kind: 'swing' }>, socket: THREE.Object3D, sockQ: THREE.Quaternion, dt: number, active: boolean): void {
    const piv = _p.copy(sub.base).applyMatrix4(socket.matrixWorld);
    const restDir = _v.copy(sub.dirL).applyQuaternion(sockQ);
    if (!active) {
      sub.fresh = true;
      return;
    }
    if (sub.fresh || piv.distanceToSquared(sub.pivPrev) > 4) {
      sub.fresh = false;
      sub.tip.copy(piv).addScaledVector(restDir, a.len);
      sub.vel.set(0, 0, 0);
      sub.pivPrev.copy(piv);
    }
    if (dt > 0) {
      const steps = Math.max(1, Math.ceil(dt / MAX_H - 1e-6));
      const h = dt / steps;
      // Pivot velocity (for relative damping).
      const pvx = (piv.x - sub.pivPrev.x) / dt;
      const pvy = (piv.y - sub.pivPrev.y) / dt;
      const pvz = (piv.z - sub.pivPrev.z) / dt;
      const w = this.wind;
      for (let i = 0; i < steps; i++) {
        const f = (i + 1) / steps;
        const px = sub.pivPrev.x + (piv.x - sub.pivPrev.x) * f;
        const py = sub.pivPrev.y + (piv.y - sub.pivPrev.y) * f;
        const pz = sub.pivPrev.z + (piv.z - sub.pivPrev.z) * f;
        const rx = px + restDir.x * a.len;
        const ry = py + restDir.y * a.len;
        const rz = pz + restDir.z * a.len;
        const v = sub.vel;
        const ax = a.stiff * (rx - sub.tip.x) - a.damp * (v.x - pvx) - 0.8 * (v.x + w.x);
        const ay = a.stiff * (ry - sub.tip.y) - a.damp * (v.y - pvy) - 0.8 * (v.y + w.y) - 9.8 * a.grav;
        const az = a.stiff * (rz - sub.tip.z) - a.damp * (v.z - pvz) - 0.8 * (v.z + w.z);
        v.x += ax * h;
        v.y += ay * h;
        v.z += az * h;
        sub.tip.x += v.x * h;
        sub.tip.y += v.y * h;
        sub.tip.z += v.z * h;
        // Keep the lever length; drop the radial velocity.
        _v2.set(sub.tip.x - px, sub.tip.y - py, sub.tip.z - pz);
        const len = _v2.length() || 1e-6;
        _v2.multiplyScalar(1 / len);
        sub.tip.set(px + _v2.x * a.len, py + _v2.y * a.len, pz + _v2.z * a.len);
        const radial = v.x * _v2.x + v.y * _v2.y + v.z * _v2.z;
        v.x -= radial * _v2.x;
        v.y -= radial * _v2.y;
        v.z -= radial * _v2.z;
      }
      sub.pivPrev.copy(piv);
    }
    _v2.subVectors(sub.tip, piv).normalize();
    _q2.setFromUnitVectors(restDir, _v2);
    // Local = sockQ⁻¹ · R · sockQ
    sub.mesh.quaternion.copy(sockQ).invert().multiply(_q2).multiply(sockQ);
  }

  private clearSlot(slot: GearSlot): void {
    const rt = this.slots[slot];
    if (!rt) return;
    if (rt.cape) {
      if (this.ch.cape === rt.cape.mesh) this.ch.cape = null;
      rt.cape.dispose();
    }
    rt.group.parent?.remove(rt.group);
    rt.material.dispose();
    this.slots[slot] = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.ch.onBody.delete(this.refit);
    this.unusual?.dispose();
    this.unusual = null;
    for (const s of SLOTS) this.clearSlot(s);
    this.ch.setCrestHidden(false);
    this.ch.setHeadPress(null);
    this.unusualAnchor.parent?.remove(this.unusualAnchor);
    this.disposed = true;
  }
}
