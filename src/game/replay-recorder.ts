import { allPlays, decided, pickPlay, type TrackPoint } from './replay-pick';
import { REPLAY_VERSION, type ReplayActorProfile, type ReplayData, type ReplayFrame, type ReplayKill, type ReplayPose, type ReplayShot, type ReplayTaunt } from './replay-codec';
import type { HillNow } from './hill/client';
import type { CardPayload } from './types';
import type { Look } from './items/types';
import { holdsFractions } from './fractions';

// Records the match for its replays: pure data (no THREE / Game coupling), so it
// stays cheap and testable; ReplayPlayer (replay.ts) turns it back into a picture.
// The motion is captured client-side from what the client already has every frame,
// offline and online. Online, the server only names the play (see replay-pick.ts),
// so the whole room watches the same one.

const RECORD_HZ = 30;
const RECORD_DT = 1 / RECORD_HZ;
// Hard caps so a pathologically long match can't grow the buffer without bound.
const MAX_FRAMES = 9000; // 300 s @ 30 Hz: a whole weekly-challenge run
const MAX_SHOTS = 2000; // FIFO; only shots inside the final clip window matter
const MAX_TAUNTS = 400;
const MAX_HILLS = 2000; // a match has a few hundred
// A normal match keeps the last KEEP_RECENT_SEC plus the surroundings of its best
// plays so far, so a long match still has its ending (it used to stop recording
// for good at 300 s) and never holds more than about a minute and a half.
const KEEP_RECENT_SEC = 30;
const KEEP_PLAYS = 6;
const KEEP_BEFORE_SEC = 3;
const KEEP_AFTER_SEC = 2;
const TRIM_EVERY_SEC = 15;

export type HighlightClip = {
  starId: string;
  starName: string;
  startT: number;
  endT: number;
  kills: ReplayKill[];
};

// Insert keeping `t` order: online, events are stamped with the moment they will
// be seen (see delaySec below), so two shooters' events can land out of order.
function insertByTime<T extends { t: number }>(list: T[], item: T) {
  let i = list.length;
  while (i > 0 && list[i - 1].t > item.t) i--;
  if (i === list.length) list.push(item);
  else list.splice(i, 0, item);
}

export class MatchRecorder {
  readonly profiles = new Map<string, ReplayActorProfile>();
  readonly frames: ReplayFrame[] = [];
  readonly kills: ReplayKill[] = [];
  readonly shots: ReplayShot[] = [];
  readonly taunts: ReplayTaunt[] = [];
  // King of the Hill: how it stood, whenever that changed, so a replay shows it as it was.
  private readonly hills: { t: number; key: string; now: HillNow }[] = [];
  // Online, other players are drawn a little in the past while you are drawn
  // now. How far apart the two clocks are, so a replay through someone else's
  // eyes can put you back on theirs (see ReplayPlayer.start).
  localLag = 0;
  // The weekly challenge stores its whole run; nothing may be trimmed.
  keepAll = false;

  // While the sim steps: how long after the clock's last frame what it does will
  // be on screen (0 between frames). Not for the challenge, whose stored times
  // must stay on the run's own clock.
  lead = 0;

  private clock = 0;
  private frameAccum = 0;
  private trimAccum = 0;
  private streaks = new Map<string, number>();

  constructor() {
    holdsFractions(this, ['localLag', 'lead', 'clock', 'frameAccum', 'trimAccum']);
  }

  get durationSec(): number {
    return this.clock;
  }

  // Keep this actor's identity up to date: what they wore last, their card, and
  // so on. Whatever a later sample leaves out keeps its last known value, so a
  // player who left is still remembered whole.
  ensureProfile(p: ReplayActorProfile) {
    const cur = this.profiles.get(p.id);
    if (!cur) {
      this.profiles.set(p.id, p);
      return;
    }
    if (p.looks && p.looks !== cur.looks) {
      cur.looks = p.looks;
      cur.hat = p.hat;
      cur.unusual = p.unusual;
      cur.nameColor = p.nameColor;
    }
    cur.name = p.name;
    if (p.team !== null) cur.team = p.team;
    if (p.card) cur.card = p.card;
    if (p.titleText !== undefined) cur.titleText = p.titleText;
    if (p.crosshair !== undefined) cur.crosshair = p.crosshair;
    if (p.admin !== undefined) cur.admin = p.admin;
    if (p.verified !== undefined) cur.verified = p.verified;
    if (p.aim !== undefined) cur.aim = p.aim;
  }

