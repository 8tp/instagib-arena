// What every moment at the machines sounds like (docs/audio.md, "The corner"). Only the table:
// corner-ears.ts plays it. A moment has the name its window gives it with `cue(name, pitch)`.
//
// Everything with a pitch is on one of five notes, F G A C D: the hall's loop and both films
// are made of them, so twelve machines at once sound like one band.
import type { GameId, WinStep } from '../casino/rules';

// A set is fetched as a whole, when something in it is about to be needed.
export type CornerSet = GameId | `win-${GameId}` | 'all' | 'slots' | 'show' | 'pot' | 'battle' | 'coins';
// Its set, how many takes there are, and the level that sits right beside the others.
export const CORNER_FILES = {
  'bet-step': ['all', 3, 0.239],
  'big-end': ['all', 1, 0.702],
  'big-open': ['all', 1, 0.415],
  'good-night': ['all', 1, 0.348],
  'same-back': ['all', 1, 0.376],
  'sit': ['all', 1, 0.361],
  'slam': ['all', 1, 0.317],
  'stand-up': ['all', 1, 0.182],
  'wake': ['all', 1, 0.326],
  'battle-count': ['battle', 2, 0.164],
  'battle-equal': ['battle', 1, 0.521],
  'battle-land': ['battle', 1, 0.577],
  'battle-sweep': ['battle', 1, 0.818],
  'card-caps': ['blackjack', 2, 0.470],
  'card-knock': ['blackjack', 1, 0.501],
  'card-over': ['blackjack', 1, 0.411],
  'card-shuffle': ['blackjack', 1, 0.392],
  'card-slide': ['blackjack', 3, 0.497],
  'card-turn': ['blackjack', 3, 0.508],
  'clap': ['double', 2, 0.563],
  'double-run': ['double', 1, 0.074],
  'double-start': ['double', 1, 0.298],
  'double-stop': ['double', 3, 0.529],
  'drop-letgo': ['drop', 1, 0.291],
  'drop-outer': ['drop', 1, 0.511],
  'drop-pin': ['drop', 3, 0.301],
  'drop-pocket': ['drop', 1, 0.454],
  'drop-wall': ['drop', 1, 0.252],
  'mine-bang': ['mines', 1, 0.740],
  'mine-dig': ['mines', 3, 0.477],
  'mine-eye': ['mines', 1, 0.442],
  'mine-found': ['mines', 1, 0.250],
  'overcharge-run': ['overcharge', 1, 0.063],
  'overcharge-special': ['overcharge', 1, 0.408],
  'overcharge-start': ['overcharge', 1, 0.374],
  'overcharge-stop': ['overcharge', 3, 0.583],
  'note-poker': ['poker', 1, 0.131],
  'poker-card': ['poker', 3, 0.495],
  'poker-hold': ['poker', 1, 0.491],
  'popcorn-run': ['popcorn', 1, 0.084],
  'popcorn-special': ['popcorn', 1, 0.581],
  'popcorn-start': ['popcorn', 1, 0.261],
  'popcorn-stop': ['popcorn', 3, 0.530],
  'bell': ['pot', 1, 0.273],
  'fountain': ['pot', 1, 0.434],
  'double-in': ['show', 1, 0.251],
  'double-special': ['show', 1, 0.219],
  'note-double': ['show', 1, 0.121],
  'rust-grip': ['show', 1, 0.701],
  'rust-roar': ['show', 2, 0.442],
  'rust-sigh': ['show', 1, 0.247],
  'rust-siren': ['show', 1, 0.094],
  'rust-thunder': ['show', 1, 0.556],
  'show-curtain': ['show', 1, 0.254],
  'show-end': ['show', 1, 0.311],
  'show-honk': ['show', 4, 0.248],
  'show-lamp': ['show', 1, 0.380],
  'show-pick': ['show', 1, 0.521],
  'show-poster': ['show', 1, 0.515],
  'show-reel': ['show', 1, 0.382],
  'show-stay': ['show', 3, 0.593],
  'show-step': ['show', 2, 0.441],
  'spurs': ['show', 2, 0.298],
  'leader': ['slots', 1, 0.202],
  'win-blackjack': ['win-blackjack', 2, 0.435],
  'win-double': ['win-double', 2, 0.331],
  'win-drop': ['win-drop', 3, 0.404],
  'win-mines': ['win-mines', 2, 0.313],
  'win-overcharge': ['win-overcharge', 2, 0.642],
  'win-poker': ['win-poker', 2, 0.325],
  'win-popcorn': ['win-popcorn', 2, 0.368],
  // The menu's own (sfx/samples.ts).
  'coin-in': ['coins', 4, 0.18],
  'coin-out': ['coins', 3, 0.23],
  'slab-press': ['coins', 4, 0.19],
} as const satisfies Record<string, readonly [CornerSet, number, number]>;
export type CornerFile = keyof typeof CORNER_FILES;

