// Item definitions (v3). THREE-free, client + server. Spec: docs/economy.md.
//
// The visual data for finishes / beams / finishers / spawns / emotes / cards /
// name colours stays in ../cosmetics.ts (the renderers read it); this file
// re-tiers those as item defs and adds the code-built wearables (hat / face /
// back), whose look is the `art` key a builder in src/game/wearables/ renders.
// Ids are stable forever — instances in the DB reference them.

import {
  CARD_STYLES,
  EMOTES,
  KILL_EFFECTS,
  NAME_COLORS,
  RAIL_COLORS,
  RAILGUN_FINISHES,
  SPAWN_EFFECTS,
  TITLES,
  type Rarity,
} from '../cosmetics';
import { CARD_PART_SLOTS, CARD_PARTS } from '../card-parts';
import { BODIES, DEFAULT_BODY } from '../bodies';
import { MARKS, TRAILS } from '../earned-looks';
import { DEFAULT_DYE, DYES } from '../dyes';
import { FREE_COLORS } from '../free-colors';
import { CARS, DEFAULT_CAR } from '../hub/cars';
import { ON_SHELF } from '../top-shelf';
import { CURRENT_SEASON, type ItemSlot, type Tier } from './types';

export type ItemDef = {
  id: string;
  slot: ItemSlot;
  name: string;
  blurb: string;
  tier: Tier;
  art: string; // renderer key (wearables: builder id; others: the legacy cosmetic id)
  default?: boolean; // everyone has it, virtual (not an instance)
  tradable: boolean; // false = bound (titles, staff, founder)
  inCases: boolean; // droppable from the matching case(s)
  season?: number; // release season (docs/economy.md §Seasons) — absent = Season 0; read via seasonOf()
};

export const seasonOf = (d: Pick<ItemDef, 'season'>): number => d.season ?? 0;

// Retired: no longer dropped or sold. Anyone who owns one keeps it, wears it,
// and can trade it.
const RETIRED: ReadonlySet<string> = new Set([
  'back.quiver', // thin at range
  'spawn.ember', // Teleport in another colour
]);

// Earned (achievements and counters, src/game/achievements.ts): never in a case,
// never for sale, bound to whoever earned them.
export const EARNED: ReadonlySet<string> = new Set([
  'hat.bottlecap', 'hat.crown.paper', 'hat.crown.foil', 'hat.crown.brass', 'hat.crown.glass',
  'back.aapack',
  'rail.sherbet', 'rail.kingfisher', 'rail.nightbus',
]);

const BOUND = (id: string): boolean => EARNED.has(id) || ON_SHELF.has(id);

const fromRarity = (r: Rarity): Tier => (r === 'common' ? 'common' : r === 'rare' ? 'rare' : r === 'epic' ? 'epic' : 'legendary');

