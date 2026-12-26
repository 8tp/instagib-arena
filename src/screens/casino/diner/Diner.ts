// Blackjack at the diner's counter. The cook deals out of a napkin box; the bet lies there
// as bottle caps. What is dealt comes from outside, card by card.
import { kitFont, kitFontReady } from '../../../juice/kit-font';
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { art, bigNumber, loadArt, names, put, roundRect, shine, type ArtName } from '../art';
import { COURT_ART, drawCard, type Card } from '../cards';
import { Scene } from '../scene';
import { CAPS, COUNTER, DEALER, SHOE, THEIRS, YOURS } from './layout';

export type HandNo = 0 | 1 | 2; // the cook's, yours, and your second one after a split
type Lying = { card: Card; t: number; hidden: boolean; flip: number; hand: HandNo; rot: number; x: number; y: number; off?: number };
type Pose = 'idle' | 'deal' | 'win' | 'happy';
const FLY = 0.34;
const SIZE = 0.82;
const SPLIT = 134; // from the middle to each hand
export const WON = 'WON';

export class Diner extends Scene {
  private cards: Lying[] = [];
  private pose: { is: Pose; left: number } = { is: 'idle', left: 0 };
  private readonly nod = new Spring(0, 3.6, 0.32);
  private slips = [0, 1, 2].map(() => new Spring(0, 4.6, 0.4));
  private totals = ['', '', ''];
  private stamps: { hand: HandNo; word: string; s: Spring }[] = [];
  private bets = [0, 0, 0]; // what lies on each hand
  private one = 0; // … and what was bet at first
  private turn: HandNo = 1; // the hand being played, 0: none
  private two = false; // split
  private capDrop = new Spring(0, 5, 0.35);
  private won: { t: number; to: number; now: number; word: string; s: Spring } | null = null;
  onPay: ((v: number) => void) | null = null;

  async load(): Promise<void> {
    await Promise.all([loadArt([...names('dealer-'), ...names('num-'), ...COURT_ART, 'diner-back', 'diner-front', 'napkins', 'sauces', 'shake'] as ArtName[]), kitFontReady('text', 'A10')]);
  }
  get split(): boolean { return this.two; }
  count(hand: HandNo): number { return this.cards.filter((c) => c.hand === hand && c.off === undefined).length; }
  // A new round: what lay there slides off the counter.
  clear(bet: number): void {
    this.cards.forEach((c) => { c.off ??= 0; });
    this.totals = ['', '', ''];
    this.slips.forEach((s) => s.snap(0));
    this.won = null;
    this.stamps = [];
    this.two = false;
    this.turn = 1;
    this.one = bet;
    this.bets = [0, bet, 0];
    this.capDrop.x = -60;
    if (this.pose.is === 'happy') this.pose = { is: 'idle', left: 0 };
    this.cue('cap');
  }

