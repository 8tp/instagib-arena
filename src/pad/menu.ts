// The pad outside of a match: directions go to what lies there, A presses, B goes back,
// shoulders change tabs, the right stick scrolls.
//
// It uses the page's own focus and the keys every page already knows, so whatever works
// with the keyboard works here, and there is never a second mark.
import { focusPick } from '../kit/focus';
import { level } from '../juice/level';
import { kitSfx } from '../kit/sfx';
import { hold, key, setValue } from './keys';
import { padNow } from './now';
import type { Pads } from './read';
import { at, type PadButton } from './settings';
import { noButton, yesButton } from './glyphs';
import { all, can, first, middle, next, reachable, scrollerOf, scrolls, seenOf, shown, type Way } from './where';

const BIT = (b: PadButton): number => 1 << at(b);
const WAYS: readonly [Way, number, string][] = [
  ['up', BIT('up'), 'ArrowUp'], ['down', BIT('down'), 'ArrowDown'], ['left', BIT('left'), 'ArrowLeft'], ['right', BIT('right'), 'ArrowRight'],
];
const HOLD = 0.32; // s until a held direction repeats
const FAST = 0.045; // … and how quick it gets
const PUSH = 0.55; // of the stick's way
const SCROLL = 1500; // px/s at 810 px

export type Tools = {
  type(el: HTMLInputElement | HTMLTextAreaElement): void; // our keyboard
  paint(el: HTMLInputElement): void; // our colors
  say(words: string): void;
};

export class PadMenu {
  private asked: ((b: number) => void) | null = null;
  private was = 0;
  private wait = 0;
  private way: Way | null = null;
  private cross = false; // it comes from the D-pad, not from the stick
  private held = 0; // s in that direction
  private again = 0; // s until it repeats
  private steps = 0;
  private line: { way: 'x' | 'y'; at: number } | null = null;
  private lost = 0; // s without a place
  private look = 0; // s until we look whether something lies over it
  private under = false; // something does, and there is nothing else to press
  private scroll: { el: HTMLElement; to: number } | null = null;
  private holds: { bit: number; up: () => void } | null = null; // a button on the page that has to be held

  constructor(private readonly pads: Pads, private readonly tools: Tools) {
    focusPick.first = first;
  }

  // The next button goes to somebody who asked for it (the Controller tab).
  ask(tell: ((b: number) => void) | null): void {
    this.asked = tell;
    this.wait = this.was = this.pads.down;
  }
  get asking(): boolean {
    return this.asked !== null;
  }

  // The mouse was used, or a match: what is down now belongs to that.
  sleep(): void {
    this.letGo();
    this.wait = -1;
    this.way = null;
    this.scroll = null;
  }
  // From the mouse to the pad: the first press only shows where you are.
  wake(): void {
    this.sleep();
    this.wait = this.pads.down;
    this.way = this.direction(this.pads.down, this.pads.now.axes[0], this.pads.now.axes[1]);
    this.again = HOLD;
    if (!this.place) this.go(first());
  }

  get place(): Element | null {
    const el = document.activeElement;
    if (this.under || !can(el)) return null;
    // In an open list the mark is on the line, the focus on its button.
    const line = el.getAttribute('aria-expanded') === 'true' ? el.getAttribute('aria-activedescendant') : null;
    if (line) return document.getElementById(line) ?? el;
    // A slider with its name and number, a field with all of its slot.
    return (el instanceof HTMLInputElement && (el.type === 'range' ? el.closest('[role=group]') : el.closest('.k-field'))) || shown(el);
  }

