// What a day's allowance in trades counts: everything one gains, coins and things, from
// however many accounts it comes, by mail or face to face. And what it does not count.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv('trade-allowance');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const trades = await import('../server/trades');
const { TRADE } = await import('../src/game/items/types');
const { SALVAGE } = await import('../src/game/economy-numbers');
const { ITEM_DEFS } = await import('../src/game/items/catalog');
const { battle, coins, fairDouble, player, things } = await import('./helpers/battle');

const HOUR = 3_600_000;
const FULL = { ok: false, error: 'daily_credits', need: 5_000 };
const of = (tier: string): string => ITEM_DEFS.find((d) => d.tier === tier && d.tradable !== false && d.slot !== 'title')!.id;
const mint = (owner: string, tier: string, n = 1): string[] => Array.from({ length: n }, () => economy.mintItem({ owner, def: of(tier), origin: 'case' }).uid);
const live = (a: string, gives: string[], b: string, back: string[] = [], [pays, paid] = [0, 0]) => trades.tradeNow({ id: a, items: gives, credits: pays }, { id: b, items: back, credits: paid });
const username = (id: string): string => sqlite.prepare('SELECT username FROM instagib_users WHERE id = ?').pluck().get(id) as string;
function mail(a: string, gives: string[], b: string, back: string[] = [], [pays, paid] = [0, 0]) {
  const o = trades.createOffer(a, { to: username(b), giveItems: gives, giveCredits: pays, getItems: back, getCredits: paid });
  assert.ok(o.ok, JSON.stringify(o));
  return trades.acceptTrade(b, o.trade.id);
}

test('one account fed by many: things count like coins, by mail and face to face, in one sum', () => {
  const main = player({ credits: 1_000 });
  const [a, b, c, d] = [player(), player(), player(), player({ credits: 9_000 })];
  assert.ok(live(a, mint(a, 'relic'), main).ok);
  assert.equal(trades.tradeCoinsLeft(main), 5_000 - SALVAGE.relic);
  assert.ok(mail(b, mint(b, 'relic', 2), main).ok);
  assert.equal(trades.tradeCoinsLeft(main), 500);
  const more = mint(c, 'relic');
  assert.deepEqual(live(c, more, main), { ...FULL, whose: main });
  assert.deepEqual(mail(c, more, main), FULL, 'nor by mail');
  // Asking for it is no way round either, and the one asked hears that it is about the other.
  assert.deepEqual(mail(main, [], c, more), { ...FULL, error: 'partner_daily_credits' });
  assert.equal(economy.getItemRow(more[0])?.owner_id, c);
  // Coins and things together: 500 are left, and no more.
  const [hat] = mint(d, 'epic');
  assert.deepEqual(live(d, [hat], main, [], [401, 0]), { ...FULL, whose: main });
  assert.ok(live(d, [hat], main, [], [400, 0]).ok);
  assert.deepEqual([trades.tradeCoinsLeft(main), coins(main)], [0, 1_400]);
  assert.deepEqual(live(c, mint(c, 'common'), main), { ...FULL, whose: main });
  // Giving things away takes nothing from one's own allowance.
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b), trades.tradeCoinsLeft(d)], [5_000, 5_000, 4_600]);
  // Tomorrow is another day.
  sqlite.prepare('UPDATE instagib_trades SET resolved_at = resolved_at - ?').run(25 * HOUR);
  assert.equal(trades.tradeCoinsLeft(main), 5_000);
  assert.ok(live(c, more, main).ok);
});

test('a swap of like for like and a fair purchase cost nothing on top, on neither side', () => {
  const [a, b] = [player({ credits: 9_000 }), player({ credits: 9_000 })];
  assert.ok(live(a, mint(a, 'relic', 4), b, mint(b, 'relic', 4)).ok);
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b)], [5_000, 5_000]);
  // A Relic for more than Salvage pays: the coins, once, for each of the two.
  assert.ok(live(a, mint(a, 'relic'), b, [], [0, 2_000]).ok);
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b)], [3_000, 3_000]);
  // And for next to nothing: what it is worth, over what was paid.
  assert.ok(mail(a, mint(a, 'relic'), b, [], [0, 100]).ok);
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b)], [2_900, 1_500]);
  // Something small on top of something big: only the difference.
  assert.ok(live(a, mint(a, 'legendary'), b, mint(b, 'epic')).ok);
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b)], [2_900, 1_500 - (SALVAGE.legendary - SALVAGE.epic)]);
});

