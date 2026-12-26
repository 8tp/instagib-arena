// The mouse is caught by the press that starts a match, not by another one once it is
// there: it counts down from 3, and nobody should have to find Play meanwhile. For a
// ranked match, a rematch or a friend's duel that press is Ready.
//
// A browser frees the mouse with the canvas that has it, and gives it back only for a
// click. But every browser lets a page move it from one element to another. So the page
// itself holds it between two matches: the old canvas hands it over, the new one takes it.
//
// From the menu there is no canvas yet, and the press may have been ten seconds ago.
// Chromium and Safari give the mouse to a page that let it go by itself the last time,
// Firefox to one in fullscreen. So the press takes it, lets it go at once and goes
// fullscreen, and once it starts the page may have it. After Esc it may not.
// Wherever that is refused, there is Play as ever.
//
// Somebody with a pad in their hands needs no mouse: nothing is caught, the rest is the same.
import { padNow } from '../pad/now';
import { byPad } from '../pad/touch';

const page = (): HTMLElement => document.body;
let raw = true;
export const setMouseRaw = (on: boolean): void => { raw = on; };

const held = (): boolean => !!document.pointerLockElement && document.pointerLockElement === page();
let wanted = false; // it starts: the page is to keep it
export const mouseKept = (): boolean => wanted && held();
let coming: Promise<void> | null = null;
export const mouseComing = (): boolean => !!coming; // it is being caught
const heard = new Set<() => void>();
export const onMouse = (fn: () => void): (() => void) => {
  document.addEventListener('pointerlockchange', fn);
  heard.add(fn);
  return () => {
    document.removeEventListener('pointerlockchange', fn);
    heard.delete(fn);
  };
};

// Handed on, the mouse is not announced anew, and its next movement is a real one. Given
// to the page just now, the first movement still has to be thrown away (see input.ts).
let fresh = false;
export const keptFresh = (): boolean => fresh;
const moved = () => {
  if (!held()) return;
  fresh = false;
  document.removeEventListener('mousemove', moved);
};
const anew = () => {
  fresh = true;
  document.addEventListener('mousemove', moved);
};

// Until the browser has answered; an older Safari has no promise for it.
const answered = (): Promise<void> => new Promise((done) => {
  const all = ['pointerlockchange', 'pointerlockerror'];
  const end = () => {
    clearTimeout(t);
    for (const n of all) document.removeEventListener(n, end);
    done();
  };
  const t = setTimeout(end, 200);
  for (const n of all) document.addEventListener(n, end);
});
// The same way as a canvas has it: a change between raw and not sends no
// 'pointerlockchange' in Chromium.
async function ask(): Promise<void> {
  const lock = async (how?: { unadjustedMovement: boolean }) => {
    const answer = page().requestPointerLock?.(how) as Promise<void> | undefined;
    await (answer ?? answered());
  };
  try {
    await lock(raw ? { unadjustedMovement: true } : undefined);
  } catch (e) {
    if (raw && e instanceof DOMException && e.name === 'NotSupportedError') await lock().catch(() => undefined);
  }
  if (wanted || !held()) return;
  const gone = answered();
  document.exitPointerLock();
  await gone;
}
// As Play does; only right after a click or a key, which it uses up. The way there can
// take longer than finding a match, and longer than loading it.
const TURN_MS = 1000;
let ours: 'no' | 'yes' | 'over' = 'no'; // over: no longer wanted, still on its way
let turning: Promise<void> | null = null;
function fullscreen(): void {
  if (document.fullscreenElement || !document.fullscreenEnabled || !document.documentElement.requestFullscreen) return;
  ours = 'yes';
  if (turning) return;
  const there = document.documentElement.requestFullscreen().then(() => { if (ours === 'over') leaveFullscreen(); }, () => { ours = 'no'; });
  const now = Promise.race([there, new Promise<void>((done) => setTimeout(done, TURN_MS))]).finally(() => { if (turning === now) turning = null; });
  turning = now;
}
function leaveFullscreen(): void {
  ours = 'no';
  void document.exitFullscreen().catch(() => undefined);
}

