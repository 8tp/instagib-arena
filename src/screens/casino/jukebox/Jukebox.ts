// Video poker as a jukebox: the hands are the song titles, held cards stay up, lights bubble
// through the glass. Which cards come is decided elsewhere.
import { kitFont, kitFontReady } from '../../../juice/kit-font';
import { clamp01, ease, lerp, Spring } from '../../../juice/spring';
import { amount } from '../../../juice/level';
import { bigNumber, loadArt, names, put, roundRect, shine, type ArtName } from '../art';
import { COURT_ART, drawCard, type Card } from '../cards';
import { Scene } from '../scene';
import { ARCH, CARD, cardX, HANDS, KEY, tubePoint, TUBES } from './layout';

export type Hand = readonly [string, number];
type Slot = { card: Card | null; held: boolean; lit: boolean; out: boolean; y: Spring; flip: number; key: Spring }; // y: -1 = down in the slot, 0 = there; no card: its back
const COLORS = ['#ff5a34', '#ff8f3c', '#ffc71f', '#ff9a4a', '#f0567a', '#fff1c4'];
// The glass: a warm tube outside, a cooler one inside.
const GLASS = [['#ff5a34', '#ff8f3c', '#ffbe3c', '#ff8f3c', '#e8486a'], ['#2f9b93', '#58c4b2', '#ffd27a', '#58c4b2', '#2f9b93']].map((l) => l.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))));

export class Jukebox extends Scene {
  hands: readonly Hand[] = [];
  private slots: Slot[] = Array.from({ length: 5 }, () => ({ card: null, held: false, lit: false, out: false, y: new Spring(0, 4.2, 0.5), flip: 0, key: new Spring(0, 6, 0.4) }));
  private live = false; // the keys do something now
  private hit = -1; // the hand that counts now
  private hitS = new Spring(0, 5, 0.4);
  private party = 0;
  private bubbles = Array.from({ length: 46 }, () => ({ k: 0, v: 0, r: 0, tube: 0, side: 1, w: 0 }));
  private won: { t: number; to: number; now: number; big: boolean; s: Spring } | null = null;
  onPay: ((v: number) => void) | null = null;

  async load(): Promise<void> {
    await Promise.all([loadArt([...COURT_ART, 'key-up', 'key-held', ...names('num-')] as ArtName[]), kitFontReady('text', 'HOLD')]);
    this.bubbles.forEach((b, i) => Object.assign(b, { k: this.bits.rnd(), v: this.bits.rnd(0.05, 0.13), r: this.bits.rnd(2.4, 6.4), tube: i % 2, side: i % 4 < 2 ? 1 : -1, w: this.bits.rnd(0, 6.3) }));
  }
  // Down with the old one, up with the new one.
  private swap(i: number, card: Card, wait: number): void {
    const s = this.slots[i];
    this.later(wait, () => { s.y.to = -1.1; });
    this.later(wait + 0.16, () => { Object.assign(s, { card, flip: 0, lit: false, out: false }); s.y.snap(-1.1); s.y.to = 0; this.cue('card', i); });
  }
  deal(cards: readonly Card[]): void {
    this.won = null;
    this.hit = -1;
    this.party = 0;
    this.live = false;
    this.slots.forEach((s, i) => { s.held = false; s.key.to = 0; this.swap(i, cards[i], i * 0.085); });
  }
  // Straight to how it stood, for a round that was open already.
  lay(cards: readonly Card[]): void { this.slots.forEach((s, i) => { s.card = cards[i]; s.flip = 1; }); this.live = true; }
  keys(live: boolean): void { this.live = live; }
  toggle(i: number): void {
    const s = this.slots[i];
    s.held = !s.held;
    s.key.to = s.held ? 1 : 0;
    s.key.kick(6);
    s.y.to = s.held ? 0.1 : 0;
    s.y.kick(s.held ? 1.4 : -0.6);
    this.cue(s.held ? 'hold' : 'let-go', i);
  }
  get held(): number[] { return this.slots.flatMap((s, i) => (s.held ? [i] : [])); }
  mark(hand: number): void { this.hit = hand; this.hitS.x = 0; this.hitS.to = 1; this.hitS.kick(4); this.cue('strip', 8 - hand); }
  // Those not held go; how long it takes until the last one is there.
  draw5(cards: readonly Card[], held: readonly number[]): number {
    this.live = false;
    let n = 0;
    this.slots.forEach((s, i) => { s.held = held.includes(i); s.key.to = s.held ? 1 : 0; if (!s.held) this.swap(i, cards[i], n++ * 0.11); });
    return n ? 0.55 + n * 0.11 : 0.2;
  }
  // The cards that make the hand, brighter than the others.
  private show(cards: readonly number[]): void {
    this.slots.forEach((s, i) => this.later(i * 0.06, () => { const on = cards.includes(i); s.held = false; s.key.to = 0; s.lit = on; s.out = !on; s.y.to = on ? 0.06 : 0; if (on) s.y.kick(2); }));
  }
  // No more than was bet: said, not celebrated.
  back(hand: number, cards: readonly number[], got: number): void { this.mark(hand); this.show(cards); this.cue('back'); this.onPay?.(got); }
  lose(): void { this.hit = -1; this.show([]); this.cue('nothing'); }
  win(hand: number, cards: readonly number[], got: number, step: number): void {
    this.mark(hand);
    this.party = 1;
    this.won = { t: 0, to: got, now: 0, big: step > 2, s: new Spring(0, 4, 0.4) };
    this.won.s.to = 1;
    this.shove(0, 60);
    this.punch(20);
    this.later(0.2, () => this.cue('win', step)); // after the note of the hand
    this.show(cards);
    this.bits.burst({ n: 60, x: 720, y: 330, spread: 300, speed: [200, 680], angle: -Math.PI / 2, cone: 1.4, colors: COLORS, size: [4, 10], life: [0.8, 1.6], g: 640, drag: 1 });
  }

