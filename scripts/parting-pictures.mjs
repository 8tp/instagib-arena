#!/usr/bin/env node
// Makes the pictures of the Parting Shots (src/assets/parting): <kind>.webp, 448x252, for the
// Locker, the Market and a case, and film/<kind>.webp, 25 moments of it on one sheet, for a case
// that gives one. Run it again after changing or adding one:
//
//   npx vite --port 5241 &
//   node scripts/parting-pictures.mjs --base http://localhost:5241 [--only shattered] [--browser ./launch.mjs]
//
// It photographs /?uilab=parting (src/screens/lab/PartingLab.tsx). Needs ffmpeg and cwebp.
// --browser: as for card-pictures.mjs.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The moment that says most about it, of the whole (0 to 1).
const STILL = {
  red: 0.1, shattered: 0.3, splat: 0.28, frostbite: 0.45, signal: 0.2, denied: 0.4, bite: 0.5, ducks: 0.4, swallowed: 0.4, curtains: 0.55,
};
const GRID = 5; // case/cards.ts reads the sheet the same way
const [W, H] = [256, 144];

const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const base = arg('base', 'http://localhost:5173');
const own = arg('browser');
const only = arg('only', Object.keys(STILL).join()).split(',');
const out = resolve(import.meta.dirname, '../src/assets/parting');
const launch = own
  ? (await import(pathToFileURL(resolve(own)).href)).launch
  : async ({ width, height, dpr }) => {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch();
      return { browser, page: await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }) };
    };
mkdirSync(join(out, 'film'), { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'parting-'));
const { browser, page } = await launch({ width: 896, height: 504, dpr: 1, gpu: true });
try {
  for (const name of only) {
    await page.goto(`${base}/?uilab=parting&kind=${name}&at=0&color=e8d53a`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.ks');
    const shoot = async (at, file) => {
      await page.evaluate((x) => window.__parting(x), at);
      await page.screenshot({ path: join(dir, file) });
    };
    const n = GRID * GRID;
    for (let i = 0; i < n; i++) await shoot(i / (n - 1), `${name}-${String(i).padStart(2, '0')}.png`);
    await shoot(STILL[name], `${name}.png`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, `${name}-%02d.png`), '-vf', `scale=${W}:${H}:flags=lanczos,tile=${GRID}x${GRID}`, '-frames:v', '1', join(dir, `${name}-film.png`)]);
    const [still, film] = [join(out, `${name}.webp`), join(out, 'film', `${name}.webp`)];
    execFileSync('cwebp', ['-quiet', '-q', '80', '-m', '6', '-resize', '448', '252', join(dir, `${name}.png`), '-o', still]);
    execFileSync('cwebp', ['-quiet', '-q', '50', '-m', '6', join(dir, `${name}-film.png`), '-o', film]);
    console.log(name, statSync(still).size, statSync(film).size);
  }
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