const early = { capture: true }; // before a page that keeps a key to itself
// Esc after the press: the cursor is theirs, whatever starts then. In fullscreen a browser
// keeps that key to itself and only leaves.
let esc = false;
let pressed = false;
const since = (e: Event): void => {
  if (e.type !== 'fullscreenchange') esc = (e as KeyboardEvent).key === 'Escape';
  else if (!document.fullscreenElement) esc = true;
};
function watchEsc(on: boolean): void {
  pressed = on;
  esc = false;
  for (const what of ['keydown', 'pointerdown', 'fullscreenchange']) {
    if (on) window.addEventListener(what, since, early);
    else window.removeEventListener(what, since, early);
  }
}

// It was pressed: call it from that very click or key.
let asking: Promise<void> | null = null;
export function askMouse(): void {
  watchEsc(true);
  if (padNow.on) return fullscreen();
  if (document.pointerLockElement) return;
  wanted = false;
  const now = ask().finally(() => { if (asking === now) asking = null; });
  asking = now;
  fullscreen();
}

// Chromium and Safari give it at once. Firefox wants a click or fullscreen, and the click
// went into fullscreen, which is still on its way.
async function catchIt(): Promise<void> {
  const over = () => !wanted || esc || !!document.pointerLockElement;
  const once = async () => {
    if (over()) return;
    anew();
    await ask();
  };
  if (asking) { // it starts faster than the browser answered the press
    anew();
    await asking;
  }
  await once();
  if (over() || !turning) return;
  await turning;
  await once();
}
// It starts. Wait for this before the old canvas goes.
export async function keepMouse(): Promise<void> {
  if (mouseKept() || esc || (padNow.on && !document.pointerLockElement)) return;
  clearTimeout(late);
  if (document.pointerLockElement && !held()) {
    wanted = true;
    fresh = false;
    await Promise.race([ask(), new Promise((done) => setTimeout(done, 200))]);
    return;
  }
  const clicked = navigator.userActivation?.isActive ?? false;
  if (!clicked && !pressed && !document.fullscreenElement && document.fullscreenEnabled) return; // the first shot would go fullscreen
  wanted = true;
  const now = catchIt().finally(() => {
    if (coming === now) coming = null;
    for (const fn of heard) fn();
  });
  coming = now;
  for (const fn of heard) fn();
  if (clicked) fullscreen();
  await now;
}

// It doesn't start after all.
export function letMouseGo(): void {
  settled();
  wanted = false;
  if (held()) document.exitPointerLock();
  if (ours === 'no') return;
  if (document.fullscreenElement) leaveFullscreen();
  else ours = turning ? 'over' : 'no';
}

// The new canvas asks for it. If it doesn't get it, nobody has it: Play then.
let late: ReturnType<typeof setTimeout> | undefined;
export function takeMouse(asks: () => void): void {
  settled();
  ours = 'no'; // the match's now
  if (!mouseKept()) {
    wanted = false;
    if (byPad()) asks();
    return;
  }
  asks();
  late = setTimeout(() => { if (held()) document.exitPointerLock(); }, 400);
}

// ── Any other match, and training ──
// Not under a finger. Where fullscreen is forbidden (a frame) it goes without.
const may = (): boolean => !window.matchMedia?.('(pointer: coarse)').matches;
// Pressed, and the server is still to say which match it is.
export const askForStart = (): void => { if (may()) askMouse(); };
// It starts.
export const keepForStart = (): void => { if (may()) void keepMouse(); };

// By a link it loads before anything was pressed: the first press meanwhile does it. Not
// 'click': there is none when the loading screen was exchanged while the button was down.
const first = (e: Event): void => {
  if (e.type === 'mouseup' && (e as MouseEvent).button) return;
  const k = e as KeyboardEvent;
  if (e.type === 'keydown' && (k.ctrlKey || k.metaKey || k.altKey || /^(Control|Meta|Alt|Shift|Tab)/.test(k.key))) return;
  settled();
  if (k.key !== 'Escape') keepForStart();
};
export function keepOnPress(): void {
  window.addEventListener('mouseup', first, early);
  window.addEventListener('keydown', first, early);
}

function settled(): void {
  watchEsc(false);
  clearTimeout(late);
  window.removeEventListener('mouseup', first, early);
  window.removeEventListener('keydown', first, early);
}
