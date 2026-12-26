// The Plaza (docs/hub.md): who is in it, where they stand, and what they get told.
//
// It is not a room of the game server's: nobody in it has a `roomId`, so clock, votes,
// bots, XP and matchmaking never see it, and a search for a match goes on as from the
// menu. On the wire it speaks like a room, so the browser needs little that is new.
//
// Cost: one timer, and only while somebody is here. When nobody moves, one frame a
// second goes out. Everything slow (stalls, statues, the board) is looked at seldom.
import { mapById } from '../src/game/arena-map-data';
import { arenaNet, isOutOfBounds } from '../src/game/arena-data';
import { EYE_HEIGHT } from '../src/game/constants';
import { HUB, HUB_ASK, HUB_MAP, HUB_MODE, HUB_REQUESTS, type HubBoard, type HubOut, type HubPerson, type HubRequests, type HubRoom, type HubStatue, type HubTradeEnd } from '../src/game/hub/protocol';
import { encodeStateSeats, quantizeStateCoord, type BinStatePlayer } from '../src/game/netcodec';
import { spawnYaw } from '../src/game/spawns';
import type { CardPayload, Vec3 } from '../src/game/types';
import { acceptShot } from './fire-gate';
import { areFriends, eitherBlocked, setTradeRequests, tradeRequestsOf } from './friends';
import { battlesLeft } from './battles';
import { HubAsks } from './hub-asks';
import { HubBattles } from './hub-battle';
import { HubCorner, type CornerPerson } from './hub-corner';
import { carOf } from './economy';
import { contains, runOn, stopRun, type CourseNews, type Runner } from './hub-course';
import { checkAccount } from './achievements';
import { found, hubCounts, saveRun, soldFromCar, timesToday } from './hub-marks';
import { CarPark } from './hub-cars';
import { boardName, forSale, statues } from './hub-places';
import { HubTrades } from './hub-trade';
import { onMarket, saleKey, saleOf } from './market';
import { tradeGate, tradesLeft } from './trades';
import { openFor } from './where-open';

type Spot = Vec3 & { yaw: number };
// What it needs of a connection (ClientRecord in instagib-game.ts).
export type HubClient = {
  id: string;
  hub: string | null; // the Plaza they are in
  seat: number;
  name: string;
  playerId: string;
  guest: boolean;
  portal: boolean; // plays on a portal's page, not on ours
  admin: boolean;
  verified: boolean;
  card: CardPayload | null;
  pos: Vec3;
  yaw: number;
  pitch: number;
  renderPos: Spot;
  rttMs: number;
  lastActiveMs: number;
  lastRecoverMs: number;
  shotReadyMs: number;
};
export type HubGame<C extends HubClient> = {
  clients: ReadonlyMap<string, C>;
  send: (c: C, msg: object) => void;
  sendAll: (to: C[], msg: object) => void; // the same to several
  frame: (c: C, buf: Uint8Array) => void;
  profile: (c: C) => object; // as in a match's `meta`
  nameGuest: (c: C, others: ReadonlySet<string>) => void;
  place: (c: C, spot: Spot, now: number) => void; // put somewhere: older positions don't count
  pose: (c: C, now: number, dtMs: number) => void; // where the others see them now → renderPos
  dress: (c: C) => void; // their things have changed hands: what they wear is looked up again
  board: () => { online: number; searching: number; rooms: HubRoom[] };
  changed: () => void; // somebody came or went
};

type Visitor = Runner & { stalls: Set<number>; secrets: Set<string>; requests: HubRequests; best: number };
type Plaza = { id: string; members: Set<string>; last: BinStatePlayer[]; sentAt: number; still: number };

const STEP_MS = 1000 / HUB.down;
const STILL_FRAMES = 3; // after the last movement, so that nobody is drawn running on
const RECOVER_MS = 1_500;
const SHOT_REACH = 3; // m between a shot's origin and the eye we know
const SHOT_RANGE = 400;
const [EVERY_STATUES, EVERY_BOARD] = [10 * 60_000, 5_000];

export class Hub<C extends HubClient> {
  private plazas: Plaza[] = [];
  private visitors = new Map<string, Visitor>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private seq = 0;
  private lastTick = 0;
  private lastSecond = 0;
  private statues: HubStatue[] = [];
  private looked = { statues: 0, board: 0 };
  private boardSent = '';
  readonly asks: HubAsks;
  readonly trades: HubTrades;
  readonly corner: HubCorner;
  readonly battles: HubBattles;
  readonly cars: CarPark;
  private readonly deaf: () => void; // hears nothing of the Market any more

