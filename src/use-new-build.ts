import { useEffect } from 'react';
import { backendOrigin } from './backend';
import { buildOf, firstTry, heardBuild, keepNext, safeToReload, servedBuild } from './game/new-build';
import { wavedashBuild } from './wavedash';

const own = (): string | null => buildOf([...document.scripts].map((s) => s.outerHTML).join(''));
const typing = (): boolean => {
  const at = document.activeElement;
  if (at instanceof HTMLElement && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName))) return true;
  // A chat line left half written. With no dialog open the menu has no other field.
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type]), input[type=text], textarea')].some((f) => f.value !== '');
};

// The build the server has, when this page is an older one.
function newer(): string | null {
  const mine = wavedashBuild || backendOrigin ? null : own();
  const build = servedBuild();
  return mine && build && build !== mine ? build : null;
}
function load(build: string | null, to?: object | null): boolean {
  try {
    if (!build || !firstTry(build, window.sessionStorage)) return false;
    if (to) keepNext(to, window.sessionStorage);
  } catch {
    return false; // nothing can be remembered here
  }
  window.location.reload();
  return true;
}

// On the way into a match. True: this page is an old one, and the new one goes on there.
const JUST_MS = 20_000;
let going: { to: object; at: number } | null = null;
export function goesNew(to: object): boolean {
  going = { to, at: performance.now() };
  return load(newer(), to);
}
// A part of this page couldn't be fetched, or broke. True: it went with a release, and the
// new page is on its way.
export async function renew(): Promise<boolean> {
  if (wavedashBuild || backendOrigin || !own()) return false;
  const page = await fetch('/play', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''), () => '');
  heardBuild(buildOf(page));
  return load(newer(), going && performance.now() - going.at < JUST_MS ? going.to : null);
}

// Reloads an old tab after a release (game/new-build.ts), without a word. A portal's
// files come from the portal, so there a reload would change nothing.
export function useNewBuild(inMenu: boolean, saving: () => boolean): void {
  useEffect(() => {
    if (!inMenu || wavedashBuild || backendOrigin) return;
    const mine = own();
    if (!mine) return;
    let touched = performance.now();
    const touch = () => { touched = performance.now(); };
    const signs = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;
    for (const s of signs) window.addEventListener(s, touch, { capture: true, passive: true });
    const timer = setInterval(() => {
      const build = servedBuild();
      if (!build || build === mine) return;
      const safe = safeToReload({
        inMenu,
        open: !!document.querySelector('[role=dialog], .k-list'),
        typing: typing(),
        busy: saving() || !!document.querySelector('[aria-busy=true]'),
        handsOffMs: performance.now() - touched,
      });
      if (safe && firstTry(build, window.sessionStorage)) window.location.reload();
    }, 1000);
    return () => {
      clearInterval(timer);
      for (const s of signs) window.removeEventListener(s, touch, { capture: true });
    };
  }, [inMenu, saving]);
}
