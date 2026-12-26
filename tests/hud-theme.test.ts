import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { behind, cleanChoice, cleanName, contrast, decodeTheme, encodeTheme, HUD_READY, hudVars, OWN_MOST, readable, READS, themeOf, type HudTheme } from '../src/screens/match/theme';

const ROBOT = '#99df2c';
const WORDS = ['--hud-text', '--hud-dim', '--hud-mark', '--hud-gold', '--hud-good', '--hud-bad', '--hud-red', '--hud-blue'] as const;
const flat = (rgb: string) => `#${rgb.split(',').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;

// Over a white map and over a black one; or, with too little panel for that,
// against the hard edge the words then get.
function reads(t: HudTheme, robot = ROBOT): void {
  const v = hudVars(t, robot);
  const edged = v['--hud-edge'] !== 'none';
  for (const w of WORDS) for (const b of edged ? [flat(v['--hud-rgb'])] : behind(t)) {
    assert.ok(contrast(v[w], b) >= READS - 0.005, `${JSON.stringify(t)}: ${w} ${v[w]} on ${b} is ${contrast(v[w], b).toFixed(2)}`);
  }
}

// Without a panel: a light word with a dark edge, so it shows on any map.
function readsAlone(t: HudTheme, robot = ROBOT): void {
  const mark = hudVars(t, robot)['--on-mark'];
  assert.ok(contrast(mark, '#0c0c0e') >= READS - 0.005, `${JSON.stringify(t)}: ${mark}`);
}

test('contrast is the one of the web guidelines', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.ok(Math.abs(contrast('#777777', '#ffffff') - 4.478) < 0.001);
});

test('words read in every ready-made theme, whatever the robot wears', () => {
  for (const t of HUD_READY) for (const robot of ['#000000', '#ffffff', '#99df2c', '#ff6b4e', '#1a237e']) { reads(t, robot); readsAlone(t, robot); }
});

test('words read in any theme somebody can make', () => {
  const steps = ['00', '40', '80', 'c0', 'ff'];
  const some = steps.flatMap((r) => steps.map((g) => `#${r}${g}${steps[(r.charCodeAt(0) + g.charCodeAt(0)) % 5]}`));
  for (const bg of some) for (const text of some) for (const opacity of [0, 30, 50, 60, 80, 100]) { const t = { bg, text, mark: bg, opacity }; reads(t); readsAlone(t); }
});

test('words on the game itself are light in every theme; only the robot theme colors your score', () => {
  const loud: HudTheme = { bg: '#ffd400', text: '#ffffff', mark: '#ffee00', opacity: 85 };
  for (const x of [...HUD_READY.filter((r) => r.mark), loud]) assert.equal(hudVars(x, ROBOT)['--on-mark'], '#f5f1e8');
  assert.equal(hudVars(HUD_READY.find((x) => x.id === 'robot')!, '#99df2c')['--on-mark'], '#99df2c');
});

test('a color that reads stays as it is, one that does not moves just far enough', () => {
  const black = HUD_READY[0];
  assert.equal(hudVars(black, ROBOT)['--hud-text'], black.text);
  const moved = readable('#555555', ['#0c0c0e'])!;
  assert.ok(contrast(moved, '#0c0c0e') >= READS && contrast(moved, '#0c0c0e') < READS + 0.35, moved);
  assert.equal(readable('#888888', ['#ffffff', '#000000']), null, 'one side of both, or none');
});

test('a see-through panel on a bright map counts', () => {
  const t: HudTheme = { bg: '#0c0c0e', text: '#8a8a8a', mark: null, opacity: 70 };
  assert.ok(contrast(t.text, t.bg) >= READS, 'reads on the panel alone');
  assert.ok(contrast(hudVars(t, ROBOT)['--hud-text'], behind(t)[0]) >= READS);
  assert.notEqual(hudVars({ ...t, opacity: 10 }, ROBOT)['--hud-edge'], 'none', 'almost no panel: a hard edge');
});

