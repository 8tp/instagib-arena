// The opening everybody has, in the menu: your card fills the window, and your robot stands in
// front of it. In a match the robot is the game's own (game/replay-stage.ts). Any press ends it.
import { useEffect, useRef, useState } from 'react';
import { hearTitle } from '../game/audio';
import { DEFAULT_LOADOUT } from '../game/items/catalog';
import { INTRO_SEC } from '../game/replay-program';
import type { CardPayload } from '../game/types';
import { TitlePicture } from '../ui/replay-cards';
import { lookColor } from './look';
import { usePicture } from './pictures';
import type { Film } from './StageView';

const LIFT_SEC = 0.2;

export default function PlainFilm({ look, name, onEnd }: Omit<Film, 'id'> & { onEnd: () => void }) {
  const over = useRef(onEnd);
  useEffect(() => { over.current = onEnd; });
  const [up, setUp] = useState(false);
  const robot = usePicture({ kind: 'robot', look, turn: -0.35, px: 1400 });
  const { items } = look;
  const card: CardPayload = { name, level: 1, stats: [], style: items.card?.d ?? DEFAULT_LOADOUT.card, border: items.cardBorder?.d, fx: items.cardFx?.d };
  const ready = robot !== null;
  useEffect(() => {
    if (!ready) return;
    const stop = hearTitle();
    const lift = window.setTimeout(() => setUp(true), (INTRO_SEC - LIFT_SEC) * 1000);
    const wait = window.setTimeout(() => over.current(), INTRO_SEC * 1000);
    const skip = (e: Event) => {
      e.stopImmediatePropagation();
      if (e.type === 'pointerdown' || (e as KeyboardEvent).repeat) return;
      e.preventDefault();
      over.current();
    };
    const presses = ['keydown', 'click', 'pointerdown'];
    for (const e of presses) window.addEventListener(e, skip, { capture: true });
    return () => {
      stop();
      window.clearTimeout(lift);
      window.clearTimeout(wait);
      for (const e of presses) window.removeEventListener(e, skip, { capture: true });
    };
  }, [ready]);
  if (!robot) return null;
  return (
    <div className='k-film on' data-plain data-up={up || undefined}>
      <TitlePicture card={card} color={lookColor(look)} state={up ? 'lift' : 'hold'} />
      <img className='pf-robot' src={robot.src} alt='' draggable={false} />
    </div>
  );
}
