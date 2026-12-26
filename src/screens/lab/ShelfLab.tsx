// ?uilab=shelf&pick=gun.repeater          the Top Shelf in the Market, made-up progress
// ?uilab=shelf&sheet=hat.beehive,...      each on all four robots
// ?uilab=shelf&bare=hat.beehive~gun.x&body=body.dart&tall=80&turn=...   one robot, large
import { useMemo, useState, type CSSProperties } from 'react';
import { BODY_IDS } from '../../game/character/robots/registry';
import { itemDef } from '../../game/items/catalog';
import type { Loadout } from '../../game/items/types';
import { TOP_SHELF } from '../../game/top-shelf';
import { Coins, Page, Tabs } from '../../kit';
import { tryOn } from '../locker-data';
import type { RobotLook } from '../look';
import { shelfItem, shelfOrder, TopShelf, type ShelfRow } from '../live/TopShelf';
import { usePicture } from '../pictures';
import { StageView } from '../StageView';
import { YOU } from './sample';
import '../side.css';
import '../live/goods.css';

const wearing = (ids: string, body?: string, color = YOU.color): RobotLook => {
  const items: Loadout = {};
  for (const id of ids.split('~')) { const d = itemDef(id); if (d) items[d.slot] = { d: id }; }
  return { color, body, items };
};
function One({ look, turn, w }: { look: RobotLook; turn: number; w: string }) {
  const pic = usePicture({ kind: 'robot', look, turn });
  return <span style={{ width: w, height: '100%', display: 'grid', placeItems: 'end center' }}>{pic && <img src={pic.src} alt='' style={{ maxWidth: '100%', height: `${pic.h * 100}%`, objectFit: 'contain' }} />}</span>;
}

const HAVE: Record<string, Partial<ShelfRow>> = {
  'hat.firstwave': { have: 1, fresh: true }, 'face.incognito': { have: 10, own: true }, 'back.windup': { have: 100, fresh: true }, 'hat.beehive': { have: 2052 }, 'dye.kintsugi': { have: 2 },
  'hat.laurels': { have: 2 }, 'gun.rosewindow': { have: 0 }, 'gun.shipinabottle': { have: 5 }, 'gun.repeater': { have: 7 }, 'gun.pencil': { have: 7 }, 'hat.colander': { have: 38 }, 'hat.nightcap': { have: 1 }, 'spawn.parcel': { have: 3 }, 'rail.stitch': { have: 6 },
  'car.pickup': { have: 7 }, 'car.muscle': { have: 7 }, 'car.sports': { have: 7 }, 'car.super': { have: 7 }, 'car.monster': { have: 4 },
};

export default function ShelfLab() {
  const q = new URLSearchParams(window.location.search);
  const [picked, setPicked] = useState<string | null>(q.get('pick'));
  const [own, setOwn] = useState<ReadonlySet<string>>(new Set((q.get('own') ?? '').split(',')));
  const [coins, setCoins] = useState(Number(q.get('coins') ?? 3480));
  const rows = useMemo(() => shelfOrder(TOP_SHELF.map((t): ShelfRow => ({ ...t, have: 0, ...HAVE[t.id], ...(own.has(t.id) ? { have: t.goal, own: true } : {}) }))), [own]);
  const at = rows.find((r) => r.id === picked);
  const bare = q.get('bare');
  const sheet = q.get('sheet');
  const you = bare !== null ? wearing(bare, q.get('body') ?? undefined, `#${q.get('color') ?? 'a4dd2b'}`) : tryOn(YOU, at ? shelfItem(at) : null);
  const still = q.has('still');
  if (sheet) {
    const turns = (q.get('turns') ?? '0,2.6').split(',').map(Number);
    const list = sheet.split(',');
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateRows: `repeat(${list.length}, 1fr)`, background: `#${q.get('bg') ?? '6b4a68'}` }}>
        <i style={{ position: 'absolute', opacity: 0, inset: 0 }}><StageView place='room' you={null} stand={null} live={false} /></i>
        {list.map((ids) => <div key={ids} style={{ display: 'flex', minHeight: 0 }}>{BODY_IDS.flatMap((b, i) => turns.map((t) => <One key={b + t} w={`${100 / (BODY_IDS.length * turns.length)}%`} turn={t} look={wearing(ids, b, ['#a4dd2b', '#27b8ff', '#ff6b4e', '#c976ff'][i])} />))}</div>)}
      </div>
    );
  }
  return (
    <>
      <StageView place={q.get('place') === 'street' ? 'street' : 'room'} you={you} stand='.mk-stand' live={!still} turns />
      {bare !== null ? <i className='mk-stand' style={{ left: `${q.get('x') ?? 50}%`, bottom: `${q.get('foot') ?? 8}%`, height: `${q.get('tall') ?? 80}%` } as CSSProperties} /> : (
        <Page title='Market' onBack={() => undefined} className='p-page mk-page' right={<span className='mk-coins k-x'><Coins value={coins} anchor='coins' /></span>}>
          <div className='p-tabs'>
            <Tabs side label='Market' value='shelf' onChange={() => undefined} tabs={[{ id: 'buy', label: 'Buy', sym: 'tag' }, { id: 'sell', label: 'Sell', sym: 'plus' }, { id: 'mine', label: 'On sale', sym: 'watch' }, { id: 'shelf', label: 'Top Shelf', sym: 'crown', count: rows.filter((r) => r.fresh && !r.own).length || undefined }]} />
          </div>
          <i className='mk-stand' />
          <div className='p-main'>
            <div className='mk-scroll p-scroll'>
              <TopShelf rows={rows} you={YOU} name='mossy' coins={coins} picked={picked} onPick={(id) => setPicked((p) => (p === id ? null : id))} onPoor={() => undefined}
                onBuy={(r) => { setOwn((o) => new Set([...o, r.id])); setCoins((c) => c - r.price); }} />
            </div>
          </div>
        </Page>
      )}
    </>
  );
}
