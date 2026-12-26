// Looks -> the legacy per-slot ids, without three.js: the menu and the line to
// the server need them before the game is there. (The rest: look-runtime.ts.)
import {
  DEFAULT_CARD,
  DEFAULT_EMOTE,
  DEFAULT_KILL_EFFECT,
  DEFAULT_NAME_COLOR,
  DEFAULT_RAIL_COLOR,
  DEFAULT_RAILGUN_FINISH,
  DEFAULT_SPAWN_EFFECT,
  DEFAULT_TITLE,
  UNUSUALS,
  isCard,
  isEmote,
  isHat,
  isKillEffectStyle,
  isNameColor,
  isRailColor,
  isRailgunFinish,
  isSpawnEffect,
  isTitle,
} from './cosmetics';
import { UNUSUAL_EFFECTS, type Loadout, type Look } from './items/types';
import type { Settings } from '../app-types';

// ── Looks → legacy ids ───────────────────────────────────────────────────────
export type LegacyCosmetics = {
  hat: string;
  unusual: string;
  killEffect: string;
  railColor: string;
  railgunFinish: string;
  card: string;
  emote: string;
  nameColor: string;
  spawnEffect: string;
  title: string;
};

// The legacy `unusual.*` id whose emitter kind matches a v3 effect id ('fx.embers'),
// or 'unusual.none' when the old renderer has no such kind.
export function effectToLegacyUnusual(effectId: string | undefined): string {
  if (!effectId) return 'unusual.none';
  const kind = UNUSUAL_EFFECTS.find((e) => e.id === effectId)?.kind;
  if (!kind) return 'unusual.none';
  return UNUSUALS.find((u) => u.kind === kind)?.id ?? 'unusual.none';
}

export function effectKind(effectId: string | undefined): string | null {
  if (!effectId) return null;
  return UNUSUAL_EFFECTS.find((e) => e.id === effectId)?.kind ?? null;
}

const pick = (look: Look | undefined, ok: (id: string) => boolean, fallback: string): string =>
  look && ok(look.d) ? look.d : fallback;

export function looksToLegacy(looks: Loadout | undefined): LegacyCosmetics {
  const l = looks ?? {};
  return {
    hat: pick(l.hat, isHat, 'hat.none'),
    unusual: effectToLegacyUnusual(l.hat?.e),
    killEffect: pick(l.finisher, isKillEffectStyle, DEFAULT_KILL_EFFECT),
    railColor: pick(l.beam, isRailColor, DEFAULT_RAIL_COLOR),
    railgunFinish: pick(l.finish, isRailgunFinish, DEFAULT_RAILGUN_FINISH),
    card: pick(l.card, isCard, DEFAULT_CARD),
    emote: pick(l.emote, isEmote, DEFAULT_EMOTE),
    nameColor: pick(l.nameColor, isNameColor, DEFAULT_NAME_COLOR),
    spawnEffect: pick(l.spawn, isSpawnEffect, DEFAULT_SPAWN_EFFECT),
    title: pick(l.title, isTitle, DEFAULT_TITLE),
  };
}

// What a RemotePlayer draws from: the legacy-shaped ids (validated, so a stale
// or forged look can never break rendering) plus the raw Looks for the parts
// the legacy ids can't express (face/back gear, sheen, effect kinds).
export type ResolvedCosmetics = LegacyCosmetics & { looks: Loadout };
export function resolveCosmetics(looks: Loadout): ResolvedCosmetics {
  return { ...looksToLegacy(looks), looks };
}

// Keep the legacy per-slot Settings fields in step with `looks` (the hub writes
// `looks`; un-migrated consumers still read the old ids). No-op without looks.
export function withLegacyFromLooks(s: Settings): Settings {
  if (!s.looks) return s;
  const l = looksToLegacy(s.looks);
  const same =
    s.hat === l.hat && s.unusual === l.unusual && s.killEffect === l.killEffect &&
    s.railColor === l.railColor && s.railgunFinish === l.railgunFinish && s.card === l.card &&
    s.emote === l.emote && s.nameColor === l.nameColor && s.spawnEffect === l.spawnEffect &&
    s.title === l.title;
  if (same) return s;
  return {
    ...s,
    hat: l.hat,
    unusual: l.unusual,
    killEffect: l.killEffect as Settings['killEffect'],
    railColor: l.railColor,
    railgunFinish: l.railgunFinish,
    card: l.card,
    emote: l.emote,
    nameColor: l.nameColor,
    spawnEffect: l.spawnEffect,
    title: l.title,
  };
}
