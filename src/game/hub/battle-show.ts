// The case battles in the lot, for everybody who is there: two cases fall between the two,
// rattle, burst at the same moment, what was in them floats over the pieces and then over
// its owner's head, and at the end all of it flies to the winner. All of it follows from the
// server's clock (battle-beats.ts). Fetched when the first one begins.
//
// The case, its pieces and the star in the color of the tier are those of the case screen.
import * as THREE from 'three';
import { kitFont } from '../../juice/kit-font';
import { Spring } from '../../juice/spring';
import { Puffs } from '../../juice/stage/puffs';
import { ColourBurst } from '../../screens/case/burst';
import { Crate, CrateShapes } from '../../screens/case/crate';
import type { RobotLook } from '../../screens/look';
import { askPicture } from '../../screens/pictures';
import { specOf } from '../../screens/plaza/spec';
import { nameColorById } from '../cosmetics';
import { instLook } from '../../economy/display';
import type { Fight } from './battle-talk';
import { itemDef } from '../items/catalog';
import { TIER_META } from '../items/types';
import type { CaseCue } from '../sfx/case-at';
import type { Vec3 } from '../types';
import { BEAT, beatAt, type Beat } from './battle-beats';
import { CaseLight, throwSparks } from './battle-burst';
import { CASE_OFF, caseOff, type Ground } from './battle-stand';
import type { HubBattleSeen, HubDrop, HubSeenDrop } from './protocol';

export type ShowHost = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  low: boolean;
  calm(): boolean; // reduced effects
  feet(id: string): Vec3 | null; // of somebody, as drawn
  ground(b: HubBattleSeen): Ground | null; // where the two of it go
  warm(o: THREE.Object3D): void; // its shaders, before it is seen
  sound(name: CaseCue, at: Vec3, tier?: number): void;
  look(): RobotLook; // yours
};
// Your own: everything is known from the start, and it may be ahead of everybody else's.
type OwnShow = { fight: Fight; startAt: number; clock: number; drops: HubBattleSeen['drops']; won: NonNullable<HubBattleSeen['won']> };
const seenOf = (d: HubDrop): HubSeenDrop => ({ look: instLook(d.item), quality: d.item.quality, tier: d.tier, value: d.value });
function ownOf(fight: Fight, seen: HubBattleSeen): OwnShow {
  const [a, b] = seen.a.id === fight.with.id ? (['they', 'you'] as const) : (['you', 'they'] as const);
  return { fight, startAt: fight.startAt, clock: 0, drops: fight.rounds.map((r) => ({ a: seenOf(r[a]), b: seenOf(r[b]) })), won: fight.won === 'both' ? 'both' : fight.won === a ? 'a' : 'b' };
}

const FAR = 34; // m. Further away nobody sees what it is
const MOST = 3; // at the same time
const LESS = 0.6; // sparks of somebody else's
const SIZE = 1; // of a case
const HERO = { y: 1.42, size: 0.92 };
const PILE = { y: 2.72, size: 0.38, wide: 0.42, all: 2.3, over: 0.42 }; // over the head: one row, closer together when there are more
const LONG = 1.45;
const HEARD = 400; // ms: later than this a sound says nothing any more
const ANOMALOUS = 7; // its own sound
const LATE = 300; // ms: somebody who comes in the middle sees it as it stands by now
const PLAIN: RobotLook = { color: '#a4dd2b', items: {} };
const UP = new THREE.Vector3(0, 1, 0);
export const GOLD = '#ffc71f';

const smooth = (t: number) => t * t * (3 - 2 * t);
const v3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);

// Words on a picture that always faces you: the sum, or the color of a name.
export function write(text: string, color: string, onto?: THREE.CanvasTexture): THREE.CanvasTexture {
  const c = (onto?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  [c.width, c.height] = [256, 96];
  const x = c.getContext('2d')!;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let size = 78;
  do x.font = `700 ${size}px ${kitFont()}`; while (x.measureText(text).width > 236 && (size -= 6) > 20);
  x.lineJoin = 'round';
  x.lineWidth = 15;
  x.strokeStyle = '#241630';
  x.strokeText(text, 128, 52);
  x.fillStyle = color;
  x.fillText(text, 128, 52);
  const t = onto ?? new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const PLANE = new THREE.PlaneGeometry(1, 1);
PLANE.userData.shared = true;
export const board = (order: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> => {
  const m = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, alphaTest: 0.02 }));
  m.renderOrder = order;
  m.visible = false;
  return m;
};

