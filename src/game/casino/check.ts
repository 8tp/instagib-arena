// Plays a past round again in the browser, from the secret number shown afterwards. Nothing
// is asked of the server here, and nothing it says now is taken for what it said then: the
// hash and the player's own number have to be the ones this browser wrote down before the
// round (addPromise() with every answer of /api/casino/fair, from sitting down on).
// How many coins a jackpot held is the one thing that can't be worked out again.
import { blockText, drawFrom, type Draw } from './fair';
import type { CasinoFair, CasinoPastRound } from './protocol';
import { playRound, type Played } from './rules';

const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (s: string) => new TextEncoder().encode(s);

export const hashOf = async (secret: string): Promise<string> => hex(await crypto.subtle.digest('SHA-256', bytes(secret)));
// The browser's HMAC does not answer at once, the rules want their numbers at once: so as
// many as a round can take, and twice as many should it ever need more.
export async function drawAgain<T>(secret: string, yours: string, n: number, play: (draw: Draw) => T): Promise<T> {
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  for (let many = 16; ; many *= 2) {
    const blocks = await Promise.all(Array.from({ length: many }, (_, i) => crypto.subtle.sign('HMAC', key, bytes(blockText(yours, n, i)))));
    try {
      return play(drawFrom((i) => {
        if (i >= many) throw new RangeError('more blocks');
        return new Uint8Array(blocks[i]);
      }));
    } catch (err) {
      if (!(err instanceof RangeError) || many >= 1024) throw err;
    }
  }
}

// From round `from` on, until the next one in the list.
export type Promised = { from: number; hash: string; yours: string };
export function addPromise(list: readonly Promised[], fair: Pick<CasinoFair, 'next' | 'hash' | 'yours'>): Promised[] {
  const last = list.at(-1);
  if (last && last.hash === fair.hash && last.yours === fair.yours) return [...list];
  return [...list.filter((p) => p.from < fair.next), { from: fair.next, hash: fair.hash, yours: fair.yours }];
}
export const promiseFor = (list: readonly Promised[], n: number): Promised | null => [...list].reverse().find((p) => p.from <= n) ?? null;

export type Checked = {
  promised: boolean | null; // the secret and the player's number are the ones written down before; null: this browser had none yet
  round: boolean; // it is the one shown
  played: Played;
};
export async function checkRound(r: CasinoPastRound, list: readonly Promised[]): Promise<Checked | null> {
  if (r.secret === null) return null;
  const promise = promiseFor(list, r.n);
  const promised = promise && (await hashOf(r.secret)) === promise.hash && r.yours === promise.yours;
  const played = await drawAgain(r.secret, r.yours, r.n, (draw) => playRound(draw, r.game, r.bet, { risk: r.risk, rows: r.rows, mines: r.mines }, r.moves));
  const same = played.done && played.staked === r.staked && played.won === r.won - r.jackpot * 100 && played.jackpot === r.jackpot > 0
    && JSON.stringify({ ...played.view, jackpot: undefined }) === JSON.stringify({ ...r.view, jackpot: undefined });
  return { promised, round: same, played };
}
