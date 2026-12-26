// What broke in players' browsers: which words, in which file of ours, how often. The
// same thing on the same day is one row with a number, and there is nothing in it about
// whom it happened to: addresses, numbers and whatever is in quotes are taken out first.
import type { BrowserError } from '../src/admin/desk';
import { count, dayOf } from './day-totals';
import { pluck, q } from './economy';
import { sqlite } from './sqlite';

export const ERROR_DAYS = 30;
const KINDS = 50; // a day; the rest is one row
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_browser_errors (
  day   INTEGER NOT NULL, -- days since 1970, UTC
  what  TEXT NOT NULL,
  place TEXT NOT NULL, -- the file, without its version
  n     INTEGER NOT NULL,
  PRIMARY KEY (day, what, place)
);
`);

export const plainError = (text: string): string => text
  .replace(/\b(?:https?|blob|data|wss?|file):\S+/gi, '(address)')
  .replace(/\S+@\S+/g, '(address)')
  .replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/g, '“…”')
  .replace(/[0-9a-f]{8,}|\d+/gi, '#')
  .replace(/[^\x20-\x7e“”…]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);

export function noteError(text: unknown, where: unknown, now = Date.now()): void {
  const day = dayOf(now);
  let what = typeof text === 'string' ? plainError(text.slice(0, 400)) : '';
  if (!what) return;
  let place = typeof where === 'string' && /^[\w-]{1,60}$/.test(where) ? where.replace(/-[\w-]{8}$/, '') : '';
  count('tech.crash', 1, now);
  const known = q('SELECT 1 FROM instagib_browser_errors WHERE day = ? AND what = ? AND place = ?').get(day, what, place);
  if (!known && (pluck('SELECT COUNT(*) FROM instagib_browser_errors WHERE day = ?').get(day) as number) >= KINDS) [what, place] = ['Something else', ''];
  q('INSERT INTO instagib_browser_errors (day, what, place, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, what, place) DO UPDATE SET n = n + 1').run(day, what, place);
}
export const dropOldErrors = (now = Date.now()): number => q('DELETE FROM instagib_browser_errors WHERE day < ?').run(dayOf(now) - ERROR_DAYS).changes;

export function errorsSince(days: number, now = Date.now()): BrowserError[] {
  return q('SELECT what, place, SUM(n) AS n, MIN(day) AS first, MAX(day) AS last FROM instagib_browser_errors WHERE day > ? GROUP BY what, place ORDER BY n DESC LIMIT 60').all(dayOf(now) - days) as BrowserError[];
}