  // Yes and no are the other way round on Nintendo's pads, as people know it from there.
  step(dt: number): void {
    const { pads } = this;
    const yes = BIT(yesButton(padNow.family));
    const no = BIT(noButton(padNow.family));
    if (this.wait === -1) this.wait = pads.down;
    this.wait &= pads.down;
    const down = pads.down & ~this.wait;
    const news = down & ~this.was;
    this.was = down;
    if (this.asked) {
      if (!news) return;
      const tell = this.asked;
      this.asked = null;
      this.wait = pads.down;
      tell(Math.log2(news & -news));
      return;
    }

    if (this.holds && !(down & this.holds.bit)) this.letGo();
    this.keep(dt);
    this.tries -= dt;
    if (this.tries <= 0) {
      this.tries = 0.2;
      this.spot = this.findSpot();
    }
    // In the picture itself only the D-pad goes on: the left stick is being tried out, too.
    const at = this.spot && this.spot === document.activeElement ? 0 : 1;
    const way = this.direction(down, pads.now.axes[0] * at, pads.now.axes[1] * at);
    if (way !== this.way) {
      this.way = way;
      this.held = this.steps = 0;
      this.again = HOLD;
      if (way) this.move(way);
    } else if (way) {
      this.held += dt;
      this.again -= dt;
      while (this.again <= 0) {
        this.steps++;
        this.again += Math.max(FAST, 0.12 * Math.pow(0.86, this.steps));
        this.move(way, true);
      }
    }
    if (news & yes) this.press(yes);
    if (news & no) this.back();
    if (news & BIT('lb')) this.tab(-1, 0);
    if (news & BIT('rb')) this.tab(1, 0);
    if (news & BIT('lt')) this.tab(-1, 1);
    if (news & BIT('rt')) this.tab(1, 1);
    if (news & BIT('view')) key(document.activeElement ?? document.body, 'Tab');
    const { typing } = this;
    if (typing) {
      if (news & BIT('x')) this.erases = 0;
      else this.erases -= dt;
      if (down & BIT('x') && this.erases <= 0) {
        typing.erase();
        this.erases = news & BIT('x') ? HOLD : 0.07;
      }
      if (news & BIT('y')) typing.space();
    } else if (news & BIT('x')) this.goMain();
    if (news & BIT('menu')) {
      if (typing) typing.done();
      else if (this.wayOut()) this.back();
      else this.goMain();
    }
    this.roll(pads.now.axes[2], this.spot && !this.rolled ? 0 : pads.now.axes[3], dt);
  }

