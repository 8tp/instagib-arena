// Server bots are called "BOT Vex" on the wire. No person's name can look like
// that (usernames have no spaces), so wherever a name turns up it says what it is.
// The name plate, scoreboard and kill feed draw the word as a small tag instead.
export const BOT_PREFIX = 'BOT ';

// "BOT Vex" → "Vex"; null for a person.
export function botShortName(name: string): string | null {
  return name.startsWith(BOT_PREFIX) ? name.slice(BOT_PREFIX.length) : null;
}
