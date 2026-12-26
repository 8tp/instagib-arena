// The floor of the games corner with a corner made of paper. After testEnv().
import type { TestContext } from 'node:test';
import { CasinoFloor } from '../../server/casino-floor';
import { econState } from '../../server/economy';
import { sqlite } from '../../server/sqlite';
import { account } from './server';

type Host = ConstructorParameters<typeof CasinoFloor>[0];

let made = 0;
export async function guest(): Promise<string> {
  const id = `f${(made += 1)}`;
  await account(id, `Floor${made}`);
  sqlite.prepare('UPDATE instagib_stats SET credits = 1000, total_xp = 100000, total_games = 20, econ_v3 = 1 WHERE player_id = ?').run(id);
  sqlite.prepare('UPDATE instagib_users SET created_at = ? WHERE id = ?').run(Date.now() - 9 * 86_400_000, id);
  return id;
}
export const coins = (id: string) => econState(id).credits;
// `at`: who sits where, by player; `conns`: with which connection.
export function paper(t: TestContext, more: Partial<Host> = {}) {
  const at = new Map<string, { seat: number; game: string }>();
  const conns = new Set<string>();
  const sent: { conn: string; msg: any }[] = [];
  const told: string[] = [];
  let games: Parameters<Host['corner']['run']>[0] | undefined;
  const floor = new CasinoFloor({
    corner: { run(g) { games = g; }, seat: (p) => at.get(p) ?? null, sits: (c) => conns.has(c), tell: (p, _s, what) => { told.push(`${p} ${what}`); } },
    send: (conn, msg) => { sent.push({ conn, msg }); },
    ...more,
  }, false);
  t.after(() => floor.stop());
  t.mock.method(console, 'error', () => {});
  const sit = (playerId: string, conn: string, game: string) => { at.set(playerId, { seat: at.size, game }); conns.add(conn); };
  const say = (playerId: string, conn: string, msg: Record<string, unknown> & { type: string }) => floor.take({ id: conn, playerId, guest: false }, msg, Date.now());
  const up = (playerId: string, conn: string) => { at.delete(playerId); conns.delete(conn); games?.up?.(playerId); };
  return { floor, at, conns, sent, told, sit, up, say };
}
