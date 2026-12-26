// Graphics quality for players who never chose any: a tier from the GPU's name
// and the device's memory, once, and from then on whatever keeps the game
// smooth (game/auto-resolution.ts). Touching any graphics setting by hand ends
// it.

import type { Settings } from '../app-types';
import { DEFAULT_SETTINGS } from './codec';
import { machineGpu, machineTier, type GfxTier, type GpuClass } from './gpu';

type Graphics = Pick<Settings, (typeof KEYS)[number]>;

const KEYS = ['resolutionScale', 'lowSpec', 'plainWater', 'bloom', 'shadows', 'antialias', 'vignette'] as const;
export const GRAPHICS: readonly string[] = KEYS;

export function graphicsOf(s: Settings): Graphics {
  return Object.fromEntries(KEYS.map((k) => [k, s[k]])) as Graphics;
}

const FULL = graphicsOf(DEFAULT_SETTINGS);
const TIERS: Record<GfxTier, Graphics> = {
  full: FULL,
  medium: { ...FULL, bloom: false, shadows: false, vignette: false },
  low: { ...FULL, lowSpec: true, resolutionScale: 0.85 },
  lowest: { ...FULL, lowSpec: true, resolutionScale: 0.6 },
};

// This machine's own pick. Only one without a graphics chip starts on 'lowest'
// (gpu.ts): it gets plain water as well.
function pick(s: Settings, tier: GfxTier): Settings {
  return { ...s, ...TIERS[tier], plainWater: tier === 'lowest', gfxAuto: true };
}
// A saved choice of the game's own from before plain water, or from when the
// browser had no graphics chip to use and now has one (or the other way round).
const outdated = (s: Settings, tier: GfxTier) => !!s.gfxAuto && s.plainWater !== (tier === 'lowest');

const sameGraphics = (a: Settings, b: Settings) => KEYS.every((k) => a[k] === b[k]);

// Keeps `gfxAuto` honest on every settings change (`prev` null: just loaded).
// Settings from before it existed count as automatic when their graphics are
// still the defaults, which the game saved for everyone on their first visit.
export function settleGraphics(prev: Settings | null, next: Settings, tier: () => GfxTier = machineTier): Settings {
  if (next.gfxAuto === undefined && !sameGraphics(next, DEFAULT_SETTINGS)) return { ...next, gfxAuto: false };
  if (next.gfxAuto === undefined || (!prev && next.gfxAuto)) {
    const t = tier();
    if (next.gfxAuto && !outdated(next, t)) return next;
    // Hands on the gun cost such a machine a quarter of a frame: off to begin
    // with. Only here, so whoever switches them on keeps them.
    return { ...pick(next, t), showHands: next.showHands && (!!prev || t !== 'lowest') };
  }
  if (prev?.gfxAuto && next.gfxAuto && !sameGraphics(prev, next)) return { ...next, gfxAuto: false };
  return next;
}

// Hand quality back to the game.
export function autoGraphics(s: Settings): Settings {
  return { ...s, ...FULL, gfxAuto: undefined };
}

// The next tier down for an automatic player whose match needed far fewer
// pixels to run smoothly. A gaming GPU was only busy with something else.
export function lowerTier(s: Settings, gpu: GpuClass = machineGpu()): Settings {
  if (!s.gfxAuto || gpu === 'capable') return s;
  const order: GfxTier[] = ['full', 'medium', 'low', 'lowest'];
  const at = order.findIndex((t) => KEYS.every((k) => TIERS[t][k] === s[k]));
  const next = order[at + 1];
  return at < 0 || !next ? s : { ...s, ...TIERS[next] };
}
