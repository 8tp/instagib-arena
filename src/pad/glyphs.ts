// The buttons, drawn by us: a flat cap like a key's, with a letter, a shape or its place.
// Three families; a pad nobody knows gets Xbox's letters. No maker's marks.
import { padNow, type PadFamily, type PadModel, type PadSign } from './now';
import { actionsOf, at, type PadAction, type PadBinds, type PadButton } from './settings';

const LETTERS: Record<PadFamily, Partial<Record<PadButton, string>>> = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', ls: 'L', rs: 'R' },
  playstation: { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', ls: 'L', rs: 'R' },
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', ls: 'L', rs: 'R' }, // by place: A is at the right
};
// What only some have: the word, the letters, and what it looks like. By the model, whatever
// symbols were chosen.
type Back = 'leftBack' | 'rightBack' | 'left' | 'right' | 'small' | 'pill';
type Extra = readonly [word: string, letters: string, how: Back];
const EXTRAS: Record<PadModel, readonly [Extra, Extra, Extra, Extra] | readonly [Extra, Extra, Extra]> = {
  '': [['Left SL', 'SL', 'left'], ['Left SR', 'SR', 'right'], ['Right SL', 'SL', 'left'], ['Right SR', 'SR', 'right']], // a pair of Joy-Con
  elite: [['Paddle 1', 'P1', 'rightBack'], ['Paddle 2', 'P2', 'rightBack'], ['Paddle 3', 'P3', 'leftBack'], ['Paddle 4', 'P4', 'leftBack']],
  edge: [['Left Fn', 'Fn', 'pill'], ['Right Fn', 'Fn', 'pill'], ['Left back button', 'L', 'leftBack'], ['Right back button', 'R', 'rightBack']],
  switch2: [['GL', 'GL', 'leftBack'], ['GR', 'GR', 'rightBack'], ['C', 'C', 'small']],
};
const extra = (b: PadButton): Extra | undefined => (b[0] === 'p' ? EXTRAS[padNow.model][Number(b[1]) - 1] : undefined);
export const PAD_WORDS: Record<PadFamily, Partial<Record<PadButton, string>>> = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', view: 'View', menu: 'Menu', home: 'Guide', touch: 'Share' },
  playstation: { a: 'Cross', b: 'Circle', x: 'Square', y: 'Triangle', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', view: 'Create', menu: 'Options', home: 'PS', touch: 'Touchpad' },
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', view: 'Minus', menu: 'Plus', home: 'Home', touch: 'Capture' },
};
const PLACES: Partial<Record<PadButton, string>> = {
  ls: 'Left stick click', rs: 'Right stick click', up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right',
};
export const padWord = (family: PadFamily, b: PadButton): string => PAD_WORDS[family][b] ?? PLACES[b] ?? extra(b)?.[0] ?? 'Another button';

const word = (t: string, x = 16, y = 16, size = t.length > 1 ? 15 : 20): string => `<text x="${x}" y="${y}" font-size="${size}">${t}</text>`;
const DISC = '<circle class="c" cx="16" cy="16" r="14"/>';
const SHAPES: Partial<Record<PadButton, string>> = {
  a: '<path class="s" d="M10.500 10.500l11 11M21.500 10.500l-11 11"/>',
  b: '<circle class="s" cx="16" cy="16" r="6.500"/>',
  x: '<path class="s" d="M10 10h12v12H10z"/>',
  y: '<path class="s" d="M16 8.500l7.200 12.500H8.800z"/>',
};
const SHOULDER = (r: boolean): string => `<path class="c" d="${r ? 'M2 9q0-2 2-2h15q11 0 11 11v5q0 2-2 2H4q-2 0-2-2z' : 'M30 9q0-2-2-2H13Q2 7 2 18v5q0 2 2 2h24q2 0 2-2z'}"/>`;
const TRIGGER = (r: boolean): string => `<path class="c" d="${r ? 'M4 4q0-2 2-2h9q11 0 13 15l1 11q0 2-2 2H6q-2 0-2-2z' : 'M28 4q0-2-2-2h-9Q6 2 4 17L3 28q0 2 2 2h21q2 0 2-2z'}"/>`;
// Seen from behind, under the fingers: wide at the top, down along the grip.
const PADDLE = (r: boolean): string => `<path class="c" d="${r ? 'M30 6q0-3-3-3H9Q4 3 5 8l2 9q1 4 5 5 5 1 6 5l.500 2q.500 2 2.500 2h3q2 0 2.500-2z' : 'M2 6q0-3 3-3h18q5 0 4 5l-2 9q-1 4-5 5-5 1-6 5l-.500 2q-.500 2-2.500 2h-3Q6.500 31 6 29z'}"/>`;
const CROSS = 'M12 3q0-1.500 1.500-1.500h5q1.500 0 1.500 1.500v9h9q1.500 0 1.500 1.500v5q0 1.500-1.500 1.500h-9v9q0 1.500-1.500 1.500h-5q-1.500 0-1.500-1.500v-9H3q-1.500 0-1.500-1.500v-5Q1.500 12 3 12h9z';
// The arm to press is an arrow, and the cross behind it steps back: read at 17 px.
const CROSS_ARM = '<path class="y" d="M12 13V8.500H8.300L16 .5l7.700 8H20V13q0 1.200-1.200 1.200h-5.600Q12 14.200 12 13z"';
const ARM = { up: '', right: 'rotate(90 16 16)', down: 'rotate(180 16 16)', left: 'rotate(270 16 16)' } as const;
const PILL = '<rect class="c" x="2" y="6" width="28" height="20" rx="10"/>';

