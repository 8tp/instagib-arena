// Where visits come from, and what they come with: a search, a link, an invite; which
// browser and system. Read from what every browser says by itself, turned into one of a
// few words, and counted per day. Neither the address they came from nor the browser's
// own words are kept.
import type { NextFunction, Request, Response } from 'express';
import { count } from './day-totals';

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu|qwant|startpage|kagi|search\.brave|naver|seznam)\./;

export type Source = 'search' | 'wavedash' | 'invite' | 'link' | 'direct';
// null: from one page of ours to another.
export function sourceOf(ask: { referer?: string; host?: string; join: boolean }): Source | null {
  let from = '';
  try { from = ask.referer ? new URL(ask.referer).host : ''; } catch { /* not an address */ }
  if (from && from === ask.host) return null;
  if (ask.join) return 'invite';
  if (!from) return 'direct';
  if (/(^|\.)wavedash\./.test(from)) return 'wavedash';
  return SEARCH.test(from) ? 'search' : 'link';
}

// Only a page a person opened: a browser says so, crawlers mostly don't. Loading it
// again isn't another visit.
export function countVisit(req: Request, _res: Response, next: NextFunction): void {
  const h = req.headers;
  if (req.method === 'GET' && h['sec-fetch-dest'] === 'document' && !/max-age=0|no-cache/.test(h['cache-control'] ?? '') && !/^\/(api|admin|reset)\b/.test(req.path)) {
    const from = sourceOf({ referer: h.referer, host: h.host, join: typeof req.query.join === 'string' });
    if (from) count(`from.${from}`);
  }
  next();
}

const BROWSERS: [string, RegExp][] = [['edge', /\bEdg/], ['opera', /\bOPR\//], ['samsung', /SamsungBrowser/], ['firefox', /Firefox\/|FxiOS/], ['chrome', /Chrome\/|CriOS/], ['safari', /Safari\//]];
const SYSTEMS: [string, RegExp][] = [['ios', /iPhone|iPad/], ['android', /Android/], ['chromeos', /CrOS/], ['windows', /Windows/], ['mac', /Macintosh/], ['linux', /Linux/]];
const wordFor = (list: [string, RegExp][], ua: string): string => list.find(([, is]) => is.test(ua))?.[0] ?? 'other';
export function countBrowser(ua: string): void {
  count(`browser.${wordFor(BROWSERS, ua)}`);
  count(`system.${wordFor(SYSTEMS, ua)}`);
}
