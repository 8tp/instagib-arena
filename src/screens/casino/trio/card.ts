// A big win or the jackpot on Popcorn and Overcharge: letters fall in front of the reels, and
// the coins are counted under them.
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { put, shine, type ArtName } from '../art';
import type { Scene } from '../scene';
import { counted, ticket } from '../late-show/title';
import { GLASS } from './layout';

type G = CanvasRenderingContext2D;
export type Host = Scene & { party(k: number, x?: number, y?: number): void };
const FALL = 0.11;
const KIND = { big: { all: 1.02, dur: 1.35, size: 84, y: 474, words: 'BIG WIN', step: 92, s: 0.98 }, jackpot: { all: 1.1, dur: 2.65, size: 100, y: 480, words: 'JACKPOT!', step: 106, s: 1.04 } } as const;

export class Card {
  private is: { t: number; kind: keyof typeof KIND } | null = null;
  private letters: { c: ArtName; x: number; y: number; rot: number; at: number; hit: boolean }[] = [];
  private count: { to: number; t: number; last: number; done: boolean } | null = null;
  private readonly digits = Array.from({ length: 9 }, () => new Spring(0, 7, 0.4));
  private readonly amount = new Spring(0, 4.6, 0.4);
  private beat = 0;
  onCount: ((v: number) => void) | null = null;
  onDone: (() => void) | null = null;
  constructor(private readonly m: Host, private readonly rays: readonly [string, string, string]) {}
  get up(): boolean { return !!this.is; }
  get full(): boolean { return !!this.is && this.is.t > 0.2; }

  clear(): void { this.is = this.count = null; this.letters = []; this.amount.snap(0); }
  show(kind: keyof typeof KIND, coins: number): void {
    const { m } = this;
    const { words, step, all } = KIND[kind];
    this.clear();
    this.is = { t: 0, kind };
    this.beat = 0;
    m.cue('whoosh');
    [...words].forEach((c, i) => {
      if (c === ' ') return;
      const k = i - (words.length - 1) / 2;
      this.letters.push({ c: `big-${c === '!' ? 'mark' : c}` as ArtName, x: 722 + k * step, y: 316 + k * k * 3.4, rot: k * 0.05, at: 0.36 + i * 0.075, hit: false });
    });
    m.later(all, () => { this.amount.to = 1; this.amount.v = 6; this.count = { to: coins, t: 0, last: 0, done: false }; m.party(1); });
  }
  move(dt: number): void {
    const { m, is, count } = this;
    if (!is) return;
    is.t += dt;
    this.letters.forEach((l, i) => {
      if (l.hit || is.t < l.at + FALL) return;
      l.hit = true;
      m.cue('slam', i);
      m.shove((l.x - 720) * 0.05, 58);
      m.punch(9);
      m.party(0.12, l.x, l.y + 50);
    });
    this.amount.step(dt);
    for (const d of this.digits) d.step(dt);
    if (count && !count.done) {
      count.t += dt;
      const k = clamp01(count.t / KIND[is.kind].dur);
      const v = counted(0, count.to, k);
      if (v !== count.last) {
        const [a, b] = [String(count.last).padStart(8, ' '), String(v).padStart(8, ' ')];
        for (let i = 0; i < 6; i++) if (a[i] !== b[i]) this.digits[i].x = Math.max(this.digits[i].x, 0.5);
        count.last = v;
        this.onCount?.(v);
      }
      if (k >= 1) {
        count.done = true;
        m.cue('final');
        for (const d of this.digits) d.x = 1;
        this.amount.kick(9);
        m.punch(34);
        m.shove(0, 90);
        m.party(1.4);
        this.onDone?.();
      }
    } else if (count && (this.beat += dt) >= 0.42) { this.beat -= 0.42; m.party(0.05); }
  }
  // Inside the frame: the light behind the letters.
  behind(g: G): void {
    if (!this.is) return;
    const { t } = this.is;
    const [night, ray, warm] = this.rays;
    const k = ease.out(clamp01(t / 0.2));
    const [cx, cy] = [720, 400];
    g.save();
    g.beginPath(); g.arc(cx, GLASS.y + GLASS.h / 2, 20 + 360 * k, 0, 7); g.clip();
    g.fillStyle = night; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    g.fillStyle = ray;
    for (let i = 0; i < 14; i++) { const a = t * 0.24 + (i / 14) * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 480, a, a + Math.PI / 14); g.fill(); }
    shine(g, warm, cx, cy - 40, 400 * (1 + Math.sin(t * 7.5) * 0.04), 0.75);
    g.restore();
  }
  draw(g: G): void {
    if (!this.is) return;
    const { t, kind } = this.is;
    const { s } = KIND[kind];
    for (const l of this.letters) {
      const q = clamp01((t - l.at) / FALL);
      if (q <= 0) continue;
      const e = ease.in3(q);
      const since = Math.max(0, t - l.at - FALL);
      const squash = q < 1 ? 0 : Math.exp(-since * 11) * Math.cos(since * 34) * 0.16;
      const jig = this.count?.done ? Math.sin(t * 7.5 - l.x * 0.008) * 4 : 0;
      put(g, l.c, l.x, l.y + (q < 1 ? 0 : jig), { s: s * lerp(2.3, 1, e), sx: 1 + squash, sy: 1 - squash, rot: l.rot + (1 - e) * 0.3, a: clamp01(q * 2.4) });
    }
  }
  // Over everything that flies.
  drawAmount(g: G): void {
    if (!this.is) return;
    const { size, y } = KIND[this.is.kind];
    if (this.count && this.amount.x > 0.02) ticket(g, `+${Math.max(1, this.count.last).toLocaleString('en-US')}`, 720, y, size * this.amount.x, (i) => this.digits[i]?.x ?? 0);
  }
}
