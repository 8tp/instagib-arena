// The replays' panels take any color a player gives them, and the names on them
// keep the player's own: every name color has to be readable on both.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NAME_COLORS } from '../src/game/cosmetics';
import { contrast, nameEdge, parseColor } from '../src/ui/contrast';

const BLACK = 'rgba(12, 12, 14, 0.8)'; // the usual panel
const WHITE = 'rgba(255, 255, 255, 0.8)';

test('every name color reads at 4.5:1 on a black and on a white panel, or has an edge', () => {
  const edges = (panel: string) => Object.fromEntries(NAME_COLORS.map((c) => [c.name, nameEdge(c.color, panel)]));
  // Over a white wall 80% black is a dark gray: only these two fall under it.
  assert.deepEqual(edges(BLACK), { Frost: null, Gold: null, Crimson: 'dark', Toxic: null, Violet: 'dark', Pristine: null, Sovereign: null });
  for (const edge of Object.values(edges(WHITE))) assert.equal(edge, 'dark');
  // The edge itself is always clear of the letters.
  for (const c of NAME_COLORS) assert.ok(contrast(parseColor(c.color)!.rgb, [0, 0, 0]) >= 4.5, c.name);
});

test('the edge is the opposite of the letters, and only where it is needed', () => {
  assert.equal(nameEdge('#202020', BLACK), 'light');
  assert.equal(nameEdge('#202020', 'rgb(255, 255, 255)'), null);
  assert.equal(nameEdge('#ffffff', 'rgba(0, 0, 0, 0.1)'), 'dark'); // next to no panel at all
  assert.equal(nameEdge('#ffffff', 'something new'), 'dark'); // a color we can't take apart
});

test('a color as the browser writes it', () => {
  assert.deepEqual(parseColor('rgba(12, 12, 14, 0.8)'), { rgb: [12, 12, 14], a: 0.8 });
  assert.deepEqual(parseColor('rgb(1 2 3 / 50%)'), { rgb: [1, 2, 3], a: 0.5 });
  assert.deepEqual(parseColor('color(srgb 1 0 0 / 0.5)'), { rgb: [255, 0, 0], a: 0.5 });
  assert.equal(parseColor('oklab(0.5 0 0)'), null);
});

test('the panels have no color of their own beside the theme', () => {
  const css = readFileSync(new URL('../src/ui/player-plate.css', import.meta.url), 'utf8');
  for (const v of ['--hud-bg', '--hud-text', '--hud-dim', '--hud-mark']) assert.match(css, new RegExp(`var\\(${v},`));
  assert.doesNotMatch(css, /--k-(plum|cream|ink|paper|yellow)/);
});
