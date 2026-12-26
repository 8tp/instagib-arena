// Three reels, and what every machine with three reels does: they run, they stop one after
// the other, what pays is lifted and counted. The result is known before anything turns.
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { level } from '../../../juice/level';
import { kitFont, kitFontReady } from '../../../juice/kit-font';
import { bigNumber, loadArt, names, shine, type ArtName } from '../art';
import { BEAT, counted } from '../late-show/title';
import type { Cell } from '../late-show/rolls';
import { Scene } from '../scene';
import { Card } from './card';
import { BOARD, bulbs, CELL, cellX, cellY, GLASS, REELS, ROWS, seen } from './layout';
import type { Roll, TrioId } from './rolls';
import { lifted, LOOKS, makeStrip, SMEAR, type Strip } from './strip';

type G = CanvasRenderingContext2D;
type Reel = { strip: string[]; at: number; v: number; state: 'still' | 'pull' | 'run' | 'land'; since: number; stopAt: number; spring: Spring; glow: number; dim: number };
type Line = { text: string; color: string }[];
export type Colors = { ink: string; red: string; rim: string; dim: string; glow: string; back: string; rays: readonly [string, string, string]; big: string; pot: string };
const SPEED = 21; // pictures a second
const PACE = { first: 0.5, gap: 0.17 } as const;
const PULL = 0.1; // drawn back before it runs
const TIERS = { small: 1, good: 2, big: 3 }; // of a win, for its sound
const key = (c: Cell): string => `${c[0]}:${c[1]}`;
export const mid = (c: Cell): [number, number] => [cellX(c[0]) + CELL.w / 2, cellY(c[1]) + CELL.h / 2];
const LAMPS = bulbs.map(([x, y]) => seen(x, y, 90));

export abstract class Trio extends Scene {
  private strip: Strip | null = null;
  private reels: Reel[] = [];
  protected roll: Roll | null = null;
  private pops = new Map<string, { s: Spring; flash: number }>();
  private line: { now: Line; was: Line; t: number } = { now: [], was: [], t: 9 };
  private pot = 0;
  private lights: 'idle' | 'run' | 'win' | 'out' = 'idle';
  private lightsT = 0;
  private dimTo = 0;
  private began = 0;
  private tally: { to: number; t: number; dur: number; seen: number } | null = null;
  private cycle: { t: number; i: number } | null = null; // idle: one line after the other
  private lead = -1; // seconds since 3, 2, 1 began
  private counts = 0;
  protected readonly card: Card;
  onCount: ((more: number) => void) | null = null; // counted on the screen, since the last time
  onDone: (() => void) | null = null;

  constructor(readonly id: TrioId, protected readonly colors: Colors, private readonly more: readonly ArtName[]) {
    super();
    this.card = new Card(this, colors.rays);
    this.card.onCount = (v) => { this.onCount?.(v - this.counts); this.counts = v; };
  }
  // The machine's own part: what a stop, a win, a loss look like around the reels.
  protected abstract front(g: G): void; // under the letters
  protected over?(g: G): void; // over the reels
  protected abstract live(dt: number): void;
  protected abstract starts(): void;
  protected abstract stops(i: number): void;
  protected abstract pays(cells: readonly Cell[], i: number, tier: Roll['tier']): void; // the i-th column of a win
  protected abstract stand(tier: Roll['tier']): void; // the reels stand
  abstract party(k: number, x?: number, y?: number): void;

  async load(): Promise<void> {
    await Promise.all([loadArt([...names('big-'), ...names('num-'), ...Object.values(LOOKS[this.id]).map((l) => l.art), ...this.more]), kitFontReady('text', 'JACKPOT 0123')]);
  }
  protected ready(): void { this.strip = makeStrip(this.id, this.k); this.say(this.potLine(), true); }
  setPot(coins: number): void { this.pot = coins; if (this.line.now[0]?.text === 'JACKPOT') this.say(this.potLine(), true); }
  private potLine(): Line { return [{ text: 'JACKPOT', color: this.colors.ink }, { text: this.pot.toLocaleString('en-US'), color: this.colors.red }]; }
  rest(roll: Roll): void {
    this.roll = roll;
    this.reels = roll.grid.map((col) => ({ strip: [...col], at: 0, v: 0, state: 'still' as const, since: 0, stopAt: 0, spring: new Spring(0, 7, 0.36), glow: 0, dim: 0 }));
  }

