// Visitors of the Plaza for the tests over the wire (hub.test.ts, hub-wire.test.ts).
// Call testEnv() before importing this.
import type { HubTradeState } from '../../src/game/hub/protocol';
import { HUB_TRADE } from '../../src/game/hub/protocol';
import { ONLINE_MAP_POOL } from '../../src/game/arena-data';
import { account, ORIGIN, pause, rawClient, until, type RawClient, type TestServer } from './server';
import { sqlite } from '../../server/sqlite';
import { checkAccount } from '../../server/achievements';
import * as economy from '../../server/economy';

export type Visitor = RawClient & { at: { x: number; y: number; z: number } };
export const cookies: Record<string, string> = {};
let made = 0;
export async function trader(more: { xp?: number } = {}): Promise<string> {
  const id = `h${(made += 1)}`;
  cookies[id] = await account(id, `Visitor${made}`);
  const rich = sqlite.prepare('UPDATE instagib_stats SET total_xp = ?, total_games = 20, credits = 1000, econ_v3 = 1 WHERE player_id = ?');
  rich.run(more.xp ?? 100_000, id);
  checkAccount(id); // what their level is worth is paid
  rich.run(more.xp ?? 100_000, id);
  return id;
}
export const nameOf = (id: string): string => `Visitor${id.slice(1)}`;
export const thing = (owner: string, def = 'hat.tophat'): string => economy.mintItem({ owner, def, origin: 'case' }).uid;
export const ownerOf = (uid: string): string | undefined => economy.getItemRow(uid)?.owner_id;
export const coinsOf = (id: string): number => economy.econState(id).credits;
export const post = (server: TestServer, who: string, path: string, body: object): Promise<Response> => fetch(`${server.http}/api/${path}`, {
  method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: `igsession=${cookies[who]}` }, body: JSON.stringify(body),
});

const open = new Set<Visitor>();
export async function enter(server: TestServer, id = '', more: object = {}, origin = ORIGIN): Promise<Visitor> {
  const c = await rawClient(server, id && cookies[id], [...ONLINE_MAP_POOL, 'plaza'], origin) as Visitor;
  open.add(c);
  c.send({ type: 'hub-enter', ...more });
  c.at = (await c.wait('joined')).spawn;
  await c.wait('hub-times');
  return c;
}
export async function everybodyOut(server: TestServer): Promise<void> {
  for (const c of open) c.ws.close();
  open.clear();
  for (let i = 0; i < 100; i++) {
    if (((await (await fetch(`${server.http}/api/live`)).json()) as { hub: number }).hub === 0) return;
    await pause(20);
  }
  throw new Error('somebody is still in the Plaza');
}
export const next = <T = any>(c: RawClient, type: string, ok: (m: any) => boolean = () => true, ms = 4_000): Promise<T> => until(type, () => c.messages.find((m) => m.type === type && ok(m)), ms);
export function stand(c: Visitor, x: number, y: number, z: number): void {
  c.at = { x, y, z };
  c.send({ type: 'pos', x, y, z, yaw: 0, pitch: 0 });
}
// `b` goes to where `a` stands, a metre at a time.
export async function meet(a: Visitor, b: Visitor): Promise<void> {
  const from = b.at;
  const by = { x: a.at.x - from.x, y: a.at.y - from.y, z: a.at.z - from.z };
  const far = Math.hypot(by.x, by.y, by.z);
  for (let d = 0; d < far; d += 1) { stand(b, from.x + (by.x * d) / far, from.y + (by.y * d) / far, from.z + (by.z * d) / far); await pause(40); }
  await pause(50);
}
export const state = (c: RawClient): HubTradeState => c.last('hub-trade');
export async function sitDown(a: Visitor, b: Visitor): Promise<number> {
  await meet(a, b);
  a.send({ type: 'hub-ask', to: b.id });
  const ask = await next(b, 'hub-ask', (m) => m.from.id === a.id);
  b.send({ type: 'hub-answer', id: ask.id, yes: true });
  await next(a, 'hub-trade');
  return (await next<HubTradeState>(b, 'hub-trade')).id;
}
// Both offers in, both Ready, the last page up long enough. Returns the offer's number.
export async function lock(a: Visitor, b: Visitor, id: number, give: string[], back: string[], coins = 0): Promise<number> {
  a.send({ type: 'hub-offer', id, items: give, coins });
  b.send({ type: 'hub-offer', id, items: back, coins: 0 });
  await until('both offers', () => state(a)?.they.items.length === back.length && state(b)?.they.items.length === give.length && state(b).they.coins === coins);
  await pause(HUB_TRADE.waitMs + 100);
  const { no } = state(a);
  for (const c of [a, b]) c.send({ type: 'hub-ready', id, no, on: true });
  await until('the last page', () => state(a).locked && state(b).locked);
  await pause(HUB_TRADE.lookMs + 100);
  return no;
}