// ── Wearables (code-built — src/game/wearables/) ────────────────────────────
type W = [id: string, name: string, tier: Tier, blurb: string];
const HATS_V3: W[] = [
  ['hat.cap', 'Field Cap', 'common', 'Navy, with your color on the band.'],
  ['hat.beanie', 'Beanie', 'common', 'Rolled cuff, pom-pom optional.'],
  ['hat.bandana', 'Bandana', 'common', 'Tied tight for the long fight.'],
  ['hat.party', 'Party Hat', 'common', 'Every kill is a celebration.'],
  ['hat.baseball', 'Ballcap Pro', 'uncommon', 'The fitted classic, flat brim.'],
  ['hat.hardhat', 'Hard Hat', 'uncommon', 'Safety first, kills second.'],
  ['hat.headphones', 'Studio Cans', 'uncommon', 'Hear every footstep. (You already did.)'],
  ['hat.beret', 'Beret', 'uncommon', 'Tactical sophistication.'],
  ['hat.cone', 'Traffic Cone', 'uncommon', 'Caution: rail in use.'],
  ['hat.chef', 'Chef’s Toque', 'uncommon', 'Cooking up trouble.'],
  ['hat.graduation', 'Graduate', 'rare', 'Top of the class.'],
  ['hat.tophat', 'Top Hat', 'rare', 'Distinguished destruction.'],
  ['hat.cowboy', 'Ten-Gallon', 'rare', 'Fastest rail in the west.'],
  ['hat.fedora', 'Fedora', 'rare', 'Hat first, questions later.'],
  ['hat.catears', 'Cat Ears', 'rare', 'Nine lives. You have one.'],
  ['hat.propeller', 'Propeller Cap', 'epic', 'The rotor actually spins.'],
  ['hat.wizard', 'Wizard Hat', 'epic', 'One-shot, one spell.'],
  ['hat.viking', 'Viking Helm', 'epic', 'Horns, rivets, glory.'],
  ['hat.pirate', 'Captain’s Tricorn', 'epic', 'Plunder the scoreboard.'],
  ['hat.devil', 'Devil Horns', 'epic', 'Glowing, obviously.'],
  ['hat.samurai', 'Kabuto', 'legendary', 'A lacquered war helm with a golden crest.'],
  ['hat.knight', 'Plumed Sallet', 'legendary', 'A knight’s crest, plume and all.'],
  ['hat.jester', 'Jester’s Cap', 'legendary', 'Bells that jingle as you strafe.'],
  ['hat.crown', 'Crown', 'relic', 'Heavy is the head.'],
  ['hat.halo.relic', 'Seraph Circlet', 'relic', 'A floating band of hard light.'],
  ['hat.void', 'Voidcrown', 'unobtainable', 'A crown carved from a starless night.'],
  ['hat.bottlecap', 'Bottle Cap', 'uncommon', 'Twenty-one crimps, one small hat.'],
  ['hat.crown.paper', 'Paper Crown', 'uncommon', 'Cut out by hand.'],
  ['hat.crown.foil', 'Foil Crown', 'rare', 'Straight from the kitchen drawer.'],
  ['hat.crown.brass', 'Brass Crown', 'epic', 'A cog that got promoted.'],
  ['hat.crown.glass', 'Glass Crown', 'legendary', 'Mind the points.'],
  ['hat.beehive', 'Beehive', 'legendary', 'They were here first.'],
  ['hat.laurels', 'Laurels', 'legendary', 'Not for resting on.'],
  ['hat.colander', 'Colander', 'rare', 'Al dente.'],
  ['hat.nightcap', 'Nightcap', 'rare', 'For putting people to bed.'],
  ['hat.firstwave', 'First Wave Hat', 'legendary', 'It was quieter back then.'],
];
// Staff set (bound, admin-granted, never in cases) — the "Sovereign" set.
const STAFF_WEARABLES: [ItemSlot, string, string, string][] = [
  ['hat', 'hat.sovereign', 'Sovereign Crown', 'A floating hard-light crown with orbiting jewels. Staff only.'],
  ['back', 'back.sovereign', 'Sovereign Mantle', 'A royal cloak with a hard-light halo ring. Staff only.'],
  ['face', 'face.sovereign', 'Sovereign Visor', 'A gilded crowned faceplate. Staff only.'],
];
const FACES_V3: W[] = [
  ['face.aviators', 'Aviators', 'common', 'Mirror-finish shades.'],
  ['face.moustache', 'Handlebar', 'uncommon', 'Distinguished facial hardware.'],
  ['face.glasses3d', '3D Glasses', 'uncommon', 'Everything looks so real.'],
  ['face.shades', 'Shutter Shades', 'uncommon', 'Blinds, but for your face.'],
  ['face.goggles', 'Flight Goggles', 'rare', 'Brass rims, amber lenses.'],
  ['face.bandit', 'Bandit Mask', 'rare', 'Half-face kerchief.'],
  ['face.monocle', 'Monocle', 'rare', 'Rather.'],
  ['face.gasmask', 'Gas Mask', 'epic', 'Twin filters, sealed visor.'],
  ['face.hockey', 'Goalie', 'epic', 'Nothing gets past.'],
  ['face.cyber', 'Cyber HUD', 'legendary', 'A holographic targeting overlay (cosmetic, obviously).'],
  ['face.skull', 'Death’s Head', 'relic', 'A chrome skull faceplate.'],
  ['face.incognito', 'Incognito', 'rare', 'Nobody will ever know.'],
];
const BACKS_V3: W[] = [
  ['back.pack', 'Field Pack', 'common', 'A rugged rucksack.'],
  ['back.quiver', 'Quiver', 'uncommon', 'Rail slugs, ironically.'],
  ['back.radio', 'Field Radio', 'uncommon', 'Whip antenna included.'],
  ['back.cape.crimson', 'Crimson Cape', 'uncommon', 'It billows when you dash.'],
  ['back.jetpack', 'Jetpack', 'rare', 'Twin thrusters (purely decorative).'],
  ['back.katana', 'Katana', 'rare', 'Sheathed across the back.'],
  ['back.shield', 'Kite Shield', 'rare', 'Emblazoned in your color.'],
  ['back.wings.bat', 'Bat Wings', 'epic', 'Leathery, folded.'],
  ['back.guitar', 'Axe of Rock', 'epic', 'A flying-V on a strap.'],
  ['back.cape.royal', 'Royal Cape', 'epic', 'Ermine trim, gold clasp.'],
  ['back.wings.angel', 'Seraph Wings', 'legendary', 'Feathered and faintly glowing.'],
  ['back.wings.energy', 'Hardlight Wings', 'relic', 'Wings of pure energy.'],
  ['back.aapack', 'Double-A Pack', 'rare', 'One up, one down.'],
  ['back.windup', 'Wind-up Key', 'epic', 'Do not overwind.'],
];

