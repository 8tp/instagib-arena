import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AutoResolution, STEPS } from '../src/game/auto-resolution';
import { decodeSettings, DEFAULT_SETTINGS, encodeSettings, offerOutline } from '../src/settings/codec';
import { autoGraphics, lowerTier, settleGraphics } from '../src/settings/gfx-auto';
import { gpuClass, tierFor } from '../src/settings/gpu';

const angle = (name: string) => `ANGLE (${name}, D3D11)`;

test('GPU names fall in the right class', () => {
  const cases: Array<[string, string]> = [
    ['Google, Vulkan 1.3.0 (SwiftShader Device (Subzero))', 'software'],
    ['Microsoft, Microsoft Basic Render Driver Direct3D11', 'software'],
    ['ARM, Mali-G52 MC2, OpenGL ES 3.2', 'weak'],
    ['Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2)', 'weak'],
    ['Intel, Intel(R) HD Graphics 4000 Direct3D11', 'weak'],
    ['Intel, Intel(R) UHD Graphics 620 Direct3D11', 'integrated'],
    ['Intel, Intel(R) Iris(R) Xe Graphics Direct3D11', 'integrated'],
    ['AMD, AMD Radeon(TM) Graphics Direct3D11', 'integrated'],
    ['NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11', 'capable'],
    ['Apple, ANGLE Metal Renderer: Apple M2', 'capable'],
  ];
  for (const [name, want] of cases) assert.equal(gpuClass(angle(name)), want, name);
  assert.equal(gpuClass('Intel(R) HD Graphics 400, or similar'), 'unknown');
  assert.equal(gpuClass('Apple GPU'), 'unknown');
});

test('tiers follow GPU and memory', () => {
  assert.equal(tierFor('software', 8), 'lowest');
  assert.equal(tierFor('weak', 8), 'low');
  assert.equal(tierFor('integrated', 4), 'low');
  assert.equal(tierFor('unknown', 4), 'low');
  assert.equal(tierFor('capable', 4), 'full');
  assert.equal(tierFor('integrated', 8), 'medium');
  assert.equal(tierFor('integrated'), 'medium');
  assert.equal(tierFor('unknown'), 'full');
});

test('old saves with the default graphics become automatic, hand-made ones never', () => {
  const old = { ...DEFAULT_SETTINGS, sensitivity: 2.5, bloomIntensity: 0.3 };
  const settled = settleGraphics(null, old, () => 'low');
  assert.deepEqual([settled.gfxAuto, settled.lowSpec, settled.resolutionScale, settled.sensitivity], [true, true, 0.85, 2.5]);
  const byHand = settleGraphics(null, { ...DEFAULT_SETTINGS, shadows: false }, () => 'low');
  assert.deepEqual([byHand.gfxAuto, byHand.lowSpec, byHand.shadows], [false, false, false]);
});

test('touching a graphics setting ends automatic, anything else does not', () => {
  const auto = settleGraphics(null, DEFAULT_SETTINGS, () => 'medium');
  assert.equal(settleGraphics(auto, { ...auto, fov: 110 }).gfxAuto, true);
  const mine = settleGraphics(auto, { ...auto, shadows: true });
  assert.deepEqual([mine.gfxAuto, mine.shadows, mine.bloom], [false, true, false]);
  assert.equal(settleGraphics(mine, { ...mine, fov: 90 }).gfxAuto, false);
  assert.equal(settleGraphics(mine, DEFAULT_SETTINGS, () => 'low').lowSpec, true); // reset to defaults
  assert.equal(settleGraphics(mine, autoGraphics(mine), () => 'medium').gfxAuto, true);
});

test('a struggling automatic player starts lower next time, a gaming GPU does not', () => {
  const full = settleGraphics(null, DEFAULT_SETTINGS, () => 'full');
  const medium = lowerTier(full, 'unknown');
  assert.deepEqual([medium.shadows, medium.lowSpec, medium.gfxAuto], [false, false, true]);
  assert.equal(lowerTier(medium, 'integrated').lowSpec, true);
  assert.equal(lowerTier(full, 'capable'), full);
  const mine = { ...full, gfxAuto: false };
  assert.equal(lowerTier(mine, 'weak'), mine);
});

test('no graphics chip: plain water and no hands to begin with, both the player\'s to change', () => {
  const chipless = () => 'lowest' as const;
  const first = settleGraphics(null, DEFAULT_SETTINGS, chipless);
  assert.deepEqual([first.lowSpec, first.plainWater, first.showHands, first.gfxAuto], [true, true, false, true]);
  // Hands back on stay on, at the next visit and after "Automatic" as well.
  const hands = settleGraphics(first, { ...first, showHands: true });
  assert.deepEqual([hands.showHands, hands.gfxAuto], [true, true]);
  assert.deepEqual(settleGraphics(null, hands, chipless), hands);
  const mine = settleGraphics(hands, { ...hands, plainWater: false });
  assert.deepEqual([mine.plainWater, mine.gfxAuto], [false, false]);
  assert.deepEqual(settleGraphics(null, mine, chipless), mine);
  const again = settleGraphics(mine, autoGraphics(mine), chipless);
  assert.deepEqual([again.plainWater, again.showHands, again.gfxAuto], [true, true, true]);
  // An automatic player from before plain water gets it once; graphics made by hand are left alone.
  const before = settleGraphics(null, { ...first, plainWater: false, showHands: true }, chipless);
  assert.deepEqual([before.plainWater, before.showHands], [true, false]);
  const hers = { ...DEFAULT_SETTINGS, shadows: false, gfxAuto: false };
  assert.deepEqual(settleGraphics(null, hers, chipless), hers);
});

