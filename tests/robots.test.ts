// Choosing a robot: who may wear which, what reaches the other players, and
// that it is only a look. And what a frag pays, said as it happens. The hit
// tests run a real game server.
//   node --import tsx --test tests/robots.test.ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { startServer, type TestServer } from './helpers/server';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-robots-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';
process.env.APP_BASE_URL = 'https://arena.test';

const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const econ = await import('../server/economy');
const { BODIES, bodyOf } = await import('../src/game/bodies');
const { itemDef } = await import('../src/game/items/catalog');
const { MAPS } = await import('../src/game/arena-map-data');
const { validPlayerMove } = await import('../server/game-validation');
const { decodeState, toView } = await import('../src/game/netcodec');
const { BOT_HEADSHOT_THRESHOLD, BOT_HEIGHT, HEADSHOT_FRAC, PLAYER_HEIGHT } = await import('../src/game/constants');

let server: TestServer;
let url = '';
const open = new Set<WebSocket>();
before(async () => { server = await startServer({ MAX_WS_PER_IP: '20' }); url = server.http; });
after(async () => {
  for (const ws of open) ws.terminate();
  await server?.stop();
  sqlite.close();
  rmSync(dataDir, { recursive: true, force: true });
});
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function earnCrumb(p: string): void {
  for (let i = 0; i < 5; i++) db.recordMatch({ playerId: p, userName: p, kills: 1, deaths: 0, wins: 0, bestStreak: 1, headshots: 0, shotsFired: 9, shotsHit: 1, accuracy: 11, offline: false, finished: true, now: Date.now() });
}
function session(id: string): string {
  const token = randomBytes(32).toString('base64url');
  db.createSession(token, id, Date.now());
  return token;
}
function account(id: string): string {
  db.createUser({ id, username: id, usernameLower: id, pwHash: '00', pwSalt: 'x', email: null, createdAt: Date.now() });
  return id;
}

test('three robots are free for everyone, Crumb is earned, none is an item', () => {
  const p = account('robo');
  for (const id of ['body.classic', 'body.chunk', 'body.dart']) {
    assert.ok(econ.equipSlot(p, 'body', `def:${id}`).ok, id);
    assert.equal(bodyOf(econ.looksFor(p)), id);
    assert.equal(bodyOf(econ.guestLoadout([`def:${id}`]).looks), id);
  }
  assert.deepEqual(econ.equipSlot(p, 'body', 'def:body.crumb'), { ok: false, error: 'not_owned' });
  assert.deepEqual(econ.equipSlot(p, 'hat', 'def:body.dart'), { ok: false, error: 'slot_mismatch' });
  earnCrumb(p);
  assert.ok(econ.equipSlot(p, 'body', 'def:body.crumb').ok);
  assert.equal(bodyOf(econ.looksFor(p)), 'body.crumb');
  assert.ok(!econ.equipSlot('', 'body', 'def:body.dart').ok);
  for (const b of BODIES) {
    const d = itemDef(b.id)!;
    assert.ok(!d.tradable && !d.inCases && econ.buyPriceOf(d) === null, b.id);
  }
});

test('a guest gets a free robot and nothing else; missing or unknown is Classic', () => {
  assert.deepEqual(econ.guestLoadout(['def:body.crumb', 'def:title.ranked', 'def:emblem.star', 'def:card.kiln', 'nope']).looks, {});
  assert.deepEqual(econ.guestLoadout(['def:title.ranked', 'def:body.chunk']).looks, { body: { d: 'body.chunk' } });
  assert.equal(bodyOf(undefined), 'body.classic');
  assert.equal(bodyOf({}), 'body.classic');
  assert.equal(bodyOf({ body: { d: 'body.from-next-year' } }), 'body.classic');
});

// ── Hits ─────────────────────────────────────────────────────────────────────
type Client = Awaited<ReturnType<typeof connect>>;
async function connect(session = '') {
  const ws = new WebSocket(`${url.replace('http:', 'ws:')}/ws/instagib`, { origin: 'https://arena.test', headers: { Cookie: session ? `igsession=${session}` : '' } });
  open.add(ws);
  const got: any[] = [];
  let state: any;
  ws.on('message', (raw, binary) => {
    if (binary) state = decodeState(toView(raw as Buffer)) ?? state;
    else got.push(JSON.parse(raw.toString()));
  });
  await new Promise<void>((ok, no) => {
    ws.once('open', () => ok());
    ws.once('error', no);
  });
  const until = async <T>(f: () => T | undefined, what: string): Promise<T> => {
    for (let i = 0; i < 300; i++) {
      const v = f();
      if (v) return v;
      await pause(20);
    }
    throw new Error(`missing ${what}`);
  };
  return {
    ws, got, until,
    send: (m: object) => ws.send(JSON.stringify(m)),
    wait: (type: string) => until(() => got.find((m) => m.type === type), type),
    me: (id: string) => state?.players.find((p: any) => p.id === id),
  };
}

