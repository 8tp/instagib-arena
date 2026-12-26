// The weekly challenges by name, the same on Home, on their page and in the game.
import type { WeeklyId } from '../game/training/hud';
import { runSeconds, runTime } from './words';

export const CHALLENGES: Record<WeeklyId | 'race', { name: string; how: string; counts: string }> = {
  flick: { name: 'Flick', how: 'Robots step out, 40 seconds', counts: 'Hits' },
  course: { name: 'Course', how: 'The whole course, once', counts: 'Time' },
  nomiss: { name: 'No miss', how: 'The first miss ends it', counts: 'Hits' },
  climb: { name: 'Climb', how: 'Better and better bots, three lives', counts: 'Bots' },
  doors: { name: 'Doors', how: 'Hit them before they shoot', counts: 'Hits' },
  air: { name: 'Air', how: 'Robots in the air, 40 seconds', counts: 'Hits' },
  strikes: { name: 'Three strikes', how: 'Three get away and it ends', counts: 'Hits' },
  race: { name: 'First to 20', how: 'Against seven bots', counts: 'Time' }, // until December 2026
};
export const scoreWord = (id: WeeklyId | 'race', score: number): string => (id === 'race' ? runTime(score * 1000) : id === 'course' ? runSeconds(score) : String(score));
export const MEDAL_WORDS = ['', 'Bronze', 'Silver', 'Gold', 'Star'] as const;
