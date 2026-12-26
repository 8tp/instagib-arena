// The scores' key at the Drive-in: it opens the pause menu, where the list of who is there is,
// because its buttons need the mouse. Held, it closes as you let go; pressed, it stays until
// you press it again.
import { useEffect, useRef } from 'react';
import type { HudState } from '../../game/types';
import { useStoreSlice, type HudStore } from '../../hud-store';

const HELD = 350; // ms
const playing = (s: HudState): boolean => s.hub !== null && !s.hub.trading && s.locked && !s.chat.open;

export function useListKey(store: HudStore, code: string, up: boolean, free: () => void, back: () => void): void {
  const since = useRef(0); // 0: the menu wasn't opened by that key
  const pad = useStoreSlice(store, (s) => playing(s) && s.showScoreboard);
  useEffect(() => {
    const open = () => {
      since.current = performance.now();
      free();
    };
    if (pad) return open();
    // The store says it 20 times a second: a short press falls in between.
    const down = (e: KeyboardEvent) => { if (e.code === code && !e.repeat && playing(store.getState())) open(); };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [pad, store, code, free]);
  useEffect(() => {
    if (!up) return;
    let first = true; // the press that opened it
    const mine = (e: KeyboardEvent) => e.code === code && since.current > 0 && !document.querySelector('.k-ask');
    const down = (e: KeyboardEvent) => {
      if (!mine(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) back();
    };
    const letGo = (e: KeyboardEvent) => {
      if (!mine(e) || !first) return;
      first = false;
      if (performance.now() - since.current > HELD) back();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', letGo, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', letGo, true);
      since.current = 0;
    };
  }, [up, code, back]);
}
