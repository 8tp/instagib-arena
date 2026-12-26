// The Top Shelf: what has to be earned before it can be bought. Everything stands
// there in full, whoever looks; under it is what it wants, and how far one is.
import type { ReactNode } from 'react';
import { itemDef } from '../../game/items/catalog';
import { shelfThing, type ShelfResp, type ShelfThing } from '../../game/top-shelf';
import { Bar, Coins, Sym } from '../../kit';
import type { Thing } from '../locker-data';
import type { RobotLook } from '../look';
import { SureSlab, Ware } from './Ware';
import './top-shelf.css';

export type ShelfRow = ShelfThing & {
  have: number; // of `goal`
  own?: boolean;
  fresh?: boolean; // earned since the last visit
};

const nf = new Intl.NumberFormat('en-US');
export const earned = (r: ShelfRow): boolean => r.have >= r.goal;
// "0 of 1", "You are level 31", "34 of 60 min".
export function howFar(r: ShelfRow): string {
  if (r.stat === 'level' || r.stat === 'levelOrMaster') return `You are level ${r.have}`;
  if (r.stat === 'rankedTier') return r.have ? `You are ${['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster'][r.have - 1]}` : 'Not ranked yet';
  if (r.stat === 'hillSeconds') return `${Math.floor(r.have / 60)} of ${r.goal / 60} min`;
  return `${nf.format(r.have)} of ${nf.format(r.goal)}`;
}

export function shelfItem(r: ShelfRow): Thing {
  const d = itemDef(r.id);
  return { key: r.id, part: (d?.slot ?? 'hat') as Thing['part'], id: r.id, name: d?.name ?? r.id, tier: d?.tier ?? 'legendary', own: !!r.own, on: false };
}

// The server's numbers with what stands on the shelf; what was new stays new (`old`).
export const shelfRows = (list: ShelfResp['list'], old: readonly ShelfRow[] = []): ShelfRow[] =>
  list.flatMap((r) => { const t = shelfThing(r.id); return t ? [{ ...t, ...r, fresh: r.fresh || old.some((o) => o.id === r.id && o.fresh) }] : []; });

// Just earned, then what can be bought, then the nearest; what one has stands last.
const rank = (r: ShelfRow) => (r.own ? 0 : earned(r) ? (r.fresh ? 3 : 2) : 1);
export const shelfOrder = (rows: readonly ShelfRow[]): ShelfRow[] => [...rows].sort((a, b) => rank(b) - rank(a) || b.have / b.goal - a.have / a.goal || a.price - b.price);

export function TopShelf({ rows, you, name, coins, picked, busy, onPick, onBuy, onPoor }: {
  rows: readonly ShelfRow[];
  you: RobotLook;
  name: string;
  coins: number;
  picked: string | null;
  busy?: boolean;
  onPick: (id: string) => void;
  onBuy: (r: ShelfRow) => void;
  onPoor: () => void;
}) {
  return (
    <div className='l-shelf ts-shelf'>
      {rows.map((r) => {
        const t = shelfItem(r);
        const on = picked === r.id;
        const open = earned(r);
        let line: ReactNode;
        if (r.own) line = <span className='l-note ts-own'><span>Yours</span><Sym name='check' /></span>;
        else if (open) line = (!on || !r.price) && <span className='l-note l-price'>{r.price ? <Coins value={r.price} /> : <span className='ts-free'>{r.how}</span>}{r.fresh && r.price > 0 && <b className='ts-new'>New</b>}</span>;
        else {
          line = (
            <span className='ts-want'>
              <span>{r.how}</span>
              <Bar at={r.have / r.goal} label={`${r.how}: ${howFar(r)}`} />
              {on && <span className='ts-far'><span>{howFar(r)}</span>{r.price > 0 && <Coins value={r.price} />}</span>}
            </span>
          );
        }
        return (
          <div key={r.id} className={`ts-ware ${t.part === 'finish' ? 'is-long' : ''} ${r.price ? '' : 'is-gift'} ${open || r.own ? '' : 'is-far'} ${r.fresh && !r.own ? 'is-new' : ''}`}>
            <Ware t={t} you={you} name={name} on={on} onPick={() => onPick(r.id)} line={line} say={r.own ? 'Yours' : open ? (r.price ? `${r.price} coins` : r.how) : `${r.how}, ${howFar(r)}`}>
              {open && !r.own && (
                <SureSlab wide tone={coins < r.price ? 'plum' : 'yellow'} busy={busy} ask={r.price > 0 && coins >= r.price} sure={`Buy for ${nf.format(r.price)}?`} aria-label={r.price ? `Buy for ${r.price} coins` : 'Take it'} onSure={() => (coins < r.price ? onPoor() : onBuy(r))}>
                  {r.price ? <><span className='l-buy'>Buy</span><Coins value={r.price} /></> : <span className='l-buy'>Take it</span>}
                </SureSlab>
              )}
            </Ware>
          </div>
        );
      })}
    </div>
  );
}
