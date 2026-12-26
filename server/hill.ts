// King of the Hill in a room: the rules (src/game/hill/rules.ts), fed with where
// the server says everybody is. The points are the players' scores, so the
// board, the finish and a team's total work like in any other match.
import type { GameMode } from '../src/game/constants';
import { mapById } from '../src/game/arena-map-data';
import { hillGoal } from '../src/game/hill/bots';
import { hillsOf } from '../src/game/hill/hills';
import { HillRules, type HillEvent } from '../src/game/hill/rules';
import { hillSpawns } from '../src/game/hill/spawning';
import type { HillWire } from '../src/game/hill/wire';
import { FOUGHT_MS } from '../src/game/hill/worth';
import type { SpawnAsk } from '../src/game/spawns';
import type { RoomBots } from './bots';

type Member = { id: string; team: number | null; renderPos: { x: number; y: number; z: number }; respawnAt: number; disconnectedAt: number };
type HillRoom = {
  mode: GameMode;
  teams: boolean;
  mapId: string;
  matchStartAt: number;
  match: { endsAt: number };
  hill: HillRules | null;
  hillSent: string;
  bots: RoomBots;
};

const sideOf = (room: HillRoom, c: { id: string; team: number | null }): string => (room.teams && c.team != null ? String(c.team) : c.id);

// A match is about to start in this room.
export function setHill(room: HillRoom): void {
  const hill = room.mode === 'hill' ? new HillRules(hillsOf(room.mapId), room.matchStartAt) : null;
  room.hill = hill;
  room.hillSent = '';
  room.bots.goal = hill && ((bot) => hillGoal(hill, Date.now(), { id: bot.id, side: sideOf(room, bot), pos: bot.pos }));
}

// One tick. Nobody to play against, or the countdown still runs: no points.
export function stepHill(room: HillRoom, members: Iterable<Member | undefined>, now: number, dtMs: number): HillEvent[] {
  if (!room.hill || now < room.matchStartAt) return [];
  const up = [];
  for (const c of members) if (c && c.disconnectedAt === 0 && c.respawnAt <= now) up.push({ id: c.id, side: sideOf(room, c), pos: c.renderPos });
  return room.hill.step(now, dtMs, up, room.match.endsAt > 0);
}

// Is this second worth anything besides the point?
export const foughtOver = (room: HillRoom, now: number): boolean => !!room.hill && now - room.hill.foughtAt < FOUGHT_MS;

export function hillWire(room: HillRoom): HillWire | null {
  const h = room.hill;
  if (!h) return null;
  return {
    type: 'hill',
    hill: h.hill,
    next: h.showsNext ? h.hills[h.next] : null,
    movesAt: h.movesAt,
    by: h.holder,
    team: room.teams && h.side !== null ? Number(h.side) : null,
    contested: h.contested,
    vs: h.rival,
  };
}

export const spawnPlace = (room: HillRoom): SpawnAsk['place'] =>
  room.hill ? hillSpawns(mapById(room.mapId), room.hill.hill, room.hill.showsNext ? room.hill.hills[room.hill.next] : null) : undefined;
