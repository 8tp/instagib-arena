// Opening a case, on the street, with your robot beside it. Your robot shoots it
// with its own beam; what could have been in it flies out into a ring that turns
// around the robot, slower and slower, past the sight of its gun. Where it stops,
// that one is yours: the others are blown away. Light in the colour of its rarity,
// then it goes onto your robot, and the robot does something about it.
//
// The result is known before this starts and nothing here hints at a better one:
// what turns with it is drawn from the published odds before the case is opened
// (deck.ts), every card says its own tier and no more, and how the ring turns and
// how it stops (spin.ts) is drawn without knowing what is on the cards.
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
import { railColorById, railgunFinishById } from '../../game/cosmetics';
import { pause } from '../../game/warm';
import { ColourBurst } from './burst';
import { CardMesh, Pictures } from './cards';
import { Crate, CrateShapes, CRATE_COLOR } from './crate';
import { BIG, paceOf, type Card } from './deck';
import { Reel, Sheet, Sight, type ReelCard } from './reel';
import { makeSpin, type Ending, type Spin } from './spin';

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
const HERO = new THREE.Vector3(ROBOT.x, 2.34, 18.5); // over the robot's head
const LOW = 0.56; // a wide picture on the shelf: no wider than its place
const FILMS: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['intro', 'parting']); // nothing to put on: a picture that moves
const BESIDE = new THREE.Vector3(2.5, 1.38, 17.8); // where a picture stays

// Upright, robot and case stand in the middle and there is nothing at the sides.
const WAIT: Shot = { pos: [1.4, 1.35, 22.4], look: [1.55, 1.12, 17], fov: 34, tall: { pos: [2.1, 1.5, 22.7], look: [2.02, 0.98, 17], fov: 34 } };
const SHOT: Shot = { pos: [1.4, 1.42, 22.1], look: [1.55, 1.3, 17], fov: 34, tall: { pos: [2.05, 1.5, 22.5], look: [2, 1.12, 17], fov: 34 } };
// The ring: all of it, and then closer to the mark, over the robot's head.
const RING = new THREE.Vector3(ROBOT.x, 2.05, ROBOT.z);
const TURNS: Shot = { pos: [1.05, 1.28, 23.5], look: [1.05, 1.66, 17], fov: 35, tall: { pos: [1.05, 1.3, 24], look: [1.05, 1.5, 17], fov: 26 } };
const LEAN: Shot = { pos: [1.05, 1.42, 22.7], look: [1.05, 2.03, 17], fov: 30, tall: { pos: [1.05, 1.42, 23.4], look: [1.05, 1.8, 17], fov: 22 } };
const BREATH: Shot = { pos: [1.05, 1.5, 22.4], look: [1.05, 2.13, 17], fov: 25, tall: { pos: [1.05, 1.5, 23.2], look: [1.05, 1.9, 17], fov: 20 } };
// The thing over the robot, and further back for what is big. SIDE: a film beside it.
const CLOSE: Shot = { pos: [1.05, 1.5, 23], look: [1.05, 1.84, 17], fov: 34, tall: { pos: [1.05, 1.5, 23.4], look: [1.05, 1.5, 17], fov: 25 } };
const BIGGEST: Shot = { pos: [1.05, 1.42, 23.3], look: [1.05, 1.86, 17], fov: 35, tall: { pos: [1.05, 1.42, 23.6], look: [1.05, 1.55, 17], fov: 26 } };
const SIDE: Shot = { pos: [1.4, 1.46, 22.1], look: [1.4, 1.16, 17], fov: 33, tall: { pos: [1.62, 1.46, 21.8], look: [1.62, 1, 17], fov: 30 } };
const DONE: Shot = { pos: [0.5, 1.35, 21.3], look: [0.5, 1.16, 17], fov: 33, tall: { pos: [1.05, 1.35, 21.6], look: [1.05, 0.9, 17], fov: 25 } };
const SHELF: Shot = { pos: [1.05, 1.62, 23.5], look: [1.05, 0.98, 17.5], fov: 33, tall: { pos: [1.05, 1.75, 25.4], look: [1.05, 0.8, 17.5], fov: 33 } };
// "Open all": the ring and the shelf under it.
const GATHER: Shot = { pos: [1.05, 1.55, 24.6], look: [1.05, 1.32, 17.5], fov: 34, tall: { pos: [1.05, 1.6, 26.4], look: [1.05, 1.2, 17.5], fov: 34 } };

// s, from the stop of the ring until the thing comes off its card.
const REST: Record<Tier, number> = { common: 0.16, uncommon: 0.18, rare: 0.24, epic: 0.32, legendary: 0.46, relic: 0.55, unobtainable: 0.65 };

