// A pad showed up: from here on it is read, by the match while somebody plays and by
// the menus otherwise. Fetched by watch.ts, started once.
import { unlockUiAudio } from '../game/audio';
import { gyroSetup } from './gyro/setup';
import { drawGlyph } from './draw';
import { noButton, sideGlyph, signButton, signInner, signSvg, yesButton } from './glyphs';
import { Hands } from './hands';
import { PadMenu } from './menu';
import { onPad, padNow, tellPad, type PadSign } from './now';
import './pad.css';
import { Pads } from './read';
import { Ring } from './ring';
import { kindOf, lastKind, padSettings, savePad, type PadButton, type PadSettings } from './settings';
import { isTouch } from './touch';
import { scrollerOf } from './where';

const SIGN = 38; // u, a button's sign on a corner: read from a couch
const NUDGE = 8; // px the mouse has to go; vibration on the same table is less

const make = (cls: string, hidden = true): HTMLElement => {
  const el = document.createElement('i');
  el.className = cls;
  el.hidden = hidden;
  return el;
};

export const pads = new Pads();
const settings = (): PadSettings => padSettings(padNow.saved, (padNow.kind ??= pads.id ? kindOf(pads.id) : lastKind(padNow.saved)));
export const hands = new Hands(pads, settings);
const trying = new Hands(pads, settings); // on the Controller tab
export let menu: PadMenu;

