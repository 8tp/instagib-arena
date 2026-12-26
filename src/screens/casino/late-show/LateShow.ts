// The Late Show: five strips of film on a small drive-in screen, five cars watching.
// The result is known before anything turns; this only shows it.
import { ease, clamp01, lerp, Spring } from '../../../juice/spring';
import { level } from '../../../juice/level';
import { kitFont, kitFontReady } from '../../../juice/kit-font';
import type { Film as FilmId } from '../../../game/casino/slots';
import { loadArt, names, put, roundRect, shine, type ArtName } from '../art';
import { Scene, type View } from '../scene';
import { Feature, type Phase } from './Feature';
import { makeFilm, PIC, SMEAR, type Film, type Print, type Sym } from './film';
import { BOARD, bulbs, CARS, CELL, cellX, cellY, GLASS, REELS, ROWS } from './layout';
import type { Cell, Roll, ShowPlan, Spin } from './rolls';
import { BEAT, counted, leader, spark, Title } from './title';

const SPEED = 21; // pictures a second
const PACE = { first: 0.5, gap: 0.17, wait: 1.02 } as const;
const BACK = 0.1; // drawn back before it runs
type Pace = { first: number; gap: number; wait: number }; // the first reel stops, each other one after it, one everybody waits for

type Reel = { strip: Sym[]; at: number; v: number; state: 'still' | 'pull' | 'run' | 'land'; since: number; stopAt: number; spring: Spring; glow: number; dim: number };
type Car = { drop: Spring; head: Spring; brake: number; beam: number; beamTo: number; look: Spring };
type Line = { text: string; color: string }[];
type Lights = 'idle' | 'run' | 'tense' | 'win' | 'out';
const INK = '#241630', RED = '#e8412a';
const key = (c: Cell): string => `${c[0]}:${c[1]}`;
const mid = (c: Cell): [number, number] => [cellX(c[0]) + CELL.w / 2, cellY(c[1]) + CELL.h / 2];

const TIERS = { small: 1, good: 2, big: 3 }; // of a win, for its sound

export class LateShow extends Scene {
  private films: Partial<Record<Print, Film>> = {};
  private print: Print = 'color';
  private reels: Reel[] = [];
  private cars: Car[] = CARS.map(() => ({ drop: new Spring(0, 5.5, 0.26), head: new Spring(0, 4.2, 0.34), brake: 0, beam: 0, beamTo: 0, look: new Spring(0, 3, 0.7) }));
  private line: { now: Line; was: Line; t: number } = { now: [], was: [], t: 9 };
  private readonly swing = new Spring(0, 1.6, 0.12); // the letter board on its hooks
  private pot = 0;
  private spin: Spin | null = null;
  private roll: Roll | null = null;
  private landed: (() => void) | null = null;
  private lights: Lights = 'idle';
  private lightsT = 0;
  private dimTo = 0;
  private waitOn = -1; // the reel everybody waits for
  private pops = new Map<string, { s: Spring; flash: number }>();
  private clap = -1; // seconds since the clapper began to fall
  private claps: Cell[] = [];
  private stays = new Map<string, { c: Cell; s: Spring; t: number }>(); // Wilds that are nailed on
  private tense = 0;
  private tally: { to: number; t: number; dur: number } | null = null;
  private cycle: { t: number; i: number } | null = null; // idle: one line after the other
  private lead = -1; // seconds since the film leader began
  private readonly up = new Spring(0, 1.7, 0.72); // the sign, off and away while a film runs
  private to = { sky: 0, shade: 0 };
  private began = 0;
  readonly title = new Title(this);
  private readonly feature = new Feature(this);
  onCount: ((more: number) => void) | null = null; // counted on the screen, since the last time
  onDone: (() => void) | null = null;
  onPhase: ((p: Phase) => void) | null = null;