const wearables = (slot: ItemSlot, list: W[]): ItemDef[] =>
  list.map(([id, name, tier, blurb]) => ({
    id,
    slot,
    name,
    blurb,
    tier,
    art: id,
    tradable: !BOUND(id),
    inCases: tier !== 'unobtainable' && !RETIRED.has(id) && !BOUND(id),
  }));

// ── Intros (src/game/intros/): how your play of the game opens, for everybody ──
// `art` is the key in intros/index.ts. The plain one is the robot in the frozen picture.
export const PLAIN_INTRO = 'intro.plain';
const INTRO_LIST: W[] = [
  ['intro.hat', 'High Noon', 'rare', 'Tips it, holsters nothing.'],
  ['intro.smoke', 'Gunsmoke', 'rare', 'Out of the smoke, gun first.'],
  ['intro.tea', 'Tea Break', 'epic', 'The match can wait.'],
  ['intro.comic', 'Comic', 'epic', 'Inked, printed, sold out.'],
  ['intro.touchdown', 'Touchdown', 'legendary', 'Falls from very high up. On purpose.'],
  ['intro.statue', 'Statue', 'legendary', 'They built it before you won.'],
];

// ── Parting Shots (src/game/parting.ts): the screen of whoever you killed ─────
export const PLAIN_PARTING = 'parting.red';
const PARTING_LIST: W[] = [
  ['parting.shattered', 'Shattered', 'common', 'That was their good visor.'],
  ['parting.splat', 'Splat', 'common', 'Your color. All of it.'],
  ['parting.frostbite', 'Frostbite', 'uncommon', 'They forgot their gloves.'],
  ['parting.signal', 'Bad Signal', 'uncommon', 'Have they tried hitting it?'],
  ['parting.denied', 'Denied', 'rare', 'No reason given.'],
  ['parting.bite', 'Bite', 'rare', 'Three bites. No napkin.'],
  ['parting.ducks', 'Ducks', 'epic', 'All of them float.'],
  ['parting.swallowed', 'Swallowed', 'relic', 'It was still hungry.'],
  ['parting.curtains', 'Curtains', 'legendary', 'The show is over. For them.'],
];