test('the default is the one written into the stylesheet', () => {
  const css = readFileSync(new URL('../src/screens/match/theme.css', import.meta.url), 'utf8');
  const root = /:root \{([^}]*)\}/.exec(css)![1];
  const there = Object.fromEntries([...root.matchAll(/(--(?:hud|on)-[a-z-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(there, { ...hudVars(HUD_READY[0], ROBOT), '--on-rgb': '12, 12, 14', '--on-text': '#f5f1e8', '--on-gold': '#ffd95c' });
});

const MINE = { name: 'Night 2', bg: '#101820', text: '#fee715', mark: null, opacity: 65 };

test('a code brings back the theme', () => {
  for (const t of [MINE, { ...MINE, mark: '#ff00aa', opacity: 0 }, { ...MINE, name: '', opacity: 100 }, { ...MINE, name: 'Zażółć gęślą 🎮a' }, { ...MINE, name: '<b>x</b>&amp;' }]) {
    const code = encodeTheme(t);
    assert.match(code, /^IGT-[A-Za-z0-9_-]{56}$/);
    assert.deepEqual(decodeTheme(` ${code}\n`), t);
  }
});

test('anything else is refused', () => {
  const good = encodeTheme(MINE);
  const raw = (at: number, ...v: number[]) => {
    const b = Buffer.from(good.slice(4), 'base64url');
    b.set(v, at);
    return `IGT-${b.toString('base64url')}`;
  };
  for (const [why, code] of Object.entries({
    empty: '', prefix: good.slice(4), 'other code': `IGS-${good.slice(4)}`, short: good.slice(0, -1), long: `${good}A`, 'very long': `IGT-${'A'.repeat(5e6)}`, 'not base64': `${good.slice(0, -1)}.`, script: 'IGT-<script>alert(1)</script>',
    json: `IGT-${Buffer.from('{"bg":"url(https://x.example)"}').toString('base64url')}`,
    'opacity 101': raw(9, 101), 'a color under "robot"': raw(6, 1),
    'line break in the name': raw(10, 0, 10), 'turns the text around': raw(10, 0x20, 0x2e), 'nothing to see': raw(10, 0x20, 0x0b), 'half a pair': raw(10, 0xd8, 0x3c, 0, 65), 'a hole': raw(12, 0, 0),
    'blank in front': raw(10, 0, 32),
  })) assert.equal(decodeTheme(code), null, why);
});

test('a flipped bit gives a theme of plain colors or nothing', () => {
  const good = Buffer.from(encodeTheme(MINE).slice(4), 'base64url');
  for (let bit = 0; bit < 42 * 8; bit++) {
    const b = Buffer.from(good);
    b[bit >> 3] ^= 1 << (bit & 7);
    const t = decodeTheme(`IGT-${b.toString('base64url')}`);
    if (!t) continue;
    for (const c of [t.bg, t.text, t.mark ?? '#000000']) assert.match(c, /^#[0-9a-f]{6}$/);
    assert.ok(t.opacity >= 0 && t.opacity <= 100);
    assert.equal(cleanName(t.name), t.name);
  }
});

test('names are one line of at most 16', () => {
  assert.equal(cleanName('  my\n\ttheme  '), 'my theme');
  assert.equal(cleanName('a\u202eb\u200bc\u0000d'), 'abcd');
  assert.equal(cleanName('x'.repeat(40)).length, 16);
  assert.equal(cleanName(`${'x'.repeat(15)}🎮`), 'x'.repeat(15), 'no half a picture');
  assert.equal(cleanName({ toString: () => 'x' }), '');
});

test('saved themes are read with the same care', () => {
  const own = { id: 'own-a1', ...MINE };
  assert.deepEqual(cleanChoice({ hudTheme: 'own-a1', hudThemes: [own] }), { hudTheme: 'own-a1', hudThemes: [own] });
  assert.deepEqual(cleanChoice({ hudTheme: 'own-gone', hudThemes: 'x' }), { hudTheme: undefined, hudThemes: undefined });
  const bad = [{ ...own, bg: 'red' }, { ...own, bg: 'url(x)' }, { ...own, opacity: 1e9 }, { ...own, opacity: '80' }, { ...own, mark: 5 }, { ...own, id: '__proto__' }, null, 7];
  assert.equal(cleanChoice({ hudThemes: bad }).hudThemes, undefined);
  assert.equal(cleanChoice({ hudThemes: [own, own] }).hudThemes?.length, 1);
  assert.equal(cleanChoice({ hudThemes: Array.from({ length: 50 }, (_, i) => ({ ...own, id: `own-${i}` })) }).hudThemes?.length, OWN_MOST);
  assert.equal(themeOf({}).id, 'black');
  assert.equal(themeOf({ hudTheme: 'own-a1', hudThemes: [own] }).name, 'Night 2');
  assert.equal(themeOf({ hudTheme: 'nothing' }).id, 'black');
});
