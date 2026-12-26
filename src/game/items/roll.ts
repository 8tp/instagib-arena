// What comes out of a case, drawn with whatever numbers one is given: the server's own for
// a case you open, both players' for a battle (hub/battle.ts), and in the browser the
// same ones again to check it.
import { casePoolFor, vaultUnobtainables, type ItemDef } from './catalog';
import { CASES, DROP_EFFECTS, DROP_KS_EFFECTS, KS_SHEENS, QUALITY_ODDS, TIERS, type CaseDef, type ItemAttrs, type Quality, type Tier } from './types';

export type Rng = (maxExclusive: number) => number;

const PPM = 1_000_000;

export function caseDef(id: string): CaseDef | undefined {
  return CASES.find((c) => c.id === id);
}

export function poolFor(c: CaseDef): ItemDef[] {
  return casePoolFor(c.slots);
}

// Defs for a rolled tier; empty tier falls to the nearest LOWER tier that has
// items, then the nearest higher (catalog note).
export function defsForTier(c: CaseDef, tier: Tier, pool: ItemDef[]): { tier: Tier; defs: ItemDef[] } {
  const at = (t: Tier): ItemDef[] =>
    t === 'unobtainable' ? vaultUnobtainables().filter((d) => c.slots.includes(d.slot)) : pool.filter((d) => d.tier === t);
  const start = TIERS.indexOf(tier);
  for (let i = start; i >= 0; i--) {
    const defs = at(TIERS[i]);
    if (defs.length) return { tier: TIERS[i], defs };
  }
  for (let i = start + 1; i < TIERS.length; i++) {
    const defs = at(TIERS[i]);
    if (defs.length) return { tier: TIERS[i], defs };
  }
  return { tier, defs: [] };
}

export function rollTier(c: CaseDef, rng: Rng): Tier {
  const ppm = TIERS.map((t) => Math.round(c.odds[t] * PPM));
  const total = ppm.reduce((a, b) => a + b, 0);
  let r = rng(total);
  for (let i = 0; i < TIERS.length; i++) {
    if (r < ppm[i]) return TIERS[i];
    r -= ppm[i];
  }
  return TIERS[0];
}

const chance = (p: number, rng: Rng): boolean => rng(PPM) < Math.round(p * PPM);
const pick = <T>(list: readonly T[], rng: Rng): T => list[rng(list.length)];

export function rollQualities(def: ItemDef, tier: Tier, rng: Rng): { quality: Quality[]; attrs: ItemAttrs } {
  const quality: Quality[] = [];
  const attrs: ItemAttrs = {};
  if (def.slot === 'hat') {
    const p = TIERS.indexOf(tier) >= TIERS.indexOf('legendary') ? QUALITY_ODDS.unusualHatLegendaryPlus : QUALITY_ODDS.unusualHat;
    if (chance(p, rng)) {
      quality.push('unusual');
      attrs.effect = pick(DROP_EFFECTS, rng).id;
    }
  } else if (def.slot === 'emote') {
    if (chance(QUALITY_ODDS.unusualEmote, rng)) {
      quality.push('unusual');
      attrs.effect = pick(
        DROP_EFFECTS.filter((e) => e.taunt),
        rng,
      ).id;
    }
  } else if (def.slot === 'finish' || def.slot === 'beam' || def.slot === 'finisher') {
    if (chance(QUALITY_ODDS.strange, rng)) {
      quality.push('strange');
      attrs.kills = 0;
    }
    if (def.slot === 'finish') {
      const r = rng(PPM);
      if (r < Math.round(QUALITY_ODDS.professional * PPM)) {
        quality.push('killstreak', 'professional');
        attrs.sheen = pick(KS_SHEENS, rng).id;
        attrs.ksEffect = pick(DROP_KS_EFFECTS, rng).id;
      } else if (r < Math.round(QUALITY_ODDS.killstreak * PPM)) {
        quality.push('killstreak');
        attrs.sheen = pick(KS_SHEENS, rng).id;
      }
      attrs.seed = rng(1000);
    }
  }
  return { quality, attrs };
}

export type CaseRoll = { tier: Tier; def: ItemDef; quality: Quality[]; attrs: ItemAttrs };
// What one open is asked for: `avoid` = def ids not to repeat (early opens),
// `minTier` = the floor once a promise is due, `held` = def ids that get one
// second pick from the same tier.
export type RollRules = { avoid?: ReadonlySet<string>; minTier?: Tier; held?: ReadonlySet<string> };

export function rollCase(c: CaseDef, rng: Rng, rules: RollRules = {}): CaseRoll | null {
  const pool = poolFor(c);
  if (pool.length === 0) return null;
  let tier = rollTier(c, rng);
  if (rules.minTier && TIERS.indexOf(tier) < TIERS.indexOf(rules.minTier)) tier = rules.minTier;
  let rolled = defsForTier(c, tier, pool);
  if (rolled.defs.length === 0) return null;
  if (rules.avoid?.size) {
    // The rolled tier keeps its odds; only which item of it changes. A tier you
    // already hold in full moves UP to the next one with something new, or down
    // when nothing above has any (the only Relic of a case, rolled twice).
    const fresh = rolled.defs.filter((d) => !rules.avoid!.has(d.id));
    if (fresh.length) rolled = { tier: rolled.tier, defs: fresh };
    else {
      const at = TIERS.indexOf(rolled.tier);
      const floor = rules.minTier ? TIERS.indexOf(rules.minTier) : 0;
      for (const t of [...TIERS.slice(at + 1), ...TIERS.slice(floor, at).reverse()]) {
        if (c.odds[t] <= 0) continue;
        const defs = pool.filter((d) => d.tier === t && !rules.avoid!.has(d.id));
        if (defs.length === 0) continue;
        rolled = { tier: t, defs };
        break;
      }
    }
  }
  let def = pick(rolled.defs, rng);
  if (rules.held?.has(def.id)) def = pick(rolled.defs, rng); // the tier's odds don't move
  return { tier: rolled.tier, def, ...rollQualities(def, rolled.tier, rng) };
}