// One thing in the air. It flies from where it is to wherever its place is now.
export class Flyer {
  readonly mesh = board(7);
  private readonly from = new THREE.Vector3();
  private readonly pop = new Spring(0, 2.8, 0.5, 1);
  private u = 1;
  private sec = 1;
  private arc = 0;
  private wait = 0;
  private was = 0; // size it had
  private aspect = 1;
  private readonly forget: () => void;
  size = 0;

  constructor(parent: THREE.Object3D, drop: HubSeenDrop, name: string, on: RobotLook) {
    parent.add(this.mesh);
    const slot = itemDef(drop.look.d)?.slot;
    if (slot === 'nameColor' || !slot) {
      this.show(write(slot ? name : '?', slot ? nameColorById(drop.look.d).color : '#fbf0dc'), 256 / 96);
      this.forget = () => {};
      return;
    }
    let gone = false;
    const drop2 = askPicture(specOf(slot, drop.look, on), ({ src }) => {
      const img = new Image();
      img.src = src;
      void img.decode().then(() => {
        if (gone) return;
        const t = new THREE.Texture(img);
        t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        this.show(t, img.width / img.height);
      }, () => {});
    });
    this.forget = () => { gone = true; drop2(); };
  }
  private show(map: THREE.Texture, aspect: number): void {
    this.mesh.material.map = map;
    this.mesh.material.needsUpdate = true;
    this.aspect = aspect;
  }
  put(at: THREE.Vector3): void {
    this.mesh.position.copy(at);
  }
  go(sec: number, arc: number, wait = 0): void {
    this.from.copy(this.mesh.position);
    this.was = this.size;
    [this.u, this.sec, this.arc, this.wait] = [0, sec, arc, wait];
  }
  grow(): void {
    this.pop.x = 0.25;
  }
  // `to`, `size`: its place as it is this frame.
  update(dt: number, to: THREE.Vector3, size: number, camera: THREE.Camera, scale: number): void {
    if (this.wait > 0) this.wait -= dt;
    else this.u = Math.min(1, this.u + dt / this.sec);
    const k = smooth(this.u);
    this.mesh.position.lerpVectors(this.u < 1 ? this.from : to, to, k).addScaledVector(UP, Math.sin(Math.PI * k) * this.arc);
    this.size = this.was + (size - this.was) * k;
    const s = Math.max(0.0001, this.size * this.pop.step(dt) * scale);
    // Long things (guns) are longer than others are wide, or nothing is left of them.
    const wide = Math.min(LONG, Math.max(1, Math.sqrt(this.aspect)));
    this.mesh.scale.set(Math.min(wide, this.aspect) * s, Math.min(1, wide / this.aspect) * s, 1);
    this.mesh.quaternion.copy(camera.quaternion);
    this.mesh.visible = this.mesh.material.map !== null && this.size > 0.01;
  }
  dispose(): void {
    this.forget();
    this.mesh.removeFromParent();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}

type Thing = { fly: Flyer; drop: HubSeenDrop; over: boolean }; // over: over a head, not over its case

class Half {
  readonly things: Thing[] = [];
  readonly star: ColourBurst;
  readonly light: CaseLight;
  readonly sign = board(8);
  readonly head = new THREE.Vector3();
  readonly spot = new THREE.Vector3(); // of the case, on the floor
  crate: Crate | null = null;
  hero: Thing | null = null;
  sum = -1;
  bump = new Spring(1, 4, 0.4);
  constructor(parent: THREE.Object3D, low: boolean) {
    this.star = new ColourBurst(parent);
    this.light = new CaseLight(parent, low);
    parent.add(this.sign);
  }
  dispose(): void {
    for (const t of this.things) t.fly.dispose();
    this.star.dispose();
    this.light.dispose();
    this.sign.removeFromParent();
    this.sign.material.map?.dispose();
    this.sign.material.dispose();
    this.crate?.dispose();
  }
}

const at = new THREE.Vector3();
const right = new THREE.Vector3();

class Stage {
  readonly group = new THREE.Group();
  private readonly halves: Record<'a' | 'b', Half>;
  private readonly glory: ColourBurst; // behind the winner's things
  private readonly shine: CaseLight; // under the winner
  private readonly rubble: Crate[] = [];
  private readonly axis: THREE.Vector3;
  private readonly mid: THREE.Vector3;
  private yaw: number | null = null;
  private shown = 0; // rounds that have burst here
  private cased = -1; // the round whose cases have come
  private lastT = 0;
  private readonly look: RobotLook; // your own things as in the box at the end: the same pictures
  private arrived = false;
  private taken = false;
  private gone = 1; // 1: here, 0: away

