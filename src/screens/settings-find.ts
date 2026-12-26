// The search on the settings page: plain words, as people say them ("too bright", "cant see
// enemies", "lag"), against what every row is called and what else it is called.
import type { SettingGroup, SettingRow } from './settings-rows';

// Words that say nothing about which setting it is.
const FILLER = new Set('a an the my your its it is are be i im me we you to too in of on so very really when how do does dont not no can cant cannot why get make change turn set want way there with for and or show see much more off up'.split(' '));
const wordsOf = (q: string) => q.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// A short one has to begin a word: "cs" is no part of "graphics".
const has = (text: string, w: string) => (w.length > 3 ? text.includes(w) || (w.endsWith('s') && text.includes(w.slice(0, -1))) : ` ${text}`.includes(` ${w}`));

// Every word; else every word that says something; else the rows with the most of them.
export function matches<R extends { text: string }>(rows: readonly R[], q: string): R[] {
  const all = wordsOf(q);
  if (!all.length) return [];
  const full = rows.filter((r) => all.every((w) => has(r.text, w)));
  if (full.length) return full;
  const some = all.filter((w) => !FILLER.has(w));
  if (!some.length) return [];
  const points = rows.map((r) => some.filter((w) => has(r.text, w)).length);
  const most = Math.max(...points);
  return most ? rows.filter((_, i) => points[i] === most) : [];
}

export const textOf = (tab: string, g: SettingGroup, r: SettingRow) => `${tab} ${g.title ?? ''} ${r.words}`.toLowerCase();