  async load(): Promise<void> {
    await Promise.all([
      loadArt([...names('hero-'), ...names('car-'), ...names('fan-'), ...names('big-'), ...names('num-'), ...names('crumb-'), ...names('clap'), ...names('star-'), ...names('rust-'), ...names('rider-'), 'late-sign', 'curtain', 'valance', 'mesas', 'city', 'tumbleweed', 'popcorn', 'soda', 'ticket', 'glasses', 'film-reel']),
      kitFontReady('text', 'JACKPOT 0123'), kitFontReady('big', 'BIG'),
    ]);
  }
  protected ready(): void {
    this.films = { color: makeFilm(this.k) };
    this.title.onCount = (v) => { if (this.feature.phase === 'off') this.counts(v); };
    this.title.onDone = () => {
      if (this.feature.phase === 'ending') { this.onCount?.(this.over); this.feature.ended(); } else { const f = this.next; this.next = null; f?.(); }
    };
    this.say(this.potLine(), true);
  }
  // The pot, as the server last said it.
  setPot(coins: number): void { this.pot = coins; if (this.line.now[0]?.text === 'JACKPOT') this.say(this.potLine(), true); }
  private potLine(): Line { return [{ text: 'JACKPOT', color: INK }, { text: this.pot.toLocaleString('en-US'), color: RED }]; }
  // What stands on the screen when somebody sits down.
  rest(roll: Roll): void {
    this.roll = roll;
    this.reels = roll.grid.map((col) => ({ strip: [...col], at: 0, v: 0, state: 'still' as const, since: 0, stopAt: 0, spring: new Spring(0, 7, 0.36), glow: 0, dim: 0 }));
  }

  // ── One roll ──────────────────────────────────────────────────────────────
  begin(spin: Spin): void {
    if (this.feature.phase !== 'off') return;
    this.forget();
    this.spin = spin;
    this.title.clear();
    this.tally = this.cycle = this.next = null;
    this.seen = 0;
    this.lead = -1;
    if (this.line.now[0]?.text !== 'JACKPOT') this.say(this.potLine());
    this.shove(0, 26);
    this.spinTo(spin, PACE, () => this.after());
  }
  private next: (() => void) | null = null; // when the big one is counted
  private seen = 0; // of the number that is counted now
  private counts(v: number): void { this.onCount?.(v - this.seen); this.seen = v; }

  // One after the other. One takes longer only while two film reels really stand there.
  spinTo(roll: Roll, pace: Pace, landed: () => void): void {
    this.roll = roll;
    this.landed = landed;
    this.began = this.t;
    this.pops.clear();
    this.claps = [];
    this.clap = -1;
    this.waitOn = -1;
    this.dimTo = 0;
    this.lit('run');
    let at = pace.first;
    this.reels.forEach((r, i) => {
      at += i === 0 ? 0 : roll.waits[i] ? pace.wait : pace.gap;
      Object.assign(r, { state: 'pull', since: -i * 0.022, stopAt: at, v: 0 });
      // The strip is the reel itself: what stands before the stop is what comes before it.
      const strip = roll.reels[i];
      r.strip = [...Array.from({ length: Math.ceil(at * SPEED) + ROWS + 6 }, (_, j) => strip[j % strip.length]), ...r.strip.slice(0, ROWS)];
      r.at = r.strip.length - ROWS; // counts down to 0
    });
    this.cue('run');
  }

  private land(i: number): void {
    const r = this.reels[i];
    const roll = this.roll!;
    r.state = 'land';
    r.at = 0;
    r.strip.length = ROWS;
    r.spring.snap(0);
    r.spring.v = 2.5;
    r.glow = 1;
    const last = i === REELS - 1;
    this.cue('stop', i);
    this.shove(0, last ? 42 : 24);
    const car = this.cars[i];
    car.drop.kick(last ? 95 : 62);
    car.head.kick(-90);
    car.brake = 1;
    this.bits.burst({ n: 7, x: cellX(i) + CELL.w / 2, y: GLASS.y + GLASS.h + 6, spread: CELL.w / 2, speed: [20, 90], angle: -Math.PI / 2, cone: 1.2, colors: ['#fff1d0', '#ffd9a0'], size: [2, 4], life: [0.25, 0.5], g: 260 });
    roll.grid[i].forEach((s, row) => { if (s === 'wild' && !this.stays.has(`${i}:${row}`)) { this.claps.push([i, row]); this.clap = 0; } });
    const reels = roll.film.filter(([c]) => c <= i);
    if (reels.some(([c]) => c === i)) { this.cue('reel-lands', reels.length - 1); reels.filter(([c]) => c === i).forEach((c) => this.pop(c, 0.3)); }
    if (!last && roll.waits[i + 1]) {
      if (this.waitOn < 0) { this.lit('tense'); this.cue('roll'); this.cars.forEach((c) => (c.head.to = -13)); }
      this.waitOn = i + 1;
      this.tense = 0;
      this.dimTo = 0.62;
      this.leanIn(0.05, cellX(i + 1) + CELL.w / 2, GLASS.y + GLASS.h / 2);
      reels.forEach((c) => this.pop(c, 0.35));
    } else if (this.waitOn >= 0) {
      this.waitOn = -1;
      this.leanIn(0);
      this.dimTo = 0;
      this.cars.forEach((c) => (c.head.to = 0));
      if (!last) this.lit('run');
    }
    if (last && reels.length < 3) this.light([], 0);
    if (last) { const f = this.landed; this.landed = null; f?.(); }
  }

