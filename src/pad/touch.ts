// A phone or a tablet: no keys, and no mouse that could be caught. With a controller it
// plays like anything else, also when a finger pressed Play.
import { padNow } from './now';

export const fingers = (): MediaQueryList | undefined => window.matchMedia?.('(pointer: coarse)');
export const isTouch = (): boolean => (navigator.maxTouchPoints ?? 0) > 0 && !!fingers()?.matches;
const there = (): boolean => padNow.tools?.here() ?? false;
// Nothing to play with, so far.
export const touchOnly = (): boolean => isTouch() && !there();
// The controller plays, nobody has to catch a mouse.
export const byPad = (): boolean => padNow.on || (there() && isTouch());
