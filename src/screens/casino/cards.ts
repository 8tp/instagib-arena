// The deck: our own faces, plain enough to be read at a glance. Court cards are robots.
import { kitFont } from '../../juice/kit-font';
import { rankOf, suitOf } from '../../game/casino/cards';
import { canvasOf, put, roundRect, type ArtName } from './art';

export type Suit = 's' | 'h' | 'd' | 'c';
export type Card = `${'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K'}${Suit}`;
// The server's number for it (src/game/casino/cards.ts).
export const faceOf = (c: number): Card => `${(['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const)[rankOf(c)]}${(['c', 'd', 'h', 's'] as const)[suitOf(c)]}`;
type G = CanvasRenderingContext2D;
export const CARD_W = 124;
export const CARD_H = 172;
const INK = '#241630';
const RED = '#e2391f';

export function suit(g: G, s: Suit, x: number, y: number, r: number, color?: string): void {
  g.save();
  g.translate(x, y);
  g.scale(r, r);
  g.fillStyle = color ?? (s === 'h' || s === 'd' ? RED : INK);
  g.beginPath();
  if (s === 'd') { g.moveTo(0, -1); g.quadraticCurveTo(0.34, -0.36, 0.76, 0); g.quadraticCurveTo(0.34, 0.36, 0, 1); g.quadraticCurveTo(-0.34, 0.36, -0.76, 0); g.quadraticCurveTo(-0.34, -0.36, 0, -1); }
  if (s === 'h') { g.moveTo(0, 0.95); g.bezierCurveTo(-0.5, 0.45, -0.95, 0.15, -0.95, -0.36); g.bezierCurveTo(-0.95, -0.98, -0.2, -1.04, 0, -0.42); g.bezierCurveTo(0.2, -1.04, 0.95, -0.98, 0.95, -0.36); g.bezierCurveTo(0.95, 0.15, 0.5, 0.45, 0, 0.95); }
  if (s === 's') { g.moveTo(0, -1); g.bezierCurveTo(0.45, -0.5, 0.95, -0.2, 0.95, 0.24); g.bezierCurveTo(0.95, 0.74, 0.32, 0.8, 0.12, 0.42); g.quadraticCurveTo(0.14, 0.8, 0.38, 0.98); g.lineTo(-0.38, 0.98); g.quadraticCurveTo(-0.14, 0.8, -0.12, 0.42); g.bezierCurveTo(-0.32, 0.8, -0.95, 0.74, -0.95, 0.24); g.bezierCurveTo(-0.95, -0.2, -0.45, -0.5, 0, -1); }
  if (s === 'c') { g.arc(0, -0.5, 0.43, 0, 7); g.closePath(); g.moveTo(0.95, 0.2); g.arc(0.5, 0.2, 0.43, 0, 7); g.closePath(); g.moveTo(-0.07, 0.2); g.arc(-0.5, 0.2, 0.43, 0, 7); g.closePath(); g.rect(-0.2, -0.2, 0.4, 0.5); g.moveTo(0.1, 0.2); g.quadraticCurveTo(0.12, 0.8, 0.38, 0.98); g.lineTo(-0.38, 0.98); g.quadraticCurveTo(-0.12, 0.8, -0.1, 0.2); }
  g.fill();
  g.restore();
}

