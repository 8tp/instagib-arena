// A robot's own color, without three.js, so the menus can ask for it too.
import { botShortName } from '../bot-name';

// Bright, saturated "skins" (Quake Live forced-bright style). A player's
// natural colour is a stable pick from this list keyed by their name, so the
// same player reads the same colour everywhere (match, killcam, podium).
// Luminance-banded (fairness): relative luminance kept within ~0.32–0.60 so no
// name hashes to a skin that is markedly darker (harder to see) than another —
// the raw palette spanned 0.25 (cobalt/crimson) to 0.75 (volt), a 3× spread.
export const SKIN_PALETTE: readonly string[] = [
  '#ff6b4e', // blaze
  '#ffb21e', // amber
  '#99df2c', // lime
  '#1fd6a0', // jade
  '#27b8ff', // sky
  '#8791ff', // cobalt
  '#c976ff', // violet
  '#ff5fa5', // magenta
  '#e7cb34', // volt
  '#ff6873', // crimson
];

const hash = (seed: string, start: number): number => {
  let h = start;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

// A bot has one colour, whether its name says "BOT" (online) or not (solo).
export function skinColorFor(name: string): string {
  return SKIN_PALETTE[hash(botShortName(name) ?? name, 2166136261) % SKIN_PALETTE.length];
}

// Where the spots of a dye with spots lie, 0…1: everybody has their own (Kohaku).
export const ownSpots = (name: string): number => (hash(botShortName(name) ?? name, 84696351) % 9973) / 9973;
