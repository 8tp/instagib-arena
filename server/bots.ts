// Server-run bots: they keep a public room at five fighters so nobody ever joins
// an empty one, and step aside as people arrive.
//
// A bot is an ordinary room member with a brain (src/game/bot-brain.ts) and a
// closed socket, so spawns, lag compensation, kills and scores treat it like
// anyone else. What it never touches: leaderboards, career stats, ranked, Strange
// counters, the online count and votes (see the `brain` checks in
// instagib-game.ts). It is always labelled: `bot` in the roster and on kills, and
// the name itself starts with "BOT", so even an old client cannot take it for a
// person.
import type { WebSocket } from 'ws';
import type { BotBrain, BotObjective, BotShot, BotTarget } from '../src/game/bot-brain';
import { navFor } from '../src/game/bot-nav';
import { mapById } from '../src/game/arena-map-data';
import { ONLINE_MAP_POOL } from '../src/game/arena-data';
import { mayGloat } from '../src/game/replay-clock';
import type { GameMode } from '../src/game/constants';
import { mediumAt } from '../src/game/water/pool';
import type { Vec3 } from '../src/game/types';
import { BOT_PREFIX } from '../src/game/bot-name';
import { nextBot } from '../src/game/bot-looks';

// Off switch, and how many bots the whole server may run.
const BOTS_ON = process.env.SERVER_BOTS !== 'off';
const BOTS_MAX = Math.max(0, parseInt(process.env.SERVER_BOTS_MAX || '64', 10) || 0);

export const FIGHTERS: Record<GameMode, number> = { ffa: 5, tdm: 6, duel: 0, hill: 5 };
const TEAM_FIGHTERS = 6;
const RETURN_MS = 10_000; // a seat somebody left stays free this long before a bot takes it
const LEAVE_WAIT_MS = 20_000; // a bot that should go but will not die is taken out after this long
const MAX_STEP_MS = 40; // longest slice of movement in one go (a wall is thicker than a bot moves in it)
const LAG_HIGH_MS = 12; // smoothed loop lag above which every room's bots think every other tick…
const LAG_LOW_MS = 5; // …until it is back under this

// ── How good the bots are ──────────────────────────────────────────────────
// One number per person (the scale is in constants.ts: -1 rookie … 1 hard),
// nudged after every fight they have with a bot so that they win a little more
// than half. The room plays at the weakest person's number.
const WIN_SHARE = 0.58;
const NUDGE = 0.06;
const NUDGE_RUN = 4; // this many of the same result in a row: the guess is off, move twice as fast
const LEAD_MAX = 0.3; // how far past the room's level a stronger player's own number may climb
export const NEW_PLAYER_LEVEL = -0.3; // where a beginner settles

export type Rated = { botLevel: number; botRun: number };

export function nudgeLevel(p: Rated, won: boolean, roomLevel: number): void {
  p.botRun = won ? Math.max(1, p.botRun + 1) : Math.min(-1, p.botRun - 1);
  // Beating bots far below you says little about how good you are.
  if (won && p.botLevel >= roomLevel + LEAD_MAX) return;
  const step = Math.abs(p.botRun) >= NUDGE_RUN ? NUDGE * 2 : NUDGE;
  p.botLevel = Math.max(-1, Math.min(1, p.botLevel + step * ((won ? 1 : 0) - WIN_SHARE)));
}

// First guess for somebody we have not seen since the server started.
export function startLevel(career: { totalGames: number; totalKills: number; totalDeaths: number }): number {
  if (career.totalGames < 10) return NEW_PLAYER_LEVEL;
  const kd = career.totalKills / Math.max(1, career.totalDeaths);
  return kd < 0.7 ? 0 : kd < 1.3 ? 0.25 : 0.5;
}

