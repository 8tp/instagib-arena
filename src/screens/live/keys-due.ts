// Who sees the keys before a match: the first three that begin in this browser, unless
// the server knows of matches from elsewhere. KeyRow.tsx shows them and counts.
const KEY = 'instagib-matches'; // begun here
const ENOUGH = 3;

let begun: number | null = null; // kept here too: storage can be blocked
let asked = 0; // questions on their way
const heard = new Set<() => void>();
const tell = () => { for (const fn of heard) fn(); };
export const onKeysDue = (fn: () => void): (() => void) => {
  heard.add(fn);
  return () => { heard.delete(fn); };
};

export function matchesHere(): number {
  if (begun !== null) return begun;
  try {
    begun = Number(localStorage.getItem(KEY)) || 0;
  } catch {
    begun = 0;
  }
  return begun;
}
function put(n: number) {
  begun = n;
  try {
    localStorage.setItem(KEY, String(n));
  } catch { /* storage blocked */ }
  tell();
}

export const keysDue = (): boolean => !asked && matchesHere() < ENOUGH;

// One really began. Which one it was here: 1 is the very first.
export function matchBegan(): number {
  const n = matchesHere() + 1;
  if (n <= ENOUGH) put(n);
  return n;
}

// Somebody the server knows: more matches there than here means they know the keys.
export async function askCareer(ask: () => Promise<number>): Promise<void> {
  if (matchesHere() >= ENOUGH) return;
  asked++;
  tell();
  const games = await ask().catch(() => 0);
  asked--;
  if (games > matchesHere()) put(ENOUGH);
  else tell();
}