  // ── One roll ──────────────────────────────────────────────────────────────
  begin(roll: Roll): void {
    this.forget();
    this.card.clear();
    this.card.onDone = null;
    this.tally = this.cycle = null;
    this.counts = 0;
    this.lead = -1;
    this.pops.clear();
    this.dimTo = this.shade = 0;
    this.roll = roll;
    this.began = this.t;
    if (this.line.now[0]?.text !== 'JACKPOT') this.say(this.potLine());
    this.lit('run');
    this.shove(0, 26);
    this.reels.forEach((r, i) => {
      const at = PACE.first + i * PACE.gap;
      Object.assign(r, { state: 'pull', since: -i * 0.022, stopAt: at, v: 0 });
      // The strip is the reel itself: what stands before the stop is what comes before it.
      const strip = roll.reels[i];
      r.strip = [...Array.from({ length: Math.ceil(at * SPEED) + ROWS + 6 }, (_, j) => strip[j % strip.length]), ...r.strip.slice(0, ROWS)];
      r.at = r.strip.length - ROWS; // counts down to 0
    });
    this.starts();
    this.cue('run');
  }
  private land(i: number): void {
    const r = this.reels[i];
    const roll = this.roll!;
    Object.assign(r, { state: 'land', at: 0, glow: 1 });
    r.strip.length = ROWS;
    r.spring.snap(0);
    r.spring.v = 2.5;
    this.cue('stop', i);
    this.shove(0, i === REELS - 1 ? 42 : 24);
    this.stops(i);
    if (this.id === 'overcharge' && roll.grid[i][1] === 'Z') { this.cue('clap'); this.pop([i, 1], 0.4); }
    if (i === REELS - 1) this.after(roll);
  }
  private after(roll: Roll): void {
    const { colors } = this;
    const { tier, won, jackpot } = roll;
    const cells = [...new Map(roll.lines.flat().map((c) => [key(c), c])).values()];
    const on = (): void => {
      if (jackpot) return this.jackpot(jackpot);
      if (roll.lines.length > 1) this.cycle = { t: 0, i: -1 };
      this.onDone?.();
    };
    this.stand(tier);
    if (tier === 'none') {
      // Short and friendly: the lights blink once.
      if (!jackpot) { this.lit('out'); this.cue('nothing'); this.later(0.45, () => this.lit('idle')); }
      for (const p of this.pops.values()) p.s.to = 0;
      this.later(jackpot ? 0.35 : 0.2, on);
      return;
    }
    if (tier === 'back') {
      // Something, but no more than was bet: said, not celebrated.
      this.lit('idle');
      cells.forEach((c) => this.pop(c, 0.45, 0));
      this.say([{ text: 'BACK', color: colors.ink }, { text: won.toLocaleString('en-US'), color: colors.ink }]);
      this.cue('back');
      this.onCount?.(won);
      this.later(jackpot ? 0.9 : 0.3, on);
      return;
    }
    const big = tier === 'big';
    this.cue('win', TIERS[tier]);
    this.lit('win');
    this.dimTo = 0.6;
    if (big) this.hold(0.09);
    const cols = [...new Set(cells.map(([c]) => c))].sort((a, b) => a - b);
    const from = big ? 0.2 : 0.05;
    cols.forEach((c, i) => this.later(from + i * 0.065, () => {
      const here = cells.filter(([k]) => k === c);
      here.forEach((at) => this.pop(at, 1));
      this.pays(here, i, tier);
      this.cue('special', i);
    }));
    const then = from + cols.length * 0.07;
    if (big) {
      this.card.onDone = () => { if (jackpot) this.later(1.2, () => { this.card.clear(); on(); }); else this.onDone?.(); };
      this.later(then + 0.34, () => { this.say([{ text: colors.big, color: colors.ink }, { text: 'BIG WIN', color: colors.red }]); this.card.show('big', won); });
      return;
    }
    this.say([{ text: 'YOU WIN', color: colors.ink }, { text: '+1', color: colors.red }]);
    this.later(then, () => { this.tally = { to: won, t: 0, dur: tier === 'good' ? 0.7 : 0.35, seen: 0 }; if (tier === 'good') this.party(0.35); });
    this.later(then + (tier === 'good' ? 0.7 : 0.35) + (jackpot ? 0.6 : 0.35), () => { this.dimTo = 0.22; on(); });
  }
  // Drawn beside the reels, so nothing on them says it: the light goes, 3, 2, 1.
  private jackpot(coins: number): void {
    this.counts = 0;
    for (const p of this.pops.values()) p.s.to = 0;
    this.lit('out');
    this.dimTo = 1;
    this.dark = 0.42;
    this.say([]);
    this.cue('dark');
    this.later(0.7, () => { this.lead = 0; });
    for (let i = 0; i < 3; i++) this.later(0.7 + i * BEAT, () => { this.cue('leader', i); this.shove(0, 30); this.counting(i); });
    this.later(0.7 + 3 * BEAT, () => {
      this.lead = -1;
      this.dark = 0;
      this.lit('win');
      this.stand('big');
      this.card.onDone = () => this.onDone?.();
      this.say([{ text: this.colors.pot, color: this.colors.ink }, { text: 'JACKPOT', color: this.colors.red }]);
      this.card.show('jackpot', coins);
    });
  }
  private dark = 0;
  protected abstract counting(i: number): void;