// ── The game server's side of the deal ─────────────────────────────────────
type Fighter = Rated & {
  id: string;
  name: string;
  team: number | null;
  brain: BotBrain | null;
  pos: Vec3;
  renderPos: { x: number; y: number; z: number; yaw: number };
  yaw: number;
  pitch: number;
  frags: number;
  invulnUntilMs: number;
  respawnAt: number;
  disconnectedAt: number;
  posSamples: { t: number; x: number; y: number; z: number; yaw: number }[];
  posGapEma: number;
};
export type RoomBots = {
  asked: boolean | null; // the host's say (null = the default: public rooms yes, private no)
  shortSince: number; // when the room came up short of fighters (0 = it is not)
  overSince: number; // when it first had one bot too many
  debtMs: number; // time not yet stepped
  slow: boolean; // stepping every other tick right now
  goal: ((bot: { id: string; team: number | null; pos: Vec3 }) => BotObjective) | null; // a mode's place worth being (King of the Hill…): set it, bots go there
};
type BotRoom = {
  mode: GameMode;
  teams: boolean;
  mapId: string;
  isPublic: boolean;
  isRanked: boolean;
  capacity: number;
  members: Set<string>;
  state: 'active' | 'voting';
  resumeAt: number;
  matchStartAt: number;
  bots: RoomBots;
};
export type BotHost<F extends Fighter, R extends BotRoom> = {
  clients: Map<string, F>;
  rooms: Map<string, R>;
  seat: (room: R, name: string, level: number) => F; // a new bot, spawned, in `members`
  unseat: (room: R, bot: F, tell: boolean) => void;
  announce: (room: R) => void; // the roster changed
  shoot: (bot: F, shot: BotShot, now: number) => void;
  recover: (bot: F, room: R, now: number) => void; // fell out of the world
  taunt: (bot: F, room: R) => void;
};

export const newRoomBots = (asked: boolean | null): RoomBots => ({ asked, shortSince: 0, overSince: 0, debtMs: 0, slow: false, goal: null });

// A bot's socket: closed, so every broadcast skips it.
export const BOT_SOCKET = {
  readyState: 3, OPEN: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {}, ping() {},
} as unknown as WebSocket;

export class ServerBots<F extends Fighter, R extends BotRoom> {
  private total = 0;
  private slow = false;
  private tick = 0;
  cpuMs = 0; // spent thinking since boot

  constructor(private readonly host: BotHost<F, R>) {
    // 50–110 ms per map: pay at boot, never in the middle of somebody's match.
    if (this.enabled) for (const id of ONLINE_MAP_POOL) navFor(mapById(id));
  }

  get enabled(): boolean {
    return BOTS_ON && BOTS_MAX > 0;
  }
  get count(): number {
    return this.total;
  }

  allowed(room: R): boolean {
    if (!this.enabled || room.isRanked || FIGHTERS[room.mode] === 0) return false;
    return room.bots.asked ?? room.isPublic;
  }

  private split(room: R): { people: F[]; bots: F[] } {
    const people: F[] = [];
    const bots: F[] = [];
    for (const id of room.members) {
      const c = this.host.clients.get(id);
      if (c) (c.brain ? bots : people).push(c);
    }
    return { people, bots };
  }

  // Bots this room should have. Somebody whose connection dropped keeps their
  // place for as long as a seat stays free anyway.
  private wanted(room: R, people: F[], now: number): number {
    const here = people.filter((p) => p.disconnectedAt === 0 || now - p.disconnectedAt < RETURN_MS).length;
    if (people.length === 0 || !this.allowed(room)) return 0;
    return Math.max(0, Math.min(room.capacity, room.teams ? TEAM_FIGHTERS : FIGHTERS[room.mode]) - Math.max(1, here));
  }

  private level(people: F[]): number {
    let min = Infinity;
    for (const p of people) if (p.disconnectedAt === 0 && p.botLevel < min) min = p.botLevel;
    return min === Infinity ? NEW_PLAYER_LEVEL : min;
  }