  // Where both sticks are tried out (the Controller tab), while it is in the picture: there
  // the right one turns the view and scrolls nothing.
  private spot: HTMLElement | null = null;
  private tries = 0; // s until we look again
  private findSpot(): HTMLElement | null {
    const el = document.querySelector<HTMLElement>('[data-pad=sticks]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const c = scrollerOf(el)?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
    return r.bottom > c.top + 60 && r.top < c.bottom - 60 ? el : null;
  }

  private direction(down: number, x: number, y: number): Way | null {
    this.cross = true;
    for (const [w, bit] of WAYS) if (down & bit) return w;
    this.cross = false;
    const far = Math.hypot(x, y);
    if (far < (this.way ? PUSH * 0.7 : PUSH)) return null;
    // Near a diagonal it stays what it was.
    const flat = Math.abs(x) * (this.way === 'left' || this.way === 'right' ? 1.35 : 1) > Math.abs(y) * (this.way === 'up' || this.way === 'down' ? 1.35 : 1);
    return flat ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  }

  // There is always a place, unless there is nothing to press.
  private keep(dt: number): void {
    const el = document.activeElement;
    this.look -= dt;
    let ok = can(el);
    if (ok && this.look <= 0) {
      this.look = 0.2;
      ok = reachable(el!);
    }
    if (ok) {
      this.lost = 0;
      if (this.look === 0.2) this.under = false;
    } else {
      this.lost += dt;
      if (this.lost < 0.05) return; // the page puts it somewhere itself
      this.lost = -0.15;
      this.go(first(), true);
      const now = document.activeElement;
      this.under = can(now) && !reachable(now);
    }
  }

  go(el: HTMLElement | null, quiet = false): void {
    if (!el) return;
    const old = document.activeElement;
    el.focus({ preventScroll: true });
    if (document.activeElement !== el) return;
    if (old !== el && !quiet) kitSfx.hover();
    this.bring(shown(el));
  }

  // Into the picture, with some air around it. The list moves softly, however fast you go.
  private bring(el: Element): void {
    const list = scrollerOf(el);
    if (!list) return;
    const page = list === document.scrollingElement;
    const r = el.getBoundingClientRect();
    const c = seenOf(list, el);
    const goes = this.scroll?.el === list ? this.scroll.to - list.scrollTop : 0;
    const air = Math.min(90, (c.bottom - c.top) * 0.18);
    const top = r.top - goes;
    const bottom = r.bottom - goes;
    const by = top < c.top + air ? top - c.top - air : bottom > c.bottom - air ? Math.min(bottom - c.bottom + air, top - c.top - air) : 0;
    if (by) this.scroll = { el: list, to: Math.max(0, Math.min(list.scrollHeight - list.clientHeight, list.scrollTop + goes + by)) };
    // Sideways only if it must.
    const row = scrollerOf(el, false);
    if (row && !page) {
      const w = row.getBoundingClientRect();
      if (r.left < w.left + 20) row.scrollLeft += r.left - w.left - 20;
      else if (r.right > w.right - 20) row.scrollLeft += r.right - w.right + 20;
    }
  }

  private move(way: Way, held = false): void {
    const el = document.activeElement;
    if (!can(el)) return void this.go(first());
    const arrow = WAYS.find((w) => w[0] === way)![2];
    const flat = way === 'left' || way === 'right';
    if (el.getAttribute('aria-expanded') === 'true' && el.getAttribute('aria-haspopup') === 'listbox') {
      if (!flat) key(el, arrow);
      return;
    }
    // The cross changes it, as its sign says. The stick goes on to what lies beside it.
    const changes = flat && (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === 'range'));
    const beside = changes && !this.cross ? next(el, way, middle(el, way)) : null;
    if (beside) return this.go(beside);
    if (flat && el instanceof HTMLInputElement && el.type === 'range') return this.slide(el, way === 'left' ? -1 : 1);
    if (flat && el instanceof HTMLSelectElement) {
      const to = el.selectedIndex + (way === 'left' ? -1 : 1);
      if (el.options[to]) setValue(el, el.options[to].value);
      return;
    }
    // A strip or a text that can be focused itself: it goes on until its end.
    if (scrolls(el, !flat) && this.along(el, way)) return;
    const axis = flat ? 'y' : 'x';
    if (this.line?.way !== axis) this.line = { way: axis, at: middle(el, way) };
    // The right stick took it out of the picture: on from what is seen.
    const to = next(el, way, this.line.at);
    if (to) return this.go(to);
    if (!flat && !held) this.nudge(way === 'up' ? -1 : 1);
  }
  private along(el: HTMLElement, way: Way): boolean {
    const by = way === 'left' || way === 'up' ? -1 : 1;
    const flat = way === 'left' || way === 'right';
    const [at, most, size] = flat ? [el.scrollLeft, el.scrollWidth - el.clientWidth, el.clientWidth] : [el.scrollTop, el.scrollHeight - el.clientHeight, el.clientHeight];
    if (by < 0 ? at < 2 : at > most - 2) return false;
    el.scrollBy({ [flat ? 'left' : 'top']: by * size * 0.4, behavior: level() === 'off' ? 'auto' : 'smooth' });
    return true;
  }
  // Nothing more to press that way, but maybe to read.
  private nudge(by: number): void {
    const el = this.stage();
    if (el) this.scroll = { el, to: Math.max(0, Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + by * el.clientHeight * 0.4)) };
  }

  private slide(el: HTMLInputElement, by: number): void {
    const min = Number(el.min || 0);
    const max = Number(el.max || 100);
    const step = Number(el.step) || (max - min) / 100;
    // Every step has its number; held, it runs through the whole way in two seconds.
    const n = Math.max(1, Math.round((this.steps > 6 ? (max - min) / step / 40 : 1)));
    const digits = (String(step).split('.')[1] ?? '').length;
    const to = Math.min(max, Math.max(min, Number(el.value) + by * n * step));
    const text = to.toFixed(digits);
    if (Number(text) === Number(el.value)) return;
    setValue(el, text);
    if (this.steps % 2 === 0) kitSfx.hover();
  }

  private letGo(): void {
    this.holds?.up();
    this.holds = null;
  }
  private press(bit: number): void {
    const el = document.activeElement;
    if (this.under || !can(el)) {
      // Nothing to press here: what Space does (skip a replay, stop a film).
      key(document.body, ' ', 'Space');
      return;
    }
    if (el.dataset.does === '') return;
    if (el.dataset.pad === 'hold') {
      this.letGo();
      this.holds = { bit, ...hold(el, 'Enter') };
      return;
    }
    if (el.getAttribute('aria-expanded') === 'true' && el.getAttribute('aria-haspopup') === 'listbox') return void key(el, 'Enter');
    if (el instanceof HTMLInputElement) {
      if (el.type === 'range') return;
      if (el.type === 'color') return this.tools.paint(el);
      if (!/^(checkbox|radio|button|submit|reset|file|image)$/.test(el.type)) {
        if (/^(password|email)$/.test(el.type) || /password|email/.test(el.autocomplete)) return this.tools.say('Type it on the keyboard');
        return this.tools.type(el);
      }
    }
    if (el instanceof HTMLTextAreaElement) return this.tools.type(el);
    if (el instanceof HTMLSelectElement) return;
    // A line that isn't a button does what Enter does there.
    if (!el.matches('button,a,input,summary,[role]') && key(el, 'Enter')) return;
    this.push(el);
  }
  private push(el: HTMLElement): void {
    const it = shown(el);
    it.classList.add('is-down');
    window.setTimeout(() => it.classList.remove('is-down'), 110);
    el.click();
  }

  // The button with the sign on it. Something small that lies over it (a list, a card, a
  // word being typed) closes first, as with Esc.
  back(): void {
    const el = document.activeElement ?? document.body;
    const out = this.backSlab();
    const boxes = [...document.querySelectorAll('[role=dialog]:not([data-leaving])')].filter((b) => b.checkVisibility?.() ?? true);
    const top = boxes[boxes.length - 1];
    const inner = el.getAttribute('aria-expanded') === 'true' || (el.matches('input:not([type=range]),textarea') && (el as HTMLInputElement).value !== '') || (!!top && !!out && !top.contains(out));
    if ((!out || inner) && (key(el, 'Escape') || !out)) return;
    if (inner && top && !top.contains(out)) return;
    this.push(out!);
  }
  // Our keyboard: one button erases, one is the space, Menu is "done".
  typing: { erase(): void; space(): void; done(): void } | null = null;
  private erases = 0; // s until the next letter goes

  tabs(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('[role=tablist]')].filter((t) => !t.matches('[inert] *,[data-leaving] *') && [...t.querySelectorAll('[role=tab]')].some((x) => can(x) && reachable(x)));
  }
  // (One can be hidden: the chat on Friends, where there is room for it beside the list.)
  tabsOf(list: HTMLElement): HTMLElement[] {
    return [...list.querySelectorAll<HTMLElement>('[role=tab]:not(:disabled)')].filter((t) => t.getClientRects().length > 0);
  }
  private tab(by: number, which: 0 | 1): void {
    const lists = this.tabs();
    const list = lists[which];
    if (!list) {
      if (which === 0 && !lists.length) {
        const two = this.pair();
        if (two) this.push(two[by < 0 ? 0 : 1]);
        else key(document.body, by < 0 ? 'ArrowLeft' : 'ArrowRight'); // may do something
      }
      return;
    }
    const tabs = this.tabsOf(list);
    const to = tabs[tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true') + by];
    if (!to) return;
    const inside = list.contains(document.activeElement);
    to.click();
    if (inside) this.go(to, true);
    else {
      // On to the new page's first thing, once it is there.
      const old = document.activeElement;
      window.setTimeout(() => {
        const panel = document.getElementById(to.getAttribute('aria-controls') ?? '');
        if (panel && (document.activeElement === old || document.activeElement === document.body)) this.go(first(panel) ?? to, true);
      }, 60);
    }
  }

  // The list you are in, or the biggest one on the page.
  private stage(): HTMLElement | null {
    const mine = scrollerOf(document.activeElement);
    if (mine) return mine;
    let best: HTMLElement | null = null;
    let size = 0;
    for (const el of document.querySelectorAll<HTMLElement>('div,main,section,ul,ol,article')) {
      if (el.scrollHeight < el.clientHeight + 2 || el.clientWidth * el.clientHeight <= size || !scrolls(el) || el.matches('[inert] *,[data-leaving] *')) continue;
      const r = el.getBoundingClientRect();
      const top = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((e) => !e.classList.contains('pad-cover'));
      if (!top || !el.contains(top)) continue;
      best = el;
      size = el.clientWidth * el.clientHeight;
    }
    return best;
  }
  private rolled: HTMLElement | null = null;
  private part = 0; // of a pixel
  private roll(x: number, y: number, dt: number): void {
    const far = Math.abs(y) < 0.18 ? 0 : (Math.abs(y) - 0.18) / 0.74;
    if (!far) {
      this.rolled = null;
      const s = this.scroll;
      if (!s) return;
      const left = s.to - s.el.scrollTop;
      if (Math.abs(left) < 1 || !s.el.isConnected) {
        if (s.el.isConnected) s.el.scrollTop = s.to;
        this.scroll = null;
      } else s.el.scrollTop += Math.sign(left) * Math.max(1, Math.abs(left) * (1 - Math.exp(-18 * dt)));
      return;
    }
    this.scroll = null;
    this.rolled ??= this.stage();
    if (!this.rolled) return;
    const by = Math.sign(y) * Math.min(1, far) ** 1.6 * SCROLL * (innerHeight / 810) * dt + this.part;
    this.part = by - Math.trunc(by);
    this.rolled.scrollTop += Math.trunc(by);
    // The mark comes along: what is nearest to where it was, on this side of the edge.
    const el = document.activeElement;
    if (!can(el) || scrollerOf(el) !== this.rolled) return;
    const r = shown(el).getBoundingClientRect();
    const c = seenOf(this.rolled, el);
    const [top, bottom] = [Math.max(0, c.top), Math.min(innerHeight, c.bottom)];
    if (r.bottom > top + 8 && r.top < bottom - 8) return;
    const to = next(el, r.bottom <= top + 8 ? 'down' : 'up', middle(el, 'down'), all(this.rolled).filter((e) => {
      const b = shown(e).getBoundingClientRect();
      return b.top >= top && b.bottom <= bottom;
    }));
    to?.focus({ preventScroll: true });
  }

  // ── Signs ──
  // B on the way back, the shoulders at the ends of the tabs, X on the yellow slab: what
  // most people want there, wherever the frame is. Two of them: then none has it.
  backSlab(): HTMLElement | null {
    for (const s of document.querySelectorAll('[data-pad=out],[data-out] [data-sym=back]')) {
      const b = s.closest<HTMLElement>('button,a');
      if (can(b) && reachable(b)) return b;
    }
    // A question: its Cancel, its little cross. A first page: its Skip.
    for (const b of document.querySelectorAll<HTMLElement>('[role=dialog]:not([data-leaving]) [data-out]:not(.k-red,.k-yellow)')) {
      if ((!b.classList.contains('k-s') || b.querySelector('[data-sym=close]')) && !b.querySelector('[data-sym=leave]') && b.closest('li,ol,ul') === null && can(b) && reachable(b)) return b;
    }
    return null;
  }
  // Two arrows beside each other are the shoulders', where there are no tabs.
  pair(): [HTMLElement, HTMLElement] | null {
    for (const s of document.querySelectorAll('button:not([data-out]) > [data-sym=back]')) {
      const one = s.parentElement!;
      const two = one.parentElement?.querySelector(':scope > button > [data-sym=next]')?.parentElement ?? null;
      if (can(one) && can(two) && reachable(one) && reachable(two)) return [one, two];
    }
    return null;
  }
  // The results of a match are one too, for a screen reader, but nobody closes them.
  wayOut(): boolean {
    return this.backSlab() !== null || document.querySelector('[role=dialog]:not([data-leaving],[data-stays])') !== null;
  }
  private sure: HTMLElement | null = null; // it asks "Sure?" in red now
  main(): HTMLElement | null {
    const list: HTMLElement[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.k-slab.k-yellow:not([aria-pressed],[role=tab],.k-key)')) if (can(el) && reachable(el)) list.push(el);
    const big = list.filter((el) => !el.classList.contains('k-s'));
    const [one, ...more] = big.length ? big : list;
    if (one) return (this.sure = more.length ? null : one);
    return this.sure?.isConnected && this.sure.matches('.k-red') && can(this.sure) && reachable(this.sure) ? this.sure : null;
  }
  private goMain(): void {
    const el = this.main();
    if (!el) return;
    this.go(el, true);
    this.press(BIT('x'));
  }
  // What A does where the frame is, and what else there is to say.
  says(): [what: 'yes' | 'side' | 'down', word: string] | null {
    const el = document.activeElement;
    if (this.under || !can(el)) return null;
    if (el === this.spot) return ['down', 'Settings']; // the sticks are busy there
    if (el.dataset.does === '') return null;
    if (el.getAttribute('aria-expanded') === 'true') return ['yes', 'Choose'];
    if (el instanceof HTMLInputElement) {
      if (el.type === 'range') return ['side', 'Change'];
      if (/^(password|email)$/.test(el.type)) return null;
      if (!/^(checkbox|radio|button|submit|reset|file|image|color)$/.test(el.type)) return ['yes', 'Type'];
    }
    if (el instanceof HTMLTextAreaElement) return ['yes', 'Type'];
    if (el instanceof HTMLSelectElement) return ['side', 'Change'];
    return ['yes', el.dataset.does ?? (el.matches('[role=switch],[role=checkbox]') ? 'Switch' : 'Select')];
  }
  scrollable(): boolean {
    if (this.spot) return false;
    const list = scrollerOf(document.activeElement);
    return !!list && list.scrollHeight - list.clientHeight > 40;
  }
}
