// Looks runtime (economy v3): everything the game-side needs to turn a compact
// `Loadout` (slot → Look) into what the renderers consume, in one place.
//
//   • looksToLegacy   Looks → the legacy per-slot Settings ids (kept in sync so
//                     un-migrated consumers still work)
//   • resolveCosmetics  a Loadout → the legacy-shaped ids a RemotePlayer draws
//   • BodyGear        the worn gear (hat now; face/back when WornGear lands)
//   • RailgunV3       the optional killstreak/strange setters on a railgun model
//   • vfxHooks        seams for the VFX track (TauntAura / KillstreakEyes)
import * as THREE from 'three';
import { effectKind, looksToLegacy } from './look-legacy';
import { WornHat } from './hats';
import { unusualKindOf } from './wearables';
import { bodyOfLooks } from './character/robots/registry';
import { HeelTrail, trailRank } from './character/heel-trail';
import { coilMarks } from './gun/coil-marks';
import {
  DEFAULT_EMOTE,
  DEFAULT_KILL_EFFECT,
  UNUSUALS,
  emoteById,
  cardById,
  killEffectById,
  nameColorById,
  titleById,
  type UnusualKind,
  isEmote,
  isHat,
} from './cosmetics';
import { ITEM_DEFS } from './items/catalog';
import { ITEM_SLOTS, UNUSUAL_EFFECTS, strangeRank, type ItemSlot, type Loadout, type Look } from './items/types';
import { UnusualEffect, unusualKindForEffect } from './fx/unusuals';
import { TauntAura } from './fx/taunt-aura';
import { KillstreakEyes } from './fx/killstreak-eyes';
import { isEmoteKind, type AnyEmoteKind } from './emotes';

export * from './look-legacy';

// ── Kit summary (killcam card / Play of the Match title) ─────────────────────
// What an on-screen card says about a player's setup: their gun with its
// qualities ("Blazing Streak Wyrmfang"), their finisher, title and card
// style. `strangeKills` (only known for your own strange gun) adds the Strange
// rank + counter. Cosmetic text only.
export type KitInfo = {
  weapon: string; // e.g. 'String Lights Hot Streak Wyrmfang' (or 'Railgun')
  weaponKills?: number; // the strange counter, when known
  finisher: string; // '' for the default finisher
  title: string; // '' = none
  cardBg: string; // CSS background of the equipped playercard
  cardAccent: string;
  nameColor: string; // CSS colour of the name
};

export function kitInfo(looks: Loadout | undefined, strangeKills?: number | null): KitInfo {
  const l = looks ?? {};
  const fin = l.finish;
  const def = fin ? ITEM_DEFS.find((d) => d.id === fin.d) : undefined;
  const base = def && !def.default ? def.name : 'Railgun';
  const parts: string[] = [];
  const kills = typeof strangeKills === 'number' ? strangeKills : undefined;
  if (kills !== undefined) parts.push(strangeRank(kills));
  if (fin?.f) parts.push('String Lights');
  if (fin?.k) parts.push('Blazing Streak');
  else if (fin?.s) parts.push('Hot Streak');
  const legacy = looksToLegacy(l);
  const card = cardById(legacy.card);
  const finisher = legacy.killEffect === DEFAULT_KILL_EFFECT ? '' : killEffectById(legacy.killEffect).name;
  return {
    weapon: [...parts, base].join(' '),
    weaponKills: kills,
    finisher,
    title: titleById(legacy.title).text,
    cardBg: card.bg,
    cardAccent: card.accent,
    nameColor: nameColorById(legacy.nameColor).color,
  };
}

// ── Loadout tokens ───────────────────────────────────────────────────────────
// What `{type:'loadout', uids}` carries: per slot the equipped instance uid, or
// `def:<id>` for a default/entitlement (the server drops anything unowned).
export function loadoutTokens(looks: Loadout | undefined, uids: Partial<Record<ItemSlot, string>> | undefined): string[] {
  const out: string[] = [];
  for (const slot of ITEM_SLOTS) {
    const uid = uids?.[slot];
    if (uid) out.push(uid);
    else if (looks?.[slot]?.d) out.push(`def:${looks[slot]!.d}`);
  }
  return out;
}

// ── Emote → clip kind ────────────────────────────────────────────────────────
// The clip kind of a Look's emote def (unknown → the default cheer).
export function emoteKindOfLook(look: Look | undefined): AnyEmoteKind {
  const kind = emoteById(look && isEmote(look.d) ? look.d : DEFAULT_EMOTE).kind as string;
  return isEmoteKind(kind) ? kind : 'cheer';
}

