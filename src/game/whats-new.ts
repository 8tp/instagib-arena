// What changed, in one place: the "What's new" page in the game, /changelog
// (server/pages/changelog.ts) and the update notes for Wavedash
// (scripts/wavedash-notes.ts) are all made from this list. Newest first.
//
// `tiles` are for looking at: a picture of our own, a name, three to six words.
// An entry without tiles is a patch: one line on the page that opens, no dot.
// The lines under `added`, `fixed` and `changed` are for reading: one thing each,
// only what a player can notice, nothing they had before.

export type NewsPic = { src: string; width: number; height: number; alt: string };
export type NewsTile = { name: string; line: string; pic: NewsPic };
export type NewsEntry = {
  id: string;
  date: string; // the day it went live, YYYY-MM-DD
  title: string;
  headline?: string; // for shops that show one line about it
  summary?: string;
  tiles?: readonly NewsTile[]; // three, or eleven and more: the first one is shown big, the last one fills its row
  also?: string; // under them: the small ones, in one line
  added?: readonly string[];
  fixed?: readonly string[];
  changed?: readonly string[];
};

const full = (src: string, alt: string): NewsPic => ({ src, width: 1280, height: 720, alt });
const card = (src: string, alt: string): NewsPic => ({ src, width: 480, height: 270, alt });
const drawn = (src: string, alt: string): NewsPic => ({ src, width: 640, height: 360, alt });

// The games hall and case battles can be closed (docs/casino.md). A tile's name or a line
// that is about them is marked with hall(), and whatsNew(false) leaves it out.
const HALL = new Set<string>();
const hall = (words: string): string => {
  HALL.add(words);
  return words;
};
const whatsNew = (hallOpen: boolean): readonly NewsEntry[] => hallOpen ? WHATS_NEW : WHATS_NEW.map((v) => ({
  ...v, tiles: v.tiles?.filter((t) => !HALL.has(t.name)), added: v.added?.filter((l) => !HALL.has(l)),
}));

// As a page tells it: the last update with pictures, the patches since, and all before it.
export function newsPage(hallOpen: boolean): { now: NewsEntry; since: readonly NewsEntry[]; before: readonly NewsEntry[] } {
  const all = whatsNew(hallOpen);
  const i = all.findIndex((v) => v.tiles);
  return { now: all[i], since: all.slice(0, i), before: all.slice(i + 1) };
}