  // Between the end of the reels and the next press.
  private after(): void {
    const spin = this.spin!;
    const cells = union(spin.lines);
    const on = (): void => {
      if (spin.opens) this.feature.open(spin, spin.opens);
      else if (spin.jackpot) this.jackpot(spin.jackpot);
      else this.rests();
    };
    const more = !!spin.opens || !!spin.jackpot;
    if (spin.tier === 'none') {
      // Short and friendly: the lights blink once, everybody sits down again.
      if (!more) {
        this.lit('out');
        this.cue('nothing');
        this.cars.forEach((c, i) => this.later(0.05 * i, () => c.look.kick(i % 2 ? 7 : -7)));
        this.later(0.45, () => this.lit('idle'));
      }
      this.later(more ? 0.35 : 0.2, on);
      return;
    }
    if (spin.tier === 'back') {
      // Something, but no more than was bet: said, not celebrated.
      this.lit('idle');
      this.light(cells, 0.45);
      this.say([{ text: 'BACK', color: INK }, { text: spin.won.toLocaleString('en-US'), color: INK }]);
      this.cue('back');
      this.onCount?.(spin.won);
      this.later(more ? 0.9 : 0.3, on);
      return;
    }
    const big = spin.tier === 'big';
    this.cue('win', TIERS[spin.tier]);
    this.lit('win');
    this.dimTo = 0.66;
    if (big) this.hold(0.09);
    // What came last is seen first.
    const best = spin.lines[0].at(-1)!;
    if (big) { this.pop(best, 1.25); spark(this, ...mid(best), 26); this.cue('hit'); }
    const cols = this.spread(cells, spin.tier === 'small' ? 5 : 12, big ? 0.2 : 0.05, big ? -330 : -190);
    const from = (big ? 0.2 : 0.05) + cols * 0.07;
    if (big) {
      this.next = () => { if (more) this.later(1.2, () => { this.title.leave(); this.later(0.4, on); }); else this.onDone?.(); };
      this.later(from + 0.14, () => {
        this.say([{ text: 'NOW SHOWING', color: INK }, { text: 'BIG WIN', color: RED }]);
        this.title.show('big', spin.won, { from: mid(best), sym: spin.grid[best[0]][best[1]] });
      });
      return;
    }
    this.say([{ text: 'YOU WIN', color: INK }, { text: '+1', color: RED }]);
    this.next = () => this.later(more ? 0.6 : 0.35, () => { this.dimTo = 0.25; on(); });
    this.later(from, () => { this.tally = { to: spin.won, t: 0, dur: spin.tier === 'good' ? 0.7 : 0.35 }; if (spin.tier === 'good') this.title.corn(26, 0); });
  }
  private rests(): void {
    if ((this.spin?.lines.length ?? 0) > 1) this.cycle = { t: 0, i: -1 };
    this.onDone?.();
  }
  // Drawn beside the reels, so nothing on them says it: they stand still, the screen goes
  // black, a film begins.
  private jackpot(coins: number): void {
    this.seen = 0;
    this.light([], 0);
    this.lit('out');
    this.dimTo = 1;
    this.gloomTo(0.42, '#0c0620');
    this.say([]);
    this.cue('dark');
    this.later(0.7, () => { this.lead = 0; });
    for (let i = 0; i < 3; i++) this.later(0.7 + i * BEAT, () => { this.cue('leader', i); this.shove(0, 30); });
    this.later(0.7 + 3 * BEAT, () => {
      this.lead = -1;
      this.later(0.4, () => this.dimAll(0));
      this.gloomTo(0);
      this.lit('win');
      this.next = () => this.onDone?.();
      this.say([{ text: 'EVERYBODY OUT', color: INK }, { text: 'JACKPOT', color: RED }]);
      this.title.show('jackpot', coins);
    });
  }

