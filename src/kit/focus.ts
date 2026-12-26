import { padNow } from '../pad/now';

// Whoever goes through the pages with Tab always sees where they are: when the
// page changes, the focus stands on something there. For everybody else nothing
// lights up (Tab in a match is the scoreboard, so that doesn't count). Somebody with a
// pad always sees it too.
let tabbed = false;
let door: string | null = null; // the page they come back from

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !document.pointerLockElement) tabbed = true;
    // A held Enter presses once, not the next page's button too.
    if (e.key === 'Enter' && e.repeat && (e.target as Element | null)?.closest?.('button, a')) e.preventDefault();
  }, true);
  window.addEventListener('pointerdown', () => { tabbed = false; }, true);
}

export const byKeys = (): boolean => tabbed || padNow.on;
// Where a page without a [data-first] begins, for a pad (src/pad/menu.ts sets it).
export const focusPick: { first: ((root: HTMLElement) => HTMLElement | null) | null } = { first: null };
export const CAN_FOCUS = 'a[href],button:not(:disabled),input:not(:disabled),[tabindex]:not([tabindex="-1"])';

// Coming back from `page`: the button that led there (data-to) is next.
export function cameFrom(page: string | null): void {
  door = page;
}

// Tab stays inside of a question, from the last button to the first.
export function keepIn(e: KeyboardEvent, root: HTMLElement): void {
  if (e.key !== 'Tab') return;
  const all = [...root.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter((x) => x.offsetParent !== null);
  if (!all.length) return;
  const at = document.activeElement;
  if (root.contains(at) && at !== (e.shiftKey ? all[0] : all[all.length - 1])) return;
  e.preventDefault();
  all[e.shiftKey ? all.length - 1 : 0].focus();
}

// The button they came back to, the main one, or the first.
export function focusIn(root: HTMLElement | null): void {
  if (!root || !byKeys() || root.contains(document.activeElement)) return;
  const at = (s: string) => root.querySelector<HTMLElement>(s);
  const way = door && `[data-to="${door}"]`;
  const el = (way && at(way)) || at('[data-first]:not(:disabled)') || (padNow.on && focusPick.first?.(root)) || at(CAN_FOCUS);
  el?.focus({ preventScroll: true });
  if (!way || el?.matches(way)) return;
  // That button may come a moment later, with what the server says.
  let tries = 10;
  const t = window.setInterval(() => {
    const late = document.activeElement === el && root.isConnected ? at(way) : null;
    late?.focus({ preventScroll: true });
    if (late || !--tries || document.activeElement !== el) window.clearInterval(t);
  }, 100);
}
