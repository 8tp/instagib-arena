// Who has a pad in their hands, for everybody who has to know. This and watch.ts are
// all that is there without one; the rest of src/pad is fetched when a pad shows up.
import type { StickSample } from '../game/netcodec';
import type { StickSettings } from '../game/stick-look';
import type { Near } from './assist';
import type { PadAction, PadKind } from './settings';

export type PadFamily = 'xbox' | 'playstation' | 'nintendo';
export type PadModel = '' | 'elite' | 'edge' | 'switch2'; // with buttons the others don't have
export type Feel = 'shot' | 'hit' | 'kill' | 'hurt' | 'dash' | 'boost';
// What a match lets a pad do (InputManager), and what it asks of it once a frame.
export type PadGame = {
  readonly lookScale: number;
  readonly zoomed: boolean;
  readonly zoomT: number; // how far in it is by now, 0 to 1
  readonly pitch: number; // rad, up is more
  readonly list: boolean; // a list is open in the range: up, down and take
  near?(): Near | null; // who is there for the aim assist; null, or not there: none now
  turn(yaw: number, pitch: number): void; // rad, to the right and down
  walk(x: number, y: number): void; // to the right and forward, at most 1 long
  press(what: 'fire' | 'boost' | 'jump' | 'dash' | 'zoom' | 'scoreboard', down: boolean): void;
  act(what: PadAct): void;
  free(): void; // to the pause menu
};
export type PadAct = 'scores' | 'inspect' | 'taunt' | 'gg' | 'nice' | 'chat' | 'up' | 'down' | 'take';
export type PadHands = {
  read(to: PadGame, dt: number): void;
  feel(what: Feel, much?: number): void;
  took(): StickSample | null; // the stick since the last time this was asked (trail.ts) …
  readonly stick: StickSettings; // … and how it is set
};

// What a sign on the screen stands for: something you do in a match (the button follows
// what they chose), yes and no in the menus, a stick, or the key that stands there for
// people with a keyboard. A shown 1 to 4 is on the D-pad, left, up, right, down, and
// Enter on the button that inspects the gun, for as long as the sign is there.
export type PadSign = PadAction | 'yes' | 'no' | 'L' | 'R' | 'Enter' | 'Esc' | 'Space' | 'Tab' | '1' | '2' | '3' | '4' | '';

export type PadTools = {
  type(field: HTMLInputElement | HTMLTextAreaElement): void; // the keyboard on the screen
  paint(g: CanvasRenderingContext2D, what: PadSign, size: number): void; // the sign, at 0, 0
  ask(tell: ((button: number) => void) | null): void; // the next button that goes down
  now: { axes: ArrayLike<number>; values: ArrayLike<number> }; // this frame's, always the same object
  rest: ArrayLike<number>; // where both sticks lie when nobody touches them, already taken off `now`
  play(to: PadGame, dt: number): void; // as in a match, on the page where it is tried out
  here(): boolean;
  backs(): boolean; // what is on the back comes through: not everywhere
};

export const padNow = {
  on: false, // it was the last thing touched
  rev: 1, // changes with everything a sign depends on
  family: 'xbox' as PadFamily,
  model: '' as PadModel,
  kind: null as PadKind | null, // whose setup counts; null until one was touched
  playing: false, // somebody plays, with the mouse caught or with a pad
  hands: null as PadHands | null,
  tools: null as PadTools | null, // for the Controller tab, once a pad showed up
  sign: null as ((what: PadSign) => string) | null, // its <svg>; '' when no button does it
  shown: {} as Record<string, number>, // keys that signs on the screen stand for right now
  keys: {} as Record<string, string>, // something you do: the key its button is, while a sign says so
  gone: null as (() => void) | null, // it was unplugged while somebody played with it
  again: null as (() => void) | null, // it is back, and wants to go on
  save: null as ((pad: unknown) => void) | null, // into the settings
  saved: undefined as unknown, // Settings.pad as it was kept; settings.ts makes sense of it
};

const heard = new Set<() => void>();
export const onPad = (fn: () => void): (() => void) => {
  heard.add(fn);
  return () => void heard.delete(fn);
};
export const tellPad = (): void => {
  padNow.rev++;
  for (const fn of [...heard]) fn();
};
// Nothing on the screen can be clicked: somebody plays, or holds the mouse for it.
export const isCaught = (): boolean => padNow.playing || !!document.pointerLockElement;