  // ── For the show ──────────────────────────────────────────────────────────
  get phase(): Phase { return this.feature.phase; }
  look(f: FilmId | null): void { this.feature.look(f); }
  pick(f: FilmId): boolean { return this.feature.pick(f); }
  start(plan: ShowPlan): void { this.over = plan.won - plan.first; this.feature.start(plan); }
  hurry(): void { this.feature.hurry(); }
  private over = 0;
  posters(): void { this.feature.posters.paint(this.k); }
  film(print: Exclude<Print, 'color'>): void { this.films[print] ??= makeFilm(this.k, print); this.later(1.2, () => { this.print = print; }); }
  lit(l: Lights): void { this.lights = l; this.lightsT = 0; }
  dimAll(k: number): void { this.dimTo = k; }
  gloomTo(k: number, color?: string): void { this.to.shade = k; if (color) this.shadeColor = color; }
  world(sky: number, shade: number, color: string): void { this.to = { sky, shade }; this.shadeColor = color; }
  sign(there: boolean): void { this.up.to = there ? 0 : 1; this.cue(there ? 'sign-back' : 'sign-off'); }
  lamp(i: number, k: number): void { this.cars[i].beamTo = k; }
  nod(i: number, v: number): void { this.cars[i].head.kick(v); }
  // The ground shakes: everybody is in the air for a moment.
  jump(hard: number): void { this.cars.forEach((c, i) => this.later(0.02 * Math.abs(i - 2), () => { c.drop.kick(-200 * hard); c.head.kick(-420 * hard); c.look.kick((i - 2) * 5 * hard); })); }
  cheer(k: number): void {
    if (k < 1) { this.cars.forEach((c, i) => this.later((i % 2) * 0.21, () => { c.head.kick(-190); c.drop.kick(24); })); return; }
    this.cars.forEach((c, i) => { c.beamTo = k > 1 ? 1.5 : 1; this.later(i * 0.045, () => { c.head.kick(k > 1 ? -480 : -420); if (k > 1) c.drop.kick(-120); }); });
  }
  stands(c: Cell): boolean { return this.stays.has(key(c)); }
  nail(c: Cell): void {
    const s = new Spring(1, 5, 0.34);
    s.to = 0;
    this.stays.set(key(c), { c, s, t: 0 });
    this.cue('nail', this.stays.size - 1);
    this.shove(0, 58);
    this.later(0.07, () => { const [x, y] = mid(c); this.bits.burst({ n: 14, x: x - 62, y: y - 44, spread: 8, speed: [80, 330], colors: ['#fff3c8', '#ffc71f', '#d9853c'], size: [2, 5], life: [0.2, 0.5], g: 380, drag: 2, glow: 3 }); });
  }
  // Column by column; how many there were.
  spread(cells: readonly Cell[], sparks: number, from = 0.02, nod = -190): number {
    const cols = [...new Set(cells.map(([c]) => c))].sort((a, b) => a - b);
    cols.forEach((c, i) => this.later(from + i * 0.065, () => {
      cells.filter(([k]) => k === c).forEach((at) => { this.pop(at, 1); spark(this, ...mid(at), sparks); });
      this.cars[c].head.kick(nod);
      this.cars[c].drop.kick(-46);
      this.cue('note', i);
    }));
    return cols.length;
  }
  // Back to the evening on the lot, with what stood there before the show.
  evening(): void {
    this.world(0, 0, this.shadeColor);
    this.sign(true);
    this.print = 'color';
    this.stays.clear();
    this.pops.clear();
    this.claps = [];
    this.rest(this.spin!);
    this.lit('idle');
    this.cars.forEach((c) => { c.beamTo = 0; });
    this.say(this.potLine());
  }
  showOver(plan: ShowPlan): void { if (plan.jackpot) this.later(0.9, () => this.jackpot(plan.jackpot!)); else this.onDone?.(); }

  pop(c: Cell, k = 1): void {
    const p = this.pops.get(key(c)) ?? { s: new Spring(0, 4.4, 0.34), flash: 0 };
    p.s.to = k;
    p.flash = Math.min(1, k);
    this.pops.set(key(c), p);
  }
  light(cells: readonly Cell[], k: number): void {
    const on = new Set(cells.map(key));
    for (const [at, p] of this.pops) if (!on.has(at)) p.s.to = 0;
    for (const c of cells) { this.pop(c, k); if (k < 1) this.pops.get(key(c))!.flash = 0; }
  }
  say(now: Line, atOnce = false): void {
    this.line = { was: this.line.now, now, t: atOnce ? 9 : 0 };
    if (!atOnce) this.swing.kick(0.5);
  }

