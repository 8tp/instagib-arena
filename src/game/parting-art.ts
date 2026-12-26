// The pictures the Parting Shots are made of (scripts/parting-art.mjs). What somebody in the room
// wears is fetched as they come in (`readyParting`), so it is there with the hit.
import type { PartingKind } from './parting';

const FILES = (import.meta.env?.MODE ? import.meta.glob('../assets/parting/art/*.webp', { eager: true, query: '?url&no-inline', import: 'default' }) : {}) as Record<string, string>;
export const partingArt = (name: string): string => FILES[`../assets/parting/art/${name}.webp`] ?? '';

const ART: Partial<Record<PartingKind, readonly string[]>> = {
  splat: ['splat-a', 'splat-b', 'film-a', 'film-b'],
  frostbite: ['frost'],
  signal: ['snow'],
  denied: ['ink'],
  ducks: ['duck-a', 'duck-b', 'duck-c'],
  swallowed: ['swirl'],
  curtains: ['curtain'],
};
const kept = new Map<string, HTMLImageElement>(); // (or the browser may let go of them)

export function readyParting(kind: PartingKind): Promise<unknown> {
  return Promise.all((ART[kind] ?? []).map((name) => {
    let img = kept.get(name);
    if (!img) {
      kept.set(name, (img = new Image()));
      img.src = partingArt(name);
    }
    return img.decode().catch(() => undefined);
  }));
}