const OUT = 0.24; // s, out of its card
const FLIES = 0.42; // s, from the ring to the shelf

// Where the ones of "Open all" are on the ring, from the one at the mark: with others between
// them as long as there is room in front, and from the left to the right as on the shelf.
const RINGED = [0, -2, 2, 1, -1, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7];
const placeInRing = (i: number, n: number): number => RINGED.slice(0, n).sort((a, b) => a - b)[i] ?? 0;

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
  private readonly sheet: Sheet;
  private readonly reel: Reel;
  private readonly sight: Sight;
  ending: Ending | null = null; // for a film or a test: how the ring stops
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
    this.sheet = new Sheet(host.renderer, 5, host.low ? 128 : 256, host.low);
    this.reel = new Reel(host.scene, { at: RING, sheet: this.sheet, low: host.low });
    this.sight = new Sight(host.scene);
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
    const ours = [this.spare.root, this.hero.mesh, this.burst.group, this.puffs.mesh, this.paper.mesh, this.mood.sheet, this.me.gun, this.reel.mesh, this.sight.mesh];
    this.deal(deck, []);
    await Promise.all([this.fx.warm(), this.host.warm(new Bag(ours))]);
  }

  // The pictures onto the cards.
  private readonly card = ({ key, tier }: Card): ReelCard => ({ key, tier, tex: this.pics.get(key) });
  private deal(deck: readonly Card[], won: readonly { card: Card; at: number }[]): void {
    const [cards, mine] = [deck.map(this.card), won.map((w) => this.card(w.card))];
    this.sheet.put([...cards, ...mine].map((c, i) => [i, c] as const));
    this.reel.hand(cards, mine.map((card, i) => ({ at: won[i].at, card, cell: cards.length + i })));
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
    this.reel.hide();
    this.sight.hide(true);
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
  // `first`: somebody's very first one never just stops, whatever is in it.
  open(got: Got, deck: readonly Card[], o: { fast?: boolean; first?: boolean } & Moments = {}): Opening {
    const tl = new Timeline();
    this.busy = true;
    const crate = this.crate;
    const fast = !!o.fast || this.host.low;
    const ending = this.ending ?? (o.first ? (Math.random() < 0.5 ? 'over' : 'back') : undefined);
    const spin = makeSpin({ pace: fast ? 'fast' : 'alone', ending }); // (not told what was won)
    const t = this.shot(tl, crate, got, deck, spin, fast);
    this.finish(tl, t, got, { ...o, fast });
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
  private shot(tl: Timeline, crate: Crate | null, got: Got, deck: readonly Card[], spin: Spin, fast: boolean): number {
    const { reel, sight } = this;
    const mid = crate?.centre() ?? AT.clone().setY(0.5);
    const pull = fast ? 0.1 : 0.42;
    const from = pull + 0.05;
    const stop = from + spin.stop;

    tl.at(0, () => {
      this.me.faceAt(mid);
      this.me.watch(mid);
      this.me.setPitch(-0.3);
      this.deal(deck, [{ card: got.card, at: 0 }]);
      reel.paint(CRATE_COLOR[crate?.id ?? 'hat'].body);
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
      this.rate.hz = 9;
      this.rate.to = 0.35;
      this.rig.to(TURNS, { hz: fast ? 0.9 : 0.5 });
      this.mood.dim(0.3);
    });
    // The ring: where it stands is read from the spin, a tick for every card that passes.
    let was = 0;
    let card = 0;
    const mark = reel.mark();
    const muzzle = new THREE.Vector3();
    const draw = (dt: number, world: number) => {
      const t = tl.time - from;
      const p = spin.at(Math.max(0, t));
      if (tl.time < stop) {
        const speed = dt > 0 ? (p - was) / dt : 0;
        reel.turn(t, dt, p, p - was, mid, ease.inOut(clamp01((t - spin.slow) / 0.7)));
        const at = Math.round(p);
        if (at !== card) sound('reelTick', 1 - Math.min(1, Math.abs(speed) / 15) ** 0.55);
        card = at;
      } else reel.after(dt, world);
      was = p;
      sight.update(dt, this.me.muzzle(muzzle), mark, reel.size, this.cam);
    };
    tl.at(from, () => {
      reel.begin(spin.land);
      this.frame = draw;
    });
    // The robot turns to the mark and takes it into its sight.
    tl.at(pull + (fast ? 0.12 : 0.34), () => {
      this.rate.to = 1;
      this.me.face(Math.PI);
      this.me.setPitch(0.5);
      const eye = new THREE.Vector3();
      this.me.watch(() => reel.nearest(eye));
      sight.show(this.beam());
    });
    // Closer, darker, and nearly still.
    tl.at(from + Math.max(0.1, spin.slow - 0.5), () => {
      this.rig.to(LEAN, { hz: fast ? 0.8 : 0.32 });
      this.mood.dim(0.85);
    });
    tl.at(from + spin.edge, () => {
      if (spin.stop - spin.edge < 0.2) return;
      this.rig.to(BREATH, { hz: 0.3 });
      this.mood.dim(1);
    });
    tl.at(stop, () => {
      sound('reelLand');
      reel.blow(spin.at(spin.stop));
      sight.hide();
      this.rig.nudge(0.9);
      this.me.hit(0.9);
      this.sparks(mark, 18, ['#fff3d6', '#ffffff'], 1.1);
    });
    // It has stopped: from here on what is rare may take its time.
    const free = stop + (fast ? 0.08 : REST[got.card.tier]);
    const mineAt = mark.clone();
    const size = reel.pictureSize(this.card(got.card), this.hero.wide);
    tl.at(free, () => {
      reel.release();
      this.heroBase.roll = 0;
      this.place(got.card, mineAt, size);
      this.inFront(true); // its card is behind it, however that turns
      this.me.watch(() => this.hero.mesh.position);
      this.me.face(Math.PI - 0.1);
      this.me.setPitch(-0.22);
    });
    tl.at(free + 0.9, () => {
      this.frame = null;
      reel.hide();
      sight.hide(true);
      crate?.clear();
      this.inFront(false);
    });
    // Out of its card, towards whoever looks on, while that takes on the color. Then over the robot.
    const out = mineAt.clone().setZ(mineAt.z + 0.4);
    tl.tween(free, OUT, (k) => {
      this.hero.mesh.position.lerpVectors(mineAt, out, k);
      this.heroBase.size = size * (1 + 0.08 * k);
    }, ease.out3);
    this.lift(tl, free + OUT, out, size * 1.08);
    return free;
  }

  private inFront(on: boolean): void {
    this.hero.mesh.material.depthTest = !on;
    this.burst.before(on);
  }
  private beam(): THREE.ColorRepresentation {
    return railColorById(this.me.looks.beam?.d ?? 'rail.cyan').data.helix;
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
      this.heroBase.size = lerp(size, Math.max(size, 1.05), k);
      this.heroBase.roll *= 1 - k;
    }, ease.out3);
  }

  // ── The ending ───────────────────────────────────────────────────────────
  private finish(tl: Timeline, t: number, got: Got, o: Moments & { fast?: boolean }): void {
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
    const hop = Math.max(t + 0.62, glow + p.hold);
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
    let big0 = 1;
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
        this.settle(SIDE);
      });
      return;
    }
    tl.at(hop, () => {
      this.burst.hide();
      from.copy(this.hero.mesh.position);
      big0 = this.heroBase.size;
      this.me.face(SHOWS);
    });
    tl.tween(hop, 0.32, (k) => {
      this.me.seat(got.slot, seat);
      this.hero.mesh.position.lerpVectors(from, seat, k);
      this.hero.mesh.position.y += Math.sin(k * Math.PI) * 0.42;
      this.heroBase.size = lerp(big0, 0.5, k);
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
  // One shot for all of them and one ring with everything that is yours on it. When it stops,
  // the rest is blown away, and what stays goes onto one shelf, one after another.
  readonly shelf: { group: THREE.Group; cards: CardMesh[]; spots: THREE.Vector3[] } = { group: new THREE.Group(), cards: [], spots: [] };

  openAll(id: CaseId, all: readonly Got[], deck: readonly Card[], o: { one?: (i: number) => void; coins?: (i: number, from: { x: number; y: number }) => void } = {}): Opening {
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
    this.me.face(Math.PI - 0.5);
    S.group.position.y = -1.4;
    tl.tween(0, 0.4, (k) => (S.group.position.y = -1.4 * (1 - k)), ease.back);
    const start = this.ringOfAll(tl, id, all, deck);
    const every = n > 6 ? 0.13 : 0.2;
    const from = new THREE.Vector3();
    all.forEach((g, i) => {
      const t0 = start + i * every;
      const card = S.cards[i];
      const size = this.reel.pictureSize(this.card(g.card), card.wide);
      const at = placeInRing(i, n);
      tl.at(t0, () => {
        this.reel.release(at);
        card.show(g.card.key, this.pics.get(g.card.key));
        card.size = size;
        card.wide = LOW;
        card.mesh.position.copy(this.reel.mark(from, at));
      });
      const off = new THREE.Vector3();
      tl.tween(t0, FLIES, (k) => {
        this.reel.mark(off, at);
        card.mesh.position.lerpVectors(off, S.spots[i], ease.inOut(k));
        card.mesh.position.y = lerp(off.y, S.spots[i].y + gap * 0.42 * (FILMS.has(g.slot) ? LOW * 1.1 : 1), ease.inOut(k)) + Math.sin(k * Math.PI) * 0.3;
        card.size = lerp(size, gap * 0.92, k);
        card.roll = Math.sin(k * Math.PI) * -0.3;
      }, ease.linear);
      tl.at(t0 + FLIES, () => {
        plinths[i].visible = true;
        sound(TIER_META[g.card.tier].rank >= 2 ? 'reveal' : 'pip', TIER_META[g.card.tier].rank >= 2 ? TIER_META[g.card.tier].rank : i % 3);
        this.sparks(S.spots[i], 5 + TIER_META[g.card.tier].rank * 4, [TIER_META[g.card.tier].color, '#fff3d6'], 0.7);
        o.one?.(i);
      });
    });
    const end = start + (n - 1) * every + FLIES + 0.3;
    tl.at(start + (n - 1) * every, () => this.rig.to(SHELF, { hz: 0.9 }));
    tl.at(end, () => {
      this.frame = null;
      this.reel.hide();
      this.sight.hide(true);
    });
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
  // Returns when the ring has stopped.
  private ringOfAll(tl: Timeline, id: CaseId, all: readonly Got[], deck: readonly Card[]): number {
    const { reel, sight } = this;
    const crates: Crate[] = [];
    const pile = all.slice(0, 3).map((_, i) => {
      const at = AT.clone().add(new THREE.Vector3([0, 0.66, 0.2][i], 0, [0, -0.5, 0.62][i]));
      tl.at(0.05 + i * 0.09, () => {
        const c = new Crate(this.host.scene, id, at, this.shapes, { shadows: !this.host.low, scale: 0.9, yaw: -0.32 + i * 0.4 });
        this.crates.add(c);
        c.drop(1.3, i ? undefined : () => sound('crateDrop'));
        crates.push(c);
      });
      return at;
    });
    const mid = pile[0].clone().setY(0.5);
    const spin = makeSpin({ pace: 'fast', ending: 'dead' }); // (which cards are yours is said at once)
    const shot = 0.62;
    const from = shot + 0.04;
    const stop = from + spin.stop;
    let was = 0;
    let card = 0;
    const mark = reel.mark();
    const muzzle = new THREE.Vector3();
    tl.at(0, () => {
      this.rig.to(TURNS, { hz: 0.9 });
      this.me.faceAt(mid);
      this.me.watch(mid);
      this.me.setPitch(-0.3);
      this.deal(deck.slice(0, this.sheet.grid ** 2 - all.length), all.map((g, i) => ({ card: g.card, at: placeInRing(i, all.length) })));
      reel.paint(CRATE_COLOR[id].body);
    });
    tl.at(shot, () => {
      this.me.shoot(mid, { past: 7 });
      for (const [i, c] of crates.entries()) c.burst(new THREE.Vector3(0.6 - i * 0.3, 0, -0.5), 1);
      this.fx.fx.spawnHitFlash(this.host.scene as THREE.Scene, mid);
      this.puffs.ring(AT, 14, 1.2, 1.2);
      this.rig.nudge(0.7);
      this.sparks(mid, 26, ['#fff3d6', '#ffc71f', '#ffffff'], 1.3);
      this.mood.dim(0.5);
      sight.show(this.beam());
    });
    tl.at(from, () => {
      reel.begin(spin.land);
      this.me.face(Math.PI);
      this.me.setPitch(0.5);
      this.me.watch(mark);
      this.frame = (dt, world) => {
        const t = tl.time - from;
        const p = spin.at(Math.max(0, t));
        if (tl.time < stop) {
          reel.turn(t, dt, p, p - was, mid, 0);
          const at = Math.round(p);
          if (at !== card) sound('reelTick', 1 - Math.min(1, (dt > 0 ? Math.abs(p - was) / dt : 0) / 15) ** 0.55);
          card = at;
        } else reel.after(dt, world);
        was = p;
        sight.update(dt, this.me.muzzle(muzzle), mark, reel.size, this.cam);
      };
    });
    tl.at(stop, () => {
      sound('reelLand');
      reel.blow(spin.at(spin.stop));
      sight.hide();
      this.rig.nudge(0.8);
      this.me.hit(0.8);
      this.rig.to(GATHER, { hz: 0.8 });
      this.me.face(Math.PI - 0.3);
      this.me.setPitch(-0.22);
      for (const c of crates) c.clear();
    });
    return stop + 0.16;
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
    this.reel.dispose();
    this.sheet.dispose();
    this.sight.dispose();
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
