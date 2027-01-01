// Crawlable content pages. The game itself is a JS-only SPA, so search engines
// (and the social/AI scrapers that don't run JS) only ever saw the landing
// shell. These are small server-rendered HTML pages — no scripts, inline CSS,
// self-hosted fonts — that answer what people actually search for: what
// instagib is, how to play, the maps, and the live leaderboard. Each links to
// /play. The sitemap is made from the same list. What they say is in server/pages.

import type { Express, Response } from 'express';
import { systemOf } from '../src/game/app-release';
import { appOffered, appRelease, appSigned } from './app-release';
import { getLeaderboard, type LeaderboardEntry } from './db';
import { BASICS } from './pages/basics';
import { CHANGELOG } from './pages/changelog';
import { DOWNLOAD_PATH, downloadPage } from './pages/download';
import { DRIVE_IN } from './pages/drive-in';
import { FAQ } from './pages/faq';
import { HILL } from './pages/hill';
import { LEGAL_PAGES } from './pages/legal';
import { MAP_PAGES } from './pages/maps';
import { MOVEMENT } from './pages/movement';
import { changedOn, longDate, ORIGIN, pageWords, type Page } from './pages/page';
import { RANKED } from './pages/ranked';
import { SHELL_WORDS } from './pages/shell';
import { TRAINING } from './pages/training';

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CHIP = 'Sec-CH-UA-Arch, Sec-CH-UA-Bitness';

const NAV: ReadonlyArray<readonly [string, string]> = [
  ['/what-is-instagib', 'What is instagib?'],
  ['/how-to-play', 'How to play'],
  ['/movement', 'Movement'],
  ['/maps', 'Maps'],
  ['/drive-in', 'Drive-in'],
  ['/leaderboard', 'Leaderboard'],
  ...(appOffered ? [[DOWNLOAD_PATH, 'Download'] as const] : []),
];

// At the foot of every page.
const LOW: ReadonlyArray<readonly [string, string]> = [
  ['/', 'Home'],
  ['/play', 'Play'],
  ['/changelog', "What's new"],
  ['/faq', 'Questions'],
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['https://github.com/8tp/instagib-arena', 'Source code'],
];

const COVER = { src: '/share.jpg', width: 1200, height: 630, alt: 'A blue robot aiming a railgun, and the instagib logo' };

