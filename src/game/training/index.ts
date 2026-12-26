// The training range as the game sees it: runs the session (free practice or a
// drill), draws its robots and signs, keeps the bests and feeds the screen.
// Loaded only when somebody opens the range.

import * as THREE from 'three';
import { BOT_HEIGHT, DEFAULT_KEYBINDS, HIT_HEIGHT, HIT_RADIUS, TICK_HZ } from '../constants';
import { floorBelow } from '../character/gibs';
import type { Character } from '../character/character';
import type { KillEffectStyle } from '../cosmetics';
import { fxFlags } from '../fx/fx-settings';
import type { ArenaMap } from '../map';
import type { Player } from '../player';
import type { InputState, Vec3 } from '../types';
import type { RailTarget } from '../weapon';
import { FASTER, better, load, save, type Store } from './bests';
import { Bodies } from './bodies';
import { CourseMarks } from './course-marks';
import { DRILLS, type DrillId } from './drills';
import { FirstMinute } from './first';
import { FirstMarks, type Keys } from './first-marks';
import type { TrainingHud, TrainingResult, WeeklyLine, WeeklyNews, WeeklyNext } from './hud';
import { COURSE, FIRST, HUB, RANGE } from './layout';
import { LIMITS, medalFor } from './medals';
import type { Me } from './robots';
import { newSeed } from './seed';
import { keepFlicks, sensitivityTip } from './sens';
import { DUEL_LEVELS, HEAD_FROM, Session, type Actor, type Free, type FreeMoves } from './session';
import { Signs, type SignId } from './signs';
import type { Aim } from './shots';
import { rail, Tape } from './tape';
import { MEDALS, medalOf, type Weekly } from './weekly';

// What the range needs from the game.
export type TrainingHost = {
  scene: THREE.Scene;
  map: ArenaMap;
  teleport(pos: Vec3, yaw: number | null): void; // null: keep the view
  reload(): void; // the gun is ready
  beam(from: THREE.Vector3, to: Vec3): void; // a robot's shot, seen and heard
  hurt(dead: boolean): void; // … and it was you
  steps(id: string, pos: Vec3, plants: number): void;
  arrive(pos: Vec3): void; // a robot shows up in the open
  cue(name: 'pick' | 'go' | 'gate' | 'done' | 'best'): void;
  floors: readonly { min: { x: number; z: number }; max: { x: number; y: number; z: number } }[];
};
// What it can ask of the page around the game.
export type TrainingWishes = {
  first: boolean; // they are new: begin with the first minute
  keys(): Keys; // for the boards of the first minute
  play(): void; // straight into a match
  sensitivity(): number;
  setSensitivity(value: number): void;
  weekly: WeeklyHost | null; // this week's challenge instead of the hub
};
// Every try is on tape; the server plays it again (weekly-run.ts sends it).
export type WeeklyHost = {
  readonly is: Weekly; // what a try that starts now is at
  started(): void;
  begun(on: Weekly, again: () => void): void; // a second into a try. `again`: it can't count, start over
  ended(on: Weekly, tape: Uint8Array, run: Session): void;
  readonly news: WeeklyNews | null; // of the last try
  readonly board: readonly WeeklyLine[];
  best(on: Weekly): number | null;
  next(on: Weekly, score: number): WeeklyNext | null;
  enter(): void; // what the news offers: reload, sign up
};

const MOVES: readonly FreeMoves[] = ['strafe', 'air', 'mix', 'still'];
const COUNTS = [0, 1, 2, 3, 5, 8];
const EARSHOT = 16; // m; on the low tier the steps of robots further off, a whisper by then, are left out
const PAUSE = 2000; // ms; a try with a longer break in it can't count
const DAWDLE = 60 * TICK_HZ; // … nor one that stood at the course's start this long
const HOLD_FIRE = 0.6; // s after the end in which a click does nothing

