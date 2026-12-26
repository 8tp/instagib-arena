// Menu sounds by name. The bank and the levels are in game/sfx/ui-sounds.ts.
import * as audio from '../game/audio';
import type { UiSoundName } from '../game/sfx/ui-sounds';
import { now } from './loop';

export type JuiceSound =
  | 'coinIn' // detail: which coin of the run, each a step higher
  | 'coinOut' // detail: which coin, each a step lower
  | 'coinNo'
  | 'pip' // detail: which pip, 0..2
  | 'pipFull'
  | 'xpFill' // held while the bar fills: xpSound()
  | 'levelUp'
  | 'crateDrop'
  | 'crateRattle'
  | 'crateShot'
  | 'reelTick' // a card goes past the mark. detail: 0 at full speed .. 1 nearly still
  | 'reelLand'
  | 'reveal' // detail: 0 Common .. 6 Unobtainable
  | 'equipHat'
  | 'equipGun'
  | 'equipName'
  | 'stamp'
  | 'headLand' // a head on a map in the vote. detail: 1 yours, 0 somebody else's
  | 'mapWins'
  | 'blockStop' // results: a block has come up. detail: how many before it, 0..7
  | 'youWon'
  | 'matchOn' // the photo fills the screen: the match is next
  | 'slabPress'
  | 'slabHover'
  | 'menuWhoosh';

// Everything else is a cue of the same name. These play another one.
type Near = (detail: number) => [UiSoundName, number?];
const NEAR: Record<Exclude<JuiceSound, UiSoundName>, Near> = {
  xpFill: (d) => ['caseTick', d], // when the held sound can't play
  blockStop: (d) => ['pip', Math.min(2, d / 3)],
  youWon: () => ['pipFull'],
};

let quiet = 0;

// A video records what would have played, and when.
export type Heard = { t: number; name: JuiceSound; detail: number; end?: number };
let tape: Heard[] | null = null;
export const recordSounds = (into: Heard[] | null): void => {
  tape = into;
};

export function sound(name: JuiceSound, detail = 0): void {
  if (quiet) return;
  if (tape) return void tape.push({ t: now(), name, detail });
  if (name === 'xpFill' || name === 'blockStop' || name === 'youWon') audio.playUi(...NEAR[name](detail));
  else audio.playUi(name, detail);
}

// Two things that may stand next to playUi. Read by name, so this file
// builds with and without them.
type Extra = { playXpFill?: () => { set(p: number): void; stop(): void }; prepareCaseSounds?: () => void };
const extra = audio as unknown as Extra;

// The bar's sound: rises with `set(0..1)`, ends with `stop()`.
export function xpSound(): { set(p: number): void; stop(): void } {
  if (quiet) return { set: () => {}, stop: () => {} };
  if (tape) {
    const h: Heard = { t: now(), name: 'xpFill', detail: 0 };
    tape.push(h);
    return { set: (p) => void (h.detail = Math.max(h.detail, p)), stop: () => void (h.end ??= now()) };
  }
  if (extra.playXpFill) return extra.playXpFill();
  let last = -1;
  return {
    set: (p) => {
      const n = Math.floor(p * 14);
      if (n !== last) sound('xpFill', p);
      last = n;
    },
    stop: () => {},
  };
}
// Before a case screen's first sound.
export const prepareCaseSounds = (): void => extra.prepareCaseSounds?.();

// Run `fn` with no sound and no particles (a skip).
export function hush(fn: () => void): void {
  quiet++;
  try {
    fn();
  } finally {
    quiet--;
  }
}
export const hushed = (): boolean => quiet > 0;
