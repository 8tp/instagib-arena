// Made-up matches for the results lab: the usual one and every awkward one.
import type { Loadout } from '../../game/items/types';
import { LOOKS, robot } from '../../screens/lab/sample';
import type { Match, Who } from '../../screens/results/rules';

const you = robot('#a4dd2b', 'tophat', { back: { d: 'back.katana' } });
const BASE = {
  you: ['biscuit', you, 'cheer'],
  mossy: ['mossy', LOOKS.mossy, 'cheer'],
  ozzy: ['Ozzy B', LOOKS['Ozzy B'], 'slowclap'],
  plum: ['plumtree', LOOKS.plumtree, 'facepalm'],
  juniper: ['Juniper', LOOKS.Juniper, 'dance'],
  kettle: ['Kettle', LOOKS.Kettle, 'salute'],
  reg: ['sir_reginald', LOOKS.sir_reginald, 'laugh'],
  dot: ['dot', { ...LOOKS.dot, color: '#ece4d6' }, 'wave'],
} as const;
type Id = keyof typeof BASE;
const who = (id: Id, kills: number, o: Partial<Who> & { emote?: string } = {}): Who => {
  const [name, look, emote] = BASE[id];
  const items: Loadout = { ...look.items, emote: { d: `emote.${o.emote ?? emote}` } };
  return { id, name, kills, deaths: 9, me: id === 'you', look: { ...look, items }, ...o };
};
const rest = (): Who[] => [who('ozzy', 21), who('plum', 18), who('juniper', 14), who('kettle', 12), who('reg', 9), who('dot', 4)];

export type Sample = { match: Match; coins: number };
export const MATCHES: Record<string, Sample> = {
  first: { match: { kind: 'ffa', players: [who('you', 25), who('mossy', 16), ...rest()] }, coins: 180 },
  fifth: { match: { kind: 'ffa', players: [who('mossy', 25), who('ozzy', 21), who('plum', 18), who('juniper', 16), who('you', 14, { emote: 'flex' }), who('kettle', 12), who('reg', 9), who('dot', 4)] }, coins: 180 },
  win: { match: { kind: 'teams', sides: [40, 33], players: [who('you', 14, { side: 0 }), who('plum', 11, { side: 0, emote: 'flex' }), who('juniper', 9, { side: 0 }), who('reg', 6, { side: 0, emote: 'wave' }), who('mossy', 13, { side: 1 }), who('ozzy', 10, { side: 1 }), who('kettle', 7, { side: 1 }), who('dot', 3, { side: 1 })] }, coins: 180 },
  loss: { match: { kind: 'teams', sides: [25, 40], players: [who('you', 12, { side: 0 }), who('plum', 8, { side: 0 }), who('reg', 5, { side: 0 }), who('mossy', 16, { side: 1 }), who('ozzy', 12, { side: 1, emote: 'dance' }), who('kettle', 9, { side: 1, emote: 'flex' }), who('dot', 3, { side: 1 })] }, coins: 110 },
  duelwin: { match: { kind: 'duel', winner: 'you', players: [who('you', 15), who('mossy', 11)] }, coins: 180 },
  duellost: { match: { kind: 'duel', winner: 'mossy', players: [who('you', 11), who('mossy', 15)] }, coins: 110 },
  duelleft: { match: { kind: 'duel', winner: 'you', players: [who('you', 6), who('mossy', 9, { left: true })] }, coins: 180 },
  three: { match: { kind: 'ffa', players: [who('ozzy', 25, { emote: 'flex' }), who('you', 19, { emote: 'wave' }), who('reg', 7)] }, coins: 150 },
  tie: { match: { kind: 'ffa', players: [who('plum', 25, { emote: 'cheer' }), who('juniper', 17), who('you', 17, { emote: 'flex' }), who('kettle', 11), who('dot', 6)] }, coins: 150 },
  last: {
    match: {
      kind: 'ffa', players: [
        who('mossy', 25), who('ozzy', 20, { name: 'TheLongestNameEver20' }), who('plum', 20, { name: 'sir_reginald_the_3rd' }), who('juniper', 13),
        who('kettle', 9, { name: 'mr_kettle_boils_over' }), who('reg', 9, { name: 'reginald_the_3rd_jr_' }), who('dot', 1), who('you', 0, { emote: 'facepalm' }),
      ],
    }, coins: 60,
  },
  alone: { match: { kind: 'ffa', players: [who('you', 8), who('mossy', 5, { left: true })] }, coins: 40 },
  none: { match: { kind: 'ffa', players: [who('you', 0), who('mossy', 0), who('ozzy', 0)] }, coins: 20 },
};
