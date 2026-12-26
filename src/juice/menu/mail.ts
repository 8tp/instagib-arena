// Mail in the menu: a new letter drops onto the envelope at Home, once, one that is
// opened unfolds, and what was in it hops when it is collected.
import { sound } from '../sound';
import { act, hop, IN, OUT } from './play';

const KEY = 'instagib-mail'; // the newest letter that has landed here, and whose it was
const AFTER_MS = 300; // Home stands
const DROP_MS = 560;
const HIT = 0.42;
const drop: Keyframe[] = [
  { transform: 'translateY(-230%) rotate(-16deg)', opacity: 0, easing: IN },
  { opacity: 1, offset: 0.12 },
  { transform: 'scale(1.16,.76)', offset: HIT, easing: OUT },
  { transform: 'translateY(-28%) scale(.96,1.06) rotate(5deg)', offset: 0.64, easing: IN },
  { transform: 'scale(1.07,.9)', offset: 0.84 },
  { transform: 'none' },
];
const dip: Keyframe[] = [{ transform: 'none' }, { transform: 'translateY(12%)', offset: 0.35 }, { transform: 'none' }];

const read = (who: string): number => {
  try {
    const [id, name] = JSON.parse(localStorage.getItem(KEY) ?? '[]') as [number?, string?];
    return name === who ? id ?? 0 : 0;
  } catch {
    return Infinity; // nothing can be kept here: it would land every time
  }
};

// Waits until somebody looks. Returns what calls it off.
export function mailLands(who: string, newest: number): () => void {
  if (!newest || read(who) >= newest) return () => undefined;
  let t = 0;
  const land = (): void => {
    try {
      localStorage.setItem(KEY, JSON.stringify([newest, who]));
    } catch { /* storage blocked */ }
    const slab = document.querySelector('.k-screen:not([data-leaving]) .h-mail');
    if (!slab) return;
    const falls = act(slab.querySelector('.k-sym'), drop, DROP_MS);
    if (falls) act(slab, dip, 200, { delay: DROP_MS * HIT });
    t = window.setTimeout(() => sound('headLand'), falls ? DROP_MS * HIT : 0);
  };
  const look = (): void => {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', look);
    t = window.setTimeout(land, AFTER_MS);
  };
  document.addEventListener('visibilitychange', look);
  look();
  return () => {
    window.clearTimeout(t);
    document.removeEventListener('visibilitychange', look);
  };
}

// The top of the sheet first, then the rest swings down from it.
const open: Keyframe[] = [
  { transform: 'perspective(1500px) translateY(9%) rotateX(-38deg)', clipPath: 'inset(-2% -2% 68%)', opacity: 0, easing: OUT },
  { opacity: 1, offset: 0.2 },
  { transform: 'perspective(1500px) rotateX(6deg)', clipPath: 'inset(-2% -2% -6%)', offset: 0.66, easing: 'ease-in-out' },
  { transform: 'perspective(1500px) rotateX(-2deg)', clipPath: 'inset(-2% -2% -6%)', offset: 0.84, easing: 'ease-in-out' },
  { transform: 'none', clipPath: 'inset(-2% -2% -6%)' },
];
export const unfold = (sheet: Element | null | undefined): unknown => act(sheet, open, 380);

export function collected(things: ParentNode | null): void {
  sound('pipFull');
  things?.querySelectorAll('.mk-bits > *').forEach((el, i) => act(el, hop(0.32, i % 2 ? 4 : -4), 420, { delay: i * 70 }));
}
