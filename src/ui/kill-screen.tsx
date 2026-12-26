// What a kill puts on the screen of whoever it hit, while they are thrown out of their robot
// and flown over to the killer. One piece per kind, and nothing else knows what it looks like:
// a new one is a line in LAYERS and its rules in kill-screen.css.
import './kill-screen.css';
import type { ReactNode } from 'react';

export type KillScreenKind = 'red';
export const KILL_SCREEN_SEC = 0.95; // all of it is over by then: the killer is in the picture

const LAYERS: Record<KillScreenKind, ReactNode> = {
  red: <><i className='ks-red' /><i className='ks-beat' /></>,
};

// It plays by itself from the moment it is there. With `progress` (0 to 1) it stands still at
// that point of it. `calm`: reduced effects.
export function KillScreen({ kind = 'red', progress, calm }: { kind?: KillScreenKind; progress?: number; calm?: boolean }) {
  const still = progress === undefined ? undefined : { animationPlayState: 'paused', animationDelay: `${-progress * KILL_SCREEN_SEC}s` };
  return <div className='ks' data-kind={kind} data-calm={calm || undefined} data-still={still && ''} style={still} aria-hidden>{LAYERS[kind]}</div>;
}
