// "New on the Top Shelf": what this match has earned them the right to buy.
import { useEffect } from 'react';
import { audio } from '../../game/audio';
import { itemDef } from '../../game/items/catalog';
import { Sym } from '../../kit';

export function ShelfNews({ ids, under }: { ids: readonly string[]; under: boolean }) {
  useEffect(() => { if (!under) audio.ui('achievement'); }, [under]); // with achievements, theirs is enough
  const name = itemDef(ids[0])?.name ?? '';
  return (
    <div className={`r-feats r-shelf k-x ${under ? 'is-under' : ''}`} role='status'>
      <span className='r-feat'>
        <Sym name='crown' />
        <span><b>{ids.length > 1 ? `${name} +${ids.length - 1}` : name}</b><small>New on the Top Shelf</small></span>
      </span>
    </div>
  );
}
