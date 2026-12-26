// What can be pressed on whatever is on the screen, and which of it lies next in a
// direction. By place and by what the page says about itself (buttons, roles), never by
// name: a page that nobody has built yet works too.
export type Way = 'up' | 'down' | 'left' | 'right';
export type Box = { left: number; top: number; right: number; bottom: number };

const CAN = 'a[href],button,input,select,textarea,summary,[role=button],[role=tab],[role=radio],[role=option],[role=switch],[role=checkbox],[role=menuitem],[role=link],[tabindex]:not([tabindex="-1"])';
const NOT = ':disabled,[type=hidden],[data-pad=no],[inert] *,[data-leaving] *,[aria-hidden=true] *';

// The number beside a slider says the same as the slider.
const double = (el: Element): boolean => el.classList.contains('k-num-in') && !!el.closest('[role=group]')?.querySelector('input[type=range]');
// A file or color field can be an invisible one in a label that looks like a button.
export function shown(el: Element): Element {
  const label = el instanceof HTMLInputElement && /^(color|file|checkbox|radio)$/.test(el.type) ? el.closest('label') : null;
  return label ?? el;
}
// A picture that stays at the top of its column (.is-stuck, its first thing) while the rows go
// by under it: it lies where it would without that, and what it covers is scrolled away.
const boxOf = (el: Element): Box => {
  const { left, right, top, bottom } = shown(el).getBoundingClientRect();
  const s = el.closest('.is-stuck');
  const by = s ? s.getBoundingClientRect().top - s.parentElement!.getBoundingClientRect().top : 0;
  return { left, right, top: top - by, bottom: bottom - by };
};
// `most`: as far down as it gets, once the list was scrolled there.
// The one control of a row, seen from the same column, is as wide as its row: the way up a
// list would leave out the short ones.
const rowOf = (el: Element, from: Box): Box => {
  const own = boxOf(el);
  const row = el.matches('.k-reset') ? null : el.closest('.k-row');
  if (!row || [...row.querySelectorAll(CAN)].some((x) => x !== el && !x.matches('.k-reset') && !double(x))) return own;
  const { left, right } = row.getBoundingClientRect();
  return from.right > left && from.left < right ? { ...own, left, right } : own;
};
const covers = (list: Element, el: Element, most = false): number => {
  let to = -Infinity;
  for (const s of list.querySelectorAll('.is-stuck')) {
    if (s.contains(el) || !s.parentElement!.contains(el)) continue;
    const r = s.getBoundingClientRect();
    to = Math.max(to, most ? list.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(s).top) || 0) + r.height : r.bottom);
  }
  return to;
};
// The part of a list where this can be seen.
export function seenOf(list: Element, el: Element): { top: number; bottom: number } {
  const c = list === document.scrollingElement ? { top: 0, bottom: innerHeight } : list.getBoundingClientRect();
  return { top: Math.max(c.top, covers(list, el, true)), bottom: c.bottom };
}

export function scrolls(el: Element, down = true): boolean {
  const more = down ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
  if (more < 2) return false;
  const s = getComputedStyle(el);
  return /auto|scroll/.test(down ? s.overflowY : s.overflowX);
}
export function scrollerOf(el: Element | null, down = true): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) if (e !== document.body && e !== document.documentElement && scrolls(e, down)) return e;
  const page = document.scrollingElement as HTMLElement | null;
  return page && down && page.scrollHeight > page.clientHeight + 1 && getComputedStyle(document.body).overflowY !== 'hidden' ? page : null;
}

// What is on top at a point, under our own cover.
const topAt = (x: number, y: number): Element | null => {
  for (const e of document.elementsFromPoint(x, y)) if (!e.classList.contains('pad-cover')) return e;
  return null;
};
const hits = (el: Element, x: number, y: number): boolean => {
  const top = topAt(x, y);
  return !!top && (top === el || el.contains(top));
};
// Would a click land on it? Scrolled away counts as long as its list isn't covered.
export function reachable(el: Element, depth = 0): boolean {
  const it = shown(el);
  const r = it.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  let list: Element | null = null;
  let [l, t, right, b] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
  for (let e = it.parentElement; e; e = e.parentElement) {
    if (e === document.body || (!scrolls(e) && !scrolls(e, false))) continue;
    list ??= e;
    const c = e.getBoundingClientRect();
    [l, t, right, b] = [Math.max(l, c.left), Math.max(t, c.top, covers(e, el)), Math.min(right, c.right), Math.min(b, c.bottom)];
  }
  if (right - l < 4 || b - t < 4) return list ? depth < 3 && open(list) : scrollerOf(it) !== null;
  const w = right - l;
  const h = b - t;
  return hits(it, l + w / 2, t + h / 2) || hits(it, l + w * 0.2, t + h * 0.25) || hits(it, l + w * 0.8, t + h * 0.75) || hits(it, l + w * 0.2, t + h * 0.75) || hits(it, l + w * 0.8, t + h * 0.25);
}
// A list that is scrolled: something in it is on top.
function open(list: Element): boolean {
  const r = list.getBoundingClientRect();
  for (const y of [0.5, 0.15, 0.85]) for (const x of [0.5, 0.2, 0.8]) if (hits(list, r.left + r.width * x, r.top + r.height * y)) return true;
  return false;
}

