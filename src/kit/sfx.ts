import { uiHover, uiSfx } from '../deck-core';

// Every sound the kit makes, by moment. The motion/audio work swaps the names here.
export const kitSfx = {
  hover: uiHover,
  press: () => uiSfx('uiClick'),
  go: () => uiSfx('uiConfirm'),
  back: () => uiSfx('uiBack'),
  tab: () => uiSfx('tabSwitch'),
  toggle: () => uiSfx('uiToggle'),
  open: () => uiSfx('modalOpen'),
  no: () => uiSfx('uiError'),
  equip: () => uiSfx('equip'),
};
export type KitSound = Exclude<keyof typeof kitSfx, 'hover'> | 'none';
