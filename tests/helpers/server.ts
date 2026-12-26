// Shared test harness: the real server in a child process, raw sockets, and
// players that drive the real NetClient (src/game/net.ts).
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import Database from 'better-sqlite3';
import { WebSocket as WsSocket } from 'ws';
import { rayAabb } from '../../src/game/collision';
import { ONLINE_MAP_POOL } from '../../src/game/arena-data';
import { mapById } from '../../src/game/arena-map-data';
import { KILLCAM_DURATION_SEC, LATER_MODES } from '../../src/game/constants';
import { navFor, nearestNode } from '../../src/game/bot-nav';
import type { KillEvent, NetClient as NetClientType, Vec3 } from '../../src/game/net';
import { RankedLine } from '../../src/game/ranked-line';

export const ORIGIN = 'https://arena.test';
// Everything a test opened, closed with its server: a failed assertion must not
// leave timers and sockets holding the process.
const opened = new Set<() => void>();
// The same for the servers: all of a file's are stopped when its last test is over, passed
// or not. One left running holds the file, and with it the whole run, for ever.
const started = new Set<TestServer>();
if (/\.test\.ts$/.test(process.argv[1] ?? '')) after(async () => { for (const s of started) await s.stop(); });

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function until<T>(what: string, check: () => T | undefined | null | false, ms = 5_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = check();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await pause(15);
  }
}

// Call before importing any server/ module: they open the database on import.
export function testEnv(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `instagib-${name}-`));
  process.env.DATA_DIR = dir;
  process.env.NODE_ENV = 'production';
  process.env.APP_BASE_URL = ORIGIN;
  process.env.TRUST_PROXY_HOPS = '0';
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  // Live, one process has the database. Here the test writes beside its server, and a
  // transaction that reads before it writes is told SQLITE_BUSY at once, without the
  // wait that a first write gets. So they all start as writers, and wait their turn.
  const make = Database.prototype.transaction;
  Database.prototype.transaction = function (this: Database.Database, fn: never) { return make.call(this, fn).immediate; } as typeof make;
  return dir;
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as { port: number };
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

export type TestServer = {
  child: ChildProcess;
  http: string;
  ws: string;
  logs: () => string;
  freeze: (ms: number) => void;
  stop: (signal?: NodeJS.Signals) => Promise<number | null>;
};

