#!/usr/bin/env node
// Makes the pictures of the cases: public/ui/crate.webp (menu, results, letters), the same of the
// other kinds the Locker shows (crate-weapon.webp …), crate-open.webp, and public/news/cases.webp.
// Run it again when the case looks different:
//
//   npx vite --port 5241 &
//   node scripts/case-pictures.mjs --base http://localhost:5241 [--browser ./launch.mjs]
//
// Needs cwebp. --browser: as for card-pictures.mjs.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const OPEN = 0.36; // how far the lid is up, of all the way
const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const base = arg('base', 'http://localhost:5173');
const own = arg('browser');
const out = resolve(import.meta.dirname, '../public');
const launch = own
  ? (await import(pathToFileURL(resolve(own)).href)).launch
  : async ({ width, height, dpr }) => {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch();
      return { browser, page: await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }) };
    };
const dir = mkdtempSync(join(tmpdir(), 'case-'));
const { browser, page } = await launch({ width: 1280, height: 720, dpr: 1 });
const done = (file, from, ...how) => {
  execFileSync('cwebp', ['-quiet', '-m', '6', ...how, join(dir, from), '-o', join(out, file)]);
  console.log(file, statSync(join(out, file)).size);
};
try {
  // The case page, with a handle on its stage.
  await page.route(/\/case\/stage\.ts(\?|$)/, async (r) => {
    const a = await r.fetch();
    const text = await a.text();
    if (!text.includes('this.cam = host.camera;')) throw new Error('stage.ts has changed');
    await r.fulfill({ response: a, body: text.replace('this.cam = host.camera;', 'window.__stage = this; this.cam = host.camera;') });
  });
  await page.goto(`${base}/?juicelab=case&case=hat`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__stage && document.querySelector('.cs-acts [data-anchor="open"]'), null, { timeout: 60000 });
  await page.waitForTimeout(3000); // light, shaders, the case on the ground

  // Alone, in the light all menu pictures have.
  const alone = await page.evaluate(async (OPEN) => {
    const [{ Crate, CrateShapes }, { Studio }] = await Promise.all([import('/src/screens/case/crate.ts'), import('/src/screens/stage/studio.ts')]);
    const { host, crate } = window.__stage;
    const V = crate.at.constructor;
    const studio = new Studio(host.renderer, host.scene.environment);
    const shapes = new CrateShapes();
    const pics = {};
    for (const [name, id, open] of [['crate', 'hat'], ['crate-weapon', 'weapon'], ['crate-accessory', 'accessory'], ['crate-taunt', 'taunt'], ['crate-open', 'hat', true]]) {
      const c = new Crate(studio.scene, id, new V(), shapes, { yaw: -0.42 });
      if (open) {
        c.open(OPEN);
        for (let i = 0; i < 400; i++) c.update(1 / 60);
      }
      const { src } = await studio.draw({ w: 1500, h: 1300, look: [0, open ? 0.62 : 0.46, 0], dist: open ? 5 : 3.9, up: 1.05, fov: 22 }, true);
      const blob = await (await fetch(src)).blob();
      pics[name] = await new Promise((done) => {
        const f = new FileReader();
        f.onload = () => done(f.result);
        f.readAsDataURL(blob);
      });
      c.dispose();
    }
    shapes.dispose();
    return pics;
  }, OPEN);
  for (const [name, url] of Object.entries(alone)) {
    writeFileSync(join(dir, name), Buffer.from(url.split(',')[1], 'base64'));
    done(`ui/${name}.webp`, name, '-q', '60', '-alpha_q', '60', '-sharp_yuv', '-resize', '0', name === 'crate-open' ? '281' : '231');
  }

  // On the street, with something worth having coming out of it.
  await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
  await page.evaluate(async (OPEN) => {
    const [{ Crate, CrateShapes }, { Character }, { attachRailgun }, { railgunFinishById }, { WornGearCtor, wearLook }] = await Promise.all(
      ['screens/case/crate', 'game/character/character', 'game/character/gun', 'game/cosmetics', 'economy/gear'].map((f) => import(`/src/${f}.ts`)));
    const s = window.__stage;
    s.stop();
    const { scene, camera } = s.host;
    const V = s.crate.at.constructor;
    s.me.root.visible = s.crate.root.visible = false;
    const shapes = new CrateShapes();
    for (const [x, z, yaw, open] of [[0.2, 16.6, 0.34], [1.62, 17.3, -0.24, true], [3.1, 16.6, -0.42]]) {
      const c = new Crate(scene, 'hat', new V(x, 0, z), shapes, { yaw });
      if (open) c.open(OPEN);
      for (let i = 0; i < 400; i++) c.update(1 / 60);
    }
    const ch = new Character({ colorHex: '#ff3d3d' });
    const gear = new WornGearCtor(ch, { close: true });
    wearLook(gear, 'hat', { d: 'hat.crown' });
    for (let i = 0; i < 24; i++) gear.update(1 / 30);
    const hat = ch.sockets.headTop.children.find((o) => o.name === 'gear.hat');
    scene.add(hat);
    hat.position.set(0.86, 1.66, 17.5);
    hat.rotation.set(0.34, 0.4, 0.3);
    hat.scale.setScalar(1.6);
    const gun = attachRailgun(ch, railgunFinishById('gun.gold').data);
    gun.setCharge(1);
    scene.add(gun);
    gun.position.set(2.42, 1.5, 17.4);
    gun.rotation.set(0.5, 1.9, 0, 'YXZ');
    gun.scale.setScalar(0.85);
    camera.position.set(1.66, 1.6, 22.6);
    camera.fov = 25;
    camera.aspect = 16 / 9;
    camera.lookAt(new V(1.66, 1.02, 17));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    await s.host.warm(scene);
    for (let i = 0; i < 3; i++) s.host.render();
  }, OPEN);
  await page.screenshot({ path: join(dir, 'news.png') });
  done('news/cases.webp', 'news.png', '-q', '80', '-resize', '640', '360');
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
