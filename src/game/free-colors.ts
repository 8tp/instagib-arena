// The ten colors anybody may pick, guests too. They are the ones a name gets by
// itself (character/skin.ts), so a chosen one is no easier or harder to see.
//
// Worn in the `dye` slot as `def:skin.blaze`; an empty slot is the color of the
// name. Free the way the free robots are: never an item, never for sale.
import { SKIN_PALETTE } from './character/skin';

export type FreeColor = { id: string; name: string; hex: string };

// In the order of SKIN_PALETTE.
export const FREE_COLORS: readonly FreeColor[] = ['Blaze', 'Amber', 'Lime', 'Jade', 'Sky', 'Cobalt', 'Violet', 'Magenta', 'Volt', 'Crimson'].map((name, i) => ({
  id: `skin.${name.toLowerCase()}`,
  name,
  hex: SKIN_PALETTE[i],
}));
