// Opening a case, on the street, with your robot beside it. Your robot shoots it
// with its own beam; things that could have been in it hang in the air; all of
// them fall except the one you got. Light in the colour of its rarity, then it
// goes onto your robot, and the robot does something about it.
//
// The result is known before this starts and nothing here hints at a better one:
// what hangs in the air is drawn from the published odds before the case is
// opened (deck.ts), all of it at one size, in any order, and it all falls at once.
import * as THREE from 'three';
import { emit, landAll } from '../../juice/canvas';
import { level } from '../../juice/level';
import { run, type Stop } from '../../juice/loop';
import { hushed, sound } from '../../juice/sound';
import { clamp01, ease, lerp, Spring } from '../../juice/spring';
import { Actor, type ActorLook } from '../../juice/stage/actor';
import { Confetti } from '../../juice/stage/confetti';
import { Puffs } from '../../juice/stage/puffs';
import { Bag, Mood, Rig, StageFx, warmInPieces, type Shot, type StageHost } from '../../juice/stage/street';
import { Timeline } from '../../juice/timeline';
import { TIER_META, type CaseId, type ItemSlot, type Look, type Tier } from '../../game/items/types';
import { WornGearCtor, wearLook, type GearLike } from '../../economy/gear';
import { Character, skinColorFor } from '../../game/character/character';
import { attachRailgun, disposeRailgun, type AttachedRailgun } from '../../game/character/gun';
import { railgunFinishById } from '../../game/cosmetics';
import { pause } from '../../game/warm';
import { ColourBurst } from './burst';
import { CardMesh, Pictures } from './cards';
import { Crate, CrateShapes } from './crate';
import { BIG, paceOf, type Card } from './deck';

export type Got = { card: Card; look: Look; slot: ItemSlot; repeat?: number | null; odd?: boolean }; // odd = Anomalous, which has its own sound
export type Moments = {
  landed?: (tier: Tier) => void; // the light: colour, before any word
  named?: () => void; // the words may come
  worn?: () => void; // it is on the robot
  coins?: (from: { x: number; y: number }) => void; // a repeat became coins
};
export type Opening = { skip: () => void; done: Promise<void> };

// With something new on: a little to the side. Head-on the barrel hides the hand under it.
const SHOWS = Math.PI - 0.45;
const ROBOT = new THREE.Vector3(1.05, 0, 16.9);
const AT = new THREE.Vector3(2.85, 0, 17.6); // the case
const MID = 1.05; // x of the shelf
const HERO = new THREE.Vector3(2.2, 1.45, 18.2);
const LOW = 0.56; // a wide picture on the shelf: no wider than its place
const FILMS: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['intro', 'parting']); // nothing to put on: a picture that moves
const BESIDE = new THREE.Vector3(2.5, 1.38, 17.8); // where a picture stays

// Upright, robot and case stand in the middle and there is nothing at the sides.
const WAIT: Shot = { pos: [1.4, 1.35, 22.4], look: [1.55, 1.12, 17], fov: 34, tall: { pos: [2.1, 1.5, 22.7], look: [2.02, 0.98, 17], fov: 34 } };
const SHOT: Shot = { pos: [1.4, 1.42, 22.1], look: [1.55, 1.3, 17], fov: 34, tall: { pos: [2.05, 1.5, 22.5], look: [2, 1.12, 17], fov: 34 } };
const CLOSE: Shot = { pos: [1.4, 1.46, 22.1], look: [1.4, 1.16, 17], fov: 33, tall: { pos: [1.62, 1.46, 21.8], look: [1.62, 1, 17], fov: 30 } };
const BIGGEST: Shot = { pos: [1.5, 1.42, 21.8], look: [1.55, 1.3, 17], fov: 32, tall: { pos: [1.7, 1.42, 21.6], look: [1.7, 1.06, 17], fov: 30 } };
const DONE: Shot = { pos: [0.5, 1.35, 21.3], look: [0.5, 1.16, 17], fov: 33, tall: { pos: [1.05, 1.35, 21.6], look: [1.05, 0.9, 17], fov: 25 } };
const SHELF: Shot = { pos: [1.05, 1.62, 23.5], look: [1.05, 0.98, 17.5], fov: 33, tall: { pos: [1.05, 1.75, 25.4], look: [1.05, 0.8, 17.5], fov: 33 } };

