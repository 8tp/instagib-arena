// Who the bots are: eight names, each with one look, the same in public rooms
// (server/bots.ts) and solo (bots.ts). They show what everybody has from the first
// visit: the three free robots in an even mix, each in a free color of its own, about
// half with a plain Common or Uncommon hat or face item, and a few with such a Parting
// Shot. No effects, nothing that glows or changes the outline much, so a bot is as easy
// to see as a bare robot and rare things stay rare (tests/bot-looks.test.ts holds the
// list to that). Data only, client + server.
import { BOT_PREFIX, botShortName } from './bot-name';
import { bodyOf } from './bodies';
import { random } from './chance';
import type { Loadout } from './items/types';

export type BotLook = { name: string; looks: Loadout };
const CLASSIC = { d: 'body.classic' };
const CHUNK = { d: 'body.chunk' };
const DART = { d: 'body.dart' };

export const BOTS: readonly BotLook[] = [
  { name: 'Vex', looks: { body: CLASSIC, dye: { d: 'skin.volt' } } },
  { name: 'Vandal', looks: { body: CLASSIC, dye: { d: 'skin.magenta' }, hat: { d: 'hat.bandana' }, parting: { d: 'parting.splat' } } },
  { name: 'Pulse', looks: { body: CLASSIC, dye: { d: 'skin.sky' }, hat: { d: 'hat.headphones' }, parting: { d: 'parting.signal' } } },
  { name: 'Pyro', looks: { body: CHUNK, dye: { d: 'skin.amber' } } },
  { name: 'Echo', looks: { body: CHUNK, dye: { d: 'skin.blaze' }, parting: { d: 'parting.shattered' } } },
  { name: 'Frost', looks: { body: CHUNK, dye: { d: 'skin.cobalt' }, hat: { d: 'hat.beanie' }, parting: { d: 'parting.frostbite' } } },
  { name: 'Strafe', looks: { body: DART, dye: { d: 'skin.jade' } } },
  { name: 'Razor', looks: { body: DART, dye: { d: 'skin.violet' }, face: { d: 'face.aviators' } } },
];

// By short or full name ("Vex", "BOT Vex"); a name that is not on the list is a bare Classic.
export function looksOfBot(name: string): Loadout {
  const short = botShortName(name) ?? name;
  return BOTS.find((b) => b.name === short)?.looks ?? {};
}

// The next bot for a room where `taken` names are in use: any free one whose robot
// the bots there wear least, so three bots are three robots. Null when all are in.
export function nextBot(taken: ReadonlySet<string>): string | null {
  const here = (b: BotLook) => taken.has(b.name) || taken.has(BOT_PREFIX + b.name);
  const worn = (b: BotLook) => BOTS.filter((o) => here(o) && bodyOf(o.looks) === bodyOf(b.looks)).length;
  const free = BOTS.filter((b) => !here(b));
  const least = Math.min(...free.map(worn));
  const from = free.filter((b) => worn(b) === least);
  return from[Math.floor(random() * from.length)]?.name ?? null;
}
