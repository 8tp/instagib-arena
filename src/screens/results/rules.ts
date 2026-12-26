// Everyone stands on a block; the more kills, the higher. This file says who
// stands where, how high, and what is on the front of each block. Only numbers:
// the 3D row, the flat version and the tests all read it.
import { inOrder, placeOf, type MatchPlayer, type Side } from '../match/match-data';

export type Who = Pick<MatchPlayer, 'id' | 'name' | 'label' | 'look' | 'me' | 'bot' | 'side' | 'kills' | 'deaths'> & {
  left?: boolean; // gone before the end (a duel only: elsewhere whoever left has no block)
};
export type Kind = 'ffa' | 'teams' | 'duel';
export type Match = {
  kind: Kind;
  players: readonly Who[];
  sides?: readonly [number, number] | null; // team totals; whoever left still counts
  points?: boolean; // `kills` are seconds on the hill
  winner?: string | Side | null; // the server's word: an id, or a side in a team match. null: nobody. Missing: worked out
};

// What is on the front of a block.
export type Mark = { kind: 'place' | 'number'; place: number } | { kind: 'win' | 'lost' | 'draw' } | null;
export type Spot = {
  who: Who;
  place: number; // in a team match: within the team
  h: number; // metres
  x: number; // metres right of the middle
  d: number; // metres in front of the camera, to the middle of the block
  w: number;
  mark: Mark;
  won: boolean; // paper flies here
  tone: 'me' | 'red' | 'blue' | 'plain';
  foot: 'red' | 'blue' | null;
  note: string | null; // under the kills
  points?: boolean; // …which are points
};
export type Row = { kind: Kind; spots: Spot[]; best: number; won: Side | 'me' | 'other' | null; sides: readonly [number, number] | null };

export const MAX = 8;
export const LOW = 0.35; // a block without a kill
// A name fits above raised hands on the highest block.
const HIGH = 1.44;
const HIGH_TEAMS = 1.2; // the score stands above
const HIGH_LEFT = 1.26; // one line more over your head
export const FOOT = 0.17; // your block in a team match stands on your team's colour
export const DIST = 7.7;
const MINE_NEARER = 0.28;
const BETWEEN_TEAMS = 0.62;

export const heightOf = (kills: number, best: number, high = HIGH): number => LOW + (high - LOW) * (Math.max(0, kills) / Math.max(1, best));
const widths = (n: number): [number, number] => (n <= 3 ? [1.5, 1.62] : n <= 5 ? [1.25, 1.35] : [1, 1.08]);

// At most eight, and always you.
function fit(list: Who[]): Who[] {
  if (list.length <= MAX) return list;
  const cut = list.slice(0, MAX);
  const me = list.find((p) => p.me);
  if (me && !cut.includes(me)) cut[MAX - 1] = me;
  return cut;
}
const sorted = (l: readonly Who[]): Who[] => inOrder(l as readonly MatchPlayer[]) as Who[];
const place = (p: Who, l: readonly Who[]): number => placeOf(p as MatchPlayer, l as readonly MatchPlayer[]);