// Walk to a floor cell in one-metre moves the server accepts. On a busy machine
// moves arrive in a bunch and the server shortens them: go on from there.
async function walk(c: Client, id: string, tx: number, tz: number): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await steps(c, id, tx, tz);
    const at = c.me(id);
    if (at && Math.hypot(at.x - tx, at.z - tz) < 0.02) return;
  }
  throw new Error('did not get there');
}
async function steps(c: Client, id: string, tx: number, tz: number): Promise<void> {
  await pause(150); // somebody joining starts the match, which moves whoever was waiting
  const from = await c.until(() => c.me(id), 'a position');
  const b = MAPS.find((m) => m.id === 'causeway')!.map.bounds;
  const floor = 0.05;
  type Cell = [number, number, number];
  const first: Cell = [Math.round(from.x), Math.round(from.z), from.y > 0.5 ? from.y : floor];
  const seen = new Map<string, Cell | null>([[first.join(), null]]);
  const queue = [first];
  let end: Cell | null = null;
  for (let i = 0; i < queue.length && !end; i++) {
    const at = queue[i];
    const [x, z, y] = at;
    if (x === tx && z === tz && y === floor) end = at;
    const next: Cell[] = [[x + 1, z, y], [x - 1, z, y], [x, z + 1, y], [x, z - 1, y]];
    if (y !== floor) next.push([x, z, floor]);
    for (const n of next) {
      if (n[0] <= b.min.x || n[0] >= b.max.x || n[1] <= b.min.z || n[1] >= b.max.z || seen.has(n.join())) continue;
      if (!validPlayerMove('causeway', { x, y, z }, { x: n[0], y: n[2], z: n[1] })) continue;
      seen.set(n.join(), at);
      queue.push(n);
    }
  }
  assert.ok(end, 'no way there');
  const path: Cell[] = [];
  for (let at: Cell | null = end; at; at = seen.get(at.join()) ?? null) path.unshift(at);
  let last = path[0][2];
  for (const [x, z, y] of path) {
    for (let fy = last - 0.4; fy > y; fy -= 0.4) {
      c.send({ type: 'pos', x, y: fy, z, yaw: 0 });
      await pause(30);
    }
    c.send({ type: 'pos', x, y, z, yaw: 0 });
    last = y;
    await pause(30);
  }
  await pause(120);
}

// The second one's arrival starts the match; the shields last 1.5 s from the end of its countdown.
const shieldsOver = (joined: { resumeAt: number }) => pause(Math.max(0, joined.resumeAt + 1_600 - Date.now()));

test('the server gives every robot the same hitbox', { timeout: 40_000 }, async () => {
  // One private room per robot, all at once. The same four shots at each: past
  // its side, over its head, past its other side, then just inside the edge.
  // Crumb is earned, so its wearer has an account.
  const toast = account('toast');
  earnCrumb(toast);
  assert.ok(econ.equipSlot(toast, 'body', 'def:body.crumb').ok);
  const results = await Promise.all(
    ['', ...BODIES.map((x) => x.id)].map(async (body) => {
      const a = await connect();
      const b = await connect(body === 'body.crumb' ? session(toast) : '');
      const aid = (await a.wait('welcome')).clientId;
      const bid = (await b.wait('welcome')).clientId;
      a.send({ type: 'create', isPublic: false, mode: 'ffa', mapId: 'causeway' });
      const { roomId } = await a.wait('created');
      a.send({ type: 'join', roomId });
      await a.wait('joined');
      if (body && body !== 'body.crumb') b.send({ type: 'loadout', uids: [`def:${body}`] });
      b.send({ type: 'join', roomId });
      const joined = await b.wait('joined');
      // Everyone in the room is told which robot it is.
      await a.until(() => a.got.some((m) => m.type === 'meta' && m.players.some((p: any) => p.id === bid && bodyOf(p.looks) === (body || 'body.classic'))), `${body} in the room`);
      await Promise.all([walk(a, aid, -15, 5), walk(b, bid, -15, 9)]);
      await shieldsOver(joined);
      const shoot = async (dx: number, y: number): Promise<boolean> => {
        a.send({ type: 'shoot', ox: -15 + dx, oy: y, oz: 5, dx: 0, dy: 0, dz: 1, maxDist: 220, renderTime: Date.now() });
        await pause(1350);
        return a.got.some((m) => m.type === 'kill' && m.victimId === bid);
      };
      const top = 0.05 + PLAYER_HEIGHT;
      const hits = [await shoot(0.42, 1.2), await shoot(0, top + 0.03), await shoot(-0.42, 1.2), await shoot(0.38, top - 0.03)];
      a.ws.close();
      b.ws.close();
      return hits;
    }),
  );
  assert.equal(results.length, 5);
  for (const r of results) assert.deepEqual(r, [false, false, false, true]);
});

