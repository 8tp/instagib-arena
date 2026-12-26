// The case battle in the database (docs/hub.md): coins from both, every case drawn, every
// thing made and the winner's, in one step, before the first case opens. What follows is a
// show. Until it is over the things are the winner's, but in a state of their own
// ('battle') that no page, list or number knows; `reveal` puts them in the Locker.
import { HUB_BATTLE, type HubBattleRounds, type HubBattleWhy, type HubDrop } from '../src/game/hub/protocol';
import { BATTLE_N, battleNumbers, drawBattle, type BattleDrop } from '../src/game/hub/battle';
import { caseDef, type Rng } from '../src/game/items/roll';
import { CURRENT_SEASON, TRADE, type CaseId } from '../src/game/items/types';
import { battleUsage, nowGone, type BattleRow, type DropRow } from './battle-rows';
import { addCredits, audit, econState, ensureOnboarded, mintItem, q } from './economy';
import { sqlite } from './sqlite';
import { tradeCoinsLeft, tradeGate, tradesLeft } from './trades';

// From the machines beside it: their random numbers, and what an account may lose there in a day.
export type BattleFair = {
  newSecret: () => { secret: string; hash: string };
  drawOf: (secret: string, yours: string, n: number) => Rng;
  coinsLeft: (playerId: string, now: number) => number;
  countLoss: (playerId: string, coins: number, now: number) => void; // inside our transaction
};

const DAY = 24 * 3_600_000;
export type BattleTerms = { caseId: CaseId; rounds: HubBattleRounds };
export type BattleStopped = { ok: false; why: HubBattleWhy | 'failed'; whose: string; need?: number };
export const costOf = (t: BattleTerms): number => (caseDef(t.caseId)?.cost ?? 0) * t.rounds;

// Battles somebody can still have today: ten, and each is one of their trades too.
export const battlesLeft = (id: string, now: number): number => Math.max(0, Math.min(HUB_BATTLE.aDay - battleUsage(id, now - DAY).n, tradesLeft(id, now)));

// Why these two can't have this battle now, looked up now.
export function battleStopped(a: string, b: string, terms: BattleTerms, coinsLeft: BattleFair['coinsLeft'], now: number): (BattleStopped & { why: HubBattleWhy }) | null {
  const cost = costOf(terms);
  for (const id of [a, b]) {
    const no = (why: HubBattleWhy, need?: number) => ({ ok: false as const, why, whose: id, ...(need !== undefined && { need }) });
    const gate = tradeGate(id, now);
    if (!gate.ok) return no(`gate_${gate.reason}`, gate.need);
    if (battleUsage(id, now - DAY).n >= HUB_BATTLE.aDay) return no('daily_battles', HUB_BATTLE.aDay);
    if (tradesLeft(id, now) === 0) return no('daily_trades', TRADE.maxTradesPerDay);
    if (econState(id).credits < cost) return no('insufficient', cost);
    if (coinsLeft(id, now) < cost) return no('daily_coins');
    if (tradeCoinsLeft(id, now) < cost) return no('daily_credits', TRADE.maxCreditsPerDay);
  }
  return null;
}

export type Battle = { ok: true; id: number; cost: number; rounds: { a: HubDrop; b: HubDrop }[]; sum: { a: number; b: number }; won: 'a' | 'b' | 'both'; startAt: number; endAt: number; yours: string };
export type Fighter = { id: string; mine: string }; // mine: the number their browser made up