  protected move(dt: number): void {
    this.lightsT += dt;
    this.line.t += dt;
    this.swing.step(dt);
    this.up.step(dt);
    this.sky = lerp(this.sky, this.to.sky, 1 - Math.exp(-3.6 * dt));
    this.shade = lerp(this.shade, this.to.shade, 1 - Math.exp(-3.6 * dt));
    if (this.lead >= 0) this.lead += dt;
    if (this.waitOn >= 0) this.tense += dt;
    if (this.clap >= 0) {
      const was = this.clap;
      this.clap += dt;
      if (was < CLAP_AT && this.clap >= CLAP_AT) for (const c of this.claps) {
        this.cue('clap');
        this.shove(0, 34);
        this.bits.burst({ n: 12, x: mid(c)[0], y: cellY(c[1]) + 30, spread: 50, speed: [60, 240], angle: -Math.PI / 2, cone: 1.4, colors: ['#fff6e2', '#ffd9a0'], size: [2, 5], life: [0.2, 0.5], g: 300 });
      }
    }
    this.reels.forEach((r, i) => {
      r.since += dt;
      r.glow *= Math.exp(-7 * dt);
      r.dim = lerp(r.dim, this.waitOn === i ? 0 : this.dimTo, 1 - Math.exp(-14 * dt));
      if (r.state === 'pull') {
        // Drawn back a little, then off.
        const k = clamp01(r.since / BACK);
        r.spring.x = -ease.out(k) * 0.16;
        if (r.since >= BACK) { r.state = 'run'; r.since = 0; r.v = 0; }
      } else if (r.state === 'run') {
        const left = r.stopAt - (this.t - this.began);
        // The one everybody waits for gets slow enough to be read.
        const long = this.waitOn === i;
        r.v = long && left < BRAKE ? CRAWL + (SPEED - CRAWL) * (Math.max(0, left) / BRAKE) ** 2 : Math.min(SPEED, r.v + SPEED * 9 * dt);
        r.spring.x = Math.min(0, r.spring.x + r.v * dt);
        if (r.spring.x >= 0) r.at -= r.v * dt;
        // The strip ends exactly at its time: the last pictures are the result.
        const go = !long ? left * SPEED : left > BRAKE ? (left - BRAKE) * SPEED + travel(BRAKE) : travel(Math.max(0, left));
        if (left <= 0) this.land(i);
        else r.at = go + Math.max(0, r.at - go) * Math.exp(-7 * dt);
      } else if (r.state === 'land') {
        r.spring.step(dt);
        if (r.spring.still) { r.state = 'still'; r.spring.snap(0); }
      }
    });
    for (const c of this.cars) { c.drop.step(dt); c.head.step(dt); c.look.step(dt); c.brake *= Math.exp(-5 * dt); c.beam = lerp(c.beam, c.beamTo, 1 - Math.exp(-10 * dt)); }
    for (const p of this.pops.values()) { p.s.step(dt); p.flash *= Math.exp(-6 * dt); }
    for (const s of this.stays.values()) { s.t += dt; s.s.step(dt); }
    if (this.tally) {
      const { tally } = this;
      const was = Math.floor((tally.t * 1000) / 55);
      tally.t += dt;
      const k = clamp01(tally.t / tally.dur);
      const v = Math.max(1, counted(0, tally.to, k));
      if (Math.floor((tally.t * 1000) / 55) !== was) this.cue('tick', k);
      this.line.now = [this.line.now[0], { text: `+${v.toLocaleString('en-US')}`, color: RED }];
      this.counts(v);
      if (k >= 1) { this.tally = null; this.cue('paid'); this.swing.kick(0.8); const f = this.next; this.next = null; f?.(); }
    }
    if (this.cycle && this.spin && (this.cycle.t -= dt) <= 0) {
      this.cycle = { t: 1.15, i: (this.cycle.i + 1) % this.spin.lines.length };
      this.light(this.spin.lines[this.cycle.i], 0.8);
    }
    if (this.title.dances) for (let i = 0; i < 5; i++) if (Math.sin(this.t * 7.5 + i * 1.3) > 0.995) this.cars[i].head.kick(-60);
    this.title.move(dt);
    this.feature.move(dt);
  }

