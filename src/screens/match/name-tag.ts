// The name over a player, as a picture for a sprite: the name in the player's
// own face, no box, and a small pointer in the robot's color. A dark edge keeps it
// readable on Lounge's white walls and Causeway's black sky alike. No three.js in
// here; src/game/name-tag.ts puts it into the world.
import { PAD_MARK } from '../../ui/pad-mark';

export type NameTagStyle = {
  font?: string; // a CSS font-family; the kit's text face without one
  fit?: number; // how large that font is drawn: 1 = as the kit's
  color?: string; // the name's own color
  pointer: string; // the robot's
  ours?: boolean; // team match: the mark in front of a teammate's name
  bot?: boolean; // run by the server: a small word says so
  pad?: boolean; // aims with a controller: a small one behind the name
  // In the world a color goes through the camera's curve, and half-dark over a
  // bright wall is nearly nothing. So there every color is turned first, and the edge is firmer.
  ink?: (color: string) => string;
  edge?: { soft: number; firm: number; wide: number };
};
// A shield, 16 x 18. Color alone wouldn't tell everybody whose side it is.
export const TEAM_MARK = 'M8 0 16 3v6c0 4.5-3 7.5-8 9C3 16.5 0 13.5 0 9V3Z';
// The two team colors, light enough to read as words on any map.
export const TEAM_WORDS = ['#ff8f7d', '#8cc3f5'] as const;

export const TAG_FONT = "'Sofia Sans Condensed', 'Arial Narrow', system-ui, sans-serif";
export const TAG_LETTER = 32; // the letters' size, and
export const TAG_HEIGHT = 64; // the whole picture's: one line and the pointer
export const TAG_TIP = 5; // the pointer's tip, from the bottom
const SHARP = 1.5; // drawn larger than that, for screens with many pixels

export function drawNameTag(name: string, { font, fit = 1, color = '#fbf0dc', pointer, ours, bot, pad, ink = (c) => c, edge = { soft: 0.28, firm: 0.72, wide: 4 } }: NameTagStyle): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (!g) return c;
  const face = `800 ${TAG_LETTER * fit}px ${font || TAG_FONT}`;
  const small = `800 21px ${TAG_FONT}`;
  g.font = small;
  const word = bot ? g.measureText('Bot').width + 7 : 0;
  g.font = face;
  const w = g.measureText(name).width;
  const mark = ours ? 27 : 0;
  const held = pad ? 32 : 0;
  const width = Math.max(28, w + mark + word + held) + 20;
  c.width = Math.ceil(width * SHARP);
  c.height = TAG_HEIGHT * SHARP;
  g.scale(SHARP, SHARP);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  const m = c.width / SHARP / 2;
  const x = m + (mark + word - held) / 2;
  g.strokeStyle = ink('#241630');
  const say = (text: string, at: number, how: string, fill: string) => {
    g.font = how;
    // The edge: soft and wide, then narrow and firm.
    g.globalAlpha = edge.soft;
    g.lineWidth = edge.wide + 5;
    g.strokeText(text, at, 34);
    g.globalAlpha = edge.firm;
    g.lineWidth = edge.wide;
    g.strokeText(text, at, 35);
    g.globalAlpha = 1;
    g.fillStyle = ink(fill);
    g.fillText(text, at, 34);
  };
  if (bot) say('Bot', x - w / 2 - word / 2 - 3, small, '#c6bcb1');
  say(name, x, face, color);
  const p = new Path2D(`M${m - 11} 46h22l-11 13Z`);
  if (ours) p.addPath(new Path2D(TEAM_MARK), new DOMMatrix([1.25, 0, 0, 1.25, x - w / 2 - word - mark + 1, 11]));
  g.globalAlpha = edge.firm;
  g.lineWidth = edge.wide;
  g.stroke(p);
  g.globalAlpha = 1;
  g.fillStyle = ink(pointer);
  g.fill(p);
  if (pad) {
    const h = new Path2D();
    h.addPath(new Path2D(PAD_MARK), new DOMMatrix([1.02, 0, 0, 1.02, x + w / 2 + 6, 9.7]));
    g.globalAlpha = edge.firm;
    g.stroke(h);
    g.globalAlpha = 1;
    g.fillStyle = ink(color);
    g.fill(h, 'evenodd');
  }
  return c;
}