  constructor(private readonly game: HubGame<C>) {
    const send = (conn: string, msg: object): void => { const c = game.clients.get(conn); if (c) game.send(c, msg); };
    this.trades = new HubTrades({
      send, friends: areFriends, blocked: eitherBlocked,
      busy: (conn) => this.told(conn),
      swapped: ({ sides }) => {
        for (const c of this.everybody()) if (sides.some((s) => s.id === c.playerId)) game.dress(c);
        for (const s of sides) this.earned(s.id);
      },
    });
    this.battles = new HubBattles({
      send, friends: areFriends, blocked: eitherBlocked,
      busy: (conn) => this.told(conn),
      open: () => this.corner.running,
      where: (conn) => { const c = this.at(conn); return c ? { plaza: c.hub!, pos: c.pos } : null; },
      all: (plaza, msg) => this.toAll(plaza, msg, (c) => openFor(c.portal)),
      done: (ids) => { for (const id of ids) this.earned(id); },
    });
    this.asks = new HubAsks({
      send, friends: areFriends, blocked: eitherBlocked,
      who: (conn) => { const c = this.at(conn); return c ? { conn, id: c.guest ? '' : c.playerId, name: c.name, card: c.card } : null; },
      together: (a, b) => { const p = this.at(a)?.hub; return !!p && p === this.at(b)?.hub; },
      near: (a, b) => {
        const [p, q] = [this.at(a)?.pos, this.at(b)?.pos];
        return !!p && !!q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= HUB_ASK.reach + HUB_ASK.slack;
      },
      nearCar: (conn, place) => this.cars.nearCar(conn, place),
      ownerAt: (conn, place) => this.cars.ownerAt(this.at(conn)?.hub ?? '', place),
      busy: (conn) => this.deals(conn) || this.corner.sits(conn),
      gate: (id) => tradeGate(id),
      tradesLeft: (id) => tradesLeft(id),
      battles: (conn) => this.battles.open && openFor(this.at(conn)?.portal ?? true),
      battlesLeft: (id) => battlesLeft(id, Date.now()),
      requests: tradeRequestsOf,
      open: (a, b, kind) => {
        const [x, y] = [a, b].map((conn) => {
          const c = this.at(conn);
          return c ? { conn, id: c.playerId, name: c.name, admin: c.admin, verified: c.verified, card: c.card } : null;
        });
        if (!x || !y) return;
        if (kind === 'battle') this.battles.begin(x, y, Date.now());
        else this.trades.open(x, y, Date.now());
      },
    });
    const person = (c: C | undefined): CornerPerson | null => (c?.hub ? { conn: c.id, plaza: c.hub, id: c.guest ? '' : c.playerId, name: c.name, pos: c.pos } : null);
    const find = (id: string): CornerPerson | null => person(this.everybody().find((c) => !c.guest && c.playerId === id));
    this.cars = new CarPark({
      spots: () => this.places?.stalls,
      who: (conn) => person(this.at(conn)),
      find,
      gate: (id) => tradeGate(id).ok,
      car: carOf, sale: (id) => saleOf(id).map(forSale), saleKey,
      send,
      all: (plaza, msg, but) => this.toAll(plaza, msg, (c) => c.id !== but),
      sold: (id) => { soldFromCar(id, Date.now()); this.earned(id); },
    });
    this.deaf = onMarket((n) => this.cars.market(n));
    this.corner = new HubCorner({
      send,
      seats: () => this.places?.seats ?? [],
      who: (conn) => person(this.at(conn)),
      find,
      gate: (id) => tradeGate(id).ok,
      trading: (conn) => this.deals(conn),
      shut: (conn) => !openFor(this.at(conn)?.portal ?? true),
      all: (plaza, msg) => this.toAll(plaza, msg, (c) => openFor(c.portal)), // the rest know that it is closed
      sat: (conn, { x, y, z, yaw }, now) => {
        const [c, v] = [this.at(conn), this.visitors.get(conn)];
        if (!c || !v) return;
        this.asks.drop(conn);
        this.ran(c, v, stopRun(v), now);
        game.place(c, { x, y, z, yaw }, now);
        c.pitch = 0;
      },
      told: (conn) => this.told(conn),
      awake: (conn, now) => { const c = this.at(conn); if (c) c.lastActiveMs = now; },
      named: boardName,
    });
  }