  deal(hand: HandNo, card: Card, hidden = false): void {
    this.cards.push({ card, hand, hidden, t: 0, flip: 0, rot: this.bits.rnd(-0.045, 0.045), x: SHOE.x - 30, y: SHOE.y - 46 });
    this.act('deal', 0.32);
    this.nod.kick(12);
    this.cue('deal');
  }
  // The cook's second card, now that it may be known.
  show(card: Card): void { for (const c of this.cards) if (c.hidden) { c.card = card; c.hidden = false; } this.cue('flip'); }
  // Two of a kind: the second one goes over, and as much again lies on it.
  parts(): void {
    const c = this.cards.filter((k) => k.hand === 1 && k.off === undefined)[1];
    if (!c) return;
    c.hand = 2;
    this.two = true;
    this.bets = [0, this.one, this.one];
    this.slips[1].snap(0);
    this.capDrop.x = -60;
    this.cue('cap');
  }
  // Straight to how it stood, for a round that was open already.
  lay(hand: HandNo, card: Card, hidden = false): void {
    this.cards.push({ card, hand, hidden, t: 9, flip: hidden ? 0 : 1, rot: this.bits.rnd(-0.045, 0.045), x: NaN, y: NaN });
    if (hand === 2) this.two = true;
  }
  say(hand: HandNo, total: string): void { if (this.totals[hand] === total) return; this.totals[hand] = total; this.slips[hand].to = 1; this.slips[hand].kick(5); }
  plays(hand: HandNo): void { this.turn = hand; }
  lies(hand: HandNo, bet: number): void { if (this.bets[hand] === bet) return; this.bets[hand] = bet; this.capDrop.x = -60; this.cue('cap'); }
  stamp(hand: HandNo, word: string): void { const s = new Spring(0, 5, 0.4); s.to = 1; this.stamps.push({ hand, word, s }); if (word === 'BUST') this.cue('over'); }
  private act(is: Pose, left: number): void { this.pose = { is, left }; }
  lose(): void { this.turn = 0; this.act('win', 0.7); this.cue('nothing'); this.nod.kick(-16); }
  even(got: number): void { this.turn = 0; this.cue('back'); this.onPay?.(got); }
  win(got: number, word: string, step: number): void {
    this.turn = 0;
    this.won = { t: 0, to: got, now: 0, word, s: new Spring(0, 4, 0.4) };
    this.won.s.to = 1;
    this.act('happy', 9);
    this.shove(0, 50);
    this.punch(16);
    this.cue('win', step);
    this.bits.burst({ n: 40, x: YOURS.x, y: YOURS.y, spread: 120, speed: [160, 620], angle: -Math.PI / 2, cone: 1.3, colors: ['#ffc71f', '#fff1c4', '#ff5a34', '#4fd0c4'], size: [4, 9], life: [0.7, 1.4], g: 760, drag: 1 });
  }

  protected move(dt: number): void {
    this.nod.step(dt);
    this.capDrop.step(dt);
    this.slips.forEach((s) => s.step(dt));
    this.stamps.forEach((k) => k.s.step(dt));
    this.cards = this.cards.filter((c) => (c.off === undefined || (c.off += dt) < 0.3));
    if (this.pose.left > 0 && (this.pose.left -= dt) <= 0) this.pose = { is: 'idle', left: 0 };
    for (const c of this.cards) {
      const was = c.t;
      c.t += dt;
      if (was < FLY && c.t >= FLY) { this.cue('card', c.hand); this.shove(0, 12); }
      // Where it lies moves when others come; the way there is flown once.
      const [x, y] = this.spot(c);
      const k = c.t < FLY || Number.isNaN(c.x) ? 1 : 1 - Math.exp(-14 * dt);
      c.x = Number.isNaN(c.x) ? x : lerp(c.x, x, k);
      c.y = Number.isNaN(c.y) ? y : lerp(c.y, y, k);
      if (!c.hidden && c.t > FLY * 0.55) c.flip = Math.min(1, c.flip + dt / 0.2);
    }
    const w = this.won;
    if (w) {
      w.t += dt;
      w.s.step(dt);
      const v = Math.round(w.to * clamp01((w.t - 0.1) / 0.5));
      if (v !== w.now) { this.onPay?.(v - w.now); w.now = v; this.cue('tick'); }
    }
  }

  private base(hand: HandNo): { x: number; y: number } { return hand === 0 ? THEIRS : this.two ? { x: YOURS.x + (hand === 1 ? -SPLIT : SPLIT), y: YOURS.y } : YOURS; }
  private gap(hand: HandNo, n: number): number { return this.two && hand ? [84, 84, 70, 50, 40, 34][Math.min(n, 5)] : n > 6 ? 50 : n > 4 ? 62 : 84; }
  private spot(c: Lying): readonly [number, number] {
    const same = this.cards.filter((k) => k.hand === c.hand && (k.off === undefined) === (c.off === undefined));
    const i = same.indexOf(c);
    const base = this.base(c.hand);
    return [base.x + (i - (same.length - 1) / 2) * this.gap(c.hand, same.length), base.y + (i % 2) * 3];
  }

