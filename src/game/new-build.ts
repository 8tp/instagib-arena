// A tab that was open during a release still runs the old client. The server names
// the build it hands out whenever a client connects ('welcome'); a tab running
// another one reloads by itself once nobody can notice (use-new-build.ts). No imports:
// the server reads the build's name with this too.

// The built page's entry file ("index-BdxK6Dc2.js"). Its hash covers everything the
// client loads. Null in dev, where there is none.
export function buildOf(html: string): string | null {
  return /<script type="module"[^>]* src="[^"]*\/assets\/([\w.-]+\.js)"/.exec(html)?.[1] ?? null;
}

// The latest build a server named, on the menu's connection or a match's.
let served: string | null = null;
export const heardBuild = (build: unknown): void => { if (typeof build === 'string' && build) served = build; };
export const servedBuild = (): string | null => served;

const HANDS_OFF_MS = 5_000;
export type Moment = {
  inMenu: boolean; // not in a match, which its vote, replays, results and cases belong to
  open: boolean; // any dialog or drop-down
  typing: boolean; // in a text field, or something half written in one
  busy: boolean; // looking for a match, a result still being saved
  handsOffMs: number; // since the last key, click or mouse move
};
export function safeToReload(m: Moment): boolean {
  return m.inMenu && !m.open && !m.typing && !m.busy && m.handsOffMs >= HANDS_OFF_MS;
}

// True once per build and tab: a reload that brings the old page back must not
// start another. False too where nothing can be remembered.
const KEY = 'instagib-reloaded-for';
export function firstTry(build: string, store: Pick<Storage, 'getItem' | 'setItem'>): boolean {
  try {
    const tried = (store.getItem(KEY) ?? '').split(' ').filter(Boolean);
    if (tried.includes(build)) return false;
    const now = [...tried, build].slice(-20).join(' ');
    store.setItem(KEY, now);
    return store.getItem(KEY) === now;
  } catch {
    return false;
  }
}

// Where somebody was going when the page had to load again: the new one goes on there.
// Taken once, and only right after it.
const NEXT = 'instagib-next';
const NEXT_MS = 30_000;
export function keepNext(to: object, store: Pick<Storage, 'setItem'>, now = Date.now()): void {
  try {
    store.setItem(NEXT, JSON.stringify({ to, at: now }));
  } catch {
    /* it opens on Home */
  }
}
export function takeNext<T extends object>(store: Pick<Storage, 'getItem' | 'removeItem'>, now = Date.now()): T | null {
  try {
    const kept = JSON.parse(store.getItem(NEXT) ?? 'null') as { to: T; at: number } | null;
    store.removeItem(NEXT);
    return kept && typeof kept.to === 'object' && now - kept.at < NEXT_MS ? kept.to : null;
  } catch {
    return null;
  }
}
