// Every intro, each a download of its own.
import { DEFAULT_LOADOUT } from '../items/catalog';
import type { Loadout } from '../items/types';
import type { IntroDef } from './types';

export const INTROS: Record<string, () => Promise<IntroDef>> = {
  touchdown: () => import('./defs/touchdown').then((m) => m.touchdown),
  smoke: () => import('./defs/smoke').then((m) => m.smoke),
  hat: () => import('./defs/hat').then((m) => m.hat),
  tea: () => import('./defs/tea').then((m) => m.tea),
  comic: () => import('./defs/comic').then((m) => m.comic),
  statue: () => import('./defs/statue').then((m) => m.statue),
};

// With what is heard when this robot plays it.
export const heardOn = (def: IntroDef, worn: Loadout | undefined): IntroDef =>
  (def.bare && (worn?.hat?.d ?? DEFAULT_LOADOUT.hat) === DEFAULT_LOADOUT.hat ? { ...def, sfx: def.bare } : def);