  protected draw(g: CanvasRenderingContext2D): void {
    // The cook stands between the wall and the counter.
    const breath = Math.sin(this.t * 1.7) * 1.6;
    const dark = g.createRadialGradient(DEALER.x + 26, 290, 20, DEALER.x + 26, 290, 150); dark.addColorStop(0, 'rgba(80,20,40,.55)'); dark.addColorStop(1, 'rgba(80,20,40,0)');
    g.fillStyle = dark; g.fillRect(DEALER.x - 130, 140, 310, 256);
    put(g, `dealer-${this.pose.is}` as ArtName, DEALER.x, 210 + breath + this.nod.x * 0.4, { rot: this.nod.x * 0.0022 });
    const f = art('diner-front' as ArtName);
    g.drawImage(f.img, 720 + f.x, 405 + f.y, f.w, f.h);
    // Light from the hatch on the counter, and the cook's shadow.
    const v = g.createLinearGradient(0, COUNTER.back, 0, COUNTER.back + 60); v.addColorStop(0, 'rgba(20,40,60,.42)'); v.addColorStop(1, 'rgba(20,40,60,0)');
    g.fillStyle = v; g.beginPath(); g.moveTo(240, COUNTER.back + 1); g.lineTo(1200, COUNTER.back + 1); g.lineTo(1214, COUNTER.back + 60); g.lineTo(226, COUNTER.back + 60); g.fill();
    const stand = (name: string, x: number, y: number, s: number, r = 60) => { g.fillStyle = 'rgba(16,44,58,.36)'; g.beginPath(); g.ellipse(x + 14, y + 1, r, r * 0.24, 0, 0, 7); g.fill(); put(g, name as ArtName, x, y, { s }); };
    stand('sauces', 344, 452, 0.92, 52);
    stand('shake', 440, 470, 0.86, 30);
    stand('napkins', SHOE.x, SHOE.y, 1.02, 82);
    this.drawCaps(g);
    for (const c of this.cards) {
      const e = ease.out3(clamp01(c.t / FLY));
      const back = c.hand ? 1 : 0.94;
      const gone = c.off === undefined ? 0 : ease.in(clamp01(c.off / 0.28));
      const mine = c.hand > 0 && c.hand === this.turn;
      const glow = this.won && c.hand && this.stamps.every((k) => k.hand !== c.hand || k.word === WON) ? 0.55 + 0.45 * Math.sin(this.t * 9) : this.two && mine && c.off === undefined ? 0.85 : 0;
      g.globalAlpha = 1 - gone;
      drawCard(g, c.card, lerp(SHOE.x - 30, c.x, e) - gone * 260, lerp(SHOE.y - 46, c.y, e), this.k, { s: SIZE * back, rot: lerp(-1.5, c.rot, e), flip: c.flip, high: Math.sin(Math.min(1, c.t / FLY) * Math.PI) * 42, glow });
      g.globalAlpha = 1;
    }
    for (const i of [0, 1, 2] as const) this.slip(g, i);
    for (const k of this.stamps) this.drawStamp(g, k.word, k.hand, k.s.x);
    this.bits.draw(g);
    const w = this.won;
    if (w) {
      const s = w.s.x;
      const x = this.two ? 1056 : 1000; // two hands take more room, and say themselves how they ended
      g.save(); g.translate(x, 524); g.rotate(-0.035); g.scale(this.two ? 0 : s, s);
      g.font = `400 58px ${kitFont('big')}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const wide = g.measureText(w.word).width / 2 + 34;
      g.fillStyle = 'rgba(27,12,42,.4)'; roundRect(g, -wide, -36 + 9, wide * 2, 76, 10); g.fill();
      g.fillStyle = '#b5341f'; roundRect(g, -wide, -36 + 5, wide * 2, 76, 10); g.fill();
      g.fillStyle = '#ff4d2e'; roundRect(g, -wide, -36, wide * 2, 74, 10); g.fill();
      g.fillStyle = '#fff3d6'; g.fillText(w.word, 0, 3);
      g.restore();
      shine(g, '#ffd48a', x, 612, 170 * s, 0.4);
      bigNumber(g, `+${Math.max(1, w.now).toLocaleString('en-US')}`, x, 613, 70 * s);
    }
  }
  // What a hand counts, on a slip from the cook's pad.
  private slipAt(i: HandNo): readonly [number, number] {
    const n = this.count(i);
    const { x, y } = this.base(i);
    return [x - ((n - 1) / 2) * this.gap(i, n) - (this.two && i ? 88 : 96), this.two && i ? y - 14 : y];
  }
  private slip(g: CanvasRenderingContext2D, i: HandNo): void {
    const s = this.slips[i].x;
    if (s < 0.02) return;
    const [x, y] = this.slipAt(i);
    g.save(); g.translate(x, y); g.rotate(-0.07 + (i ? 0.03 : 0)); g.scale(s, s);
    const [w, h] = [62, 62];
    g.fillStyle = 'rgba(16,44,58,.34)'; g.fillRect(-w / 2 + 4, -h / 2 + 6, w, h);
    g.fillStyle = '#fff3d6'; g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2); g.lineTo(w / 2, h / 2 - 5);
    for (let k = 0; k < 6; k++) g.lineTo(w / 2 - ((k + 0.5) * w) / 6, h / 2 + (k % 2 ? -5 : 1));
    g.lineTo(-w / 2, h / 2 - 5); g.fill();
    g.fillStyle = '#e5402c'; g.fillRect(-w / 2, -h / 2, w, 9);
    g.fillStyle = '#241630'; g.font = `800 ${[37, 37, 37, 30, 27, 22][this.totals[i].length]}px ${kitFont('text')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(this.totals[i], 0, 8);
    g.restore();
  }
  private drawCaps(g: CanvasRenderingContext2D): void {
    if (!this.one) return;
    const pile = (x0: number, y0: number, r: number, n: number) => {
      for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) {
        const [x, y] = [x0 + j * r * 2.2, y0 - (i * r) / 3 + (j === n - 1 ? Math.min(0, this.capDrop.x) * (1 + i * 0.5) : 0)];
        if (!i) { g.fillStyle = 'rgba(16,44,58,.36)'; g.beginPath(); g.ellipse(x + 7, y + r * 0.4, r * 1.15, r * 0.48, 0, 0, 7); g.fill(); }
        cap(g, x, y, r, i === 2 ? String(this.one) : '');
      }
    };
    if (!this.two) return pile(CAPS.x, CAPS.y, 27, Math.round(this.bets[1] / this.one));
    for (const i of [1, 2] as const) { const n = Math.round(this.bets[i] / this.one); const [x, y] = this.slipAt(i); pile(x - (n - 1) * 22, y + 62, 20, n); }
  }
  // Across the cards: how this hand ended.
  private drawStamp(g: CanvasRenderingContext2D, word: string, hand: HandNo, s: number): void {
    const { x, y } = this.base(hand);
    g.save(); g.translate(x, y + 30); g.rotate(-0.09); g.scale(s, s);
    g.font = `400 40px ${kitFont('big')}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(word).width / 2 + 18;
    const [paper, ink] = word === WON ? ['#ffc71f', '#241630'] : ['#fff3d6', '#5d3a52'];
    g.fillStyle = 'rgba(27,12,42,.42)'; roundRect(g, -w, -20, w * 2, 52, 7); g.fill();
    g.fillStyle = paper; roundRect(g, -w, -26, w * 2, 52, 7); g.fill();
    g.fillStyle = ink; g.fillText(word, 0, 2);
    g.restore();
  }
}

export function cap(g: CanvasRenderingContext2D, x: number, y: number, r: number, text: string): void {
  const crimp = (dy: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 84; i++) { const a = (i / 84) * Math.PI * 2; const q = r * (1 + 0.055 * Math.cos(a * 21)); g.lineTo(x + Math.cos(a) * q, y + dy + Math.sin(a) * q * 0.72); } g.fill(); };
  crimp(7, '#a85f00'); crimp(3.5, '#d98a10'); crimp(0, '#ffc71f');
  g.fillStyle = '#fff3d6'; g.beginPath(); g.ellipse(x, y - 0.5, r * 0.68, r * 0.49, 0, 0, 7); g.fill();
  if (!text) return;
  g.save(); g.translate(x, y); g.scale(1, 0.76); g.fillStyle = '#241630'; g.font = `800 ${r * (text.length > 2 ? 0.66 : 0.8)}px ${kitFont('text')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 1); g.restore();
}
