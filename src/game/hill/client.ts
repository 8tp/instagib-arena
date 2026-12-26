// King of the Hill on the player's side. Online the server says where the hill
// is and whose; against bots the same rules run here. Either way this turns it
// into the marker in the world, the pointer at the edge of the screen, the HUD's
// line and the sounds. game.ts calls it in five places.
import * as THREE from 'three';
import type { ArenaMap } from '../arena-map-data';
import { rayAabb } from '../collision';
import { TEAM_COLORS } from '../constants';
import type { AnnouncerClip } from '../announcer/clips';
import type { SampleName } from '../sfx/samples';
import type { HillHud, Vec3 } from '../types';
import { hillGoal } from './bots';
import { hillsOf, onHill, type Hill } from './hills';
import { HillMarker } from './marker';
import { hillPointer, place } from './pointer';
import { hillLimit, HillRules, TEAMS_FROM, type HillFighter } from './rules';
import { hillSpawns } from './spawning';

// Ids as the scoreboard has them: you are 'you'.
export type HillNow = {
  hill: Hill;
  next: Hill | null;
  movesInMs: number;
  by: string | null; // who gets the points
  vs: string | null; // while contested: who fights them for it
  team: number | null; // whose it is, in a team match
  contested: boolean;
};

// ── Against bots: the rules, here ───────────────────────────────────────────
const TIME_MS = 5 * 60_000;

export class LocalHill {
  readonly rules: HillRules;
  readonly limit: number;
  overtime = false;
  private now = 0;

  constructor(readonly mapId: string, fighters: number, readonly teams: boolean) {
    this.rules = new HillRules(hillsOf(mapId), 0);
    this.limit = hillLimit(fighters, teams);
  }

  static teams = (fighters: number): boolean => fighters >= TEAMS_FROM;

  // One tick. Says who got a point.
  step(dtMs: number, up: readonly HillFighter[]): string[] {
    this.now += dtMs;
    return this.rules.step(this.now, dtMs, up).flatMap((e) => (e.kind === 'point' ? [e.id] : []));
  }

  // Is that the end? `scores`: of every side, the best one first.
  over(scores: readonly number[]): boolean {
    if (scores[0] >= this.limit) return true;
    if (this.now < TIME_MS) return false;
    this.overtime = scores[0] === (scores[1] ?? 0);
    return !this.overtime;
  }

  get secondsLeft(): number {
    return Math.max(0, Math.ceil((TIME_MS - this.now) / 1000));
  }

  killAt = (shooter: string, victim: string) => this.rules.killAt(shooter, victim, this.now);

  goal(bot: { id: string; side: string; pos: Vec3 }) {
    return hillGoal(this.rules, this.now, bot);
  }

  place(map: ArenaMap) {
    const r = this.rules;
    return hillSpawns(map, r.hill, r.showsNext ? r.hills[r.next] : null);
  }

  get state(): HillNow {
    const r = this.rules;
    return {
      hill: r.hill, next: r.showsNext ? r.hills[r.next] : null, movesInMs: r.movesAt - this.now,
      by: r.holder, vs: r.rival, team: this.teams && r.side !== null ? Number(r.side) : null, contested: r.contested,
    };
  }
}

// ── What you see and hear of it ─────────────────────────────────────────────
type Host = {
  scene: THREE.Object3D;
  colorOf: (id: string) => string; // their robot's, as it is without any setting
  foe: () => string | null; // the color enemies have on this screen (their outline, or all of them); null: their own
  ui: (name: SampleName) => void;
  say: (clip: AnnouncerClip) => void;
};

const NOBODY = '#ffffff';
const LOOK_MS = 120; // how often the walls between you and the hill are asked
const LAST = 10; // points from the end every one of them ticks

