// Checking past rounds (docs/casino.md, "Fair"). This browser writes down which secret number
// was promised, by its hash, before a round is played; once the number is shown, it plays the
// round again and compares.
import { apiFetch } from '../../backend';
import { addPromise, checkRound, type Promised } from '../../game/casino/check';
import type { CasinoFair, CasinoPast, CasinoPastRound } from '../../game/casino/protocol';
import type { GameId } from '../../game/casino/rules';
import { get } from '../live/ask';

const KEY = 'instagib-casino-promised:';
const KEPT = 200;
const read = (who: string): Promised[] => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY + who) ?? '[]') as unknown;
    return Array.isArray(list) ? (list as Promised[]) : [];
  } catch { return []; }
};
const write = (who: string, list: readonly Promised[]) => { try { localStorage.setItem(KEY + who, JSON.stringify(list.slice(-KEPT))); } catch { /* then those rounds are only played again */ } };
const me = async (): Promise<string | null> => (await get<{ user?: { username: string } }>('/api/auth/me'))?.user?.username ?? null;

// When somebody sits down: what is promised for the rounds to come.
export async function noteFair(): Promise<void> {
  const [who, fair] = await Promise.all([me(), get<CasinoFair>('/api/casino/fair')]);
  if (who && fair) write(who, addPromise(read(who), fair));
}

export const SHOWN = 6;
// The last ones of this game, the newest first.
export async function lastRounds(game: GameId): Promise<CasinoPast[] | null> {
  const mine: CasinoPast[] = [];
  let before = '';
  for (let i = 0; i < 4 && mine.length < SHOWN; i++) {
    const all = (await get<{ rounds: CasinoPast[] }>(`/api/casino/rounds${before}`))?.rounds;
    if (!all) return null;
    mine.push(...all.filter((r) => r.game === game));
    if (all.length < 50) break;
    before = `?before=${all.at(-1)!.n}`;
  }
  return mine.slice(0, SHOWN);
}

// 'waits': its number is still in use. 'again': the same when played again, but this browser
// had no promise yet.
export type Mark = 'waits' | 'same' | 'again' | 'off';
export async function markOf(n: number, who: string | null): Promise<Mark | null> {
  const r = await get<CasinoPastRound>(`/api/casino/rounds/${n}`);
  if (!r) return null;
  const c = await checkRound(r, who ? read(who) : []);
  if (!c) return 'waits';
  return !c.round || c.promised === false ? 'off' : c.promised ? 'same' : 'again';
}
export const marksOf = async (rounds: readonly CasinoPast[]): Promise<(Mark | null)[]> => { const who = await me(); return Promise.all(rounds.map((r) => markOf(r.n, who))); };

// The number in use is shown, and the next one, promised long ago, takes its place.
export async function showNumber(): Promise<'ok' | 'open' | 'away'> {
  try {
    const r = await apiFetch('/api/casino/fair', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (r.status === 409) return 'open';
    if (!r.ok) return 'away';
    const { now } = (await r.json()) as { now: CasinoFair };
    const who = await me();
    if (who) write(who, addPromise(read(who), now));
    return 'ok';
  } catch { return 'away'; }
}