  protected behind(g: CanvasRenderingContext2D, view: View): void { this.feature.behind(g, view); }
  protected draw(g: CanvasRenderingContext2D): void {
    const { stage, curtain, posters } = this.feature;
    const dark = this.shade * 0.82;
    this.title.behind(g);
    if (this.up.x < 0.99) {
      g.save();
      g.translate(0, -this.up.x * 330 + this.swing.x * 5);
      put(g, 'late-sign', 720, 405, { dark, color: this.shadeColor });
      this.drawBoard(g);
      this.drawBulbs(g);
      g.restore();
    }
    g.save();
    g.beginPath();
    g.rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    g.clip();
    if (this.lead >= 0) leader(g, this.lead);
    else {
      g.fillStyle = '#170c22';
      g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
      this.reels.forEach((r, i) => this.drawReel(g, r, i));
      this.reels.forEach((r, i) => { if (r.dim > 0.01) { g.fillStyle = `rgba(27,12,42,${r.dim})`; g.fillRect(cellX(i) - 3, GLASS.y, CELL.w + 6, GLASS.h); } });
      if (this.waitOn >= 0) this.drawTense(g);
      stage?.film(g);
    }
    // The frame's shadow lies on the film.
    const v = g.createLinearGradient(0, GLASS.y, 0, GLASS.y + 54); v.addColorStop(0, 'rgba(20,6,34,.62)'); v.addColorStop(1, 'rgba(20,6,34,0)');
    g.fillStyle = v; g.fillRect(GLASS.x, GLASS.y, GLASS.w, 54);
    const l = g.createLinearGradient(GLASS.x, 0, GLASS.x + 34, 0); l.addColorStop(0, 'rgba(20,6,34,.45)'); l.addColorStop(1, 'rgba(20,6,34,0)');
    g.fillStyle = l; g.fillRect(GLASS.x, GLASS.y, 34, GLASS.h);
    g.restore();
    g.save();
    // What stands out over the frame stays behind the curtain.
    if (curtain.there) { g.beginPath(); g.rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); g.clip(); }
    if (!this.title.full) { this.drawStays(g); this.drawPops(g); }
    curtain.draw(g);
    g.restore();
    this.title.draw(g);
    stage?.front(g);
    posters.draw(g);
    this.drawCars(g, dark);
    stage?.over(g);
    this.bits.draw(g);
    this.feature.draw(g);
    this.title.drawAmount(g);
  }

  private drawReel(g: CanvasRenderingContext2D, r: Reel, i: number): void {
    const x = cellX(i);
    const film = this.films[this.print] ?? this.films.color!;
    const off = r.state === 'run' || r.state === 'pull' ? r.at - r.spring.x : -r.spring.x;
    // `at` pictures are still to come: the strip hangs that much too high.
    const fast = clamp01((r.v - 9) / 8) * (r.state === 'run' ? 1 : 0);
    const n = r.strip.length;
    const first = Math.floor(off);
    for (let j = -1; j <= ROWS; j++) {
      const at = first + j;
      const s = r.strip[((at % n) + n) % n];
      const y = GLASS.y + (at - off) * CELL.h;
      if (y > GLASS.y + GLASS.h || y < GLASS.y - CELL.h - SMEAR) continue;
      if (fast < 1) g.drawImage(film.cell[s], x, y, CELL.w, CELL.h);
      if (fast > 0) { g.globalAlpha = fast; g.drawImage(film.rush[s], x, y - SMEAR / 2, CELL.w, CELL.h + SMEAR); g.globalAlpha = 1; }
    }
    if (r.state === 'land' || r.state === 'still') for (const [c, row] of this.claps) if (c === i) this.drawClap(g, x + CELL.w / 2, cellY(row) + CELL.h / 2 + r.spring.x * CELL.h, 1);
    if (r.glow > 0.02) { g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,214,150,${r.glow * 0.34})`; g.fillRect(x, GLASS.y, CELL.w, GLASS.h); g.globalCompositeOperation = 'source-over'; }
  }

  // The stick of the clapper: up, waits, falls.
  private drawClap(g: CanvasRenderingContext2D, x: number, y: number, k: number): void {
    const t = this.clap;
    const up = t < CLAP_AT ? ease.out3(clamp01(t / 0.1)) * (1 - ease.in3(clamp01((t - 0.14) / (CLAP_AT - 0.14)))) : Math.max(0, Math.sin((t - CLAP_AT) * 26)) * 0.16 * Math.exp(-(t - CLAP_AT) * 9);
    put(g, 'clapstick', x - 50 * k, y + (-29.4) * k + 2 * k, { s: k, rot: -0.62 * up });
  }

  private drawTense(g: CanvasRenderingContext2D): void {
    const i = this.waitOn;
    const beat = 0.5 + 0.5 * Math.sin(this.tense * 17);
    g.globalCompositeOperation = 'lighter';
    const x = cellX(i);
    const v = g.createLinearGradient(x - 30, 0, x + CELL.w, 0);
    v.addColorStop(0, 'rgba(255,190,110,0)'); v.addColorStop(0.16, `rgba(255,190,110,${0.18 + beat * 0.16})`); v.addColorStop(1, `rgba(255,190,110,${0.18 + beat * 0.16})`);
    g.fillStyle = v; g.fillRect(x - 30, GLASS.y, CELL.w + 33, GLASS.h);
    g.globalCompositeOperation = 'source-over';
  }

  private drawPops(g: CanvasRenderingContext2D): void {
    for (const [at, p] of this.pops) {
      if (p.s.x < 0.004 && p.s.to === 0) continue;
      const [c, row] = at.split(':').map(Number);
      const s = this.roll!.grid[c][row];
      const k = 1 + p.s.x * 0.13;
      const bob = p.s.to === 1 ? Math.sin(this.t * 9 - c * 0.7) * 1.6 : 0;
      const [x, y] = [cellX(c) + CELL.w / 2, cellY(row) + CELL.h / 2 + bob];
      const [w, h] = [PIC.w * k, PIC.h * k];
      if (p.s.x > 0.02) {
        g.fillStyle = 'rgba(20,6,34,.45)'; roundRect(g, x - w / 2 - 3, y - h / 2 + 4, w + 6, h + 9, 11); g.fill();
        const b = 4.5 * clamp01(p.s.x);
        g.fillStyle = '#fff3d6'; roundRect(g, x - w / 2 - b, y - h / 2 - b, w + b * 2, h + b * 2, 10); g.fill();
      }
      g.save(); roundRect(g, x - w / 2, y - h / 2, w, h, 7); g.clip(); g.drawImage(this.films.color!.picture[s], x - w / 2, y - h / 2, w, h); g.restore();
      if (s === 'wild') this.drawClap(g, x, y, k);
      if (p.flash > 0.02) { g.fillStyle = `rgba(255,248,226,${Math.min(0.9, p.flash)})`; roundRect(g, x - w / 2, y - h / 2, w, h, 7); g.fill(); }
      const stay = this.stays.get(at);
      if (stay) put(g, 'star-badge', x - w / 2 + 11, y - h / 2 + 10, { s: 0.95, rot: -0.12 });
    }
  }
  // The Wilds that stay: in color, whatever runs behind them.
  private drawStays(g: CanvasRenderingContext2D): void {
    const pic = this.films.color!.picture.wild;
    for (const { c, s, t } of this.stays.values()) {
      const [x, y] = mid(c);
      const [w, h] = [PIC.w * 1.03, PIC.h * 1.03];
      g.fillStyle = 'rgba(30,8,14,.5)'; roundRect(g, x - w / 2 - 2, y - h / 2 + 4, w + 5, h + 6, 9); g.fill();
      g.fillStyle = '#ffdf8e'; roundRect(g, x - w / 2 - 3.5, y - h / 2 - 3.5, w + 7, h + 7, 9); g.fill();
      g.save(); roundRect(g, x - w / 2, y - h / 2, w, h, 6); g.clip(); g.drawImage(pic, x - w / 2, y - h / 2, w, h); g.restore();
      this.drawClap(g, x, y, 1.03);
      const white = Math.exp(-t * 7);
      if (white > 0.03) { g.fillStyle = `rgba(255,248,226,${white * 0.8})`; roundRect(g, x - w / 2, y - h / 2, w, h, 6); g.fill(); }
      put(g, 'star-badge', x - w / 2 + 9, y - h / 2 + 8, { s: 0.95 * (1 + Math.max(-0.1, s.x) * 2.4), rot: -0.12 - s.x * 2.2, a: clamp01(1.3 - s.x) });
    }
  }

  private drawBoard(g: CanvasRenderingContext2D): void {
    const { now, was, t } = this.line;
    g.save();
    g.beginPath(); g.rect(BOARD.x, BOARD.y, BOARD.w, BOARD.h); g.clip();
    const line = (l: Line, y: (i: number) => number) => {
      g.font = `800 38px ${kitFont('text')}`;
      g.textBaseline = 'alphabetic';
      let i = 0;
      l.forEach((part, j) => {
        g.textAlign = 'left';
        g.letterSpacing = '1.6px';
        const w = g.measureText(part.text).width;
        let x = l.length === 1 ? 720 - w / 2 : j === 0 ? BOARD.x + 26 : BOARD.x + BOARD.w - 24 - w;
        g.fillStyle = part.color;
        for (const c of part.text) { const jit = ((c.charCodeAt(0) * 7 + i * 13) % 5) - 2; g.fillText(c, x, BOARD.y + 34.4 + jit * 0.32 + y(i)); x += g.measureText(c).width; i++; }
      });
      g.letterSpacing = '0px';
    };
    line(now, (i) => (1 - ease.back(clamp01((t - 0.05 - i * 0.014) / 0.2))) * -46);
    if (t < 0.6) line(was, (i) => ease.in(clamp01((t - i * 0.01) / 0.14)) * 50);
    g.restore();
  }

  private drawBulbs(g: CanvasRenderingContext2D): void {
    const T = this.lightsT;
    const n = bulbs.length;
    bulbs.forEach(([x, y], i) => {
      let on = 0;
      if (this.lights === 'idle') on = 0.55 + 0.45 * Math.sin(this.t * 1.7 + (i % 2) * Math.PI);
      else if (this.lights === 'run') on = 0.2 + 0.8 * Math.max(0, 1 - (((i - this.t * 34) % 6) + 6) % 6 / 3);
      else if (this.lights === 'tense') { const m = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2); on = clamp01(1.25 - Math.abs(m - ((1 - (this.tense * 2.1) % 1)) ) * 4); }
      else if (this.lights === 'out') on = T < 0.24 ? 0.05 : 0.6;
      else on = this.title.up ? (((i - Math.floor(this.t * 15)) % 3) + 3) % 3 === 0 ? 0.25 : 1 : Math.floor(T * 11) % 2 ? 0.35 : 1;
      if (level() === 'off') on = 0.8;
      if (on < 0.03) return;
      shine(g, '#ffb45c', x, y - 1, 26, on * 0.75);
      shine(g, '#fff3cf', x, y - 1, 11, on);
      g.fillStyle = `rgba(255,248,224,${on * 0.95})`; g.beginPath(); g.arc(x, y - 1, 5.4, 0, 7); g.fill();
    });
  }

  private drawCars(g: CanvasRenderingContext2D, dark: number): void {
    const color = this.shadeColor;
    this.cars.forEach((c, i) => {
      const { x, y } = CARS[i];
      const dy = c.drop.x;
      if (c.beam > 0.01) {
        const sway = Math.sin(this.t * 2.1 + i) * 0.1 + (2 - i) * 0.05;
        g.globalCompositeOperation = 'lighter';
        for (const s of [-1, 1]) {
          const [bx, by] = [x + s * 36, y - 60];
          const a = -Math.PI / 2 + s * 0.12 + sway;
          const v = g.createRadialGradient(bx, by, 10, bx, by, 430);
          v.addColorStop(0, `rgba(255,205,120,${0.24 * Math.min(1, c.beam)})`); v.addColorStop(1, 'rgba(255,170,90,0)');
          g.fillStyle = v; g.beginPath(); g.moveTo(bx, by); g.arc(bx, by, 430, a - 0.09, a + 0.09); g.fill();
        }
        g.globalCompositeOperation = 'source-over';
      }
      // On the road: a soft shadow that stays.
      g.fillStyle = 'rgba(27,12,42,.32)'; g.beginPath(); g.ellipse(x, y + 1, 66, 7, 0, 0, 7); g.fill();
      put(g, `fan-${i + 1}` as ArtName, x + c.look.x * 1.2, y - 93 + dy * 0.5 + c.head.x * 0.62 + Math.sin(this.t * 1.6 + i * 1.7) * 0.8, { rot: c.look.x * 0.02 + Math.sin(this.t * 1.1 + i) * 0.02, dark, color });
      const sq = dy * 0.0035;
      put(g, `car-${i + 1}` as ArtName, x, y + dy * 0.36, { sy: 1 - sq, sx: 1 + sq * 0.5, dark, color });
      const b = c.brake + (this.title.dances ? 0.4 + 0.4 * Math.sin(this.t * 15 + i * 2) : 0);
      if (b > 0.02) for (const s of [-1, 1]) shine(g, '#ff3a22', x + s * 47, y - 36 + dy * 0.36, 30, b * 0.95);
    });
  }
}
// The braking strip: its speed goes from full to a crawl, and how far it still gets.
const BRAKE = 0.62;
const CRAWL = 5.5;
const travel = (left: number): number => CRAWL * left + ((SPEED - CRAWL) * left ** 3) / (3 * BRAKE ** 2);
const CLAP_AT = 0.24;
const union = (lines: readonly (readonly Cell[])[]): Cell[] => [...new Map(lines.flat().map((c) => [key(c), c])).values()];
