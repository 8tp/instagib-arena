// What a player card is made of besides its background (cosmetics.ts
// CARD_STYLES): border, moving effect, emblem and the font of your name. Data
// only, THREE-free, client + server; the drawing is in src/ui/card/. Like
// cards and titles these are never items: you have one because of your level or
// an achievement, so there is nothing to trade, sell or drop.
import { achievementFor } from './achievements';
import type { CosmeticSource, Rarity } from './cosmetics';

export type CardPart = { id: string; name: string; blurb: string; rarity: Rarity; source: CosmeticSource };

const free: CosmeticSource = { type: 'default' };
const lvl = (level: number): CosmeticSource => ({ type: 'level', level });
// Given by an achievement: which one is looked up, so it is written down once.
export const feat = (id: string): CosmeticSource => ({ type: 'feat', feat: achievementFor(id)?.id ?? '' });
const F = (id: string, name: string, rarity: Rarity, blurb = ''): CardPart => ({ id, name, blurb, rarity, source: feat(id) });

export const CARD_BORDERS: readonly CardPart[] = [
  { id: 'border.none', name: 'No Border', blurb: '', rarity: 'common', source: free },
  { id: 'border.stitch', name: 'Saddle Stitch', blurb: 'Waxed thread, pulled tight.', rarity: 'common', source: lvl(6) },
  F('border.film', 'Film Strip', 'common', 'Always rolling.'),
  F('border.fuse', 'Lit Fuse', 'rare', 'It never quite gets there.'),
  { id: 'border.ruler', name: 'Steel Rule', blurb: 'In millimetres.', rarity: 'rare', source: lvl(22) },
  F('border.rivet', 'Riveted', 'rare', 'Boiler plate, slightly worn.'),
  F('border.rope', 'Ship’s Rope', 'rare', 'Three strands, one knot.'),
  F('border.bulbs', 'Marquee', 'rare', 'One bulb is always about to go.'),
  F('border.hazard', 'Hazard Tape', 'epic', 'On the move.'),
  F('border.rail', 'Rail Trace', 'epic', 'A shot that goes all the way round.'),
  F('border.frost', 'First Frost', 'epic', 'Creeps in from the corners.'),
  F('border.vine', 'Overgrown', 'epic', 'Leave it long enough.'),
  F('border.chain', 'Anchor Chain', 'legendary', 'Every link counted.'),
];

export const CARD_FX: readonly CardPart[] = [
  { id: 'cardfx.none', name: 'No Effect', blurb: '', rarity: 'common', source: free },
  F('cardfx.motes', 'Dust', 'common', 'Caught in the light.'),
  F('cardfx.embers', 'Embers', 'rare'),
  { id: 'cardfx.snow', name: 'Snowfall', blurb: '', rarity: 'rare', source: lvl(13) },
  F('cardfx.confetti', 'Confetti', 'rare'),
  F('cardfx.bubbles', 'Bubbles', 'rare'),
  F('cardfx.streaks', 'Speed Lines', 'rare'),
  F('cardfx.petals', 'Petals', 'epic'),
  F('cardfx.static', 'Bad Reception', 'epic', 'Try hitting the side.'),
];

export const EMBLEMS: readonly CardPart[] = [
  { id: 'emblem.none', name: 'No Emblem', blurb: '', rarity: 'common', source: free },
  { id: 'emblem.star', name: 'Star', blurb: '', rarity: 'common', source: free },
  F('emblem.reticle', 'Reticle', 'common'),
  F('emblem.rocket', 'Rocket', 'common'),
  { id: 'emblem.gear', name: 'Cog', blurb: '', rarity: 'common', source: lvl(4) },
  { id: 'emblem.bolt', name: 'Bolt', blurb: '', rarity: 'common', source: lvl(9) },
  { id: 'emblem.paw', name: 'Paw', blurb: '', rarity: 'common', source: lvl(15) },
  { id: 'emblem.house', name: 'House', blurb: '', rarity: 'common', source: lvl(24) },
  F('emblem.heart', 'Heart', 'common'),
  F('emblem.dice', 'Dice', 'common'),
  F('emblem.banana', 'Banana', 'rare'),
  F('emblem.scales', 'Scales', 'rare'),
  F('emblem.skull', 'Skull', 'rare'),
  F('emblem.flame', 'Flame', 'rare'),
  F('emblem.wing', 'Wing', 'rare'),
  F('emblem.anchor', 'Anchor', 'rare'),
  F('emblem.table', 'Round Table', 'rare'),
  F('emblem.box', 'Crate', 'epic'),
  F('emblem.mountain', 'Summit', 'epic'),
  F('emblem.crown', 'Crown', 'epic'),
];

// `face` is the font file's key (src/ui/name-font.ts); the default has none.
export type NameFont = CardPart & { face: string };
const N = (key: string, name: string, rarity: Rarity, source: CosmeticSource): NameFont => ({ id: `namefont.${key}`, name, blurb: '', rarity, source, face: key });
export const NAME_FONTS: readonly NameFont[] = [
  { id: 'namefont.default', name: 'Standard', blurb: '', rarity: 'common', source: free, face: '' },
  N('block', 'Block', 'common', lvl(3)),
  N('narrow', 'Narrow', 'common', lvl(7)),
  N('round', 'Bubble', 'rare', lvl(12)),
  N('grotesk', 'Grotesk', 'rare', lvl(18)),
  N('script', 'Signwriter', 'epic', lvl(25)),
  N('serif', 'Broadsheet', 'rare', lvl(26)),
  N('pixel', 'Pixel', 'epic', lvl(17)),
  N('mono', 'Terminal', 'rare', feat('namefont.mono')),
  N('wide', 'Wide Load', 'rare', feat('namefont.wide')),
  N('marker', 'Marker', 'epic', feat('namefont.marker')),
];
export const nameFontById = (id: string | undefined): NameFont => NAME_FONTS.find((f) => f.id === id) ?? NAME_FONTS[0];

export const CARD_PART_SLOTS = ['cardBorder', 'cardFx', 'emblem', 'nameFont'] as const;
export type CardPartSlot = (typeof CARD_PART_SLOTS)[number];
export const CARD_PARTS: Record<CardPartSlot, readonly CardPart[]> = {
  cardBorder: CARD_BORDERS,
  cardFx: CARD_FX,
  emblem: EMBLEMS,
  nameFont: NAME_FONTS,
};
