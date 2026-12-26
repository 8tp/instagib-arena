// The same turn of the view for the same way of the mouse as in another game: degrees per
// count of the mouse at a sensitivity of 1. Games of one engine share it.
import { M_YAW_DEG, MAX_SENSITIVITY, MIN_SENSITIVITY } from '../game/constants';

export const GAMES = [
  { id: 'source', label: 'CS2, Apex, Quake', turn: 0.022 },
  { id: 'valorant', label: 'Valorant', turn: 0.07 },
  { id: 'overwatch', label: 'Overwatch, CoD', turn: 0.0066 },
  { id: 'fortnite', label: 'Fortnite', turn: 0.005555 },
] as const;
export type Game = (typeof GAMES)[number]['id'];
const turnOf = (game: Game) => GAMES.find((g) => g.id === game)!.turn;

export const inGame = (sens: number, game: Game): number => (sens * M_YAW_DEG) / turnOf(game);
export const fromGame = (sens: number, game: Game): number =>
  Math.min(MAX_SENSITIVITY, Math.max(MIN_SENSITIVITY, Math.round(((sens * turnOf(game)) / M_YAW_DEG) * 1000) / 1000));
