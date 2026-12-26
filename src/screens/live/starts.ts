// What starts from the menu, as the game wants it.
import type { Settings } from '../../app-types';
import type { MatchConfig } from '../../InstagibClient';
import { mapAllowed, mapFull, mapPoolForMode, FIRST_MAP_ID } from '../../game/arena-data';
import {
  DEFAULT_BOT_DIFFICULTY, MAX_PLAYERS,
  type BotDifficulty, type GameMode,
} from '../../game/constants';
import type { LobbyRoom } from '../../game/net';

// "Medium" was the default once and saved for everyone: only a choice after a
// match with bots was started.
export function skillOf(s: Settings): Exclude<BotDifficulty, 'rookie'> {
  const d = s.soloPlayers === undefined && s.difficulty === 'medium' ? DEFAULT_BOT_DIFFICULTY : s.difficulty;
  return d === 'rookie' ? 'easy' : d;
}
export const botsOn = (map: string): number => mapFull(map) - 1;

// `first`: begin with the first minute, for somebody who has never played.
// `weekly`: this week's challenge instead.
export const trainingRange = (s: Settings, first = false, weekly = false): MatchConfig => ({ mode: 'local', mapId: 'training', botCount: 0, difficulty: skillOf(s), training: true, first, weekly });

export const withBots = (mapId: string, bots: number, difficulty: BotDifficulty, gameMode: GameMode = 'ffa'): MatchConfig => ({
  mode: 'local', mapId, botCount: gameMode === 'duel' ? 1 : Math.max(1, Math.min(MAX_PLAYERS - 1, bots)), difficulty, gameMode,
});

// Whose first press is enough: it catches the mouse, and the match opens in your hands
// (kept-mouse.ts). In one you made yourself you wait for people with the invite code on
// the screen, for two it comes from Ready, and who watches needs no mouse.
export const playsAtOnce = (m: MatchConfig): boolean => m.mode === 'local' || m.mode === 'hub' || (m.mode === 'multiplayer' && !m.own && !m.two);

// The map a match without a server opens on: the last one chosen, if everybody
// against everybody is played there.
export const lastMap = (s: Settings): string => (mapAllowed('ffa', s.mapId) ? s.mapId : FIRST_MAP_ID);

export function anyMap(mode: GameMode, players: number): string {
  const pool = mapPoolForMode(mode, players);
  return pool[Math.floor(Math.random() * pool.length)];
}

// Which match Play leads into: as the server picks it (matchmaking.ts), the most
// people first, and on Hill night (`hill`) one that plays it before any other. Null: it
// will be a new one.
export function nextRoom(rooms: readonly LobbyRoom[], hill = false): LobbyRoom | null {
  const open = rooms.filter((r) => r.joinable && r.players > 0 && r.players < r.capacity);
  const hills = hill ? open.filter((r) => r.mode === 'hill') : [];
  const free = hills.length ? hills : open;
  return free.reduce<LobbyRoom | null>((best, r) => {
    if (!best) return r;
    const by = r.players - best.players || Number(r.state === 'active') - Number(best.state === 'active') || r.capacity - best.capacity;
    return by > 0 ? r : best;
  }, null);
}
