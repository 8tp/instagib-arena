// The pictures of the intros, made once by scripts/intro-pictures.mjs: one for a tile, and one
// sheet of moments that goes by like a film.
// (No vite, no pictures: the tests run in plain node.)
const FILES = (import.meta.env?.MODE ? import.meta.glob('../../assets/intros/**/*.webp', { eager: true, query: '?url&no-inline', import: 'default' }) : {}) as Record<string, string>;
const file = (dir: string, id: string): string | null => (id.startsWith('intro.') && FILES[`../../assets/intros/${dir}${id.slice(6)}.webp`]) || null;

export const introStill = (id: string): string | null => file('', id); // 16:9
export const introFilm = (id: string): string | null => file('film/', id);
/** The sheet: `grid` by `grid` moments, row by row, `sec` in all; the last one stays a while. */
export const FILM = { grid: 5, sec: 2.6, stay: 0.7 } as const;
