// The Locker filled from today's catalogue, with a made-up player's things.
// The real shop fills the same shapes (locker-data.ts) later.
import { CARD_STYLES, NAME_COLORS, TITLES, type CosmeticSource } from '../../game/cosmetics';
import { ITEM_DEFS } from '../../game/items/catalog';
import type { ItemSlot, Tier } from '../../game/items/types';
import type { LockerData, LockerTab, Part, Shelf, Spares, Thing } from '../locker-data';
import chunk from './body-chunk.webp';
import crumb from './body-crumb.webp';
import dart from './body-dart.webp';
import { YOU } from './sample';

const PRICE: Partial<Record<Tier, number>> = { common: 75, uncommon: 150, rare: 300, epic: 800, legendary: 2000, relic: 6000 };
const SALVAGE: Partial<Record<Tier, number>> = { common: 20, uncommon: 26, rare: 40, epic: 100, legendary: 350, relic: 1500 };
const HAVE = new Set(['hat.tophat', 'hat.viking', 'hat.cone', 'hat.fedora', 'hat.beanie', 'hat.cowboy', 'hat.chef', 'face.aviators', 'face.monocle', 'face.goggles', 'back.katana', 'back.pack', 'back.cape.crimson', 'gun.hazard', 'gun.crimson', 'gun.toxic', 'gun.gold', 'rail.toxic', 'rail.ember', 'rail.gold', 'nova', 'gibstorm', 'confetti', 'spawn.ring', 'emote.wave', 'emote.airguitar', 'emote.facepalm', 'emote.gg', 'dye.lime', 'dye.signal', 'dye.teal', 'dye.bone', 'dye.sunset', 'title.centurion', 'title.veteran', 'card.ember', 'card.toxic']);
const LEVELS: Record<string, number> = { 'hat.graduation': 13, 'hat.propeller': 24 };
export const WORN: Partial<Record<Part, string>> = { hat: 'hat.tophat', back: 'back.katana', finish: 'gun.hazard', dye: 'dye.lime', beam: 'rail.toxic', finisher: 'gibstorm', spawn: 'spawn.ring', emote: 'emote.airguitar', body: 'body.classic', nameFont: 'namefont.block', nameColor: 'name.gold', announcer: 'announcer.legacy', card: 'card.ember', title: 'title.centurion', cardBorder: 'border.stitch', emblem: 'emblem.star', cardFx: 'cardfx.none' };

const how = (s: CosmeticSource | undefined): string => (s?.type === 'level' ? `Level ${s.level}` : 'Achievement');

function shelf(slot: ItemSlot, more: Partial<Shelf> = {}): Shelf {
  const things = ITEM_DEFS.filter((d) => d.slot === slot && d.tier !== 'unobtainable' && !(d.default && ['hat', 'face', 'back', 'dye'].includes(slot))).map((d): Thing => {
    const own = !!d.default || HAVE.has(d.id);
    const level = LEVELS[d.id];
    return {
      key: d.id, part: slot, id: d.id, name: d.name, tier: d.tier, own, on: false, keep: slot === 'dye',
      sell: d.tradable, fresh: d.id === 'hat.cowboy', note: d.id === 'gun.crimson' ? 'Tracked 241' : undefined,
      ...(own ? {} : level ? { lock: `Level ${level}` } : { price: PRICE[d.tier] }),
    };
  });
  return { id: slot, shape: 'stand', things, ...more };
}

const FONTS: [string, string, Tier, string?][] = [
  ['default', 'Standard', 'common'], ['block', 'Block', 'common'], ['narrow', 'Narrow', 'common'], ['round', 'Bubble', 'rare'],
  ['pixel', 'Pixel', 'epic', 'Level 17'], ['grotesk', 'Grotesk', 'rare', 'Level 18'], ['serif', 'Broadsheet', 'rare', 'Level 26'], ['script', 'Signwriter', 'epic', 'Level 34'],
  ['mono', 'Terminal', 'rare', '35% accuracy'], ['wide', 'Wide Load', 'rare', '15 m/s strafe'], ['marker', 'Marker', 'epic', 'Win 3 modes'],
];
const plain = (part: Part, id: string, name: string, tier: Tier, lock?: string, more: Partial<Thing> = {}): Thing => ({ key: id, part, id, name, tier, own: !lock, on: false, ...(lock ? { lock } : {}), ...more });
const tierOf = (r: string): Tier => (r === 'rare' ? 'rare' : r === 'epic' ? 'epic' : r === 'legendary' ? 'legendary' : 'common');
const box = (id: string, name: string) => ({ box: { id, name, price: 100 } });