  private get map() { return mapById(HUB_MAP); }
  private get places() { return mapById(HUB_MAP).hub; }
  private at(conn: string): C | undefined {
    const c = this.game.clients.get(conn);
    return c?.hub ? c : undefined;
  }
  private in(p: Plaza): C[] {
    return [...p.members].flatMap((id) => this.game.clients.get(id) ?? []);
  }
  private everybody(): C[] {
    return this.plazas.flatMap((p) => this.in(p));
  }
  private plazaOf(c: C): Plaza | undefined {
    return c.hub ? this.plazas.find((p) => p.id === c.hub) : undefined;
  }
  private toAll(plaza: string, msg: object, to: (c: C) => boolean = () => true): void {
    const p = this.plazas.find((x) => x.id === plaza);
    if (p) this.game.sendAll(this.in(p).filter(to), msg);
  }
  // They have done something achievements ask for. What went before it stands, whatever happens here.
  private earned(playerId: string): void {
    try {
      const ids = checkAccount(playerId).map((a) => a.id);
      const c = ids.length ? this.everybody().find((o) => !o.guest && o.playerId === playerId) : undefined;
      if (c) this.game.send(c, { type: 'achievement', ids });
    } catch (err) {
      console.error('[plaza] achievements were not looked at', err);
    }
  }
  // Has a trade or a battle open.
  private deals(conn: string): boolean {
    return this.trades.has(conn) || this.battles.has(conn);
  }
  get count(): number {
    return this.visitors.size;
  }

  // ── In and out ────────────────────────────────────────────────────────────
  enter(c: C, friend: unknown, now: number): void {
    this.leave(c, 'left');
    // One account, one body: the newer window has it.
    if (c.playerId) for (const other of this.everybody()) if (other.playerId === c.playerId) this.out(other, 'elsewhere', 'elsewhere');

    const p = this.choose(c, friend);
    if (c.guest) this.game.nameGuest(c, p.members);
    const taken = new Set(this.in(p).map((o) => o.seat));
    c.seat = 0;
    while (taken.has(c.seat)) c.seat += 1;
    const others = this.in(p);
    p.members.add(c.id);
    c.hub = p.id;
    const spot = this.spawn(p, c);
    this.game.place(c, spot, now);
    c.renderPos = { ...spot };
    c.pitch = 0;
    c.lastActiveMs = now;
    const known = hubCounts(c.guest ? '' : c.playerId);
    const v: Visitor = { run: null, ready: false, stalls: new Set(known.seen), secrets: new Set(known.secrets), best: known.best, requests: c.guest ? 'everyone' : tradeRequestsOf(c.playerId) };
    this.visitors.set(c.id, v);
    this.wake(now);

    this.game.send(c, {
      type: 'joined', roomId: p.id, mode: HUB_MODE, ranked: false, team: null, mapId: HUB_MAP, spawn: spot, state: 'active', resumeAt: 0, fragLimit: 0, endsAt: 0,
      hub: { up: HUB.up, down: HUB.down, people: HUB.people, requests: v.requests, gate: tradeGate(c.guest ? '' : c.playerId, now), stalls: v.stalls.size, secrets: [...v.secrets], best: v.best },
    });
    this.game.send(c, { type: 'meta', players: this.in(p).map((o) => this.person(o)) });
    this.game.send(c, { type: 'hub-statues', statues: this.statues });
    for (const m of this.cars.all(p.id, now)) this.game.send(c, m);
    this.game.send(c, { type: 'hub-board', ...this.board() });
    this.game.send(c, { type: 'hub-times', times: timesToday(now) });
    const corner = this.corner.all(p.id);
    this.game.send(c, openFor(c.portal) ? corner : { type: 'hub-corner', open: false });
    const battles = openFor(c.portal) && this.battles.seen(p.id);
    if (battles) this.game.send(c, battles);
    this.game.sendAll(others, { type: 'hub-meta', players: [this.person(c)] });
    p.still = 0;
    this.game.changed();
  }

