import type { GameId } from '../src/game/casino/rules';
// Twice what stands in the Plaza, without the sixth of each, so that 32 can sit.
const GAMES: GameId[] = ['popcorn', 'popcorn', 'double', 'double', 'overcharge', 'overcharge', 'poker', 'poker', 'mines', 'mines', 'blackjack', 'blackjack', 'blackjack', 'drop', 'drop', 'drop'];
export const SEATS = [...GAMES, ...GAMES].map((game, i) => ({ game, x: (i % 8) * 0.7 - 2.5, y: 0, z: Math.floor(i / 8) * 0.7 - 1, yaw: 0 }));