const BASE: Record<LockerTab, Shelf[]> = {
  robot: [
    { id: 'body', shape: 'tall', asIs: true, things: [
      plain('body', 'body.classic', 'Classic', 'common', undefined, { keep: true }),
      plain('body', 'body.dart', 'Dart', 'common', undefined, { keep: true, art: dart }),
      plain('body', 'body.chunk', 'Chunk', 'common', undefined, { keep: true, art: chunk }),
      plain('body', 'body.crumb', 'Crumb', 'rare', '5 matches', { keep: true, art: crumb }),
    ] },
    shelf('dye', { shape: 'bust' }),
  ],
  name: [
    { id: 'nameFont', shape: 'flat', asIs: true, things: FONTS.map(([id, name, tier, lock]) => ({ ...plain('nameFont', `namefont.${id}`, name, tier, lock, { keep: true }), tier: 'common' as Tier })) },
    { id: 'nameColor', shape: 'paint', asIs: true, things: NAME_COLORS.filter((c) => c.source.type !== 'admin').map((c) => plain('nameColor', c.id, c.name, 'common', c.source.type === 'level' && c.source.level > 13 ? how(c.source) : undefined, { keep: true, color: c.color, ...(c.source.type === 'credits' ? { own: false, price: c.source.price } : {}) })) },
  ],
  card: [
    { id: 'card', label: 'Back', shape: 'sheet', things: CARD_STYLES.map((c) => plain('card', c.id, c.name, tierOf(c.rarity), c.source.type === 'default' || HAVE.has(c.id) ? undefined : how(c.source), { keep: true })) },
    { id: 'cardBorder', label: 'Border', shape: 'sheet', things: [['stitch', 'Saddle Stitch', 'common'], ['film', 'Film Strip', 'common', 'Win 5 matches'], ['fuse', 'Lit Fuse', 'rare', '10 double kills'], ['ruler', 'Steel Rule', 'rare', 'Level 22']].map(([id, n, r, l]) => plain('cardBorder', `border.${id}`, n, r as Tier, l)) },
    { id: 'cardFx', label: 'Effect', shape: 'sheet', things: [['none', 'No effect', 'common'], ['snow', 'Snowfall', 'rare', 'Level 13'], ['embers', 'Embers', 'rare', '50 kills in a day']].map(([id, n, r, l]) => plain('cardFx', `cardfx.${id}`, n, r as Tier, l, { keep: id === 'none' })) },
    { id: 'emblem', label: 'Emblem', shape: 'sheet', things: [['star', 'Star', 'common'], ['gear', 'Cog', 'common'], ['bolt', 'Bolt', 'common'], ['paw', 'Paw', 'common', 'Level 15']].map(([id, n, r, l]) => plain('emblem', `emblem.${id}`, n, r as Tier, l)) },
    { id: 'title', label: 'Title', shape: 'flat', things: TITLES.filter((t) => t.source.type !== 'admin').map((t) => plain('title', t.id, t.name, tierOf(t.rarity), t.source.type === 'default' || HAVE.has(t.id) ? undefined : t.blurb.replace(/\.$/, ''), { keep: t.id === 'title.none' })) },
    { id: 'pin', label: 'Badges', shape: 'flat', things: [['first', 'First kill'], ['week', 'Seven days'], ['triple', 'Triple kill', '3 kills in 4 s']].map(([id, n, l]) => plain('pin', `pin.${id}`, n, 'common', l)) },
    { id: 'stat', label: 'Numbers', shape: 'flat', things: ['Kills', 'Wins', 'Accuracy', 'Best streak', 'Matches', 'Kills per death'].map((n) => plain('stat', `stat.${n}`, n, 'common')) },
  ],
  hat: [shelf('hat', box('hat', 'Hat case'))],
  face: [shelf('face', box('accessory', 'Gear case'))],
  back: [shelf('back', box('accessory', 'Gear case'))],
  gun: [shelf('finish', box('weapon', 'Gun case'))],
  beam: [shelf('beam', box('weapon', 'Gun case'))],
  finisher: [shelf('finisher', box('taunt', 'Moves case'))],
  spawn: [shelf('spawn', box('taunt', 'Moves case'))],
  taunt: [shelf('emote', box('taunt', 'Moves case'))],
  intro: [shelf('intro', box('taunt', 'Moves case'))],
  parting: [shelf('parting', box('taunt', 'Moves case'))],
  car: [shelf('car')],
  voice: [{ id: 'announcer', shape: 'flat', things: [plain('announcer', 'announcer.legacy', 'Classic', 'common', undefined, { keep: true }), plain('announcer', 'announcer.kuon', 'Kuon', 'epic', 'Level 18', { keep: true })] }],
};
// The two that grow, as src/game/earned-looks.ts of the progression work has them.
const RANKED: Partial<Record<LockerTab, Shelf>> = {
  gun: { id: 'mark', shape: 'wide', things: [plain('mark', 'mark.coil', 'Coil Marks', 'epic', undefined, { ranks: { list: ['1 of 4', '2 of 4', '3 of 4', '4 of 4'].map((name) => ({ name, color: '#ff9a1a' })), have: 2, next: '500 kills' } })] },
  spawn: { id: 'trail', shape: 'wide', things: [plain('trail', 'trail.afterburner', 'Afterburner', 'epic', '15 m/s', { ranks: { list: [['Bronze', '#c4552a'], ['Silver', '#c4d4ea'], ['Gold', '#ffbd1f'], ['Author', '#8a52ff']].map(([name, color]) => ({ name, color })), have: 0, next: 'Strafe to 15 m/s' } })] },
};
for (const [tab, sh] of Object.entries(RANKED)) BASE[tab as LockerTab].unshift(sh);
const PINS = new Set(['pin.first', 'stat.Kills', 'stat.Wins', 'stat.Accuracy']);