  constructor(private readonly host: ShowHost, private readonly shapes: CrateShapes, private readonly puffs: Puffs, private seen: HubBattleSeen, private own: OwnShow | null) {
    host.scene.add(this.group);
    this.look = own ? host.look() : PLAIN;
    const ground = host.ground(seen);
    this.axis = ground ? v3(ground.b).sub(v3(ground.a)).setY(0).normalize() : new THREE.Vector3(-Math.sin(seen.yaw), 0, -Math.cos(seen.yaw));
    this.mid = v3(ground?.mid ?? seen.at);
    this.halves = { a: new Half(this.group, host.low), b: new Half(this.group, host.low) };
    this.glory = new ColourBurst(this.group);
    this.shine = new CaseLight(this.group, host.low);
    if (own) for (const r of own.drops) for (const s of ['a', 'b'] as const) { // drawn before they are wanted
      const slot = itemDef(r[s].look.d)?.slot;
      if (slot && slot !== 'nameColor') askPicture(specOf(slot, r[s].look, this.look), () => {});
    }
  }

  tell(seen: HubBattleSeen, own: OwnShow | null): void {
    this.seen = seen;
    this.own = own;
  }

  // `here`: it still goes on. False: this stage can be thrown away.
  update(dt: number, clock: number, here: boolean): boolean {
    this.gone = here ? 1 : Math.max(0, this.gone - dt / 0.45);
    if (this.gone === 0) return false;
    if (!here) for (const o of [this.glory, this.shine, this.halves.a.star, this.halves.b.star, this.halves.a.light, this.halves.b.light]) o.hide();
    const { seen, own, host } = this;
    const drops = own?.drops ?? seen.drops;
    const won = own?.won ?? seen.won;
    const beat = beatAt((own ?? seen).startAt, seen.rounds, own?.clock ?? clock);
    this.places();
    this.cases(beat);
    const ready = Math.min(beat.burst, drops.length);
    for (; this.shown < ready; this.shown++) this.burst(this.shown, drops[this.shown], beat);
    if (this.shown === seen.rounds ? beat.called : this.shown && beat.t < 0) this.lift();
    if (beat.t >= BEAT.keeps) this.lift();
    if (won && won !== 'both' && beat.takes && !this.taken) {
      this.take(won);
      this.sound('battleWon', beat.end - BEAT.takes);
    }
    if (won && won !== 'both' && beat.arrives && !this.arrived) {
      this.arrived = true;
      const { head } = won === 'a' ? this.halves.a : this.halves.b;
      this.glory.show(GOLD, 6);
      this.shine.show(GOLD, 6, 1);
      if (beat.end < BEAT.arrives + LATE && !host.calm()) {
        this.puffs.ring(head, 12, 1.1, 1.2);
        throwSparks(host.scene, at.copy(head).setY(head.y + 1.7), head.y, GOLD, 6, own ? 1 : LESS);
      }
    }
    this.draw(dt, host.calm());
    return true;
  }

  // The lock is on the side you look from when the first case comes.
  private locks(): number {
    const side = new THREE.Vector3().crossVectors(this.axis, UP);
    if (at.copy(this.host.camera.position).sub(this.mid).dot(side) < 0) side.negate();
    return Math.atan2(side.x, side.z);
  }
  // Where the heads and the cases are now.
  private places(): void {
    let half = 9;
    for (const [s, sign] of [['a', -1], ['b', 1]] as const) {
      const h = this.halves[s];
      const feet = this.host.feet(this.seen[s].id);
      const by = feet ? Math.hypot(feet.x - this.mid.x, feet.z - this.mid.z) : 9;
      if (feet && by < 4) {
        h.head.set(feet.x, feet.y, feet.z);
        half = Math.min(half, by);
      } else if (h.head.lengthSq() === 0) h.head.copy(this.mid).addScaledVector(this.axis, sign * 1.8);
    }
    const off = caseOff(half);
    this.halves.a.spot.copy(this.mid).addScaledVector(this.axis, -off);
    this.halves.b.spot.copy(this.mid).addScaledVector(this.axis, off);
  }

