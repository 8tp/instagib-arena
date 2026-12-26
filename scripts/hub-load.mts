// What a full Drive-in costs the server beside a full match: 32 people, twelve parked cars,
// two case battles all the time and everybody at the machines who fits, with eight in a match.
//   node --import tsx scripts/hub-load.mts [seconds for each part, 40] [minutes after that, 0] [ms between two bets, 250]
import { randomBytes } from 'node:crypto';
import { createRoom, pause, player, startServer, testEnv, until, type Player } from '../tests/helpers/server';

const [seconds, minutes, gap] = [Number(process.argv[2] ?? 40), Number(process.argv[3] ?? 0), Number(process.argv[4] ?? 250)];
testEnv('hub-load');
const { enter, post, stand, thing, trader } = await import('../tests/helpers/hub');
type Visitor = Awaited<ReturnType<typeof enter>>;
const { sqlite } = await import('../server/sqlite');
const { listItem } = await import('../server/market');
const { betsFor } = await import('../src/game/casino/rules');
const { mapById } = await import('../src/game/arena-map-data');
const { HUB, HUB_BATTLE, HUB_MAP } = await import('../src/game/hub/protocol');
const { CARS } = await import('../src/game/hub/cars');

// The two limits are the Dockerfile's.
const server = await startServer({ NODE_ENV: 'production' }, ['--expose-gc', '--max-semi-space-size=8', '--max-old-space-size=512', '--import', 'tsx', 'scripts/hub-load-server.mts']);
const report = (gc = false) => new Promise<any>((done) => { server.child.once('message', done); server.child.send({ report: true, gc }); });
const f = (x: number, n = 2) => x.toFixed(n);

// ── The match ────────────────────────────────────────────────────────────────
const room = await createRoom(server, { mode: 'ffa', capacity: 8, bots: false });
const match: Player[] = [];
for (let i = 0; i < 8; i++) match.push(await player(server, room));
for (const p of match) p.approach = 'nearest';
const shots = setInterval(() => { for (const p of match) if (Math.random() < 0.25) p.shootAt(); }, 250);

// ── Bytes, as they come off the wire ─────────────────────────────────────────
type Wire = { _socket?: { bytesRead: number; bytesWritten: number } };
const lines = new Map<string, () => Wire[]>([['in the match', () => match.map((p) => (p.net as unknown as { ws: Wire }).ws)]]);
let was = new Map<Wire, [number, number]>();
const bytes = (secs: number): string => {
  const now = new Map<Wire, [number, number]>();
  const out = [...lines].map(([name, of]) => {
    let [down, up, n] = [0, 0, 0];
    for (const w of of()) {
      const s = w?._socket;
      if (!s) continue;
      now.set(w, [s.bytesRead, s.bytesWritten]);
      const b = was.get(w);
      if (b) { down += s.bytesRead - b[0]; up += s.bytesWritten - b[1]; n += 1; }
    }
    return `${name} ${f(down / 1024 / secs / Math.max(1, n))} down, ${f(up / 1024 / secs / Math.max(1, n))} up`;
  });
  was = now;
  return out.join('; ');
};
async function part(name: string, secs: number, gc = false): Promise<void> {
  await report();
  bytes(1);
  await pause(secs * 1_000);
  const wire = bytes(secs);
  const r = await report(gc);
  const t = (ms: number) => r.timers.find((x: any) => Math.abs(x.ms - ms) < 0.01);
  console.log(`\n${name} (${f(r.seconds, 0)} s)\n  one core ${f(r.core * 100, 1)} %, thread busy ${f(r.busy * 100, 1)} %, memory ${f(r.memory.rss, 0)} MB, heap ${f(r.memory.heap, 0)}${gc ? ' after tidying up' : ''}\n  nothing else could run for: p99 ${f(r.loop.p99)}, p99.9 ${f(r.loop.p999)}, longest ${f(r.loop.max)} ms\n  kB/s for each: ${wire}`);
  for (const [who, ms] of [['match tick', 1000 / 64], ['Drive-in tick', 1000 / HUB.down]] as const) {
    const x = t(ms);
    if (x) console.log(`  ${who}: mean ${f(x.mean, 3)}, p50 ${f(x.p50, 3)}, p99 ${f(x.p99, 3)}, p99.9 ${f(x.p999, 3)}, longest ${f(x.max)} ms, over 2 ms ${x.over2} of ${x.n}`);
  }
}

