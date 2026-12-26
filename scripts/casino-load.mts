// What 32 people who bet as fast as they may cost a match on the same server: the longest
// time its thread was held, with a match of six going on (docs/casino.md, "What it costs").
//   node --import tsx scripts/casino-load.mts [seconds, 40]
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { createRoom, pause, player, startServer, testEnv, until } from '../tests/helpers/server';
import { SEATS } from './casino-load-seats.mts';

const seconds = Number(process.argv[2] ?? 40);
const dir = testEnv('casino-load');
const { enter, trader } = await import('../tests/helpers/hub');
const { sqlite } = await import('../server/sqlite');
const { betsFor } = await import('../src/game/casino/rules');
const { CASINO_PACE } = await import('../src/game/casino/protocol');
type Round = import('../src/game/casino/protocol').CasinoRound;

const server = await startServer({ NODE_ENV: 'production' }, ['--import', 'tsx', 'scripts/casino-load-server.mts']);
const report = () => new Promise<any>((resolve) => { server.child.once('message', resolve); server.child.send({ report: true }); });
const say = (what: string, r: any) => console.log(`${what}: ${JSON.stringify(r, (_, x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x))}`);

const room = await createRoom(server, { mode: 'ffa', capacity: 8 });
const match = await Promise.all(Array.from({ length: 6 }, () => player(server, room)));
await until('the match', () => match.every((p) => p.joins > 0));

const people = await Promise.all(SEATS.map(async () => {
  const id = await trader();
  const c = await enter(server, id);
  return { id, c };
}));
sqlite.prepare('UPDATE instagib_stats SET credits = 10000000 WHERE player_id LIKE ?').run('h%');
for (const [i, { c }] of people.entries()) c.send({ type: 'hub-sit', seat: i });
await until('everybody sits', () => people.every(({ c }) => c.messages.some((m) => m.type === 'hub-corner' && m.seats?.some((s: any) => s.who === c.id))));
await pause(1_000);
await report();
await pause(seconds * 1_000);
say('nobody bets', await report());

// Everybody at the limit of their pace, for as long as it takes. No day's limit: as if they had won before.
let [bets, moves, refused] = [0, 0, 0];
const why: Record<string, number> = {};
const waited: number[] = []; // for an answer
let on = true;
const playing = people.map(async ({ id, c }, i) => {
  const { game } = SEATS[i];
  const choice = game === 'drop' ? { risk: (['low', 'middle', 'high'] as const)[i % 3], rows: 16 as const } : game === 'mines' ? { mines: 3 } : {};
  const list = betsFor(game, choice);
  const answer = async (msg: object): Promise<any> => {
    c.messages.length = 0;
    const from = performance.now();
    c.send(msg);
    const m = await until('an answer', () => c.messages.find((x) => x.type === 'casino' || x.type === 'casino-round' || x.type === 'casino-no'), 20_000);
    waited.push(performance.now() - from);
    return m;
  };
  let { next } = await answer({ type: 'casino' });
  sqlite.prepare('UPDATE instagib_casino_accounts SET day = ?, lost = -1000000000 WHERE player_id = ?').run(Math.floor(Date.now() / 86_400_000), id);
  await pause(i * 8);
  while (on) {
    const from = performance.now();
    let r: Round = await answer({ type: 'casino-bet', n: next, game, bet: list[bets % list.length], ...choice });
    bets += 1;
    while (r.type === 'casino-round' && !r.done && on) {
      const move = game === 'mines' ? (r.step >= 3 ? 'take' : `open:${r.step * 7}`) : game === 'poker' ? 'draw:01' : game === 'double' ? 'film:western' : 'stand';
      const sent = { type: 'casino-move', n: r.n, step: r.step, move };
      moves += 1;
      for (let no = await answer(sent); on; no = await answer(sent)) {
        if (no.type === 'casino-round') { r = no; break; }
        refused += 1;
        why[no.why] = (why[no.why] ?? 0) + 1;
        await pause(no.ms ?? 50);
      }
    }
    if (r.type !== 'casino-round') { const no = r as unknown as { why: string; ms?: number }; refused += 1; why[no.why] = (why[no.why] ?? 0) + 1; await pause(no.ms ?? 50); }
    next = r.next ?? next;
    await pause(Math.max(0, 1000 / CASINO_PACE.bets - (performance.now() - from)));
  }
});
const wal = join(dir, 'instagib.sqlite-wal');
const sizes: number[] = [];
for (let t = 0; t < seconds; t += 5) {
  await pause(5_000);
  sizes.push(Math.round(statSync(wal).size / 1e5) / 10);
}
const r = await report();
on = false;
await Promise.all(playing);
say('32 bet', r);
waited.sort((a, b) => a - b);
say('they wait for an answer (ms)', { half: waited[waited.length >> 1], p99: waited[Math.floor(waited.length * 0.99)], longest: waited.at(-1) });
console.log(`${(bets / r.seconds).toFixed(0)} bets and ${(moves / r.seconds).toFixed(0)} moves a second, ${refused} refused ${JSON.stringify(why)}; write-ahead log in MB every 5 s: ${sizes.join(' ')}`);
for (const p of match) p.dispose();
await server.stop('SIGKILL');
process.exit(0);
