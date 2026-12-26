// The kit's typefaces for things drawn on a canvas. Read from the kit's own
// variables, so a change of font there changes these too. Read once: every read makes
// the browser work out the whole page's styles first, and that in the middle of a match.
const known = new Map<string, string>();
export function kitFont(which: 'big' | 'text' = 'text'): string {
  const had = known.get(which);
  if (had) return had;
  const el = document.querySelector('.k') ?? document.documentElement;
  const v = getComputedStyle(el).getPropertyValue(which === 'big' ? '--k-font-big' : '--k-font').trim();
  if (v) known.set(which, v);
  return v || 'sans-serif';
}
export async function kitFontReady(which: 'big' | 'text' = 'text', sample = 'Aa1'): Promise<void> {
  await document.fonts?.load(`700 64px ${kitFont(which)}`, sample).catch(() => undefined);
}