export class TrainingRange {
  readonly bodies: Bodies;
  wishes: TrainingWishes | null = null;
  private readonly store: Store = load();
  private readonly signs: Signs;
  private readonly marks: CourseMarks;
  private run: Session;
  private free: Free = { robots: 3, moves: 'strafe', shoot: false, fast: false };
  private result: TrainingResult | null = null;
  private results = 0;
  private listOpen = false;
  private listAt: number | null = null; // with a pad: the line it is on
  private first: { run: FirstMinute; marks: FirstMarks } | null = null;
  private since = 0; // s since the drill ended
  private weekly: Weekly | null = null; // the run is a try at it
  private tape: Tape | null = null; // … still going
  private best: number | null = null; // … your best this week, before it
  private you: Player | null = null;
  private lastTick = 0; // ms
  private lastX = HUB.pos.x;
  private readonly muzzle = new THREE.Vector3();
  private readonly ear = new THREE.Vector3();
  private readonly steps: TrainingHost['steps'] = (id, pos, plants) => {
    if (!fxFlags.low || this.ear.distanceToSquared(pos as THREE.Vector3) < EARSHOT * EARSHOT) this.host.steps(id, pos, plants);
  };
  // A drill on a fixed seed, for pictures and checks.
  seed: number | null = null;

  constructor(private readonly host: TrainingHost) {
    this.bodies = new Bodies(host.scene);
    this.signs = new Signs(host.scene, this.free);
    this.marks = new CourseMarks(host.scene);
    this.run = new Session('free', newSeed(), 1, this.free);
    host.teleport(HUB.pos, HUB.yaw);
  }

  private get drill(): DrillId | null {
    return this.run.id === 'free' ? null : this.run.id;
  }

  // ── starting and stopping ─────────────────────────────────────────────────
  start(id: DrillId, stay = false, weekly: Weekly | null = null) {
    this.endFirst();
    this.listOpen = false;
    this.result = null;
    this.bodies.clear();
    this.run = weekly ? new Session(id, weekly.seed, weekly.level, undefined, weekly.rule) : new Session(id, this.seed ?? newSeed(), this.store.level);
    this.weekly = weekly;
    this.tape = weekly && new Tape(this.run);
    this.lastTick = 0;
    this.signs.show(false);
    this.marks.start(id === 'course' ? this.store.ghost : null);
    this.host.reload();
    const m = this.run.mark();
    if (!stay) this.host.teleport(m.pos, m.yaw);
  }

  startWeekly() {
    const w = this.wishes?.weekly?.is;
    if (!w) return;
    this.start(w.drill, false, w);
    this.best = this.wishes!.weekly!.best(w);
    this.wishes!.weekly!.started();
  }

  // Back to free practice, where you stand or in the hub.
  stop(toHub = false) {
    this.endFirst();
    this.listOpen = false;
    this.result = null;
    this.bodies.clear();
    this.run = new Session('free', newSeed(), 1, this.free);
    this.weekly = this.tape = null;
    this.signs.show(true);
    this.marks.stop();
    if (toHub) this.host.teleport(HUB.pos, HUB.yaw);
  }

  // The first minute, for somebody who has never played.
  begin() {
    this.stop();
    this.signs.show(false);
    this.first = { run: new FirstMinute(), marks: new FirstMarks(this.host.scene) };
    this.host.teleport(FIRST.start.pos, FIRST.start.yaw);
  }
  private endFirst() {
    if (!this.first) return;
    this.first.marks.dispose();
    this.first = null;
    this.store.first = true;
    save(this.store);
  }
  private play() {
    this.endFirst();
    this.wishes?.play();
  }

  // The restart key: the drill again; in free practice, back to the hub.
  restart() {
    if (this.first) this.begin();
    else if (this.weekly) this.startWeekly();
    else if (this.drill) this.start(this.drill);
    else this.stop(true);
  }

  toggleList() {
    this.listOpen = !this.listOpen;
    this.listAt = null;
    this.host.cue('pick');
  }

  // Digits choose from the open list, Enter takes what a result offers.
  key(code: string) {
    const n = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
    if (this.listOpen && n !== undefined && !this.weekly) {
      this.host.cue('pick');
      if (n === '0') this.stop(true);
      else this.start(DRILLS[Number(n) - 1]);
    } else if (code !== 'Enter' && code !== 'NumpadEnter') return;
    else if (this.weekly) this.wishes?.weekly?.enter();
    else if (this.first || this.result) this.take();
  }

  // A pad has no digits: up, down and take, and one button for what Enter does.
  get choosing(): boolean {
    return this.listOpen && !this.weekly;
  }
  get offers(): boolean {
    return !!this.first || (this.weekly ? !!this.wishes?.weekly?.news : this.result?.drill === 'warmup' || (this.result?.tip ?? null) !== null);
  }
  step(by: -1 | 0 | 1) {
    if (by === 0) return this.key(`Digit${(this.listAt ?? 0) + 1}`);
    this.listAt = ((this.listAt ?? 0) + by + DRILLS.length) % DRILLS.length;
    this.host.cue('pick');
  }

