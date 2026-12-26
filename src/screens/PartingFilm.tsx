// A Parting Shot in the menu, as somebody you killed sees it: over your own robot, with your name.
// Any press ends it.
import { useEffect, useRef } from 'react';
import { hearParting } from '../game/audio';
import { partingOf } from '../game/parting';
import { Hurt } from '../ui/replay-cards';
import { KILL_SCREEN_SEC } from '../ui/kill-screen';
import { lookColor } from './look';
import type { Stage } from './stage/stage';
import type { Film } from './StageView';

const AFTER_SEC = 0.5; // your robot, without it

export default function PartingFilm({ id, look, name, stage, low, onEnd }: Film & { stage: Stage; low: boolean; onEnd: () => void }) {
  const over = useRef(onEnd);
  useEffect(() => { over.current = onEnd; });
  const screen = partingOf({ parting: { d: id } });
  const bent = screen === 'swallowed' && !low && stage.live;
  useEffect(() => {
    const stop = hearParting(screen);
    if (bent) stage.swallow(true);
    const wait = window.setTimeout(() => over.current(), (KILL_SCREEN_SEC + AFTER_SEC) * 1000);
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
      if (bent) stage.swallow(false);
      window.clearTimeout(wait);
      for (const e of presses) window.removeEventListener(e, skip, { capture: true });
    };
  }, [screen, bent, stage]);
  return (
    <div className='k-film on'>
      <div className='k rc-over rc-killcam'>
        <Hurt by={name} font={look.items.nameFont?.d} color={lookColor(look)} screen={screen} calm={false} low={low} bent={bent} />
      </div>
    </div>
  );
}
