// How much the 3D may do, said by the settings before any of it is loaded.
// game/fx-level.ts hears it when it comes.
export type FxNow = { reducedEffects: boolean; lowSpec: boolean };
let now: FxNow = { reducedEffects: false, lowSpec: false };
let tell: ((v: FxNow) => void) | null = null;

export function setFxNow(v: FxNow): void {
  now = v;
  tell?.(v);
}
export function onFxNow(f: (v: FxNow) => void): void {
  tell = f;
  f(now);
}