  take() {
    if (this.first) return this.play();
    const r = this.result;
    const w = this.wishes;
    if (!r || !w) return;
    if (r.drill === 'warmup') this.play();
    else if (r.tip !== null) {
      const s = this.store;
      if (r.tried && s.undo !== null) {
        w.setSensitivity(s.undo);
        s.undo = null;
      } else {
        s.undo = w.sensitivity();
        w.setSensitivity(Math.round(s.undo * (1 + r.tip) * 100) / 100);
      }
      this.result = { ...r, tried: !r.tried };
      s.flicks = [];
      save(s);
      this.host.cue('pick');
    }
  }

  // ── every tick ────────────────────────────────────────────────────────────
  get frozen() {
    return this.run.frozen;
  }
  canFire() {
    return this.run.phase === 'done' ? this.since > HOLD_FIRE : this.run.canFire;
  }
  freeFire() {
    return this.drill === null && this.free.fast;
  }

  // Before your own step of the tick, with what your hands do in it.
  hands(input: InputState, you: Player) {
    this.you = you;
    if (!this.tape) return;
    const now = performance.now();
    if ((this.lastTick && now - this.lastTick > PAUSE) || (this.run.phase === 'ready' && this.tape.ticks > DAWDLE)) this.startWeekly();
    this.lastTick = now;
    this.tape.hands(input, you);
    if (this.tape.ticks === TICK_HZ) {
      const run = this.run;
      this.wishes?.weekly?.begun(this.weekly!, () => this.run === run && this.startWeekly());
    }
  }

  update(dt: number, me: Me) {
    this.ear.set(me.pos.x, me.pos.y, me.pos.z);
    if (this.first) return this.stepFirst(this.first, dt, me);
    // Under the course's gate and over the line: the clock runs, wherever you came from.
    const line = COURSE.line;
    if (!this.drill && me.pos.y > line.min.y - 0.2 && me.pos.z > line.min.z && me.pos.z < line.max.z && this.lastX >= line.max.x && me.pos.x < line.max.x && me.pos.x > line.min.x - 1) this.start('course', true);
    this.lastX = me.pos.x;

    this.run.step(dt, me);
    if (this.run.phase === 'done') this.since += dt;
    for (const e of this.run.events.splice(0)) {
      if (e.kind === 'fire') {
        const at = this.bodies.muzzle(e.id, this.muzzle) ?? this.muzzle.set(e.from.x, e.from.y, e.from.z);
        this.host.beam(at, e.to);
        if (e.hit) this.host.hurt(this.run.isDown);
      } else if (e.kind === 'back') {
        this.host.teleport(e.pos, e.yaw);
        this.tape?.moved();
        if (this.run.now() === 'duel') this.host.reload();
      } else if (e.kind === 'spawn') {
        const a = this.run.actors().find((x) => x.id === e.id);
        if (a && (this.drill === null || ['strafe', 'air', 'heads', 'roam'].includes(this.run.now()))) this.host.arrive(a.pos);
      } else if (e.kind === 'go') this.host.cue('go');
      else if (e.kind === 'gate') this.host.cue('gate');
      else if (e.kind === 'done') this.finish();
    }
    this.bodies.sync(dt, this.run.actors(), this.steps);
    if (this.run.id === 'course') this.marks.update(dt, this.run.gate, this.run.phase === 'live' ? this.run.t : 0, me.pos);
  }

  private stepFirst({ run, marks }: NonNullable<typeof this.first>, dt: number, me: Me) {
    run.update(dt, me);
    this.bodies.sync(dt, this.actors(), this.steps);
    marks.update(dt, run, this.wishes?.keys() ?? DEFAULT_KEYBINDS);
    for (const e of run.events.splice(0)) {
      if (e.kind === 'back') this.host.teleport(e.pos, null);
      else if (e.kind === 'left') this.stop();
      else if (e.step === 'go') this.host.cue('best');
      else this.host.cue(e.step === 'shoot' ? 'pick' : 'gate');
    }
  }

