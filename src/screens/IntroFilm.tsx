// An intro in the menu, worn by your own robot: for its few seconds it has the window to
// itself, as in a match. Any press ends it. Nobody calls it out here.
import { useEffect, useRef, useState } from 'react';
import { menuFilm } from '../game/audio';
import type { IntroDef } from '../game/intros/types';
import { musicNow, quietMusic } from '../music/signals';
import { IntroName } from '../ui/IntroName';
import type { Film } from './StageView';
import type { Stage } from './stage/stage';

const RING_SEC = 0.5; // the last note, over what comes back
const HUSH_SEC = 0.1; // cut short

export default function IntroFilm({ id, look, name, stage, onEnd }: Film & { stage: Stage; onEnd: () => void }) {
  const [side, setSide] = useState<IntroDef['words'] | null>(null); // it is on
  const [named, setNamed] = useState(false);
  const over = useRef(onEnd);
  useEffect(() => { over.current = onEnd; });
  const what = useRef({ id, look });

  useEffect(() => {
    let louder = () => {};
    let on = false;
    const skip = (e: Event) => {
      e.stopImmediatePropagation();
      if (e.type === 'pointerdown' || (e as KeyboardEvent).repeat) return;
      e.preventDefault();
      over.current();
    };
    const sound = menuFilm();
    const stop = stage.film(what.current.id.replace('intro.', ''), what.current.look, {
      load: (def) => void sound?.load(def),
      begin: (def) => {
        on = true;
        setSide(def.words);
        sound?.play(def, musicNow().tunes > 0);
        louder = quietMusic(def.music ? 0 : 0.25);
        for (const e of ['keydown', 'click', 'pointerdown']) window.addEventListener(e, skip, { capture: true });
      },
      named: () => setNamed(true),
      end: () => {
        if (on) sound?.stop(RING_SEC);
        on = false;
        over.current();
      },
    });
    return () => {
      stop();
      louder();
      if (on) sound?.stop(HUSH_SEC);
      for (const e of ['keydown', 'click', 'pointerdown']) window.removeEventListener(e, skip, { capture: true });
    };
  }, [stage]);
  return <div className={`k-film ${side ? 'on' : ''}`}>{side && named && <IntroName name={name} side={side} />}</div>;
}