  protected move(dt: number): void {
    this.hitS.step(dt);
    for (const s of this.slots) {
      s.y.step(dt);
      s.key.step(dt);
      if (s.card && s.y.x > -0.45 && s.y.to >= 0) s.flip = Math.min(1, s.flip + dt / 0.2);
    }
    if (amount() > 0) for (const b of this.bubbles) { b.k += b.v * dt * (1 + this.party * 2.2); if (b.k > 0.5) b.k -= 0.5; }
    const w = this.won;
    if (w) { w.t += dt; w.s.step(dt); const v = Math.round(w.to * clamp01((w.t - 0.1) / 0.8) ** 1.6); if (v !== w.now) { this.onPay?.(v - w.now); w.now = v; this.cue('tick'); if (v === w.to && w.big) this.cue('final'); } }
  }

  protected draw(g: CanvasRenderingContext2D): void {
    this.drawTubes(g);
    this.drawStrips(g);
    // Cards rise out of the slot; what is below its edge can't be seen.
    g.save();
    g.beginPath(); g.rect(300, 0, 840, CARD.y + CARD.h / 2 + 8); g.clip();
    this.slots.forEach((s, i) => {
      const out = clamp01(-s.y.x);
      const y = CARD.y + out * (CARD.h + 24) - Math.max(0, s.y.x) * 110;
      g.globalAlpha = s.out ? 0.55 : 1;
      if (out < 0.99) drawCard(g, s.card ?? 'As', cardX(i), y, this.k, { flip: s.flip, high: s.held || s.lit ? 3 : 0, glow: this.party && s.lit ? 0.5 + 0.5 * Math.sin(this.t * 10 - i) : s.held ? 0.9 : 0, rot: 0 });
      g.globalAlpha = 1;
    });
    g.restore();
    this.slots.forEach((s, i) => {
      const [x, y] = [cardX(i), KEY.y];
      const on = s.held;
      if (on) shine(g, '#ff8a2c', x, y, 88, 0.4);
      put(g, (on ? 'key-held' : 'key-up') as ArtName, x, y, { s: 1 + s.key.v * 0.0016 });
      g.font = `800 25px ${kitFont('text')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = on ? '#241630' : this.live ? '#7a5a6a' : 'rgba(122,90,106,.45)';
      g.fillText('HOLD', x, y + (on ? 3.5 : -1.5));
    });
    this.bits.draw(g);
    const w = this.won;
    if (w) { g.fillStyle = `rgba(60,14,30,${0.5 * Math.min(1, w.s.x)})`; roundRect(g, 336, 598, 768, 82, 4); g.fill(); shine(g, '#ffb45c', 720, 630, 300 * w.s.x, 0.6); g.save(); g.translate(720, 628); g.rotate(-0.03); bigNumber(g, `+${Math.max(1, w.now).toLocaleString('en-US')}`, 0, 0, 104 * w.s.x); g.restore(); }
  }

  private drawTubes(g: CanvasRenderingContext2D): void {
    const path = (inset: number) => {
      const [rx, ry] = [ARCH.rx - inset, ARCH.ry - inset];
      g.beginPath(); g.moveTo(ARCH.x - rx, ARCH.foot - 14); g.lineTo(ARCH.x - rx, ARCH.y); g.ellipse(ARCH.x, ARCH.y, rx, ry, 0, Math.PI, Math.PI * 2); g.lineTo(ARCH.x + rx, ARCH.foot - 14);
    };
    g.lineCap = 'round';
    TUBES.forEach((inset, j) => {
      const c = g.createLinearGradient(0, 14, 0, ARCH.foot);
      const shift = this.t * (this.party ? 0.9 : 0.1) + j * 0.35;
      for (let i = 0; i <= 5; i++) { const q = (i / 5 + shift) % 1; c.addColorStop(i / 5, mix(j, q)); }
      path(inset); g.globalAlpha = 0.34; g.globalCompositeOperation = 'lighter'; g.strokeStyle = c; g.lineWidth = 34; g.stroke();
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; path(inset); g.lineWidth = 18; g.stroke();
      path(inset); g.strokeStyle = 'rgba(255,250,235,.22)'; g.lineWidth = 11; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = 2.6; path(inset + 5.4 * (j ? 1 : 1)); g.stroke();
    });
    for (const b of this.bubbles) {
      const k = b.side > 0 ? b.k : 1 - b.k;
      const [x, y] = tubePoint(TUBES[b.tube] + Math.sin(b.k * 60 + b.w) * 2.6, k);
      const a = clamp01(b.k * 14) * clamp01((0.5 - b.k) * 10);
      g.globalAlpha = a; g.fillStyle = 'rgba(255,252,240,.5)'; g.beginPath(); g.arc(x, y, b.r, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.3; g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x - b.r * 0.3, y - b.r * 0.35, b.r * 0.26, 0, 7); g.fill(); g.globalAlpha = 1;
    }
  }

  private drawStrips(g: CanvasRenderingContext2D): void {
    const cols = 3;
    const rows = Math.ceil(this.hands.length / cols);
    const [w, h] = [(HANDS.w - 8 * (cols - 1)) / cols, (HANDS.h - 6 * (rows - 1)) / rows];
    this.hands.forEach(([name, pays], i) => {
      const on = i === this.hit;
      const k = on ? this.hitS.x : 0;
      const [x, y] = [HANDS.x + Math.floor(i / rows) * (w + 8), HANDS.y + (i % rows) * (h + 6)];
      g.save(); g.translate(x + w / 2, y + h / 2); g.scale(1 + k * 0.06, 1 + k * 0.1);
      if (on) shine(g, '#ffb43c', 0, 0, 150, 0.5);
      g.fillStyle = on ? (this.party && Math.floor(this.t * 9) % 2 ? '#fff1c4' : '#ffc71f') : '#fff3d6'; roundRect(g, -w / 2, -h / 2, w, h, 5); g.fill();
      g.fillStyle = on ? '#c67c00' : '#e5402c'; g.fillRect(-w / 2 + 6, h / 2 - 7.5, w - 12, 2.6);
      g.textBaseline = 'middle'; g.fillStyle = '#241630'; g.textAlign = 'left'; g.font = `800 20.5px ${kitFont('text')}`; g.fillText(name, -w / 2 + 11, -2.5);
      g.textAlign = 'right'; g.font = `800 23px ${kitFont('text')}`; g.fillStyle = on ? '#241630' : '#d5361f'; g.fillText(String(pays), w / 2 - 11, -2.5);
      g.restore();
    });
  }
}
function mix(tube: number, q: number): string {
  const l = GLASS[tube];
  const at = q * l.length;
  const [a, b] = [l[Math.floor(at) % l.length], l[(Math.floor(at) + 1) % l.length]];
  const k = ease.inOut(at % 1);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(',')})`;
}
