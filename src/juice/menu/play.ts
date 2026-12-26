// Prepared animations for page elements: transform and opacity only, handed to
// the browser, so nothing here runs a loop.
import { level } from '../level';

export const OUT = 'cubic-bezier(.2,.8,.3,1)';
export const IN = 'cubic-bezier(.5,0,.9,.6)';

// Plays on `el`, in place of the same kind of move still running there.
const playing = new WeakMap<Element, Animation>();
export function act(el: Element | null | undefined, frames: Keyframe[], ms: number, o: KeyframeAnimationOptions = {}): Animation | null {
  if (!el || level() === 'off' || typeof el.animate !== 'function') return null;
  playing.get(el)?.cancel();
  const a = el.animate(frames, { duration: ms, ...o });
  playing.set(el, a);
  return a;
}

// Up and down with weight. `high`: in its own heights.
export const hop = (high: number, lean = 0): Keyframe[] => [
  { transform: 'none', easing: 'ease-out' },
  { transform: 'scale(1.07,.88)', offset: 0.14, easing: OUT },
  { transform: `translateY(${-high * 100}%) scale(.96,1.05) rotate(${lean}deg)`, offset: 0.46, easing: IN },
  { transform: 'translateY(0) scale(1.09,.86)', offset: 0.74, easing: OUT },
  { transform: 'scale(.98,1.03)', offset: 0.88 },
  { transform: 'none' },
];
// Something inside wants out.
export const rattle: Keyframe[] = [
  { transform: 'none' },
  { transform: 'translateY(-3%) rotate(-2.6deg)', offset: 0.14 },
  { transform: 'rotate(2.4deg)', offset: 0.28 },
  { transform: 'translateY(-4%) rotate(-1.8deg)', offset: 0.42 },
  { transform: 'scale(1.03,.95)', offset: 0.54 },
  { transform: 'translateY(-7%) rotate(2deg)', offset: 0.68, easing: IN },
  { transform: 'scale(1.05,.92)', offset: 0.84, easing: OUT },
  { transform: 'none' },
];
// Comes up from behind the slab it stands on.
export const rise: Keyframe[] = [
  { transform: 'translateY(75%) scale(.9,1.05)', opacity: 0, easing: OUT },
  { transform: 'translateY(-14%) scale(.96,1.06)', opacity: 1, offset: 0.5, easing: 'ease-in-out' },
  { transform: 'translateY(0) scale(1.06,.9)', offset: 0.76 },
  { transform: 'none', opacity: 1 },
];
// Looks up and over at the newcomer.
export const lookOver = (lean: number): Keyframe[] => [
  { transform: 'none', easing: OUT },
  { transform: `translateY(-7%) rotate(${lean}deg)`, offset: 0.22 },
  { transform: `translateY(-7%) rotate(${lean}deg)`, offset: 0.7, easing: 'ease-in-out' },
  { transform: 'none' },
];
