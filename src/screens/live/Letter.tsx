// A letter from us: its line in the list, and what you see when it is open (Mail, and
// the preview on /admin). Its text is shown as text, whatever is in it.
import { NAME_COLORS, titleById } from '../../game/cosmetics';
import type { InboxMessageWire, ItemInstanceWire } from '../../game/items/types';
import { LETTER_PICS } from '../../game/letters';
import { bundleIsEmpty, claimable, isExpired, specPreview } from '../../inbox/reward';
import { bigWord, Coins, Slab, Sym } from '../../kit';
import { Plate } from '../../ui/player-plate';
import { lookColor, type RobotLook } from '../look';
import { ago, longDay } from '../words';
import { thingOf } from './shelves';
import { Bit } from './Ware';
import './goods.css';
import './mail.css';

// Who reads it: what is in it is shown on them.
export type Reader = { name: string; level: number; you: RobotLook };

// A title as everybody will see it: under your name, on the plate the matches use.
function TitlePlate({ id, name, level, you }: Reader & { id: string }) {
  const { text, source } = titleById(id);
  const { nameFont, nameColor, emblem } = you.items;
  return (
    <span className='ml-plate'>
      <Plate star={{ id: '', name, bot: false, kills: 0, color: lookColor(you), nameColor: NAME_COLORS.find((c) => c.id === nameColor?.d)?.color, card: { name, level, style: '', stats: [], font: nameFont?.d, emblem: emblem?.d, title: text } }} />
      {source.type === 'once' && <small>Only for players from before 2.0</small>}
    </span>
  );
}

export function Got({ items, coins = 0, cases = 0, ...who }: Reader & { items: readonly ItemInstanceWire[]; coins?: number; cases?: number }) {
  return (
    <div className='mk-bits k-x'>
      {items.map((i, n) => (i.def.startsWith('title.') ? <TitlePlate key={`${i.uid}${n}`} id={i.def} {...who} /> : <Bit key={`${i.uid}${n}`} t={thingOf(i)} you={who.you} name={who.name} />))}
      {cases > 0 && <span className='mk-many' role='img' aria-label={`${cases} free ${cases === 1 ? 'case' : 'cases'}`}><img src='/ui/crate.webp' alt='' draggable={false} />{cases > 1 && `x${cases}`}</span>}
      {coins > 0 && <Coins value={coins} gain />}
    </div>
  );
}

// Its picture: ours from the list, or what is in it.
function Pic({ m }: { m: InboxMessageWire }) {
  const own = m.pic && LETTER_PICS[m.pic]?.[1];
  const src = own || (m.reward?.items?.length ? '' : m.reward?.rolls ? '/ui/crate.webp' : m.reward?.credits ? '/ui/coin.svg' : '');
  return (
    <span className={`ml-pic ${src && !src.startsWith('/ui/') ? '' : 'is-thing'}`} aria-hidden='true'>
      {src ? <img src={src} alt='' draggable={false} /> : <Sym name={bundleIsEmpty(m.reward) ? 'mail' : 'gift'} />}
    </span>
  );
}

// `waits`: nobody has read it, or something in it is still to be had.
export function LetterLine({ m, now, onOpen }: { m: InboxMessageWire; now: number; onOpen?: () => void }) {
  const has = claimable(m, now);
  const waits = has || !m.readAt;
  const when = ago(now - m.createdAt);
  return (
    <li>
      <Slab wide tone={waits ? 'paper' : 'plum'} className='ml-line' data-letter={m.id} onClick={onOpen} aria-label={[m.title, when, has ? 'something to collect' : '', m.readAt ? '' : 'new'].filter(Boolean).join(', ')}
        count={m.claimedAt ? <Sym name='check' /> : has ? <Sym name='gift' /> : undefined}>
        <Pic m={m} />
        <span className='ml-title'>{m.title}</span>
        <small>{when}</small>
        {!m.readAt && <i className='k-dot' />}
      </Slab>
    </li>
  );
}

export const letterTitle = (m: InboxMessageWire) => <><Pic m={m} /><span className={bigWord(m.title)}>{m.title}</span></>;

export function LetterInside({ m, now, ...who }: Reader & { m: InboxMessageWire; now: number }) {
  const some = !bundleIsEmpty(m.reward);
  const note = !some ? '' : m.claimedAt ? 'Collected' : isExpired(m, now) ? 'Ran out' : m.expiresAt ? `Until ${longDay(m.expiresAt)}` : '';
  return (
    <>
      {m.body && <p className='ml-text k-x'>{m.body}</p>}
      {some && (
        <div className={`ml-in ${claimable(m, now) ? '' : 'is-past'}`}>
          <Got items={m.reward.items?.map((s, n) => specPreview(s, `${m.id}-${n}`)) ?? []} coins={m.reward.credits} cases={m.reward.rolls} {...who} />
          {note && <small className='k-x'>{m.claimedAt > 0 && <Sym name='check' />}{note}</small>}
        </div>
      )}
    </>
  );
}
