// The end of a match, start to finish: the final kill and the winner, then the
// play of the game (their portrait, the play, its last frame). Everyone in the room gets the
// same play from the server; each client films it from its own recording. The
// portraits are full screen: the page shows the picture, the stage the robot.
//
// Owns the order, the clock and what the overlay says (PomState). The bodies,
// the first-person gun and the sound belong to the host (Game).

import type { SoundManager } from './audio';
import { cardById, nameColorById, titleById } from './cosmetics';
import { skinColorFor } from './character/character';
import { dyeById } from './dyes';
import { looksToLegacy } from './look-runtime';
import type { HighlightClip, MatchRecorder, ReplayPlayer } from './replay';
import type { RemotePlayer } from './remote-player';
import type { PortraitStage } from './replay-stage';
import type { Openings } from './intros/match';
import type { IntroDef } from './intros/types';
import { playScore, GOOD_PLAY, type PlayPick } from './replay-pick';
import { leadIn } from './replay-camera';
import {
  FINAL_RUN_IN_SEC, FINAL_SEC, INTRO_SEC, LEAD_SEC, ORDINARY_LEAD_SEC, OUTRO_SEC, PLAY_SEC, REPLAYS_SEC, RESULTS_SEC, WINNER_SEC,
  finalProgram, playProgram,
} from './replay-program';
import type { AABB, CardPayload, Picture, PomState, ReplayBeat, ReplayStar } from './types';

export interface CinematicHost {
  readonly recorder: MatchRecorder;
  readonly stage: PortraitStage;
  readonly audio: SoundManager;
  readonly opening: Pick<Openings, 'begin' | 'step' | 'time' | 'end'>; // the star's own intro
  prepareOpening(id: string): void; // the play of the game will be theirs
  makePlayer(): ReplayPlayer;
  borrowBody(id: string): RemotePlayer | null; // dressed as the recording last saw them
  returnBody(body: RemotePlayer): void;
  starGun(id: string | null): void; // the first-person gun: this player's, or null = back to yours
  clearFx(): void; // beams, pieces and paint, all of them
  boxes(): readonly AABB[];
  crosshairOf(id: string): string;
  killsOf(id: string): number | null; // off the final standings; null = not on them
  headOf(id: string): Picture | null; // a picture of their head, once there is one
  wantHeads(ids: readonly string[], now: boolean): void; // `now`: before anything else is filmed
  wantPictures(ids: readonly string[]): void; // these will stand in front of theirs, full screen
  reduced(): boolean;
  verdict(won: boolean): void; // say it
  announcePlay(within: number): void; // "Play of the game", over in this many seconds
  changed(): void; // PomState moved on: push it to the HUD now
}

export type CinematicStart = {
  won: boolean;
  winnerId: string | null; // off the final standings; null = nobody is known to have won
  team: PomState['team']; // a team won, not a player
  // undefined = nobody named one (offline, an older server): choose here.
  play: PlayPick | null | undefined;
  endedByKill: boolean;
  hill?: (id: string) => boolean; // King of the Hill: who won it
  endsAt: number | null; // Date.now() deadline of the break, if there is one
  tailSec: number; // live picture first, while the last moments arrive
  onDone: () => void;
};

// Between the replays and the next match nobody plays and nothing moves beams, pieces and
// paint on: whatever is left of the last kill would hang behind the results.
export const mapIsEmpty = (s: { over: boolean; filming: boolean; results: boolean; watching: boolean }): boolean =>
  s.results || (s.over && !s.filming && !s.watching);

type Part = { kind: 'finale' | 'winner' | 'intro' | 'potg'; clip: HighlightClip; starId: string };

// A press this soon after a part starts is left over from playing.
const SKIP_GRACE_SEC = 0.8;
const HOLD_SEC = 0.5;
const HOLD_FRAMES = 12; // (opening them can take the main thread a while)
// Beats of a portrait's words: how long they come in, and go before the cut.
const ENTER_SEC = 0.4;
const LEAVE_SEC = 0.2;
// "Play of the game" is said from the opening's first picture on, and over this long before the
// name's blow (which comes this long after it begins to fall), or before the cut in the plain one.
const CLEAR_SEC = 0.15;
const BLOW_SEC = 0.1;
// What still rings of an intro's own sound: after the cut to the play, and when it is skipped.
const RING_SEC = 0.5;
const HUSH_SEC = 0.1;
// A run-in is at least this long, however late the first victim comes into view.
const MIN_LEAD_SEC = 0.55;
const MIN_FINAL_LEAD_SEC = 0.9;
const HEADS = 6; // most heads over the plate

