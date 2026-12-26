// The one place a screen changes (<Screens />). With no motion set, the new
// screen simply replaces the old one. A motion gets both elements and may
// return a promise; the old screen stays mounted (and can't be used) until it
// settles or 400 ms pass, so a slow or broken animation never holds up the
// player.
export type ScreenMotion = (x: { from: string; to: string; old: HTMLElement; into: HTMLElement }) => void | Promise<unknown>;

let motion: ScreenMotion | null = null;
export const screenMotion = () => motion;
export function setScreenMotion(m: ScreenMotion | null) {
  motion = m;
}