// How much the street gives way to the light.
const DARK: Record<Tier, number> = { common: 0.12, uncommon: 0.24, rare: 0.45, epic: 0.62, legendary: 0.9, relic: 1, unobtainable: 1 };

export class CaseStage {
  readonly me: Actor;
  readonly pics: Pictures;
  private readonly fx: StageFx;
  private readonly rig: Rig;
  private readonly mood: Mood;
  private readonly puffs: Puffs;
  private readonly paper: Confetti;
  private readonly hero: CardMesh;
  private readonly burst: ColourBurst;
  private readonly heroBase = { size: 1, roll: 0 };
  private readonly flyers: CardMesh[] = [];
  private readonly crates = new Set<Crate>();
  private crate: Crate | null = null;
  private readonly shapes = new CrateShapes();
  private stop: Stop = () => {};
  private gone = false;
  private readonly rate = new Spring(1, 7, 0.98); // the world's clock: 1 = normal
  private readonly own: ActorLook['looks'];
  private t = 0;
  private nextRattle = 1.2;
  private busy = false;
  private frame: ((dt: number, world: number) => void) | null = null;
  private last: { slot: ItemSlot } | null = null;
  readonly cam: THREE.PerspectiveCamera;

  constructor(
    private readonly host: StageHost,
    me: ActorLook,
  ) {
    this.cam = host.camera;
    this.fx = new StageFx(host);
    this.rig = new Rig(host.camera, WAIT);
    this.mood = new Mood(host.scene, ROBOT, { keyPower: 5 });
    this.puffs = new Puffs(host.scene, '#c9b3ba');
    this.paper = new Confetti(host.scene, host.low ? 50 : 170, 0.02);
    this.pics = new Pictures(host.renderer, me.name, host.scene.environment, host.low, me.color ?? skinColorFor(me.name));
    this.own = { ...me.looks };
    this.me = new Actor(host.scene, this.fx, { ...me, gun: true, pos: [ROBOT.x, 0, ROBOT.z], yaw: Math.PI, shadows: !host.low });
    this.hero = new CardMesh(host.scene);
    this.hero.mesh.renderOrder = 6;
    this.burst = new ColourBurst(host.scene);
    for (let i = 0; i < 14; i++) this.flyers.push(new CardMesh(host.scene));
  }

  // Nothing moves and nothing is drawn until the first frame can be drawn
  // without waiting for the graphics driver.
  async begin(): Promise<boolean> {
    const here = () => !this.gone;
    await Promise.race([this.me.ready, pause(500)]); // its own body, if it is quick
    await warmInPieces((o) => this.host.warm(o), this.host.scene, here);
    if (here()) this.stop = run((dt) => this.step(dt));
    return here();
  }

  // Shaders are built before they are needed, off the main thread where the
  // machine can: nothing about an opening is seen for the first time in it.
  // `spare` is a case nobody sees; it keeps the crate's shaders alive between two.
  private spare: Crate | null = null;
  warmed = false;
  async warm(deck: readonly Card[]): Promise<void> {
    this.warmed = true;
    if (!this.spare) {
      this.spare = new Crate(this.host.scene, 'hat', AT, this.shapes, { shadows: !this.host.low });
      this.spare.hide();
    }
    const c = deck.find((d) => this.pics.has(d.key));
    if (c) {
      this.hero.show(c.key, this.pics.get(c.key));
      this.hero.hide();
    }
    // Only what is ours, never the whole street: something thrown away while
    // its shader is still being built makes three stumble.
    const ours = [this.spare.root, this.hero.mesh, this.burst.group, this.puffs.mesh, this.paper.mesh, this.mood.sheet, this.me.gun];
    await Promise.all([this.fx.warm(), this.host.warm(new Bag(ours))]);
  }

