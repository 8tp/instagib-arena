// What the games corner keeps (docs/casino.md): each player's numbers for fair rounds, how
// much they have lost today, open rounds, the book of finished ones, the jackpots, and the
// totals the staff page shows. Every function here is plain statements: whoever plays a
// round (casino.ts) puts them into one transaction with the coins.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { blockText, drawFrom, type Draw } from '../src/game/casino/fair';
import type { CasinoFair, CasinoPast, CasinoPastRound, CasinoSecret } from '../src/game/casino/protocol';
import { YOURS } from '../src/game/casino/protocol';
import { GAMES, playRound, type Choice, type GameId, type Move } from '../src/game/casino/rules';
import { SLOTS, type SlotId } from '../src/game/casino/slots';
import { CASINO } from '../src/game/economy-numbers';
import { pluck, q } from './economy';
import type { CornerLast } from './hub-corner';
import { sqlite } from './sqlite';
import { writeLater } from './write-buffer';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_casino_accounts (
  player_id   TEXT PRIMARY KEY,
  n           INTEGER NOT NULL DEFAULT 1, -- the number of the next round
  change      INTEGER NOT NULL DEFAULT 0, -- hundredths of a coin won that make no whole one yet
  day         INTEGER NOT NULL DEFAULT 0, -- days since 1970, UTC
  lost        INTEGER NOT NULL DEFAULT 0, -- on that day, in hundredths: bets minus wins
  lost_before INTEGER NOT NULL DEFAULT 0, -- on the day before it: a round belongs to the day it began
  secret      TEXT NOT NULL, -- in use since round from_n; shown to nobody before it is out of use
  then_secret TEXT NOT NULL, -- the one after it
  yours       TEXT NOT NULL, -- the player's own number
  from_n      INTEGER NOT NULL DEFAULT 1
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS instagib_casino_open ( -- one a game and player
  player_id TEXT NOT NULL,
  game      TEXT NOT NULL,
  n         INTEGER NOT NULL,
  began     INTEGER NOT NULL,
  at        INTEGER NOT NULL, -- the last move
  bet       INTEGER NOT NULL,
  staked    INTEGER NOT NULL, -- taken from the purse, a double or split with it
  choice    TEXT NOT NULL DEFAULT '',
  moves     TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (player_id, game)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_casino_open_at ON instagib_casino_open(at);
CREATE TABLE IF NOT EXISTS instagib_casino_rounds ( -- the book
  player_id TEXT NOT NULL,
  n         INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  game      TEXT NOT NULL,
  bet       INTEGER NOT NULL,
  staked    INTEGER NOT NULL,
  won       INTEGER NOT NULL, -- hundredths, without the jackpot
  jackpot   INTEGER NOT NULL DEFAULT 0, -- coins
  choice    TEXT NOT NULL DEFAULT '',
  moves     TEXT NOT NULL DEFAULT '',
  by        TEXT NOT NULL DEFAULT '', -- time | closed
  PRIMARY KEY (player_id, n)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_casino_big ON instagib_casino_rounds(won) WHERE won >= 100000;
CREATE INDEX IF NOT EXISTS idx_casino_jackpots ON instagib_casino_rounds(at) WHERE jackpot > 0;
CREATE TABLE IF NOT EXISTS instagib_casino_secrets ( -- out of use, and shown
  player_id TEXT NOT NULL,
  from_n    INTEGER NOT NULL,
  to_n      INTEGER NOT NULL,
  secret    TEXT NOT NULL,
  yours     TEXT NOT NULL,
  PRIMARY KEY (player_id, from_n)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS instagib_casino_pots (
  game TEXT PRIMARY KEY,
  pot  INTEGER NOT NULL -- hundredths
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS instagib_casino_days ( -- for the staff page
  day      INTEGER NOT NULL,
  game     TEXT NOT NULL,
  rounds   INTEGER NOT NULL,
  bet      INTEGER NOT NULL, -- coins
  won      INTEGER NOT NULL, -- hundredths, without jackpots
  jackpots INTEGER NOT NULL, -- coins
  falls    INTEGER NOT NULL,
  PRIMARY KEY (day, game)
) WITHOUT ROWID;
`);
for (const id of SLOTS) q('INSERT OR IGNORE INTO instagib_casino_pots (game, pot) VALUES (?, ?)').run(id, CASINO.pots[id].base * 100);

const DAY = 86_400_000;
export const dayOf = (now: number): number => Math.floor(now / DAY);

// ── Fair numbers ─────────────────────────────────────────────────────────────
export const hashOf = (secret: string): string => createHash('sha256').update(secret).digest('hex');
export function newSecret(): { secret: string; hash: string } {
  const secret = randomBytes(32).toString('hex');
  return { secret, hash: hashOf(secret) };
}
export const drawOf = (secret: string, yours: string, n: number): Draw =>
  drawFrom((block) => createHmac('sha256', secret).update(blockText(yours, n, block)).digest());

// ── Accounts ─────────────────────────────────────────────────────────────────
export type Account = { n: number; change: number; day: number; lost: number; lost_before: number; secret: string; then_secret: string; yours: string; from_n: number };
export function accountOf(playerId: string): Account {
  const read = () => q('SELECT * FROM instagib_casino_accounts WHERE player_id = ?').get(playerId) as Account | undefined;
  const row = read();
  if (row) return row;
  q('INSERT INTO instagib_casino_accounts (player_id, secret, then_secret, yours) VALUES (?, ?, ?, ?)').run(playerId, newSecret().secret, newSecret().secret, randomBytes(8).toString('hex'));
  return read()!;
}
type Lost = Pick<Account, 'day' | 'lost' | 'lost_before'>;
const lostOn = (a: Lost | undefined, day: number): number => (a?.day === day ? a.lost : a?.day === day + 1 ? a.lost_before : 0);
// Whole coins that may still be lost on the day of `at`. More than CASINO.lossADay for who has won.
export const leftOf = (a: Lost | undefined, at: number): number => Math.max(0, Math.floor(CASINO.lossADay - lostOn(a, dayOf(at)) / 100));
export const coinsLeft = (playerId: string, now: number): number =>
  leftOf(q('SELECT day, lost, lost_before FROM instagib_casino_accounts WHERE player_id = ?').get(playerId) as Lost | undefined, now);
// Bets and, below zero, wins, in hundredths, on the day of `at`: today or yesterday.
export function countOn(playerId: string, hundredths: number, at: number): void {
  const a = accountOf(playerId);
  const day = dayOf(at);
  if (day === a.day - 1) q('UPDATE instagib_casino_accounts SET lost_before = lost_before + ? WHERE player_id = ?').run(hundredths, playerId);
  else if (day >= a.day) q('UPDATE instagib_casino_accounts SET day = ?, lost = ?, lost_before = ? WHERE player_id = ?').run(day, lostOn(a, day) + hundredths, lostOn(a, day - 1), playerId);
}
// Counts it, whatever is left: ask coinsLeft() before, in the same transaction.
export const countLoss = (playerId: string, coins: number, now: number): void => countOn(playerId, coins * 100, now);

// ── Open rounds ──────────────────────────────────────────────────────────────
export type OpenRow = { player_id: string; game: GameId; n: number; began: number; at: number; bet: number; staked: number; choice: string; moves: string };
export const openAt = (playerId: string, game: GameId): OpenRow | undefined => q('SELECT * FROM instagib_casino_open WHERE player_id = ? AND game = ?').get(playerId, game) as OpenRow | undefined;
export const openWith = (playerId: string, n: number): OpenRow | undefined => q('SELECT * FROM instagib_casino_open WHERE player_id = ? AND n = ?').get(playerId, n) as OpenRow | undefined;
export const openSince = (before: number, most: number): OpenRow[] => q('SELECT * FROM instagib_casino_open WHERE at <= ? ORDER BY at LIMIT ?').all(before, most) as OpenRow[];
export const choiceText = (c: Choice): string => (Object.keys(c).length ? JSON.stringify(c) : '');
export const readChoiceText = (s: string): Choice => (s ? (JSON.parse(s) as Choice) : {});
export const readMoves = (s: string): Move[] => (s ? s.split(' ') : []);

// ── Jackpots ─────────────────────────────────────────────────────────────────
// As the screens show them, whole coins. Kept beside the table so that asking costs nothing.
const shown = Object.fromEntries((q('SELECT game, pot FROM instagib_casino_pots').all() as { game: string; pot: number }[]).map((r) => [r.game, Math.floor(r.pot / 100)]));
export const potsNow = (): Record<string, number> => ({ ...shown });
export const showPot = (game: SlotId, coins: number): void => { shown[game] = coins; };
// This bet's part goes in. If it fell: what was in it, and it begins again.
export function feedPot(game: SlotId, bet: number, fell: boolean): { pot: number; jackpot: number } {
  const { base, share } = CASINO.pots[game];
  const pot = pluck('UPDATE instagib_casino_pots SET pot = pot + ? WHERE game = ? RETURNING pot').get(Math.round(bet * share * 100), game) as number;
  if (!fell) return { pot: Math.floor(pot / 100), jackpot: 0 };
  q('UPDATE instagib_casino_pots SET pot = ? WHERE game = ?').run(base * 100 + (pot % 100), game);
  return { pot: base, jackpot: Math.floor(pot / 100) };
}

// ── The book ─────────────────────────────────────────────────────────────────
export const KEEP_ROUNDS_DAYS = 30; // also said on the privacy page
const KEEP_MS = KEEP_ROUNDS_DAYS * DAY;
const KEEP = 2_000; // rounds of a player; large wins stay their 30 days
type PastRow = { n: number; at: number; game: GameId; bet: number; staked: number; won: number; jackpot: number; choice: string; moves: string; by: string };
export const enter = (playerId: string, r: PastRow): void => {
  q('INSERT INTO instagib_casino_rounds (player_id, n, at, game, bet, staked, won, jackpot, choice, moves, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(playerId, r.n, r.at, r.game, r.bet, r.staked, r.won, r.jackpot, r.choice, r.moves, r.by);
};
const past = (r: PastRow): CasinoPast => ({ n: r.n, at: r.at, game: r.game, ...readChoiceText(r.choice), bet: r.bet, staked: r.staked, won: r.won + r.jackpot * 100, jackpot: r.jackpot });
const PAGE = 50;
export const pastRounds = (playerId: string, before: number): CasinoPast[] =>
  (q('SELECT * FROM instagib_casino_rounds WHERE player_id = ? AND n < ? ORDER BY n DESC LIMIT ?').all(playerId, before, PAGE) as PastRow[]).map(past);
export function pastRound(playerId: string, n: number): CasinoPastRound | null {
  const r = q('SELECT * FROM instagib_casino_rounds WHERE player_id = ? AND n = ?').get(playerId, n) as PastRow | undefined;
  if (!r) return null;
  const now = accountOf(playerId);
  const old = n >= now.from_n ? null : (q('SELECT secret, yours FROM instagib_casino_secrets WHERE player_id = ? AND from_n <= ? ORDER BY from_n DESC LIMIT 1').get(playerId, n) as { secret: string; yours: string });
  const { secret, yours } = old ?? now;
  const moves = readMoves(r.moves);
  const { view } = playRound(drawOf(secret, yours, n), r.game, r.bet, readChoiceText(r.choice), moves);
  return { ...past(r), moves, view: r.jackpot ? { ...view, jackpot: r.jackpot } : view, ...(r.by && { by: r.by as 'time' | 'closed' }), hash: hashOf(secret), yours, secret: old && old.secret };
}
// This player's old rounds, and secrets no round is left of. A few at a time, after every
// FORGET_EVERY rounds.
export const FORGET_EVERY = 100;
// True: there may be more.
export function forgetOld(playerId: string, now: number): boolean {
  const gone = q(`DELETE FROM instagib_casino_rounds WHERE player_id = @id AND n IN (
      SELECT n FROM instagib_casino_rounds WHERE player_id = @id AND (at < @old OR (n < @few AND won < 100000 AND jackpot = 0)) ORDER BY n LIMIT ${2 * FORGET_EVERY})`)
    .run({ id: playerId, old: now - KEEP_MS, few: accountOf(playerId).n - KEEP }).changes;
  q(`DELETE FROM instagib_casino_secrets WHERE player_id = @id AND to_n < COALESCE((SELECT MIN(n) FROM instagib_casino_rounds WHERE player_id = @id), 9e15)`).run({ id: playerId });
  return gone === 2 * FORGET_EVERY;
}
// The next player in turn, for those who don't come back.
let turn = '';
export function forgetNext(now: number): void {
  const id = pluck('SELECT player_id FROM instagib_casino_accounts WHERE player_id > ? ORDER BY player_id LIMIT 1').get(turn) as string | undefined;
  if (!id || !forgetOld(id, now)) turn = id ?? '';
}

// ── The secrets, for the player ──────────────────────────────────────────────
export function fairOf(playerId: string): CasinoFair {
  const a = accountOf(playerId);
  return { yours: a.yours, hash: hashOf(a.secret), then: hashOf(a.then_secret), from: a.from_n, next: a.n, busy: !!q('SELECT 1 FROM instagib_casino_open WHERE player_id = ? LIMIT 1').get(playerId) };
}
export const changeSecret = sqlite.transaction((playerId: string, yours: unknown): { was: CasinoSecret; now: CasinoFair } | { error: 'open' | 'bad_request' } => {
  if (yours !== undefined && (typeof yours !== 'string' || !YOURS.test(yours))) return { error: 'bad_request' };
  if (fairOf(playerId).busy) return { error: 'open' };
  const a = accountOf(playerId);
  if (a.n > a.from_n) q('INSERT INTO instagib_casino_secrets (player_id, from_n, to_n, secret, yours) VALUES (?, ?, ?, ?, ?)').run(playerId, a.from_n, a.n - 1, a.secret, a.yours);
  q('UPDATE instagib_casino_accounts SET secret = then_secret, then_secret = ?, yours = ?, from_n = n WHERE player_id = ?').run(newSecret().secret, yours ?? a.yours, playerId);
  return { was: { secret: a.secret, hash: hashOf(a.secret), yours: a.yours, from: a.from_n, to: a.n - 1 }, now: fairOf(playerId) };
});

// ── The staff page ───────────────────────────────────────────────────────────
// Added up in memory and written when no match is on: a crash loses a few minutes of
// these totals, never a coin.
type Total = { rounds: number; bet: number; won: number; jackpots: number; falls: number };
const totals = new Map<string, Total>();
export function countRound(game: GameId, staked: number, won: number, jackpot: number, now: number): void {
  const key = `${dayOf(now)} ${game}`;
  const t = totals.get(key) ?? { rounds: 0, bet: 0, won: 0, jackpots: 0, falls: 0 };
  if (totals.size === 0) writeLater(writeTotals);
  totals.set(key, { rounds: t.rounds + 1, bet: t.bet + staked, won: t.won + won, jackpots: t.jackpots + jackpot, falls: t.falls + (jackpot > 0 ? 1 : 0) });
}
function writeTotals(): void {
  for (const [key, t] of totals) {
    const [day, game] = key.split(' ');
    q(`INSERT INTO instagib_casino_days (day, game, rounds, bet, won, jackpots, falls) VALUES (@day, @game, @rounds, @bet, @won, @jackpots, @falls)
       ON CONFLICT (day, game) DO UPDATE SET rounds = rounds + excluded.rounds, bet = bet + excluded.bet, won = won + excluded.won, jackpots = jackpots + excluded.jackpots, falls = falls + excluded.falls`).run({ day: Number(day), game, ...t });
  }
  totals.clear();
}
export type CasinoStaff = {
  games: { game: GameId; rounds: number; bet: number; paid: number; falls: number; pot: number | null }[]; // coins, jackpots in `paid`
  wins: { at: number; id: string; name: string; game: GameId; staked: number; won: number; jackpot: boolean }[];
  open: number; // rounds
};
export function staffTable(days: number, now: number): CasinoStaff {
  const rows = q(`SELECT game, SUM(rounds) AS rounds, SUM(bet) AS bet, SUM(won) / 100.0 + SUM(jackpots) AS paid, SUM(falls) AS falls
    FROM instagib_casino_days WHERE day > ? GROUP BY game`).all(dayOf(now) - days) as Omit<CasinoStaff['games'][number], 'pot'>[];
  const of = new Map(rows.map((r) => [r.game, r]));
  const wins = q(`SELECT r.at, r.player_id AS id, r.game, r.staked, r.won / 100 + r.jackpot AS won, r.jackpot > 0 AS jackpot, COALESCE(u.username, '') AS name
    FROM (SELECT * FROM (SELECT * FROM instagib_casino_rounds WHERE won >= 100000 ORDER BY won DESC LIMIT 40)
      UNION SELECT * FROM (SELECT * FROM instagib_casino_rounds WHERE jackpot > 0 ORDER BY at DESC LIMIT 40)) r
    LEFT JOIN instagib_users u ON u.id = r.player_id WHERE r.at > ? ORDER BY 5 DESC LIMIT 20`).all(now - days * DAY) as (Omit<CasinoStaff['wins'][number], 'jackpot'> & { jackpot: number })[];
  return {
    games: GAMES.map((game) => ({ ...(of.get(game) ?? { game, rounds: 0, bet: 0, paid: 0, falls: 0 }), pot: shown[game] ?? null })),
    wins: wins.map((w) => ({ ...w, jackpot: !!w.jackpot })),
    open: pluck('SELECT COUNT(*) FROM instagib_casino_open').get() as number,
  };
}

// The last large wins, for the board at the gate (hub-corner.ts): what is `big` in winStep
// (casino/rules.ts), and jackpots. Two short indexes, once when the server starts.
export const lastLarge = (most: number, now: number): CornerLast[] =>
  (q(`SELECT player_id AS id, game, won / 100 + jackpot AS coins, jackpot FROM (
      SELECT * FROM instagib_casino_rounds WHERE won >= 100000 AND won >= staked * 2000
      UNION SELECT * FROM instagib_casino_rounds WHERE jackpot > 0) WHERE at > ? ORDER BY at DESC LIMIT ?`).all(now - KEEP_MS, most) as { id: string; game: GameId; coins: number; jackpot: number }[])
    .map(({ jackpot, ...w }) => ({ ...w, name: '', ...(jackpot > 0 && { jackpot: true as const }) }));

// ── The switch ───────────────────────────────────────────────────────────────
export const switchedOff = (): boolean => pluck(`SELECT v FROM instagib_meta WHERE k = 'casino_closed'`).get() === '1';
export const setSwitch = (open: boolean): void => {
  q(`INSERT INTO instagib_meta (k, v) VALUES ('casino_closed', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v`).run(open ? '0' : '1');
};
