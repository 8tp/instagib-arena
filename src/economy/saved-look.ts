// What a player wears, fetched with who they are, so the menu, Play and the
// first match have it at once and not only after the Locker was open.
//
// The server remembers it for guests and accounts. Somebody signed out it can't
// remember: they keep a robot and a color in this browser, and are given one of
// the free colors, or theirs would come from "Guest 2" and change every match.
import type { Settings } from '../app-types';
import { FREE_COLORS } from '../game/free-colors';
import { DEFAULT_LOADOUT, itemDef } from '../game/items/catalog';
import type { ItemSlot } from '../game/items/types';
import type { Equipped, EquipResp, InventoryResp, Res } from './api';

export type Worn = Pick<Settings, 'looks' | 'equippedUids' | 'finishItem'>;
// `new`: an account made a moment ago. `unknown`: the server didn't answer.
export type Who = 'account' | 'new' | 'guest' | 'nobody' | 'unknown';
export type Ask = {
  inventory: () => Promise<Res<InventoryResp>>;
  equip: (slot: ItemSlot, token: string) => Promise<Res<EquipResp>>;
};

const KEPT = ['body', 'dye'] as const; // what is everybody's

export function wornFrom(r: Pick<InventoryResp, 'items'> & { equipped?: Equipped; looks?: Settings['looks'] }): Worn {
  const equippedUids = r.equipped ?? {};
  const gun = equippedUids.finish;
  return { looks: r.looks ?? {}, equippedUids, finishItem: (gun && !gun.startsWith('def:') && r.items.find((i) => i.uid === gun)) || null };
}

// Signed out: only what is free, and always a color.
export function wornByNobody(s: Worn, random: () => number = Math.random): Worn {
  const out: Required<Pick<Worn, 'looks' | 'equippedUids'>> = { looks: {}, equippedUids: {} };
  const put = (slot: ItemSlot, id: string) => {
    out.looks = { ...out.looks, [slot]: { d: id } };
    out.equippedUids = { ...out.equippedUids, [slot]: `def:${id}` };
  };
  for (const slot of KEPT) {
    const id = s.looks?.[slot]?.d;
    const def = id && id !== DEFAULT_LOADOUT[slot] ? itemDef(id) : null;
    if (def?.default && def.slot === slot) put(slot, def.id);
  }
  if (!out.looks?.dye) put('dye', FREE_COLORS[Math.floor(random() * FREE_COLORS.length)].id);
  return { ...out, finishItem: null };
}

// The change to make to what is worn now; null: leave it.
export async function wornBy(who: Who, was: Who | null, now: () => Worn, ask: Ask, wait = 600): Promise<Worn | null> {
  if (who === 'unknown') return Object.keys(now().equippedUids ?? {}).length ? null : wornByNobody(now());
  if (who === 'nobody') return wornByNobody(now());
  const before = now().equippedUids;
  // The server has just got to know them: what they had in this browser goes along.
  if (was === 'nobody' && who !== 'account') {
    const mine = wornByNobody(now()).equippedUids!;
    const had = await ask.inventory();
    for (const slot of KEPT) if (had.ok && mine[slot] && !had.equipped[slot]) await ask.equip(slot, mine[slot]);
  }
  for (let i = 0; i < 3; i++) {
    const r = await ask.inventory();
    // Something was put on meanwhile: that answer is newer.
    if (now().equippedUids !== before) return null;
    if (r.ok) return wornFrom(r);
    await new Promise((done) => setTimeout(done, wait * 2 ** i));
  }
  return null;
}
