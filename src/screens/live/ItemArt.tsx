// The picture of anything that can be owned: in 3D where it is a thing, and
// otherwise as what it is (a card, a badge, a name in its font).
import { NAME_COLORS } from '../../game/cosmetics';
import { DEFAULT_LOADOUT } from '../../game/items/catalog';
import type { ItemSlot, Look } from '../../game/items/types';
import { Glyph, Medal } from '../../ui/card/medal';
import { PlayerCard } from '../../ui/player-card';
import { PlayerName } from '../../ui/PlayerName';
import { usePicture } from '../pictures';
import './item-art.css';

const FLAT: ReadonlySet<string> = new Set(['card', 'cardBorder', 'cardFx', 'emblem', 'pin', 'nameFont', 'nameColor', 'title', 'announcer']);
export const isFlat = (slot: string): boolean => FLAT.has(slot);

// `live`: as it moves on a player card. A wall of them holds still.
export function Sheet({ part, id, live = false }: { part: string; id: string; live?: boolean }) {
  if (part === 'emblem') return <Glyph id={id.replace('emblem.', '')} />;
  if (part === 'pin') return <Medal feat={id} />;
  const wear = part === 'card' ? { style: id } : { style: DEFAULT_LOADOUT.card, [part === 'cardBorder' ? 'border' : 'fx']: id };
  return <PlayerCard card={{ name: '', level: 0, stats: [], ...wear }} size='picture' reduced={!live && part !== 'cardFx'} />;
}

export function FlatArt({ slot, id, name, you, live }: { slot: string; id: string; name: string; you: string; live?: boolean }) {
  if (slot === 'nameFont') return <b className='x-word k-x'><PlayerName name={you} font={id} base='kit' weight={800} /></b>;
  if (slot === 'nameColor') return <b className='x-word k-x' style={{ color: NAME_COLORS.find((c) => c.id === id)?.color }}>{you}</b>;
  if (slot === 'title' || slot === 'announcer') return <b className='x-word k-x'>{name}</b>;
  return <span className={`x-sheet ${slot === 'emblem' || slot === 'pin' ? 'is-badge' : ''}`}><Sheet part={slot} id={id} live={live} /></span>;
}

// Fills what it is in; `color` is the robot's.
export function ItemArt({ slot, look, name, you, color }: { slot: ItemSlot; look: Look; name: string; you: string; color: string }) {
  const flat = isFlat(slot);
  const pic = usePicture(flat ? null : { kind: 'item', slot, look, color });
  if (flat) return <FlatArt slot={slot} id={look.d} name={name} you={you} />;
  return pic && <img className='x-pic' src={pic.src} alt='' draggable={false} style={{ height: `${Math.max(0.7, pic.h) * 100}%` }} />;
}