  // The same for the thing itself, as the robot will wear it.
  private double: { ch: Character; gear: GearLike; gun: AttachedRailgun | null; slot: ItemSlot | null } | null = null;
  private dressing: Promise<void> = Promise.resolve();
  warmItem(slot: ItemSlot, look: Look): Promise<void> {
    // One after another, for the same reason.
    return (this.dressing = this.dressing.then(() => this.dress(slot, look)).catch(() => undefined));
  }
  private async dress(slot: ItemSlot, look: Look): Promise<void> {
    const gear = slot === 'hat' || slot === 'face' || slot === 'back';
    if (!WornGearCtor || !(gear || slot === 'finish')) return;
    if (!this.double) {
      const ch = new Character({ colorHex: this.me.skin, castShadow: !this.host.low });
      this.double = { ch, gear: new WornGearCtor(ch, { close: true }), gun: null, slot: null };
    }
    const d = this.double;
    if (d.slot && d.slot !== slot && d.slot !== 'finish') wearLook(d.gear, d.slot as 'hat', null);
    if (gear) wearLook(d.gear, slot, look);
    else {
      disposeRailgun(d.gun);
      d.gun = attachRailgun(d.ch, railgunFinishById(look.d).data);
    }
    d.slot = slot;
    await this.host.warm(d.ch.root);
  }

  // ── The case ─────────────────────────────────────────────────────────────
  // A new one falls in beside the robot, which looks at it.
  bring(id: CaseId, o: { now?: boolean } = {}): Promise<void> {
    this.tidy();
    const c = new Crate(this.host.scene, id, AT, this.shapes, { shadows: !this.host.low, scale: 1.12, yaw: -0.32 });
    this.crates.add(c);
    this.crate = c;
    this.nextRattle = this.t + 1.6;
    this.rig.to(WAIT, { hz: 0.7 });
    this.mood.dim(0);
    this.mood.light('#ffffff', 0);
    this.me.face(Math.PI - 0.55);
    this.me.watch(c.centre());
    if (o.now || level() === 'off') return Promise.resolve();
    return new Promise((done) => {
      c.drop(3.4, () => {
        sound('crateDrop');
        this.puffs.ring(AT, 16, 1.4, 1.1);
        this.me.hit(0.5);
        this.rig.nudge(0.25);
        done();
      });
    });
  }

  // Waiting for the server: it knocks.
  knock(): void {
    this.crate?.rattle(1.5);
    sound('crateRattle');
  }

  private tidy(): void {
    for (const c of this.crates) c.clear();
    this.crate = null;
    this.hero.hide();
    this.burst.hide();
    for (const f of this.flyers) f.hide();
    this.frame = null;
    this.rate.snap(1);
    this.me.emote(null);
    this.me.watch(null);
    this.me.setPitch(-0.22);
    if (this.last) {
      // Not equipped: the robot goes back to what is really on it.
      this.me.wear(this.last.slot, this.own?.[this.last.slot] ?? null);
      this.last = null;
    }
  }

  // It was equipped: from now on this is what the robot wears.
  keep(slot: ItemSlot, look: Look): void {
    if (this.own) this.own[slot] = look;
    this.last = null;
  }

  // ── Opening ──────────────────────────────────────────────────────────────
  open(got: Got, deck: readonly Card[], o: { fast?: boolean } & Moments = {}): Opening {
    const tl = new Timeline();
    this.busy = true;
    const crate = this.crate;
    const t = this.shot(tl, crate, got, deck, !!o.fast);
    this.ending(tl, t, got, o);
    tl.play();
    const skip = () => {
      if (tl.finished) return;
      tl.skip();
      this.rate.snap(1);
      landAll();
    };
    if (level() === 'off') skip();
    void tl.done.then(() => (this.busy = false));
    return { skip, done: tl.done };
  }

