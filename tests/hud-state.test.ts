// What the match HUD says about a match: src/screens/live/hud-state.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HillHud, HudState, KillfeedEntry, PlayerScore } from '../src/game/types';
import { doing, hillHint, killLine, saidNote, spoken, standingNote } from '../src/screens/live/hud-state';

const player = (name: string, frags: number, more: Partial<PlayerScore> = {}): PlayerScore => ({ id: name, name, frags, deaths: 0, bestStreak: 0, currentStreak: 0, accuracy: null, isLocal: name === 'me', ...more });
const kill = (killer: string, victim: string, more: Partial<KillfeedEntry> = {}): KillfeedEntry => ({ id: 1, killer, victim, killerLocal: killer === 'me', weapon: 'rail', special: null, remaining: 4, total: 4, ...more });
type Parts = Pick<HudState, 'scores' | 'mode' | 'teamScores' | 'localTeam' | 'currentStreak' | 'training' | 'spectator' | 'netStatus' | 'match' | 'practice'>;
const hud = (scores: PlayerScore[], more: Partial<Parts> = {}): Parts => ({ scores, mode: 'ffa', teamScores: null, localTeam: null, currentStreak: 0, training: null, spectator: null, netStatus: 'open', match: null, practice: false, ...more });

test('the one to catch is the next one ahead; when you lead, the closest behind', () => {
  const behind = doing(hud([player('a', 9), player('b', 6), player('me', 4), player('c', 1)]))!;
  assert.deepEqual([behind.place, behind.kills, behind.rival?.name, behind.rival?.kills], [3, 4, 'b', 6]);
  const first = doing(hud([player('a', 2), player('me', 8), player('b', 7)]))!;
  assert.deepEqual([first.place, first.rival?.name], [1, 'b']);
});

test('a tie shares the place', () => {
  const d = doing(hud([player('a', 5), player('me', 5), player('b', 7)]))!;
  assert.deepEqual([d.place, d.rival?.name], [2, 'b']);
});

test('no place when there is nobody to compare with', () => {
  assert.equal(doing(hud([player('me', 3)])), null);
  assert.equal(doing(hud([player('a', 3), player('b', 1)])), null, 'not playing');
  assert.equal(doing(hud([player('me', 3), player('a', 1)], { spectator: {} as HudState['spectator'] })), null);
  assert.equal(doing(hud([player('me', 3), player('a', 1)], { training: {} as HudState['training'] })), null);
});

test('a server bot goes by its short name', () => {
  assert.equal(doing(hud([player('me', 0), player('BOT Vex', 3)]))!.rival?.name, 'Vex');
});

test('team scores stand with yours first', () => {
  const teams = { mode: 'tdm', teamScores: [12, 30] } as const;
  const scores = [player('me', 1, { team: 1 }), player('a', 2, { team: 0 })];
  assert.deepEqual(doing(hud(scores, { ...teams, teamScores: [12, 30], localTeam: 1 }))!.teams, [30, 12]);
  assert.deepEqual(doing(hud(scores, { ...teams, teamScores: [12, 30], localTeam: 0 }))!.teams, [12, 30]);
  assert.equal(doing(hud(scores, { mode: 'ffa' }))!.teams, null);
});

test('overtime says what a kill is worth to you', () => {
  const match = { limit: 25, secondsLeft: 0, overtime: true };
  assert.equal(standingNote(hud([player('me', 9), player('a', 9)], { match })), 'Next kill wins');
  assert.equal(standingNote(hud([player('me', 4), player('a', 9), player('b', 9)], { match })), 'Tied at 9');
  assert.equal(standingNote(hud([player('me', 9), player('a', 9)], { match: { ...match, overtime: false } })), null);
});

test('a lost connection comes before everything else', () => {
  for (const netStatus of ['connecting', 'closed', 'error'] as const) assert.equal(standingNote(hud([player('me', 1), player('a', 1)], { netStatus, match: { limit: 25, secondsLeft: 0, overtime: true } })), 'Reconnecting');
  assert.equal(standingNote(hud([player('me', 1)], { netStatus: 'off' })), null, 'offline is not a lost connection');
  assert.equal(standingNote(hud([player('me', 1)], { practice: true })), 'Waiting for players');
});

test('kill lines: whose it was, and who is a bot', () => {
  const h = hud([player('me', 1), player('a', 0), player('BOT Vex', 0)]);
  const mine = killLine(kill('me', 'BOT Vex', { special: 'headshot' }), h);
  assert.deepEqual([mine.mine, mine.dead, mine.head, mine.to, mine.toBot, mine.byBot], [true, false, true, 'Vex', true, false]);
  const lost = killLine(kill('a', 'me'), h);
  assert.deepEqual([lost.mine, lost.dead], [false, true]);
  assert.deepEqual([lost.bySide, lost.toSide], [undefined, undefined], 'own colors outside team matches');
});

test('kill lines in a team match take the team color and mark teammates, not you', () => {
  const h = hud([player('me', 0, { team: 1 }), player('pal', 0, { team: 1 }), player('foe', 0, { team: 0 })], { mode: 'tdm', localTeam: 1, teamScores: [0, 0] });
  const l = killLine(kill('foe', 'pal'), h);
  assert.deepEqual([l.bySide, l.toSide], [{ color: 'var(--hud-red)', ours: false }, { color: 'var(--hud-blue)', ours: true }]);
  assert.equal(killLine(kill('me', 'foe'), h).bySide?.ours, false);
});

test('a quiet line is only spoken', () => {
  const banner = { id: 1, tier: 'gold', title: 'Match point', subtitle: 'One kill to win', remaining: 2, total: 2 } as NonNullable<HudState['banner']>;
  const say = (b: HudState['banner']) => spoken({ banner: b, matchOver: null, warmupMsLeft: 0 });
  assert.equal(saidNote({ banner }), 'Match point');
  assert.equal(say(banner), 'Match point: One kill to win');
  assert.equal(saidNote({ banner: { ...banner, quiet: true } }), null);
  assert.equal(say({ ...banner, quiet: true }), 'Match point: One kill to win');
  assert.equal(spoken({ banner, matchOver: { won: true }, warmupMsLeft: 0 }), 'Victory');
});

test('what to do on a hill is said until you stand on it, and never over a killcam or the podium', () => {
  const hill = (here: boolean) => ({ here }) as HillHud;
  const now = (more: Partial<HudState>) => hillHint({ hill: hill(false), killcam: null, vote: null, matchOver: null, ...more });
  assert.deepEqual([now({}), now({ hill: hill(true) }), now({ hill: null })], ['show', 'done', null]);
  assert.equal(now({ killcam: {} as HudState['killcam'] }), null);
  assert.equal(now({ hill: hill(true), vote: {} as HudState['vote'] }), null);
});