// ── Re-tiered legacy looks ──────────────────────────────────────────────────
const LEGACY_TIER: Record<string, Tier> = {
  // finishes
  'gun.crimson': 'uncommon', 'gun.toxic': 'uncommon', 'gun.carbon': 'rare', 'gun.arctic': 'rare',
  'gun.hazard': 'rare', 'gun.gold': 'epic', 'gun.void': 'epic', 'gun.glitch': 'epic',
  'gun.ratz': 'epic', 'gun.plasma': 'epic', 'gun.spectrum': 'legendary', 'gun.admin': 'unobtainable',
  'gun.dragon': 'legendary', 'gun.tesla': 'legendary', 'gun.reaper': 'relic', 'gun.seraph': 'relic',
  'gun.oblivion': 'unobtainable', 'gun.celestial': 'unobtainable',
  'gun.popgun': 'rare', 'gun.fork': 'epic', 'gun.valve': 'epic',
  'gun.pencil': 'epic', 'gun.rosewindow': 'relic', 'gun.shipinabottle': 'relic', 'gun.repeater': 'relic',
  // beams
  'rail.plasma': 'uncommon', 'rail.toxic': 'uncommon', 'rail.ember': 'uncommon', 'rail.void': 'rare',
  'rail.tape': 'rare', 'rail.stitch': 'rare', 'rail.ratz': 'epic', 'rail.gold': 'epic', 'rail.spectrum': 'legendary', 'rail.admin': 'unobtainable',
  // finishers
  nova: 'uncommon', starburst: 'uncommon', ember: 'rare', shatter: 'rare', confetti: 'rare',
  voxel: 'epic', gibstorm: 'epic', derez: 'epic', vaporize: 'epic', overload: 'legendary',
  singularity: 'legendary', prism: 'relic', strike: 'epic',
  // spawns
  'emote.headbang': 'uncommon', 'emote.kneel': 'uncommon',
  // emotes (v3.1 meme taunts)
  'emote.facepalm': 'uncommon', 'emote.pushups': 'uncommon',
  'emote.crab': 'rare', 'emote.gg': 'rare', 'emote.teatime': 'rare',
  'emote.tpose': 'epic', 'emote.micdrop': 'epic', 'emote.takethel': 'legendary',
  'spawn.ring': 'uncommon', 'spawn.ember': 'rare', 'spawn.rift': 'epic', 'spawn.parcel': 'epic',
};

type Legacy = { id: string; name: string; blurb: string; rarity: Rarity; source: { type: string } };
function legacy(slot: ItemSlot, list: readonly Legacy[]): ItemDef[] {
  return list.map((c) => {
    const isDefault = c.source.type === 'default';
    const staff = c.source.type === 'admin';
    return {
      id: c.id,
      slot,
      name: c.name,
      blurb: c.blurb,
      tier: LEGACY_TIER[c.id] ?? (staff ? 'unobtainable' : fromRarity(c.rarity)),
      art: c.id,
      default: isDefault || undefined,
      tradable: !isDefault && !staff && !BOUND(c.id),
      inCases: !isDefault && !staff && LEGACY_TIER[c.id] !== 'unobtainable' && !RETIRED.has(c.id) && !BOUND(c.id),
    };
  });
}

// Titles: earned, bound, never in cases.
const titles: ItemDef[] = TITLES.map((t) => ({
  id: t.id,
  slot: 'title' as const,
  name: t.name,
  blurb: t.blurb,
  tier: fromRarity(t.rarity),
  art: t.id,
  default: t.source.type === 'default' || undefined,
  tradable: false,
  inCases: false,
}));
titles.push({ id: 'title.founder', slot: 'title', name: 'Founder', blurb: 'Played before the v3 economy. Thank you.', tier: 'legendary', art: 'title.founder', tradable: false, inCases: false });

