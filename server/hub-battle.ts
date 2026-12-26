// The case battle in the Plaza (docs/hub.md): the terms page of two people, and the show
// after it. The browser only says what it would like. Every change of the terms makes a new
// number and takes both agreements away; both agreed to the same, current number: one
// database step (battles.ts), and the battle is over. From there on it is only shown, on
// this clock, to the two and to everybody around them.
//
// No sockets and no clock of its own, so a test can run it (BattleHost, `now`).
import type { Vec3 } from '../src/game/types';
import { CASES, type CaseId } from '../src/game/items/types';
import { BATTLE_N } from '../src/game/hub/battle';
import { knownAt, spunAt } from '../src/game/hub/battle-beats';
import {
  HUB_BATTLE, type HubBattleEnd, type HubBattleNo, type HubBattles as Seen, type HubBattleRounds, type HubBattleSeen, type HubBattleTerms, type HubBattleWhy, type HubDrop, type HubSeenDrop, type HubServerMessage,
} from '../src/game/hub/protocol';
import { battleNow, battlesLeft, battleStopped, costOf, reveal, type Battle, type BattleFair, type BattleStopped, type BattleTerms } from './battles';
import { econState, getItemRow, lookOfRow } from './economy';
import type { Trader } from './hub-trade';

export type BattleHost = {
  send: (conn: string, msg: HubServerMessage) => void;
  friends: (a: string, b: string) => boolean;
  blocked: (a: string, b: string) => boolean;
  busy: (conn: string) => void; // it began or ended for them
  open: () => boolean; // the corner with the machines is
  where: (conn: string) => { plaza: string; pos: Vec3 } | null;
  all: (plaza: string, msg: Seen) => void; // to everybody there
  done?: (ids: string[]) => void; // whose battle has been shown
};

type Side = { who: Trader; mine: string | null; awakeAt: number; second: number; n: number }; // mine: they agreed, with this number
type Page = { id: number; no: number; sides: [Side, Side]; terms: BattleTerms; by: Side | null; agreeFrom: number; secret: string; hash: string; told: string };
type Show = { id: number; plaza: string; sides: [Side, Side]; battle: Battle; seen: HubBattleSeen; drops: HubBattleSeen['drops']; endAt: number; over: boolean; goneAt: number; skipped: Set<Side> };
type End = HubBattleEnd['why'];
type Facts = { stopped: (BattleStopped & { why: HubBattleWhy }) | null; left: number; purses: number[] };

const SAYS: ReadonlySet<string> = new Set(['hub-battle-terms', 'hub-battle-agree', 'hub-battle-back', 'hub-battle-close', 'hub-battle-skip']);
const PER_SECOND = 10;
const AGAIN_MS = 1_000; // the database did not take it: once more, then
const MINE = /^[0-9a-f]{16,64}$/;
const FACING = 6; // m. Two who stand further apart than that have no middle worth the name

const seenDrop = (d: HubDrop): HubSeenDrop => ({ look: lookOfRow(getItemRow(d.item.uid)!), quality: d.item.quality, tier: d.tier, value: d.value });

export class HubBattles {
  private pages = new Map<string, Page>(); // by connection
  private shows: Show[] = [];
  private seq = 0;
  private fair: BattleFair | null = null;

  constructor(private readonly host: BattleHost) {}

  // The machines' random numbers and daily limit. Without them there are no battles.
  run(fair: BattleFair): void {
    this.fair = fair;
  }
  get open(): boolean {
    return this.fair !== null && this.host.open();
  }
  static takes(type: string): boolean {
    return SAYS.has(type);
  }
  has(conn: string): boolean {
    return this.pages.has(conn) || !!this.showOf(conn);
  }
  // On the terms page: what they say about it is counted here. During the show it is not.
  onTerms(conn: string): boolean {
    return this.pages.has(conn);
  }
  // Something still has to be shown, or taken away.
  get showing(): boolean {
    return this.shows.length > 0;
  }