// The colors and faces of src/kit (tokens.css, type.css).
const STYLE = `
@font-face{font-family:'Arena Big';src:url(/fonts/kit/ArenaBig.woff2) format('woff2');font-display:swap}
@font-face{font-family:'Sofia Sans Condensed';src:url(/fonts/kit/SofiaSansCondensed-800.woff2) format('woff2');font-weight:800;font-display:swap;unicode-range:U+0020-007E,U+00A0,U+00D7,U+2013,U+2018-2019,U+201C-201D,U+2022,U+2026}
@font-face{font-family:'Sofia Sans Condensed';src:url(/fonts/kit/SofiaSansCondensed-800-lat.woff2) format('woff2');font-weight:800;font-display:swap;unicode-range:U+00A1-00D6,U+00D8-00FF,U+0131,U+0152-0153,U+2014,U+201A,U+201E,U+20AC,U+2122,U+2191,U+2193,U+2212}
*{box-sizing:border-box}
html{background:#2e1c3c}
body{margin:0;color:#fbf0dc;font:800 20px/1.5 'Sofia Sans Condensed','Arial Narrow',system-ui,sans-serif;word-spacing:.05em;-webkit-font-smoothing:antialiased;background:linear-gradient(rgba(46,28,60,.35),#2e1c3c 420px),url(/ui/street.webp) 50% 0/max(100vw,1144px) auto no-repeat}
a{color:#ffc71f}
header,main,footer{max-width:820px;margin:0 auto;padding:0 22px}
header{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:18px;padding-top:22px;padding-bottom:26px}
.brand img{display:block;width:250px;height:auto}
nav{display:flex;flex-wrap:wrap;gap:14px 10px}
nav a,.play{display:inline-block;border-radius:5px;text-decoration:none;line-height:1}
nav a{padding:10px 13px;background:#432d57;color:#fbf0dc;box-shadow:0 5px 0 #23142f;font-size:18px}
nav a:hover{background:#5f447a}
nav a[aria-current]{background:#fbf0dc;color:#241630;box-shadow:0 5px 0 #c3a184}
h1,h2{font-family:'Arena Big','Sofia Sans Condensed','Arial Narrow',sans-serif;font-weight:400;line-height:1.05;text-shadow:0 1px 2px rgba(36,22,48,.75)}
h1{font-size:64px;margin:26px 0 12px}
h2{font-size:36px;margin:40px 0 8px}
h2 a{color:inherit}
p,ul,ol{margin:12px 0}
li{margin:6px 0}
.lede{font-size:24px;line-height:1.4}
.play{margin:30px 0 8px;padding:16px 24px 14px;background:#ffc71f;color:#241630;box-shadow:0 7px 0 #c67c00;font:400 40px/1 'Arena Big','Sofia Sans Condensed','Arial Narrow',sans-serif}
.play:hover{background:#ffd95c}
header .play{margin:0 0 7px}
:focus-visible{outline:4px solid #fbf0dc;outline-offset:4px}
table{width:100%;border-collapse:collapse;margin:14px 0}
tr:nth-child(odd)>td{background:rgba(36,22,48,.5)}
th,td{padding:8px 12px;text-align:left}
th{font-size:17px}
td.n,th.n{text-align:right;white-space:nowrap;font-feature-settings:'tnum'}
kbd{display:inline-block;min-width:2em;padding:3px 9px;border-radius:5px;background:#fbf0dc;color:#241630;box-shadow:0 4px 0 #c3a184;font:inherit;font-size:17px;line-height:1.2;text-align:center}
.map{margin:22px 0;padding:18px 20px;border-radius:5px;background:rgba(36,22,48,.5)}
.map h2,.map p{margin:0 0 8px}
.meta,figcaption,caption,footer{font-size:18px;opacity:.85}
.wide{display:block;width:100%;height:auto;border-radius:5px}
figure{margin:18px 0}
figcaption{margin-top:8px}
caption{text-align:left;margin-bottom:6px}
.bars th{width:5.5em;white-space:nowrap}
.bars i{display:block;padding:2px 10px;border-radius:3px;background:#ffc71f;color:#241630;font-style:normal;text-align:right}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:26px 22px;padding:0;list-style:none}
.cards li,.cards p{margin:0}
.cards a{display:block;color:inherit;text-decoration:none}
.cards img{display:block;width:100%;height:auto;border-radius:5px}
.cards a:hover strong{color:#ffc71f}
.cards strong{display:block;margin:8px 0 0;font:400 34px/1.05 'Arena Big','Sofia Sans Condensed','Arial Narrow',sans-serif}
details{margin:12px 0;padding:10px 18px;border-radius:5px;background:rgba(36,22,48,.5)}
summary{cursor:pointer;font-size:24px}
code{font:600 16px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.sums{padding:0;list-style:none}
summary small{margin-left:.5em;font-size:18px;opacity:.85}
.files{padding:0;list-style:none}
.files li{margin:0 0 20px}
.files p{margin:12px 0 0}
.get{display:flex;align-items:baseline;justify-content:space-between;gap:18px;max-width:520px;padding:14px 18px 13px;border-radius:5px;background:#432d57;color:#fbf0dc;box-shadow:0 5px 0 #23142f;text-decoration:none;font-size:24px;line-height:1}
.get:hover{background:#5f447a}
.get small{font-size:18px;opacity:.85;white-space:nowrap}
.get.play{margin:0;padding:18px 18px 15px;background:#ffc71f;color:#241630;box-shadow:0 7px 0 #c67c00;font-size:38px}
.get.play:hover{background:#ffd95c}
.get.play small{font:800 22px/1 'Sofia Sans Condensed','Arial Narrow',sans-serif}
.gap{background:#ff5a3c;color:#241630;padding:0 .3em}
footer{padding-top:40px;padding-bottom:40px}
footer nav{margin-top:14px;gap:6px 18px}
footer nav a{padding:4px 0;background:none;box-shadow:none;color:#ffc71f;font-size:18px}
footer nav a:hover,footer nav a[aria-current]{background:none;box-shadow:none;color:#fbf0dc}
@media (max-width:600px){h1{font-size:48px}.brand img{width:190px}}
`;

// Where the page sits, for search results: Home › Maps › Backrooms.
function crumbs(p: Page): string {
  const up = PAGES.filter((q) => p.path.startsWith(`${q.path}/`));
  const trail = [{ name: 'Instagib Arena', path: '/' }, ...[...up, p].map((q) => ({ name: q.heading, path: q.path }))];
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${ORIGIN}${t.path}` })),
  }).replace(/</g, '\\u003c');
}

function render(p: Page): string {
  const here = (href: string) => (href === p.path ? ' aria-current="page"' : p.path.startsWith(`${href}/`) ? ' aria-current="true"' : '');
  const nav = NAV.map(
    ([href, label]) => `<a href="${href}"${here(href)}>${label}</a>`,
  ).join('');
  const low = LOW.map(
    ([href, label]) => `<a href="${href}"${href === p.path ? ' aria-current="page"' : ''}>${label}</a>`,
  ).join('');
  const url = `${ORIGIN}${p.path}`;
  const image = p.image ?? COVER;
  const changed = p.dated ? changedOn(p.path) : undefined;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Instagib Arena">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:image" content="${ORIGIN}${image.src}">
<meta property="og:image:width" content="${image.width}">
<meta property="og:image:height" content="${image.height}">
<meta property="og:image:alt" content="${esc(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${crumbs(p)}</script>
<style>${STYLE}</style>
</head>
<body>
<header><a class="brand" href="/"><img src="/ui/logo.webp" width="760" height="266" alt="Instagib Arena"></a><a class="play" href="/play">Play</a><nav>${nav}</nav></header>
<main>
<h1>${esc(p.heading)}</h1>
${changed ? `<p class="meta">Last changed ${longDate(changed)}</p>\n` : ''}${p.body}
<a class="play" href="/play">Play</a>
</main>
<footer>Instagib Arena is free and open source, and runs in your browser. <nav aria-label="More">${low}</nav></footer>
</body>
</html>`;
}

