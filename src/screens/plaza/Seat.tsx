// At the machines: which one is before you, and the way up again. The mouse is caught until
// you sit. (The machine's own window goes over it: hudState.hub.seat says which.)
import { useEffect } from 'react';
import { toast } from '../../deck-core';
import { gameName } from '../../game/casino/names';
import { hubCorner } from '../../game/hub/corner';
import type { HubHud } from '../../game/types';
import { Cap, kitSfx } from '../../kit';
import { plazaSpots } from './spots';
import { sitNo, wonBig } from './words';
import './meet.css';

const spot = (el: HTMLDivElement | null) => {
  plazaSpots.seat = el;
  return () => { plazaSpots.seat = null; };
};

export function Seat({ window: open, seat, before, playing, askKey }: { window: boolean; seat: HubHud['seat']; before: HubHud['before']; playing: boolean; askKey: string }) {
  const [sits, n] = [seat !== null, before?.n];
  useEffect(() => hubCorner.on((e) => {
    if (e.kind === 'no') toast(sitNo(e.no), { sound: 'uiError' });
    if (e.kind === 'win' && !e.yours && e.win.what === 'jackpot') toast(wonBig(e.win));
  }), []);
  useEffect(() => {
    if (!sits && (!playing || n === undefined)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.defaultPrevented || !(e.code === askKey || (sits && e.key === 'Escape')) || (e.target instanceof HTMLElement && e.target.matches('input, textarea'))) return;
      if (sits) {
        kitSfx.back();
        hubCorner.stand();
      } else {
        kitSfx.press();
        hubCorner.sit(n!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sits, n, playing, askKey]);

  const key = <Cap pad={sits ? 'no' : 'inspect'} code={askKey}>{askKey.replace(/^Key/, '')}</Cap>;
  if (sits && open) return null; // its window has a way out of its own
  if (sits) return <p className='k pm-do pm-up'><span>{key}<b>Get up</b></span></p>;
  if (!before || !playing) return null;
  return <div className='pm-spot is-seat' ref={spot}><p className='k pm-do' key={before.n}><span>{key}<b>{gameName(before.game)}</b></span></p></div>;
}
