// What was earned with the last kill, in the replays or by the match itself:
// medals under the coins, one after the other, the rest as a number.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { achievementById } from '../../game/achievements';
import { audio } from '../../game/audio';
import { Medal } from '../../ui/card/medal';
import { FEAT_STEP, playFeats } from './play';

const SEEN = 0.8; // s a medal has to stand before it counts as seen

export function Feats({ ids, away, room, onSeen }: { ids: readonly string[]; away?: boolean; room: number; onSeen?: (ids: readonly string[]) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<readonly string[]>([]); // they stay, seen or not
  const fresh = ids.filter((id) => !list.includes(id));
  if (!away && fresh.length) setList([...list, ...fresh]);
  const shown = list.slice(0, room);
  const more = list.length - shown.length;

  const stood = useRef(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const medals = [...el.querySelectorAll<HTMLElement>('.r-feat')].slice(stood.current);
    stood.current += medals.length;
    const play = playFeats(medals, el.querySelector('.r-rest'), () => {
      audio.ui('achievement');
      audio.say('achievement');
    });
    return () => play.skip(); // more of them came: these stand now
  }, [list]);

  // Whoever goes before one was seen gets it in the menu.
  useEffect(() => {
    if (away || !onSeen) return;
    const last = Math.min(room, list.length);
    const all = list.map((id, i) => window.setTimeout(() => {
      if (!document.hidden) onSeen([id]);
    }, (Math.min(i, last) * FEAT_STEP + SEEN) * 1000));
    return () => all.forEach(window.clearTimeout);
  }, [list, away, room, onSeen]);

  if (!list.length) return null;
  return (
    <div ref={root} data-feats='' className={`r-feats k-x ${list.length > 1 ? 'is-some' : ''}`} role='status'>
      {shown.map((id) => {
        const a = achievementById(id)!;
        return (
          <span key={id} className='r-feat'>
            <Medal feat={a} />
            <span><b>{a.name}</b>{list.length === 1 && <small>{a.how}</small>}</span>
          </span>
        );
      })}
      {more > 0 && <span className='r-rest k-big'>+{more}</span>}
    </div>
  );
}
