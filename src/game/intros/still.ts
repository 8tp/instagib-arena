// The pictures of the intros and the Parting Shots, made once by scripts/intro-pictures.mjs and
// scripts/parting-pictures.mjs: one for a tile, and one sheet of moments that goes by like a film.
// (No vite, no pictures: the tests run in plain node.)
const FILES = (import.meta.env?.MODE ? import.meta.glob('../../assets/{intros,parting}/**/*.webp', { eager: true, query: '?url&no-inline', import: 'default' }) : {}) as Record<string, string>;
const FOLDER: Record<string, string> = { intro: 'intros', parting: 'parting' }; // by slot
function file(dir: string, id: string): string | null {
  const [slot, name] = id.split('.');
  return (FOLDER[slot] && FILES[`../../assets/${FOLDER[slot]}/${dir}${name}.webp`]) || null;
}

export const stillOf = (id: string): string | null => file('', id); // 16:9
export const filmOf = (id: string): string | null => file('film/', id);
/** The sheet: `grid` by `grid` moments, row by row, `sec` in all; the last one stays a while. */
export const FILM = { grid: 5, stay: 0.7 } as const;
export const filmSec = (id: string): number => (id.startsWith('parting.') ? 1.5 : 2.6);
