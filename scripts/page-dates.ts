// Writes the day a page's words last changed (server/pages/dates.json), for the sitemap
// and the "last changed" line: today for every page that says something else than the
// live site (origin/main), the live date for the rest. Run it after editing a page, and
// once more on the day of a release.
//
//   node --import tsx scripts/page-dates.ts           write
//   node --import tsx scripts/page-dates.ts --check   fail when a page has no date, or a
//                                                     gap only the owner can fill (Dockerfile)

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The pages import the server's database, which opens on import: give it an empty one.
const dir = mkdtempSync(join(tmpdir(), 'instagib-dates-'));
process.env.DATA_DIR = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

const { SITE, wordsOf } = await import('../server/seo-pages');
const { datedHash, fingerprint } = await import('../server/pages/page');
const { openGaps } = await import('../server/pages/legal');

const words = new Map<string, string>();
for (const path of SITE) {
  const w = wordsOf(path); // null: the leaderboard, different every minute
  if (w !== null) words.set(path, fingerprint(w));
}

if (process.argv.includes('--check')) {
  const undated = [...words].filter(([path, hash]) => datedHash(path) !== hash).map(([path]) => path);
  if (undated.length) console.error(`No date for the words on ${undated.join(', ')}: run scripts/page-dates.ts`);
  if (openGaps().length) console.error(`/privacy and /terms still have gaps: ${openGaps().join(', ')} (OWNER in server/pages/legal.ts)`);
  process.exit(undated.length || openGaps().length ? 1 : 0);
}

type Dates = Record<string, { date: string; hash: string } | undefined>;
let live: Dates = {};
try {
  live = JSON.parse(execFileSync('git', ['show', 'origin/main:server/pages/dates.json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) as Dates;
} catch {
  // The live site has no dates yet.
}
const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const out: Dates = {};
for (const [path, hash] of words) out[path] = { date: live[path]?.hash === hash ? live[path].date : today, hash };
writeFileSync(new URL('../server/pages/dates.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(Object.entries(out).map(([path, d]) => `${d!.date}  ${path}`).join('\n'));