  // Friends together; else the fullest with a place left; else a new one.
  private choose(c: C, friend: unknown): Plaza {
    const free = this.plazas.filter((p) => p.members.size < HUB.people);
    const has = (p: Plaza, ok: (o: C) => boolean): boolean => this.in(p).some((o) => !o.guest && ok(o));
    if (!c.guest) {
      const name = typeof friend === 'string' ? friend.trim().toLowerCase() : '';
      const with_ = (name && free.find((p) => has(p, (o) => o.name.toLowerCase() === name && areFriends(c.playerId, o.playerId))))
        || free.find((p) => has(p, (o) => areFriends(c.playerId, o.playerId)));
      if (with_) return with_;
    }
    const fullest = free.reduce<Plaza | null>((a, p) => (!a || p.members.size > a.members.size ? p : a), null);
    if (fullest) return fullest;
    const p: Plaza = { id: `plaza-${(this.seq += 1)}`, members: new Set(), last: [], sentAt: 0, still: 0 };
    this.plazas.push(p);
    return p;
  }
  private spawn(p: Plaza, c: C): Spot {
    const { spawns } = arenaNet(HUB_MAP);
    const others = this.in(p).filter((o) => o !== c);
    const free = spawns.filter((s) => others.every((o) => Math.hypot(o.pos.x - s.x, o.pos.z - s.z) > 1.5));
    const from = free.length ? free : spawns;
    const s = from[Math.floor(Math.random() * from.length)] ?? { x: 0, y: 0.05, z: 0 };
    return { x: s.x, y: s.y, z: s.z, yaw: spawnYaw(this.map, s) };
  }

  leave(c: C, why: Exclude<HubTradeEnd['why'], 'done'> = 'left'): void {
    const p = this.plazaOf(c);
    if (!p) return;
    this.trades.end(c.id, why);
    this.battles.end(c.id, why);
    this.asks.drop(c.id);
    c.hub = null;
    p.members.delete(c.id);
    this.corner.leave(c.id, p.id, Date.now());
    this.cars.leave(c.id, p.id, Date.now());
    this.visitors.delete(c.id);
    this.game.sendAll(this.in(p), { type: 'peer-left', clientId: c.id });
    p.still = 0;
    if (p.members.size === 0) {
      this.plazas.splice(this.plazas.indexOf(p), 1);
      this.corner.closed(p.id);
      this.cars.closed(p.id);
    }
    if (this.plazas.length === 0 && !this.battles.showing) this.sleep();
    this.game.changed();
  }
  // The server takes them out. `ends`: what whoever they had something open with is told.
  private out(c: C, why: HubOut['why'], ends: 'elsewhere' | 'asleep' | 'staff' | 'left'): void {
    this.leave(c, ends);
    this.game.send(c, { type: 'hub-out', why });
  }
  remove(c: C, ends: 'staff' | 'left' = 'staff'): void {
    if (c.hub) this.out(c, 'closed', ends);
  }
  blocked(by: string, whom: string): void {
    this.asks.blocked(by, whom);
    this.trades.blocked(by, whom);
    this.battles.blocked(by, whom);
  }
  close(): void {
    this.trades.endAll('restart');
    this.battles.endAll('restart'); // one that has begun is in the database (startBattles)
    this.deaf();
    this.sleep();
  }

  // ── Who is who ────────────────────────────────────────────────────────────
  private person(c: C): HubPerson {
    const trades = !c.guest && tradeGate(c.playerId).ok && this.visitors.get(c.id)?.requests !== 'nobody';
    return { ...(this.game.profile(c) as HubPerson), ...(c.guest && { guest: true as const }), ...(trades && { trades: true as const }), ...(!openFor(c.portal) && { noBattles: true as const }), ...((this.deals(c.id) || this.corner.sits(c.id)) && { busy: true as const }) };
  }
  // Something about them is new: looks, name, busy.
  told(conn: string): void {
    const c = this.at(conn);
    const p = c && this.plazaOf(c);
    if (c && p) this.game.sendAll(this.in(p), { type: 'hub-meta', players: [this.person(c)] });
  }
  // What they have equipped has been looked up again. Their car is in nobody's looks.
  dressed(conn: string): void {
    this.cars.dressed(conn);
  }
  // To everybody around them (chat, taunt). `alsoMe`: and to themselves.
  around(c: C, msg: object, alsoMe: boolean): void {
    const p = this.plazaOf(c);
    if (p) this.game.sendAll(this.in(p).filter((o) => alsoMe || o !== c), msg);
  }