// ── Worn gear ────────────────────────────────────────────────────────────────
// Adapter over the head-socket wearables. Today: the legacy WornHat (glTF hats
// + Unusual crown). When the wearables track lands (`WornGear` in
// src/game/wearables: setLook(slot, look), setUnusual(kind), update, dispose)
// only this class's internals change — every caller already goes through it.
export class BodyGear {
  // WornHat wraps T3's WornGear (hat + face + back + unusual, capes, festive,
  // tint); the legacy id path (setLegacy) still goes through WornHat.
  private hat: WornHat;
  private trail: HeelTrail | null = null;
  constructor(headTop: THREE.Object3D) {
    this.hat = new WornHat(headTop);
  }
  setLook(slot: 'hat' | 'face' | 'back', look: Look | undefined, inTurn = false): void {
    const gear = this.hat.gear;
    if (!gear) {
      if (slot === 'hat') void this.hat.setHat(look && isHat(look.d) ? look.d : 'hat.none');
      return;
    }
    gear.setLook(slot, look ?? null, inTurn);
    if (slot === 'hat') gear.setUnusual(unusualKindForEffect(look?.e) ?? unusualKindOf(look ?? null));
  }
  setLegacy(hatId: string, unusualId: string): void {
    // Straight to the gear: setLook bypasses WornHat's id dedupe, so going through
    // setHat here could skip a hat that setLook had since replaced.
    const gear = this.hat.gear;
    if (gear) gear.setLook('hat', hatId && hatId !== 'hat.none' ? { d: hatId } : null);
    else void this.hat.setHat(hatId);
    this.hat.setUnusual(unusualId);
  }
  // The whole loadout, robot included. `inTurn`: during a match, built one piece a frame.
  setLooks(looks: Loadout, inTurn = false): void {
    void this.hat.gear?.character.setBody(bodyOfLooks(looks));
    this.setLook('hat', looks.hat, inTurn);
    this.setLook('face', looks.face, inTurn);
    this.setLook('back', looks.back, inTurn);
    // `trail` is an earned slot (items/types.ts, progression's list).
    const rank = trailRank(looks.trail);
    if (rank !== (this.trail?.rank ?? 0)) {
      this.trail?.dispose();
      const ch = this.hat.gear?.character;
      this.trail = rank && ch ? new HeelTrail(ch, rank) : null;
    }
  }
  // Seen from near by: finer items. Built ahead one by one (false = all there).
  setClose(on: boolean): void {
    this.hat.gear?.setClose(on);
  }
  warmClose(until: number): boolean {
    return this.hat.gear?.warmClose(until) ?? false;
  }
  // How tall the hat makes them, standing (0 = not built yet).
  headTopY(): number {
    return this.hat.gear?.headTopY() ?? 0;
  }
  update(dt: number): void {
    this.hat.update(dt);
    this.trail?.update(dt);
  }
  dispose(): void {
    this.hat.dispose();
    this.trail?.dispose();
  }
}

// ── Railgun v3 setters (owned by the VFX track) ──────────────────────────────
// Optional so this compiles before they merge; call sites use `?.`.
export type RailgunV3 = {
  setStreak?: (n: number) => void;
  setKillstreak?: (sheen: string | undefined, ksEffect: string | undefined) => void;
  setFestive?: (on: boolean) => void;
  setStrangeKills?: (kills: number | null) => void;
  setMarks?: (n: number) => void;
  visible?: boolean;
};
export const asV3 = (o: unknown): RailgunV3 => (o ?? {}) as RailgunV3;

// `looks` = everything they wear: `mark` is an earned slot, like `trail`.
export function applyFinishLook(gun: unknown, look: Look | undefined, looks?: Loadout): void {
  const g = asV3(gun);
  g.setKillstreak?.(look?.s, look?.k);
  g.setFestive?.(!!look?.f);
  g.setMarks?.(coilMarks((looks as { mark?: Look } | undefined)?.mark));
}

// ── VFX seams ────────────────────────────────────────────────────────────────
export type TauntAuraLike = {
  group: THREE.Object3D;
  update(dt: number): void;
  dispose(): void;
  // The VFX track's whole-body TauntAura: parented on the character root and
  // started for the emote's length (the legacy crown emitter has neither).
  start?(seconds: number): void;
  stop?(): void;
};
export type EyesLike = {
  setActive(on: boolean): void;
  setStreak?(n: number): void;
  update?(dt: number): void;
  dispose(): void;
};
export const vfxHooks: {
  createTauntAura?: (effectKind: string) => TauntAuraLike | null;
  createKillstreakEyes?: (headTop: THREE.Object3D, ksEffect: string) => EyesLike | null;
} = {};

// VFX track wiring: the whole-body taunt aura and the killstreak eyes.
vfxHooks.createTauntAura = (effectKind) => {
  const kind = unusualKindForEffect(UNUSUAL_EFFECTS.find((e) => e.kind === effectKind)?.id);
  if (!kind) return null;
  const a = new TauntAura(kind);
  return { group: a.group, update: (dt) => a.update(dt), dispose: () => a.dispose(), start: (sec) => a.start(sec), stop: () => a.stop() };
};
vfxHooks.createKillstreakEyes = (headTop, ksEffect) => {
  const e = new KillstreakEyes();
  e.setEffect(ksEffect);
  headTop.add(e.group);
  return {
    setActive: () => {},
    setStreak: (n) => e.setStreak(n),
    update: (dt) => e.update(dt),
    dispose: () => e.dispose(),
  };
};

// A taunt's effect aura: the VFX track's TauntAura when the effect has one, else
// the existing Unusual emitter for kinds the old renderer knows.
export function createTauntAura(effectId: string | undefined): TauntAuraLike | null {
  const kind = effectKind(effectId);
  if (!kind) return null;
  const custom = vfxHooks.createTauntAura?.(kind);
  if (custom) return custom;
  if (!UNUSUALS.some((u) => u.kind === kind)) return null;
  const fx = new UnusualEffect(kind as Exclude<UnusualKind, 'none'>);
  return { group: fx.group, update: (dt) => fx.update(dt), dispose: () => fx.dispose() };
}
