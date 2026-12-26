// For whatever looks different with a controller: 0 without one, else a number that is
// new whenever its signs are.
import { useSyncExternalStore } from 'react';
import { onPad, padNow } from './now';
import { fingers, touchOnly } from './touch';

export const usePad = (): number => useSyncExternalStore(onPad, () => (padNow.on ? padNow.rev : 0));

const onTouch = (fn: () => void): (() => void) => {
  const mq = fingers();
  const off = onPad(fn);
  mq?.addEventListener?.('change', fn);
  return () => {
    off();
    mq?.removeEventListener?.('change', fn);
  };
};
// Touch and no controller; false as soon as a button on one is pressed.
export const useTouchOnly = (): boolean => useSyncExternalStore(onTouch, touchOnly);
