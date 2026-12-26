// What the match screens show: the board, the pause menu, later the HUD. Plain
// data, nothing of the engine. Whoever mounts them maps the live state to this
// and keeps `look`, `label` and `card` the same objects while they don't change.
import type { ReactNode } from 'react';
import type { RobotLook } from '../look';
import type { ModeId } from './modes';

export type Side = 0 | 1; // red, blue
export const SIDES = ['Red', 'Blue'] as const;

export type MatchPlayer = {
  id: string;
  name: string;
  label?: ReactNode; // the name in its own font and color, with its badges
  look: RobotLook; // in a team match in the team's color, as the robots are
  card?: ReactNode; // the art of the player's card, filling its box
  me?: boolean;
  bot?: boolean;
  side?: Side | null;
  kills: number;
  deaths: number;
  streak: number | null; // the best one of this match; null: not known
  accuracy?: number | null; // percent; null or missing: not known, or no shot yet
  ping?: number | null;
};

export type MatchNow = {
  map: { name: string; picture: string | null };
  mode: ModeId;
  goal: number | null; // kills to win; null: played without an end
  secondsLeft: number | null; // null: no clock
  overtime?: boolean;
  players: readonly MatchPlayer[];
  sides?: readonly [number, number] | null; // team totals; whoever left still counts
  run?: number; // your kills since your last death
  showPing?: boolean;
};

// Most kills first. On a tie you stand first, then fewer deaths, then the alphabet.
export function inOrder(players: readonly MatchPlayer[]): MatchPlayer[] {
  return [...players].sort((a, b) => b.kills - a.kills || Number(!!b.me) - Number(!!a.me) || a.deaths - b.deaths || a.name.localeCompare(b.name));
}

// The same kills are the same place, and the next number is skipped: 1, 2, 2, 4.
export const placeOf = (p: MatchPlayer, all: readonly MatchPlayer[]): number => 1 + all.filter((o) => o.kills > p.kills).length;

export function ordinal(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14;
  return (teen ? undefined : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10]) ?? 'th';
}

// Overtime: time ran out on a tie, and the next kill that breaks it wins
// (server/match-rules.ts). If you are not one of the tied, yours doesn't: then
// it says where the others stand.
export function overtimeNote(mine: number, others: readonly number[], mode?: string): string {
  const top = Math.max(0, ...others);
  return mine >= top ? (mode === 'hill' ? 'Next second wins' : 'Next kill wins') : `Tied at ${top}`;
}

export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
