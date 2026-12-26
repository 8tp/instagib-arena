// Three looks to start from (Settings, Video). Each is only a handful of settings at once:
// everything stays free to change afterwards, and what is yours (colors, crosshair, keys)
// is never touched. Nobody sees more of an enemy with any of them.
import type { Settings } from '../app-types';

export type LookId = 'pretty' | 'clean' | 'fast';
const FULL = { lowSpec: false, plainWater: false, mapStyle: undefined, bloom: true, bloomIntensity: 0.8, shadows: true, antialias: true, vignette: true, beamWidth: undefined, push: undefined, otherShots: undefined, killFx: undefined } as const satisfies Partial<Settings>;
const LOOKS: Record<LookId, Partial<Settings>> = {
  pretty: FULL,
  clean: { ...FULL, mapStyle: 'flat', bloom: false, vignette: false, beamWidth: 0.6, push: 'off' },
  fast: { ...FULL, lowSpec: true, mapStyle: 'flat', otherShots: 'less', killFx: 'less' },
};
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

export function withLook(s: Settings, id: LookId): Settings {
  const resolutionScale = id === 'fast' ? Math.min(s.resolutionScale, 0.85) : Math.max(s.resolutionScale, 1);
  return { ...s, ...LOOKS[id], resolutionScale };
}

// The one these settings are, if any. Fast mode turns the effects off itself, so what
// they are set to doesn't count there.
export function lookOf(s: Settings): LookId | null {
  const same = (id: LookId) => (Object.keys(LOOKS[id]) as (keyof Settings)[]).every((k) => {
    if (id === 'fast' && ['plainWater', 'bloom', 'bloomIntensity', 'shadows', 'antialias', 'vignette'].includes(k)) return true;
    return (s[k] ?? FULL[k as keyof typeof FULL]) === (LOOKS[id][k] ?? FULL[k as keyof typeof FULL]);
  });
  return LOOK_IDS.find(same) ?? null;
}