const FROM_SOURCE = ['--import', 'tsx', 'server/index.ts'];
export async function startServer(env: Record<string, string> = {}, args = FROM_SOURCE): Promise<TestServer> {
  const port = Number(env.PORT) || await freePort();
  const child = spawn(process.execPath, args, {
    env: { ...process.env, NODE_OPTIONS: '--import ./tests/helpers/child.mjs', PORT: String(port), HOST: '127.0.0.1', ...env },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let logs = '';
  child.stdout?.on('data', (d) => { logs += d; });
  child.stderr?.on('data', (d) => { logs += d; });
  const http = `http://127.0.0.1:${port}`;
  const server: TestServer = {
    child,
    http,
    ws: `ws://127.0.0.1:${port}/ws/instagib`,
    logs: () => logs,
    freeze: (ms) => { child.send({ freeze: ms }); },
    stop: async (signal = 'SIGTERM') => {
      for (const close of opened) close();
      opened.clear();
      if (child.exitCode !== null || child.signalCode !== null) return child.exitCode;
      const exit = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
      child.kill(signal);
      setTimeout(() => child.kill('SIGKILL'), 20_000).unref(); // it does not want to: that is a failed test, not an endless one
      return exit;
    },
  };
  started.add(server);
  process.on('exit', () => child.kill('SIGKILL'));
  for (let i = 0; i < 600; i++) {
    if (child.exitCode !== null) throw new Error(`server exited: ${logs}`);
    try { if ((await fetch(`${http}/api/health`)).ok) return server; } catch { /* booting */ }
    await pause(50);
  }
  child.kill('SIGKILL'); // or the test file would wait for it for ever
  throw new Error(`server did not boot: ${logs}`);
}

// A registered account with a live session; returns the session cookie value.
export async function account(id: string, username: string): Promise<string> {
  const db = await import('../../server/db');
  db.createUser({ id, username, usernameLower: username.toLowerCase(), pwHash: '00'.repeat(64), pwSalt: 'test', email: null, createdAt: Date.now() - 48 * 3_600_000 });
  const token = randomBytes(32).toString('base64url');
  db.createSession(token, id, Date.now());
  return token;
}

export type RawClient = {
  ws: WsSocket;
  id: string;
  messages: any[];
  send: (m: unknown) => void;
  wait: (type: string, ms?: number) => Promise<any>;
  last: (type: string) => any;
};
// `maps`: what its client has; null = it says nothing, like one from before.
export async function rawClient(server: TestServer, cookie = '', maps: readonly string[] | null = ONLINE_MAP_POOL, origin = ORIGIN): Promise<RawClient> {
  const ws = new WsSocket(server.ws, { origin, headers: cookie ? { Cookie: `igsession=${cookie}` } : {} });
  opened.add(() => ws.terminate());
  const messages: any[] = [];
  ws.on('message', (raw, binary) => { if (!binary) messages.push(JSON.parse(raw.toString())); });
  await new Promise<void>((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const wait = (type: string, ms = 4_000) => until(type, () => messages.find((m) => m.type === type), ms);
  const id = (await wait('welcome')).clientId as string;
  if (maps) ws.send(JSON.stringify({ type: 'hello', maps, modes: LATER_MODES }));
  return { ws, id, messages, wait, send: (m) => ws.send(JSON.stringify(m)), last: (type) => messages.findLast((m) => m.type === type) };
}

export async function createRoom(server: TestServer, opts: { mode?: string; mapId?: string; isPublic?: boolean; capacity?: number; bots?: boolean } = {}): Promise<string> {
  const c = await rawClient(server);
  c.send({ type: 'create', isPublic: false, mode: 'ffa', mapId: 'causeway', capacity: 8, ...opts });
  const { roomId } = await c.wait('created');
  c.ws.close();
  return roomId;
}

const into = new Map<string, Map<number, number[]>>(); // per map: node → where you can come from
const HOP = 0.05;
const free = (mapId: string, x: number, y: number, z: number) => !mapById(mapId).boxes.some((b) => x - 0.41 < b.max.x && x + 0.41 > b.min.x && z - 0.41 < b.max.z && z + 0.41 > b.min.z && y + 0.02 < b.max.y && y + 1.79 > b.min.y);
// Every link is taken up, across and down, so the server never sees a corner cut.
const canHop = (mapId: string, a: Vec3, b: Vec3): boolean => {
  const top = Math.max(a.y, b.y) + HOP;
  for (let y = top; y >= a.y; y -= 0.1) if (!free(mapId, a.x, y, a.z)) return false;
  for (let y = top; y >= b.y; y -= 0.1) if (!free(mapId, b.x, y, b.z)) return false;
  for (let t = 0; t <= 1; t += 0.05) if (!free(mapId, a.x + (b.x - a.x) * t, top, a.z + (b.z - a.z) * t)) return false;
  return true;
};
// The way there: the bots' routes.
type Step = Vec3 & { mid?: boolean }; // mid-jump: no place to think again
function wayTo(mapId: string, from: Vec3, to: Vec3): Step[] {
  const nav = navFor(mapById(mapId));
  const near = nav.nodes.filter((n) => Math.hypot(n.x - from.x, n.y - from.y, n.z - from.z) < 4)
    .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y, a.z - from.z) - Math.hypot(b.x - from.x, b.y - from.y, b.z - from.z));
  const start = near.find((n) => canHop(mapId, from, n))?.id ?? -1; // not the one behind the wall
  const goal = nearestNode(nav, to);
  if (start < 0 || goal < 0) return [];
  const came = new Map<number, number>([[goal, -1]]);
  let back = into.get(mapId);
  if (!back) {
    into.set(mapId, back = new Map());
    for (const n of nav.nodes) for (const l of n.links) if (canHop(mapId, n, nav.nodes[l.to])) back.set(l.to, [...(back.get(l.to) ?? []), n.id]);
  }
  const queue = [goal];
  for (let i = 0; i < queue.length && !came.has(start); i++) for (const n of back.get(queue[i]) ?? []) if (!came.has(n)) { came.set(n, queue[i]); queue.push(n); }
  const way: Step[] = [];
  let last = from;
  for (let n = came.has(start) ? start : -1; n >= 0; n = came.get(n)!) {
    const { x, y, z } = nav.nodes[n];
    const top = Math.max(last.y, y) + HOP;
    way.push({ x: last.x, y: top, z: last.z, mid: true }, { x, y: top, z, mid: true }, { x, y, z });
    last = { x, y, z };
  }
  return way;
}
const WALK = 6 / 64; // metres per tick, slower than a real player runs

// A player: the real NetClient, a body that sways around its spawn at 64Hz, and
// a perfect-aim trigger for when a test needs frags.
export type Player = {
  net: NetClientType;
  ranked: RankedLine; // each their own; a page has one for all its connections
  pos: Vec3;
  mapId: string;
  joins: number;
  drops: number;
  fails: string[];
  kills: KillEvent[];
  events: { type: string; data: any }[];
  hold: boolean; // stand still
  approach: string | null; // walk to this player, or the 'nearest' opponent: people who never move may never see each other
  goal: Vec3 | null; // walk there and stay
  teleport: (to: Vec3) => void; // what the client's own practice bots do to a lone player
  shootAt: (id?: string) => boolean; // one aimed shot at a visible, killable opponent
  setCookie: (value: string) => void; // used from the next reconnect on
  dispose: () => void;
};
export async function player(server: TestServer, roomId: string, cookie = '', spectate = false, ranked = new RankedLine()): Promise<Player> {
  class Socket extends WsSocket {
    constructor(url: string) {
      super(url, { origin: ORIGIN, headers: cookie ? { Cookie: `igsession=${cookie}` } : {} });
      this.binaryType = 'arraybuffer';
    }
  }
  const { NetClient } = await import('../../src/game/net');
  let home: Vec3 = { x: 0, y: 0, z: 0 };
  let up = false;
  const p = { ranked, joins: 0, drops: 0, fails: [], kills: [], events: [], hold: false, approach: null, goal: null, pos: { ...home }, mapId: 'causeway' } as unknown as Player;
  let way: Step[] = [];
  let planned = 0;
  let landed = true;
  let deadUntil = 0; // the killcam: no walking, no shooting
  const seat = (at: Vec3) => { home = { ...at }; p.pos = { ...at }; way = []; landed = true; };
  const note = (type: string, data: unknown) => { p.events.push({ type, data }); };
  p.net = new NetClient({
    url: server.ws,
    name: 'x',
    roomId,
    line: ranked,
    spectate,
    listener: (_r, m) => {
      if (m.status === 'open') up = true;
      if (m.status === 'closed' && up) { up = false; p.drops += 1; }
    },
    events: {
      onKill: (k) => { p.kills.push(k); if (k.victimId === p.net.clientId) { seat(k.respawnPos); deadUntil = performance.now() + KILLCAM_DURATION_SEC * 1000; } },
      onJoined: (j) => { p.joins += 1; p.mapId = j.mapId; seat(j.spawn); note('joined', j); },
      onJoinFailed: (r) => { p.fails.push(r); },
      onSpectating: (s) => { p.mapId = s.mapId; note('spectating', s); },
      onRespawn: (at, reason) => { seat(at); note('respawn', { ...at, reason }); },
      onVoteStart: (v) => note('vote-start', v),
      onVoteUpdate: (counts, by) => note('vote', { counts, by }),
      onVoteResult: (r) => { p.mapId = r.mapId; if (r.spawn) seat(r.spawn); note('vote-result', r); },
      onProgression: (r) => note('progression', r),
      onRankedResult: (r) => note('ranked-result', r),
    },
  });
  // Each player's own socket (and cookie), on every reconnect too.
  const opponents = () => [...p.net.remotes.values()].filter((r) => r.team == null || r.team !== p.net.localTeam);
  const nearest = () => {
    const far = (r: { pos: Vec3 }) => Math.hypot(r.pos.x - home.x, r.pos.y - home.y, r.pos.z - home.z);
    return opponents().sort((x, y) => far(x) - far(y))[0];
  };
  const connect = p.net.connect.bind(p.net);
  p.net.connect = () => { (globalThis as any).WebSocket = Socket; connect(); };
  p.net.connect();
  let tick = 0;
  let sway = 0;
  let acc = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    while (acc + 15.625 <= now) {
      acc += 15.625;
      tick += 1;
      if (p.joins === 0) continue;
      const goal = now < deadUntil ? undefined : p.goal ? { pos: p.goal } : p.approach === 'nearest' ? nearest() : p.approach ? p.net.remotes.get(p.approach) : undefined;
      if (goal) {
        if (way.length === 0 || (landed && tick - planned > 64)) { way = wayTo(p.mapId, home, goal.pos); planned = tick; }
        const next = way[0];
        const left = next ? Math.hypot(next.x - home.x, next.y - home.y, next.z - home.z) : 0;
        landed = left <= WALK && !next?.mid;
        if (left <= WALK) { if (next) home = { ...way.shift()! }; }
        else home = { x: home.x + ((next.x - home.x) / left) * WALK, y: home.y + ((next.y - home.y) / left) * WALK, z: home.z + ((next.z - home.z) / left) * WALK };
      }
      sway += ((p.hold || goal ? 0 : 0.6) - sway) * 0.05; // walkers keep to the path
      const nx = home.x + Math.sin(tick * 0.05) * sway;
      p.pos = { x: free(p.mapId, nx, home.y, home.z) ? nx : home.x, y: home.y, z: home.z };
      p.net.sendPosition(p.pos.x, p.pos.y, p.pos.z, 0, 0, tick, 0);
    }
    p.net.interpolate(0.008);
  }, 8);
  p.setCookie = (value) => { cookie = value; };
  p.teleport = seat;
  p.shootAt = (id) => {
    if (performance.now() < deadUntil) return false;
    const o = { x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z };
    const boxes = mapById(p.mapId).boxes;
    for (const r of opponents()) {
      if ((id && r.id !== id) || r.invulnMs > 0) continue;
      const d = { x: r.pos.x - o.x, y: r.pos.y + 0.9 - o.y, z: r.pos.z - o.z };
      const l = Math.hypot(d.x, d.y, d.z);
      const u = { x: d.x / l, y: d.y / l, z: d.z / l };
      if (boxes.some((b) => { const t = rayAabb(o, u, b); return t !== null && t < l; })) continue;
      p.net.sendShot(o, u, 220);
      return true;
    }
    return false;
  };
  p.dispose = () => { clearInterval(timer); p.net.dispose(); };
  opened.add(p.dispose);
  // In or refused, either ends this at once. Long, because a busy machine can take its time; a join that hangs still fails.
  await until('player join', () => p.joins > 0 || p.fails.length > 0 || p.events.length > 0, 20_000);
  return p;
}
