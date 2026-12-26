#!/usr/bin/env node
// Makes the two pictures of the spot where a controller is tried out over a match, where there
// is no renderer to spare (src/screens/pad/flat-try.ts): street.png, the menu's street all the
// way round from where you stand, and run.png, three robots in eight steps of their run. Run it
// again when the street or the robots look different, then:
//
//   npx vite --port 5241 &
//   node scripts/try-pictures.mjs --base http://localhost:5241 --out /tmp/try [--browser ./launch.mjs]
//   cwebp -q 74 -resize 3072 0 /tmp/try/street.png -o src/assets/try/street.webp
//   cwebp -q 80 -alpha_q 80 /tmp/try/run.png -o src/assets/try/run.webp
//
// It turns the view of the Controller tab itself. --browser: as for card-pictures.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const base = arg('base', 'http://localhost:5173');
const out = resolve(arg('out', 'try-pictures'));
const own = arg('browser');
const launch = own
  ? (await import(pathToFileURL(resolve(own)).href)).launch
  : async ({ width, height, dpr }) => {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch();
      return { browser, page: await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }) };
    };
mkdirSync(out, { recursive: true });
const { browser, page } = await launch({ width: 2880, height: 1620, dpr: 1 });

// The page's own files, with a handle on them.
const change = (file, from, to) => page.route(new RegExp(`/${file.replace(/\./g, '\\.')}(\\?|$)`), async (r) => {
  const a = await r.fetch();
  const text = await a.text();
  if (!text.includes(from)) throw new Error(`${file} has no "${from}"`);
  await r.fulfill({ response: a, body: text.replace(from, to) });
});
await change('src/screens/stage/view-try.ts', 'this.was = ', 'window.__view = this; this.was = ');
await change('src/pad/tryout.ts', 'return me;', 'window.__try = me; return me;');
await change('src/screens/pad/TryScreen.tsx', 'Math.min(SHARP,', 'Math.max(2.2,');
try {
  const settings = { hideViewmodel: true, fov: 64 / 0.62 }; // TryScreen's `closer` makes it 64
  await page.goto(`${base}/?uilab=settings&tab=pad&set=${encodeURIComponent(JSON.stringify(settings))}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__view?.mesh, null, { timeout: 60000 });
  await page.waitForTimeout(4000); // hands, shapes, light

  const save = async (name, make) => {
    const { url, ...rest } = await page.evaluate(make);
    writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(name, rest);
  };
  // Narrow strips from the middle of the picture, side by side: a cylinder.
  await save('street', () => {
    const v = window.__view;
    const from = document.querySelector('.sc-screen canvas');
    const [w, h] = [from.width, from.height];
    const f = h / 2 / Math.tan((v.cam.fov * Math.PI) / 360);
    const wide = Math.round(2 * Math.PI * f);
    const c = Object.assign(document.createElement('canvas'), { width: wide, height: h });
    const g = c.getContext('2d');
    for (const r of v.robots) r.group.visible = false;
    const N = 180;
    window.__try.pitch = 0;
    for (let i = 0; i < N; i++) {
      window.__try.yaw = ((i + 0.5) / N) * 2 * Math.PI;
      v.frame(0.001, true);
      const [a, b] = [Math.round((i / N) * wide), Math.round(((i + 1) / N) * wide)];
      g.drawImage(from, (w - (b - a)) / 2, 0, b - a, h, wide - b, 0, b - a, h); // further round is further left
    }
    return { url: c.toDataURL(), wide, high: h, f };
  });
  // Alone in the world, once before black and once before white: what differs is see-through.
  await save('run', async () => {
    const v = window.__view;
    const from = document.querySelector('.sc-screen canvas');
    const [w, h] = [from.width, from.height];
    const px = from.getContext('2d', { willReadFrequently: true });
    const { Color } = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /deps\/three\.js/.test(n)));
    const [black, white] = [new Color('#000'), new Color('#fff')];
    const [WIDE, HIGH, STEPS, FAR, PACE, LONG] = [140, 150, 8, 12, 4.2, 2.52]; // LONG: m, one whole step of theirs
    const who = [0, 2, 1];
    const c = Object.assign(document.createElement('canvas'), { width: WIDE * STEPS, height: HIGH * who.length });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    for (const o of v.scene.children) if (!o.isLight && o !== v.cam && !v.robots.some((r) => r.group === o)) o.visible = false;
    v.s = { ...v.s, fov: 11 };
    window.__try.yaw = Math.PI;
    window.__try.pitch = Math.atan2(0.92 - 1.6, FAR);
    const [x0, z0] = [v.cam.position.x, v.cam.position.z];
    who.forEach((n, row) => {
      v.robots.forEach((b, i) => { b.group.visible = i === n; });
      const t = window.__try.targets[n];
      let gone = 0;
      const go = (dt, bg) => {
        gone += PACE * dt;
        [t.x, t.z, t.yaw] = [x0 - gone, z0 + FAR, Math.PI / 2];
        v.cam.position.x = t.x;
        v.scene.background = bg;
        v.frame(dt, true);
        return px.getImageData(0, 0, w, h);
      };
      for (let i = 0; i < 90; i++) go(1 / 60, black);
      for (let k = 0; k < STEPS; k++) {
        const B = go(0.0001, black).data;
        const W = go(0.0001, white).data;
        const o = new ImageData(w, h);
        const [b0, all] = [B[0], W[0] - B[0]];
        for (let i = 0; i < o.data.length; i += 4) {
          const a = Math.max(0, Math.min(1, 1 - (W[i] - B[i] + W[i + 1] - B[i + 1] + W[i + 2] - B[i + 2]) / 3 / all));
          for (let j = 0; j < 3 && a > 0.02; j++) o.data[i + j] = Math.min(255, (B[i + j] - b0 * (1 - a)) / a);
          o.data[i + 3] = a * 255;
        }
        const one = Object.assign(document.createElement('canvas'), { width: w, height: h });
        one.getContext('2d').putImageData(o, 0, 0);
        const m = h / 2 / Math.tan((v.cam.fov * Math.PI) / 360) / Math.hypot(FAR, 0.68); // px, 71.4 of them a meter afterwards
        const [sw, sh] = [(2.1 * m * WIDE) / HIGH, 2.1 * m];
        g.drawImage(one, (w - sw) / 2, (h - sh) / 2, sw, sh, k * WIDE, row * HIGH, WIDE, HIGH);
        for (let i = 0; i < 5; i++) go(LONG / PACE / STEPS / 5, black);
      }
    });
    return { url: c.toDataURL(), wide: c.width, high: c.height };
  });
} finally {
  await browser.close();
}
