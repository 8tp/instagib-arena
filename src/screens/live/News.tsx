// What's new: the last big update as pictures, everything else as a line that
// opens. All of it comes from src/game/whats-new.ts.
import { useState } from 'react';
import { newsPage, type NewsEntry } from '../../game/whats-new';
import { Slab } from '../../kit';
import { hallOpen } from '../../live';
import { longDay } from '../words';
import './mail.css';

const dayOf = (v: NewsEntry) => longDay(new Date(`${v.date}T12:00`).getTime());

// Opened at the bottom of the page, its lines come into view.
const intoView = (el: HTMLElement | null) => el?.parentElement?.scrollIntoView({ block: 'nearest' });

function More({ title, count, lines }: { title: string; count?: string; lines: readonly string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <Slab small wide sym={open ? 'down' : 'next'} count={count} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{title}</Slab>
      {open && <ul ref={intoView}>{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
    </li>
  );
}

export function News() {
  const [{ now, since, before }] = useState(() => newsPage(hallOpen()));
  return (
    <div className='p-main nw' id='news'>
      <div className='mk-scroll p-scroll'>
        <h2 className='k-big k-x'>{now.title}<small>{now.id}</small></h2>
        <ul className='nw-tiles'>
          {now.tiles?.map((t) => (
            <li key={t.name}>
              <img src={t.pic.src} alt='' width={t.pic.width} height={t.pic.height} draggable={false} />
              <span className='k-x'><b>{t.name}</b>{t.line}</span>
            </li>
          ))}
        </ul>
        {now.also && <p className='nw-also k-x'>{now.also}</p>}
        <ul className='nw-more'>
          <More title='Also changed' lines={[...(now.changed ?? []), ...(now.fixed ?? [])]} />
          {[...since, ...before].map((v) => <More key={v.id} title={`${v.id}  ${v.title}`} count={dayOf(v)} lines={[...(v.added ?? []), ...(v.changed ?? []), ...(v.fixed ?? [])]} />)}
        </ul>
      </div>
    </div>
  );
}
