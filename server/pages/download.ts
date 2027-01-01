// /download: the desktop game. The visitor's own system stands first, and what is out comes
// from the game's update channel (server/app-release.ts). Until there is a release it says so.

import { CHIPS, fileFor, INSTALLERS, megabytes, SYSTEM_NAMES, SYSTEMS, type AppFile, type AppRelease, type Mine, type System } from '../../src/game/app-release';
import type { Out } from '../app-release';
import { esc, longDate, type Page } from './page';

const NEEDS: Record<System, string> = {
  'windows-x64': 'Windows 10 or later',
  'macos-arm64': 'macOS 12 or later, on a Mac with an M1 or newer',
  'linux-x64': 'glibc 2.35 or later, for example Ubuntu 22.04',
};

const SUMS = '<a href="#checksums">its checksum</a>';
// What the system says about a program that nobody has signed. Where to press only together with
// what makes sure that it is ours.
const WARNINGS: Partial<Record<System, string>> = {
  'windows-x64': `<details><summary>Windows warns before it starts</summary>
<p>It says <b>Windows protected your PC</b>, because the game has no certificate yet. First compare ${SUMS}. If it is the same, press <b>More info</b>, then <b>Run anyway</b>. If not, delete the file.</p></details>`,
  'macos-arm64': `<details><summary>macOS warns before it opens</summary>
<p>It says <b>\u201cInstagib Arena\u201d Not Opened</b>, because the game has no certificate yet. First compare ${SUMS}. If it is the same, press <b>Done</b>, open <b>System Settings</b>, then <b>Privacy &amp; Security</b>, and press <b>Open Anyway</b>. If not, delete the file.</p></details>`,
};
// What prints the sum of a file, in the system's own terminal.
const SUM_OF: Record<System, (file: string) => string> = {
  'windows-x64': (file) => `certutil -hashfile ${file} SHA256`,
  'macos-arm64': (file) => `shasum -a 256 ${file}`,
  'linux-x64': (file) => `sha256sum ${file}`,
};

// Names come out of the signed channel, which has no other letters than those of a name. Above them
// lies whatever the address of the channel says.
const nameOf = (file: AppFile): string => file.url.slice(file.url.lastIndexOf('/') + 1);
const link = (cls: string, file: AppFile, words: string, chip: string) => `<a class="${cls}" href="${esc(file.url)}"><span>${words}</span> <small>${chip}, ${megabytes(file.size)}</small></a>`;

function files(out: AppRelease, mine: Mine, signed: boolean): string {
  const own = mine.system && fileFor(out, mine.system) ? mine.system : null;
  const order = own ? [own, ...SYSTEMS.filter((s) => s !== own)] : SYSTEMS;
  const rows = order.flatMap((s) => {
    const file = fileFor(out, s);
    const big = s === own && mine.sure;
    return file ? [`<li>${link(big ? 'play get' : 'get', file, `${big ? 'Download for ' : ''}${SYSTEM_NAMES[s]}`, CHIPS[s])}<p class="meta">${NEEDS[s]}</p></li>`] : [];
  });
  const zips = order.flatMap((s) => {
    const zip = out.files[s];
    return zip && out.files[INSTALLERS[s] ?? ''] ? [`<li><a href="${esc(zip.url)}">${SYSTEM_NAMES[s]} ZIP</a>, ${megabytes(zip.size)}</li>`] : [];
  });
  const warnings = signed ? [] : SYSTEMS.filter((s) => (own ? s === own : fileFor(out, s))).map((s) => WARNINGS[s] ?? '');
  const all = order.flatMap((s) => [INSTALLERS[s] ?? '', s].flatMap((name) => out.files[name] ?? []));
  const sums = all.map((file) => `<li>${nameOf(file)}<br><code>${file.sha256}</code></li>`);
  const how = order.flatMap((s) => { const file = fileFor(out, s); return file ? [`<li>${SYSTEM_NAMES[s]}: <code>${SUM_OF[s](nameOf(file))}</code></li>`] : []; });
  return `<p class="meta">Version ${out.version}, ${longDate(out.date)}</p>
<ul class="files">${rows.join('')}</ul>
${warnings.join('')}${zips.length ? `<details><summary>Without an installer</summary><ul>${zips.join('')}</ul><p>Unpack it first, then start the game from the folder.</p></details>` : ''}<details><summary>Checksums</summary>
<p id="checksums">A file with another SHA-256 than here is not ours, or did not load to its end.</p><ul class="sums">${sums.join('')}</ul>
<p>What prints it for yours, in a terminal, in the folder the file is in:</p><ul class="sums">${how.join('')}</ul></details>`;
}

const none = (ever: boolean) => `<p class="lede"><b>${ever ? 'Not right now.' : 'Soon.'}</b> ${ever ? 'The download is away for the moment. Look again later, or' : 'Until then you can'} play in the browser.</p>`;

export const DOWNLOAD_PATH = '/download';

export function downloadPage({ release, ever }: Out, mine: Mine, signed: boolean): Page {
  return {
    path: DOWNLOAD_PATH,
    title: 'Download Instagib Arena for Windows, macOS and Linux',
    description: 'The desktop version of Instagib Arena, free for Windows, macOS and Linux. Raw mouse input, more frames, and the same account and matches as in the browser.',
    heading: 'Download',
    body: `<p class="lede">The same game without the browser. Your mouse is read directly, every frame comes sooner, and you play with the same account in the same matches.</p>
${release ? files(release, mine, signed) : none(ever)}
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
