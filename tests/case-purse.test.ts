// Free cases: today's first, then the ones that keep, and never coins for one that was to be free.
//   node --import tsx --test tests/case-purse.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CasePay } from '../src/economy/api';
import { openWith, payWith, purseOf, waitingFor, type Purse } from '../src/screens/case/purse';

type Server = Parameters<typeof openWith>[2];
const usual = { id: 'hat', premium: false } as Parameters<typeof openWith>[0];
const vault = { id: 'vault', premium: true } as Parameters<typeof openWith>[0];

// A server with this many, and what it was asked to be paid with.
function serverWith(have: { coins: number; rolls: number; daily: boolean }, lost = false) {
  const paid: CasePay[] = [];
  const no = (reason: string) => ({ ok: false as const, status: 400, reason });
  const server = {
    cases: async () => (lost ? { ok: false as const, status: 0, reason: 'network' } : { ok: true as const, cases: [], credits: have.coins, freeRolls: have.rolls, dailyAvailable: have.daily }),
    openCase: async (_id: string, pay: CasePay) => {
      paid.push(pay);
      if (lost) return { ok: false as const, status: 0, reason: 'network' };
      if (pay === 'daily' && !have.daily) return no('daily_used');
      if (pay === 'roll' && !have.rolls) return no('no_rolls');
      if (pay === 'credits' && have.coins < 100) return no('insufficient');
      if (pay === 'daily') have.daily = false;
      if (pay === 'roll') have.rolls--;
      if (pay === 'credits') have.coins -= 100;
      return { ok: true as const, item: {}, tier: 'common', credits: have.coins, freeRolls: have.rolls, usedRoll: pay === 'roll', pay };
    },
  } as unknown as Server;
  return { server, paid };
}

test('twenty saved cases open although the page still offers the one of today', async () => {
  const { server, paid } = serverWith({ coins: 500, rolls: 20, daily: false });
  const now: Purse = { coins: 500, rolls: 20, daily: true }; // today's was opened elsewhere
  assert.equal((await openWith(usual, now, server)).ok, true);
  assert.deepEqual(paid, ['daily', 'roll']);
  assert.deepEqual(now, { coins: 500, rolls: 19, daily: false });
  for (let n = 19; n > 0; n--) assert.equal((await openWith(usual, now, server)).ok, true);
  assert.deepEqual(now, { coins: 500, rolls: 0, daily: false });
  assert.equal(paid.filter((p) => p === 'roll').length, 20);
});

test('today’s goes first and the others keep', async () => {
  const { server, paid } = serverWith({ coins: 0, rolls: 2, daily: true });
  const now: Purse = { coins: 0, rolls: 2, daily: true };
  assert.equal(waitingFor(usual, now), 3);
  while (waitingFor(usual, now)) assert.equal((await openWith(usual, now, server)).ok, true);
  assert.deepEqual(paid, ['daily', 'roll', 'roll']);
});

test('one that was to be free never costs coins, and the page then knows what is left', async () => {
  const { server, paid } = serverWith({ coins: 900, rolls: 0, daily: false });
  const now: Purse = { coins: 100, rolls: 3, daily: false };
  assert.equal((await openWith(usual, now, server)).ok, false);
  assert.deepEqual(paid, ['roll']);
  assert.deepEqual(now, { coins: 900, rolls: 0, daily: false });
  assert.equal(payWith(usual, now), 'credits'); // the next press says the price first
});

test('a lost answer is no reason to open another one', async () => {
  const { server, paid } = serverWith({ coins: 0, rolls: 5, daily: true }, true);
  const now: Purse = { coins: 0, rolls: 5, daily: true };
  assert.equal((await openWith(usual, now, server)).ok, false);
  assert.deepEqual(paid, ['daily']);
});

test('the Vault is always paid for', () => {
  const all = purseOf({ credits: 5, freeRolls: 9, dailyAvailable: true });
  assert.equal(payWith(vault, all), 'credits');
  assert.equal(waitingFor(vault, all), 0);
});
