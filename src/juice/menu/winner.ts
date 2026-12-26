// The map that won the vote: while the losers drop out it glides to the middle
// and grows a little, and the heads on it hop. From there its photo opens into
// the match (growPhoto measures where it stands). Nothing waits for it.
import { level } from '../level';
import { sound } from '../sound';
import { act, hop, OUT } from './play';

const SIZE = 1.14;
const START = 110; // ms: the losers are on their way out
const GLIDE = 420;

export function crown(page: HTMLElement | null, map: HTMLElement | null): (() => void) | undefined {
  const slab = map?.querySelector<HTMLElement>('.v-slab') ?? map;
  if (!page || !map || !slab) return;
  const p = page.getBoundingClientRect();
  const m = slab.getBoundingClientRect();
  // Side by side on a wide screen: only across. In a column: only down, and as
  // wide as it already is.
  const wide = m.width < p.width * 0.6;
  const x = wide ? p.left + p.width / 2 - (m.left + m.width / 2) : 0;
  const y = wide ? 0 : p.top + p.height * 0.46 - (m.top + m.height / 2);
  const end = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${wide ? SIZE : 1})`;
  map.style.transform = end;
  map.style.zIndex = '1';
  if (level() === 'off') return;
  act(map, [
    { transform: 'none', easing: 'cubic-bezier(.45,0,.15,1)' },
    { transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${wide ? SIZE * 1.03 : 1.03})`, offset: 0.8, easing: 'ease-in-out' },
    { transform: end },
  ], GLIDE, { delay: START, fill: 'backwards' });
  const t = window.setTimeout(() => {
    sound('mapWins');
    [...map.querySelectorAll<HTMLElement>('[data-who]')].forEach((el, i) => act(el, hop(0.3, i % 2 ? 4 : -4), 340, { delay: 70 * i, easing: OUT }));
  }, START + GLIDE * 0.8);
  return () => window.clearTimeout(t);
}