export class EndCinematic {
  pom: PomState | null = null;
  replay: ReplayPlayer | null = null;
  private start: CinematicStart | null = null;
  private parts: Part[] = [];
  private at = -1;
  private tail = 0;
  private partT = 0;
  private slow = false;
  private partId = 0;
  private playBudget = PLAY_SEC;
  private held = 0; // the last picture stays this much longer, until the results cover it
  private heldFrames = 0;
  private told = false; // the result has been said
  private intro: IntroDef | null = null; // the star's own one is on

  constructor(private readonly host: CinematicHost) {}

  get active(): boolean {
    return this.start !== null;
  }
  // The replays have the camera (a moment longer than they are `active`).
  get filming(): boolean {
    return this.active || this.heldFrames > 0 || this.held > 0;
  }
  // The match is over but the picture is still the live one.
  get inTail(): boolean {
    return this.active && this.at < 0;
  }

  // False when there is nothing to show (nobody was fragged).
  begin(o: CinematicStart): boolean {
    if (this.active) return true;
    this.letGo();
    const r = this.host.recorder;
    if (r.kills.length === 0 || r.frames.length === 0) return false;
    this.start = o;
    this.told = false;
    this.tail = o.tailSec;
    this.at = -1;
    this.parts = [];
    this.pom = this.state('tail', 'hold', null, 0);
    // While the last live picture runs: the heads of who is about to be hit, the
    // pictures of who is about to stand in front of theirs.
    const play = this.playOf(o);
    this.host.wantHeads([...(r.selectFinale()?.kills ?? []), ...(play?.kills ?? [])].map((k) => k.victimId), false);
    this.host.wantPictures([o.team ? null : o.winnerId, play?.starId ?? null].filter((id) => id !== null));
    if (play) this.host.prepareOpening(play.starId);
    return true;
  }

  update(dt: number) {
    if (!this.start) {
      if (!this.filming) return;
      this.held -= dt;
      if (--this.heldFrames <= 0 && this.held <= 0) this.letGo();
      return;
    }
    if (this.at < 0) {
      this.tail -= dt;
      if (this.tail <= 0) {
        this.plan();
        this.next();
      }
      return;
    }
    this.partT += dt;
    const p = this.pom;
    if (this.intro) {
      const left = this.host.opening.step();
      if (p?.opening) {
        p.remaining = left;
        if (!p.opening.named && this.host.opening.time >= this.intro.name) {
          p.opening = { ...p.opening, named: true };
          this.host.changed();
        }
      }
      if (left <= 0) this.next();
      return;
    }
    if (this.replay) {
      const rp = this.replay;
      rp.update(dt);
      if (rp.isSlow !== this.slow) {
        this.slow = rp.isSlow;
        this.host.audio.replayBegin(this.slow ? 0.5 : 1, 0.08);
      }
      if (p) {
        p.remaining = rp.wallRemaining;
        if (p.outside !== rp.isOutside) {
          p.outside = rp.isOutside;
          this.host.changed();
        }
        for (const t of p.targets) t.head ??= this.host.headOf(t.id);
        if (rp.isFrozen) {
          if (p.phase === 'potg') {
            p.phase = 'outro';
            this.beat(p, 'hold');
          } else if (p.phase === 'finale') this.beat(p, 'leave');
        }
      }
      if (rp.done) this.next();
      return;
    }
    if (this.host.stage.active) {
      this.host.stage.update(dt);
      if (!p) return;
      p.remaining = Math.max(0, p.total - this.partT);
      this.beat(p, this.partT < ENTER_SEC ? 'enter' : p.remaining > LEAVE_SEC ? 'hold' : 'leave');
      if (p.remaining <= 0) this.next();
    }
  }

  private beat(p: PomState, beat: ReplayBeat) {
    if (p.beat === beat) return;
    p.beat = beat;
    this.host.changed();
  }

  // One press skips what is on: the final kill (and its winner), or the whole
  // play of the game.
  skip(): boolean {
    if (!this.start || this.at < 0 || this.partT < SKIP_GRACE_SEC) return false;
    this.tellResult();
    this.closeIntro(HUSH_SEC);
    const play = this.parts.findIndex((p, i) => i > this.at && p.kind === 'intro');
    if (play > 0) {
      this.at = play - 1;
      this.next();
    } else this.finish();
    return true;
  }

  // The end of it: the results come up over the last picture. `now`: the next
  // match has the screen already.
  finish(now = false) {
    const s = this.start;
    if (s) {
      this.start = null;
      this.parts = [];
      this.at = -1;
      this.pom = null;
      this.held = HOLD_SEC;
      this.heldFrames = HOLD_FRAMES;
      this.host.audio.replayEnd(0.5);
    }
    if (now) this.letGo();
    if (s) s.onDone();
    if (s || now) this.host.changed();
  }

