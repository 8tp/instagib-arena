// The pages the server draws, as a search engine and a visitor without JavaScript
// get them: one h1, a title, a description, an address of its own, links that lead
// somewhere, a place in the sitemap and a true date.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import express from 'express';
import { testEnv } from './helpers/server';

testEnv('pages');
// So that /download is there. Nothing answers: it says "Soon".
process.env.APP_CHANNEL_URL = 'http://127.0.0.1:1/channel.json';
process.env.APP_CHANNEL_KEYS = `ed25519:${'11'.repeat(32)}`;
const { mountSeoPages, NOT_FOUND_HTML, SITE, wordsOf } = await import('../server/seo-pages');
const { shellFor, SHELL_WORDS } = await import('../server/pages/shell');
const { changedOn, datedHash, fingerprint, ORIGIN } = await import('../server/pages/page');
const { openGaps } = await import('../server/pages/legal');
const { MAPS } = await import('../server/pages/maps');
const { PLACES } = await import('../server/pages/hill');
const { HILLS } = await import('../src/game/hill/hills');
const { WEEKLY } = await import('../server/pages/training');
const { CHALLENGES } = await import('../src/screens/weekly-words');
const { TURN } = await import('../src/game/training/weekly');

const shell = readFileSync('index.html', 'utf8');
const got = new Map<string, string>();
let http: Server;
let base = '';
let sitemap = '';
before(async () => {
  const app = express();
  mountSeoPages(app);
  app.get('/', (_req, res) => { res.type('html').send(shell); });
  app.get('/play', (_req, res) => { res.type('html').send(shellFor('/play', shell)); });
  app.use(express.static('public', { index: false }));
  http = app.listen(0, '127.0.0.1');
  await new Promise((r) => http.once('listening', r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  await Promise.all(SITE.map(async (path) => {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    got.set(path, await r.text());
  }));
  sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
});
after(() => { http.close(); });

const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
const one = (html: string, re: RegExp, what: string) => {
  const found = all(html, re);
  assert.equal(found.length, 1, `${what}: ${found.length} of them`);
  return found[0];
};
const titleOf = (html: string) => one(html, /<title>([^<]*)<\/title>/g, 'title');
const descriptionOf = (html: string) => one(html, /<meta\s+name="description"\s+content="([^"]*)"/g, 'description');
const visible = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

describe('every page', () => {
  test('one h1, a title and a description that fit, and its own canonical address', () => {
    for (const [path, html] of got) {
      one(visible(html), /<h1[^>]*>([\s\S]*?)<\/h1>/g, `${path} h1`);
      const title = titleOf(html);
      const description = descriptionOf(html);
      assert.ok(title.length >= 10 && title.length <= 62, `${path} title is ${title.length} long`);
      assert.ok(description.length >= 50 && description.length <= 165, `${path} description is ${description.length} long`);
      assert.equal(one(html, /<link rel="canonical" href="([^"]*)"/g, `${path} canonical`), ORIGIN + path);
      assert.equal(one(html, /<meta property="og:url" content="([^"]*)"/g, `${path} og:url`), ORIGIN + path);
    }
  });

  test('no two share a title or a description', () => {
    for (const of of [titleOf, descriptionOf]) {
      const seen = [...got.values()].map(of);
      assert.equal(new Set(seen).size, seen.length);
    }
  });

  test('every link and picture on our own site is there', async () => {
    const wanted = new Map<string, string>();
    for (const [path, html] of got) {
      for (const url of all(visible(html), /(?:href|src|content)="((?:\/|https:\/\/instagib\.win\/)[^"]*)"/g)) wanted.set(url.replace(ORIGIN, '').replace(/&amp;/g, '&'), path);
    }
    const bad: string[] = [];
    await Promise.all([...wanted].map(async ([url, from]) => {
      // Built by Vite, or put there by `npm run sounds`.
      if (url.startsWith('/src/') || url === '/sounds/CREDITS.txt' || url === '/trailer.mp4') return;
      const [path, hash] = url.split('#');
      const r = await fetch(base + path);
      if (r.status !== 200) return void bad.push(`${url} on ${from}: ${r.status}`);
      const html = hash ? await r.text() : '';
      if (hash && !html.includes(`id="${hash}"`)) bad.push(`${url} on ${from}: nothing has that id`);
    }));
    assert.deepEqual(bad, []);
  });

  test('pictures in the text have a size and words for people who can\'t see them', () => {
    for (const [path, html] of got) {
      for (const img of visible(html).match(/<img[^>]*>/g) ?? []) assert.match(img, /(?=.*\bwidth="\d+")(?=.*\bheight="\d+")(?=.*\balt="[^"]+")/, `${path}: ${img}`);
    }
  });

  test('structured data can be read, and claims no ratings', () => {
    for (const [path, html] of got) {
      const data = JSON.parse(one(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, `${path} structured data`));
      assert.ok(['VideoGame', 'BreadcrumbList'].includes(data['@type']), path);
      assert.doesNotMatch(JSON.stringify(data), /aggregateRating|"review/i, path);
    }
  });

  test('privacy and terms are one click away', () => {
    for (const [path, html] of got) for (const to of ['/privacy', '/terms']) assert.ok(html.includes(`href="${to}"`), `${to} from ${path}`);
  });

  test('no dashes in the middle of sentences', () => {
    for (const [path, html] of got) assert.doesNotMatch(visible(html), /\u2014|&mdash;/, path);
  });

  test('people can zoom', () => {
    for (const [path, html] of got) assert.doesNotMatch(one(html, /<meta\s+name="viewport"\s+content="([^"]*)"/g, path), /maximum-scale|user-scalable/);
  });
});

test('the maps pages show the same pictures as the menu', () => {
  for (const { id, slug } of MAPS) for (const kind of ['', '.card']) {
    const menu = `src/assets/maps/${id}${kind}.webp`;
    const page = `public/maps/${slug}${kind.replace('.', '-')}.webp`;
    assert.ok(readFileSync(menu).equals(readFileSync(page)), `the map's picture is newer: cp ${menu} ${page}`);
  }
});

test('the King of the Hill page knows every map and every hill on it', () => {
  assert.deepEqual(Object.keys(PLACES).sort(), MAPS.map((m) => m.id).sort());
  for (const { id } of MAPS) assert.equal(PLACES[id][1], HILLS[id].length, `hills on ${id}: read the line on the page again`);
});

test('/training names the weekly challenges as the game does', () => {
  assert.deepEqual(WEEKLY, Object.fromEntries(TURN.map((id) => [id, [CHALLENGES[id].name, CHALLENGES[id].how]])));
});

describe('the sitemap', () => {
  test('lists every page once, and nothing else', () => {
    assert.deepEqual(all(sitemap, /<loc>([^<]*)<\/loc>/g).sort(), SITE.map((p) => ORIGIN + p).sort());
    assert.ok(readFileSync('public/robots.txt', 'utf8').includes(`Sitemap: ${ORIGIN}/sitemap.xml`));
    assert.ok(!existsSync('public/sitemap.xml'), 'a file would be a second one');
  });

  test('the dates are the days the words last changed', () => {
    const late = SITE.filter((p) => {
      const words = wordsOf(p);
      return words !== null && datedHash(p) !== fingerprint(words);
    });
    assert.deepEqual(late, [], 'changed since their date: run `node --import tsx scripts/page-dates.ts`');
    for (const p of SITE) if (changedOn(p)) assert.match(changedOn(p)!, /^20\d\d-[01]\d-[0-3]\d$/);
  });
});

test('/play has its own words, everywhere the front page has them', () => {
  const html = got.get('/play')!;
  const { title, description } = SHELL_WORDS['/play']!;
  assert.equal(titleOf(html), title);
  for (const name of ['description', 'og:description', 'twitter:description']) assert.match(html, new RegExp(`(name|property)="${name}"\\s+content="${description}"`));
  for (const name of ['og:title', 'twitter:title']) assert.ok(html.includes(`"${name}" content="${title}"`), name);
});

test('the page for wrong addresses stays out of search', () => {
  assert.match(NOT_FOUND_HTML, /<meta name="robots" content="noindex">/);
});

// /privacy must not go live with a red gap in it.
test('nothing is left for the owner to fill in', () => {
  assert.deepEqual(openGaps(), []);
});