export function rowOf(m: Match): Row {
  const teams = m.kind === 'teams';
  const here = m.kind === 'duel' ? m.players : m.players.filter((p) => !p.left);
  const me = here.find((p) => p.me);
  let list = sorted(here);
  let won: Row['won'] = null;
  let sides: Row['sides'] = null;

  if (teams) {
    const sum = (s: Side) => m.players.filter((p) => p.side === s).reduce((n, p) => n + p.kills, 0);
    sides = m.sides ?? [sum(0), sum(1)];
    won = m.winner === 0 || m.winner === 1 || m.winner === null ? m.winner : sides[0] === sides[1] ? null : sides[0] > sides[1] ? 0 : 1;
    const mine = me?.side ?? 0;
    list = [...list.filter((p) => p.side === mine), ...list.filter((p) => p.side !== mine)];
  } else if (m.kind === 'duel') {
    const other = here.find((p) => p !== me);
    if (typeof m.winner === 'string') won = m.winner === me?.id ? 'me' : 'other';
    else if (other?.left) won = 'me';
    else if (m.winner !== null && me && other && me.kills !== other.kills) won = me.kills > other.kills ? 'me' : 'other';
    // The winner stands first, whatever the kills were.
    if (won && me && other) list = won === 'me' ? [me, other] : [other, me];
  }
  const all = list; // places count everybody, also whoever no longer fits
  list = fit(all);

  const n = list.length;
  const best = Math.max(1, ...list.map((p) => p.kills));
  const [w, pitch] = widths(n);
  const second = teams ? list.findIndex((p) => p.side !== list[0]?.side) : -1;
  const gap = second > 0 ? BETWEEN_TEAMS : 0;
  const span = (n - 1) * pitch + gap;
  const gone = m.kind === 'duel' && list.some((p) => p.left); // won with fewer kills, maybe: say why
  const high = teams ? HIGH_TEAMS : gone ? HIGH_LEFT : HIGH;
  const spots = list.map((p, i): Spot => {
    const at = place(p, teams ? all.filter((o) => o.side === p.side) : all);
    let mark: Mark = null;
    let win = false;
    if (teams) {
      win = won !== null && p.side === won;
      if (p.me) mark = { kind: won === null ? 'draw' : win ? 'win' : 'lost' };
    } else if (m.kind === 'duel') {
      win = won === (p.me ? 'me' : 'other');
      if (p.me) mark = { kind: won === null ? 'draw' : win ? 'win' : 'lost' };
      else if (win) mark = { kind: 'win' };
    } else {
      win = at === 1;
      mark = { kind: p.me || at <= 3 ? 'place' : 'number', place: at };
    }
    const side = p.side === 0 ? 'red' : 'blue';
    return {
      who: p, place: at, h: heightOf(p.kills, best, high), x: -span / 2 + i * pitch + (second > 0 && i >= second ? gap : 0),
      d: DIST - (p.me ? MINE_NEARER : 0), w, mark, won: win, tone: p.me ? 'me' : teams ? side : 'plain',
      foot: teams && p.me ? side : null, note: gone && p.me && win ? 'Won, they left' : null, ...(m.points ? { points: true } : {}),
    };
  });
  return { kind: m.kind, spots, best, won, sides };
}

export const kills = (n: number, points = false): string => `${n} ${points ? 'point' : 'kill'}${n === 1 ? '' : 's'}`;

// ── Rising ──────────────────────────────────────────────────────────────────
// Every block starts in the ground and comes up at the same speed, so the lowest
// stops first and the winner last. The kills count with it.
export const RISE = 1.4; // m/s
export const riseTime = (h: number): number => h / RISE;
export function risen(h: number, t: number): number {
  const at = Math.max(0, t) * RISE;
  if (at < h) return at;
  // Stops with a small give.
  const since = t - riseTime(h);
  return since > 0.5 ? h : h + 0.03 * Math.exp(-10 * since) * Math.sin(since * 30);
}
export const killsAt = (s: Spot, t: number): number => (t >= riseTime(s.h) ? s.who.kills : Math.max(0, Math.min(s.who.kills, Math.floor((s.who.kills * (t * RISE - LOW)) / Math.max(0.01, s.h - LOW)))));

// ── The lens ────────────────────────────────────────────────────────────────
// It never moves. Drawn at 1440x810: 42 degrees from 1.5 m up, a degree
// upwards. A narrower window still shows 10.5 m at the row.
export const EYE = 1.5;
export const LOOK_UP = Math.atan2(0.45, 26);
const HALF_W = 5.25 / DIST;
export function lensFov(aspect: number): number {
  const half = Math.max(Math.tan((21 * Math.PI) / 180), HALF_W / Math.max(0.2, aspect));
  return (2 * Math.atan(half) * 180) / Math.PI;
}
// Where a point (x right, y up, d away) is in the window, 0..1 from the top left.
export function project(x: number, y: number, d: number, aspect: number): { x: number; y: number } {
  const f = 0.5 / Math.tan((lensFov(aspect) * Math.PI) / 360);
  const z = d * Math.cos(LOOK_UP) + (y - EYE) * Math.sin(LOOK_UP);
  const v = (y - EYE) * Math.cos(LOOK_UP) - d * Math.sin(LOOK_UP);
  return { x: 0.5 + (f * x) / z / aspect, y: 0.5 - (f * v) / z };
}

// Two names side by side that would touch: the right one goes a line up, over its
// neighbor. `x`, `y`: middle and foot of every label, `wide`: of its name. How far each goes up.
const APART = 14;
export function liftsOf(names: readonly { x: number; y: number; wide: number }[], line: number): number[] {
  const up = names.map(() => 0);
  names.forEach((n, i) => {
    const l = names[i - 1];
    if (!l || n.x - l.x >= (n.wide + l.wide) / 2 + APART) return;
    const over = l.y - up[i - 1] - line;
    if (n.y > over && n.y < over + 2 * line) up[i] = n.y - over;
  });
  return up;
}
