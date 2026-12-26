// Made-up players and numbers for the labs. Nothing here is real data.
import type { Loadout } from '../../game/items/types';
import type { CardPayload } from '../../game/types';
import type { RobotLook } from '../look';

export const robot = (color: string, hat?: string, more: Loadout = {}): RobotLook => ({ color, items: { ...(hat ? { hat: { d: `hat.${hat}` } } : {}), ...more } });

export const YOU = robot('#a4dd2b', 'tophat', { back: { d: 'back.katana' }, finish: { d: 'gun.hazard' } });
export const CARD: CardPayload = { name: 'mossy', level: 23, style: 'card.tide', title: 'Slipstream', stats: [{ label: 'KILLS', value: '4,210' }, { label: 'WINS', value: '87' }, { label: 'BEST STREAK', value: '14' }], emblem: 'emblem.star', pins: ['frags_500', 'win_50', 'odd_drought'] };
export const LOOKS = {
  mossy: robot('#cf5a3a', 'knight'),
  'Ozzy B': robot('#a384c4', 'wizard'),
  pancake: robot('#ece4d6', 'chef'),
  Kettle: robot('#e3bd80', 'viking'),
  sir_reginald: robot('#8ea878', 'pirate'),
  Juniper: robot('#cb6a80', 'beanie'),
  dot: robot('#cf5a3a', 'cone'),
  plumtree: robot('#5a86b0', 'cowboy'),
} satisfies Record<string, RobotLook>;
