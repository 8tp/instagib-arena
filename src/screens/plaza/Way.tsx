// The chip that leads to somebody you picked from the list: their head, the way, how far.
import { useEffect, useSyncExternalStore, type CSSProperties } from 'react';
import { guide } from '../../game/hub/guide';
import type { HubTalk } from '../../game/hub/talk';
import { Head } from '../../kit';
import { lookColor, slabColor } from '../look';
import { usePicture } from '../pictures';
import { lookOf } from '../results/from-match';
import '../match/hill.css';

const hold = (el: HTMLElement | null) => { guide.el = el; };

function Chip({ name, look }: { name: string; look: ReturnType<typeof lookOf> }) {
  const pic = usePicture({ kind: 'head', look });
  const color = slabColor(lookColor(look));
  return (
    <div ref={hold} className='o-way pm-way' data-on='0' role='status' aria-label={`The way to ${name}`} style={{ '--a': color, '--b': color } as CSSProperties}>
      <span className='pz-whose'>{pic ? <img src={pic.src} alt='' draggable={false} style={{ height: `${pic.h * 100}%` }} /> : <Head color={color} />}</span>
      <svg viewBox='0 0 24 24'><path d='M12 1.500 21 21l-9-5.200L3 21z' /></svg>
      <b />
      <i />
      <small className='k-x'>{name}</small>
    </div>
  );
}

export function Way({ talk }: { talk: HubTalk }) {
  const id = useSyncExternalStore(guide.watch, guide.get);
  const { people, asked } = useSyncExternalStore(talk.watch, talk.get);
  const p = id === null ? undefined : people.get(id);
  const over = id !== null && (!p || asked.some((a) => a.to === id)); // they left, or have been asked
  useEffect(() => { if (over) guide.to(null); }, [over]);
  return p && !over ? <Chip name={p.name} look={lookOf(p.name, p.looks)} /> : null;
}