  // A best is kept of it: every drill, and the weekly challenge.
  get counts(): boolean {
    return this.drill !== null;
  }
  // Who is there: of the first minute, or of the run.
  actors(): Actor[] {
    return this.first ? this.first.run.robots.map((r) => ({ id: r.id, name: r.name, pos: r.pos, yaw: r.yaw, pitch: r.pitch, headsOnly: false, ready: true })) : this.run.actors();
  }

  targets(): RailTarget[] {
    const out: RailTarget[] = [];
    for (const a of this.actors()) {
      if (!a.ready || this.run.phase === 'done') continue;
      const p = a.pos;
      out.push({
        kind: 'target', id: a.id, name: a.name,
        bounds: { min: { x: p.x - HIT_RADIUS, y: p.y, z: p.z - HIT_RADIUS }, max: { x: p.x + HIT_RADIUS, y: p.y + HIT_HEIGHT, z: p.z + HIT_RADIUS } },
        headshotY: p.y + HEAD_FROM, centerY: p.y + BOT_HEIGHT * 0.5,
      });
    }
    if (this.first) {
      const go = this.first.marks.box;
      if (go) out.push({ kind: 'target', id: 'sign:play', name: '', bounds: go, headshotY: Infinity, centerY: 0 });
    } else if (!this.drill) for (const s of this.signs.targets()) out.push({ kind: 'target', id: `sign:${s.id}`, name: '', bounds: s.box, headshotY: Infinity, centerY: 0 });
    return out;
  }

  // You shot: from `feet`, along `aim`, through `hits` (nearest first), as far as `end`.
  shot(feet: Vec3, aim: Aim, hits: readonly { id: string; head: boolean }[], end: Vec3, style?: KillEffectStyle): { pos: THREE.Vector3; head: boolean }[] {
    if (this.run.phase === 'done') {
      if (!this.weekly) this.stop();
      return [];
    }
    if (this.first) return this.shotFirst(hits, style);
    const sign = hits[0]?.id.startsWith('sign:') ? (hits[0].id.slice(5) as SignId) : null;
    if (sign) {
      this.pick(sign);
      return [];
    }
    if (this.tape && this.you) {
      ({ feet, aim } = this.tape.shot(this.you.pos, feet, aim));
      ({ hits, end } = rail(this.run, feet, aim));
    }
    const at = new Map(this.run.actors().map((a) => [a.id, { ...a.pos }]));
    const out: { pos: THREE.Vector3; head: boolean }[] = [];
    for (const h of this.run.shoot(feet, aim, hits, end)) {
      const p = at.get(h.id)!;
      const pos = this.bodies.kill(h.id, style, floorBelow(this.host.floors, p.x, p.y, p.z));
      if (pos) out.push({ pos, head: h.head });
    }
    return out;
  }

  private shotFirst(hits: readonly { id: string; head: boolean }[], style?: KillEffectStyle) {
    const first = this.first!.run;
    if (hits.some((h) => h.id === 'sign:play')) this.play();
    return hits.flatMap((h) => {
      const p = first.robots.find((r) => r.id === h.id)?.pos;
      if (!p || !first.hit(h.id)) return [];
      const pos = this.bodies.kill(h.id, style, floorBelow(this.host.floors, p.x, p.y, p.z));
      return pos ? [{ pos, head: h.head }] : [];
    });
  }

  private pick(id: SignId) {
    this.host.cue('pick');
    const f = this.free;
    if (id === 'robots') this.setFree({ robots: COUNTS[(COUNTS.indexOf(f.robots) + 1) % COUNTS.length] });
    else if (id === 'moves') this.setFree({ moves: MOVES[(MOVES.indexOf(f.moves) + 1) % MOVES.length] });
    else if (id === 'shoot') this.setFree({ shoot: !f.shoot });
    else if (id === 'gun') this.setFree({ fast: !f.fast });
    else if (id === 'range') this.host.teleport(RANGE.mark.pos, RANGE.mark.yaw);
    else this.start(id);
  }

  setFree(change: Partial<Free>) {
    const moves = change.moves !== undefined && change.moves !== this.free.moves;
    this.free = { ...this.free, ...change };
    this.signs.controls(this.free);
    if (this.drill) return;
    if (moves) this.stop();
    else this.run.free = this.free;
  }

