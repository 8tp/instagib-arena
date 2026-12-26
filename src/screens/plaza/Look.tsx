// What the pointer or the focus is on, large: between the two of them, so it is always
// in the same place. Also where something that was just taken out is said out loud.
import { useEffect, useState, type CSSProperties } from 'react';
import type { ItemInstanceWire } from '../../game/items/types';
import { Coins, Sym } from '../../kit';
import { LIP, TIER_WORD } from '../locker-data';
import { factsOf, type Facts } from './facts';
import { Crossed, Heap, ThingPic, type Who } from './Stand';
import { goodOf, type Good } from './things';

const ASK = 90; // ms on it, before the server is asked

function useFacts(uid: string): Facts | null {
  const [got, set] = useState<{ uid: string; f: Facts } | null>(null);
  useEffect(() => {
    let on = true;
    const t = window.setTimeout(() => void factsOf(uid).then((f) => { if (on && f) set({ uid, f }); }), ASK);
    return () => { on = false; window.clearTimeout(t); };
  }, [uid]);
  return got?.uid === uid ? got.f : null;
}

export function Look({ of: { uid, t, mint, glow }, who }: { of: Good; who: Who }) {
  const facts = useFacts(uid);
  const lip = LIP[t.tier] ?? 'var(--k-paper-lip)';
  return (
    <div className='pz-look' style={{ '--lip': lip, '--q': glow ?? lip } as CSSProperties} role='status'>
      <span className='pz-big'><ThingPic key={uid} t={t} {...who} /></span>
      <div>
        <b>{t.name}</b>
        <span className='pz-tier'>{TIER_WORD[t.tier]}{t.note && <em>{t.note}</em>}</span>
        <span className='pz-facts'>
          <span>#{mint}</span>
          {facts && <span aria-label={`Traded ${facts.trades} times`}><Sym name='trades' />{facts.trades}</span>}
          {facts?.last != null && <span aria-label={`Last sold for ${facts.last}`}><Sym name='tag' /><Coins value={facts.last} /></span>}
        </span>
      </div>
    </div>
  );
}

// They took something back just now: a thing, some of the coins, or both.
export function Out({ item, coins, who }: { item?: ItemInstanceWire; coins?: [was: number, now: number]; who: Who }) {
  const good = item && goodOf(item);
  return (
    <div className='pz-look is-back' role='alert'>
      <span className='pz-big'>{good ? <ThingPic key={good.uid} t={good.t} {...who} /> : <Heap coins={coins?.[0] ?? 0} />}<Crossed /></span>
      <div>
        {good && <b>{good.t.name}</b>}
        {coins && <b className='pz-fall'><s>{coins[0].toLocaleString('en-US')}</s><Sym name='next' /><Coins value={coins[1]} /></b>}
        <span className='pz-tier'>{good ? 'Taken out' : 'Fewer coins'}</span>
      </div>
    </div>
  );
}