  // They said yes.
  begin(a: Trader, b: Trader, now: number): boolean {
    if (!this.fair || !this.open || a.conn === b.conn || !a.id || !b.id || a.id === b.id || this.has(a.conn) || this.has(b.conn)) return false;
    const side = (who: Trader): Side => ({ who, mine: null, awakeAt: now, second: 0, n: 0 });
    // Three rounds, because one is often equal; one, if three are too much for either.
    const three: BattleTerms = { caseId: CASES[0].id, rounds: 3 };
    const terms: BattleTerms = battleStopped(a.id, b.id, three, this.fair.coinsLeft, now) ? { ...three, rounds: 1 } : three;
    const p: Page = { id: (this.seq += 1), no: 1, sides: [side(a), side(b)], terms, by: null, agreeFrom: now + HUB_BATTLE.waitMs, ...this.fair.newSecret(), told: '' };
    for (const s of p.sides) this.pages.set(s.who.conn, p);
    for (const s of p.sides) this.host.busy(s.who.conn);
    this.tell(p, now);
    return true;
  }

  awake(conn: string, now: number): void {
    const p = this.pages.get(conn);
    if (p) this.mine(p, conn)[0].awakeAt = now;
  }

  // One message about their battle. Anything odd is refused or ignored, never fatal.
  take(conn: string, msg: Record<string, unknown>, now: number): void {
    const show = this.showOf(conn);
    if (show) {
      if (msg.type === 'hub-battle-skip' && msg.id === show.id) this.skip(show, conn, now);
      return;
    }
    const p = this.pages.get(conn);
    if (!p || msg.id !== p.id) return; // about one that is over
    const [me] = this.mine(p, conn);
    const second = Math.floor(now / 1000);
    if (me.second !== second) [me.second, me.n] = [second, 0];
    me.n += 1;
    if (msg.type === 'hub-battle-close') return this.end(conn, 'closed'); // that always works
    if (me.n > PER_SECOND) {
      if (me.n === PER_SECOND + 1) this.no(p, me, now, 'terms', 'too_fast');
      return;
    }
    me.awakeAt = now;
    if (msg.type === 'hub-battle-terms') this.change(p, me, msg, now);
    else if (msg.type === 'hub-battle-agree') this.agree(p, me, msg, now);
    else if (msg.type === 'hub-battle-back' && me.mine !== null) {
      me.mine = null;
      this.tell(p, now);
    }
  }

  private change(p: Page, me: Side, msg: Record<string, unknown>, now: number): void {
    const caseId = CASES.find((c) => c.id === msg.caseId)?.id;
    const rounds = HUB_BATTLE.rounds.find((n) => n === msg.rounds);
    if (!caseId || !rounds) return this.no(p, me, now, 'terms', 'bad_request');
    if (caseId === p.terms.caseId && rounds === p.terms.rounds) return this.tellOne(p, me, this.facts(p, now)); // the same again
    this.renew(p, { caseId, rounds }, me, now);
    this.tell(p, now);
  }
  private renew(p: Page, terms: { caseId: CaseId; rounds: HubBattleRounds }, by: Side | null, now: number): void {
    p.no += 1;
    p.terms = terms;
    p.by = by;
    p.agreeFrom = now + HUB_BATTLE.waitMs;
    for (const s of p.sides) s.mine = null;
  }

  private agree(p: Page, me: Side, msg: Record<string, unknown>, now: number): void {
    if (msg.no !== p.no) return this.no(p, me, now, 'agree', 'old');
    if (now < p.agreeFrom) return this.no(p, me, now, 'agree', 'early');
    if (typeof msg.mine !== 'string' || !MINE.test(msg.mine)) return this.no(p, me, now, 'agree', 'bad_request');
    if (me.mine !== null) return;
    const [a, b] = p.sides;
    if (this.host.blocked(a.who.id, b.who.id)) return this.close(p, null, 'blocked');
    if (!this.fair || !this.open) return this.close(p, null, 'off');
    const stopped = battleStopped(a.who.id, b.who.id, p.terms, this.fair.coinsLeft, now);
    if (stopped) return this.no(p, me, now, 'agree', stopped.why, this.about(stopped, me));
    me.mine = msg.mine;
    if (a.mine === null || b.mine === null) return this.tell(p, now);

    let done: Battle | BattleStopped;
    try {
      done = battleNow({ id: a.who.id, mine: a.mine }, { id: b.who.id, mine: b.mine }, p.terms, p.secret, this.fair, now);
    } catch (err) {
      console.error('[plaza] a battle failed, nothing was paid', err);
      done = { ok: false, why: 'failed', whose: '' };
    }
    if (!done.ok) {
      this.renew(p, p.terms, null, now);
      for (const s of p.sides) this.no(p, s, now, 'agree', done.why, done.whose ? this.about(done, s) : {});
      return;
    }
    this.start(p, done);
  }