export type Hit = {
  file: CornerFile;
  after?: number; // s
  st?: number; // half tones up
  db?: number;
  pan?: number;
  take?: number; // else one that was not the last
};
export type Moment = {
  hits?: Hit[];
  reels?: 'run' | 'stand';
  film?: 'western' | 'monster' | null; // its music, or the hall's again
  room?: readonly [to: number, seconds: number]; // the music makes room
  hush?: true; // like a hand on the record: it stops at once
  pot?: true; // bell, band, coins
  paid?: true; // the coins have all fallen
};

// Which note `n` steps up from C is, in half tones. Below 0 it goes down.
const FIVE = [0, 2, 5, 7, 9];
export const note = (n: number): number => 12 * Math.floor(n / 5) + FIVE[((n % 5) + 5) % 5];
const side = (i: number, of: number): number => (of > 1 ? (i / (of - 1)) * 2 - 1 : 0);

// How far a machine has come: what the same cue means depends on it.
export type Mood = { game: GameId; show: boolean; pot: boolean; tallies: boolean };
export const mood = (game: GameId): Mood => ({ game, show: false, pot: false, tallies: false });
const REELS: Partial<Record<GameId, number>> = { popcorn: 3, double: 5, overcharge: 3 };

export const STEPS: Record<WinStep, number> = { over: 0, win: 1, good: 2, big: 3, jackpot: 3 };

type Says = (d: number, m: Mood) => Moment | Hit | Hit[];
const EVERY: Record<string, Says> = {
  'press': () => ({ file: 'slab-press' }),
  'bet': () => ({ file: 'coin-out', after: 0.04 }),
  'bet-step': (d) => ({ file: 'bet-step', st: note(d) / 2 }),
  'limit': () => ({ file: 'good-night' }),
  'back': () => ({ file: 'coin-in' }), // no win: one coin
  'same': () => ({ file: 'same-back' }),
  // STEPS below: 1 win, 2 good, 3 big. Each has the one before in it.
  'win': (d, { game }) => (d >= 3
    ? { hits: [{ file: 'big-open' }, { file: `win-${game}`, take: game === 'drop' ? 3 : 2, after: 0.3125 }], room: [0.2, 3] }
    : { hits: [{ file: `win-${game}`, take: d >= 2 ? 2 : 1 }], ...(d >= 2 && { room: [0.5, 1.2] as const }) }),
  'final': (_, m) => {
    if (!m.pot) return { file: 'big-end' };
    m.pot = false;
    return { hits: [{ file: 'bell', db: -6 }], paid: true };
  },
};

const SLOT: Record<string, Says> = {
  'run': (_, m) => ({ reels: 'run', hits: m.show ? [] : [{ file: `${m.game}-start` as CornerFile }] }),
  'stop': (d, m) => ({ hits: [{ file: `${m.game}-stop` as CornerFile, pan: side(d, REELS[m.game]!) * 0.24 }], ...(d === REELS[m.game]! - 1 && { reels: 'stand' as const }) }),
  'special': (d, m) => ({ file: `${m.game}-special` as CornerFile, st: note(d) }), // only of a win: the how manieth
  'clap': (_, m) => ({ file: `${m.game}-special` as CornerFile }), // a Wild stands there
  'dark': (_, m) => { m.pot = true; return { hush: true }; },
  'leader': (d) => ({ file: 'leader', st: d === 2 ? 7 : 0 }),
  'whoosh': (_, m) => (m.pot ? { pot: true } : []),
  'slam': (d) => ({ file: 'slam', st: d, pan: side(d, 8) * 0.4 }),
};
const LATE: Record<string, Says> = {
  ...SLOT,
  'clap': () => ({ file: 'clap' }),
  'reel-lands': (d) => ({ file: 'show-reel', st: note(d), db: -5 }),
  'reel': (d) => ({ file: 'show-reel', st: note(d) }),
  // ── The Double Feature ──
  'double-feature': () => ({ file: 'double-in', db: 4 }),
  'curtain': (_, m) => ({ hits: [{ file: 'show-curtain' }], ...(!m.show && { room: [0.25, 6] as const }) }),
  'lamp': (d) => ({ file: 'show-lamp', st: d, pan: side(d, 5) * 0.6 }),
  'poster': (d) => ({ file: 'show-poster', st: -2 * d, pan: d ? 0.3 : -0.3 }),
  'look': () => ({ file: 'slab-press', db: -6 }),
  'pick': () => ({ file: 'show-pick' }),
  'film-western': (_, m) => { m.show = true; return { film: 'western' }; },
  'film-monster': (_, m) => { m.show = true; return { film: 'monster' }; },
  'spurs': () => [{ file: 'spurs' }, { file: 'spurs', after: 0.34, st: 1 }],
  'hat-tip': () => ({ file: 'spurs', st: 2 }),
  'nail': () => ({ file: 'show-stay' }),
  'siren': () => ({ file: 'rust-siren' }),
  'thunder': () => ({ file: 'rust-thunder' }),
  'step': (d) => ({ file: 'show-step', st: 2 - d * 0.6, db: d * 0.45 }), // nearer is lower
  'times': (d) => ({ file: 'note-double', st: note(d - 7) }), // 2 … 10
  'roar': () => ({ file: 'rust-roar' }),
  'grip': () => ({ file: 'rust-grip' }),
  'rust-sigh': () => ({ file: 'rust-sigh' }),
  'show-win': (d) => ({ file: 'win-double', take: d >= 0.25 ? 2 : 1, db: -2 }), // of 20 times the bet
  'show-small': () => ({ file: 'coin-in', db: 3 }),
  'bank': () => ({ file: 'coin-in', st: 2, db: 4, pan: 0.4 }),
  'more': () => [0, 1, 2].map((i) => ({ file: 'double-special', after: 0.14 * i, st: note(i) })),
  'iris': (_, m) => { m.tallies = true; return { film: null, hits: [{ file: 'show-end', db: 3 }] }; },
  'honk': (d) => ({ file: 'show-honk', take: (d % 4) + 1, st: [0, -1, 1, -2, 2][d % 5], pan: side(d, 5) * 0.7 }),
  'tick': (d, m) => (m.tallies ? { file: 'coin-in', st: 8 * d } : m.show ? { file: 'bet-step', st: note(5 * d), db: 6 } : []),
  'paid-back': (_, m) => { m.tallies = false; return []; },
  'final': (d, m) => { m.tallies = false; return EVERY.final(d, m); },
  'sign-back': (_, m) => { m.show = m.tallies = false; return []; },
};