  // A player's card as the server sent it (with a kill, or at the match's end).
  setCard(id: string, card: CardPayload | null | undefined) {
    const p = this.profiles.get(id);
    if (p && card) p.card = card;
  }

  // A taunt started (any actor): recorded so the replay plays the emote.
  logTaunt(actorId: string, look: Look | undefined) {
    this.taunts.push({ t: this.clock, actorId, look });
    if (this.taunts.length > MAX_TAUNTS) this.taunts.shift();
  }

  // Advance the recorder clock and capture a downsampled pose frame. `sample`
  // returns the per-actor poses for "now"; the recorder owns the timeline.
  tick(dt: number, sample: () => Record<string, ReplayPose>) {
    this.clock += dt;
    this.frameAccum += dt;
    if (this.frameAccum < RECORD_DT) return;
    this.frameAccum -= RECORD_DT;
    if (this.frameAccum > RECORD_DT) this.frameAccum = 0; // big hitch → don't backlog
    if (this.keepAll) {
      if (this.frames.length >= MAX_FRAMES) return;
    } else {
      this.trimAccum += RECORD_DT;
      if (this.trimAccum >= TRIM_EVERY_SEC) {
        this.trimAccum = 0;
        this.trim();
      }
    }
    this.frames.push({ t: this.clock, poses: sample() });
  }

  // Time went by that nobody drew (a hidden tab): nothing of it can be replayed.
  skip(sec: number) {
    this.clock += sec;
  }

  // Drop frames that no replay at the end of this match can need.
  private trim() {
    const recent = this.clock - KEEP_RECENT_SEC;
    if (this.frames.length === 0 || this.frames[0].t >= recent) return;
    const keep = allPlays(this.kills)
      .sort((a, b) => b.score - a.score)
      .slice(0, KEEP_PLAYS)
      .map((p) => [p.kills[0].t - KEEP_BEFORE_SEC, p.kills[p.kills.length - 1].t + KEEP_AFTER_SEC]);
    let n = 0;
    for (const f of this.frames) {
      if (f.t >= recent || keep.some(([from, to]) => f.t >= from && f.t <= to)) this.frames[n++] = f;
    }
    this.frames.length = n;
  }

  logHill(now: HillNow | null) {
    if (!now) return;
    const key = `${now.hill.id} ${now.next?.id} ${now.by} ${now.vs} ${now.team} ${now.contested}`;
    if (this.hills[this.hills.length - 1]?.key === key) return;
    this.hills.push({ t: this.clock, key, now });
    if (this.hills.length > MAX_HILLS) this.hills.shift();
  }

  hillAt(t: number): HillNow | null {
    let i = this.hills.length - 1;
    while (i > 0 && this.hills[i].t > t) i--;
    return this.hills[i]?.now ?? null;
  }

  private get now(): number {
    return this.clock + (this.keepAll ? 0 : this.lead);
  }

  // `delaySec`: how long until this moment is on screen. Online, a shot is told
  // to us before the bodies we draw (which run behind) get there.
  logShot(s: Omit<ReplayShot, 't'>, delaySec = 0) {
    insertByTime(this.shots, { ...s, t: this.now + Math.max(0, delaySec) });
    if (this.shots.length > MAX_SHOTS) this.shots.shift();
  }

  // A frag belongs to the same instant as the shot that made it.
  logKill(k: Omit<ReplayKill, 't' | 'streakEnded'>, delaySec = 0): ReplayKill {
    const shot = this.lastShotBy(k.killerId);
    const t = shot && Math.abs(shot.t - this.clock) < 1 ? shot.t : this.now + Math.max(0, delaySec);
    const kill: ReplayKill = { ...k, t, streakEnded: this.streaks.get(k.victimId) ?? 0 };
    this.streaks.delete(k.victimId);
    this.streaks.set(k.killerId, (this.streaks.get(k.killerId) ?? 0) + 1);
    insertByTime(this.kills, kill);
    return kill;
  }

  lastShotBy(id: string): ReplayShot | null {
    for (let i = this.shots.length - 1; i >= 0; i--) if (this.shots[i].killerId === id) return this.shots[i];
    return null;
  }

  streakOf(id: string): number {
    return this.streaks.get(id) ?? 0;
  }

