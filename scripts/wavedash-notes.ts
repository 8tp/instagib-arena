// Prints the command that publishes a build on Wavedash with its update notes,
// made from src/game/whats-new.ts.
//
//   node --import tsx scripts/wavedash-notes.ts BUILD_ID

import { WHATS_NEW } from '../src/game/whats-new';

const quoted = (s: string): string => `"${s.replace(/["\\$`]/g, '\\$&')}"`;
const [v] = WHATS_NEW;
const lines = [
  `wavedash publish ${process.argv[2] ?? 'BUILD_ID'}`,
  `--title ${quoted(v.headline ?? v.title)}`,
  ...(v.summary ? [`--summary ${quoted(v.summary)}`] : []),
  ...(v.added ?? []).map((l) => `--added ${quoted(l)}`),
  ...(v.fixed ?? []).map((l) => `--fixed ${quoted(l)}`),
  ...(v.changed ?? []).map((l) => `--adjusted ${quoted(l)}`),
];
console.log(lines.join(' \\\n  '));
