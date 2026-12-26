// The Double Feature: three film reels, the curtain, two posters, a show of free rolls, The
// End. What every roll brings was drawn before the first one turns (`ShowPlan`).
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { kitFont } from '../../../juice/kit-font';
import { FILMS, TIMES_MOST, type Film } from '../../../game/casino/slots';
import { bigNumber, numberWidth, put, shine } from '../art';
import type { View } from '../scene';
import { Curtain } from './curtain';
import type { LateShow } from './LateShow';
import { CARS, CELL, cellX, cellY } from './layout';
import { CLOUD, Monster } from './monster';
import { POSTER, Posters } from './posters';
import type { Roll, ShowPlan } from './rolls';
import { spark, ticket } from './title';
import { Western } from './western';

type G = CanvasRenderingContext2D;
// 'pick' is the only one that waits, and only a press on a poster ends it.
export type Phase = 'off' | 'opening' | 'pick' | 'starting' | 'rolling' | 'ending';
const PACE = { first: 0.4, gap: 0.115, wait: 0.95 } as const;
const DESK = { rolls: [300, 750], total: [716, 748] } as const;
const NOTE = { x: 720, y: 560 } as const;
const HIT = 0.42; // the number from the clouds meets the coins

// How long the coins stand there before they fly: longer when it is a lot.
const goAt = (roll: Roll, bet: number): number => ((roll.times ?? 1) > 1 ? HIT + 0.1 : 0.3) + Math.min(0.36, (roll.coins / bet) * 0.05);
type Note = { base: number; coins: number; times: number; t: number; go: number; hit: boolean; s: Spring };

export class Feature {
  phase: Phase = 'off';
  readonly curtain = new Curtain();
  readonly posters = new Posters();
  stage: Western | Monster | null = null;
  private plan: ShowPlan | null = null;
  private picked: Film | null = null;
  private pickedAt = 0;
  private i = 0;
  private rolls = 0; // left, as shown
  private rollsS = new Spring(0, 5, 0.36);
  private reelTurn = new Spring(0, 1.6, 0.8);
  private total = 0;
  private tally: { from: number; to: number; t: number } | null = null;
  private totalS = new Spring(0, 5, 0.36);
  private desk = new Spring(0, 3.4, 0.6); // 0 = under the desk
  private note: Note | null = null;
  private plus: { n: number; t: number } | null = null;
  private cars = [0, 0, 0, 0, 0];

  constructor(private readonly m: LateShow) {}
  private to(phase: Phase): void { this.phase = phase; this.m.onPhase?.(phase); }

  // The film reels light up one after the other, the curtain closes, the cars turn their lamps on.
  open(roll: Roll, rolls: number): void {
    const { m } = this;
    this.to('opening');
    this.rolls = rolls;
    m.light([], 0);
    m.dimAll(0.7);
    roll.film.forEach((c, i) => m.later(0.12 + i * 0.34, () => { m.pop(c, 1.35); spark(m, cellX(c[0]) + CELL.w / 2, cellY(c[1]) + CELL.h / 2, 18); m.shove(0, 46 + i * 16); m.cue('reel', i); m.nod(c[0], -300); }));
    const at = 0.12 + roll.film.length * 0.34;
    m.later(at, () => { m.say([{ text: 'DOUBLE FEATURE', color: '#241630' }, { text: `${rolls} ROLLS`, color: '#e8412a' }]); m.lit('win'); m.cue('double-feature'); });
    m.later(at + 0.75, () => { m.posters(); this.curtain.draws(1, 0.95); m.gloomTo(0.6, '#0c0620'); m.cue('curtain'); });
    m.later(at + 1.7, () => { m.light([], 0); m.dimAll(0); m.lit('out'); });
    CARS.forEach((_, i) => m.later(at + 1.45 + i * 0.09, () => { this.cars[i] = 1; m.lamp(i, 0.55); m.nod(i, -70); m.cue('lamp', i); }));
    const ask = at + 2.1;
    m.later(ask, () => { m.say([{ text: 'PICK TONIGHT\u2019S FILM', color: '#241630' }]); m.lit('idle'); });
    FILMS.forEach((f, i) => m.later(ask + 0.1 + i * 0.16, () => { this.posters.drop(f); m.cue('poster', i); m.later(0.24, () => { m.shove(0, 26); this.posters.dust(m.bits, POSTER.x[f]); }); }));
    m.later(ask + 0.6, () => { m.rush = 1; this.to('pick'); });
  }
  look(f: Film | null): void { if (this.phase === 'pick' && this.posters.look(f)) this.m.cue('look'); }
  // Pressed. The server draws the show; `start` brings it.
  pick(f: Film): boolean {
    if (this.phase !== 'pick') return false;
    const { m } = this;
    this.picked = f;
    this.pickedAt = m.t;
    this.to('starting');
    this.posters.take(f);
    m.cue('pick');
    m.shove(0, 60);
    m.punch(12);
    m.later(0.16, () => this.posters.center());
    m.later(0.2, () => m.say([]));
    m.film(f);
    this.stage = f === 'western' ? new Western(m) : new Monster(m);
    if (this.stage instanceof Monster) this.stage.onThud = (hard) => m.jump(hard);
    return true;
  }
  start(plan: ShowPlan): void {
    // Nobody picked, and the server did.
    if (this.phase === 'pick' || plan.film !== this.picked) { this.phase = 'pick'; this.pick(plan.film); }
    const { m } = this;
    const stage = this.stage!;
    this.plan = plan;
    this.i = 0;
    this.rolls = plan.rolls;
    this.total = plan.first;
    this.tally = null;
    // The poster hangs in the light for a moment.
    m.later(Math.max(0, 0.85 - (m.t - this.pickedAt)), () => {
      stage.enter();
      stage.left(this.rolls, this.rolls);
      m.sign(false);
      m.world(1, stage.shade, stage.shadeColor);
      m.cue(`film-${stage.print}`);
      m.later(0.25, () => { this.posters.away(); m.cue('rope'); });
      m.later(0.55, () => { this.curtain.draws(0, 0.9); m.cue('curtain'); this.desk.to = 1; });
      this.cars.forEach((__, i) => m.later(0.8 + i * 0.05, () => { this.cars[i] = 0; m.lamp(i, 0); }));
      m.later(1.7, () => { m.rush = 1; this.to('rolling'); this.next(); });
    });
  }