  private lit(l: typeof this.lights): void { this.lights = l; this.lightsT = 0; }
  private pop(c: Cell, k: number, flash = k): void {
    const p = this.pops.get(key(c)) ?? { s: new Spring(0, 4.4, 0.34), flash: 0 };
    p.s.to = k;
    p.flash = flash;
    this.pops.set(key(c), p);
  }
  private say(now: Line, atOnce = false): void { this.line = { was: this.line.now, now, t: atOnce ? 9 : 0 }; }

  protected move(dt: number): void {
    this.lightsT += dt;
    this.line.t += dt;
    this.shade = lerp(this.shade, this.dark, 1 - Math.exp(-3.6 * dt));
    if (this.lead >= 0) this.lead += dt;
    this.reels.forEach((r, i) => {
      r.since += dt;
      r.glow *= Math.exp(-7 * dt);
      r.dim = lerp(r.dim, this.dimTo, 1 - Math.exp(-14 * dt));
      if (r.state === 'pull') {
        r.spring.x = -ease.out(clamp01(r.since / PULL)) * 0.16;
        if (r.since >= PULL) Object.assign(r, { state: 'run', since: 0, v: 0 });
      } else if (r.state === 'run') {
        const left = r.stopAt - (this.t - this.began);
        r.v = Math.min(SPEED, r.v + SPEED * 9 * dt);
        r.spring.x = Math.min(0, r.spring.x + r.v * dt);
        if (r.spring.x >= 0) r.at -= r.v * dt;
        // The strip ends exactly at its time: the last pictures are the result.
        const go = left * SPEED;
        if (left <= 0) this.land(i);
        else r.at = go + Math.max(0, r.at - go) * Math.exp(-7 * dt);
      } else if (r.state === 'land') {
        r.spring.step(dt);
        if (r.spring.still) { r.state = 'still'; r.spring.snap(0); }
      }
    });
    for (const p of this.pops.values()) { p.s.step(dt); p.flash *= Math.exp(-6 * dt); }
    if (this.tally) {
      const { tally } = this;
      tally.t += dt;
      const k = clamp01(tally.t / tally.dur);
      const v = Math.max(1, counted(0, tally.to, k));
      this.line.now = [this.line.now[0], { text: `+${v.toLocaleString('en-US')}`, color: this.colors.red }];
      this.onCount?.(v - tally.seen);
      tally.seen = v;
      if (k >= 1) { this.tally = null; this.cue('paid'); }
    }
    if (this.cycle && (this.cycle.t -= dt) <= 0) {
      const { lines } = this.roll!;
      this.cycle = { t: 1.15, i: (this.cycle.i + 1) % lines.length };
      const now = new Set(lines[this.cycle.i].map(key));
      for (const [at, p] of this.pops) p.s.to = now.has(at) ? 0.8 : 0;
    }
    this.card.move(dt);
    this.live(dt);
  }