const OF: Record<GameId, Record<string, Says>> = {
  popcorn: SLOT,
  overcharge: SLOT,
  double: LATE,
  drop: {
    'boing': () => ({ file: 'drop-letgo' }),
    // Bounces to the right minus bounces to the left so far: every ball plays its own tune.
    'ping': (d) => ({ file: 'drop-pin', st: note(Math.round(7 * Math.tanh(d / 7))), pan: Math.max(-0.5, Math.min(0.5, d * 0.03)) }),
    'wall': () => ({ file: 'drop-wall' }),
    'land': () => [{ file: 'drop-pocket', st: -4 }, { file: 'coin-in', after: 0.14 }],
    'land-win': () => ({ file: 'drop-pocket' }),
    'jackpot-pocket': () => ({ file: 'drop-outer' }),
  },
  blackjack: {
    'cap': () => ({ file: 'card-caps' }),
    'deal': () => ({ file: 'card-slide' }),
    'card': () => ({ file: 'card-turn' }),
    'flip': () => ({ file: 'card-turn' }),
    'shuffle': () => ({ file: 'card-shuffle' }),
    'stand': () => ({ file: 'card-knock' }),
    'over': () => ({ file: 'card-over' }),
    'back': () => ({ file: 'same-back' }), // even: the bet comes back over the table
  },
  poker: {
    'card': (d) => ({ file: 'poker-card', pan: side(d, 5) * 0.4 }),
    'hold': (d) => ({ file: 'poker-hold', pan: side(d, 5) * 0.4 }),
    'let-go': (d) => ({ file: 'poker-hold', st: -3, db: -3, pan: side(d, 5) * 0.4 }),
    'strip': (d) => ({ file: 'note-poker', st: note(d - 4), db: -2 }), // 0 Jacks or Better … 8 Royal Flush
  },
  mines: {
    'dig': () => ({ file: 'mine-dig' }),
    'found': (d) => ({ file: 'mine-found', st: note(Math.min(d, 12) - 4) }), // up with what it is worth
    'eye': () => ({ file: 'mine-eye' }),
    'boom': () => ({ file: 'mine-bang' }),
    'pop': (d) => ({ file: 'mine-dig', st: 7, db: -1 - Math.min(d, 6) * 0.3 }),
  },
};
// These say nothing, on purpose: nothing rises while one waits, and losing is quiet.
export const SILENT = ['tick', 'roll', 'drumroll', 'nothing', 'hit', 'note', 'hero', 'paid', 'firework', 'rise', 'pop', 'hat', 'rope', 'sign-off'];

export const knows = (game: GameId, name: string): boolean => name in OF[game] || name in EVERY || SILENT.includes(name);

// Changes `m` along with it.
export function momentOf(m: Mood, name: string, d = 0): Moment {
  const says = OF[m.game][name] ?? EVERY[name];
  const is = says ? says(d, m) : [];
  return 'file' in is ? { hits: [is] } : Array.isArray(is) ? { hits: is } : is;
}

// The case battle, wherever one stands (docs/hub.md, "The case battle"). `count`: how high the
// sum stands, above 0 yours, below 0 theirs.
export type BattleCue = 'land' | 'count' | 'sweep' | 'equal';
export const battleHits = (cue: BattleCue, d = 0): Hit[] => (cue === 'count'
  ? [{ file: 'battle-count', take: d > 0 ? 1 : 2, st: note(Math.min(24, Math.abs(d))) - 5, pan: d > 0 ? -0.5 : 0.5 }]
  : [{ file: `battle-${cue}` }]);

// What a machine needs once somebody sits down at it, the most urgent first.
export const setsOf = (game: GameId): CornerSet[] => ['coins', 'all', game, `win-${game}`, ...(REELS[game] ? ['slots', 'pot'] as const : []), ...(game === 'double' ? ['show'] as const : [])];