export const WHATS_NEW: readonly NewsEntry[] = [
  {
    id: '2.1.3',
    date: '2026-12-25',
    title: 'The reel, clearer',
    fixed: [
      'On a Mac the things on the cards were hard to see while they turned',
      'Opening the next case early: the buttons wait until it has stopped',
    ],
  },
  {
    id: '2.1.2',
    date: '2026-12-25',
    title: 'The reel',
    added: [
      'Cases spin: everything that could be inside turns past your sight, slows down and stops on yours',
      hall('Case battles spin too, a reel around each of the two at the same time'),
      'Open all puts everything you won on one big ring',
    ],
  },
  {
    id: '2.1.1',
    date: '2026-12-25',
    title: 'Free cases',
    added: [
      'Mark everything in your Locker as seen with one button',
      'A play sign on every intro and Parting Shot, and Portrait plays too',
    ],
    fixed: [
      'Free cases you saved up open again after the one of the day',
      'No black screen when the game updates while you have it open',
    ],
  },
  {
    id: '2.1',
    date: '2026-12-25', // set it to the day of the release
    title: 'Parting Shots',
    headline: 'Your kill, all over their screen',
    summary: 'Pick what a player sees when you get them: paint, ducks, a black hole and more.',
    tiles: [
      { name: 'Parting Shots', line: 'Your kill, all over their screen', pic: full('/news/parting-shots.webp', 'A dozen yellow rubber ducks bob across the screen, with a robot behind them') },
      { name: 'Eight in cases', line: 'Paint, frost, a black hole', pic: drawn('/news/parting-cases.webp', 'A street and a robot twisted into a black hole') },
      { name: 'Curtains', line: 'Earn it on the Top Shelf', pic: drawn('/news/parting-curtains.webp', 'A red stage curtain opens on a robot with its arms up') },
    ],
    also: 'You can trade and sell them, see and hear each one in the Locker first, or turn them off in Settings.',
    added: [
      'Parting Shots: what a player sees for a moment when you get them. Nine to find, each with its own sound',
      'Eight of them come in Moves and Vault cases, and you can trade and sell them',
      'Curtains has to be earned: end 25 streaks, then get it on the Top Shelf',
      'Watch and hear every one in the Locker before you wear it',
      "Don't want to see them? Turn Parting Shots off in Settings",
    ],
    fixed: ['The camera goes round whoever got you when they stand behind a corner, not through them'],
  },
  {
    id: '2.0.2',
    date: '2026-12-25',
    title: 'Music in Firefox',
    fixed: ['Changing the song quickly in Firefox no longer leaves the old one playing'],
  },
  {
    id: '2.0.1',
    date: '2026-12-25', // set it to the day of the release
    title: 'Who got you',
    changed: [
      'The camera flies to whoever got you and follows them',
      'Dying is louder, and the edge of the screen goes red',
      'Bots taunt now and then',
    ],
    fixed: [
      'The gun no longer sits sideways after a respawn',
      'A quick press on Play always counts',
    ],
  },
  {
    id: '2.0',
    date: '2026-12-25',
    title: 'The big update',
    headline: 'The Drive-in, King of the Hill and three new maps',
    summary: 'Almost everything you see is new, and there are more free cases for playing.',
    tiles: [
      { name: 'The Drive-in', line: 'Hang out, climb and trade', pic: full('/news/drive-in.webp', 'The gate of a drive-in cinema at dusk, with parked cars, strings of lamps and a big screen') },
      { name: 'King of the Hill', line: 'Hold the spot. It moves.', pic: full('/maps/hill.webp', 'A robot on a roof inside a marked square, with a thin column of light over it') },
      { name: 'Deep End', line: 'The pool fills and drains', pic: card('/maps/deep-end-card.webp', 'A tiled swimming pool with diving boards, seen from above') },
      { name: 'Backrooms', line: 'Doors lead somewhere else', pic: card('/maps/backrooms-card.webp', 'Yellow office rooms without windows, over a flooded floor') },
      { name: 'Overdue', line: 'A library made for duels', pic: card('/maps/overdue-card.webp', 'A library in daylight with two halves of shelves') },
      { name: 'Trading', line: 'Walk up, swap, shake hands', pic: drawn('/news/trading.webp', 'Two robots shaking hands on a street, one in a top hat') },
      { name: 'Your car', line: 'Park it and sell from it', pic: drawn('/news/car.webp', 'A red car with an open trunk that shows a robot, a gun and a glowing ring with price tags') },
      { name: 'Rush hour', line: 'Double coins, every day', pic: card('/news/rush-hour.webp', 'A robot flies to pieces, and beside the coins for it stands 2X') },
      { name: 'Cases', line: 'One free every third match', pic: drawn('/news/cases.webp', 'An open case with a crown and a golden gun coming out of it') },
      { name: hall('Case battles'), line: 'Same cases, winner takes all', pic: drawn('/news/battle.webp', 'Two robots facing each other over two burst cases, each with a hat floating over it') },
      { name: hall('Games hall'), line: 'Seven games, only for coins', pic: drawn('/news/hall.webp', 'An open hall at dusk with a sign that says Games, and rows of machines inside') },
      { name: 'Top Shelf', line: 'Earn it first, then buy it', pic: drawn('/news/top-shelf.webp', 'A yellow robot holding a gun made of stained glass') },
      { name: 'Intros', line: 'An entrance for your best play', pic: drawn('/news/intros.webp', 'A robot in a top hat lands on a street, stones and sparks flying around it') },
      { name: 'Ranked', line: 'Seasons, titles and map bans', pic: full('/maps/ranked.webp', 'Two robots facing each other for a ranked duel') },
      { name: 'Robots', line: 'Four of them. Pick yours', pic: drawn('/news/robots.webp', 'Four different robots side by side on a street') },
      { name: 'Friends', line: 'Join them, or duel them', pic: drawn('/news/friends.webp', 'Two robots waving, one in a cowboy hat, one in a top hat') },
      { name: 'Controllers', line: 'Every menu, every match', pic: drawn('/news/controllers.webp', 'A robot holding up a controller with both hands') },
    ],
    also: 'Also new: a training range with nine drills, twelve songs, new shots, hits and kills, flat colors for every map, and mail from us.',
    added: [
      'The Drive-in, a place to hang out: climb the roofs, race the course, watch the big screen',
      'King of the Hill: be alone on the marked spot for a point a second',
      'Deep End, a map with a pool that fills and drains',
      "Backrooms, two floors with doors that don't lead where you think",
      'Overdue, a library made for duels',
      'Trade face to face at the Drive-in. Nothing changes hands until both of you have confirmed',
      'Park your own car there and sell from it, with three things on show. Six cars, one of them free',
      'Rush hour: every day, matches pay double coins for an hour, for everybody online',
      'Double XP every second weekend',
      'A free case for every third match you finish',
      hall('Case battles: two players open the same cases, and the more valuable haul takes everything'),
      hall("A games hall, only for coins. Coins can't be bought or paid out, and you can switch the hall off"),
      'The Top Shelf in the Market: guns, hats and more that you have to earn before you can buy them',
      'Six intros for your play of the game, to be found in cases',
      'Ranked: search while you play, ban a map, ask for a rematch, earn a title every season',
      'Four robots to play as, and new hats, guns and player cards',
      'A friends list: see who is on, join them or ask for a duel',
      'A new weekly challenge every Monday, with medals and coins',
      'A training range with nine drills and a race against your own best run',
      'Play with a controller: Xbox, PlayStation or Switch, in every menu and match, with gyro aim if you want it',
      'Controller players get a light aim assist, never with gyro or in ranked, and a small sign by their name',
      'Twelve songs of our own, with a player: previous, pause, next, or off',
      'New shots, wall hits and kills. A robot comes apart along the shot, and a headshot looks different',
      'Flat colors for every map, in Video settings',
      'A tune for the winner, and a short one for everybody else',
      'Mail in the menu, for news and gifts from us',
    ],
    fixed: [
      'The game starts faster and stutters less, most of all on slow computers',
      'Quick clicks always fire',
      'If you change networks in a match, your place is kept for 20 seconds',
    ],
    changed: [
      'A match lasts five minutes at most. On a tie the next kill wins, and you see it again',
      'You need five ranked matches to be on the ladder, so some names are missing for now',
      'Cul-de-sac takes the place of Nuketown',
      'Headshots only count on the head',
      'You come back out of sight of the others',
    ],
  },
  {
    id: '1.4',
    date: '2026-10-15',
    title: 'Hello, Wavedash',
    added: ['The arena is on Wavedash too', 'Bots play with you while you wait for others'],
  },
  {
    id: '1.3',
    date: '2026-10-02',
    title: 'Every map rebuilt',
    added: ['All maps built again, and bigger', 'Training courses to run against the clock', 'Bots that move and aim more like players', 'Dyes for your robot'],
  },
  {
    id: '1.2',
    date: '2026-09-29',
    title: 'Cases and the market',
    added: ['Faster movement, closer to the old arena shooters', 'Cases, with a free one every day', 'A market and trades between players', 'Codes that hold a gift', 'A new killcam that shows who got you'],
  },
  {
    id: '1.1',
    date: '2026-06-07',
    title: 'Ranked and the weekly run',
    added: ['Ranked duels with a ladder', 'Watch matches while they are played', 'A weekly run, with replays of the best', 'Voices for the announcer'],
  },
  {
    id: '1.0',
    date: '2026-05-29',
    title: 'The first shot',
    added: ['Duels, team matches and bots', 'A leaderboard for everybody', 'The Locker, with hats and colors to earn'],
  },
];
