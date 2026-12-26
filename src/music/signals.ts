// What the music has to know about the page. The player (player.ts) is a download
// of its own that comes after everything a match needs; until it is here, and with
// music off, this only remembers. It is never told anything about other players.
import { useEffect } from 'react';
import { whenQuiet } from '../downloads';
import { NO_CLIPS } from '../game/sfx/files';
import type { Verdict } from './verdict';

export type MusicMode = 'all' | 'menu' | 'off';
export type MusicNow = {
  mode: MusicMode;
  volume: number; // with the master volume in it
  tunes: number; // the same for the win and lose tunes, which are effects; 0 = switched off
  shuffle: boolean;
  key: string; // the next song; '' = none
  place: 'menu' | 'match' | 'end' | 'after' | null; // end: the replays. after: the results. null: a match is loading
  map: string;
  quiet: number; // 1, or how much is left of it under something that has to be heard
  asks: boolean; // a metered line: it only starts when somebody presses play
};
type Here = typeof import('./here');

const now: MusicNow = { mode: 'off', volume: 0, tunes: 0, shuffle: true, key: '', place: null, map: '', quiet: 1, asks: false };
let here: Here | null = null;
let may = false; // the sounds and voices are in
let asked = false;
const listeners = new Set<() => void>();

export const musicNow = (): Readonly<MusicNow> => now;
export const musicHere = (): Here | null => here;
/** Anything above changed. */
export function onMusic(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function setMusic(patch: Partial<MusicNow>) {
  Object.assign(now, patch);
  if (may && !asked && now.mode !== 'off' && !NO_CLIPS) {
    asked = true;
    void whenQuiet(() => import('./here')).then((m) => {
      here = m;
      for (const l of listeners) l();
    }, () => { asked = false; });
  }
  for (const l of listeners) l();
}

/** The effects and the announcer are downloaded: now it is the music's turn. */
export function musicMayCome(asks = false) {
  may = true;
  setMusic({ asks });
}

const hushes = new Set<number[]>();
/** Turns the music down to this much of itself until the result is called. */
export function quietMusic(to: number): () => void {
  const mine = [to];
  hushes.add(mine);
  const settle = () => setMusic({ quiet: Math.min(1, ...[...hushes].flat()) });
  settle();
  return () => { if (hushes.delete(mine)) settle(); };
}
/** Under a line of the announcer. */
export function duckMusic(seconds: number) {
  setTimeout(quietMusic(0.5), seconds * 1000);
}

/** The tune for a result. False: there is none to be had, so the short sting has to do. */
export const playTune = (v: Verdict | null): boolean => !!v && !!here?.tunes.play(v);

/** Where the match is, for as long as the component is there. `phase`: of the play of the game, which a tune may still be playing under ('own': an intro with music of its own). */
export function useMusicPlace(place: MusicNow['place'], map: string, phase?: string) {
  const under = phase === 'own' ? 0 : phase === 'intro' ? 0.25 : phase === 'potg' || phase === 'outro' ? 0.45 : 1;
  useEffect(() => setMusic({ place, map }), [place, map]);
  useEffect(() => () => setMusic({ place: null }), []);
  useEffect(() => (under < 1 ? quietMusic(under) : undefined), [under]);
}