  // The game itself is going away: nobody is waiting for the results.
  dispose() {
    this.start = null;
    this.pom = null;
    this.letGo();
  }

  // The camera and everyone's bodies go back.
  private letGo() {
    this.held = this.heldFrames = 0;
    this.closePart();
    this.host.starGun(null);
  }

  // ── The parts ──────────────────────────────────────────────────────────────

  private plan() {
    const s = this.start!;
    const finale = this.host.recorder.selectFinale();
    const play = this.playOf(s);
    const left = s.endsAt === null ? REPLAYS_SEC : (s.endsAt - Date.now()) / 1000 - RESULTS_SEC;
    const final = finale ? FINAL_SEC - (s.winnerId ? 0 : WINNER_SEC) : 0;
    const rest = final + INTRO_SEC + OUTRO_SEC;
    this.playBudget = Math.min(PLAY_SEC, left - rest);
    if (finale && left > final) {
      this.parts.push({ kind: 'finale', clip: finale, starId: finale.starId });
      if (s.winnerId) this.parts.push({ kind: 'winner', clip: finale, starId: s.winnerId });
    }
    if (play && this.playBudget >= 2) {
      this.parts.push({ kind: 'intro', clip: play, starId: play.starId }, { kind: 'potg', clip: play, starId: play.starId });
    }
    this.host.wantHeads(this.parts.filter((p) => p.kind !== 'winner').flatMap((p) => p.clip.kills.slice(0, HEADS).map((k) => k.victimId)), true);
  }

  // An older server names nothing; one that named a play we never saw (we joined
  // after it) leaves us with the final kill only.
  private playOf(s: CinematicStart): HighlightClip | null {
    const r = this.host.recorder;
    return r.selectPlay(s.play, s.endedByKill, s.hill) ?? (s.play === undefined ? r.selectPlay(null, s.endedByKill, s.hill) : null);
  }

  private next() {
    const part = this.parts[this.at + 1];
    if (!part) {
      this.finish(); // (its last picture stays up a moment)
      return;
    }
    this.closePart();
    this.host.clearFx(); // it is another moment of the match
    this.at += 1;
    this.partT = 0;
    const portrait = part.kind !== 'finale' && part.kind !== 'potg';
    if (part.kind !== 'finale') this.tellResult(); // the winner's portrait, or there is none
    if (portrait && !this.openPortrait(part)) {
      this.next(); // (nobody to show)
      return;
    }
    if (!portrait) this.openReplay(part);
    this.host.changed();
  }

  // Once: with the winner's portrait, or at once when that is skipped or never
  // comes. Not when nobody is known to have won.
  private tellResult() {
    if (this.told || !this.start?.winnerId) return;
    this.told = true;
    this.host.verdict(this.start.won);
  }

  private closePart() {
    if (this.replay) {
      this.replay.dispose();
      this.replay = null;
    }
    this.closeIntro(RING_SEC);
    const body = this.host.stage.end();
    if (body) this.host.returnBody(body);
    this.slow = false;
  }

  private closeIntro(fade: number) {
    if (!this.intro) return;
    this.intro = null;
    this.host.opening.end();
    this.host.audio.introEnd(fade);
  }

  private openReplay(part: Part) {
    const { clip } = part;
    const r = this.host.recorder;
    const finale = part.kind === 'finale';
    const times = clip.kills.map((k) => k.t);
    const good = clip.kills.length > 1 || playScore(clip.kills) >= GOOD_PLAY;
    const most = finale ? FINAL_RUN_IN_SEC : good ? LEAD_SEC : ORDINARY_LEAD_SEC;
    const track = (id: string) => r.track(id, times[0], most + 0.1);
    const from = Math.max(
      r.recordedFrom(times[0], clip.starId),
      leadIn(this.host.boxes(), track(clip.starId), track(clip.kills[0].victimId), times[0], finale ? MIN_FINAL_LEAD_SEC : MIN_LEAD_SEC, most),
    );
    const rp = this.host.makePlayer();
    rp.start(clip, r, {
      outside: finale ? 'victim' : 'shoulder',
      program: (outside) =>
        finale ? finalProgram(times[0], from, outside) : playProgram(times, from, good, outside, this.playBudget),
    });
    this.replay = rp;
    this.host.audio.replayBegin(1, finale ? 0.3 : 0.15);
    this.host.starGun(clip.starId);
    this.pom = this.state(finale ? 'finale' : 'potg', 'clip', part, rp.totalWall);
  }