  private next(): void {
    const { m, plan } = this;
    if (this.i >= plan!.list.length) { this.end(); return; }
    const roll = plan!.list[this.i];
    this.rolls -= 1;
    this.rollsS.kick(9);
    this.reelTurn.to += 1;
    this.stage!.left(this.rolls, Math.max(plan!.rolls, this.rolls));
    m.light([], 0);
    m.dimAll(0);
    m.spinTo(roll, PACE, () => this.landed(roll));
  }
  private landed(roll: Roll): void {
    const { m } = this;
    let at = 0.05;
    const fresh = (roll.stay ?? []).filter((c) => !m.stands(c));
    fresh.forEach((c, j) => m.later(0.26 + j * 0.15, () => { m.nail(c); (this.stage as Western).nailed(); }));
    if (fresh.length) at = 0.3 + fresh.length * 0.15;
    if (roll.coins > 0) {
      m.later(at, () => this.win(roll));
      at += goAt(roll, this.plan!.bet) + 0.3;
      const next = Math.min(TIMES_MOST, (roll.times ?? 0) + 1);
      if (this.stage instanceof Monster && this.i < this.plan!.list.length - 1) { const s = this.stage; m.later(at - 0.3, () => s.step(next)); at += next === roll.times ? 0.15 : next === TIMES_MOST ? 1 : 0.24; }
    } else at += 0.2;
    if (roll.more) { m.later(at, () => this.more(roll)); at += 1.75; }
    m.later(at, () => { m.rush = 1; this.i += 1; this.next(); });
  }
  private win(roll: Roll): void {
    const { m } = this;
    const cells = [...new Map(roll.lines.flat().map((c) => [c.join(), c] as const)).values()];
    const strong = roll.coins >= this.plan!.bet;
    m.dimAll(0.62);
    m.spread(cells, strong ? 12 : 5);
    this.stage!.won();
    const times = roll.times ?? 1;
    this.note = { base: Math.floor(roll.coins / times), coins: roll.coins, times, t: 0, go: goAt(roll, this.plan!.bet), hit: times === 1, s: new Spring(0, 4.6, 0.42) };
    this.note.s.to = 1;
    m.cue(strong ? 'show-win' : 'show-small', Math.min(1, roll.coins / this.plan!.bet / 20));
  }
  private more(roll: Roll): void {
    const { m } = this;
    m.dimAll(0.7);
    m.light([], 0);
    roll.film.forEach((c, i) => m.later(i * 0.17, () => { m.pop(c, 1.3); spark(m, cellX(c[0]) + CELL.w / 2, cellY(c[1]) + CELL.h / 2, 14); m.shove(0, 50); m.cue('reel', i); }));
    m.later(0.55, () => { this.plus = { n: roll.more!, t: 0 }; this.stage!.more(); m.cue('more'); m.punch(10); });
    for (let j = 0; j < roll.more!; j++) m.later(1.3 + j * 0.07, () => { this.rolls += 1; this.rollsS.kick(7); this.reelTurn.to -= 1; m.cue('tick', j / roll.more!); this.stage!.left(this.rolls, Math.max(this.plan!.rolls, this.rolls)); });
  }
  private end(): void {
    const { m, plan } = this;
    m.light([], 0);
    m.dimAll(0);
    this.stage!.end();
    const loud = plan!.won > plan!.bet;
    m.later(0.95, () => {
      m.rush = 1;
      this.to('ending');
      this.desk.to = 0;
      m.title.show(plan!.soldOut ? 'soldout' : 'end', plan!.won, { loud });
      if (loud) this.cars.forEach((_, i) => m.later(0.9 + i * 0.07, () => { this.cars[i] = 1; m.lamp(i, 1); m.cue('honk', i); }));
    });
  }
  // Counted: The End stays for a while, or until somebody presses.
  ended(): void { this.m.rush = 1; const { plan } = this; this.m.later(3.2, () => { if (this.plan === plan) this.close(); }); }
  close(): void {
    const { m, plan } = this;
    if (this.phase !== 'ending' || !plan) return;
    this.plan = null;
    this.cars.fill(0);
    m.title.leave();
    m.evening();
    this.stage = null;
    this.to('off');
    m.showOver(plan);
  }
  // A press anywhere: this step goes by faster. Never over the pick, never two at once.
  hurry(): void {
    if (this.phase === 'off' || this.phase === 'pick') return;
    if (this.phase === 'ending' && this.m.title.counted) { this.close(); return; }
    this.m.rush = 5;
  }

