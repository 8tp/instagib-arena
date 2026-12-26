// The numbers a player can put on their card (client + server, THREE-free).
// The server works them out from its own tables; `label` is also how an older
// client names the ones it picked.
import { placementText } from './ranked';

export type CardNumbers = {
  kills: number; deaths: number; wins: number; games: number; streak: number; headshots: number; accuracy: number;
  rating: number | null; // null = never played ranked, or not placed yet
  placing?: number | null; // ranked matches so far, while there is no rating to show
  far?: number; metres?: number; speed?: number; air?: number; boostKills?: number; feats?: number;
};
export type CardStat = { key: string; label: string; from: (n: CardNumbers) => string };

// The best accuracy of any match with enough shots at people. The server keeps 0 until
// there is one, and most older accounts have none: a dash then, not 0%.
export const bestAccuracy = (n: number | null | undefined): string => (Math.round(n ?? 0) > 0 ? `${Math.round(n ?? 0)}%` : '–');

// What it takes to stand on these two leaderboards in the time they count, so that
// one lucky match doesn't top them. Below it a player sees how far they are.
export const BOARD_FLOOR = { accuracy: { stat: 'games', least: 5 }, kd: { stat: 'kills', least: 100 } } as const;

const int = (n: number | undefined): string => Math.floor(n ?? 0).toLocaleString('en-US');
export const CARD_STATS: readonly CardStat[] = [
  { key: 'kills', label: 'KILLS', from: (n) => int(n.kills) },
  { key: 'deaths', label: 'DEATHS', from: (n) => int(n.deaths) },
  { key: 'wins', label: 'WINS', from: (n) => int(n.wins) },
  { key: 'games', label: 'GAMES', from: (n) => int(n.games) },
  { key: 'kd', label: 'K/D', from: (n) => (n.deaths > 0 ? (n.kills / n.deaths).toFixed(2) : int(n.kills)) },
  { key: 'streak', label: 'BEST STREAK', from: (n) => int(n.streak) },
  { key: 'headshots', label: 'HEADSHOTS', from: (n) => int(n.headshots) },
  { key: 'accuracy', label: 'ACCURACY', from: (n) => bestAccuracy(n.accuracy) },
  { key: 'rating', label: 'RANKED', from: (n) => (n.rating != null ? int(n.rating) : n.placing ? placementText(n.placing) : 'Unranked') },
  { key: 'far', label: 'LONG SHOTS', from: (n) => int(n.far) },
  { key: 'boostkills', label: 'MID-BOOST', from: (n) => int(n.boostKills) },
  { key: 'speed', label: 'TOP SPEED', from: (n) => `${(n.speed ?? 0).toFixed(1)} m/s` },
  { key: 'km', label: 'DISTANCE', from: (n) => `${((n.metres ?? 0) / 1000).toFixed(1)} km` },
  { key: 'feats', label: 'ACHIEVEMENTS', from: (n) => int(n.feats) },
];
// As it is shown: 'Best streak', 'K/D'. The label itself is what older clients send.
export const statName = (label: string): string => (label.length > 3 ? label[0] + label.slice(1).toLowerCase() : label);
export const MAX_CARD_STATS = 3;
export const DEFAULT_CARD_STATS: readonly string[] = ['kills', 'wins', 'streak'];
export const cleanStatKeys = (raw: unknown): string[] | null =>
  Array.isArray(raw) ? [...new Set(raw.filter((k): k is string => CARD_STATS.some((s) => s.key === k)))].slice(0, MAX_CARD_STATS) : null;
export const statsFrom = (keys: readonly string[], n: CardNumbers): { label: string; value: string }[] =>
  keys.flatMap((k) => CARD_STATS.find((s) => s.key === k) ?? []).map((s) => ({ label: s.label, value: s.from(n) }));