  private add(room: R, level: number): void {
    const taken = new Set([...room.members].map((id) => this.host.clients.get(id)?.name ?? ''));
    const name = BOT_PREFIX + (nextBot(taken) ?? room.members.size);
    this.host.seat(room, name, level);
    this.total += 1;
  }

  private remove(room: R, bot: F, tell: boolean): void {
    this.host.unseat(room, bot, tell);
    this.total -= 1;
  }

  // In a team match the bigger side gives one up.
  private mayGo(room: R, bot: F, all: F[]): boolean {
    if (!room.teams) return true;
    const mine = all.filter((c) => c.team === bot.team).length;
    return mine * 2 >= all.length;
  }

  // The one to lose if it has to be now: somebody already down, else the lowest score.
  private pickOut(room: R, now: number): F | null {
    const { people, bots } = this.split(room);
    const pool = bots.filter((b) => this.mayGo(room, b, [...people, ...bots]));
    return (pool.length ? pool : bots).sort((a, b) => Number(b.respawnAt > now) - Number(a.respawnAt > now) || a.frags - b.frags)[0] ?? null;
  }

  // Set the room up for a match about to start: exactly the right number, now.
  // Quiet: the caller sends the roster.
  open(room: R, now: number): void {
    const { people, bots } = this.split(room);
    const want = this.wanted(room, people, now);
    const level = this.level(people);
    for (let n = bots.length; n > want; n--) this.remove(room, this.pickOut(room, now)!, false);
    for (let n = bots.length; n < want && this.total < BOTS_MAX; n++) this.add(room, level);
    room.bots.shortSince = room.bots.overSince = 0;
    this.relevel(room);
  }

  // Somebody needs the seat this instant.
  makeRoom(room: R, now: number): void {
    const out = room.members.size >= room.capacity ? this.pickOut(room, now) : null;
    if (out) this.remove(room, out, true);
  }

  // Nobody left to play against.
  clear(room: R): void {
    for (const b of this.split(room).bots) this.remove(room, b, false);
  }

  // Somebody was called away: a bot has their seat this instant.
  fill(room: R, now: number): void {
    room.bots.shortSince = now - RETURN_MS;
    this.tend(now, [room]);
    this.relevel(room);
  }

  // Twice a second: seats that came free, bots that outstayed.
  tend(now: number, rooms = [...this.host.rooms.values()]): void {
    for (const room of rooms) {
      if (room.state !== 'active' || room.members.size === 0) continue;
      const { people, bots } = this.split(room);
      const want = this.wanted(room, people, now);
      const s = room.bots;
      s.shortSince = bots.length < want ? s.shortSince || now : 0;
      s.overSince = bots.length > want ? s.overSince || now : 0;
      if (s.shortSince && now - s.shortSince >= RETURN_MS) {
        const level = this.level(people);
        for (let n = bots.length; n < want && this.total < BOTS_MAX; n++) this.add(room, level);
        s.shortSince = 0;
        this.host.announce(room);
      } else if (s.overSince && now - s.overSince >= LEAVE_WAIT_MS) {
        this.remove(room, this.pickOut(room, now)!, true);
        s.overSince = 0;
      }
    }
  }

  // The room's level moved (a fight, somebody came or went).
  relevel(room: R): void {
    const { people, bots } = this.split(room);
    const level = this.level(people);
    // Not five copies of the same opponent: a little better, a little worse.
    bots.forEach((b, i) => b.brain!.setLevel(level + ((i % 3) - 1) * 0.12));
  }

  // A bot got a person. Now and then it taunts, if nobody else is there to see it.
  gloat(room: R, bot: F, victim: F, now: number): void {
    const eyes = [...room.members].flatMap((id) => this.host.clients.get(id) ?? []).filter((c) => c !== bot && c !== victim && c.disconnectedAt === 0 && c.respawnAt <= now);
    if (mayGloat(mapById(room.mapId).boxes, bot.pos, eyes.map((c) => c.pos), Math.random())) bot.brain?.gloat();
  }