  private cases(beat: Beat): void {
    const { t, round } = beat;
    const last = this.lastT;
    this.lastT = t;
    if (this.cased !== round && t >= -BEAT.fall && t < 0) {
      this.cased = round;
      for (const s of ['a', 'b'] as const) {
        const h = this.halves[s];
        const crate = (h.crate = new Crate(this.group, this.seen.caseId, h.spot.clone(), this.shapes, { shadows: !this.host.low, scale: SIZE * Math.min(1, h.spot.distanceTo(this.mid) / CASE_OFF), yaw: (this.yaw ??= this.locks()) }));
        const sec = (BEAT.fall - BEAT.land) / 1000;
        if (t < -BEAT.fall + LATE) crate.drop(10 * sec * sec, () => { if (!this.host.calm()) this.puffs.ring(h.spot, 9, 0.9, 1); });
      }
    }
    if (last < t && last < -BEAT.land && t >= -BEAT.land) this.sound('crateDrop', t + BEAT.land);
    if (last < t) BEAT.rattles.forEach((ms, i) => { if (last < -ms && t >= -ms) {
      for (const h of Object.values(this.halves)) h.crate?.rattle(1 + i * 0.5);
      this.sound('crateRattle', t + ms);
    } });
    if (last < -BEAT.unlatch && t >= -BEAT.unlatch && t < 0) for (const h of Object.values(this.halves)) h.crate?.unlatch();
  }
  // Somebody else's battle, from where it is. (Show.tsx has your own.)
  private sound(name: CaseCue, late: number, tier = 0): void {
    if (!this.own && late < HEARD) this.host.sound(name, this.seen.at, tier);
  }

  private burst(n: number, drop: HubBattleSeen['drops'][number], beat: Beat): void {
    const fresh = n === beat.round && beat.t < BEAT.keeps && n === beat.burst - 1;
    if (fresh) {
      this.sound('crateShot', beat.t);
      this.sound('reveal', beat.t, Math.max(...[drop.a, drop.b].map((d) => (d.quality.includes('unusual') ? ANOMALOUS : TIER_META[d.tier].rank))));
    }
    this.lift();
    const best = drop.a.value === drop.b.value ? null : drop.a.value > drop.b.value ? 'a' : 'b';
    for (const s of ['a', 'b'] as const) {
      const h = this.halves[s];
      const fly = new Flyer(this.group, drop[s], this.seen[s].name, this.look);
      fly.mesh.material.depthTest = !this.own; // your own: no piece of a case in front of it
      const thing: Thing = { fly, drop: drop[s], over: !fresh };
      h.things.push(thing);
      if (h.crate && !h.crate.broken) {
        h.crate.burst(UP.clone().multiplyScalar(0.25), 0.9);
        this.rubble.push(h.crate);
        h.crate = null;
      }
      if (!fresh) continue;
      const { color, rank } = TIER_META[drop[s].tier];
      h.hero = thing;
      fly.put(at.copy(h.spot).setY(h.spot.y + 0.5));
      fly.go(0.4, 0.25);
      fly.grow();
      h.star.show(color, rank);
      // The better one of the two gives off more.
      const more = s === best ? 1.4 : best ? 0.7 : 1;
      h.light.show(color, rank, more);
      if (this.host.calm()) continue;
      this.puffs.ring(h.spot, 7, 0.6, 0.8);
      if (beat.t < LATE) throwSparks(this.host.scene, at.copy(h.spot).setY(h.spot.y + 0.5), h.spot.y, color, rank, more * (this.own ? 1 : LESS));
    }
  }
  // What floats over the cases goes over the heads.
  private lift(): void {
    for (const h of Object.values(this.halves)) {
      if (!h.hero) continue;
      h.hero.over = true;
      h.hero.fly.go(0.55, 0.3);
      h.hero = null;
      h.star.hide();
      h.light.hide();
    }
    for (const c of this.rubble) c.clear();
  }
  private take(won: 'a' | 'b'): void {
    this.taken = true;
    this.lift();
    const [to, from] = won === 'a' ? [this.halves.a, this.halves.b] : [this.halves.b, this.halves.a];
    from.things.splice(0).forEach((t, i) => {
      t.fly.go((BEAT.arrives - BEAT.takes) / 1000, 0.9, i * 0.13);
      to.things.push(t);
    });
  }