  // Returns when the item is on its own.
  private shot(tl: Timeline, crate: Crate | null, got: Got, deck: readonly Card[], fast: boolean): number {
    const p = paceOf(got.card.tier, fast);
    const mid = crate?.centre() ?? AT.clone().setY(0.5);
    const n = fast ? 8 : this.flyers.length;
    const mine = Math.floor(Math.random() * n); // which one of them it is
    // Where each goes: spread over the half circle above the case, all the same.
    // Upright: narrower and higher, over robot and case.
    const [wide, high, mid0] = this.cam.aspect < 1 ? [0.7, 1.45, -0.75] : [1.5, 0.92, -0.5];
    const away = Array.from({ length: n }, (_, i) => {
      const a = Math.PI * (0.06 + 0.88 * ((i + 0.5) / n)) + (Math.random() - 0.5) * 0.16;
      const r = (0.85 + (i % 3) * 0.42 + Math.random() * 0.16) * 1.05;
      return { x: -Math.cos(a) * r * wide + mid0, y: 0.25 + Math.sin(a) * r * high, z: 0.5 + ((i * 7) % 5) * 0.22, roll: (Math.random() - 0.5) * 1.1, spin: (Math.random() - 0.5) * 1.3 };
    });
    const card = (i: number): Card => (i === mine ? got.card : deck[i % deck.length]);
    const pull = fast ? 0.1 : 0.42;

    tl.at(0, () => {
      this.me.faceAt(mid);
      this.me.watch(mid);
      this.me.setPitch(-0.3);
      if (!fast) {
        crate?.rattle(1.6); // it knows
        sound('crateRattle');
      }
    });
    if (!fast) tl.at(pull - 0.14, () => crate?.unlatch());
    tl.at(pull, () => {
      const dir = mid.clone().sub(this.me.muzzle()).setY(0).normalize();
      this.me.shoot(mid, { past: 7 });
      crate?.burst(dir, 1);
      const s = this.host.scene as THREE.Scene;
      this.fx.fx.spawnHitFlash(s, mid);
      this.puffs.ring(AT, 14, 1.2, 1.2);
      this.rig.nudge(0.7);
      this.sparks(mid, 26, ['#fff3d6', '#ffc71f', '#ffffff'], 1.3);
      for (let i = 0; i < n; i++) {
        const c = card(i);
        this.flyers[i].show(c.key, this.pics.get(c.key));
      }
      this.rate.hz = 9;
      this.rate.to = fast ? 0.5 : 0.1;
      this.rig.to(SHOT, { hz: 0.22 });
      this.mood.dim(0.35);
    });
    // Out fast, then they hang there and turn.
    const free = pull + 0.1 + p.slow;
    let fall = 0;
    let vy = 0;
    const draw = (dt: number, world: number) => {
      const since = tl.time - pull;
      const out = 1 - Math.exp(-7.5 * Math.max(0, since));
      if (tl.time >= free) {
        vy += 11 * world;
        fall += vy * world;
      }
      for (let i = 0; i < n; i++) {
        const f = this.flyers[i];
        const w = away[i];
        if (i === mine && tl.time >= free) continue;
        const y = mid.y + w.y * out - since * 0.05 - fall * (1 + (i % 4) * 0.12);
        f.mesh.position.set(mid.x + w.x * out - since * 0.03 * Math.sign(w.x), y, mid.z + w.z * out);
        f.roll = w.roll * out + w.spin * (since * 0.35 + fall);
        f.size = 0.62;
        const k = clamp01(since * 9) * clamp01((y - 0.05) * 3);
        if (k <= 0.01 && since > 0.2) f.hide();
        f.face(this.cam, k);
      }
      void dt;
    };
    tl.at(pull, () => (this.frame = draw));
    const mineAt = new THREE.Vector3();
    tl.at(free, () => {
      this.rate.hz = 5;
      this.rate.to = 1;
      const f = this.flyers[mine];
      const w = away[mine];
      if (!f.mesh.visible) f.mesh.position.set(mid.x + w.x, mid.y + w.y, mid.z + w.z);
      mineAt.copy(f.mesh.position);
      this.heroBase.roll = f.roll;
      f.hide();
      this.place(got.card, mineAt, 0.62);
      this.me.watch(() => this.hero.mesh.position);
      this.me.face(Math.PI - 0.1);
      this.me.setPitch(-0.22);
    });
    tl.at(free + 0.75, () => {
      this.frame = null;
      for (const f of this.flyers) f.hide();
      crate?.clear();
    });
    this.lift(tl, free, mineAt, 0.62);
    return free;
  }

  private place(card: Card, at: THREE.Vector3, size: number): void {
    this.hero.show(card.key, this.pics.get(card.key));
    this.hero.mesh.position.copy(at);
    this.heroBase.size = size;
  }

  // From where it was to the light, a little bigger.
  private lift(tl: Timeline, t: number, from: THREE.Vector3, size: number): void {
    tl.tween(t, 0.42, (k) => {
      this.hero.mesh.position.lerpVectors(from, HERO, k);
      this.hero.mesh.position.y += Math.sin(k * Math.PI) * 0.18;
      this.heroBase.size = lerp(size, 1.05, k);
      this.heroBase.roll *= 1 - k;
    }, ease.out3);
  }

