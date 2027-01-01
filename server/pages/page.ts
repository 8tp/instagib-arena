// One page the server draws. What is on them lives beside this file; the frame
// around them (head, style, menu, footer) is server/seo-pages.ts.

import { createHash } from 'node:crypto';
import { whereOpen } from '../where-open';
import dates from './dates.json';

export const ORIGIN = 'https://instagib.win';

// The games hall and case battles, closed by the server's switch (docs/casino.md): then no page
// but the terms and the privacy page speaks of them. With `site` they are open here.
export const hallOpen = whereOpen() !== 'off';

export type Picture = { src: string; width: number; height: number; alt: string };

export type Page = {
  path: string;
  title: string; // <title> (≤ 60 chars reads best in results)
  description: string; // meta description (≤ 160 chars)
  heading: string;
  body: string; // trusted HTML (built here, user data escaped)
  image?: Picture; // for link previews; the game's own picture otherwise
  dated?: boolean; // says on the page when it last changed
};

// The day a page's words last changed, for the sitemap. dates.json is written by
// scripts/page-dates.ts; tests/pages.test.ts fails while it is behind the pages.
const DATES: Record<string, { date: string; hash: string } | undefined> = dates;
export const fingerprint = (words: string): string => createHash('sha256').update(words).digest('hex').slice(0, 12);
export const pageWords = (p: Page): string => [p.title, p.description, p.heading, p.body].join('\n');
export const changedOn = (path: string): string | undefined => DATES[path]?.date;
export const datedHash = (path: string): string | undefined => DATES[path]?.hash;

export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