export class HillView {
  private readonly marker: HillMarker;
  private was: { id: string; mine: boolean; contested: boolean } | null = null;
  private best = 0;
  private seen = false;
  private lookedAt = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly host: Host) {
    this.marker = new HillMarker(host.scene);
  }

  // One color for everything about it: the floor, the column, the line in the HUD
  // and the robot standing there, as this player sees them. Yours is yours, an
  // enemy's is what enemies have here, a team's is the team's. White: nobody's.
  // Two while it is fought over; if neither of them is you, one half is white.
  private colors(s: HillNow, me: { team: number | null; here: boolean }): [string, string] {
    const { host } = this;
    if (me.team !== null || s.team !== null) {
      if (s.contested) return [TEAM_COLORS[0], TEAM_COLORS[1]];
      const c = s.team === null ? NOBODY : TEAM_COLORS[s.team];
      return [c, c];
    }
    const foe = (id: string | null) => (id === null ? NOBODY : host.foe() ?? host.colorOf(id));
    if (!s.contested) {
      const c = s.by === 'you' ? host.colorOf('you') : foe(s.by);
      return [c, c];
    }
    const other = s.by === 'you' ? s.vs : s.by ?? s.vs;
    if (me.here || s.by === 'you' || s.vs === 'you') return [host.colorOf('you'), foe(other)];
    const [a, b] = [foe(s.by), foe(s.vs)];
    return [a, a === b ? NOBODY : b];
  }

  // The marker in the world, every frame. Null: no hill in this match.
  draw(map: ArenaMap, s: HillNow | null, me: { team: number | null; here: boolean }): void {
    const [a, b] = s ? this.colors(s, me) : [NOBODY, NOBODY];
    this.marker.set(map, s && { hill: s.hill, next: s.next, seconds: Math.ceil(s.movesInMs / 1000), a, b });
  }

  // Where it is, while you can't see it: a small chip near the edge of the
  // screen, never over the middle. `camera` null: not now.
  point(map: ArenaMap, s: HillNow | null, camera: THREE.PerspectiveCamera | null): void {
    const el = hillPointer.el;
    if (!el) return;
    const next = s?.next && s.movesInMs < 4_000 ? s.next : null; // for the last seconds: where to be next
    const h = next ?? s?.hill;
    if (!h || !camera) return place(el, null);
    const now = performance.now();
    if (now - this.lookedAt > LOOK_MS) {
      this.lookedAt = now;
      this.seen = this.inSight(map, h, camera, next ? 14 : 26);
    }
    if (this.seen) return place(el, null);
    const eye = camera.position;
    const v = this.tmp.set(h.x, h.y + 1, h.z);
    const far = v.distanceTo(eye);
    v.applyMatrix4(camera.matrixWorldInverse);
    place(el, { right: v.x, ahead: -v.z, far: Math.round(far), next: next !== null });
  }

  // Any of it on the screen and not behind a wall?
  private inSight(map: ArenaMap, h: Hill, camera: THREE.PerspectiveCamera, top: number): boolean {
    const eye = camera.position;
    if (onHill(h, { x: eye.x, y: eye.y - 1.6, z: eye.z })) return true;
    const [w, d] = [h.w * 0.35, h.d * 0.35];
    for (const [x, up, z] of [[-w, 0.3, -d], [w, 0.3, -d], [-w, 0.3, d], [w, 0.3, d], [0, 6, 0], [0, 14, 0], [0, top, 0]]) {
      const p = this.tmp.set(h.x + x, h.y + up, h.z + z).project(camera);
      if (p.z > 1 || Math.abs(p.x) > 0.96 || Math.abs(p.y) > 0.96) continue;
      const to = { x: h.x + x - eye.x, y: h.y + up - eye.y, z: h.z + z - eye.z };
      if (!map.boxes.some((b) => { const t = rayAabb(eye, to, b); return t !== null && t > 0 && t < 0.995; })) return true;
    }
    return false;
  }

  // Twenty times a second: what the HUD says, and what is heard when it changes.
  // `me`: your id, or your team. `scores`: yours and the best of the others.
  hud(s: HillNow | null, me: { team: number | null; here: boolean }, scores: { mine: number; best: number; limit: number }): HillHud | null {
    if (!s) {
      this.was = null;
      this.best = 0;
      return null;
    }
    const mine = s.team !== null ? s.team === me.team : s.by === 'you';
    this.hear(s, mine, me.here, scores);
    const [color, rival] = this.colors(s, me);
    return {
      id: s.hill.id,
      by: s.by,
      team: s.team,
      mine,
      contested: s.contested,
      color,
      rival,
      secondsLeft: Math.max(0, Math.ceil(s.movesInMs / 1000)),
      next: s.next !== null,
      here: me.here,
    };
  }

  private hear(s: HillNow, mine: boolean, here: boolean, scores: { mine: number; best: number; limit: number }): void {
    const { was, host } = this;
    this.was = { id: s.hill.id, mine, contested: s.contested };
    const top = Math.max(scores.mine, scores.best);
    if (top > this.best && this.best > 0 && scores.limit - top < LAST && scores.limit > top) host.ui('hill-tick');
    this.best = top;
    if (!was) return;
    if (was.id !== s.hill.id) return host.say('hill-moved');
    if (mine && !was.mine) {
      host.ui('hill-capture');
      host.say('hill-captured');
    } else if (was.mine && !mine) host.say('hill-lost');
    if (s.contested && !was.contested && (mine || here)) host.ui('hill-contested');
  }

  set visible(on: boolean) {
    this.marker.visible = on;
  }

  dispose(): void {
    this.marker.clear();
    if (hillPointer.el) place(hillPointer.el, null);
  }
}