// Where the signs of a number card stand, in columns -1..1 and rows -1..1.
const PIPS: Record<string, readonly (readonly [number, number])[]> = {
  '2': [[0, -1], [0, 1]], '3': [[0, -1], [0, 0], [0, 1]], '4': [[-1, -1], [1, -1], [-1, 1], [1, 1]], '5': [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  '6': [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]], '7': [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  '8': [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
  '9': [[-1, -1], [1, -1], [-1, -0.34], [1, -0.34], [0, 0], [-1, 0.34], [1, 0.34], [-1, 1], [1, 1]],
  '10': [[-1, -1], [1, -1], [0, -0.66], [-1, -0.34], [1, -0.34], [-1, 0.34], [1, 0.34], [0, 0.66], [-1, 1], [1, 1]],
};
const COURT: Record<string, readonly [ArtName, string, string]> = { J: ['court-j' as ArtName, '#ffc56b', '#ffd894'], Q: ['court-q' as ArtName, '#7cc9bb', '#9adbcd'], K: ['court-k' as ArtName, '#f7a38b', '#ffbfa6'] };

function face(card: Card | 'back', k: number): HTMLCanvasElement {
  const [w, h] = [CARD_W, CARD_H];
  return canvasOf(w, h, k, (g) => {
    roundRect(g, 0, 0, w, h, 11);
    g.clip();
    g.fillStyle = '#fff8ea';
    g.fillRect(0, 0, w, h);
    if (card === 'back') {
      g.fillStyle = '#e5402c'; roundRect(g, 7, 7, w - 14, h - 14, 7); g.fill(); g.clip();
      g.strokeStyle = '#ff7350'; g.lineWidth = 7;
      for (let i = -4; i < 14; i++) { g.beginPath(); g.moveTo(i * 22, h); g.lineTo(i * 22 + 98, 0); g.stroke(); }
      g.fillStyle = '#fff3d6'; g.beginPath(); g.arc(w / 2, h / 2, 30, 0, 7); g.fill();
      g.fillStyle = '#e5402c'; g.beginPath(); for (const [x, y] of [[0.12, -0.66], [-0.42, 0.12], [-0.06, 0.12], [-0.14, 0.66], [0.42, -0.14], [0.05, -0.14]]) g.lineTo(w / 2 + x * 34, h / 2 + y * 34); g.fill();
      return;
    }
    const s = card.slice(-1) as Suit;
    const r = card.slice(0, -1);
    const color = s === 'h' || s === 'd' ? RED : INK;
    const corner = () => {
      g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `800 ${r === '10' ? 31 : 36}px ${kitFont('text')}`; g.letterSpacing = r === '10' ? '-1.5px' : '0px';
      g.fillText(r, 20, 36); suit(g, s, 20, 50.5, 9.5);
    };
    if (COURT[r]) {
      const [art, back, sun] = COURT[r];
      g.save();
      roundRect(g, 37, 12, w - 48, h - 24, 7); g.clip();
      g.fillStyle = back; g.fillRect(0, 0, w, h);
      g.fillStyle = sun; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(75, 96); g.arc(75, 96, 160, a, a + Math.PI / 12); g.fill(); }
      put(g, art, 74, 102, { s: 0.98 });
      g.restore();
    } else if (r === 'A') suit(g, s, w / 2 + 8, h / 2 + 8, 40);
    else for (const [x, y] of PIPS[r]) suit(g, s, 76 + x * 24, h / 2 + y * 58, r.length > 1 || Number(r) > 6 ? 12 : 14);
    corner();
  });
}
const faces = new Map<string, HTMLCanvasElement>();
export function cardFace(card: Card | 'back', k: number): HTMLCanvasElement {
  const key = `${card}@${k.toFixed(2)}`;
  let c = faces.get(key);
  if (!c) faces.set(key, (c = face(card, k)));
  return c;
}
export const COURT_ART = ['court-j', 'court-q', 'court-k'] as ArtName[];

// `flip` 0 = back, 1 = face. A thick edge and a soft shadow that says how high it is.
export function drawCard(g: G, card: Card, x: number, y: number, k: number, o: { s?: number; rot?: number; flip?: number; high?: number; glow?: number } = {}): void {
  const { s = 1, rot = 0, flip = 1, high = 0, glow = 0 } = o;
  const [w, h] = [CARD_W * s, CARD_H * s];
  const turn = Math.abs(Math.cos(flip * Math.PI));
  const sx = Math.max(0.03, flip >= 1 || flip <= 0 ? 1 : turn);
  g.save();
  g.translate(x + 5 + high * 0.5, y + 6 + high * 0.9); g.rotate(rot); g.scale(sx, 1);
  g.globalAlpha *= 0.34 / (1 + high * 0.02);
  g.fillStyle = '#1b0c2a'; roundRect(g, -w / 2 - high * 0.05, -h / 2, w + high * 0.1, h + high * 0.06, 12 * s); g.fill();
  g.restore();
  g.save();
  g.translate(x, y - high); g.rotate(rot); g.scale(sx, 1);
  if (glow > 0.01) { g.fillStyle = `rgba(255,199,31,${glow})`; roundRect(g, -w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 15 * s); g.fill(); }
  g.fillStyle = '#cdb99c'; roundRect(g, -w / 2, -h / 2 + 3.4 * s, w, h, 11 * s); g.fill();
  g.drawImage(cardFace(flip >= 0.5 ? card : 'back', k), -w / 2, -h / 2, w, h);
  g.restore();
}
