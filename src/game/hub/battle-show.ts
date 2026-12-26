// The case battles in the lot, for everybody who is there: two cases fall between the two,
// rattle and burst at the same moment, and what could have been in them turns around each of
// the two, in step, slower and slower. One ring stops a moment before the other. What each
// has stopped on floats before its owner and then over their head, and at the end all of it
// flies to the winner. All of it follows from the server's clock (battle-beats.ts) and the
// number of the battle (battle-reel.ts). Fetched when the first one begins.
//
// The case, the reel and the star in the color of the tier are those of the case screen.
// With reduced effects nothing turns: each case bursts when its ring would have stopped.
import * as THREE from 'three';
import { kitFont } from '../../juice/kit-font';
import { sound } from '../../juice/sound';
import { clamp01, ease, Spring } from '../../juice/spring';
import { Puffs } from '../../juice/stage/puffs';
import { ColourBurst } from '../../screens/case/burst';
import { Crate, CrateShapes, CRATE_COLOR } from '../../screens/case/crate';
import type { Card } from '../../screens/case/deck';
import { Reel, Sheet, Sight, type ReelCard } from '../../screens/case/reel';
import type { RobotLook } from '../../screens/look';
import { askPicture } from '../../screens/pictures';
import { specOf } from '../../screens/plaza/spec';
import { nameColorById } from '../cosmetics';
import { instLook } from '../../economy/display';
import { parseLookKey } from '../../economy/look';
import type { Fight } from './battle-talk';
import { itemDef } from '../items/catalog';
import { TIER_META, type ItemSlot, type Look } from '../items/types';
import type { CaseCue } from '../sfx/case-at';
import type { Vec3 } from '../types';
import { BEAT, beatAt, knownAt, type Beat } from './battle-beats';
import { CaseLight, throwSparks } from './battle-burst';
import { DECK, deckOf, reelsOf, RESTS, type Side } from './battle-reel';
import { CASE_OFF, caseOff, type Ground } from './battle-stand';
import type { HubBattleSeen, HubDrop, HubSeenDrop } from './protocol';

export type ShowHost = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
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
// The ring around somebody. Seen from where you are, the card at its mark is right over their
// head: `y`, m over the feet, is where that is at their own distance.
const RING = { y: 2.17, low: 1.7, high: 2.25, radius: 1.35, room: 0.72, count: 12 };
const HERO = { y: 2.16, size: 0.86, out: 1.25 }; // the thing, that much of the radius before them: out of its card, towards you
const CALM = { rattle: 1_600, unlatch: 1_440 }; // ms before a round is known, with reduced effects
const TURNS = 6; // per second: how the rings turn with you when you walk around
const LIGHT = '#fff3d6'; // from the pieces of the case up to the mark
const PILE = { y: 2.72, size: 0.38, wide: 0.42, all: 2.3, over: 0.42 }; // over the head: one row, closer together when there are more
const LONG = 1.45;
const HEARD = 400; // ms: later than this a sound says nothing any more
const ANOMALOUS = 7; // its own sound
const LATE = 300; // ms: somebody who comes in the middle sees it as it stands by now
const PLAIN: RobotLook = { color: '#a4dd2b', items: {} };
const UP = new THREE.Vector3(0, 1, 0);
export const GOLD = '#ffc71f';

const SIDES = ['a', 'b'] as const;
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

