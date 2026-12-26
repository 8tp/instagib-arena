// Fetches the drawing of flat maps (flat.ts) for who plays with them. If it can't be
// had, the map comes painted.

import type { MapSkin } from '../map';
import type { FlatLook } from './flat-sets';

let flat: typeof import('./flat') | null = null;
export const flatReady = (): boolean => flat !== null;
export async function loadFlat(): Promise<void> {
  flat ??= await import('./flat').catch(() => null);
}
// undefined: painted.
export const skinOf = (look: FlatLook | null): MapSkin | undefined => (look && flat ? flat.flatSkin(look) : undefined);
export const repaintOf = (map: { userData: Record<string, unknown> }) => flat?.repaintOf(map) ?? null;