  // ── the end of a drill ────────────────────────────────────────────────────
  private finish() {
    const s = this.run;
    const id = s.id as DrillId;
    const st = this.store;
    const weekly = this.weekly; // always the same robots: no match for your best at the drill
    const old = weekly ? undefined : st.best[id];
    this.since = 0;
    this.best ??= (weekly && this.wishes?.weekly?.best(weekly)) ?? null; // it may have come late
    if (this.tape && weekly) this.wishes?.weekly?.ended(weekly, this.tape.end(), s);
    this.tape = null;
    const level = id === 'duel' && !weekly ? st.level : null;
    const won = id === 'duel' && s.duel[0] > s.duel[1];
    if (id === 'duel' && !weekly) {
      if (won) st.top = Math.max(st.top, st.level);
      st.level = Math.max(1, Math.min(DUEL_LEVELS, st.level + (won ? 1 : -1)));
    }
    const score = id === 'course' ? s.t : id === 'duel' && !weekly ? (won ? level! : 0) : s.score;
    const run = { score, perHit: s.perHit, at: Date.now() };
    const isBest = weekly ? this.wishes?.weekly?.news?.is === 'saving' : (id !== 'duel' || won) && score > 0 && better(id, run, old);
    const part = (list: readonly number[]) => COURSE.gates.flatMap((g, i) => (COURSE.gates[i + 1]?.part === g.part || list[i] === undefined ? [] : [list[i]]));
    const [now, then] = [part(s.splits), part(st.ghost?.splits ?? [])];
    const parts = [...new Set(COURSE.gates.map((g) => g.part))];
    if (isBest && !weekly) {
      st.best[id] = run;
      if (id === 'course') st.ghost = s.ghost();
    }
    // Sensitivity: flicks count as long as it was not changed in between.
    let tip: number | null = null;
    if (s.flicks.length && this.wishes && !weekly) {
      const sens = this.wishes.sensitivity();
      if (st.sens !== sens) {
        st.flicks = [];
        st.undo = null;
      }
      st.sens = sens;
      st.flicks = keepFlicks(st.flicks, s.flicks);
      if (id !== 'warmup') tip = sensitivityTip(st.flicks);
    }
    save(st);
    this.result = {
      key: ++this.results, drill: id,
      score: id === 'duel' ? s.duel[0] : score, against: s.duel[1], level, next: level === null ? null : st.level,
      shots: s.shots, landed: s.landed, lost: s.lost, falls: s.falls, perHit: s.perHit, marks: s.marks,
      splits: id === 'course' ? parts.map((p, i) => ({ part: p, time: now[i] - (now[i - 1] ?? 0), best: then[i] === undefined ? null : then[i] - (then[i - 1] ?? 0) })) : [],
      medal: weekly ? medalOf(weekly.id, score) : medalFor(id, score), limits: weekly ? MEDALS[weekly.id] : LIMITS[id],
      best: weekly ? this.best : old?.score ?? null, isBest, tip, tried: false,
    };
    this.host.cue(isBest ? 'best' : 'done');
  }

  hud(): TrainingHud {
    const s = this.run;
    const id = this.drill;
    const st = this.store;
    const ghost = st.ghost?.splits[s.gate - 1];
    const w = this.weekly;
    const host = this.wishes?.weekly;
    return {
      weekly: w && host ? { id: w.id, lives: s.lives, best: this.best, next: s.phase === 'done' ? null : host.next(w, w.id === 'course' ? s.t : s.score), news: host.news, board: host.board } : null,
      drill: id, phase: s.phase,
      left: s.length ? Math.max(0, s.length - Math.max(0, s.t)) : null,
      time: id === 'course' ? s.t : null,
      score: id === 'duel' ? s.duel[0] : s.score,
      against: id === 'duel' ? s.duel[1] : null,
      level: st.level,
      best: id ? st.best[id]?.score ?? null : null,
      split: id === 'course' && s.gate > 0 && ghost !== undefined ? s.splits[s.gate - 1] - ghost : null,
      miss: s.lastMiss, down: s.isDown,
      result: this.result, list: this.listOpen, at: this.listAt,
      bests: Object.fromEntries(DRILLS.flatMap((d) => (st.best[d] ? [[d, { score: st.best[d]!.score, medal: medalFor(d, st.best[d]!.score) }]] : []))),
      free: this.free, first: this.first?.run.step ?? null,
    };
  }

  outlined(each: (body: Character, show: boolean) => void) {
    this.bodies.outlined(each);
  }

  dispose() {
    this.bodies.dispose();
    this.signs.dispose();
    this.marks.dispose();
    this.first?.marks.dispose();
  }
}
export { FASTER };