export type LockerState = { worn: Partial<Record<Part, string>>; bought: ReadonlySet<string>; gone: Record<string, number>; coins: number };
const COPIES: Record<string, number> = { 'hat.viking': 2, 'hat.beanie': 4, 'hat.cone': 2, 'gun.toxic': 3, 'rail.ember': 2, 'back.pack': 3 };

function spares(things: readonly Thing[]): Spares | null {
  const tiers = new Map<Tier, number>();
  let count = 0;
  let coins = 0;
  for (const t of things) {
    const n = (t.copies ?? 1) - 1;
    if (n < 1 || t.salvage === undefined) continue;
    count += n;
    coins += n * t.salvage;
    tiers.set(t.tier, (tiers.get(t.tier) ?? 0) + n);
  }
  return count ? { count, coins, tiers: [...tiers] } : null;
}

export function lockerData(s: LockerState): LockerData {
  const mark = (t: Thing): Thing => {
    const had = t.own || s.bought.has(t.key) ? (COPIES[t.id] ?? 1) : 0;
    const copies = had - (s.gone[t.key] ?? 0);
    const own = copies > 0;
    return { ...t, own, copies, salvage: own && t.sell ? SALVAGE[t.tier] : undefined, ...(own || t.price || t.lock ? {} : { price: PRICE[t.tier] }), ...(own ? { price: undefined } : {}), on: s.worn[t.part] === t.id || PINS.has(t.id) };
  };
  const shelves = Object.fromEntries(Object.entries(BASE).map(([tab, list]) => [tab, list.map((sh) => ({ ...sh, things: sh.things.map(mark) }))])) as unknown as LockerData['shelves'];
  const item = (p: ItemSlot) => (s.worn[p] ? { [p]: { d: s.worn[p] } } : {});
  return {
    name: 'biscuit',
    nameFont: s.worn.nameFont,
    nameColor: NAME_COLORS.find((c) => c.id === s.worn.nameColor)?.color ?? '#c7e0ff',
    coins: s.coins,
    you: { color: YOU.color, body: s.worn.body, items: { ...item('hat'), ...item('face'), ...item('back'), ...item('finish'), ...item('dye') } },
    shelves,
    market: true,
    trades: true,
    spares: spares(Object.values(shelves).flatMap((l) => l.flatMap((sh) => sh.things))),
  };
}
