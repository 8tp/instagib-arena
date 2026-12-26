// The last page: both halves on paper, in pictures and plain words. Nothing on it can be
// changed; Confirm has to be held, and it counts for this very offer.
import type { HubTradeState, HubWarning } from '../../game/hub/protocol';
import { HUB_TRADE } from '../../game/hub/protocol';
import type { ItemInstanceWire } from '../../game/items/types';
import { Coins, Slab, Sym } from '../../kit';
import { FEW } from './Counter';
import { Hold } from './Hold';
import { Heap, Stand, ThingPic, Title, type Who } from './Stand';
import { goodOf, lesser, worst } from './things';

function Sheet({ title, of, items, coins, sure, who, bad, better, was }: { was?: number; title: string; of: Who; items: readonly ItemInstanceWire[]; coins: number; sure: boolean; who: Who; bad?: boolean; better?: ReadonlyMap<string, ItemInstanceWire> }) {
  return (
    <section className={`pz-sheet ${bad ? 'is-bad' : ''} ${items.length > FEW ? 'is-many' : ''}`} aria-label={title}>
      <div>
        <Title of={of}>{title}{sure && <Sym name='check' />}</Title>
        {coins > 0 && <><Heap coins={coins} /><Coins value={coins} /></>}
        {was && <s>{was.toLocaleString('en-US')}</s>}
      </div>
      {items.map((i) => { const old = better?.get(i.uid); return <Stand key={i.uid} good={goodOf(i)} who={who} was={old && goodOf(old)} tone='paper' />; })}
      {!items.length && !coins && <p>Nothing</p>}
    </section>
  );
}

function Warn({ w, trade, who }: { w: HubWarning; trade: HubTradeState; who: Who }) {
  const [was, now] = w.kind === 'swapped' ? [lesser(trade).get(w.uid), trade.they.items.find((i) => i.uid === w.uid)].map((i) => i && goodOf(i)) : [];
  return (
    <div className='pz-warn' role='alert'>
      {w.kind === 'nothing' && <b>You get nothing for it</b>}
      {w.kind === 'much_more' && <><b>Worth far less</b><span><Coins value={w.give} /><Sym name='next' /><Coins value={w.get} /></span></>}
      {w.kind === 'coins_down' && <><b>Fewer coins</b><span><s>{w.was.toLocaleString('en-US')}</s><Sym name='next' /><Coins value={w.now} /></span></>}
      {w.kind === 'swapped' && (
        <>
          <b>Not the same</b>
          {was && now && <span className='pz-swap'><i><ThingPic t={was.t} {...who} />{was.t.note ?? 'Plain'}</i><Sym name='next' /><i><ThingPic t={now.t} {...who} />{now.t.note ?? 'Plain'}</i></span>}
        </>
      )}
    </div>
  );
}

export const Warns = ({ all, trade, who }: { all: readonly HubWarning[]; trade: HubTradeState; who: Who }) => (
  <div className='pz-warns'>{all.map((w) => <Warn key={w.kind} w={w} trade={trade} who={who} />)}</div>
);

export function Sure({ trade, who, them, onBack, onSure }: { trade: HubTradeState; who: Who; them: Who; onBack: () => void; onSure: (no: number) => void }) {
  const { you, they, warn } = trade;
  const bad = worst(warn);
  return (
    <>
      <div className='pz-sheets'>
        <Sheet title='You give' of={who} items={you.items} coins={you.coins} sure={you.confirmed} who={who} />
        <Sym name='trades' className='pz-arrows' />
        <Sheet title='You get' of={them} items={they.items} coins={they.coins} was={they.coinsTop} sure={they.confirmed} who={who} bad={bad.length > 0} better={lesser(trade)} />
      </div>
      {bad.length > 0 && <Warns all={bad} trade={trade} who={who} />}
      <footer className='pz-last'>
        <Slab sym='undo' sound='back' onClick={onBack}>Back</Slab>
        <Hold key={trade.no} ms={HUB_TRADE.holdMs} tone={bad.length ? 'red' : 'yellow'} done={you.confirmed} onDone={() => onSure(trade.no)}>
          {you.confirmed ? <><Sym name='check' />Waiting for {trade.with.name}</> : bad.length ? 'Hold to trade anyway' : 'Hold to trade'}
        </Hold>
      </footer>
    </>
  );
}