  // ── The show ──────────────────────────────────────────────────────────────
  private start(p: Page, battle: Battle): void {
    for (const s of p.sides) this.pages.delete(s.who.conn);
    const [a, b] = p.sides;
    const { caseId, rounds } = p.terms;
    const [at, to] = [this.host.where(a.who.conn), this.host.where(b.who.conn)];
    const [x, y] = [at?.pos ?? to?.pos ?? { x: 0, y: 0, z: 0 }, to?.pos ?? at?.pos ?? { x: 0, y: 0, z: 0 }];
    const near = Math.hypot(x.x - y.x, x.y - y.y, x.z - y.z) <= FACING;
    const show: Show = {
      id: p.id, plaza: at?.plaza ?? to?.plaza ?? '', sides: p.sides, battle,
      seen: {
        id: battle.id, a: { id: a.who.conn, name: a.who.name }, b: { id: b.who.conn, name: b.who.name },
        at: near ? { x: (x.x + y.x) / 2, y: Math.min(x.y, y.y), z: (x.z + y.z) / 2 } : { ...x },
        yaw: Math.atan2(-(y.x - x.x), -(y.z - x.z)), caseId, rounds, startAt: battle.startAt, drops: [],
      },
      drops: battle.rounds.map((r) => ({ a: seenDrop(r.a), b: seenDrop(r.b) })),
      endAt: battle.endAt, over: false, goneAt: 0, skipped: new Set(),
    };
    this.shows.push(show);
    p.sides.forEach((s, i) => {
      const [you, they] = i === 0 ? (['a', 'b'] as const) : (['b', 'a'] as const);
      this.host.send(s.who.conn, {
        type: 'hub-battle-show', id: p.id, battle: battle.id, caseId,
        rounds: battle.rounds.map((r) => ({ you: r[you], they: r[they] })),
        sum: { you: battle.sum[you], they: battle.sum[they] },
        won: battle.won === 'both' ? 'both' : battle.won === you ? 'you' : 'they',
        startAt: battle.startAt, endAt: battle.endAt, coins: econState(s.who.id).credits,
        fair: { hash: p.hash, secret: p.secret, yours: battle.yours, n: BATTLE_N },
      });
    });
    this.host.all(show.plaza, { type: 'hub-battles', battles: [show.seen] });
  }

  private skip(show: Show, conn: string, now: number): void {
    const { won } = show.battle;
    const i = show.sides.findIndex((s) => s.who.conn === conn);
    if (won !== 'both' && won !== (i === 0 ? 'a' : 'b')) return; // not theirs to end
    show.skipped.add(show.sides[i]);
    if (won === 'both' && show.skipped.size < 2) return;
    if (this.finish(show, now)) this.round(show, show.drops.length, true);
  }
  // As many rounds as have begun to turn, for everybody around: what is on a round's cards is
  // told when its reels begin, and not before. When the last one is known: who won.
  private round(show: Show, n: number, over: boolean): void {
    if (n <= show.seen.drops.length && over === (show.seen.won !== undefined)) return;
    show.seen = { ...show.seen, drops: show.drops.slice(0, n), ...(over && { won: show.battle.won }) };
    this.host.all(show.plaza, { type: 'hub-battles', battles: [show.seen] });
  }
  // The things into the Locker. False: the database did not take it, and it is tried again.
  private finish(show: Show, now: number): boolean {
    let got: Map<string, string[]>;
    try {
      got = reveal(show.battle.id, now) ?? new Map();
    } catch (err) {
      console.error('[plaza] the things of a battle are not in the Locker yet', err);
      show.endAt = now + AGAIN_MS;
      return false;
    }
    show.goneAt = now < show.endAt ? now + HUB_BATTLE.lastMs : now; // cut short: the others still see how it ended
    show.over = true;
    for (const { who } of show.sides) this.host.send(who.conn, { type: 'hub-battle-done', id: show.id, got: got.get(who.id) ?? [] });
    for (const { who } of show.sides) this.host.busy(who.conn);
    this.host.done?.(show.sides.map((s) => s.who.id));
    return true;
  }

  // What goes on there, for somebody who has just come in.
  seen(plaza: string): Seen | null {
    const battles = this.shows.filter((s) => s.plaza === plaza).map((s) => s.seen);
    return battles.length ? { type: 'hub-battles', battles } : null;
  }

