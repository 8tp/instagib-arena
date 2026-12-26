// Text that changes with nearly every push (speed, a running clock), written
// straight into the page: no React, and only when it is another text.
import { useEffect, useRef, type RefObject } from 'react';
import { useHudStore, type HudSnapshot } from '../../hud-store';

export function useText<E extends HTMLElement>(read: (s: HudSnapshot) => string): RefObject<E | null> {
  const store = useHudStore();
  const at = useRef<E>(null);
  useEffect(() => {
    let was: string | null = null;
    const write = () => {
      const now = read(store.getSnapshot());
      if (now !== was && at.current) at.current.textContent = was = now;
    };
    write();
    return store.subscribe(write);
  }, [store, read]);
  return at;
}
