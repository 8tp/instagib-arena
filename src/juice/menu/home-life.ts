// The things standing on the home screen's slabs are awake: the chef hops, a
// free case rattles, friends' heads come up when somebody comes online. Finds
// them by the classes src/screens/Home.tsx gives them. One timer in all, none
// while the tab is hidden or motion is off.
import { level } from '../level';
import { sound } from '../sound';
import { SHOW_OFF } from './PodiumShow';
import { act, hop, lookOver, rattle, rise } from './play';

export type HomeLife = { stop: () => void };
const EVERY = [5200, 8200] as const;

export function homeLife(page: HTMLElement, o: { onLocker?: () => void } = {}): HomeLife {
  const $ = (q: string): HTMLElement | null => page.querySelector<HTMLElement>(q);
  const chef = (big: boolean): void => void act($('.h-chef img'), hop(big ? 0.42 : 0.16, big ? 5 : 0), big ? 380 : 340);
  const crate = (): void => void act($('.h-crate img'), rattle, 520);
  const podium = (): void => void $('.p-podium')?.dispatchEvent(new Event(SHOW_OFF));
  let friends = page.querySelectorAll('.h-friend').length;
  const heads = (f: (el: Element, i: number) => void): void => page.querySelectorAll('.h-friend img').forEach(f);

  // Hover: once per slab you come to.
  let at: Element | null = null;
  const over = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const slab = (e.target as Element).closest?.('.k-slab') ?? null;
    if (slab === at) return;
    at = slab;
    if (!slab) return;
    if (slab.classList.contains('h-play')) chef(false);
    else if (slab.classList.contains('h-case')) {
      if (level() !== 'off') sound('crateRattle');
      crate();
    } else if (slab.classList.contains('h-weekly')) podium();
    else if (slab.classList.contains('h-friends')) heads((h, i) => act(h, hop(0.14), 340, { delay: i * 60 }));
    else if (slab.classList.contains('h-locker')) o.onLocker?.();
  };
  const down = (e: PointerEvent): void => {
    if ((e.target as Element).closest?.('.h-play')) chef(true);
  };
  page.addEventListener('pointerover', over, { passive: true });
  page.addEventListener('pointerdown', down, { passive: true });

  // Now and then a free case rattles, or the winners show off. Nobody asked for
  // it, so without a sound.
  let timer = 0;
  let turn = 0;
  const wait = (): void => {
    timer = window.setTimeout(() => {
      if (!document.hidden) {
        if (++turn % 2 && $('.h-case.k-paper')) crate();
        else podium();
      }
      wait();
    }, EVERY[0] + Math.random() * (EVERY[1] - EVERY[0]));
  };
  wait();

  // Somebody came online: up they come, and the others look.
  const row = $('.h-friends');
  const seen = row && new MutationObserver(() => {
    const now = page.querySelectorAll('.h-friend').length;
    if (now > friends) heads((h, i) => (i >= friends ? act(h, rise, 420) : act(h, lookOver(8), 900, { delay: 120 })));
    friends = now;
  });
  if (row) seen?.observe(row, { childList: true });

  return {
    stop: () => {
      window.clearTimeout(timer);
      seen?.disconnect();
      page.removeEventListener('pointerover', over);
      page.removeEventListener('pointerdown', down);
    },
  };
}