test('nobody with a graphics chip is given plain water', () => {
  for (const t of ['low', 'medium', 'full'] as const) {
    const s = settleGraphics(null, DEFAULT_SETTINGS, () => t);
    assert.deepEqual([s.plainWater, s.showHands], [false, true], t);
    assert.equal(settleGraphics(null, s, () => t), s); // and nothing is picked twice
  }
  let s = settleGraphics(null, DEFAULT_SETTINGS, () => 'full');
  for (let i = 0; i < 5; i++) s = lowerTier(s, 'weak');
  assert.deepEqual([s.resolutionScale, s.plainWater], [0.6, false]);
  // The browser found the chip again (its acceleration had been switched off).
  const back = settleGraphics(null, settleGraphics(null, DEFAULT_SETTINGS, () => 'lowest'), () => 'full');
  assert.deepEqual([back.plainWater, back.lowSpec, back.gfxAuto], [false, false, true]);
});

test('a shared code does not carry the plain water of the machine it came from', () => {
  const s = settleGraphics(null, DEFAULT_SETTINGS, () => 'lowest');
  assert.equal(decodeSettings(encodeSettings(s))?.plainWater, false);
  assert.equal(decodeSettings(encodeSettings({ ...s, gfxAuto: false }))?.plainWater, true);
});

// Plays `seconds` on a machine whose frame takes `cost(scale)` ms.
function play(auto: AutoResolution, seconds: number, cost: (scale: number) => number, cap = 0): number {
  let changes = 0;
  for (let t = 0; t < seconds * 1000; ) {
    const ms = cost(auto.scale);
    if (auto.frame(ms, cap)) changes++;
    t += ms;
  }
  return changes;
}

test('smooth play keeps every pixel', () => {
  const auto = new AutoResolution();
  assert.equal(play(auto, 60, () => 16.7), 0);
  assert.equal(auto.scale, 1);
});

test('a slow GPU gets the first resolution that is smooth, and stays there', () => {
  const auto = new AutoResolution();
  play(auto, 30, (s) => 4 + 36 * s * s);
  assert.equal(auto.scale, 0.7); // 21.6 ms
  assert.equal(play(auto, 60, (s) => 4 + 36 * s * s), 0);
  assert.equal(auto.settled, STEPS.indexOf(0.7));
});

test('steps hidden by the display refresh are still found', () => {
  const vsync = (ms: number) => Math.ceil(ms / 16.7) * 16.7;
  const auto = new AutoResolution();
  play(auto, 30, (s) => vsync(3 + 28 * s * s)); // 31, 23.2 and only then 16.7 ms
  assert.ok(vsync(3 + 28 * auto.scale ** 2) < 22);
});

test('a slow processor gets its pixels back', () => {
  const auto = new AutoResolution();
  play(auto, 60, () => 40);
  assert.equal(auto.scale, 1);
  assert.equal(play(auto, 60, () => 40), 0);
});

test('a frame limit the player chose is not slowness', () => {
  const auto = new AutoResolution();
  assert.equal(play(auto, 30, () => 33.3, 33.3), 0);
});

test('pauses do not count', () => {
  const auto = new AutoResolution();
  for (let i = 0; i < 200; i++) assert.equal(auto.frame(i % 8 ? 16 : 900), false);
});

test('the enemy outline is switched on once, for everyone', () => {
  const saved = { enemyOutline: false, enemyOutlineColor: '#ffffff', enemyOutlineWidth: 2 };
  const first = { ...saved, ...offerOutline(saved) };
  assert.deepEqual([first.enemyOutline, first.enemyOutlineColor, first.enemyOutlineWidth], [true, '#ff2bd6', 1.5]);
  const off = { ...first, enemyOutline: false };
  assert.equal({ ...off, ...offerOutline(off) }.enemyOutline, false, 'switched off again: stays off');
});

test('an outline someone already uses keeps its look', () => {
  const saved = { enemyOutline: true, enemyOutlineColor: '#ffffff', enemyOutlineWidth: 2 };
  assert.deepEqual({ ...saved, ...offerOutline(saved) }, { ...saved, outlineOffered: true });
  const chosen = { enemyOutline: false, enemyOutlineColor: '#00ff00', enemyOutlineWidth: 3 };
  const on = { ...chosen, ...offerOutline(chosen) };
  assert.deepEqual([on.enemyOutline, on.enemyOutlineColor, on.enemyOutlineWidth], [true, '#00ff00', 3]);
});