  // ── The ending ───────────────────────────────────────────────────────────
  private ending(tl: Timeline, t: number, got: Got, o: Moments & { fast?: boolean }): void {
    const { tier } = got.card;
    const color = TIER_META[tier].color;
    const rank = TIER_META[tier].rank;
    const p = paceOf(tier, !!o.fast);
    const big = BIG.has(tier);
    // Light first, then sound a hair after, then the words.
    const glow = t + 0.1;
    tl.at(glow, () => {
      this.mood.aim(HERO);
      this.mood.light(color, 0.35 + rank * 0.18);
      this.mood.dim(DARK[tier]);
      this.burst.show(color, rank);
      sound('reveal', got.odd ? 7 : rank);
      o.landed?.(tier);
      if (rank >= 2) this.sparks(HERO, 8 + rank * 7, [color, '#ffffff'], 0.7 + rank * 0.16);
      this.rig.to(big ? BIGGEST : CLOSE, { hz: big ? 0.3 : 0.5 });
    });
    tl.at(glow + (big ? 0.55 : rank >= 2 ? 0.28 : 0.14), () => o.named?.());
    if (big) {
      tl.at(glow + 0.5, () => {
        const n = level() === 'full' ? 70 : 20;
        const up = new THREE.Vector3(0, 8.4, 0.3);
        this.paper.throw(new THREE.Vector3(-1.2, 0.3, 17.2), up.clone().setX(1.6), n, [color, '#ffc71f', '#fbf0dc'], 3);
        this.paper.throw(new THREE.Vector3(3.6, 0.3, 17.2), up.clone().setX(-1.6), n, [color, '#ffc71f', '#fbf0dc'], 3);
        this.rig.nudge(0.6);
      });
    }
    const hop = Math.max(t + 0.42, glow + p.hold);
    if (got.repeat) {
      // Already have it: it comes apart into coins.
      tl.at(hop, () => {
        const at = this.onPage(this.hero.mesh.position);
        this.sparks(this.hero.mesh.position, 16, ['#ffc71f', '#fff3d6'], 1);
        this.hero.hide();
        this.burst.hide();
        o.coins?.(at);
        this.me.watch(null);
      });
      tl.at(hop + 0.7, () => this.settle());
      return;
    }
    const seat = new THREE.Vector3();
    const from = new THREE.Vector3();
    if (FILMS.has(got.slot)) {
      // Nothing to put on: it goes on playing beside the robot, which looks on.
      tl.at(hop, () => {
        this.burst.hide();
        from.copy(this.hero.mesh.position);
        this.last = { slot: got.slot };
      });
      tl.tween(hop, 0.5, (k) => {
        this.hero.mesh.position.lerpVectors(from, BESIDE, k);
        this.heroBase.roll = -k * 0.03;
      }, ease.out3);
      tl.at(hop + 0.5, () => {
        o.worn?.();
        this.settle(CLOSE);
      });
      return;
    }
    tl.at(hop, () => {
      this.burst.hide();
      from.copy(this.hero.mesh.position);
      this.me.face(SHOWS);
    });
    tl.tween(hop, 0.32, (k) => {
      this.me.seat(got.slot, seat);
      this.hero.mesh.position.lerpVectors(from, seat, k);
      this.hero.mesh.position.y += Math.sin(k * Math.PI) * 0.42;
      this.heroBase.size = lerp(1.05, 0.5, k);
      this.heroBase.roll = -k * 0.35;
    }, ease.in);
    tl.at(hop + 0.32, () => {
      this.hero.hide();
      this.me.wear(got.slot, got.look);
      this.last = { slot: got.slot };
      this.mood.aim(this.me.root.position.clone().setY(1));
      this.me.watch(null);
      this.me.heatUp(color, 0.7 + rank * 0.12);
      this.me.react(got.slot, got.look, { calm: hushed() });
      this.sparks(seat, 10, [color, '#fff3d6'], 0.8);
      o.worn?.();
    });
    const said = hop + 0.32 + (big ? 1.1 : 0.42);
    if (big && got.slot !== 'emote' && got.slot !== 'finisher') tl.at(said, () => !hushed() && this.me.emote('cheer'));
    tl.at(said, () => this.settle());
  }