// A picture as a texture; `got` gets it once. Call the result when it is not wanted any more.
function askTexture(slot: ItemSlot, look: Look, on: RobotLook, got: (t: THREE.Texture) => void): () => void {
  let gone = false;
  const drop = askPicture(specOf(slot, look, on), ({ src }) => {
    const img = new Image();
    img.src = src;
    void img.decode().then(() => {
      if (gone) return;
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.userData.wide = img.width / img.height;
      t.needsUpdate = true;
      got(t);
    }, () => {});
  });
  return () => { gone = true; drop(); };
}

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

  // `there`: its picture has come.
  constructor(parent: THREE.Object3D, drop: HubSeenDrop, name: string, on: RobotLook, private readonly there?: (map: THREE.Texture) => void) {
    parent.add(this.mesh);
    const slot = itemDef(drop.look.d)?.slot;
    if (slot === 'nameColor' || !slot) {
      this.show(write(slot ? name : '?', slot ? nameColorById(drop.look.d).color : '#fbf0dc'), 256 / 96);
      this.forget = () => {};
      return;
    }
    this.forget = askTexture(slot, drop.look, on, (t) => this.show(t, t.userData.wide as number));
  }
  private show(map: THREE.Texture, aspect: number): void {
    this.mesh.material.map = map;
    this.mesh.material.needsUpdate = true;
    this.aspect = map.userData.wide = aspect;
    this.there?.(map);
  }
  // `high`: m, its picture there. Without: it grows on its way.
  put(at: THREE.Vector3, high = 0): void {
    this.mesh.position.copy(at);
    this.size = high / Math.min(1, this.wide / this.aspect);
    if (high) this.pop.x = 1;
  }
  // Long things (guns) are longer than others are wide, or nothing is left of them.
  private get wide(): number {
    return Math.min(LONG, Math.max(1, Math.sqrt(this.aspect)));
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
    const { wide } = this;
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

// n: of which round; out: it has left its card; over: it is over a head, not before one
type Thing = { fly: Flyer; drop: HubSeenDrop; n: number; out: boolean; over: boolean };

class Half {
  readonly things: Thing[] = [];
  readonly star: ColourBurst;
  readonly light: CaseLight;
  readonly sign = board(8);
  readonly head = new THREE.Vector3();
  readonly spot = new THREE.Vector3(); // of the case, on the floor
  readonly reel: Reel;
  readonly sight: Sight;
  readonly from = new THREE.Vector3(); // where the cards come from: its case
  crate: Crate | null = null;
  hero: Thing | null = null;
  spins = -1; // the round whose ring is on, or was last
  stopped = false; // … it stands
  was = 0; // where it stood in the last picture, in cards
  sum = -1;
  bump = new Spring(1, 4, 0.4);
  constructor(parent: THREE.Object3D, low: boolean, sheet: Sheet) {
    this.star = new ColourBurst(parent);
    this.light = new CaseLight(parent, low);
    this.reel = new Reel(parent, { at: this.head, sheet, radius: RING.radius, count: RING.count, low });
    this.sight = new Sight(parent);
    parent.add(this.sign);
  }
  dispose(): void {
    for (const t of this.things) t.fly.dispose();
    this.star.dispose();
    this.light.dispose();
    this.reel.dispose();
    this.sight.dispose();
    this.sign.removeFromParent();
    this.sign.material.map?.dispose();
    this.sign.material.dispose();
    this.crate?.dispose();
  }
}

const at = new THREE.Vector3();
const mark = new THREE.Vector3();
const right = new THREE.Vector3();

class Stage {
  readonly group = new THREE.Group();
  private readonly halves: Record<Side, Half>;
  private readonly glory: ColourBurst; // behind the winner's things
  private readonly shine: CaseLight; // under the winner
  private readonly rubble: Crate[] = [];
  private readonly axis: THREE.Vector3;
  private readonly mid: THREE.Vector3;
  private readonly sheet: Sheet; // the pictures of the deck, and after them the two of the round
  private readonly deck: ReelCard[];
  private readonly forget: (() => void)[] = [];
  private yaw: number | null = null;
  private cased = -1; // the round whose cases have come
  private lastT = 0;
  private known = 0; // rounds that were known in the last picture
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
    this.sheet = new Sheet(host.renderer, 4, host.low ? 128 : 192, host.low);
    this.halves = { a: new Half(this.group, host.low, this.sheet), b: new Half(this.group, host.low, this.sheet) };
    this.glory = new ColourBurst(this.group);
    this.shine = new CaseLight(this.group, host.low);
    for (const h of Object.values(this.halves)) h.reel.paint(CRATE_COLOR[seen.caseId].body);
    // All of it is drawn before it is wanted: what is on the cards, and your own things.
    this.deck = host.calm() ? [] : deckOf(seen.id, seen.caseId).map((c, i) => this.card(c, i));
    if (own) for (const r of own.drops) for (const s of SIDES) {
      const slot = itemDef(r[s].look.d)?.slot;
      if (slot && slot !== 'nameColor') askPicture(specOf(slot, r[s].look, this.look), () => {});
    }
  }
  // A card of the deck. Its picture goes onto the sheet as soon as it has come.
  private card({ key, def, tier }: Card, i: number): ReelCard {
    const put = (tex: THREE.Texture) => {
      this.sheet.put([[i, { key, tier, tex }]]);
      tex.dispose();
    };
    if (def.slot === 'nameColor') {
      const t = write('Name', nameColorById(def.id).color);
      t.userData.wide = 256 / 96;
      put(t);
    } else this.forget.push(askTexture(def.slot, parseLookKey(key), PLAIN, put));
    return { key, tier, tex: null };
  }

  tell(seen: HubBattleSeen, own: OwnShow | null): void {
    this.seen = seen;
    this.own = own;
  }

  // `here`: it still goes on. False: this stage can be thrown away.
  update(dt: number, clock: number, here: boolean): boolean {
    this.gone = here ? 1 : Math.max(0, this.gone - dt / 0.45);
    if (this.gone === 0) return false;
    if (!here) for (const o of [this.glory, this.shine, ...Object.values(this.halves).flatMap((h) => [h.star, h.light, h.sight, h.reel])]) o.hide();
    const { seen, own, host } = this;
    const drops = own?.drops ?? seen.drops;
    const won = own?.won ?? seen.won;
    const { startAt } = own ?? seen;
    const now = own?.clock ?? clock;
    const beat = beatAt(startAt, seen.rounds, now);
    this.places(dt);
    this.cases(beat.falls, now - knownAt(startAt, Math.max(0, beat.falls)));
    for (const s of SIDES) {
      const h = this.halves[s];
      this.expect(h, s, drops, beat);
      if (here && beat.falls >= 0) this.turn(h, s, beat.falls, now - knownAt(startAt, beat.falls), dt);
      for (const t of h.things) if (!t.out && now - knownAt(startAt, t.n) >= reelsOf(seen.id, t.n)[s].out) this.out(h, s, t, t.n === beat.round, now - knownAt(startAt, t.n));
      if (h.hero && (h.hero.n < beat.round || beat.called)) this.lift(h);
    }
    if (beat.known > this.known) {
      this.known = beat.known;
      if (beat.round === this.known - 1 && drops.length >= this.known) this.compare(drops[beat.round]);
    }
    if (won && won !== 'both' && beat.takes && !this.taken) {
      this.take(won);
      if (!own) this.sound('battleWon', beat.end - BEAT.takes);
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
  // Where the heads, the cases and the rings are now.
  private places(dt: number): void {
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
    const eye = this.host.camera.position;
    for (const { head, reel, spins } of Object.values(this.halves)) {
      // The mark is always before you: whoever watches sees what is at it.
      const [x, z] = [eye.x - head.x, eye.z - head.z];
      const yaw = Math.atan2(x, z);
      const turn = yaw - reel.yaw - Math.round((yaw - reel.yaw) / (Math.PI * 2)) * Math.PI * 2;
      reel.yaw += turn * (spins < 0 ? 1 : 1 - Math.exp(-TURNS * dt));
      const radius = Math.min(RING.radius, Math.max(0.8, half * RING.room));
      if (Math.abs(radius - reel.radius) > 0.01) reel.resize(radius);
      const far = Math.max(radius + 1, Math.hypot(x, z));
      const y = eye.y + ((head.y + RING.y - eye.y) * (far - radius)) / far;
      reel.at.copy(head).setY(Math.max(head.y + RING.low, Math.min(head.y + RING.high, y)));
    }
  }

  // The cases of round `n`, `t` ms after it is known (less than 0: before).
  private cases(n: number, t: number): void {
    if (n < 0) return;
    const { host } = this;
    if (this.cased !== n && t < 0) {
      this.cased = n;
      this.lastT = t < -BEAT.fall + LATE ? -BEAT.fall : t;
      for (const h of Object.values(this.halves)) {
        h.crate = new Crate(this.group, this.seen.caseId, h.spot.clone(), this.shapes, { shadows: !host.low, scale: SIZE * Math.min(1, h.spot.distanceTo(this.mid) / CASE_OFF), yaw: (this.yaw ??= this.locks()) });
        const sec = (BEAT.fall - BEAT.land) / 1000;
        if (t < -BEAT.fall + LATE) h.crate.drop(10 * sec * sec, () => { if (!host.calm()) this.puffs.ring(h.spot, 9, 0.9, 1); });
      }
    }
    const past = (ms: number) => this.lastT < -ms && t >= -ms; // that moment is now
    if (past(BEAT.land)) this.sound('crateDrop', t + BEAT.land);
    // Nothing turns: then they stand a while, and rattle just before the first one bursts.
    const [rattle, unlatch] = host.calm() ? [CALM.rattle, CALM.unlatch] : [BEAT.rattle, BEAT.unlatch];
    if (past(rattle)) {
      for (const h of Object.values(this.halves)) h.crate?.rattle(1.4);
      this.sound('crateRattle', t + rattle);
    }
    if (past(unlatch)) for (const h of Object.values(this.halves)) h.crate?.unlatch();
    if (past(BEAT.spins) && !host.calm()) this.sound('crateShot', t + BEAT.spins);
    if (past(180)) for (const c of this.rubble) c.clear();
    this.lastT = Math.max(this.lastT, t);
  }
  // Your own is heard as on the case screen, somebody else's from where it is.
  private sound(name: CaseCue, late: number, detail = 0): void {
    if (late >= HEARD) return;
    if (!this.own) this.host.sound(name, this.seen.at, detail);
    else if (name !== 'battleWon') sound(name, detail);
  }
  private burst(h: Half): void {
    if (!h.crate) return;
    h.crate.centre(h.from);
    if (!h.crate.broken) h.crate.burst(UP.clone().multiplyScalar(0.25), 0.9);
    this.rubble.push(h.crate);
    h.crate = null;
    if (!this.host.calm()) this.puffs.ring(h.spot, 7, 0.6, 0.8);
  }

  // The things of the rounds that are told, before their ring needs them: their picture goes
  // onto a card first.
  private expect(h: Half, s: Side, drops: HubBattleSeen['drops'], beat: Beat): void {
    for (let n = h.things.length ? h.things[h.things.length - 1].n + 1 : 0; !this.taken && n < drops.length && n <= Math.max(beat.falls, beat.known - 1); n++) {
      const drop = drops[n][s];
      const cell = DECK + SIDES.indexOf(s);
      const key = drop.look.d;
      const fly = new Flyer(this.group, drop, this.seen[s].name, this.look, (tex) => {
        if (n === this.cased) this.sheet.put([[cell, { key, tier: drop.tier, tex }]]);
      });
      fly.mesh.material.depthTest = !this.own; // your own: no piece of a case in front of it
      h.things.push({ fly, drop, n, out: false, over: false });
      if (n === h.spins) h.reel.tell(0, { key, tier: drop.tier, tex: null });
    }
  }

  // The ring of round `n`, `t` ms after that is known.
  private turn(h: Half, s: Side, n: number, t: number, dt: number): void {
    const { spin, from, out } = reelsOf(this.seen.id, n)[s];
    const sec = (t + BEAT.spins) / 1000;
    if (h.spins !== n) {
      h.reel.hide();
      if (sec < 0 || t >= out) return;
      if (this.host.calm() || !this.deck.length) return;
      h.spins = n;
      h.stopped = false;
      this.burst(h);
      const mine = h.things.find((x) => x.n === n);
      h.reel.hand(this.deck, [{ at: 0, cell: DECK + SIDES.indexOf(s), card: mine ? { key: mine.drop.look.d, tier: mine.drop.tier, tex: null } : null }], from);
      h.reel.begin(spin.land);
      h.was = spin.at(sec);
      h.sight.show(LIGHT);
    }
    if (t > out + 900) return h.reel.hide();
    if (sec < spin.stop) {
      const p = spin.at(sec);
      const went = p - h.was;
      h.reel.turn(sec, dt, p, went, h.from, ease.inOut(clamp01((sec - spin.slow) / 0.5)));
      // They go in step: one is heard, until every card counts.
      const speed = dt > 0 ? Math.abs(went) / dt : 0;
      if (Math.round(p) !== Math.round(h.was) && (s === 'a' || speed < 5)) this.sound('reelTick', 0, 1 - Math.min(1, speed / 15) ** 0.55);
      h.was = p;
      return;
    }
    if (!h.stopped) {
      h.stopped = true;
      h.reel.blow(spin.at(spin.stop), 0.5);
      h.sight.hide();
      this.sound('reelLand', (sec - spin.stop) * 1000);
    }
    h.reel.after(dt, dt);
  }

  // What was in it. `fresh`: somebody may be looking right now; `t`: ms since the round is known.
  private out(h: Half, s: Side, thing: Thing, fresh: boolean, t: number): void {
    thing.out = true;
    thing.over = !fresh;
    this.burst(h);
    if (!fresh) return;
    const { color, rank } = TIER_META[thing.drop.tier];
    const late = t - reelsOf(this.seen.id, thing.n)[s].out;
    this.sound('reveal', late, thing.drop.quality.includes('unusual') ? ANOMALOUS : rank);
    if (h.hero) this.lift(h);
    h.hero = thing;
    if (h.spins === thing.n && late < LATE) {
      thing.fly.put(h.reel.mark(at), h.reel.pictureHeight(thing.fly.mesh.material.map));
      thing.fly.go(0.32, 0.08);
      h.reel.release();
    } else {
      thing.fly.put(at.copy(h.spot).setY(h.spot.y + 0.5));
      thing.fly.go(0.4, 0.25);
      thing.fly.grow();
      if (this.host.calm()) this.sound('crateShot', late);
    }
    h.star.show(color, rank);
    h.light.show(color, rank, 1);
    if (this.host.calm() || late >= LATE) return;
    throwSparks(this.host.scene, this.before(h, at), h.head.y, color, rank, this.own ? 1 : LESS);
  }
  // Both are known: the better one of the two gives off more from now on.
  private compare({ a, b }: HubBattleSeen['drops'][number]): void {
    if (a.value === b.value) return;
    for (const s of SIDES) {
      const drop = s === 'a' ? a : b;
      const { color, rank } = TIER_META[drop.tier];
      if (this.halves[s].hero) this.halves[s].light.show(color, rank, drop.value === Math.max(a.value, b.value) ? 1.4 : 0.7);
    }
  }
  // Where a thing floats before its owner.
  private before({ head, reel }: Half, out: THREE.Vector3): THREE.Vector3 {
    const far = reel.radius * HERO.out;
    const eye = this.host.camera.position;
    const k = far / Math.max(far + 1, Math.hypot(eye.x - head.x, eye.z - head.z));
    return out.set(head.x + Math.sin(reel.yaw) * far, head.y + HERO.y + (eye.y - head.y - HERO.y) * k, head.z + Math.cos(reel.yaw) * far);
  }
  // From there over the head.
  private lift(h: Half): void {
    if (!h.hero) return;
    h.hero.over = true;
    h.hero.fly.go(0.55, 0.3);
    h.hero = null;
    h.star.hide();
    h.light.hide();
  }
  private take(won: 'a' | 'b'): void {
    this.taken = true;
    for (const h of Object.values(this.halves)) this.lift(h);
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
      h.sight.update(dt, h.from, h.reel.mark(mark), h.reel.size, camera);
      const over = h.things.filter((t) => t.over);
      h.things.forEach((t) => {
        if (!t.out) return;
        const i = over.indexOf(t);
        if (i < 0) this.before(h, at).y += calm ? 0 : Math.sin(performance.now() / 420) * 0.03;
        else at.copy(h.head).setY(h.head.y + PILE.y).addScaledVector(right, (i - (over.length - 1) / 2) * Math.min(PILE.wide, PILE.all / over.length));
        t.fly.update(dt, at, i < 0 ? HERO.size : PILE.size, camera, scale);
      });
      h.star.update(dt, h.hero ? h.hero.fly.mesh.position : this.before(h, at), camera);
      h.light.update(dt, h.head, HERO.y, camera);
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
    const sum = h.things.reduce((a, t) => a + (t.over || (t.out && this.known === this.seen.rounds) ? t.drop.value : 0), 0);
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
    for (const f of this.forget) f();
    for (const h of Object.values(this.halves)) h.dispose();
    this.sheet.dispose();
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
  private readonly blank: Sheet;

  constructor(private readonly host: ShowHost) {
    this.puffs = new Puffs(host.scene, '#c9b3ba');
    this.blank = new Sheet(host.renderer, 1, 8, true);
    this.kept = new Half(this.spare, host.low, this.blank);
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
    this.blank.dispose();
    this.shapes.dispose();
  }
}
