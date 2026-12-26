import { useEffect, useMemo, useRef, useState } from 'react';
import { CARD_STYLES } from '../../game/cosmetics';
import { slabColor } from '../look';
import { Locker } from '../Locker';
import type { LockerTab, Part, Thing } from '../locker-data';
import { StageView, type StageHandle } from '../StageView';
import { lockerData, WORN, type LockerState } from './locker-sample';
import { nameFace, useNameFaces } from './name-face';
import { YOU } from './sample';

const back = (id: string | undefined) => (CARD_STYLES.find((c) => c.id === id) ?? CARD_STYLES[0]).bg;

// ?uilab=locker&tab=hat&pick=hat.viking&still
export default function LockerLab() {
  const q = new URLSearchParams(window.location.search);
  const [s, set] = useState<LockerState>({ worn: WORN, bought: new Set(), gone: {}, coins: Number(q.get('coins') ?? 1240) });
  const [look, setLook] = useState(YOU);
  useNameFaces();
  const stage = useRef<StageHandle>(null);
  const data = useMemo(() => {
    const d = lockerData(s);
    const price = Number(new URLSearchParams(window.location.search).get('price')); // &price=12400: every price
    if (price) for (const sh of Object.values(d.shelves).flat()) for (const t of sh.things) if (t.price) t.price = price;
    return d;
  }, [s]);
  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(look.color));
    const pick = new URLSearchParams(window.location.search).get('pick');
    if (pick) document.querySelector<HTMLElement>(`.l-hit[aria-label^="${pick}"]`)?.click();
    // Once, for pictures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [seen, setSeen] = useState(false);
  const wear = (part: Part, id: string | undefined) => set((x) => ({ ...x, worn: { ...x.worn, [part]: id } }));
  const own = (t: Thing) => set((x) => ({ ...x, coins: x.coins - (t.price ?? 0), bought: new Set([...x.bought, t.key]) }));
  return (
    <>
      <StageView place='room' you={look} stand='.l-stand' live={!q.has('still')} low={q.has('still')} flat={q.has('flat')} turns ref={stage} />
      <Locker
        data={data}
        at={(q.get('tab') ?? 'hat') as LockerTab}
        onBack={() => window.location.assign('?uilab=home')}
        go={() => undefined}
        equip={(t) => wear(t.part, t.id)}
        takeOff={(t) => wear(t.part, undefined)}
        buy={(t) => {
          own(t);
          return true;
        }}
        sell={() => undefined}
        trade={() => undefined}
        salvage={(t) => set((x) => ({ ...x, coins: x.coins + (t.salvage ?? 0), gone: { ...x.gone, [t.key]: (x.gone[t.key] ?? 0) + 1 } }))}
        salvageSpares={() => set((x) => {
          const all = Object.values(data.shelves).flatMap((l) => l.flatMap((sh) => sh.things));
          const gone = { ...x.gone };
          for (const t of all) if ((t.copies ?? 1) > 1 && t.salvage !== undefined) gone[t.key] = (gone[t.key] ?? 0) + (t.copies ?? 1) - 1;
          return { ...x, coins: x.coins + (data.spares?.coins ?? 0), gone };
        })}
        seenAll={seen ? undefined : () => setSeen(true)}
        onTry={setLook}
        stage={stage}
        face={nameFace}
        card={(t) => <span className='lab-card' style={{ width: 'calc(340 * var(--u))', height: 'calc(148 * var(--u))', borderRadius: 5, background: back(t?.part === 'card' ? t.id : s.worn.card), padding: 16 }}>{data.name}</span>}
        sheet={(t) => <span style={{ width: '100%', height: '88%', borderRadius: 5, background: t.part === 'card' ? back(t.id) : back('card.steel') }} />}
      />
    </>
  );
}