  // ── The end of a terms page ───────────────────────────────────────────────
  // `conn`: who ended it. A battle that has begun goes on without them.
  end(conn: string, why: End): void {
    const p = this.pages.get(conn);
    if (p) this.close(p, conn, why);
  }
  blocked(a: string, b: string): void {
    for (const p of new Set(this.pages.values())) if (p.sides.every((s) => s.who.id === a || s.who.id === b)) this.close(p, null, 'blocked');
  }
  endAll(why: End): void {
    for (const p of new Set(this.pages.values())) this.close(p, null, why);
  }
  private close(p: Page, by: string | null, why: End): void {
    for (const { who } of p.sides) this.pages.delete(who.conn);
    for (const { who } of p.sides) {
      this.host.busy(who.conn);
      this.host.send(who.conn, { type: 'hub-battle-end', id: p.id, why, by: by === null ? 'server' : who.conn === by ? 'you' : 'they' });
    }
  }

  // As often as the frames: the shows.
  tick(now: number): void {
    if (this.shows.length === 0) return;
    for (const s of this.shows) {
      const { startAt } = s.battle;
      if (!s.over) this.round(s, spunAt(startAt, s.drops.length, now), now >= knownAt(startAt, s.drops.length - 1));
      if (!s.over && now >= s.endAt) this.finish(s, now);
    }
    const gone = this.shows.filter((s) => s.over && now >= s.goneAt);
    if (gone.length === 0) return;
    this.shows = this.shows.filter((s) => !gone.includes(s));
    for (const s of gone) this.host.all(s.plaza, { type: 'hub-battles', battles: [], gone: [s.battle.id] });
  }
  // Once a second: the terms pages.
  look(now: number): void {
    for (const p of new Set(this.pages.values())) {
      const asleep = p.sides.find((s) => now - s.awakeAt > HUB_BATTLE.asleepMs);
      if (!this.open) this.close(p, null, 'off');
      else if (asleep) this.close(p, asleep.who.conn, 'asleep');
      else {
        const facts = this.facts(p, now);
        if (JSON.stringify(facts) !== p.told) this.tell(p, now, facts); // coins spent from another window, a limit reached
      }
    }
  }

  // ── Telling them ──────────────────────────────────────────────────────────
  private showOf(conn: string): Show | undefined {
    return this.shows.find((s) => !s.over && s.sides.some((x) => x.who.conn === conn));
  }
  private mine(p: Page, conn: string): [me: Side, them: Side] {
    const [a, b] = p.sides;
    return a.who.conn === conn ? [a, b] : [b, a];
  }
  private about(s: BattleStopped, me: Side): { whose: 'you' | 'they'; need?: number } {
    return { whose: s.whose === me.who.id ? 'you' : 'they', ...(s.need !== undefined && { need: s.need }) };
  }
  private no(p: Page, to: Side, now: number, what: HubBattleNo['what'], why: HubBattleNo['why'], more: Pick<HubBattleNo, 'whose' | 'need'> = {}): void {
    this.host.send(to.who.conn, { type: 'hub-battle-no', id: p.id, what, why, ...more });
    this.tellOne(p, to, this.facts(p, now)); // so that the screen shows what stands
  }
  // What the page says that can change from outside.
  private facts(p: Page, now: number): Facts {
    const [a, b] = p.sides.map((s) => s.who.id);
    return {
      stopped: this.fair ? battleStopped(a, b, p.terms, this.fair.coinsLeft, now) : null,
      left: Math.min(battlesLeft(a, now), battlesLeft(b, now)),
      purses: [a, b].map((id) => econState(id).credits),
    };
  }
  private tell(p: Page, now: number, facts = this.facts(p, now)): void {
    p.told = JSON.stringify(facts);
    for (const s of p.sides) this.tellOne(p, s, facts);
  }
  private tellOne(p: Page, me: Side, { stopped, left, purses }: Facts): void {
    const them = p.sides[0] === me ? p.sides[1] : p.sides[0];
    const { conn, id, name, admin, verified, card } = them.who;
    const msg: HubBattleTerms = {
      type: 'hub-battle', id: p.id, no: p.no,
      with: { id: conn, name, admin, verified, friend: this.host.friends(me.who.id, id), card },
      ...p.terms, cost: costOf(p.terms), by: p.by && (p.by === me ? 'you' : 'they'), agreeFrom: p.agreeFrom,
      you: me.mine !== null, they: them.mine !== null, purse: purses[p.sides.indexOf(me)], left,
      ...(stopped && { stopped: { why: stopped.why, ...this.about(stopped, me) } }),
      first: p.sides[0] === me, hash: p.hash,
    };
    this.host.send(me.who.conn, msg);
  }
}