const seen = (el: Element): boolean => {
  const it = shown(el);
  return it.checkVisibility ? it.checkVisibility({ visibilityProperty: true, opacityProperty: false } as CheckVisibilityOptions) : (it as HTMLElement).offsetParent !== null;
};
// While our keyboard is up there is nothing else.
const only = (): Element | null => document.querySelector('[data-pad=only]');
export function all(within: ParentNode = document): HTMLElement[] {
  const out: HTMLElement[] = [];
  const root = only() ?? within;
  for (const el of root.querySelectorAll<HTMLElement>(CAN)) if (!el.matches(NOT) && !double(el) && seen(el)) out.push(el);
  return out;
}
export const can = (el: Element | null): el is HTMLElement => !!el && el.isConnected && (only()?.contains(el) ?? true) && el.matches(CAN) && !el.matches(NOT) && !double(el) && seen(el);

// ── Which one lies next ─────────────────────────────────────────────────────
// `line`: where on the other axis the walk began, so that going down a page with wide
// and narrow things doesn't drift to a side.
// `on`: two buttons of which one may lie on the other, a small one on a big picture.
const inside = (a: Box, b: Box): boolean => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
export function cost(from: Box, to: Box, way: Way, line: number, on = false): number {
  const down = way === 'up' || way === 'down';
  const sign = way === 'down' || way === 'right' ? 1 : -1;
  const [f0, f1, t0, t1] = down ? [from.top, from.bottom, to.top, to.bottom] : [from.left, from.right, to.left, to.right];
  const [o0, o1, p0, p1] = down ? [from.left, from.right, to.left, to.right] : [from.top, from.bottom, to.top, to.bottom];
  const along = ((t0 + t1) / 2 - (f0 + f1) / 2) * sign;
  if (along < 2) return Infinity;
  const gap = sign > 0 ? t0 - f1 : f0 - t1; // between their edges; below 0 they overlap
  const least = Math.min(f1 - f0, t1 - t0);
  if (gap < -0.55 * least && !(on && (inside(to, from) || inside(from, to)))) return Infinity; // beside, not beyond
  const beside = Math.max(0, p0 - o1, o0 - p1); // no part in one line with it
  const off = line >= p0 && line <= p1 ? 0 : Math.min(Math.abs(p0 - line), Math.abs(p1 - line));
  return Math.max(0, gap) + beside * 3.2 + Math.min(off, 600) * 0.35 + Math.abs((p0 + p1) / 2 - line) * 0.03;
}

export function next(from: HTMLElement, way: Way, line: number, list = all()): HTMLElement | null {
  const a = boxOf(from);
  const down = way === 'up' || way === 'down';
  const mine = down ? scrollerOf(from) : null;
  const found: { el: HTMLElement; c: number }[] = [];
  for (const el of list) {
    if (el === from) continue;
    const b = down ? rowOf(el, a) : boxOf(el);
    // Up and down a list, over a picture in it too, before what stands beside the list.
    const out = mine && !mine.contains(el) && (b.right <= a.left || b.left >= a.right) ? 500 : 0;
    const c = out + cost(a, b, way, line, !el.contains(from) && !from.contains(el));
    if (c < Infinity) found.push({ el, c });
  }
  found.sort((x, y) => x.c - y.c);
  for (const f of found) if (reachable(f.el)) return f.el;
  return null;
}
export const middle = (el: Element, way: Way): number => {
  const b = boxOf(el);
  return way === 'up' || way === 'down' ? (b.left + b.right) / 2 : (b.top + b.bottom) / 2;
};

// ── Where to begin on a page ────────────────────────────────────────────────
const BACK = ':is([data-sym=back],[data-sym=leave])';
export const isBack = (el: Element): boolean => !!el.querySelector(BACK) || el.closest('.k-top') !== null;
// What most people want: what the page says, the yellow one, what is chosen, or the
// first thing that isn't the way out.
export function first(root: ParentNode = document): HTMLElement | null {
  const list = all(root);
  const pick = (ok: (el: HTMLElement) => boolean): HTMLElement | undefined => list.find((el) => ok(el) && reachable(el));
  return pick((el) => el.matches('[data-first]'))
    ?? pick((el) => el.classList.contains('k-yellow') && !el.classList.contains('k-s'))
    ?? pick((el) => el.closest('[role=tabpanel],[role=radiogroup],main') !== null && !isBack(el))
    ?? pick((el) => el.matches('[role=tab][aria-selected=true]'))
    ?? pick((el) => !isBack(el))
    ?? pick(() => true) ?? null;
}
