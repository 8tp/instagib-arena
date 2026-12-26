// For the tests of the case battle: a stand-in for what the machines give it (random
// numbers, the day's limit), and two people at one terms page, without a server.
// Call testEnv() before importing this.
import assert from 'node:assert/strict';
import type { HubBattleDone, HubBattleEnd, HubBattleNo, HubBattles as Seen, HubBattleShow, HubBattleTerms, HubServerMessage } from '../../src/game/hub/protocol';
import type { CaseId } from '../../src/game/items/types';
import { HUB_BATTLE } from '../../src/game/hub/protocol';
import { BATTLE_N, battleNumbers, drawBattle, type BattleDraw } from '../../src/game/hub/battle';
import { sqlite } from '../../server/sqlite';
import * as db from '../../server/db';
import * as economy from '../../server/economy';
import { HubBattles } from '../../server/hub-battle';

export const LIMIT = 2_000;
export const [MINE_A, MINE_B] = ['a'.repeat(16), 'b'.repeat(32)];

const drawOf = (secret: string, yours: string, n: number) => {
  let h = 2166136261;
  for (const c of `${secret} ${yours}:${n}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (max: number): number => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
  };
};
export function fairDouble() {
  let seq = 0;
  let want: { caseId: CaseId; rounds: number; ok: (d: BattleDraw) => boolean } | null = null;
  const lost = new Map<string, number>();
  const name = (): string => `secret-${(seq += 1)}`;
  return {
    lost,
    drawOf,
    // The next battle with these terms (and MINE_A, MINE_B) comes out like that.
    want: (caseId: CaseId, rounds: number, ok: (d: BattleDraw) => boolean): void => { want = { caseId, rounds, ok }; },
    newSecret() {
      let secret = name();
      if (want) while (!want.ok(drawBattle(want.caseId, want.rounds, drawOf(secret, battleNumbers(MINE_A, MINE_B), BATTLE_N)))) secret = name();
      return { secret, hash: `hash of ${secret}` };
    },
    coinsLeft: (id: string) => LIMIT - (lost.get(id) ?? 0),
    countLoss: (id: string, coins: number) => { lost.set(id, (lost.get(id) ?? 0) + coins); },
  };
}
export const aWins = (d: BattleDraw): boolean => d.won === 'a';
export const bWins = (d: BattleDraw): boolean => d.won === 'b';
export const nobodyWins = (d: BattleDraw): boolean => d.won === 'both';

let made = 0;
const HOUR = 3_600_000;
export function player(more: { credits?: number; xp?: number; games?: number; age?: number; name?: string } = {}): string {
  const id = `f${(made += 1)}`;
  const name = more.name ?? `Fighter${made}`;
  db.createUser({ id, username: name, usernameLower: name.toLowerCase(), pwHash: '00'.repeat(64), pwSalt: 'test', email: null, createdAt: Date.now() - (more.age ?? 48 * HOUR) });
  sqlite.prepare('UPDATE instagib_stats SET total_xp = ?, total_games = ?, credits = ?, econ_v3 = 1 WHERE player_id = ?').run(more.xp ?? 100_000, more.games ?? 20, more.credits ?? 5_000, id);
  return id;
}
export const coins = (id: string): number => economy.econState(id).credits;
export const things = (id: string): string[] => economy.inventoryOf(id, ['owned', 'listed']).map((i) => i.uid);

// `a` asked. Accounts and their connections are called the same. Everybody in the lot is
// 'all', and hears what goes to everybody.
export function table(a = player(), b = player(), fair = fairDouble(), more: { open?: () => boolean; blocked?: () => boolean } = {}) {
  const got: Record<string, HubServerMessage[]> = { [a]: [], [b]: [], all: [] };
  const clock = { now: Date.now() };
  const keep = (to: string, m: HubServerMessage) => { (got[to] ??= []).push(structuredClone(m)); };
  const t = new HubBattles({
    send: keep, all: (_plaza, m) => keep('all', m), friends: () => false, blocked: more.blocked ?? (() => false), busy: () => {}, open: more.open ?? (() => true),
    where: (conn) => ({ plaza: 'plaza-1', pos: conn === a ? { x: 0, y: 0, z: 0 } : { x: 2, y: 0.5, z: 0 } }),
  });
  t.run(fair);
  const who = (id: string) => ({ conn: id, id, name: id, admin: false, verified: false, card: null });
  const last = <T>(id: string, type: string) => got[id].findLast((m) => m.type === type) as T;
  const state = (id: string) => last<HubBattleTerms>(id, 'hub-battle');
  const say = (id: string, type: string, extra: object = {}) => t.take(id, { type, id: state(a).id, ...extra }, clock.now);
  const x = {
    a, b, t, fair, got, clock, state, who, say,
    begin: () => t.begin(who(a), who(b), clock.now),
    no: (id: string) => last<HubBattleNo | undefined>(id, 'hub-battle-no'),
    end: (id: string) => last<HubBattleEnd | undefined>(id, 'hub-battle-end'),
    show: (id: string) => last<HubBattleShow | undefined>(id, 'hub-battle-show'),
    done: (id: string) => last<HubBattleDone | undefined>(id, 'hub-battle-done'),
    seen: () => got.all as Seen[],
    terms: (id: string, caseId: string, rounds: number) => say(id, 'hub-battle-terms', { caseId, rounds }),
    agree: (id: string, more: object = {}) => say(id, 'hub-battle-agree', { no: state(id).no, mine: id === a ? MINE_A : MINE_B, ...more }),
    // Time goes on, in steps of the server's.
    wait(ms: number) {
      for (const to = clock.now + ms; clock.now < to;) {
        clock.now = Math.min(to, clock.now + 62);
        t.tick(clock.now);
      }
    },
    fight(caseId: CaseId = 'hat', rounds = 1): HubBattleShow {
      if (state(a).caseId !== caseId || state(a).rounds !== rounds) x.terms(a, caseId, rounds);
      clock.now += HUB_BATTLE.waitMs;
      x.agree(a);
      x.agree(b);
      const show = x.show(a);
      assert.ok(show, `no battle: ${JSON.stringify(x.no(b) ?? x.no(a))}`);
      return show;
    },
    toEnd: () => x.wait(x.show(a)!.endAt - clock.now),
  };
  assert.ok(x.begin(), 'the terms page opens');
  return x;
}
// Any battle at all between these two, from the terms to the Locker.
export function battle(a: string, b: string, fair = fairDouble(), caseId: CaseId = 'hat', rounds = 1) {
  const x = table(a, b, fair);
  x.fight(caseId, rounds);
  x.toEnd();
  return x;
}
