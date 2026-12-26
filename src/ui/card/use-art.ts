import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

type Art = typeof import('./art') & typeof import('./glyphs');
let art: Art | null = null;
let loading: Promise<void> | null = null;
const waiting = new Set<() => void>();
const subscribe = (f: () => void) => {
  waiting.add(f);
  return () => waiting.delete(f);
};
// Safe to call early (a match loading), so the first card is drawn at once.
export function loadCardArt(): Promise<void> {
  loading ??= Promise.all([import('./art'), import('./glyphs')]).then(
    ([a, g]) => {
      art = { ...a, ...g };
      for (const f of waiting) f();
    },
    () => {
      loading = null; // offline for a moment: the next card tries again
    },
  );
  return loading;
}
export function useCardArt(needed: boolean): Art | null {
  const got = useSyncExternalStore(subscribe, () => art);
  useEffect(() => {
    if (needed && !got) void loadCardArt();
  }, [needed, got]);
  return got;
}

// Lowest graphics or reduced effects: every card holds still. Set from the
// settings, so a card anywhere needs no extra prop.
let still = false;
const stillSubs = new Set<() => void>();
export function setCardsStill(on: boolean): void {
  if (on === still) return;
  still = on;
  for (const f of stillSubs) f();
}
export const useCardsStill = (): boolean =>
  useSyncExternalStore(
    (f) => {
      stillSubs.add(f);
      return () => stillSubs.delete(f);
    },
    () => still,
  );

// True while any of the element is on screen.
let watcher: IntersectionObserver | null = null;
const seen = new WeakMap<Element, (on: boolean) => void>();
export function useOnScreen<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    watcher ??= new IntersectionObserver((list) => {
      for (const e of list) seen.get(e.target)?.(e.isIntersecting);
    });
    seen.set(el, setOn);
    watcher.observe(el);
    return () => {
      watcher?.unobserve(el);
      seen.delete(el);
    };
  }, []);
  return [ref, on];
}

// React listens for the event a CSS animation fires each time it repeats, so
// every short loop wakes the page up, over and over. The same animation started
// from script has no such event and runs on the graphics thread alone. The
// motion is still written in CSS; this swaps it over once a card is drawn.
export function useQuietMotion(ref: React.RefObject<HTMLElement | null>, moving: boolean, drawn: string): void {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !moving) return;
    const mine: Animation[] = [];
    const els: HTMLElement[] = [];
    const css = root.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation);
    const plans = css.map((a) => {
      const fx = a.effect as KeyframeEffect;
      return { el: fx.target as HTMLElement, pseudo: fx.pseudoElement, frames: fx.getKeyframes(), timing: fx.getTiming() };
    });
    for (const p of plans) {
      if (p.pseudo) continue; // the older gradient cards
      p.el.style.animation = 'none';
      els.push(p.el);
      mine.push(p.el.animate(p.frames as unknown as Keyframe[], p.timing as KeyframeAnimationOptions));
    }
    return () => {
      for (const a of mine) a.cancel();
      for (const el of els) el.style.animation = '';
    };
  }, [ref, moving, drawn]);
}
