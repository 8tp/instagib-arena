#!/usr/bin/env node
// Makes the pictures of the player cards (src/assets/cards/<card>.webp, 1360x592)
// from the drawn cards, once, by hand, and of what goes over them: fx/<effect>.webp
// and border/<border>.webp on the same size, and window/<border>.webp, 1440x810, the
// border round a whole window. The killcam's board and the full-screen moments of the
// replays show these. Run it again after adding or changing one:
//
//   npx vite --port 5241 &
//   node scripts/card-pictures.mjs --base http://localhost:5241 [--what cards,fx,borders] [--only tide,koi] [--browser ./launch.mjs]
//
// It photographs /cardlab (src/ui/CardLab.tsx) in size `picture`. --browser is a
// module with launch({ width, height, dpr }) → { browser, page } of Playwright;
// without it playwright-core is used, which is not a dependency of the game.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const base = arg('base', 'http://localhost:5173');
const only = arg('only', '').split(',').filter(Boolean);
const what = arg('what', 'cards,fx,borders').split(',');
const out = resolve(arg('out', 'src/assets/cards'));
const SKIP = ['slate']; // everybody's first card: their own colour says more
const W = 1360, H = 592;

const own = arg('browser');
const launch = own
  ? (await import(pathToFileURL(resolve(own)).href)).launch
  : async ({ width, height, dpr }) => {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch();
      return { browser, page: await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }) };
    };

for (const d of ['', 'fx', 'border', 'window']) mkdirSync(`${out}/${d}`, { recursive: true });
const { browser, page } = await launch({ width: 760, height: 700, dpr: 4 });
let total = 0;
// One or more photographs on top of each other as one file; `hole`: nothing inside
// that many pixels from the edge in the first.
async function save(name, pngs, w, h, hole = 0) {
  const b64 = await page.evaluate(async ([list, w, h, hole]) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d');
    for (const [i, src] of list.entries()) {
      g.drawImage(await createImageBitmap(await (await fetch(`data:image/png;base64,${src}`)).blob()), 0, 0, w, h);
      if (!i && hole) g.clearRect(hole, hole, w - hole * 2, h - hole * 2);
    }
    const buf = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.8 })).arrayBuffer());
    let s = '';
    for (let k = 0; k < buf.length; k += 8192) s += String.fromCharCode(...buf.subarray(k, k + 8192));
    return btoa(s);
  }, [pngs.map((p) => p.toString('base64')), w, h, hole]);
  const file = Buffer.from(b64, 'base64');
  total += file.length;
  writeFileSync(`${out}/${name}.webp`, file);
  console.log(`${name.padEnd(20)} ${(file.length / 1024).toFixed(1)} KB`);
}
const wanted = (id) => !only.length || only.includes(id);

// An effect or a border as it stands on the lowest graphics, on nothing.
async function parts() {
  await page.goto(`${base}/cardlab?show=fx&still=1`, { waitUntil: 'load' });
  await page.waitForSelector('#lab[data-ready=true] .pcard', { timeout: 30000 });
  const ids = await page.evaluate(async () => {
    const { CARD_FX, CARD_BORDERS } = await import('/src/game/card-parts.ts');
    window.art = await import('/src/ui/card/art.ts');
    document.body.innerHTML = '<div id="shot" class="pc-still"></div>';
    document.head.insertAdjacentHTML('beforeend', '<style>html,body,#root{background:none!important}#shot{position:fixed;left:0;top:0;overflow:hidden}</style>');
    return { fx: CARD_FX.slice(1).map((x) => x.id), border: CARD_BORDERS.slice(1).map((x) => x.id) };
  });
  // (2 css px to a unit, 2 real ones to each: the size of the pictures.)
  const shot = async (fn, id, w, h) => {
    const any = await page.evaluate(async ([fn, id, w, h]) => {
      const el = document.getElementById('shot');
      Object.assign(el.style, { width: `${w * 2}px`, height: `${h * 2}px` });
      el.innerHTML = window.art[fn](id, w, h);
      await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode()));
      return !!el.innerHTML;
    }, [fn, id, w, h]);
    return any ? [await page.locator('#shot').screenshot({ type: 'png', omitBackground: true })] : [];
  };
  if (what.includes('fx')) for (const id of ids.fx) if (wanted(id.slice(7))) await save(`fx/${id.slice(7)}`, await shot('fxHtml', id, 340, 148), 1360, 592);
  if (what.includes('borders'))
    for (const id of ids.border)
      if (wanted(id.slice(7)))
        for (const [dir, w, h] of [['border', 340, 148], ['window', 360, 202.5]]) await save(`${dir}/${id.slice(7)}`, [...(await shot('frameHtml', id, w, h)), ...(await shot('overHtml', id, w, h))], w * 4, h * 4, 32);
}
try {
  await parts();
  if (what.includes('cards')) for (const show of ['cards', 'old']) {
    await page.goto(`${base}/cardlab?show=${show}&size=picture`, { waitUntil: 'load' });
    await page.waitForSelector('#lab[data-ready=true] .pcard', { timeout: 30000 });
    await page.addStyleTag({ content: '.pcard{border-radius:0!important}' });
    const ids = await page.evaluate(async (which) => {
      const { CARD_STYLES } = await import('/src/game/cosmetics.ts');
      return CARD_STYLES.filter((c) => (which === 'cards') === !!c.scene).map((c) => c.id.replace('card.', ''));
    }, show);
    for (const [i, id] of ids.entries()) {
      if (SKIP.includes(id) || !wanted(id)) continue;
      const card = page.locator('.pcard').nth(i);
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1600); // (it moves only on screen: let it get going)
      await save(id, [await card.screenshot({ type: 'png' })], W, H);
    }
  }
} finally {
  await browser.close();
}
console.log(`total ${(total / 1024).toFixed(0)} KB`);