  private draw(dt: number, calm: boolean): void {
    const { camera } = this.host;
    const scale = smooth(this.gone);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    for (const h of Object.values(this.halves)) {
      h.crate?.update(dt);
      const over = h.things.filter((t) => t.over);
      h.things.forEach((t) => {
        const i = over.indexOf(t);
        if (i < 0) at.copy(h.spot).setY(h.spot.y + HERO.y + (calm ? 0 : Math.sin(performance.now() / 420) * 0.03));
        else at.copy(h.head).setY(h.head.y + PILE.y).addScaledVector(right, (i - (over.length - 1) / 2) * Math.min(PILE.wide, PILE.all / over.length));
        t.fly.update(dt, at, i < 0 ? HERO.size : PILE.size, camera, scale);
      });
      h.star.update(dt, at.copy(h.spot).setY(h.spot.y + HERO.y), camera);
      h.light.update(dt, h.spot, HERO.y, camera);
      this.write(h, dt, scale);
    }
    const best = (this.own?.won ?? this.seen.won) === 'b' ? this.halves.b : this.halves.a;
    this.glory.update(dt, at.copy(best.head).setY(best.head.y + PILE.y + 0.1), camera);
    this.shine.update(dt, best.head, PILE.y, camera);
    for (const c of [...this.rubble]) {
      c.update(dt);
      if (!c.gone) continue;
      c.dispose();
      this.rubble.splice(this.rubble.indexOf(c), 1);
    }
  }
  // The sum over their things. (The two themselves have it on the screen, larger.)
  private write(h: Half, dt: number, scale: number): void {
    const sum = h.things.reduce((a, t) => a + (t.over || this.shown === this.seen.rounds ? t.drop.value : 0), 0);
    if (sum !== h.sum) {
      h.sum = sum;
      const map = write(sum.toLocaleString('en-US'), '#fbf0dc', (h.sign.material.map as THREE.CanvasTexture | null) ?? undefined);
      if (!h.sign.material.map) {
        h.sign.material.map = map;
        h.sign.material.needsUpdate = true;
      }
      h.bump.x = 1.5;
    }
    h.sign.visible = !this.own && sum > 0;
    const s = 0.42 * h.bump.step(dt) * scale;
    h.sign.scale.set((s * 256) / 96, s, 1);
    h.sign.position.copy(h.head).setY(h.head.y + PILE.y + PILE.over);
    h.sign.quaternion.copy(this.host.camera.quaternion);
  }

  dispose(): void {
    for (const h of Object.values(this.halves)) h.dispose();
    for (const c of this.rubble) c.dispose();
    this.glory.dispose();
    this.shine.dispose();
    this.group.removeFromParent();
  }
}

export class BattleShows {
  private readonly stages = new Map<number, Stage>();
  private readonly shapes = new CrateShapes();
  private readonly puffs: Puffs;
  private own: OwnShow | null = null;
  // One of each, never seen: with the last one of a kind its shader would go, too.
  private readonly spare = new THREE.Group();
  private readonly kept: Half;

  constructor(private readonly host: ShowHost) {
    this.puffs = new Puffs(host.scene, '#c9b3ba');
    this.kept = new Half(this.spare, host.low);
    this.kept.sign.material.map = write('0', GOLD);
    this.kept.crate = new Crate(this.spare, 'hat', new THREE.Vector3(), this.shapes, { shadows: !host.low });
    host.warm(this.spare);
    host.warm(this.puffs.mesh);
  }

  // Once a frame, after everybody is where they are drawn. `time`: where your own one is.
  update(dt: number, clock: number, battles: ReadonlyMap<number, HubBattleSeen>, fight: Fight | null, time: number): void {
    const eye = this.host.camera.position;
    const seen = fight && battles.get(fight.battle);
    if (!fight) this.own = null;
    else if (seen && this.own?.fight !== fight) this.own = ownOf(fight, seen); // (it outlasts the one in the lot)
    if (this.own) this.own.clock = time;
    for (const b of battles.values()) {
      const mine = b === seen ? this.own : null;
      const stage = this.stages.get(b.id);
      if (stage) stage.tell(b, mine);
      else if (mine || (this.stages.size < (this.host.low ? 1 : MOST) && Math.hypot(eye.x - b.at.x, eye.y - b.at.y, eye.z - b.at.z) < FAR)) this.stages.set(b.id, new Stage(this.host, this.shapes, this.puffs, b, mine));
    }
    for (const [id, s] of this.stages) {
      if (s.update(dt, clock, battles.has(id) || id === this.own?.fight.battle)) continue;
      s.dispose();
      this.stages.delete(id);
    }
    this.puffs.update(dt);
  }

  dispose(): void {
    for (const s of this.stages.values()) s.dispose();
    this.stages.clear();
    this.puffs.dispose();
    this.kept.dispose();
    this.shapes.dispose();
  }
}
