// The robots a player can be. Data only, client + server; src/game/character
// draws them under these ids. Like cards and titles they are never items: the
// first three are everyone's from the first visit, guests included, and Crumb
// comes with an achievement. Looks only: the hitbox is the same for all, and
// the server never reads this slot when it decides a hit (tests/robots.test.ts).
import { feat, type CardPart } from './card-parts';
import type { Loadout } from './items/types';

export const DEFAULT_BODY = 'body.classic';
export const BODIES: readonly CardPart[] = [
  { id: DEFAULT_BODY, name: 'Classic', blurb: '', rarity: 'common', source: { type: 'default' } },
  { id: 'body.chunk', name: 'Chunk', blurb: '', rarity: 'common', source: { type: 'default' } },
  { id: 'body.dart', name: 'Dart', blurb: '', rarity: 'common', source: { type: 'default' } },
  { id: 'body.crumb', name: 'Crumb', blurb: '', rarity: 'rare', source: feat('body.crumb') },
];
const KNOWN = new Set(BODIES.map((b) => b.id));

// Which robot a loadout wears. Missing (an old client) or unknown (a newer
// server) is Classic.
export function bodyOf(looks: Loadout | undefined): string {
  const id = looks?.body?.d;
  return id && KNOWN.has(id) ? id : DEFAULT_BODY;
}
