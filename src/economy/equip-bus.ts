// Equipping from a place that doesn't own the Settings object (the results
// screen, the card editor): the server's reply is announced here and the app
// folds it into Settings, which is what the game and the socket read.
import type { Settings } from '../app-types';
import { DEFAULT_LOADOUT, itemDef } from '../game/items/catalog';
import type { ItemInstanceWire, ItemSlot } from '../game/items/types';
import { econ, type EquipResp } from './api';

const EVENT = 'ig:equipped';
type Detail = EquipResp & { finish?: ItemInstanceWire | null };
// Without an account there is nothing to save to: the robot and the color of
// somebody signed out are kept in this browser's settings and sent along when
// they join a match.
type Local = { local: { slot: ItemSlot; id: string } };

export async function equipNow(slot: ItemSlot, token: string | null, item?: ItemInstanceWire, refused?: (why: { status: number; reason?: string }) => void): Promise<EquipResp | null> {
  const r = await econ.equip(slot, token);
  if (!r.ok) {
    const def = itemDef(token?.replace(/^def:/, '') ?? DEFAULT_LOADOUT[slot]);
    if (r.reason !== 'guest' || (slot !== 'body' && slot !== 'dye') || !def?.default) {
      refused?.(r);
      return null;
    }
    const equipped = { [slot]: `def:${def.id}` };
    window.dispatchEvent(new CustomEvent<Local>(EVENT, { detail: { local: { slot, id: def.id } } }));
    return { equipped, looks: { [slot]: { d: def.id } } };
  }
  const d: Detail = { equipped: r.equipped, looks: r.looks };
  if (slot === 'finish') d.finish = item ?? null;
  window.dispatchEvent(new CustomEvent<Detail>(EVENT, { detail: d }));
  return r;
}

export function onEquipped(apply: (patch: (s: Settings) => Partial<Settings>) => void): () => void {
  const on = (e: Event) => {
    const d = (e as CustomEvent<Detail | Local>).detail;
    if ('local' in d) {
      const { slot, id } = d.local;
      apply((s) => ({ looks: { ...s.looks, [slot]: id === DEFAULT_LOADOUT[slot] ? undefined : { d: id } }, equippedUids: { ...s.equippedUids, [slot]: `def:${id}` } }));
    } else apply(() => ({ looks: d.looks, equippedUids: d.equipped, ...(d.finish !== undefined ? { finishItem: d.finish } : {}) }));
  };
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
}