  protected draw(g: G): void {
    this.front(g);
    this.drawBoard(g);
    this.drawBulbs(g);
    g.save();
    g.beginPath(); g.rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); g.clip();
    g.fillStyle = this.colors.back; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    if (this.lead >= 0) this.drawLead(g);
    else {
      this.reels.forEach((r, i) => this.drawReel(g, r, i));
      // A reel is round: it goes away from the light above and below.
      const v = g.createLinearGradient(0, GLASS.y, 0, GLASS.y + GLASS.h);
      for (const [at, a] of [[0, 0.72], [0.12, 0.26], [0.3, 0], [0.7, 0], [0.88, 0.22], [1, 0.62]] as const) v.addColorStop(at, `rgba(24,8,36,${a})`);
      g.fillStyle = v; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
      this.reels.forEach((r, i) => { if (r.dim > 0.01) { g.globalAlpha = r.dim; g.fillStyle = this.colors.dim; g.fillRect(cellX(i) - 4, GLASS.y, CELL.w + 8, GLASS.h); g.globalAlpha = 1; } });
    }
    this.card.behind(g);
    g.restore();
    if (!this.card.full && this.lead < 0) this.drawPops(g);
    this.over?.(g);
    this.card.draw(g);
    this.bits.draw(g);
    this.card.drawAmount(g);
  }
  private drawReel(g: G, r: Reel, i: number): void {
    const strip = this.strip!;
    const x = cellX(i);
    const off = r.state === 'run' || r.state === 'pull' ? r.at - r.spring.x : -r.spring.x;
    const fast = clamp01((r.v - 9) / 8) * (r.state === 'run' ? 1 : 0);
    const n = r.strip.length;
    const first = Math.floor(off);
    for (let j = -1; j <= ROWS; j++) {
      const at = first + j;
      const s = r.strip[((at % n) + n) % n];
      const y = GLASS.y + (at - off) * CELL.h;
      if (y > GLASS.y + GLASS.h || y < GLASS.y - CELL.h - SMEAR) continue;
      if (fast < 1) g.drawImage(strip.cell[s], x, y, CELL.w, CELL.h);
      if (fast > 0) { g.globalAlpha = fast; g.drawImage(strip.rush[s], x, y - SMEAR / 2, CELL.w, CELL.h + SMEAR); g.globalAlpha = 1; }
    }
    if (r.glow > 0.02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = r.glow * 0.3; g.fillStyle = this.colors.glow; g.fillRect(x, GLASS.y, CELL.w, GLASS.h); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }
  private drawPops(g: G): void {
    for (const [at, p] of this.pops) {
      if (p.s.x < 0.02) continue;
      const [c, row] = at.split(':').map(Number);
      const [x, y] = mid([c, row]);
      lifted(g, this.strip!.picture[this.roll!.grid[c][row]], x, y + (p.s.to === 1 ? Math.sin(this.t * 9 - c * 0.7) * 1.6 : 0), p.s.x, p.flash, this.colors.rim);
    }
  }
  // 3, 2, 1 on the machine's own glass.
  private drawLead(g: G): void {
    const n = 3 - Math.floor(this.lead / BEAT);
    const k = (this.lead % BEAT) / BEAT;
    const [x, y] = [720, GLASS.y + GLASS.h / 2];
    shine(g, this.colors.glow, x, y, 260 * (1 - k * 0.3), 0.85 * (1 - k * 0.6));
    if (n < 1) return;
    g.strokeStyle = this.colors.rim; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.arc(x, y, 146, -Math.PI / 2, -Math.PI / 2 + (1 - k) * Math.PI * 2); g.stroke();
    bigNumber(g, String(n), x, y, 190 * (1 + Math.exp(-k * 14) * 0.3));
  }
  private drawBoard(g: G): void {
    const { now, was, t } = this.line;
    const [bx, by] = seen(BOARD.x, BOARD.y, 36);
    const [w] = [seen(BOARD.x + BOARD.w, 0, 36)[0] - bx];
    g.save();
    g.beginPath(); g.rect(bx, by, w, BOARD.h + 1); g.clip();
    g.font = `800 38px ${kitFont('text')}`;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '1.6px';
    const line = (l: Line, y: (i: number) => number) => {
      let i = 0;
      l.forEach((part, j) => {
        const wide = g.measureText(part.text).width;
        let x = l.length === 1 ? 720 - wide / 2 : j === 0 ? bx + 22 : bx + w - 20 - wide;
        g.fillStyle = part.color;
        for (const c of part.text) { g.fillText(c, x, by + 35 + (((c.charCodeAt(0) * 7 + i * 13) % 5) - 2) * 0.32 + y(i)); x += g.measureText(c).width; i++; }
      });
    };
    line(now, (i) => (1 - ease.back(clamp01((t - 0.05 - i * 0.014) / 0.2))) * -46);
    if (t < 0.6) line(was, (i) => ease.in(clamp01((t - i * 0.01) / 0.14)) * 50);
    g.restore();
    g.letterSpacing = '0px';
  }
  private drawBulbs(g: G): void {
    const T = this.lightsT;
    LAMPS.forEach(([x, y], i) => {
      let on: number;
      if (this.lights === 'idle') on = 0.55 + 0.45 * Math.sin(this.t * 1.7 + (i % 2) * Math.PI);
      else if (this.lights === 'run') on = 0.2 + 0.8 * Math.max(0, 1 - ((((i - this.t * 30) % 6) + 6) % 6) / 3);
      else if (this.lights === 'out') on = T < 0.24 || this.dark ? 0.05 : 0.6;
      else on = this.card.up ? ((((i - Math.floor(this.t * 12)) % 3) + 3) % 3 === 0 ? 0.3 : 1) : 0.7 + 0.3 * Math.sin(T * 26);
      if (level() === 'off') on = 0.8;
      if (on < 0.03) return;
      shine(g, '#ffb45c', x, y, 24, on * 0.7);
      shine(g, '#fff3cf', x, y, 10, on);
      g.fillStyle = `rgba(255,248,224,${on * 0.95})`; g.beginPath(); g.arc(x, y, 4.9, 0, 7); g.fill();
    });
  }
}