let started = false;
export function start(): void {
  if (started) return;
  started = true;

  const over = document.createElement('div');
  over.className = 'pad-over';
  over.setAttribute('aria-hidden', 'true');
  const cover = document.createElement('div');
  cover.className = 'pad-cover';
  const ring = new Ring();
  const badges = { back: make('pad-badge'), lb: make('pad-badge'), rb: make('pad-badge'), main: make('pad-badge') };
  const row = make('pad-row');
  const words = make('pad-say');
  over.append(ring.el, badges.back, badges.lb, badges.rb, badges.main, row, words);
  document.body.append(over);

  // It went away while they played: the first press of whatever comes next goes on.
  let lost = false;
  let quiet = 0;
  const say = (text: string, ms = 2600): void => {
    words.textContent = text;
    words.hidden = false;
    words.classList.toggle('is-big', lost);
    room(words, ['', 'is-top', 'is-side', '']);
    words.style.animation = 'none';
    void words.offsetWidth;
    words.style.animation = '';
    window.clearTimeout(quiet);
    if (ms) quiet = window.setTimeout(() => { words.hidden = true; }, ms);
  };

  const type = (el: HTMLInputElement | HTMLTextAreaElement): void => void import('./Typing').then((m) => m.typeInto(el, menu));
  menu = new PadMenu(pads, {
    say,
    type,
    paint: (el) => void import('./Painting').then((m) => m.paintInto(el)),
  });
  gyroSetup(pads, hands, settings, () => {
    padNow.save?.(savePad(padNow.saved, padNow.kind!, { ...settings(), gyro: false, backs: false }));
    say('Gyro off: no answer');
  });
  padNow.hands = hands;
  let tried = 0;
  const button = (what: PadSign) => signButton(what, padNow.family, settings().binds, padNow.playing);
  padNow.tools = {
    ask: (tell) => menu.ask(tell), now: pads.now, rest: pads.rest, here: () => pads.here, backs: () => pads.backs, type,
    play: (to, dt) => {
      if (performance.now() - tried > 400) trying.asleep = true;
      tried = performance.now();
      if (menu.asking || menu.typing) return;
      trying.turned = hands.turned;
      trying.read(to, dt, true);
    },
    paint: (g, what, size) => {
      const b = button(what);
      if (b) drawGlyph(g, signInner(padNow.family, b), size);
    },
  };
  padNow.sign = (what) => {
    const b = button(what);
    return b ? signSvg(padNow.family, b) : '';
  };

  // ── Which one is in their hands ──
  const drawn = new Map<HTMLElement, string>();
  const write = (el: HTMLElement, html: string): void => {
    if (drawn.get(el) === html) return;
    drawn.set(el, html);
    el.innerHTML = html;
  };
  const cap = (b: PadButton): string => signSvg(padNow.family, b);
  const draw = (): void => {
    write(badges.back, cap(noButton(padNow.family)));
    write(badges.lb, cap('lb'));
    write(badges.rb, cap('rb'));
  };
  let main: HTMLElement | null = null; // the yellow slab
  let back: HTMLElement | null = null; // the way out
  // The quiet row: what the buttons do here, as far as no sign on the page says it.
  const tell = (shows: boolean): void => {
    const says = shows && !menu.typing && !menu.asking ? menu.says() : null;
    const yes = says && main !== document.activeElement && `${says[0] === 'side' ? `<svg class="pad-key" viewBox="0 0 32 32">${sideGlyph}</svg>` : cap(says[0] === 'down' ? 'down' : yesButton(padNow.family))}${says[1]}`;
    const out = says && (says[1] === 'Choose' || (!back && menu.wayOut())) ? `${cap(noButton(padNow.family))}${says[1] === 'Choose' ? 'Close' : 'Back'}` : '';
    const roll = says && menu.scrollable() ? `${signSvg(padNow.family, 'R')}Scroll` : '';
    const all = [yes, out, roll].filter(Boolean);
    row.hidden = !all.length;
    write(row, all.map((x) => `<span>${x}</span>`).join(''));
    if (all.length) room(row, ['', 'is-mid', '']);
  };
  // Never on something to press: then it stands elsewhere. What scrolls goes under it.
  // In the results words keep off the names over the robots and the teams' score as well.
  // Names go up and down with the hands, so there it stays until something comes in its way.
  const room = (el: HTMLElement, places: readonly string[]): void => {
    const names = el === words ? document.querySelectorAll('.r-page :is(.r-name, .r-kills, .r-score)') : [];
    const taken = (all: boolean): boolean => {
      const r = el.getBoundingClientRect();
      for (const x of [0, 0.25, 0.5, 0.75, 1]) {
        const at = document.elementsFromPoint(r.left + x * (r.width - 1), r.top + r.height / 2).find((e) => e !== cover)?.closest('a,button,input');
        if (at && !scrollerOf(at)) return true;
      }
      if (all) for (const e of names) {
        const n = e.getBoundingClientRect();
        if (n.left < r.right && n.right > r.left && n.top < r.bottom && n.bottom > r.top) return true;
      }
      return false;
    };
    if (names.length && !taken(true)) return;
    // Nothing free of both: rather over a name than over something to press.
    for (const all of names.length ? [true, false] : [false]) {
      for (const at of places) {
        for (const p of places) if (p) el.classList.toggle(p, p === at);
        if (!taken(all)) return;
      }
    }
  };
  const family = () => (settings().symbols === 'auto' ? pads.id?.family ?? 'xbox' : (settings().symbols as typeof padNow.family));
  const inHand = (on: boolean): void => {
    const kind = on ? family() : padNow.family;
    const model = on ? pads.id?.model ?? '' : padNow.model;
    const setup = on && pads.id ? kindOf(pads.id) : padNow.kind;
    if (padNow.on === on && padNow.family === kind && padNow.model === model && padNow.kind === setup) return;
    const news = padNow.on !== on;
    padNow.on = on;
    padNow.family = kind;
    padNow.model = model;
    padNow.kind = setup;
    draw();
    if (news) {
      document.documentElement.classList.toggle('pad-on', on);
      if (on) document.body.append(cover);
      else cover.remove();
    }
    tellPad();
  };
  draw();

  const found = (): void => {
    lost = false;
    words.hidden = true;
  };

  // The mouse, a finger or the keys take over at once.
  let went = 0;
  let wentAt = 0;
  const other = (e: Event): void => {
    if (!e.isTrusted) return;
    if (lost && !(e instanceof MouseEvent && e.type === 'mousemove')) found();
    if (!padNow.on) return;
    if (e instanceof MouseEvent && e.type === 'mousemove') {
      if (e.timeStamp - wentAt > 300) went = 0;
      wentAt = e.timeStamp;
      went += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (went < NUDGE) return;
    }
    went = 0;
    inHand(false);
    menu.sleep();
  };
  for (const n of ['mousemove', 'pointerdown', 'wheel', 'keydown']) window.addEventListener(n, other, { capture: true, passive: true });

  // ── Sound ──
  // Chromium takes a button for a click. Where a browser doesn't, it needs one real one.
  let heard = false;
  let told = false;
  const real = (e: Event): void => {
    if (!e.isTrusted) return;
    heard = true;
    if (told) words.hidden = true;
    for (const n of ['pointerdown', 'keydown']) window.removeEventListener(n, real, true);
  };
  for (const n of ['pointerdown', 'keydown']) window.addEventListener(n, real, true);
  const sound = (): void => {
    if (heard) return;
    if (navigator.userActivation?.isActive ?? false) {
      heard = true;
      unlockUiAudio();
    } else if (!told && !navigator.userActivation?.hasBeenActive) {
      told = true;
      window.setTimeout(() => { if (!heard && !navigator.userActivation?.hasBeenActive) say(isTouch() ? 'Tap for sound' : 'Click for sound', 0); }, 400);
    }
  };

  // ── Plugged out ──
  let had = false;
  const away = (): void => {
    if (had === pads.here) return;
    had = pads.here;
    if (!padNow.on) tellPad(); // a phone's Play waits for one (touch.ts)
    if (had) {
      if (lost) say('Press a button', 0);
      return;
    }
    if (padNow.on) {
      lost = padNow.playing;
      say('Controller disconnected', lost ? 0 : 2600);
      padNow.gone?.();
      inHand(false);
      menu.sleep();
    }
  };

  // ── Once a frame ──
  let lastAt = performance.now();
  let look = 0;
  let was: Element | null = null;
  let ends: [Element, Element] | null = null;
  // On a corner, its middle on the corner, whichever that is. Bigger on something big.
  const put = (el: HTMLElement, on: Element | null, x: 'left' | 'right', y: 'top' | 'bottom', u: number, out = 0): void => {
    const r = on?.isConnected ? on.getBoundingClientRect() : null;
    el.hidden = !r || !r.width;
    if (!r) return;
    const size = Math.max(SIGN * u, Math.min(1.5 * SIGN * u, r.height * 0.3));
    el.style.width = el.style.height = `${size.toFixed(1)}px`;
    const keep = (v: number, end: number): string => Math.max(2, Math.min(end - Math.max(28, size) - 2, v)).toFixed(1); // whole, even at the window's edge
    el.style.transform = `translate(${keep(r[x] - size * (0.5 + out), innerWidth)}px, ${keep(r[y] - size / 2, innerHeight)}px)`;
  };
  const frame = (now: number): void => {
    window.requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - lastAt) / 1000);
    lastAt = now;
    pads.point = settings().trigger;
    const plays = padNow.playing;
    if (!plays) {
      pads.poll(now);
      hands.asleep = true;
    }
    if (pads.touched) {
      pads.touched = false;
      const news = !padNow.on;
      inHand(true);
      if (lost) {
        found();
        padNow.again?.();
      }
      if (news && !padNow.playing && !menu.asking) menu.wake();
      sound();
    } else if (padNow.on) inHand(true); // another choice of symbols
    away();
    const shows = padNow.on && !plays;
    if (plays) menu.sleep();
    else if (padNow.on) menu.step(dt);
    const u = Math.max(0.69, Math.min(1.6, innerHeight / 810, innerWidth / 1440));
    const place = shows ? menu.place : null;
    if (place !== was) look = 0;
    was = place;
    ring.to(place);
    ring.step(dt, u);
    look -= dt;
    if (look <= 0) {
      look = 0.25;
      back = shows ? menu.backSlab() : null;
      main = shows && !menu.typing ? menu.main() : null;
      if (main) write(badges.main, cap(main === document.activeElement ? yesButton(padNow.family) : 'x'));
      tell(shows);
      if (!words.hidden && !plays) room(words, ['', 'is-top', 'is-side', '']); // a new page under it
      const list = shows ? menu.tabs()[0] : null;
      const tabs = list ? menu.tabsOf(list) : [];
      ends = tabs.length > 1 ? [tabs[0], tabs[tabs.length - 1]] : shows && !list ? menu.pair() : null;
    }
    // Back stands at the left edge. A Cancel stands beside the main one, whose sign is on its right.
    put(badges.back, shows ? back : null, back?.querySelector('[data-sym=back]') ? 'left' : 'right', 'top', u);
    put(badges.main, shows ? main : null, 'right', 'top', u);
    // Tabs beside each other: at both ends. Below each other: above and below, on one side.
    const below = !!ends && ends[1].getBoundingClientRect().top > ends[0].getBoundingClientRect().bottom;
    put(badges.lb, shows && ends ? ends[0] : null, 'left', 'top', u, below ? 0.2 : 0);
    put(badges.rb, shows && ends ? ends[1] : null, below ? 'left' : 'right', below ? 'bottom' : 'top', u, below ? 0.2 : 0);
  };
  pads.poll(lastAt);
  had = pads.here;
  tellPad();
  if (pads.down) {
    inHand(true);
    if (!padNow.playing) menu.wake();
    sound();
  }
  onPad(() => { look = 0; });
  window.requestAnimationFrame(frame);
}