  // The winner or the star of the play, full screen: false when there is no body
  // to show.
  private openPortrait(part: Part): boolean {
    const intro = part.kind === 'intro';
    const r = this.host.recorder;
    if (intro && this.openIntro(part)) return true;
    const body = this.host.borrowBody(part.starId);
    if (!body) return false;
    const looks = r.profiles.get(part.starId)?.looks;
    const sec = intro ? INTRO_SEC : WINNER_SEC;
    this.host.stage.begin({ kind: 'full', actor: body, halo: !!looks?.hat?.e, sec, reduced: this.host.reduced() });
    body.setStreak(intro ? 0 : r.streakOf(part.starId));
    this.host.audio.replayBegin(1, 0.15);
    if (intro) {
      this.host.audio.replayTitle();
      this.host.announcePlay(INTRO_SEC - CLEAR_SEC);
      this.host.starGun(part.starId); // (unseen until the play: its shaders are ready by then)
    }
    this.pom = this.state(part.kind as 'winner' | 'intro', 'enter', part, sec);
    return true;
  }

  // Their own intro, if they have one and it is ready.
  private openIntro(part: Part): boolean {
    const def = this.host.opening.begin(part.starId);
    if (!def) return false;
    this.intro = def;
    this.host.audio.replayBegin(1, 0.15);
    this.host.audio.introBegin(def);
    this.host.announcePlay(def.name + BLOW_SEC - CLEAR_SEC);
    this.host.starGun(part.starId); // (as above)
    this.pom = { ...this.state('intro', 'hold', part, INTRO_SEC), opening: { side: def.words, named: false, music: !!def.music } };
    return true;
  }

  private state(phase: PomState['phase'], beat: ReplayBeat, part: Part | null, sec: number): PomState {
    const star = part && starOf(this.host.recorder, part.starId);
    if (star) star.kills = this.host.killsOf(star.id) ?? star.kills;
    const clip = part && (part.kind === 'finale' || part.kind === 'potg') ? part.clip.kills.slice(0, HEADS) : [];
    return {
      id: ++this.partId,
      phase,
      beat,
      team: this.start?.team ?? null,
      star,
      targets: clip.map((k) => ({ id: k.victimId, head: this.host.headOf(k.victimId) })),
      hitId: 0,
      hitHeadshot: false,
      hitChain: 0,
      outside: false,
      crosshairCode: part ? this.host.crosshairOf(part.starId) : '',
      remaining: sec,
      total: sec,
    };
  }
}

// Everything the overlays say about a player.
export function starOf(r: MatchRecorder, id: string, name = ''): ReplayStar {
  const p = r.profiles.get(id);
  const card = cardFor(r, id);
  if (!card.name) card.name = name;
  const colour = card.nameColor && card.nameColor !== 'name.default' ? nameColorById(card.nameColor).color : undefined;
  return {
    id,
    name: card.name,
    nameColor: colour,
    color: dyeById(p?.looks?.dye?.d)?.a ?? skinColorFor(card.name),
    bot: p?.kind === 'bot',
    kills: r.tally(id).kills,
    card,
  };
}

// A player's card for the replays: theirs as the server sent it, or (a bot, a
// guest who never sent one) made from what they wear and did this match.
function cardFor(r: MatchRecorder, id: string): CardPayload {
  const p = r.profiles.get(id);
  const legacy = looksToLegacy(p?.looks);
  // (The card itself comes with their first kill of you; what they wear on it is known
  // from the start, and its picture for the board is made before it is needed.)
  const looks = p?.looks;
  const worn: Partial<CardPayload> = { nameColor: legacy.nameColor, font: looks?.nameFont?.d, ...(looks && { border: looks.cardBorder?.d, fx: looks.cardFx?.d, emblem: looks.emblem?.d }) };
  if (p?.card) {
    return {
      ...p.card,
      name: p.name,
      title: p.titleText ?? p.card.title,
      admin: p.admin ?? p.card.admin,
      verified: p.verified ?? p.card.verified,
      aim: p.aim,
      ...worn,
    };
  }
  const n = r.tally(id);
  return {
    name: p?.name ?? '',
    level: 0, // not known
    style: p?.kind === 'bot' ? '' : cardById(legacy.card).id,
    title: p?.kind === 'bot' ? 'Bot' : p?.titleText ?? titleById(legacy.title).text,
    stats: [
      { label: 'kills', value: String(n.kills) },
      { label: 'deaths', value: String(n.deaths) },
      { label: 'headshots', value: String(n.headshots) },
    ],
    admin: p?.admin,
    verified: p?.verified,
    aim: p?.aim,
    ...worn,
  };
}
