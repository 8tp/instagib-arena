// The name fonts for the labs, as src/ui/name-font.ts of the progression work
// loads them.
import { useEffect, useReducer, type CSSProperties } from 'react';

const FILES = import.meta.glob('../../assets/name-fonts/*.woff2', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const asked = new Set<string>();
const tell = new Set<() => void>();

export function nameFace(id: string | undefined): CSSProperties {
  const key = (id ?? '').replace('namefont.', '');
  const url = FILES[`../../assets/name-fonts/${key}.woff2`];
  if (!url) return {};
  if (!asked.has(key)) {
    asked.add(key);
    void new FontFace(`lab-${key}`, `url(${url})`, { weight: '100 900' }).load().then((f) => {
      document.fonts.add(f);
      tell.forEach((t) => t());
    });
  }
  return { fontFamily: `"lab-${key}", var(--k-font)` };
}

// Draws again when a font arrives.
export function useNameFaces(): void {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    tell.add(again);
    return () => void tell.delete(again);
  }, []);
}