const PAGES: readonly Page[] = [...BASICS, FAQ, MOVEMENT, HILL, RANKED, TRAINING, ...MAP_PAGES, DRIVE_IN, CHANGELOG, ...LEGAL_PAGES];

// The live board: re-rendered at most once a minute (it's a full-table sort).
const BOARD_TTL_MS = 60_000;
let boardCache: { at: number; html: string } | null = null;
export const clearBoardPage = (): void => { boardCache = null; };

const count = (n: number): string => n.toLocaleString('en-US'); // as in the game

function leaderboardPage(): string {
  const now = Date.now();
  if (boardCache && now - boardCache.at < BOARD_TTL_MS) return boardCache.html;
  let rows: LeaderboardEntry[] = [];
  try {
    rows = getLeaderboard({ sort: 'kills', limit: 50 });
  } catch {
    rows = [];
  }
  const table = rows.length
    ? `<table><thead><tr><th class="n">#</th><th>Player</th><th class="n">Kills</th><th class="n">Wins</th><th class="n">K/D</th><th class="n">Best streak</th></tr></thead><tbody>${rows
        .map(
          (r, i) =>
            `<tr><td class="n">${i + 1}</td><td>${esc(r.userName)}</td><td class="n">${count(r.totalKills)}</td><td class="n">${count(r.totalWins)}</td><td class="n">${r.kd.toFixed(2)}</td><td class="n">${r.bestKillStreak}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p>Nobody yet. Be the first.</p>';
  const html = render({
    path: '/leaderboard',
    title: 'Leaderboard: Top Instagib Arena Players',
    description:
      'The top 50 Instagib Arena players by career kills, with wins, K/D and best kill streak. Updated live from the game server.',
    heading: 'Leaderboard',
    body: `<p class="lede">The top 50 players by career kills, straight from the game server. Daily and weekly boards, K/D and accuracy are in the game.</p>${table}<p>Only online matches count. Matches against bots do not. The ladder for duels is in the game too: <a href="/ranked">how ranked works</a>.</p>`,
  });
  boardCache = { at: now, html };
  return html;
}

// Every address a search engine should know, the game's own two first.
export const SITE: readonly string[] = ['/', '/play', ...PAGES.map((p) => p.path), '/leaderboard', ...(appOffered ? [DOWNLOAD_PATH] : [])];

// What a page says, for the day it last changed. null: a page without a day of its own.
export function wordsOf(path: string): string | null {
  const shell = SHELL_WORDS[path];
  if (shell) return `${shell.title}\n${shell.description}`;
  const page = PAGES.find((p) => p.path === path);
  return page ? pageWords(page) : null;
}

function sitemap(): string {
  const urls = SITE.map((path) => {
    const day = changedOn(path);
    return `  <url><loc>${ORIGIN}${path}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

function send(res: Response, html: string, maxAge: number) {
  res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
  res.type('html').send(html);
}

// Unknown URLs get a real 404 (not the app shell with a 200, which search
// engines index as duplicate "soft 404" pages).
export const NOT_FOUND_HTML = render({
  path: '/404',
  title: 'Page not found | Instagib Arena',
  description: 'This page does not exist.',
  heading: 'Page not found',
  body: '',
}).replace('<meta name="color-scheme" content="dark">', '<meta name="color-scheme" content="dark">\n<meta name="robots" content="noindex">');

export function mountSeoPages(app: Express): void {
  for (const page of PAGES) {
    const html = render(page);
    app.get(page.path, (_req, res) => send(res, html, 3600));
  }
  // Cul-de-sac's old name keeps working.
  app.get('/maps/nuketown', (_req, res) => res.redirect(301, '/maps/cul-de-sac'));
  app.get('/leaderboard', (_req, res) => send(res, leaderboardPage(), 60));
  // Another one for every system, and a new one with every release of the desktop game.
  if (appOffered) {
    app.get(DOWNLOAD_PATH, async (req, res) => {
      const said = (name: string) => req.get(`sec-ch-ua-${name}`)?.replace(/"/g, '').toLowerCase();
      const mine = systemOf({ platform: said('platform'), chip: said('arch'), bits: said('bitness'), mobile: said('mobile') === '?1', agent: req.get('user-agent') });
      const out = await appRelease();
      // Which chip it has, a browser says only when asked, and `Critical-CH` has it say so at once.
      res.setHeader('Accept-CH', CHIP);
      res.setHeader('Critical-CH', CHIP);
      res.setHeader('Vary', `User-Agent, Sec-CH-UA-Platform, Sec-CH-UA-Mobile, ${CHIP}`);
      send(res, render(downloadPage(out, mine, appSigned)), out.keep);
    });
  }
  const map = sitemap();
  app.get('/sitemap.xml', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/xml').send(map);
  });
}