await pause(3_000);
await part('Eight in a match, nobody at the Drive-in', seconds);

// ── The Drive-in ─────────────────────────────────────────────────────────────
const { seats = [], stalls } = mapById(HUB_MAP).hub!;
const people: { id: string; c: Visitor }[] = [];
for (let i = 0; i < HUB.people; i++) {
  const id = await trader();
  people.push({ id, c: await enter(server, id) });
}
sqlite.prepare(`UPDATE instagib_stats SET credits = 50000000 WHERE player_id LIKE 'h%'`).run();
const [hall, fighters, walkers] = [people.slice(0, seats.length), people.slice(seats.length, seats.length + 4), people.slice(seats.length + 4)];
for (const [name, of] of [['at a machine', hall], ['in a battle', fighters], ['walking about', walkers]] as const) lines.set(name, () => of.map(({ c }) => c.ws as unknown as Wire));
let on = true;
const count: Record<string, number> = {};
const add = (what: string): void => { count[what] = (count[what] ?? 0) + 1; };
const jobs: Promise<unknown>[] = [];
const job = (what: string, go: () => Promise<void>): void => {
  jobs.push((async () => { while (on) try { await go(); } catch (err) { if (!on) return; add(`${what}: ${String((err as Error).message).slice(0, 60)}`); await pause(500); } })());
};

// Twelve cars, with twelve things each on sale. First those who walk about and fight, then some who play.
const owners = [...walkers, ...fighters, ...hall].slice(0, stalls.length);
for (const [i, { id, c }] of owners.entries()) {
  const car = CARS[i % CARS.length].id;
  const uids = Array.from({ length: 12 }, (_, k) => thing(id, ['hat.tophat', 'hat.cap'][k % 2]));
  for (const [k, uid] of uids.entries()) { const r = listItem(id, uid, 2_000 + k * 10); if (!r.ok) add(`list: ${r.error}`); }
  if (i % CARS.length) await post(server, id, 'inventory/equip', { slot: 'car', uid: thing(id, car) });
  c.send({ type: 'hub-park', place: i, show: uids.slice(0, 3) });
}
const cars = new Set<string>();
await until('all the cars', () => { for (const m of walkers[0].c.messages) if (m.type === 'hub-cars') for (const x of m.cars) cars.add(x.who); return cars.size === stalls.length; }, 10_000);
// Everybody looks into one of the windows, and something is bought every few seconds.
for (const [i, { c }] of walkers.entries()) c.send({ type: 'hub-car-look', place: i % stalls.length });
let bought = 0;
job('buy', async () => {
  await pause(3_000);
  const row = sqlite.prepare(`SELECT id, seller_id FROM instagib_market WHERE state = 'active' ORDER BY RANDOM() LIMIT 1`).get() as { id: number; seller_id: string } | undefined;
  const who = people[(bought += 1) % people.length];
  if (!row || row.seller_id === who.id) return;
  const r = await post(server, who.id, 'market/buy', { id: row.id });
  add(r.ok ? 'bought' : `buy: ${(await r.json() as { error: string }).error}`);
});

// Ten walk in circles, as often as a browser says so.
let step = 0;
const legs = setInterval(() => {
  step += 1;
  for (const [i, { c }] of walkers.entries()) { const s = c.last('joined')?.spawn ?? c.at; (c as any).home ??= s; const h = (c as any).home; stand(c, h.x + Math.sin(step / 10 + i) * 1.5, h.y, h.z + Math.cos(step / 10 + i) * 1.5); }
}, 1000 / HUB.up);