  // A person and a bot settled a fight.
  fought(room: R, person: F, won: boolean): void {
    nudgeLevel(person, won, this.level(this.split(room).people));
    this.relevel(room);
  }

  heard(room: R, origin: Vec3, end: Vec3, shooterId: string, team: number | null): void {
    for (const id of room.members) this.host.clients.get(id)?.brain?.hearShot(origin, end, shooterId, team);
  }

  // Every snapshot tick, before the snapshot: `dtMs` of real time went by.
  step(now: number, dtMs: number, lagMs: number): void {
    if (this.total === 0) return;
    const t0 = performance.now();
    this.tick += 1;
    if (lagMs > LAG_HIGH_MS) this.slow = true;
    else if (lagMs < LAG_LOW_MS) this.slow = false;
    let i = 0;
    for (const room of [...this.host.rooms.values()]) {
      i += 1;
      if (room.state !== 'active' || room.members.size < 2) continue;
      const s = room.bots;
      s.debtMs = Math.min(100, s.debtMs + dtMs);
      if (this.slow && (this.tick + i) % 2 === 0) continue;
      const dt = s.debtMs;
      s.debtMs = 0;
      s.slow = this.slow;
      this.stepRoom(room, now, dt);
    }
    this.cpuMs += performance.now() - t0;
  }

  private stepRoom(room: R, now: number, dtMs: number): void {
    const { people, bots } = this.split(room);
    if (bots.length === 0) return;
    const map = mapById(room.mapId);
    const water = mediumAt(map, Math.max(0, now - room.matchStartAt)); // Deep End's pool; null elsewhere
    const over = bots.length - this.wanted(room, people, now);
    const steps = Math.ceil(dtMs / MAX_STEP_MS);
    const all = [...people, ...bots];
    // What a bot can see: people where everyone else sees them.
    const look = (): BotTarget[] =>
      all
        .filter((c) => c.disconnectedAt === 0 && c.respawnAt <= now)
        .map((c) => ({ id: c.id, pos: c.brain ? c.pos : c.renderPos, team: c.team, invuln: c.invulnUntilMs > now }));
    let targets = look();
    let gone = 0;
    for (const c of bots) {
      const b = c.brain!;
      if (c.respawnAt > 0) {
        // Down. One too many of us: this one does not come back.
        if (gone < over && c.respawnAt - now < 60 && this.mayGo(room, c, all)) {
          this.remove(room, c, true);
          gone += 1;
          continue;
        }
        if (c.respawnAt > now) {
          b.freeze();
          continue;
        }
        c.respawnAt = 0;
      }
      // Kills, new maps and falls move c.pos: start again from there.
      if (c.pos.x !== b.pos.x || c.pos.y !== b.pos.y || c.pos.z !== b.pos.z) b.respawn(c.pos, map);
      if (now < room.resumeAt) {
        b.freeze();
        continue;
      }
      b.objective = room.bots.goal?.(c) ?? null;
      b.medium = water;
      for (let n = 0; n < steps; n++) {
        const shot = b.step(dtMs / steps / 1000, map, targets);
        c.pos.x = b.pos.x;
        c.pos.y = b.pos.y;
        c.pos.z = b.pos.z;
        c.yaw = wrap(b.yaw + Math.PI); // brains look down +z, players down -z
        c.pitch = b.pitch;
        if (b.takeTaunt()) this.host.taunt(c, room);
        if (!shot) continue;
        this.host.shoot(c, shot, now);
        if (room.state !== 'active') return; // that was the winning one
        targets = look();
      }
      // Moving every other tick: play it back one step late so it stays smooth.
      if (room.bots.slow) {
        c.posGapEma = 32;
        c.posSamples.push({ t: now, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw });
        if (c.posSamples.length > 8) c.posSamples.shift();
      } else if (c.posSamples.length > 0) c.posSamples.length = 0;
      this.host.recover(c, room, now);
    }
  }
}

function wrap(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}