test('an Unobtainable can be given to a friend on a day without anything else, and only one', () => {
  const [giver, friend, fed] = [player(), player(), player()];
  const [one, two] = mint(giver, 'unobtainable', 2);
  assert.ok(SALVAGE.unobtainable > TRADE.maxCreditsPerDay, 'worth more than a whole day');
  assert.ok(live(giver, [one], friend).ok);
  assert.deepEqual([economy.getItemRow(one)?.owner_id, trades.tradeCoinsLeft(friend), trades.tradeCoinsLeft(giver)], [friend, 0, 5_000]);
  assert.deepEqual(live(giver, [two], friend), { ...FULL, whose: friend });
  assert.deepEqual(mail(giver, [two], friend), FULL, 'nor by mail');
  // Two at once are no way round, and a day that was used for something is not a free one.
  assert.deepEqual(live(giver, [two, ...mint(giver, 'common')], fed), { ...FULL, whose: fed });
  assert.ok(live(giver, mint(giver, 'common'), fed).ok);
  assert.deepEqual(live(giver, [two], fed), { ...FULL, whose: fed });
  // Tomorrow the other one, and paid for in part: still one day's worth.
  sqlite.prepare('UPDATE instagib_trades SET resolved_at = resolved_at - ?').run(25 * HOUR);
  assert.ok(mail(giver, [two], friend, [], [0, 1_000]).ok);
  assert.equal(trades.tradeCoinsLeft(friend), 0);
});

test('a case battle counts what one side paid, in the same sum', () => {
  const [a, b, c] = [player({ credits: 9_000 }), player({ credits: 9_000 }), player()];
  const free = { ...fairDouble(), coinsLeft: () => 1e9 };
  assert.ok(live(c, mint(c, 'relic', 2), a).ok);
  battle(a, b, free, 'vault', 5);
  assert.deepEqual([trades.tradeCoinsLeft(a), trades.tradeCoinsLeft(b)], [0, 3_000]);
  assert.deepEqual(live(c, mint(c, 'common'), a), { ...FULL, whose: a });
});

test('whatever is traded in a day, nobody is richer by more than the allowance', () => {
  // Any mix of things and coins between five, and every other trade feeds the first of them: what each has, at Salvage, before and after.
  let seed = 7;
  const roll = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  const tiers = ['common', 'rare', 'epic', 'legendary', 'relic'] as const;
  const all = Array.from({ length: 5 }, () => player({ credits: 30_000 }));
  const has = all.map((id) => tiers.flatMap((t) => mint(id, t, 8))); // in an order of ours: the ids are different every time
  const rich = (id: string): number => coins(id) + things(id).reduce((n, uid) => n + SALVAGE[economy.tierOf(economy.getItemRow(uid)!)], 0);
  const was = all.map(rich);
  const done = { yes: 0, no: 0 };
  const some = (i: number): string[] => [...new Set(Array.from({ length: roll(4) }, () => has[i][roll(has[i].length)]))];
  for (let i = 0; i < 400; i++) {
    const a = 1 + roll(4);
    const b = i % 2 ? 0 : (a + 1 + roll(4)) % 5;
    const [gives, back] = [some(a), i % 2 ? [] : some(b)];
    const r = live(all[a], gives, all[b], back, [roll(3) ? 0 : roll(900), roll(3) ? 0 : roll(900)]);
    done[r.ok ? 'yes' : 'no'] += 1;
    if (r.ok) [has[a], has[b]] = [[...has[a].filter((x) => !gives.includes(x)), ...back], [...has[b].filter((x) => !back.includes(x)), ...gives]];
  }
  const gained = all.map((id, i) => rich(id) - was[i]);
  assert.ok(gained.every((n) => n <= TRADE.maxCreditsPerDay), gained.join(' '));
  assert.ok(done.yes > 20 && done.no > 20 && gained[0] > 2_000, JSON.stringify([done, gained]));
});
