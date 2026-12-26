// The server's own tables (src/game/casino) as the windows write them. No number of its own.
import { GIVES, jackpotOneIn, showOneIn, SHOWS } from '../../game/casino/odds';
import { HAND_PAYS, HANDS, type HandId } from '../../game/casino/poker';
import { MACHINES, type Film } from '../../game/casino/slots';
import type { Sym } from './late-show/film';

const HAND_NAMES: Record<HandId, string> = {
  royal: 'Royal Flush', 'straight-flush': 'Straight Flush', four: 'Four of a Kind', 'full-house': 'Full House', flush: 'Flush', straight: 'Straight',
  three: 'Three of a Kind', 'two-pair': 'Two Pair', jacks: 'Jacks or Better', nothing: '',
};
export const HAND_ROWS: readonly (readonly [string, number])[] = HANDS.filter((h) => HAND_PAYS[h]).map((h) => [HAND_NAMES[h], HAND_PAYS[h] / 100]);

// The Late Show's letters and their pictures.
export const PICTURE: Record<string, Sym> = { S: 'sheriff', V: 'viking', M: 'wizard', D: 'sleuth', P: 'popcorn', C: 'soda', G: 'glasses', T: 'ticket', W: 'wild', F: 'double' };
const NAMES: Partial<Record<Sym, string>> = { sheriff: 'Sheriff', viking: 'Viking', wizard: 'Wizard', sleuth: 'Sleuth', popcorn: 'Popcorn', soda: 'Soda', glasses: '3D glasses', ticket: 'Ticket' };
const LATE = MACHINES.double;
// Five, four, three of each, the best first.
export const LATE_PAYS = Object.entries(LATE.pays).map(([is, p]) => [PICTURE[is], NAMES[PICTURE[is]]!, [p[3] / 100, p[2] / 100, p[1] / 100]] as const);
export const LATE_LINES = LATE.lines;

// Which film brings something more often, and which one more at once: whatever the figures say.
const { western, monster } = SHOWS;
export const OFTEN: Film = monster.nothing < western.nothing ? 'monster' : 'western';
export const RICH: Film = monster.hundredth > western.hundredth ? 'monster' : 'western';
export const lateFacts = (bet: number): readonly (readonly [string, string])[] => [
  ['Returns', `${GIVES.double.toFixed(0)}%`],
  ['Double Feature', `1 in ${Math.round(showOneIn('double'))}`],
  [`Jackpot at ${bet}`, `1 in ${Math.round(jackpotOneIn('double', bet)).toLocaleString('en-US')}`],
];
