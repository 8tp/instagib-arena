// One line from us to everybody who is here ("Update in 5 minutes"), as it comes in on
// either connection, the menu's or the match's. It goes by itself. NowLine.tsx shows it.
import type { NowNews } from './letters';

const AGAIN_MS = 1000;
let text = '';
let timer: ReturnType<typeof setTimeout> | undefined;
const heard = new Set<() => void>();

function put(next: string, ms = 0): void {
  clearTimeout(timer);
  if (next) timer = setTimeout(() => put(''), ms);
  if (next === text) return;
  text = next;
  for (const fn of heard) fn();
}
export const nowText = (): string => text;
export const onNowText = (fn: () => void): (() => void) => {
  heard.add(fn);
  return () => { heard.delete(fn); };
};

// true: it was this. A new connection says it again right after its welcome, unless
// it no longer holds: the update it was about is done.
export function hearNow(msg: { type?: string }): boolean {
  if (msg.type === 'welcome' && text) put(text, AGAIN_MS);
  if (msg.type !== 'now') return false;
  const { text: t, left } = msg as NowNews;
  put(left > 0 ? t : '', left);
  return true;
}
