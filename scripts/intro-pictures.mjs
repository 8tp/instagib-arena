#!/usr/bin/env node
// Makes the pictures of the intros (src/assets/intros): <intro>.webp, 448x252, for the Locker, the
// Market and a case, and film/<intro>.webp, 25 moments of it on one sheet, for a case that gives
// one. Run it again after changing or adding one:
//
//   npx vite --port 5241 &
//   node scripts/intro-pictures.mjs --base http://localhost:5241 [--only tea,hat] [--browser ./launch.mjs]
//
// It photographs /?introlab (src/game/intros/lab). Needs ffmpeg and cwebp. --browser: as for
// card-pictures.mjs. plain.webp (the opening everybody has) is a picture out of a match.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The moment that says most about it (s).
const STILL = { touchdown: 1.2, smoke: 1.55, hat: 1.4, tea: 0.8, comic: 1.2, statue: 1.38 };
const WHO = 'ozzy';
const GRID = 5; // film.ts reads the sheet the same way
const [W, H] = [256, 144];

const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const base = arg('base', 'http://localhost:5173');
const own = arg('browser');
const only = arg('only', Object.keys(STILL).join()).split(',');
const out = resolve(import.meta.dirname, '../src/assets/intros');
const launch = own
  ? (await import(pathToFileURL(resolve(own)).href)).launch
  : async ({ width, height, dpr }) => {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch();
      return { browser, page: await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }) };
    };
mkdirSync(join(out, 'film'), { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'intros-'));
const { browser, page } = await launch({ width: 896, height: 504, dpr: 1 });
try {
  for (const name of only) {
    await page.goto(`${base}/?introlab=${name}&who=${WHO}&hold&dpr=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction('window.__intro', null, { timeout: 60000 });
    await page.addStyleTag({ content: '.in { display: none !important }' });
    const sec = await page.evaluate(() => window.__intro.sec);
    const shoot = async (t, file) => {
      await page.evaluate((x) => window.__intro.at(x), t);
      await page.screenshot({ path: join(dir, file) });
    };
    const n = GRID * GRID;
    for (let i = 0; i < n; i++) await shoot((i * sec) / n, `${name}-${String(i).padStart(2, '0')}.png`);
    await shoot(STILL[name], `${name}.png`); // (an earlier moment: from the beginning again)
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, `${name}-%02d.png`), '-vf', `scale=${W}:${H}:flags=lanczos,tile=${GRID}x${GRID}`, '-frames:v', '1', join(dir, `${name}-film.png`)]);
    const [still, film] = [join(out, `${name}.webp`), join(out, 'film', `${name}.webp`)];
    execFileSync('cwebp', ['-quiet', '-q', '80', '-m', '6', '-resize', '448', '252', join(dir, `${name}.png`), '-o', still]);
    execFileSync('cwebp', ['-quiet', '-q', '66', '-m', '6', join(dir, `${name}-film.png`), '-o', film]);
    console.log(name, statSync(still).size, statSync(film).size);
  }
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