  move(dt: number): void {
    const { m } = this;
    this.curtain.move(dt);
    this.posters.move(dt);
    this.stage?.move(dt);
    this.cars.forEach((on, i) => { this.curtain.lamps[i] = lerp(this.curtain.lamps[i], on, 1 - Math.exp(-9 * dt)); });
    for (const s of [this.rollsS, this.reelTurn, this.totalS, this.desk]) s.step(dt);
    if (this.tally) {
      this.tally.t += dt;
      const k = clamp01(this.tally.t / 0.3);
      this.total = Math.round(lerp(this.tally.from, this.tally.to, k));
      if (k >= 1) this.tally = null;
    }
    const { note } = this;
    if (note) {
      note.t += dt;
      note.s.step(dt);
      if (!note.hit && note.t >= HIT) { note.hit = true; note.s.kick(11); m.cue('times', note.times); m.shove(-20, 70); spark(m, NOTE.x, NOTE.y, 16); }
      if (note.t >= note.go + 0.26) {
        this.tally = { from: this.total, to: Math.min(this.plan!.won, (this.tally?.to ?? this.total) + note.coins), t: 0 };
        this.totalS.kick(12);
        m.cue('bank');
        spark(m, DESK.total[0], DESK.total[1], 8);
        this.note = null;
      }
    }
    if (this.plus && (this.plus.t += dt) > 1.3) this.plus = null;
  }

  behind(g: G, view: View): void { this.stage?.behind(g, view); }
  // Over the desk, the cars and what flies.
  draw(g: G): void {
    const up = this.desk.x;
    if (up > 0.01) {
      const dy = (1 - up) * 120;
      g.save();
      g.beginPath(); g.rect(160, 560, 1120, 236); g.clip();
      const [rx, ry] = DESK.rolls;
      const k = 1 + this.rollsS.x * 0.05;
      put(g, 'film-reel', rx, ry + dy, { s: 0.74, rot: -this.reelTurn.x * 0.63 });
      const text = String(this.rolls);
      const w = numberWidth(text, 72);
      bigNumber(g, text, rx + 58 + w / 2, ry + dy + 1, 72 * k);
      g.font = `800 27px ${kitFont('text')}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff0dc';
      g.fillText(this.rolls === 1 ? 'roll left' : 'rolls left', rx + 70 + w, ry + dy + 19);
      ticket(g, this.total.toLocaleString('en-US'), DESK.total[0], DESK.total[1] + dy, 62 * (1 + this.totalS.x * 0.04), undefined, { rot: -0.015 });
      g.restore();
    }
    const { note, plus } = this;
    if (note) {
      const q = ease.in(clamp01((note.t - note.go) / 0.26));
      const [x, y] = [lerp(NOTE.x, DESK.total[0], q), lerp(NOTE.y, DESK.total[1], q) - Math.sin(q * Math.PI) * 46];
      ticket(g, `+${(note.hit ? note.coins : note.base).toLocaleString('en-US')}`, x, y, (note.hit && note.times > 1 ? 88 : 74) * Math.max(0, note.s.x) * (1 - q * 0.5), undefined, { rot: -0.03 });
      if (!note.hit) {
        const f = clamp01((note.t - HIT + 0.24) / 0.24);
        if (f > 0) { const e = ease.in(f); const [px, py] = [lerp(CLOUD.x, NOTE.x + 20, e), lerp(CLOUD.y, NOTE.y - 10, e) - Math.sin(e * Math.PI) * 60]; shine(g, '#dcff8a', px, py, 130, 0.7); bigNumber(g, `x${note.times}`, px, py, 96 + Math.sin(e * Math.PI) * 50); }
      }
    }
    if (plus) {
      const inn = ease.back(clamp01(plus.t / 0.22));
      const q = ease.in3(clamp01((plus.t - 0.62) / 0.3));
      const text = `+${plus.n}`;
      const [x, y] = [lerp(720, DESK.rolls[0] + 90, q), lerp(385, DESK.rolls[1], q)];
      if (plus.t < 0.92) { shine(g, '#ffd48a', x, y, 300 * inn * (1 - q), 0.8); bigNumber(g, text, x, y, lerp(210, 70, q) * inn); }
    }
  }
}
