// The found screen's keys and its sound. Enter is Ready, the digits strike a map: none of
// them is bound to anything in the game by default, and they work with the mouse caught.
import { useEffect, useSyncExternalStore } from 'react';
import { playCall } from './game/audio';
import type { DuelNow } from './game/friend-duel';
import { askMouse, keepMouse, letMouseGo } from './game/kept-mouse';
import { LobbyClient } from './game/net';
import { isCaught } from './pad/now';
import { rankedLine, type RankedFound, type RankedNow, type RankedTo } from './game/ranked-line';

export const useRanked = (): RankedNow => useSyncExternalStore(rankedLine.subscribe, rankedLine.get, rankedLine.get);
// A friend's question; `rankedLine.duel` asks and answers.
export const useFriendDuel = (): DuelNow => useSyncExternalStore(rankedLine.duel.subscribe, rankedLine.duel.get, rankedLine.duel.get);

// Ready, from the click or the key itself: only then a browser listens (kept-mouse.ts).
export function pressReady(): void {
  askMouse();
  rankedLine.ready();
}

// Into the ranked match from another one, from training or from watching. Playing
// offline there is no connection to be asked on, so one stands by while you search.
export function useRankedCalls(offline: boolean, url: string, go: (to: RankedTo) => void): void {
  useEffect(() => {
    rankedLine.go = go;
    return () => { rankedLine.go = null; };
  }, [go]);
  const searching = !!useRanked().searching;
  useEffect(() => {
    if (!offline || !searching || !rankedLine.asks) return;
    const line = new LobbyClient(url, 'Player', rankedLine, true);
    line.connect();
    return () => line.dispose();
  }, [offline, searching, url]);
}

type Key = Pick<KeyboardEvent, 'code' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey'> & { target: unknown };
// What a key means while the question is up. The match's chat keeps the mouse caught, so
// a text field has its keys either way; a button has Enter only when you can click it.
export function rankedKey(e: Key, found: RankedFound | null, caught: boolean): 'ready' | { strike: string } | null {
  if (!found || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  const inside = (what: string) => !!(e.target as Element | null)?.closest?.(what);
  if (inside('input, textarea, select, [contenteditable]')) return null;
  if (e.code === 'Enter' || e.code === 'NumpadEnter') return found.you || (!caught && inside('button, a')) ? null : 'ready'; // answered: Enter is the chat's again
  const map = found.maps[Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0) - 1];
  return map ? { strike: map } : null;
}

export function watchRanked(): () => void {
  let last = '';
  let was = { up: false, going: false };
  const off = rankedLine.subscribe(() => {
    const { found, rematch, going } = rankedLine.now;
    const id = found?.id ?? '';
    if (id && id !== last) playCall('matchOn');
    last = id;
    // Both are ready: the mouse is wanted. A match that is still played keeps it until
    // the next one opens. The question is gone and nothing starts: it is let go.
    const up = !!found || (!!rematch && !rematch.off);
    if (going && !was.going && !isCaught()) void keepMouse();
    if (was.up && !up && !was.going) letMouseGo();
    was = { up, going: !!going };
  });
  let asked = 0;
  const offDuel = rankedLine.duel.subscribe(() => { // a friend asks for a duel
    const n = rankedLine.duel.now.asked.length;
    if (n > asked) playCall('matchOn');
    asked = n;
  });
  const onKey = (e: KeyboardEvent) => {
    const { found, going } = rankedLine.now;
    const does = rankedKey(e, going ? null : found, isCaught());
    if (!does) return;
    if (does === 'ready') pressReady();
    else rankedLine.strike(does.strike);
    e.preventDefault();
    e.stopImmediatePropagation(); // whatever else they bound it to waits
  };
  window.addEventListener('keydown', onKey, true);
  return () => {
    off();
    offDuel();
    window.removeEventListener('keydown', onKey, true);
  };
}
