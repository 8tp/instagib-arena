// /download: the desktop game. The visitor's own system stands first, and what is out comes
// from the game's update channel (server/app-release.ts). Until there is a release it says so.

import { fileFor, INSTALLERS, megabytes, SYSTEM_NAMES, SYSTEMS, type AppRelease, type System } from '../../src/game/app-release';
import { longDate, type Page } from './page';

const NEEDS: Record<System, string> = {
  'windows-x64': 'Windows 10 or later',
  'macos-arm64': 'macOS 12 or later, Apple silicon (M1 or newer)',
  'linux-x64': 'glibc 2.35 or later, for example Ubuntu 22.04',
};

// What the system says about a program that nobody has signed, and where to press.
const WARNINGS: Partial<Record<System, string>> = {
  'windows-x64': `<details><summary>Windows asks once before it starts</summary>
<p>It says <b>Windows protected your PC</b>. Press <b>More info</b>, then <b>Run anyway</b>.</p></details>`,
  'macos-arm64': `<details><summary>macOS asks once before it opens</summary>
<p>It says <b>\u201cInstagib Arena\u201d Not Opened</b>. Press <b>Done</b>, open <b>System Settings</b>, then <b>Privacy &amp; Security</b>, and press <b>Open Anyway</b>.</p></details>`,
};

const link = (cls: string, url: string, words: string, size: number) => `<a class="${cls}" href="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"><span>${words}</span> <small>${megabytes(size)}</small></a>`;

function files(out: AppRelease, mine: System | null, signed: boolean): string {
  const order = mine && fileFor(out, mine) ? [mine, ...SYSTEMS.filter((s) => s !== mine)] : SYSTEMS;
  const rows = order.flatMap((s) => {
    const file = fileFor(out, s);
    const first = s === mine;
    return file ? [`<li>${link(first ? 'play get' : 'get', file.url, first ? `Download for ${SYSTEM_NAMES[s]}` : SYSTEM_NAMES[s], file.size)}<p class="meta">${NEEDS[s]}</p></li>`] : [];
  });
  const zips = order.flatMap((s) => {
    const zip = out.files[s];
    return zip && out.files[INSTALLERS[s] ?? ''] ? [`<li><a href="${zip.url}">${SYSTEM_NAMES[s]} ZIP</a>, ${megabytes(zip.size)}</li>`] : [];
  });
  const warnings = signed ? [] : SYSTEMS.filter((s) => (mine === null || !fileFor(out, mine) || s === mine) && fileFor(out, s)).map((s) => WARNINGS[s] ?? '');
  return `<p class="meta">Version ${out.version}, ${longDate(out.date)}</p>
<ul class="files">${rows.join('')}</ul>
${warnings.join('')}${zips.length ? `<details><summary>Without an installer</summary><ul>${zips.join('')}</ul><p>Unpack it first, then start the game from the folder.</p></details>` : ''}`;
}

export const DOWNLOAD_PATH = '/download';

export function downloadPage(out: AppRelease | null, mine: System | null, signed: boolean): Page {
  return {
    path: DOWNLOAD_PATH,
    title: 'Download Instagib Arena for Windows, macOS and Linux',
    description: 'The desktop version of Instagib Arena, free for Windows, macOS and Linux. Raw mouse input, more frames, and the same account and matches as in the browser.',
    heading: 'Download',
    body: `<p class="lede">The same game without the browser. Your mouse is read directly, every frame comes sooner, and you play with the same account in the same matches.</p>
${out ? files(out, mine, signed) : '<p class="lede"><b>Soon.</b> Until then you can play in the browser.</p>'}
<figure><img class="wide" src="/ui/app.webp" width="1440" height="810" alt="A match in the desktop version: one shot hits a robot on a street at dusk, another one runs for cover"></figure>
<h2>What is different</h2>
<ul>
<li>Every report of your mouse counts, up to 8000 a second, without acceleration.</li>
<li>No frame limit, and G-Sync, FreeSync and V-Sync if you want them.</li>
<li>Discord shows your match, and friends can join from there.</li>
<li>It updates itself, never in the middle of a match.</li>
</ul>`,
  };
}