  // ── Messages of its own ───────────────────────────────────────────────────
  // True: it was one of them.
  take(c: C, msg: { type: string } & Record<string, unknown>, now: number): boolean {
    if (!msg.type.startsWith('hub-')) return false;
    const v = this.visitors.get(c.id);
    if (!c.hub || !v) return true;
    c.lastActiveMs = now;
    if (msg.type === 'hub-ask') this.asks.ask(c.id, msg.to, now, msg.kind === 'battle' ? 'battle' : 'trade', msg.place);
    else if (msg.type === 'hub-ask-back') this.asks.back(c.id, msg.id);
    else if (msg.type === 'hub-answer') this.asks.answer(c.id, msg.id, msg.yes, now);
    else if (msg.type === 'hub-sit') this.corner.sit(c.id, msg.seat, now);
    else if (msg.type === 'hub-stand') this.corner.stand(c.id, now);
    else if (msg.type === 'hub-awake') { this.trades.awake(c.id, now); this.battles.awake(c.id, now); }
    else if (msg.type === 'hub-requests') {
      const from = HUB_REQUESTS.find((r) => r === msg.from);
      if (!from || c.guest) return true;
      if (from !== v.requests) setTradeRequests(c.playerId, from);
      v.requests = from;
      this.game.send(c, { type: 'hub-requests', from });
      this.told(c.id);
    } else if (CarPark.takes(msg.type)) this.cars.take(c.id, msg, now);
    else if (HubBattles.takes(msg.type)) this.battles.take(c.id, msg, now);
    else this.trades.take(c.id, msg, now);
    return true;
  }

