// What fills the whole screen: a big win, the jackpot, The End. Letters fall into place,
// then the coins are counted on a torn ticket.
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { kitFont } from '../../../juice/kit-font';
import { bigNumber, names, numberWidth, put, roundRect, shine, type ArtName } from '../art';
import { Fireworks } from '../fireworks';
import type { Scene } from '../scene';
import { figure, PIC, poster, type Sym } from './film';
import { GLASS } from './layout';

type G = CanvasRenderingContext2D;
export type Kind = 'big' | 'jackpot' | 'end' | 'soldout';
export const KERNELS: readonly ArtName[] = names('crumb-');
const LETTER = 0.11;
const NIGHT = '#3b1c4f';
const CARDS: Record<Kind, { all: number; dur: number; size: number; y: number }> = {
  big: { all: 0.98, dur: 1.35, size: 86, y: 566 }, jackpot: { all: 1.1, dur: 2.6, size: 104, y: 520 }, end: { all: 1.25, dur: 1.5, size: 104, y: 498 }, soldout: { all: 1.35, dur: 2.4, size: 112, y: 498 },
};
export type Host = Scene & { cheer(k: number): void };

export class Title {
  private is: { t: number; kind: Kind; from: readonly [number, number]; sym: Sym; coins: number; loud: boolean } | null = null;
  private letters: { c: ArtName; x: number; y: number; rot: number; s: number; at: number; hit: boolean }[] = [];
  private readonly star = new Spring(1, 2.6, 0.52);
  private count: { to: number; t: number; dur: number; done: boolean; last: number } | null = null;
  private readonly digits = Array.from({ length: 9 }, () => new Spring(0, 7, 0.4));
  private readonly amount = new Spring(0, 4.6, 0.4);
  private readonly rockets = new Fireworks();
  private beatT = 0;
  private fade = 0;
  onCount: ((v: number) => void) | null = null;
  onDone: (() => void) | null = null;

  constructor(private readonly m: Host) {}
  get up(): boolean { return !!this.is; }
  get full(): boolean { return !!this.is && this.is.t > 0.2; } // nothing of the reels is left to see
  get counted(): boolean { return !!this.count?.done; }
  get dances(): boolean { return this.counted && !!this.is?.loud; }

  clear(): void { this.is = null; this.letters = []; this.count = null; this.amount.snap(0); this.fade = 0; }
  leave(): void { this.fade = 0.001; }

  // `loud`: more came back than was bet.
  show(kind: Kind, coins: number, o: { from?: readonly [number, number]; sym?: Sym; loud?: boolean } = {}): void {
    const { m } = this;
    this.clear();
    const loud = o.loud ?? true;
    this.is = { t: 0, kind, from: o.from ?? [720, 385], sym: o.sym ?? 'sheriff', coins, loud };
    this.star.snap(1);
    this.beatT = 0;
    const card = CARDS[kind];
    if (kind === 'big' || kind === 'jackpot') {
      m.cue('whoosh');
      m.later(0.2, () => { this.star.to = 0; this.star.v = -2.4; m.cheer(1); m.cue('hero'); });
    } else m.cue('iris');
    const word = (w: string, x: number, y: number, step: number, s: number, tilt: number, at: number, bow = 0) => [...w].forEach((ch, i) => {
      if (ch === ' ') return;
      const k = i - (w.length - 1) / 2;
      this.letters.push({ c: `big-${ch === '!' ? 'mark' : ch}` as ArtName, x: x + k * step, y: y + k * step * Math.tan(tilt) + k * k * bow, rot: tilt + k * bow * 0.02, s, at: at + i * 0.075, hit: false });
    });
    if (kind === 'big') { word('BIG', 402, 388, 100, 1.06, -0.09, 0.42); word('WIN', 1038, 388, 100, 1.06, 0.09, 0.72); }
    else if (kind === 'jackpot') word('JACKPOT!', 724, 214, 102, 0.98, 0, 0.42, 3.6);
    else word(kind === 'end' ? 'THE END' : 'SOLD OUT', 720, 316, 106, kind === 'end' ? 1.04 : 1.02, 0, 0.62, 2.2);
    m.later(card.all, () => {
      this.amount.to = 1; this.amount.v = 6;
      this.count = { to: coins, t: 0, dur: loud ? card.dur : 0.4, done: false, last: 0 };
      if (loud) this.corn(kind === 'big' ? 90 : 150, 0.9);
    });
    if (kind === 'jackpot' || kind === 'soldout') for (let i = 0; i < 16; i++) m.later(0.3 + i * 0.27, () => this.rockets.fire(m.bits.rnd(120, 1320), m.bits.rnd(60, 250), m.bits));
  }
  corn(n: number, delay: number): void {
    for (const s of [-1, 1]) this.m.bits.burst({ n: n / 2, x: 720 + s * 470, y: 600, spread: 60, speed: [380, 1100], angle: -Math.PI / 2 - s * 0.42, cone: 0.4, art: KERNELS, size: [0.6, 1.3], grow: 0.9, life: [1.4, 2.3], g: 1250, drag: 0.35, delay });
  }

