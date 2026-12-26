// Two new accounts, found for each other by the queue.
import assert from 'node:assert/strict';
import { account, rawClient, until, type RawClient, type TestServer } from './server';

export type One = { id: string; name: string; cookie: string; menu: RawClient };
export type Pair = { roomId: string; a: One; b: One };

let made = 0;
export function pairs(server: () => TestServer): () => Promise<Pair> {
  let queue: Promise<unknown> = Promise.resolve(); // one pair at a time, or the wrong two meet
  return () => {
    const turn = queue.then(async () => {
      const [a, b] = await Promise.all([0, 1].map(async () => {
        const id = `p${++made}`;
        const name = `Player_${made}`;
        const cookie = await account(id, name);
        return { id, name, cookie, menu: await rawClient(server(), cookie) };
      }));
      for (const p of [a, b]) p.menu.send({ type: 'ranked-queue' });
      const [m, n] = await Promise.all([a, b].map((p) => p.menu.wait('matched', 10_000)));
      assert.equal(m.roomId, n.roomId);
      return { roomId: m.roomId as string, a, b };
    });
    queue = turn.catch(() => {});
    return turn;
  };
}

// What the server says to a `join` or `resume`: 'joined', or why not.
export async function answer(c: RawClient, ask: object): Promise<string> {
  c.messages.length = 0;
  c.send(ask);
  const m = await until('an answer', () => c.messages.find((x) => x.type === 'joined' || x.type === 'join-failed'));
  return m.type === 'joined' ? 'joined' : m.reason;
}