  // The last `sec` seconds of one actor's movement, for judging a shot.
  track(id: string, until: number, sec = 0.4): TrackPoint[] {
    const out: TrackPoint[] = [];
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const f = this.frames[i];
      if (f.t > until + 0.02) continue;
      if (f.t < until - sec) break;
      const p = f.poses[id];
      if (p?.visible) out.unshift({ t: f.t, x: p.x, y: p.y, z: p.z, yaw: p.yaw });
    }
    return out;
  }

  reset() {
    this.profiles.clear();
    this.frames.length = 0;
    this.kills.length = 0;
    this.shots.length = 0;
    this.taunts.length = 0;
    this.hills.length = 0;
    this.streaks.clear();
    this.clock = 0;
    this.frameAccum = 0;
    this.trimAccum = 0;
    this.localLag = 0;
    this.lead = 0;
    this.keepAll = false;
  }

  // Snapshot the whole recording into the portable replay shape (for encoding +
  // upload). `localId` is the actor whose eyes the rewatch rides; `won`/the clock
  // summarize the run for the leaderboard + the server's score sanity-check.
  export(localId: string, mapId: string, won: boolean): ReplayData {
    return {
      version: REPLAY_VERSION,
      hz: RECORD_HZ,
      mapId,
      durationMs: Math.round(this.clock * 1000),
      localId,
      won,
      profiles: [...this.profiles.values()],
      frames: this.frames,
      kills: this.kills,
      shots: this.shots,
      taunts: this.taunts,
    };
  }

  private clipOf(kills: ReplayKill[]): HighlightClip {
    const first = kills[0];
    return {
      starId: first.killerId,
      starName: this.profiles.get(first.killerId)?.name ?? first.killerName,
      startT: first.t,
      endT: kills[kills.length - 1].t,
      kills,
    };
  }

  // How far back `id` can be followed without a break before `t`: to a gap in the
  // recording, or to when they last spawned.
  recordedFrom(t: number, id: string): number {
    let i = this.frames.length - 1;
    while (i > 0 && this.frames[i].t > t) i--;
    while (i > 0 && this.frames[i].t - this.frames[i - 1].t < 0.25 && this.frames[i - 1].poses[id]?.visible) i--;
    return this.frames[i]?.t ?? t;
  }

  // One player's kills and deaths this match, as far as we saw.
  tally(id: string): { kills: number; deaths: number; headshots: number } {
    const out = { kills: 0, deaths: 0, headshots: 0 };
    for (const k of this.kills) {
      if (k.killerId === id) {
        out.kills++;
        if (k.headshot) out.headshots++;
      } else if (k.victimId === id) out.deaths++;
    }
    return out;
  }

  private recorded(t: number): boolean {
    return this.frames.some((f) => Math.abs(f.t - t) < 0.2);
  }

  // The play of the match, its window exactly first kill → last kill (the
  // cinematic adds its own lead-in). `named` is the server's choice for the whole
  // room; without one (offline, an older server) the same scoring runs here.
  // Null when there is no such play in this recording (you joined after it).
  // `hill`: the match was won on one, by these.
  selectPlay(named: { starId: string; times: readonly number[] } | null | undefined, endedByKill: boolean, hill?: (id: string) => boolean): HighlightClip | null {
    if (this.kills.length === 0 || this.frames.length === 0) return null;
    let kills: ReplayKill[];
    if (named) {
      kills = this.kills.filter((k) => k.killerId === named.starId && k.st !== undefined && named.times.some((t) => Math.abs(t - k.st!) <= 2));
    } else {
      const last = this.kills.length - 1;
      kills = (pickPlay(this.kills.map((k, i) => ((hill ? decided(k, hill(k.killerId), this.clock) : endedByKill && i === last) ? { ...k, final: true } : k)))?.kills ?? []) as ReplayKill[];
    }
    const until = this.frames[this.frames.length - 1].t; // (what comes after is still being recorded)
    return kills.length > 0 && this.recorded(kills[0].t) && kills.every((k) => k.t > until || this.recorded(k.t)) ? this.clipOf(kills) : null;
  }

  // The shot that ended the match. Null when there was none.
  selectFinale(): HighlightClip | null {
    const last = this.kills[this.kills.length - 1];
    return last && this.recorded(last.t) ? this.clipOf([last]) : null;
  }
}