  move(dt: number): void {
    const { m, is } = this;
    this.rockets.step(dt, m.bits, (n) => m.cue(n));
    if (!is) return;
    is.t += dt;
    if (this.fade && (this.fade += dt) > 0.4) { this.clear(); return; }
    if (is.t > 0.2) this.star.step(dt);
    for (const l of this.letters) if (!l.hit && is.t >= l.at + LETTER) {
      l.hit = true;
      m.cue('slam', this.letters.indexOf(l));
      m.shove((l.x - 720) * 0.05, is.loud ? 62 : 24);
      if (!is.loud) continue;
      m.punch(9);
      m.bits.burst({ n: 9, x: l.x, y: l.y + 40, spread: 40, speed: [160, 620], angle: -Math.PI / 2, cone: 1.5, art: KERNELS, size: [0.5, 1], grow: 0.8, life: [0.9, 1.7], g: 1150 });
      spark(m, l.x, l.y + 60, 7);
    }
    this.amount.step(dt);
    for (const d of this.digits) d.step(dt);
    const { count } = this;
    if (count && !count.done) {
      count.t += dt;
      const k = clamp01(count.t / count.dur);
      const v = counted(0, count.to, k);
      if (v !== count.last) {
        const [a, b] = [String(count.last).padStart(8, ' '), String(v).padStart(8, ' ')];
        for (let i = 0; i < 6; i++) if (a[i] !== b[i]) this.digits[i].x = Math.max(this.digits[i].x, 0.5);
        if (is.loud && Math.floor((count.t * 1000) / 55) !== Math.floor(((count.t - dt) * 1000) / 55)) m.cue('tick', k);
        count.last = v;
        this.onCount?.(v);
      }
      if (k >= 1) {
        count.done = true;
        if (is.loud) {
          m.cue('final');
          for (const d of this.digits) d.x = 1;
          this.amount.kick(9);
          m.punch(34);
          m.shove(0, 90);
          this.corn(130, 0.05);
          m.cheer(2);
        } else m.cue('paid-back');
        this.onDone?.();
      }
    }
    // Heads and cars keep dancing while it is up.
    if (this.amount.to && is.loud && (this.beatT += dt) >= 0.42) { this.beatT -= 0.42; m.cheer(0.3); }
  }