// The hall: as fast as `gap` allows.
for (const [i, { c }] of hall.entries()) c.send({ type: 'hub-sit', seat: i });
await until('a full hall', () => { const at = new Set<number>(); for (const m of walkers[0].c.messages) if (m.type === 'hub-corner') for (const s of m.seats ?? []) if (s.who) at.add(s.seat); return at.size === seats.length; }, 10_000);
for (const [i, { id, c }] of hall.entries()) {
  const game = seats[i].game as Parameters<typeof betsFor>[0];
  const choice = game === 'drop' ? { risk: (['low', 'middle', 'high'] as const)[i % 3], rows: 16 as const } : game === 'mines' ? { mines: 3 } : {};
  const list = betsFor(game, choice);
  const answer = async (msg: object): Promise<any> => {
    c.messages.length = 0;
    c.send(msg);
    return until('an answer', () => c.messages.find((x) => x.type === 'casino' || x.type === 'casino-round' || x.type === 'casino-no'), 10_000);
  };
  let { next } = await answer({ type: 'casino' });
  sqlite.prepare('UPDATE instagib_casino_accounts SET day = ?, lost = -1000000000 WHERE player_id = ?').run(Math.floor(Date.now() / 86_400_000), id);
  job('hall', async () => {
    const from = performance.now();
    let r = await answer({ type: 'casino-bet', n: next, game, bet: list[0], ...choice });
    add(r.type === 'casino-round' ? 'bets' : `bet: ${r.why}`);
    while (r.type === 'casino-round' && !r.done && on) {
      const move = game === 'mines' ? (r.step >= 3 ? 'take' : `open:${r.step * 7}`) : game === 'poker' ? 'draw:01' : game === 'double' ? 'film:western' : 'stand';
      const said = await answer({ type: 'casino-move', n: r.n, step: r.step, move });
      if (said.type === 'casino-round') r = said;
      else await pause(said.ms ?? 50);
    }
    next = r.next ?? next;
    await pause(Math.max(0, gap - (performance.now() - from)));
  });
}

// Two battles, one after the other. Yesterday's don't count towards the day's ten.
for (const [a, b] of [[fighters[0], fighters[1]], [fighters[2], fighters[3]]]) {
  job('battle', async () => {
    for (const { id, c } of [a, b]) {
      c.messages.length = 0;
      sqlite.prepare('UPDATE instagib_battles SET at = at - 172800000, end_at = end_at - 172800000 WHERE shown = 1 AND at > ? AND (from_id = ? OR to_id = ?)').run(Date.now() - 86_400_000, id, id);
      sqlite.prepare('UPDATE instagib_casino_accounts SET lost = -1000000000 WHERE player_id = ?').run(id);
    }
    const get = (c: Visitor, type: string, ms = 10_000): Promise<any> => until(type, () => c.messages.findLast((m) => m.type === type) ?? (c.messages.some((m) => m.type === 'hub-ask-no') && (() => { throw new Error(c.last('hub-ask-no').why); })()), ms);
    a.c.send({ type: 'hub-ask', to: b.c.id, kind: 'battle' });
    const ask = await get(b.c, 'hub-ask');
    b.c.send({ type: 'hub-answer', id: ask.id, yes: true });
    const terms = await get(a.c, 'hub-battle');
    a.c.send({ type: 'hub-battle-terms', id: terms.id, no: terms.no, caseId: terms.caseId, rounds: 5 });
    await pause(HUB_BATTLE.waitMs + 300);
    const { no } = a.c.last('hub-battle');
    for (const { c } of [a, b]) c.send({ type: 'hub-battle-agree', id: terms.id, no, mine: randomBytes(16).toString('hex') });
    const show = await get(a.c, 'hub-battle-show');
    add(`battles of ${show.rounds.length}`);
    await pause(HUB_BATTLE.firstMs + HUB_BATTLE.roundMs * (show.rounds.length - 1) + HUB_BATTLE.lastMs + 6_000); // and the thirty seconds between two questions
  });
}
const tidy = setInterval(() => { for (const { c } of [...walkers, ...fighters]) if (c.messages.length > 400) c.messages.splice(1, c.messages.length - 200); for (const p of match) { p.kills.length = 0; p.events.length = 0; } }, 5_000);

const joins = match.map((p) => p.joins + p.drops);
await pause(5_000);
await part('32 at the Drive-in and eight in a match', seconds);
if (minutes) {
  await part('… the memory to begin with', 5, true);
  for (let m = 1; m <= minutes; m++) await part(`… minute ${m}`, 60, m === minutes);
}
const live = await (await fetch(`${server.http}/api/live`)).json() as { hub: number };
console.log(`\nAt the end: ${live.hub} at the Drive-in, ${match.filter((p) => (p.net as any).ws?.readyState === 1).length} in the match (${match.reduce((n, p, i) => n + p.joins + p.drops - joins[i], 0)} times somebody dropped out). What happened: ${JSON.stringify(count)}`);
on = false;
for (const t of [legs, shots, tidy]) clearInterval(t);
for (const p of match) p.dispose();
await server.stop('SIGKILL');
process.exit(0);
