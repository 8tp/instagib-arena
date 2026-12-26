// A tab opened before a release still runs that release's client, and draws a map
// it has never heard of as Causeway, walls and all: whoever plays there is stuck.
// So a client says which maps it has ('hello', first on every connection it opens: the
// menu's and each match's), and is only put on those. One that says nothing is from
// before December 2026 and has these.
const BEFORE: ReadonlySet<string> = new Set(['causeway', 'reactor', 'lounge', 'nuketown', 'containeryard', 'derrick']);

const names = (raw: unknown[]): ReadonlySet<string> => new Set(raw.slice(0, 64).filter((x): x is string => typeof x === 'string' && x.length <= 32));

export function mapsKnown(raw?: unknown): ReadonlySet<string> {
  return Array.isArray(raw) ? names(raw) : BEFORE;
}

// The same for the modes that came later: a client that does not name King of the
// Hill is never put into one, and a room with such a client in it does not vote for it.
const FIRST_MODES: ReadonlySet<string> = new Set(['ffa', 'tdm', 'duel']);
export function modesKnown(raw?: unknown): ReadonlySet<string> {
  return Array.isArray(raw) ? new Set([...FIRST_MODES, ...names(raw)]) : FIRST_MODES;
}