test('only the head is a headshot: the line is at 1.40 m, for people and for bots', { timeout: 40_000 }, async () => {
  assert.equal(HEADSHOT_FRAC, 0.78);
  assert.equal(BOT_HEADSHOT_THRESHOLD * BOT_HEIGHT, HEADSHOT_FRAC * PLAYER_HEIGHT);
  const line = 0.05 + PLAYER_HEIGHT * HEADSHOT_FRAC;
  const headshots = await Promise.all(
    [line - 0.02, line + 0.02].map(async (y) => {
      const a = await connect();
      const b = await connect();
      const aid = (await a.wait('welcome')).clientId;
      const bid = (await b.wait('welcome')).clientId;
      a.send({ type: 'create', isPublic: false, mode: 'ffa', mapId: 'causeway' });
      const { roomId } = await a.wait('created');
      a.send({ type: 'join', roomId });
      await a.wait('joined');
      b.send({ type: 'join', roomId });
      const joined = await b.wait('joined');
      await Promise.all([walk(a, aid, -15, 5), walk(b, bid, -15, 9)]);
      await shieldsOver(joined);
      a.send({ type: 'shoot', ox: -15, oy: y, oz: 5, dx: 0, dy: 0, dz: 1, maxDist: 220, renderTime: Date.now() });
      const kill = await a.until(() => a.got.find((m) => m.type === 'kill' && m.victimId === bid), `the frag at ${y}`);
      a.ws.close();
      b.ws.close();
      return !!kill.headshot;
    }),
  );
  assert.deepEqual(headshots, [false, true]);
});

test('a frag tells its maker what it paid, and the match pays exactly that', { timeout: 40_000 }, async () => {
  const people = await Promise.all(['ann', 'ben', 'cat'].map(async (id) => {
    const c = await connect(session(account(id)));
    return { ...c, id: (await c.wait('welcome')).clientId as string };
  }));
  const [a, b, c] = people;
  a.send({ type: 'create', isPublic: false, mode: 'ffa', mapId: 'causeway' });
  const { roomId } = await a.wait('created');
  a.send({ type: 'join', roomId });
  await a.wait('joined');
  b.send({ type: 'join', roomId });
  await b.wait('joined');
  c.send({ type: 'join', roomId });
  const joined = await c.wait('joined');
  await Promise.all([walk(a, a.id, -15, 5), walk(b, b.id, -15, 7), walk(c, c.id, -15, 9)]);
  await shieldsOver(joined);
  const frags = () => a.got.filter((m) => m.type === 'kill' && m.killerId === a.id);
  for (let n = 1; n <= 2; n++) {
    a.send({ type: 'shoot', ox: -15, oy: 1.2, oz: 5, dx: 0, dy: 0, dz: 1, maxDist: 220, renderTime: Date.now() });
    await a.until(() => frags().length === n, `frag ${n}`);
    await pause(1250);
  }
  assert.deepEqual(frags().map((m) => m.xp), [
    [{ why: 'kill', xp: 10 }, { why: 'streak', xp: 4 }, { why: 'first-blood', xp: 5 }],
    [{ why: 'kill', xp: 10 }, { why: 'streak', xp: 4 }, { why: 'double-kill', xp: 5 }],
  ]);
  // Nobody else is told.
  for (const p of [b, c]) for (const m of p.got.filter((x) => x.type === 'kill')) assert.equal('xp' in m, false);
  a.send({ type: 'leave' });
  const { xpLines } = await a.wait('progression');
  const line = (key: string) => xpLines.find((l: any) => l.key === key);
  assert.deepEqual(['kills', 'headshots', 'streak', 'medals'].map((k) => line(k)?.xp), [20, undefined, 8, 10]);
  assert.equal(line('medals').detail, 'First Blood · Double Kill');
});