  behind(g: G): void { this.rockets.draw(g); }
  draw(g: G): void {
    if (!this.is) return;
    const { t, from, kind, sym } = this.is;
    const was = g.globalAlpha;
    if (this.fade) g.globalAlpha = 1 - clamp01(this.fade / 0.35);
    g.save();
    if (kind === 'end' || kind === 'soldout') this.iris(g, t, kind === 'soldout');
    else {
      // The last picture grows until it is the screen.
      const k = ease.in3(clamp01(t / 0.2));
      const [w, h] = [lerp(PIC.w * 1.13, GLASS.w, k), lerp(PIC.h * 1.13, GLASS.h, k)];
      const [x, y] = [lerp(from[0], GLASS.x + GLASS.w / 2, k), lerp(from[1], GLASS.y + GLASS.h / 2, k)];
      roundRect(g, x - w / 2, y - h / 2, w, h, 7 * (1 - k));
      g.clip();
      if (k < 1) {
        const c = Math.max(w / PIC.w, h / PIC.h);
        poster(g, sym, x - (PIC.w * c) / 2, y - (PIC.h * c) / 2, PIC.w * c, PIC.h * c);
        figure(g, sym, x, y, c);
      } else {
        const [cx, cy] = [720, 470];
        g.fillStyle = NIGHT; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
        const n = 16;
        for (let i = 0; i < n; i++) { const a = t * 0.22 + (i / n) * Math.PI * 2; g.fillStyle = '#8b2f57'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 800, a, a + Math.PI / n); g.fill(); }
        const pulse = 1 + Math.sin(t * 7.5) * 0.05;
        shine(g, '#ff9a4a', cx, cy - 60, 520 * pulse, 0.85);
        shine(g, '#ffd48a', cx, cy - 90, 250 * pulse, 0.7);
        const white = 1 - clamp01((t - 0.2) / 0.22);
        if (white > 0) { g.fillStyle = `rgba(255,246,222,${white})`; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); }
      }
    }
    g.restore();
    if (t > 0.2) {
      if (kind === 'big' || kind === 'jackpot') this.hero(g, t, kind);
      this.word(g, t);
    }
    g.globalAlpha = was;
  }
  // The hero stands behind the lower edge and reaches over the upper one.
  private hero(g: G, t: number, kind: Kind): void {
    g.save();
    g.beginPath(); g.rect(0, 0, 1440, GLASS.y + GLASS.h); g.clip();
    const hop = this.counted ? Math.abs(Math.sin(t * 7.5)) * 9 : 0;
    const sq = clamp01(this.amount.v / 40) * 0.12;
    put(g, this.counted ? 'star-sheriff-2' : 'star-sheriff', 722, GLASS.y + GLASS.h - (kind === 'big' ? 282 : 180) + this.star.x * 380 - hop, { s: kind === 'big' ? 1.02 : 1.06, sx: 1 - sq, sy: 1 + sq, rot: Math.sin(t * 3.7) * 0.014 });
    g.restore();
  }
  // The picture closes to a point, as old films do; then the last card.
  private iris(g: G, t: number, sold: boolean): void {
    g.beginPath(); g.rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); g.clip();
    const [x, y] = [720, GLASS.y + GLASS.h / 2];
    const r = 520 * (1 - ease.in(clamp01(t / 0.5)));
    if (r > 0.5) { g.beginPath(); g.rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); g.arc(x, y, r, 0, Math.PI * 2, true); g.fillStyle = '#150a1e'; g.fill(); g.strokeStyle = 'rgba(255,240,214,.5)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); return; }
    g.fillStyle = sold ? '#7c1f3a' : '#1d1030'; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    if (sold) for (let i = 0; i < 16; i++) { const a = t * 0.22 + (i / 16) * Math.PI * 2; g.fillStyle = '#a53346'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 700, a, a + Math.PI / 16); g.fill(); }
    shine(g, sold ? '#ff9a4a' : '#a4506e', x, y - 20, 470, 0.7);
    g.strokeStyle = '#f7e3bd'; g.lineWidth = 3; roundRect(g, GLASS.x + 18, GLASS.y + 16, GLASS.w - 36, GLASS.h - 32, 16); g.stroke();
    g.lineWidth = 1.2; roundRect(g, GLASS.x + 25, GLASS.y + 23, GLASS.w - 50, GLASS.h - 46, 11); g.stroke();
  }
  private word(g: G, t: number): void {
    for (const l of this.letters) {
      const q = clamp01((t - l.at) / LETTER);
      if (q <= 0) continue;
      const e = ease.in3(q);
      const since = Math.max(0, t - l.at - LETTER);
      const squash = Math.exp(-since * 11) * Math.cos(since * 34) * 0.16 * (q >= 1 ? 1 : 0);
      const jig = this.dances ? Math.sin(t * 7.5 - l.x * 0.008) * 4 : 0;
      if (q < 1) put(g, l.c, l.x, l.y, { s: l.s * lerp(2.3, 1, e), rot: l.rot + (1 - e) * 0.3, a: clamp01(q * 2.4) });
      else {
        const a = g.globalAlpha;
        g.globalAlpha = a * 0.3; g.fillStyle = '#1b0c2a'; g.beginPath(); g.ellipse(l.x + 6, l.y + 74, 46, 7, l.rot, 0, 7); g.globalAlpha = a;
        put(g, l.c, l.x, l.y + jig, { s: l.s, sx: 1 + squash, sy: 1 - squash, rot: l.rot });
      }
    }
  }
  // Over the cars and everything that flies.
  drawAmount(g: G): void {
    if (!this.is || !this.count || this.amount.x < 0.02) return;
    const { size, y } = CARDS[this.is.kind];
    const was = g.globalAlpha;
    if (this.fade) g.globalAlpha = 1 - clamp01(this.fade / 0.35);
    ticket(g, `${this.is.kind === 'big' || this.is.kind === 'jackpot' ? '+' : ''}${Math.max(1, this.count.last).toLocaleString('en-US')}`, 720, y, size * this.amount.x, (i) => this.digits[i]?.x ?? 0);
    g.globalAlpha = was;
  }
}
// Faster and faster, then it stops dead.
export const counted = (from: number, to: number, k: number): number => Math.round(lerp(from, to, k < 1 ? k * 0.12 + k ** 2.4 * 0.88 : 1));

