import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import * as sim from '../src/game/sim-math';
import { Dice } from '../src/game/training/seed';

const built = Math;
const near = (name: string, mine: number, theirs: number, to = 4e-16) =>
  assert.ok(built.abs(mine - theirs) <= to * built.max(1, built.abs(theirs)), `${name}: ${mine} against ${theirs}`);

test('they are the functions they say they are', () => {
  const d = new Dice(5);
  for (let i = 0; i < 60000; i++) {
    const a = d.range(-60, 60);
    const x = d.range(-50, 50);
    const y = d.range(-50, 50);
    const z = d.range(-50, 50);
    const u = d.range(-1, 1);
    near(`sin ${a}`, sim.sin(a), built.sin(a));
    near(`cos ${a}`, sim.cos(a), built.cos(a));
    near(`tan ${u * 1.5}`, sim.tan(u * 1.5), built.tan(u * 1.5), 1e-15);
    near(`atan2 ${y} ${x}`, sim.atan2(y, x), built.atan2(y, x));
    near(`atan ${x}`, sim.atan(x), built.atan(x));
    near(`acos ${u}`, sim.acos(u), built.acos(u));
    near(`asin ${u}`, sim.asin(u), built.asin(u));
    near(`exp ${u * 8}`, sim.exp(u * 8), built.exp(u * 8), 8e-16);
    near(`hypot ${x} ${y}`, sim.hypot(x, y), built.hypot(x, y), 6e-16);
    near(`hypot ${x} ${y} ${z}`, sim.hypot(x, y, z), built.hypot(x, y, z), 6e-16);
  }
});

test('the corners are where the built-in ones have them', () => {
  for (const y of [0, -0, 1, -1]) for (const x of [0, -0, 1, -1]) assert.ok(Object.is(sim.atan2(y, x), built.atan2(y, x)), `atan2(${y}, ${x})`);
  assert.equal(sim.sin(0), 0);
  assert.equal(sim.cos(0), 1);
  assert.equal(sim.exp(0), 1);
  assert.equal(sim.exp(-1000), 0);
  assert.equal(sim.acos(1), 0);
  assert.equal(sim.acos(-1), built.PI);
  assert.equal(sim.hypot(3, 4), 5);
  for (const f of [sim.sin, sim.cos, sim.exp, sim.atan]) assert.ok(Number.isNaN(f(NaN)));
});

// The same 32000 values in every engine: this number was also read in Chromium, Firefox and WebKit.
test('not one bit moves', () => {
  const d = new Dice(9);
  const bits = new DataView(new ArrayBuffer(8));
  let sum = 0;
  const add = (v: number) => {
    bits.setFloat64(0, v);
    sum = built.imul(sum ^ bits.getUint32(0), 16777619) ^ bits.getUint32(4);
  };
  for (let i = 0; i < 4000; i++) {
    const a = d.range(-7, 7);
    const x = d.range(-40, 40);
    const y = d.range(-40, 40);
    for (const v of [sim.sin(a), sim.cos(a), sim.tan(a), sim.atan2(y, x), sim.acos(x / 40), sim.exp(a), sim.hypot(x, y), sim.hypot(x, y, a)]) add(v);
  }
  assert.equal(sum >>> 0, 2979949497);
});

// The files a run is made of: everything these four import, and what that imports.
const ROOTS = ['player', 'bot-brain', 'training/session', 'training/tape', 'training/weekly', 'arena-map-data'];
const game = new URL('../src/game/', import.meta.url);
function simulation(): Map<string, string> {
  const files = new Map<string, string>();
  const visit = (at: URL) => {
    const name = at.href.slice(game.href.length);
    if (files.has(name)) return;
    const text = readFileSync(at, 'utf8');
    files.set(name, text);
    for (const m of text.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?'(\.[^']+)'/gm)) {
      const next = [`${m[1]}.ts`, `${m[1]}.tsx`, `${m[1]}/index.ts`].map((p) => new URL(p, at)).find((u) => existsSync(u));
      assert.ok(next, `${name} imports ${m[1]}: no such file`);
      visit(next);
    }
  };
  for (const r of ROOTS) visit(new URL(`${r}.ts`, game));
  return files;
}
// Where the built-in chance may be: chance.ts hands it out, seed.ts draws the seed of a new run.
const CHANCE = ['chance.ts', 'training/seed.ts'];

test('nothing in the simulation leaves its maths or its chance to the engine', () => {
  const files = simulation();
  assert.ok(files.size > 25 && files.has('water/physics.ts') && files.has('maps/derrick.ts'), [...files.keys()].join(' '));
  for (const [f, all] of files) {
    if (f === 'sim-math.ts') continue;
    const text = all.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const own = /^import \* as Math from '(?:\.\.?\/)+sim-math';/m.test(text);
    const code = text.replace(/^import .*$/gm, '');
    if (!CHANCE.includes(f)) assert.doesNotMatch(code, /\bMath\.random\b/, `src/game/${f}: take random() from chance.ts, so that a run can be played again from its seed`);
    // These are exact in every engine; all others differ in the last digit.
    const loose = own || CHANCE.includes(f) ? null : /\bMath\.(?!(?:PI|abs|ceil|floor|imul|max|min|round|sign|sqrt|trunc)\b)\w+/.exec(code);
    assert.equal(loose?.[0], undefined, `src/game/${f} uses the engine's ${loose?.[0]}: add  import * as Math from './sim-math';`);
    assert.doesNotMatch(code, /\*\*|\bglobalThis\.Math\b|=\s*Math\s*[;,]/, `src/game/${f}: x ** y and Math under another name are up to the engine, too`);
    assert.doesNotMatch(code, /from 'three'/, `src/game/${f}: the server plays runs again without three.js`);
  }
});