// Both have agreed to the same terms. Should a step not take, it throws, and the
// transaction takes everything back.
export function battleNow(a: Fighter, b: Fighter, terms: BattleTerms, secret: string, fair: BattleFair, now: number): Battle | BattleStopped {
  const c = caseDef(terms.caseId);
  if (!a.id || !b.id || a.id === b.id || !c || !HUB_BATTLE.rounds.includes(terms.rounds)) return { ok: false, why: 'failed', whose: '' };
  const cost = costOf(terms);
  return sqlite.transaction((): Battle | BattleStopped => {
    ensureOnboarded(a.id);
    ensureOnboarded(b.id);
    const stopped = battleStopped(a.id, b.id, terms, fair.coinsLeft, now);
    if (stopped) return stopped;
    for (const { id } of [a, b]) {
      if (!addCredits(id, -cost)) throw new Error('battle: coins did not take');
      fair.countLoss(id, cost, now);
    }
    const yours = battleNumbers(a.mine, b.mine);
    const { rounds, sum, won } = drawBattle(terms.caseId, terms.rounds, fair.drawOf(secret, yours, BATTLE_N));
    const endAt = now + HUB_BATTLE.firstMs + (terms.rounds - 1) * HUB_BATTLE.roundMs + HUB_BATTLE.lastMs;
    const id = Number(q(
      `INSERT INTO instagib_battles (from_id, to_id, case_id, rounds, cost, drops, from_sum, to_sum, secret, yours, at, end_at) VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?)`,
    ).run(a.id, b.id, c.id, terms.rounds, cost, sum.a, sum.b, secret, yours, now, endAt).lastInsertRowid);
    const make = (d: BattleDrop, opener: string): HubDrop => ({
      item: mintItem({
        owner: won === 'a' ? a.id : won === 'b' ? b.id : opener,
        def: d.def.id, quality: d.quality, attrs: d.attrs, origin: 'case', state: 'battle', meta: { case: c.id, battle: id, season: CURRENT_SEASON }, now,
      }),
      tier: d.tier, value: d.value,
    });
    const made = rounds.map((r) => ({ a: make(r.a, a.id), b: make(r.b, b.id) }));
    const row = (d: HubDrop): DropRow => ({ uid: d.item.uid, def: d.item.def, tier: d.tier, value: d.value });
    q('UPDATE instagib_battles SET drops = ? WHERE id = ?').run(JSON.stringify(made.map((r) => ({ a: row(r.a), b: row(r.b) }))), id);
    return { ok: true, id, cost, rounds: made, sum, won, startAt: now, endAt, yours };
  })();
}

// The show is over: into the Locker, and only now into the staff's log. Once; the second
// time nothing happens. Who got what.
export function reveal(id: number, now: number): Map<string, string[]> | null {
  return sqlite.transaction(() => {
    const r = q('SELECT * FROM instagib_battles WHERE id = ? AND shown = 0').get(id) as BattleRow | undefined;
    if (!r) return null;
    const got = new Map<string, string[]>();
    const show = q(`UPDATE instagib_items SET state = 'owned', created_at = ?, updated_at = ? WHERE uid = ? AND state = 'battle' RETURNING owner_id`);
    for (const { uid } of (JSON.parse(r.drops) as { a: DropRow; b: DropRow }[]).flatMap((x) => [x.a, x.b])) {
      const owner = (show.get(now, now, uid) as { owner_id: string } | undefined)?.owner_id;
      if (owner) got.set(owner, [...(got.get(owner) ?? []), uid]);
    }
    q('UPDATE instagib_battles SET shown = 1, end_at = ? WHERE id = ?').run(now, id);
    audit({ event: 'battle', actorId: nowGone(r.from_id), targetId: nowGone(r.to_id), detail: { battle: id, case: r.case_id, rounds: r.rounds, cost: r.cost, sums: [r.from_sum, r.to_sum] } });
    return got;
  })();
}

// The server has started: battles whose show it broke off. What is over is shown now, the
// rest when it would have been.
export function startBattles(now = Date.now()): void {
  const rows = q('SELECT id, end_at FROM instagib_battles WHERE shown = 0').all() as Pick<BattleRow, 'id' | 'end_at'>[];
  const show = (id: number): void => {
    try {
      reveal(id, Date.now());
    } catch (err) {
      console.error('[plaza] the things of a battle are not in the Locker yet', err);
      setTimeout(show, 60_000, id).unref();
    }
  };
  for (const r of rows) {
    if (r.end_at <= now) show(r.id);
    else setTimeout(show, Math.min(r.end_at - now, 60_000), r.id).unref();
  }
}
