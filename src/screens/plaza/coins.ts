// The coins you give, however they are set: typed, with the wheel, the arrow keys, the
// track or the steps. At the limit it says so, and why.
import { useCallback, useRef, useState } from 'react';
import { playUi } from '../../game/audio';
import type { HubTalk } from '../../game/hub/talk';

export type Purse = {
  now: number;
  most: number;
  why: string; // what the limit is
  bump: number; // how often more was wanted than there is
  set: (n: number) => void;
  add: (n: number) => void;
};
export const STEP = 10;
export const BIG = 100;
const RUN = 700; // ms: steps closer together than that climb in pitch

export function usePurse(talk: HubTalk): Purse {
  const [bump, setBump] = useState(0);
  const run = useRef({ at: 0, n: 0 });
  const { coins: now } = talk.half;
  const { coins: most, by } = talk.most;
  const set = useCallback((n: number) => {
    const was = talk.half.coins;
    const over = n > talk.most.coins;
    const moved = talk.coins(n);
    if (over) setBump((b) => b + 1);
    const t = performance.now();
    run.current = { at: t, n: t - run.current.at < RUN ? run.current.n + 1 : 0 };
    if (over) playUi('coinNo');
    else if (moved) playUi(n > was ? 'coinIn' : 'coinOut', run.current.n);
  }, [talk]);
  const add = useCallback((n: number) => { if (n) set(Math.max(0, talk.half.coins + n)); }, [talk, set]);
  return { now, most, why: by === 'day' ? 'Most for today' : 'All you have', bump, set, add };
}

// Wheel, over anything about coins: 10 a notch, however finely it is reported.
export function wheelStep(kept: { by: number }, delta: number): number {
  kept.by -= delta;
  const n = Math.trunc(kept.by / 40);
  kept.by -= n * 40;
  return Math.max(-5, Math.min(5, n)) * STEP;
}
