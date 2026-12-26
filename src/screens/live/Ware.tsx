// Something to sell, buy, trade or collect, standing on its slab as in the
// Locker: plum, paper once it is chosen, its rarity on the lip.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { ItemSlot } from '../../game/items/types';
import { Slab, type SymbolName } from '../../kit';
import { plays } from '../film';
import { Art, useSeen } from '../locker-art';
import { LIP, TIER_WORD, type Thing } from '../locker-data';
import type { RobotLook } from '../look';
import { usePicture } from '../pictures';
import { FlatArt, isFlat } from './ItemArt';
import '../locker.css';
import './goods.css';

const STAND: Partial<Record<string, SymbolName>> = { hat: 'hat', face: 'face', back: 'wings', finish: 'gun', beam: 'beam', finisher: 'finisher', spawn: 'spawn', emote: 'taunt', intro: 'intro', parting: 'parting', car: 'car' };

export function Ware({ t, you, name, on, line, say, play, onPick, children }: {
  t: Thing;
  you: RobotLook;
  name: string; // the player's, for a name in its font
  on?: boolean;
  line?: ReactNode; // under the name: a price
  say?: string; // the line, read out
  play?: boolean; // picking it shows what it does, when that is a film
  onPick?: () => void;
  children?: ReactNode; // while it is chosen
}) {
  const [el, seen] = useSeen();
  const flat = isFlat(t.part);
  const lip = LIP[t.tier];
  return (
    <div ref={el} className={`l-item is-${flat ? 'sheet' : 'stand'} ${on ? 'is-open' : ''}`}>
      {flat ? <span className='l-art'>{seen && <FlatArt slot={t.part} id={t.id} name={t.name} you={name} />}</span> : <Art t={t} shape='stand' you={you} seen={seen} stand={STAND[t.part] ?? 'crate'} play={play && plays(t)} />}
      <div className={`l-slab k-${on ? 'paper' : 'plum'}`} style={(lip ? { '--l': lip } : {}) as CSSProperties}>
        {onPick && <button type='button' className='l-hit' aria-pressed={!!on} aria-label={[t.name, t.note, TIER_WORD[t.tier], say].filter(Boolean).join(', ')} onClick={onPick} />}
        <span className='l-line'><span className='l-name'>{t.name}</span></span>
        {t.note && <span className='l-note'><span>{t.note}</span></span>}
        {line}
        {on && children}
      </div>
    </div>
  );
}

// The same without a slab, for a list: a small picture, and its name on a line
// in the color of its rarity.
export function Bit({ t, you, name }: { t: Thing; you: RobotLook; name: string }) {
  const flat = isFlat(t.part);
  const pic = usePicture(flat ? null : t.part === 'dye' ? { kind: 'bust', look: { ...you, items: { dye: { d: t.id } } } } : { kind: 'item', slot: t.part as ItemSlot, look: t.look ?? { d: t.id }, color: you.color });
  return (
    <span className='mk-bit' title={[TIER_WORD[t.tier], t.note].filter(Boolean).join(', ')}>
      <span>{flat ? <FlatArt slot={t.part} id={t.id} name={t.name} you={name} /> : pic && <img src={pic.src} alt='' draggable={false} />}</span>
      <b style={{ '--lip': LIP[t.tier] ?? 'transparent' } as CSSProperties}>{t.name}</b>
    </span>
  );
}

const SURE_MS = 3000;
// Does it at the second press: the first one asks, in words that say what will happen.
export function SureSlab({ ask, sure: words, onSure, children, ...p }: { ask: boolean; sure: string; onSure: () => void; children: ReactNode; tone?: 'yellow' | 'plum'; wide?: boolean; busy?: boolean; disabled?: boolean; className?: string; 'aria-label'?: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), SURE_MS);
    return () => window.clearTimeout(t);
  }, [sure]);
  return (
    <Slab small mid {...p} aria-label={sure ? undefined : p['aria-label']} onClick={() => {
      if (ask && !sure) return setSure(true);
      setSure(false);
      onSure();
    }}>{sure ? words : children}</Slab>
  );
}
