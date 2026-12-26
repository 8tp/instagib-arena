// What the games are called, wherever players read it: painted on the machines, on their
// windows, on the board, in every message. A file of its own: the rules are a larger download.
import type { GameId } from './rules';

export const GAME_NAMES: Record<GameId, string> = {
  popcorn: 'Popcorn', double: 'The Late Show', overcharge: 'Overcharge', poker: 'Jukebox Poker', mines: 'The Minefield', blackjack: 'Blackjack', drop: 'Drop',
};
export const gameName = (game: string): string => (GAME_NAMES as Record<string, string | undefined>)[game] ?? game;