  // A rail that hurts nobody.
  shoot(c: C, m: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; maxDist?: number }, now: number): void {
    const next = acceptShot(c.shotReadyMs, now);
    const len = Math.hypot(m.dx, m.dy, m.dz);
    if (next === null || !Number.isFinite(len) || len < 1e-6 || ![m.ox, m.oy, m.oz].every(Number.isFinite)) return;
    if (Math.hypot(m.ox - c.pos.x, m.oy - c.pos.y - EYE_HEIGHT, m.oz - c.pos.z) > SHOT_REACH) return;
    c.shotReadyMs = next;
    c.lastActiveMs = now;
    const far = Number.isFinite(m.maxDist) ? Math.min(SHOT_RANGE, Math.max(0, m.maxDist as number)) : SHOT_RANGE;
    this.around(c, { type: 'beam', id: c.id, ox: m.ox, oy: m.oy, oz: m.oz, ex: m.ox + (m.dx / len) * far, ey: m.oy + (m.dy / len) * far, ez: m.oz + (m.dz / len) * far, t: now }, false);
  }

  // ── Positions ─────────────────────────────────────────────────────────────
  // On the course, from its start on, a wall is a wall (validPlayerMove).
  strict(c: C): boolean {
    const v = this.visitors.get(c.id);
    return !!v && (v.ready || !!v.run);
  }
  // They have moved, and it was allowed.
  moved(c: C, from: Vec3, tick: number | null, now: number): void {
    const v = this.visitors.get(c.id);
    if (!v) return;
    if (isOutOfBounds(c.pos, arenaNet(HUB_MAP))) return this.recover(c, v, now);
    const places = this.places;
    if (!places) return;
    if (places.course) this.ran(c, v, runOn(v, places.course, from, c.pos, tick, now), now);
    places.stalls.forEach((s, i) => {
      if (v.stalls.has(i) || Math.hypot(s.x - c.pos.x, s.z - c.pos.z) > 3 || Math.abs(s.y - c.pos.y) > 2) return;
      v.stalls.add(i);
      this.find(c, 'stall', String(i), v.stalls.size, places.stalls.length, now);
    });
    for (const s of places.secrets) {
      if (v.secrets.has(s.id) || !contains(s.box, c.pos)) continue;
      v.secrets.add(s.id);
      this.find(c, 'secret', s.id, v.secrets.size, places.secrets.length, now);
    }
  }
  private find(c: C, what: 'stall' | 'secret', id: string, n: number, of: number, now: number): void {
    if (!c.guest) found(c.playerId, what, id, now);
    this.game.send(c, { type: 'hub-found', what, id, n, of });
  }
  private ran(c: C, v: Visitor, news: CourseNews | null, now: number): void {
    if (!news) return;
    if (news.state !== 'finish') return this.game.send(c, news);
    const { ms, medal } = news;
    const saved = c.guest ? { best: !v.best || ms < v.best, today: false, place: 0 } : saveRun(c.playerId, ms, medal, now);
    if (saved.best) v.best = ms;
    this.game.send(c, { type: 'hub-run', state: 'done', ms, medal, best: saved.best, place: saved.place });
    if (saved.best && !c.guest) this.earned(c.playerId);
    if (saved.today && saved.place <= 10) this.game.sendAll(this.everybody(), { type: 'hub-times', times: timesToday(now) });
  }
  private recover(c: C, v: Visitor, now: number): void {
    if (now - c.lastRecoverMs < RECOVER_MS) return;
    c.lastRecoverMs = now;
    const p = this.plazaOf(c);
    if (!p) return;
    const spot = this.spawn(p, c);
    this.game.place(c, spot, now);
    this.ran(c, v, stopRun(v), now);
    this.game.send(c, { type: 'respawn', ...spot, reason: 'void' });
  }

  // ── The timer ─────────────────────────────────────────────────────────────
  private wake(now: number): void {
    if (this.timer) return;
    this.lastTick = this.lastSecond = now;
    this.timer = setInterval(() => this.tick(Date.now()), STEP_MS);
    this.timer.unref();
    this.look(now);
  }
  private sleep(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.boardSent = '';
  }

  private tick(now: number): void {
    const dt = Math.min(100, now - this.lastTick);
    this.lastTick = now;
    this.corner.tick(now);
    this.battles.tick(now);
    this.cars.tick(now);
    if (this.plazas.length === 0 && !this.battles.showing) return this.sleep(); // everybody left in the middle of one
    for (const p of this.plazas) this.frame(p, now, dt);
    if (now - this.lastSecond < 1_000) return;
    this.lastSecond = now;
    this.asks.tick(now);
    this.trades.tick(now);
    this.battles.look(now);
    for (const c of this.everybody()) if (now - c.lastActiveMs > HUB.asleepMs) this.out(c, 'asleep', 'asleep');
    if (this.plazas.length > 0) this.look(now);
  }

  private frame(p: Plaza, now: number, dt: number): void {
    const people = this.in(p);
    const players = people.map((c): BinStatePlayer => {
      this.game.pose(c, now, dt);
      const r = c.renderPos;
      return { id: c.id, seat: c.seat, x: quantizeStateCoord(r.x), y: quantizeStateCoord(r.y), z: quantizeStateCoord(r.z), yaw: r.yaw, pitch: c.pitch, frags: 0, deaths: 0, invulnMs: 0, ping: Math.round(c.rttMs) };
    });
    const old = p.last;
    const moved = players.length !== old.length || players.some((a, i) => {
      const b = old[i];
      return a.id !== b.id || a.x !== b.x || a.y !== b.y || a.z !== b.z || Math.abs(a.yaw - b.yaw) > 0.002 || Math.abs(a.pitch - b.pitch) > 0.002;
    });
    p.still = moved ? 0 : p.still + 1;
    if (p.still >= STILL_FRAMES && now - p.sentAt < HUB.restMs) return;
    const send = (t: number, list: BinStatePlayer[]): void => {
      const buf = encodeStateSeats(t, list, 0);
      for (const c of people) this.game.frame(c, buf);
    };
    // After a rest, first where everybody still stood: or they would glide from there.
    if (moved && old.length > 0 && now - p.sentAt > STEP_MS * 1.8) send(Math.max(p.sentAt + 1, Math.round(now - STEP_MS)), old);
    send(now, players);
    p.sentAt = now;
    p.last = players;
  }

  // The slow things, each in its own time.
  private look(now: number): void {
    const due = (what: keyof typeof this.looked, ms: number): boolean => now - this.looked[what] >= ms && ((this.looked[what] = now), true);
    const all = this.everybody();
    if (due('statues', EVERY_STATUES)) {
      this.corner.names();
      const next = statues(now);
      if (JSON.stringify(next) !== JSON.stringify(this.statues)) {
        this.statues = next;
        this.game.sendAll(all, { type: 'hub-statues', statues: next });
      }
    }
    if (due('board', EVERY_BOARD)) {
      const board = this.board();
      const text = JSON.stringify(board);
      if (text !== this.boardSent) this.game.sendAll(all, { type: 'hub-board', ...board });
      this.boardSent = text;
    }
  }
  private board(): Omit<HubBoard, 'type'> {
    return { ...this.game.board(), here: this.count };
  }
  // An account is gone: not on a pedestal, not in anybody's way.
  forget(playerId: string): void {
    this.asks.forget(playerId);
    this.looked.statues = 0;
  }
}