export const ITEM_DEFS: readonly ItemDef[] = [
  { id: 'hat.none', slot: 'hat', name: 'Bare Head', blurb: 'No hat. Classic.', tier: 'common', art: 'hat.none', default: true, tradable: false, inCases: false },
  ...wearables('hat', HATS_V3),
  { id: 'face.none', slot: 'face', name: 'No Face Item', blurb: 'Just the visor.', tier: 'common', art: 'face.none', default: true, tradable: false, inCases: false },
  ...wearables('face', FACES_V3),
  { id: 'back.none', slot: 'back', name: 'No Back Item', blurb: 'Travel light.', tier: 'common', art: 'back.none', default: true, tradable: false, inCases: false },
  ...wearables('back', BACKS_V3),
  { id: DEFAULT_DYE, slot: 'dye', name: 'Natural Skin', blurb: 'Your own bright color, keyed to your name.', tier: 'common', art: DEFAULT_DYE, default: true, tradable: false, inCases: false },
  ...FREE_COLORS.map((c): ItemDef => ({ id: c.id, slot: 'dye', name: c.name, blurb: '', tier: 'common', art: c.id, default: true, tradable: false, inCases: false })),
  ...DYES.map((d): ItemDef => ({ id: d.id, slot: 'dye', name: d.name, blurb: d.blurb, tier: d.tier, art: d.id, tradable: !BOUND(d.id), inCases: d.tier !== 'unobtainable' && !BOUND(d.id) })),
  ...STAFF_WEARABLES.map(([slot, id, name, blurb]): ItemDef => ({ id, slot, name, blurb, tier: 'unobtainable', art: id, tradable: false, inCases: false })),
  ...legacy('finish', RAILGUN_FINISHES),
  ...legacy('beam', RAIL_COLORS),
  ...legacy('finisher', KILL_EFFECTS),
  ...legacy('spawn', SPAWN_EFFECTS),
  ...legacy('emote', EMOTES),
  { id: PLAIN_INTRO, slot: 'intro', name: 'Portrait', blurb: 'You, as the shot goes off.', tier: 'common', art: 'plain', default: true, tradable: false, inCases: false },
  ...INTRO_LIST.map(([id, name, tier, blurb]): ItemDef => ({ id, slot: 'intro', name, blurb, tier, art: id.slice('intro.'.length), tradable: true, inCases: true })),
  { id: PLAIN_PARTING, slot: 'parting', name: 'Red Edge', blurb: 'Short, red, to the point.', tier: 'common', art: PLAIN_PARTING, default: true, tradable: false, inCases: false },
  ...wearables('parting', PARTING_LIST),
  // Cards stay UNLOCKABLE (level-gated entitlements, like titles) — never case items / tradable.
  ...legacy('card', CARD_STYLES).map((d) => ({ ...d, tradable: false, inCases: false })),
  ...CARD_PART_SLOTS.flatMap((slot) => legacy(slot, CARD_PARTS[slot]).map((d) => ({ ...d, tradable: false, inCases: false }))),
  ...[...legacy('body', BODIES), ...legacy('trail', TRAILS), ...legacy('mark', MARKS)].map((d) => ({ ...d, tradable: false, inCases: false })),
  ...legacy('nameColor', NAME_COLORS),
  ...titles,
  ...CARS.map((c): ItemDef => ({ ...c, slot: 'car', art: c.id, default: c.id === DEFAULT_CAR || undefined, tradable: false, inCases: false })),
];

const BY_ID = new Map(ITEM_DEFS.map((d) => [d.id, d]));
export function itemDef(id: string): ItemDef | undefined {
  return BY_ID.get(id);
}

export const DEFAULT_LOADOUT: Record<ItemSlot, string> = {
  hat: 'hat.none',
  face: 'face.none',
  back: 'back.none',
  dye: DEFAULT_DYE,
  finish: 'gun.stock',
  beam: 'rail.cyan',
  finisher: 'pulse',
  spawn: 'spawn.beam',
  emote: 'emote.cheer',
  card: 'card.slate',
  nameColor: 'name.default',
  title: 'title.none',
  cardBorder: 'border.none',
  cardFx: 'cardfx.none',
  emblem: 'emblem.none',
  nameFont: 'namefont.default',
  body: DEFAULT_BODY,
  trail: 'trail.none',
  mark: 'mark.none',
  intro: PLAIN_INTRO,
  parting: PLAIN_PARTING,
  car: DEFAULT_CAR,
};

export function defaultDefs(): ItemDef[] {
  return ITEM_DEFS.filter((d) => d.default);
}

// Case pool for a set of slots: tradable, case-droppable defs.
export function casePoolFor(slots: readonly ItemSlot[]): ItemDef[] {
  return ITEM_DEFS.filter((d) => d.inCases && d.tradable && seasonOf(d) === CURRENT_SEASON && slots.includes(d.slot));
}

// A rolled tier with no defs in the pool falls to the nearest LOWER tier that
// has items (then the nearest higher). No case gives an Unobtainable any more
// (each is one achievement's reward); this is what one would draw from if its
// odds were ever set above zero.
export function vaultUnobtainables(): ItemDef[] {
  return ITEM_DEFS.filter((d) => d.tier === 'unobtainable' && d.tradable && seasonOf(d) === CURRENT_SEASON);
}
