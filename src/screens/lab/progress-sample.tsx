// Made-up progress for ?uilab=progress. The medal is a stand-in for <Medal/>.
import type { SymbolName } from '../../kit';
import { Sym } from '../../kit';
import type { Feat, GoalSet, LevelStep, Stat } from '../Progress';

export const ROAD: readonly LevelStep[] = [
  { level: 9, rewards: [{ type: 'case', count: 1 }] },
  { level: 10, rewards: [{ type: 'item', name: 'Cowboy hat', slot: 'hat', look: { d: 'hat.cowboy' } }, { type: 'coins', amount: 250 }] },
  { level: 11, rewards: [{ type: 'coins', amount: 120 }] },
  { level: 12, rewards: [{ type: 'case', count: 1 }], ready: new URLSearchParams(window.location.search).has('ready') },
  { level: 13, rewards: [{ type: 'item', name: 'Katana', slot: 'back', look: { d: 'back.katana' } }] },
  { level: 14, rewards: [{ type: 'coins', amount: 130 }] },
  { level: 15, rewards: [{ type: 'item', name: 'Viking helmet', slot: 'hat', look: { d: 'hat.viking' } }, { type: 'case', count: 2 }] },
  { level: 16, rewards: [{ type: 'coins', amount: 140 }] },
  { level: 17, rewards: [{ type: 'item', name: 'Hazard', slot: 'finish', look: { d: 'gun.hazard' } }] },
  { level: 18, rewards: [{ type: 'case', count: 1 }] },
  { level: 19, rewards: [{ type: 'item', name: 'Wizard hat', slot: 'hat', look: { d: 'hat.wizard' } }] },
  { level: 20, rewards: [{ type: 'coins', amount: 1250 }] },
];
export const TODAY: GoalSet = { left: '7 h left', cases: 1, goals: [
  { id: 'a', name: 'Land 4 headshots', sym: 'target', have: 3, of: 4, coins: 60, xp: 90 },
  { id: 'b', name: 'Play 2 matches', sym: 'play', have: 2, of: 2, coins: 40, xp: 70, ready: new URLSearchParams(window.location.search).has('ready') },
  { id: 'c', name: 'Win, or top 3 twice', sym: 'crown', have: 0, of: 2, coins: 70, xp: 110 },
] };
export const WEEK: GoalSet = { left: '3 days left', cases: 2, goals: [
  { id: 'd', name: 'Get 75 kills', sym: 'cross', have: 48, of: 75, coins: 200, xp: 320 },
  { id: 'e', name: 'Win 3 matches', sym: 'crown', have: 1, of: 3, coins: 260, xp: 420 },
] };

const METAL = ['', '#c98352', '#c9ced6', '#ffc71f', '#2b2036'];
const Medal = ({ tier, sym, off }: { tier: number; sym: SymbolName; off: boolean }) => (
  <span style={{ display: 'grid', placeItems: 'center', aspectRatio: '1', borderRadius: tier === 1 ? '50%' : '28%', background: off ? 'rgba(36,22,48,.5)' : METAL[tier], color: off ? 'rgba(251,240,220,.55)' : tier === 4 ? '#ffc71f' : '#24162f', textShadow: 'none', fontSize: 40 }}><Sym name={sym} /></span>
);
const feat = (group: string, tier: number, sym: SymbolName, name: string, how: string, have: number, of: number, show?: Feat['show']): Feat =>
  ({ id: name, group, name, how, have, of, got: have >= of, medal: <Medal tier={tier} sym={sym} off={have < of} />, show });
const km = (n: number) => `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} km`;
export const FEATS: readonly Feat[] = [
  feat('Aim', 1, 'target', 'Contact', 'Get a kill', 1, 1), feat('Aim', 1, 'cross', 'Three Figures', '100 kills', 100, 100), feat('Aim', 2, 'cross', 'Paid in Slugs', '500 kills', 431, 500), feat('Aim', 4, 'cross', 'Ten Thousand', '10,000 kills', 431, 10_000), feat('Aim', 2, 'hat', 'Above the Collar', '40 headshots', 31, 40), feat('Aim', 1, 'eye', 'Long Distance', 'Kill from 50 m', 0, 1),
  feat('Streaks', 1, 'flame', 'On a Roll', '3 kills without dying', 3, 3), feat('Streaks', 1, 'flame', 'Handful', '5 kills without dying', 5, 5), feat('Streaks', 2, 'flame', 'Untouched', '10 kills without dying', 7, 10),
  feat('Movement', 1, 'bolt', 'Lift-off', 'Shoot the floor and jump', 1, 1), feat('Movement', 3, 'robot', 'Marathon', 'Run 42 km', 18_300, 42_195, km), feat('Movement', 1, 'back', 'Off the Wall', 'Jump off a wall', 0, 1),
  feat('Winning', 1, 'crown', 'Paper Crown', 'Win a match', 1, 1), feat('Winning', 2, 'crown', 'Foil Crown', 'Win 10 matches', 6, 10),
];
export const STATS: readonly Stat[] = [
  { name: 'Kills', value: '1,284' }, { name: 'Wins', value: '31', more: '24%' }, { name: 'Accuracy', value: '38%' },
  { name: 'Headshots', value: '212' }, { name: 'K/D', value: '1.42' }, { name: 'Best streak', value: '11' },
  { name: 'Matches', value: '129' }, { name: 'Played', value: '14', unit: 'h' }, { name: 'Top speed', value: '18', unit: 'm/s' },
];