export function spark(m: Scene, x: number, y: number, n: number): void {
  m.bits.burst({ n, x, y, spread: 60, speed: [90, 330], colors: ['#fff1c4', '#ffc71f', '#ff8a3c'], size: [2.4, 5], life: [0.25, 0.6], drag: 3, glow: 4 });
}
// A number on a torn ticket.
export function ticket(g: G, text: string, x: number, y: number, size: number, bump?: (i: number) => number, o: { rot?: number; color?: string } = {}): void {
  if (size < 1) return;
  const w = numberWidth(text, size);
  g.save();
  g.translate(x, y);
  g.rotate(o.rot ?? -0.02);
  const [hw, hh] = [w / 2 + size * 0.42, size * 0.64];
  g.fillStyle = 'rgba(27,12,42,.4)'; torn(g, 0, size * 0.08, hw, hh, size * 0.17); g.fill();
  g.fillStyle = '#c0341f'; torn(g, 0, size * 0.047, hw, hh, size * 0.17); g.fill();
  g.fillStyle = o.color ?? '#432d57'; torn(g, 0, 0, hw, hh, size * 0.17); g.fill();
  g.strokeStyle = 'rgba(255,214,150,.4)'; g.lineWidth = 2; torn(g, 0, 0, hw - size * 0.08, hh - size * 0.08, size * 0.17); g.stroke();
  bigNumber(g, text, 0, 0, size, { bump });
  g.restore();
}
function torn(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x - w, y - h); g.lineTo(x + w, y - h); g.lineTo(x + w, y - r); g.arc(x + w, y, r, -Math.PI / 2, Math.PI / 2, true); g.lineTo(x + w, y + h); g.lineTo(x - w, y + h); g.lineTo(x - w, y + r); g.arc(x - w, y, r, Math.PI / 2, -Math.PI / 2, true); g.closePath();
}

// The strip before every film: 3, 2, 1. `t` in seconds, BEAT for each number.
export const BEAT = 0.62;
export function leader(g: G, t: number): void {
  const n = 3 - Math.floor(t / BEAT);
  const k = (t % BEAT) / BEAT;
  const [x, y] = [720, GLASS.y + GLASS.h / 2];
  g.save();
  g.beginPath(); g.rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h); g.clip();
  g.fillStyle = '#e4d6b8'; g.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
  g.fillStyle = 'rgba(70,48,62,.42)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 700, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.fill();
  g.strokeStyle = '#3a2a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(GLASS.x, y); g.lineTo(GLASS.x + GLASS.w, y); g.moveTo(x, GLASS.y); g.lineTo(x, GLASS.y + GLASS.h); g.stroke();
  g.lineWidth = 6; for (const r of [148, 126]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
  if (n >= 1) {
    const s = 1 + Math.exp(-k * 14) * 0.3;
    g.translate(x, y + 8); g.scale(s, s);
    g.font = `800 232px ${kitFont('big')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#d8391f'; g.fillText(String(n), 0, 0);
  }
  g.restore();
}
