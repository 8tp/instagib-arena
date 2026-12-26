// Mail from us: what a letter can hold, and what the server says about it over the
// socket. Shared by the server, the Mail page and /admin. The text is only ever
// text: no HTML, no links. Pictures and buttons come from these lists.

export const LETTER_LIMITS = { title: 60, text: 600, days: 365, now: 80, nowMinutes: 10 } as const;

export const LETTER_PICS = {
  robots: ['Robots', '/news/robots.webp'],
  friends: ['Friends', '/news/friends.webp'],
  cases: ['Cases', '/news/cases.webp'],
  hill: ['King of the Hill', '/maps/hill.webp'],
  ranked: ['Ranked', '/maps/ranked.webp'],
  training: ['Training', '/maps/training.webp'],
  'deep-end': ['Deep End', '/maps/deep-end-card.webp'],
  backrooms: ['Backrooms', '/maps/backrooms-card.webp'],
  overdue: ['Overdue', '/maps/overdue-card.webp'],
  coins: ['Coin', '/ui/coin.svg'],
  chef: ['Dancer', '/ui/chef.webp'],
} as const satisfies Record<string, readonly [name: string, src: string]>;
export type LetterPic = keyof typeof LETTER_PICS;

// The one button a letter can have: where in the game it leads.
export const LETTER_GO = { play: 'Play', ranked: 'Ranked', weekly: 'Weekly challenge', locker: 'Locker', news: 'What’s new' } as const;
export type LetterGo = keyof typeof LETTER_GO;

export const isPic = (v: unknown): v is LetterPic => typeof v === 'string' && Object.hasOwn(LETTER_PICS, v);
export const isGo = (v: unknown): v is LetterGo => typeof v === 'string' && Object.hasOwn(LETTER_GO, v);

// How much mail waits (to read, or to collect), and the newest nobody has read.
export type MailCount = { waiting: number; newest: number };
export type MailNews = { type: 'mail' } & MailCount;
// One line for everybody who is here right now. `left`: how long it stays, in ms.
export type NowNews = { type: 'now'; text: string; left: number };

// What /admin sees of a letter that was sent.
export type LetterTo = 'all' | 'active' | 'one';
export type SentLetter = {
  id: number;
  title: string;
  to: LetterTo;
  days: number; // active in the last … days
  player: string; // the one it went to
  by: string;
  sentAt: number;
  expiresAt: number; // 0 = never
  stoppedAt: number; // 0 = still going out
  gives: boolean;
  delivered: number;
  read: number;
  collected: number;
};
