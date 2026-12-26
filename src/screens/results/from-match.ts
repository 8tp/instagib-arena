// What the results show, out of what the game and the server know. Only data, so
// the tests can read it.
import { worthOf } from '../worth';
import { botShortName } from '../../game/bot-name';
import { itemDef } from '../../game/items/catalog';
import { skinColorFor } from '../../game/character/skin';
import { bodyOfLooks } from '../../game/character/robots/registry';
import type { ItemSlot, Loadout } from '../../game/items/types';
import type { GameMode } from '../../game/constants';
import type { RankedResult } from '../../game/net';
import type { PlayerScore } from '../../game/types';
import type { ProgressionResp } from '../../app-types';
import type { RobotLook } from '../look';
import type { Gains, Rated } from './play';
import type { Match, Who } from './rules';

export type Ending = {
  mode: GameMode;
  scores: readonly PlayerScore[];
  sides: readonly [number, number] | null;
  winner: string | 0 | 1 | null | undefined; // undefined: nobody said, count
  left: PlayerScore | null; // the opponent who left a duel
};

export const lookOf = (name: string, looks: Loadout | undefined): RobotLook => ({ color: skinColorFor(name), who: name, body: bodyOfLooks(looks), items: looks ?? {} });

export function matchOf(e: Ending): Match {
  const who = (s: PlayerScore, left = false): Who => ({
    id: s.id, name: botShortName(s.name) ?? s.name, bot: s.bot, look: lookOf(s.name, s.looks), me: s.isLocal, side: s.team === 0 || s.team === 1 ? s.team : null,
    kills: s.frags, deaths: s.deaths, ...(left ? { left } : {}),
  });
  const teams = e.mode === 'tdm' || (e.mode === 'hill' && e.sides !== null);
  return {
    kind: teams ? 'teams' : e.mode === 'duel' ? 'duel' : 'ffa',
    ...(e.mode === 'hill' ? { points: true } : {}),
    players: [...e.scores.map((s) => who(s)), ...(e.left ? [who(e.left, true)] : [])],
    sides: teams ? e.sides : null,
    ...(e.winner === undefined ? {} : { winner: e.winner }),
  };
}

export function gainsOf(p: ProgressionResp): Gains {
  const { totalXp } = p.progression;
  const m = p.meter;
  const full = !!m?.cases; // it paid and starts again: show it full
  return {
    coins: p.creditsGained,
    xp: { from: Math.max(0, totalXp - p.xpGained), to: totalXp },
    ...(p.twice && { twice: p.twice }),
    meter: m ? { have: full ? m.of : m.have, of: m.of, counted: m.counted !== false } : null,
    box: p.saved !== false && (full || !!p.extraCases?.length || !!p.roadRewards?.some((s) => s.rewards.some((r) => r.type === 'case'))),
  };
}

// The new level's item, if there is a picture to be made of it.
const SHOWN: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['body', 'hat', 'face', 'back', 'finish', 'beam', 'finisher', 'spawn', 'emote']);
export function giftOf(p: ProgressionResp): { slot: ItemSlot; look: { d: string } } | null {
  if (!p.leveledUp) return null;
  for (const id of p.newUnlocks) {
    const d = itemDef(id);
    if (d && SHOWN.has(d.slot)) return { slot: d.slot, look: { d: id } };
  }
  return null;
}

// Your side of a ranked result. null: a guest was in it, nothing is rated.
export function ratedOf(r: RankedResult): Rated | null {
  const me = r.rating && (r.won ? r.rating.winner : r.rating.loser);
  return me && { from: me.rating - me.delta, to: me.rating, placement: me.placement ?? null, worth: worthOf(r.counts) };
}