// What goes into <svg viewBox="0 0 32 32" class="pad-key">.
export function glyph(family: PadFamily, b: PadButton): string {
  const t = LETTERS[family][b];
  switch (b) {
    case 'a': case 'b': case 'x': case 'y': return DISC + (family === 'playstation' ? SHAPES[b] : word(t!));
    case 'lb': case 'rb': return SHOULDER(b === 'rb') + word(t!, 16, 16.5);
    case 'lt': case 'rt': return TRIGGER(b === 'rt') + word(t!, b === 'rt' ? 15 : 17, 19);
    // A stick from above, and that it is pushed in.
    case 'ls': case 'rs': return `<circle class="c" cx="16" cy="13.500" r="12"/>${word(t!, 16, 13.5, 17)}<path class="y" d="M9.500 27h13L16 32z"/>`;
    case 'up': case 'down': case 'left': case 'right':
      return `<path class="d" d="${CROSS}"/>${CROSS_ARM} transform="${ARM[b]}"/>`;
    case 'view':
      if (family === 'nintendo') return DISC + '<path class="s" d="M9.500 16h13"/>';
      if (family === 'playstation') return PILL + '<path class="s is-thin" d="M10 12l2.500 3M16 10.500v4M22 12l-2.500 3M12 20.500h8"/>';
      return DISC + '<path class="s is-thin" d="M8.500 10h9v8h-9zM13.500 14.500h10v8h-10z"/>';
    case 'menu':
      if (family === 'nintendo') return DISC + '<path class="s" d="M9.500 16h13M16 9.500v13"/>';
      return (family === 'playstation' ? PILL : DISC) + '<path class="s is-thin" d="M10 11.500h12M10 16h12M10 20.500h12"/>';
    case 'home': return DISC + '<path class="i" d="M16 8l9 8h-2.500v7h-13v-7H7z"/>';
    case 'touch':
      if (family === 'nintendo') return '<rect class="c" x="3" y="3" width="26" height="26" rx="5"/><circle class="s" cx="16" cy="16" r="6"/>';
      if (family === 'xbox') return DISC + '<path class="s is-thin" d="M9.500 16v6.500h13V16M16 18.500V8.500M12 12l4-4 4 4"/>';
      return '<rect class="c" x="1.500" y="6" width="29" height="20" rx="4"/><path class="y" d="M6 21h20v2.500H6z"/>';
    default: {
      const [, letters, how] = extra(b) ?? ['', '?', 'small'];
      if (how === 'small') return '<rect class="c" x="4" y="4" width="24" height="24" rx="6"/>' + word(letters);
      // Which of the two: a small arrow at its side.
      if (how === 'pill') return PILL + word(letters, b === 'p1' ? 18 : 14, 16) + `<path class="y" d="${b === 'p1' ? 'M7.500 11v10L.5 16z' : 'M24.500 11v10l7-5z'}"/>`;
      if (how === 'left' || how === 'right') return SHOULDER(how === 'right') + word(letters, 16, 16.5);
      return PADDLE(how === 'rightBack') + word(letters, how === 'rightBack' ? 18 : 14, 13, letters.length > 1 ? 14 : 17);
    }
  }
}
export const glyphSvg = (family: PadFamily, b: PadButton): string => `<svg class="pad-key" viewBox="0 0 32 32" aria-hidden="true">${glyph(family, b)}</svg>`;
// Left and right on the cross: a slider.
export const sideGlyph = `<path class="d" d="${CROSS}"/>${CROSS_ARM} transform="${ARM.left}"/>${CROSS_ARM} transform="${ARM.right}"/>`;
// A stick to be moved, for hints: not a button.
export const stickGlyph = (side: 'L' | 'R'): string =>
  `<circle class="c" cx="16" cy="16" r="10.500"/>${word(side, 16, 16, 15)}<path class="y" d="M12.500 3.500h7L16 0zM12.500 28.500h7L16 32zM3.500 12.500v7L0 16zM28.500 12.500v7L32 16z"/>`;

// ── What a sign shows ───────────────────────────────────────────────────────
const DIGITS: Partial<Record<PadSign, PadButton>> = { 1: 'left', 2: 'up', 3: 'right', 4: 'down' };
export const yesButton = (family: PadFamily): PadButton => (family === 'nintendo' ? 'b' : 'a');
export const noButton = (family: PadFamily): PadButton => (family === 'nintendo' ? 'a' : 'b');
// `plays`: in a match a key is something you do there, in a menu it is yes or no.
export function signButton(what: PadSign, family: PadFamily, binds: PadBinds, plays: boolean): PadButton | 'L' | 'R' | null {
  if (what === '') return null;
  if (what === 'L' || what === 'R') return what;
  if (what === 'yes' || what === 'Space') return yesButton(family);
  if (what === 'no') return noButton(family);
  if (DIGITS[what]) return plays ? DIGITS[what]! : null;
  if (what === 'Esc' && !plays) return noButton(family);
  if (what === 'Enter' && !plays) return null; // the frame is on it, or its slab has a sign
  const act = ({ Esc: 'pause', Enter: 'inspect', Tab: 'scores' } as Record<string, PadAction>)[what] ?? (what as PadAction);
  const own = binds[act].find(Boolean) as PadButton | undefined;
  return own ?? (act === 'pause' && actionsOf(binds)[at('menu')] === 'pause' ? 'menu' : null);
}
export const signInner = (family: PadFamily, b: PadButton | 'L' | 'R'): string => (b === 'L' || b === 'R' ? stickGlyph(b) : glyph(family, b));
export const signSvg = (family: PadFamily, b: PadButton | 'L' | 'R'): string => `<svg class="pad-key" viewBox="0 0 32 32" aria-hidden="true">${signInner(family, b)}</svg>`;