  private settle(shot = DONE): void {
    this.rig.to(shot, { hz: 0.45, now: hushed() });
    this.mood.dim(0.1);
    this.mood.light('#ffe2bd', 0.12);
  }

  // ── All of them ──────────────────────────────────────────────────────────
  // One after another, quickly, onto one shelf.
  readonly shelf: { group: THREE.Group; cards: CardMesh[]; spots: THREE.Vector3[] } = { group: new THREE.Group(), cards: [], spots: [] };

  openAll(id: CaseId, all: readonly Got[], o: { one?: (i: number) => void; coins?: (i: number, from: { x: number; y: number }) => void } = {}): Opening {
    this.tidy();
    const tl = new Timeline();
    this.busy = true;
    const n = all.length;
    const gap = Math.min(0.8, 4.1 / n);
    const S = this.shelf;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const board = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#fbf0dc', roughness: 0.6 }));
    board.scale.set(gap * n + 0.24, 0.07, 0.62);
    board.position.set(MID, 0.62, 18.7);
    board.castShadow = board.receiveShadow = !this.host.low;
    S.group.clear();
    S.group.add(board);
    this.host.scene.add(S.group);
    S.spots = all.map((_, i) => new THREE.Vector3(MID + (i - (n - 1) / 2) * gap, 0.62 + 0.13, 18.72));
    while (S.cards.length < n) S.cards.push(new CardMesh(this.host.scene));
    const plinths = all.map((g, i) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: TIER_META[g.card.tier].color, roughness: 0.55 }));
      m.scale.set(gap * 0.86, 0.08, 0.5);
      m.position.copy(S.spots[i]).setY(0.62 + 0.07);
      m.visible = false;
      S.group.add(m);
      return m;
    });
    this.rig.to(SHELF, { hz: 0.9 });
    this.me.face(Math.PI - 0.5);
    S.group.position.y = -1.4;
    tl.tween(0, 0.4, (k) => (S.group.position.y = -1.4 * (1 - k)), ease.back);
    const every = n > 6 ? 0.2 : 0.3;
    const at = new THREE.Vector3(3.3, 0, 17.2);
    all.forEach((g, i) => {
      const t0 = 0.45 + i * every;
      let c: Crate | null = null;
      tl.at(Math.max(0, t0 - 0.26), () => {
        if (hushed()) return;
        c = new Crate(this.host.scene, id, at, this.shapes, { shadows: false, scale: 0.9, yaw: -0.3 + (i % 3) * 0.2 });
        this.crates.add(c);
        c.drop(1.1);
        this.me.faceAt(at);
        this.me.watch(at.clone().setY(0.5));
      });
      const from = at.clone().setY(0.5);
      const card = S.cards[i];
      tl.at(t0, () => {
        if (c && !hushed()) {
          this.me.shoot(from, { past: 6 });
          c.burst(new THREE.Vector3(0.7, 0, -0.5), 0.9);
          const gone = c;
          this.me.after(0.5, () => gone.clear());
          this.puffs.ring(at, 7, 0.9, 0.8);
        }
        card.show(g.card.key, this.pics.get(g.card.key));
        card.size = gap * 0.92;
        card.wide = LOW;
      });
      tl.tween(t0, 0.36, (k) => {
        card.mesh.position.lerpVectors(from, S.spots[i], k);
        card.mesh.position.y = lerp(0.5, S.spots[i].y + gap * 0.42 * (FILMS.has(g.slot) ? LOW * 1.1 : 1), k) + Math.sin(k * Math.PI) * 0.75;
        card.roll = (1 - k) * -2.6;
      }, ease.linear);
      tl.at(t0 + 0.36, () => {
        plinths[i].visible = true;
        sound(TIER_META[g.card.tier].rank >= 2 ? 'reveal' : 'pip', TIER_META[g.card.tier].rank >= 2 ? TIER_META[g.card.tier].rank : i % 3);
        this.sparks(S.spots[i], 5 + TIER_META[g.card.tier].rank * 4, [TIER_META[g.card.tier].color, '#fff3d6'], 0.7);
        o.one?.(i);
      });
    });
    const end = 0.45 + n * every + 0.35;
    // The ones you had already come apart into coins.
    let paid = 0;
    all.forEach((g, i) => {
      if (!g.repeat) return;
      tl.at(end + 0.1 + paid++ * 0.16, () => {
        const c = S.cards[i];
        this.sparks(c.mesh.position, 12, ['#ffc71f', '#fff3d6'], 0.8);
        c.hide();
        o.coins?.(i, this.onPage(c.mesh.position));
      });
    });
    // It puts on the best of the new ones.
    const fresh = all.filter((g) => !g.repeat);
    const best = fresh.reduce((a, b) => (TIER_META[b.card.tier].rank > TIER_META[a.card.tier].rank ? b : a), fresh[0]);
    tl.at(end, () => {
      if (!best) return;
      this.me.face(SHOWS);
      this.me.watch(null);
      this.me.wear(best.slot, best.look);
      this.last = { slot: best.slot };
      this.me.react(best.slot, best.look, { calm: hushed() });
    });
    tl.play();
    const skip = () => {
      if (tl.finished) return;
      tl.skip();
      landAll();
    };
    if (level() === 'off') skip();
    void tl.done.then(() => (this.busy = false));
    return { skip, done: tl.done };
  }
  clearShelf(): void {
    for (const c of this.shelf.cards) c.hide();
    this.shelf.group.removeFromParent();
  }

  // ── Frame ────────────────────────────────────────────────────────────────
  // Where the case will be on the page once the camera is back on it.
  casePlace(): { x: number; y: number } {
    const w = this.rig.of(WAIT);
    const c = this.cam.clone();
    c.position.set(...w.pos);
    c.fov *= w.fov / this.rig.of(DONE).fov;
    c.lookAt(...w.look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return this.onPage(AT.clone().setY(0.6), c);
  }
  onPage(p: THREE.Vector3, cam: THREE.Camera = this.cam): { x: number; y: number } {
    const v = p.clone().project(cam);
    const r = this.host.canvas.getBoundingClientRect();
    return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (0.5 - v.y * 0.5) * r.height };
  }
  private sparks(at: THREE.Vector3, n: number, colors: readonly string[], power: number): void {
    const p = this.onPage(at);
    emit({ shape: 'spark', n, ...p, speed: [160 * power, 620 * power], life: [0.2, 0.5], size: [2, 3.8], colors, drag: 3.6 });
  }

  private step(dt: number): void {
    this.t += dt;
    const world = dt * Math.max(0.02, this.rate.step(dt));
    if (!this.busy && this.crate && this.t > this.nextRattle && level() !== 'off') {
      this.nextRattle = this.t + 2.4 + Math.random() * 1.6;
      this.crate.rattle(1);
      sound('crateRattle');
    }
    this.rig.update(dt);
    for (const c of [...this.crates]) {
      c.update(world);
      if (c.gone) {
        c.dispose();
        this.crates.delete(c);
      }
    }
    this.frame?.(dt, world);
    this.me.update(world);
    if (this.hero.mesh.visible) {
      this.hero.size = this.heroBase.size;
      this.hero.roll = this.heroBase.roll + Math.sin(this.t * 1.7) * 0.05;
      this.hero.face(this.cam);
    }
    for (const c of this.shelf.cards) if (c.mesh.visible) c.face(this.cam);
    this.burst.update(dt, this.hero.mesh.position, this.cam);
    this.puffs.update(world);
    this.paper.update(dt);
    this.mood.update(dt);
    this.fx.update(world);
    this.host.render();
  }

  dispose(): void {
    this.gone = true;
    this.stop();
    for (const c of this.crates) c.dispose();
    this.spare?.dispose();
    this.shapes.dispose();
    if (this.double) {
      this.double.gear.dispose();
      disposeRailgun(this.double.gun);
      this.double.ch.dispose();
    }
    this.hero.dispose();
    this.burst.dispose();
    for (const f of this.flyers) f.dispose();
    for (const c of this.shelf.cards) c.dispose();
    this.shelf.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.shelf.group.removeFromParent();
    this.me.dispose();
    this.puffs.dispose();
    this.paper.dispose();
    this.mood.dispose();
    this.pics.dispose();
  }
}
