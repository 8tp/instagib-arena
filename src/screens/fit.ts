// Names get smaller before they get cut. Put FIT on the element that holds the
// name (its font size must be multiplied by --fit) and call useFit on the list.
import { useLayoutEffect, type RefObject } from 'react';

const LEAST = 0.62;

// The type's own width: scrollWidth is whole pixels, and half a pixel too much already cuts.
export function widthOf(el: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().width;
}

// clientWidth is whole pixels too: a box as wide as its own name must not shrink it.
function roomOf(el: HTMLElement): number {
  const s = getComputedStyle(el);
  const left = parseFloat(s.paddingLeft);
  return el.clientWidth - parseFloat(s.paddingRight) - (left && left - 1);
}

function fit(root: HTMLElement) {
  const all = [...root.querySelectorAll<HTMLElement>('[data-fit]')];
  const sizes = all.map(() => 1);
  for (const el of all) el.style.setProperty('--fit', '1');
  // Twice: type does not shrink quite evenly.
  for (let pass = 0; pass < 2; pass++) {
    const over = all.map((el) => roomOf(el) / Math.max(1, widthOf(el)));
    all.forEach((el, i) => {
      if (over[i] >= 1) return;
      sizes[i] = Math.max(LEAST, sizes[i] * over[i] * 0.99);
      el.style.setProperty('--fit', sizes[i].toFixed(3));
    });
  }
}

// `key`: whatever changes when the names or their number do.
export function useFit(root: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let live = true;
    const again = () => { if (live) fit(el); };
    again();
    // Name fonts arrive later, and only when somebody uses one.
    void document.fonts.ready.then(again);
    document.fonts.addEventListener('loadingdone', again);
    window.addEventListener('resize', again);
    return () => {
      live = false;
      document.fonts.removeEventListener('loadingdone', again);
      window.removeEventListener('resize', again);
    };
  }, [root, key]);
}
