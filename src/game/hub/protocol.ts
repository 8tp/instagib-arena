// The Plaza: what the server and the browser say to each other. docs/hub.md explains it.
// The name of the place is HUB_NAME and stands nowhere else.
import type { AimKind } from '../aim-kind';
import type { CaseId, ItemInstanceWire, Loadout, Look, Quality, Tier } from '../items/types';
import type { CardPayload, Vec3 } from '../types';

export const HUB_NAME = 'Drive-in'; // one is "at the" Drive-in, not in it. The code calls it the Plaza
export const HUB_MODE = 'hub'; // `mode` of its 'joined'
export const HUB_MAP = 'plaza'; // `mapId`

export const HUB = {
  people: 32, // then a second one opens
  up: 16, // positions a second, from the browser. On the course: every tick (64)
  down: 16, // frames a second, while anybody moves
  restMs: 1_000, // nobody moves: one frame in this time
  asleepMs: 10 * 60_000, // nothing pressed for this long: back to the menu
  stalls: 12,
} as const;

export const HUB_ASK = {
  reach: 3, // m, for the browser. The server allows a little more for the way there
  slack: 1.5,
  lifeMs: 20_000,
  againMs: 30_000, // the same person, asked again
  noMs: 5 * 60_000, // after a No
  open: 3, // of one's own, at a time
} as const;

export const HUB_TRADE = {
  waitMs: 3_000, // after any change, before Ready
  lookMs: 1_000, // the last page is up this long before Confirm counts
  holdMs: 1_000, // how long Confirm is held (the browser's part)
  asleepMs: 2 * 60_000, // one of the two does nothing for this long: it ends
  muchMore: 3, // times the worth of what one gets: a warning
  muchMoreMin: 100, // and at least this many coins apart
  shadows: 8,
} as const;

// The corner with the machines (docs/hub.md; the games themselves: docs/casino.md).
export const HUB_CORNER = {
  reach: 2.5, // m from the seat, for the browser. The server allows a little more
  slack: 1.5,
  everyMs: 250, // what happened there goes out together, this often at most
  darkMs: 3_000, // after a round the light stays on this long: with quick rounds it never flickers
  potsMs: 2_000, // the jackpots, this often at most
  lastRows: 5, // on the board at the gate
  lastFrom: 1_000, // ⛁: smaller ones are not on it, a jackpot always is. The book keeps them from here on (casino-book.ts)
} as const;

// The case battle (docs/hub.md). Every battle costs both the same and opens the same cases.
export const HUB_BATTLE = {
  rounds: [1, 3, 5],
  aDay: 10, // battles, for each of the two
  waitMs: 2_000, // after any change of the terms, before Agree counts
  holdMs: 1_000, // how long Agree is held (the browser's part)
  asleepMs: 2 * 60_000, // one of the two does nothing on the terms page: it ends
  // The show, on the server's clock, the same for everybody who watches:
  firstMs: 4_500, // from `startAt` until the first round is known
  roundMs: 4_500, // from there to the next one. Its reels begin BEAT.spins before that
  lastMs: 4_000, // from the last one to `endAt`
} as const;
export type HubBattleRounds = (typeof HUB_BATTLE.rounds)[number];

// Cars as booths (docs/hub.md): on the twelve spots of `HubPlaces.stalls`.
export const HUB_CARS = {
  show: 3, // things on a car, whichever car it is
  reach: 3, // m from the spot: to park, to look, to ask there. For the browser
  slack: 1.5, // the server allows this much more
  inMs: 2_500, // it rolls in, from `at` on
  offMs: 2_500, // and off. Until then the spot is not free
  againMs: 5_000, // between two times of parking
} as const;

export const HUB_PHRASES = [
  { id: 'deal', text: 'Deal?' },
  { id: 'add', text: 'Add a little' },
  { id: 'no', text: 'No thanks' },
  { id: 'wait', text: 'One moment' },
  { id: 'thanks', text: 'Thank you!' },
] as const;
export type HubPhrase = (typeof HUB_PHRASES)[number]['id'];

export const HUB_REQUESTS = ['everyone', 'friends', 'nobody'] as const;
export type HubRequests = (typeof HUB_REQUESTS)[number]; // "Trade requests"

// ── Being there ─────────────────────────────────────────────────────────────
export type HubGate = { ok: true } | { ok: false; reason: 'guest' | 'level' | 'matches' | 'age'; need?: number };
// In 'joined', beside what a match says there.
export type HubJoined = {
  up: number; // positions a second it wants
  down: number; // frames a second it sends
  people: number; // how many fit
  requests: HubRequests; // your own setting
  gate: HubGate; // may you trade, and if not, why
  stalls: number; // of the pedestals, how many you have looked at so far
  secrets: string[]; // found so far
  best: number; // your best time on the course, ms. 0 = none
};
// What a match's profile holds (hat, looks, name colour …), and:
export type HubPerson = {
  id: string; // of the connection, as everywhere in a match
  seat: number;
  name: string;
  looks?: Loadout;
  admin?: boolean;
  verified?: boolean;
  aim?: AimKind;
  guest?: true;
  trades?: true; // past the gate, and takes requests from somebody
  noBattles?: true; // there are none where they play (server/where-open.ts): don't offer to ask them
  busy?: true; // has a trade or a battle open, or sits at a machine
};
export type HubMeta = { type: 'hub-meta'; players: HubPerson[] }; // only those who are new or changed
export type HubRequestsSet = { type: 'hub-requests'; from: HubRequests }; // your setting, as it is now
export type HubOut = { type: 'hub-out'; why: 'asleep' | 'elsewhere' | 'closed' }; // the server took you out

// ── The place ───────────────────────────────────────────────────────────────
export type HubStatue = {
  who: 'weekly' | 'ranked' | 'kills';
  name: string;
  looks: Loadout;
  admin: boolean;
  verified: boolean;
  value: number; // targets hit, rating, kills
  week?: number; // of the challenge
};
// Something on sale in the Market. Another price is another listing, with another id.
export type HubForSale = {
  id: number; // of the listing: POST /api/market/buy { id }
  item: ItemInstanceWire;
  tier: Tier;
  price: number;
  usual: number | null; // what it goes for
};
// On a spot where nobody has parked.
export type HubStall = HubForSale & {
  place: number; // the spot, counted from 0
  seller: string;
};
export type HubRoom = { id: string; mode: string; mapId: string; players: string[]; more: number; bots: number; seats: number; ranked: boolean; join: boolean };
export type HubStatues = { type: 'hub-statues'; statues: HubStatue[] };
export type HubStalls = { type: 'hub-stalls'; stalls: HubStall[] }; // all of them, every time. Parked spots are not among them
export type HubBoard = { type: 'hub-board'; online: number; here: number; searching: number; rooms: HubRoom[] };
export type HubTimes = { type: 'hub-times'; times: { name: string; ms: number }[] }; // today's best, at most ten
export type HubRun = { type: 'hub-run' } & (
  | { state: 'start'; at: number } // server clock
  | { state: 'gate'; n: number; of: number; ms: number }
  | { state: 'done'; ms: number; best: boolean; medal: 0 | 1 | 2 | 3; place: number } // place today, 0 = not among them
  | { state: 'off' } // left out a gate, fell, too slow
);
export type HubFound = { type: 'hub-found'; what: 'stall' | 'secret'; id: string; n: number; of: number };

// ── Cars as booths ──────────────────────────────────────────────────────────
export type HubCar = {
  place: number; // the spot
  who: string; // the owner, a HubPerson: the name, its font, the emblem, the color and the beam are there
  car: string; // hub/cars.ts
  show: HubForSale[]; // at most three, in the owner's order
  sale: number; // how many things they have on sale, these included
  at: number; // server clock: when it was parked
};
// All of them on arriving; after that only the ones that are new or changed, whole.
export type HubCars = { type: 'hub-cars'; cars: HubCar[]; gone?: number[] }; // gone: spots they drive off from
export type HubParkNo = { type: 'hub-park-no'; place: number; why: 'gate' | 'taken' | 'far' | 'fast' };
// Everything on sale at a car, the ones on show first. To whoever looks, again after every change.
export type HubCarList = { type: 'hub-car-list'; place: number; who: string; things: HubForSale[] };
// Bought just now, wherever: comes before the `hub-cars` or `hub-stalls` without it.
export type HubSold = {
  type: 'hub-sold';
  place: number;
  thing: HubForSale;
  to?: string; // the buyer, if they are here too: it flies to them
  got?: number; // only to whoever sold it: coins, after the Market's fee
};

// ── The corner with the machines ────────────────────────────────────────────
export type HubSeatNow = { seat: number; who: string | null; on?: true }; // on: a round is being played, its light is on
export type HubShown = 'win' | 'good' | 'big' | 'jackpot'; // the steps of a win, each clearly more than the one before
export type HubWin = { seat: number; who: string; name: string; what: HubShown; coins?: number }; // coins: only of a big one and a jackpot
export type HubLast = { name: string; game: string; coins: number; jackpot?: true }; // `game`: HubSeat.game
// On arriving all of it; after that only what is new. Never what somebody lost.
export type HubCorner = {
  type: 'hub-corner';
  open?: boolean; // false: the shutter is down, and nobody sits there; and no case battles. It can be so for you alone, by the page you play on
  seats?: HubSeatNow[];
  wins?: HubWin[];
  pots?: Record<string, number>; // by HubSeat.game
  last?: HubLast[]; // the last large wins in all lots, the newest first. Always all of them
};
export type HubSitNo = { type: 'hub-sit-no'; seat: number; why: 'closed' | 'gate' | 'taken' | 'far' | 'busy' };

// ── Asking ──────────────────────────────────────────────────────────────────
export type HubAskKind = 'trade' | 'battle';
export type HubAskNo =
  | HubGateNo // you
  | 'daily_battles' | 'closed' // a battle: you have had yours today; there are none now
  | 'their_gate' // they may not trade yet, or are a guest
  | 'far' | 'gone' | 'busy' | 'you_busy' | 'again' | 'too_many'
  | 'refuses'; // their setting, or a block. Never says which
export type HubGateNo = 'gate_guest' | 'gate_level' | 'gate_matches' | 'gate_age' | 'daily_trades';
// `kind` is only there for a battle. Without it: a trade. `place`: they stand at your car.
export type HubAsk = { type: 'hub-ask'; id: number; kind?: 'battle'; place?: number; from: { id: string; name: string; friend: boolean; card: CardPayload | null }; until: number };
export type HubAsked = { type: 'hub-asked'; id: number; kind?: 'battle'; to: string; name: string; until: number };
export type HubAskEnd = { type: 'hub-ask-end'; id: number; why: 'yes' | 'no' | 'late' | 'back' | 'gone' };
export type HubAskRefused = { type: 'hub-ask-no'; kind?: 'battle'; to: string; why: HubAskNo; need?: number; until?: number };

// ── The trade ───────────────────────────────────────────────────────────────
export type HubSide = {
  items: ItemInstanceWire[];
  coins: number;
  fresh: string[]; // uids that came with the last change
  coinsWere?: number; // the last change was to the coins: what stood there
  coinsTop?: number; // more has stood there in this trade: the most of it. Stays, like `taken`, until as much is there again
  taken: ItemInstanceWire[]; // was offered in this trade and isn't any more. The most precious ones
  wished: string[]; // what the OTHER one would like of theirs
  ready: boolean;
  confirmed: boolean;
};
export type HubWarning =
  | { kind: 'nothing' } // you get nothing
  | { kind: 'much_more'; give: number; get: number } // about what the two sides are worth, in coins
  | { kind: 'coins_down'; was: number; now: number } // you get fewer coins than once stood there
  | { kind: 'swapped'; uid: string; was: string; quality: Quality[]; wasQuality: Quality[] }; // the same thing, but a lesser one than they had in here before
// The whole trade as one of the two sees it, after every change. Nothing to add up.
export type HubTradeState = {
  type: 'hub-trade';
  id: number;
  no: number; // of the offer. Ready and Confirm have to name it
  with: { id: string; name: string; admin: boolean; verified: boolean; friend: boolean; card: CardPayload | null };
  you: HubSide;
  they: HubSide;
  readyFrom: number; // server clock: Ready counts from then on
  locked: boolean; // both Ready: the last page
  confirmFrom: number; // server clock, once locked
  purse: number; // your coins
  coinsMax: number; // the coins both halves together may hold today (what is left of the allowance, for the one who has less; things that come in count too, with Ready)
  warn: HubWarning[]; // about what YOU give and get
};
export type HubTradeNo = {
  type: 'hub-trade-no';
  id: number;
  what: 'offer' | 'ready' | 'confirm' | 'swap';
  why:
    | 'old' | 'early' | 'locked' | 'empty' | 'bad_request' | 'too_many_items' | 'too_fast'
    | 'item_unavailable' | 'item_bound' | 'insufficient' | 'daily_credits' | 'daily_trades'
    | 'gate_guest' | 'gate_level' | 'gate_matches' | 'gate_age' | 'blocked' | 'failed';
  whose?: 'you' | 'they';
  uid?: string;
  need?: number;
};
export type HubTradeEnd = {
  type: 'hub-trade-end';
  id: number;
  why: 'done' | 'closed' | 'left' | 'match' | 'asleep' | 'blocked' | 'staff' | 'elsewhere' | 'restart';
  by: 'you' | 'they' | 'server';
  // Only with 'done':
  trade?: number; // its number on the Trades page
  gave?: { items: ItemInstanceWire[]; coins: number };
  got?: { items: ItemInstanceWire[]; coins: number };
  coins?: number; // your purse now
};
export type HubSaid = { type: 'hub-trade-say'; id: number; from: 'you' | 'they'; phrase: HubPhrase };

// ── The case battle ─────────────────────────────────────────────────────────
export type HubBattleWhy =
  | 'insufficient' | 'daily_battles' | 'daily_coins' // coins, battles today, the corner's daily limit
  | 'daily_trades' | 'daily_credits' // a battle counts as a trade
  | 'gate_guest' | 'gate_level' | 'gate_matches' | 'gate_age' | 'blocked' | 'closed';
// The terms page as one of the two sees it, after every change.
export type HubBattleTerms = {
  type: 'hub-battle';
  id: number;
  no: number; // of these terms. Agree has to name it
  with: HubTradeState['with'];
  caseId: CaseId;
  rounds: HubBattleRounds;
  cost: number; // what each of the two pays, all rounds together
  by: 'you' | 'they' | null; // who changed them last
  agreeFrom: number; // server clock: Agree counts from then on
  you: boolean; // agreed
  they: boolean;
  purse: number; // your coins
  left: number; // battles the two can have today
  stopped?: { why: HubBattleWhy; whose: 'you' | 'they'; need?: number }; // with these terms it can't begin
  first: boolean; // you asked: yours is the first case of each round, and your number stands first in the draw
  hash: string; // SHA-256 of the server's number for this battle, fixed before either of you sends yours
};
export type HubBattleNo = {
  type: 'hub-battle-no';
  id: number;
  what: 'terms' | 'agree';
  why: HubBattleWhy | 'old' | 'early' | 'bad_request' | 'too_fast' | 'failed';
  whose?: 'you' | 'they';
  need?: number;
};
// The terms page closes without a battle.
export type HubBattleEnd = { type: 'hub-battle-end'; id: number; why: Exclude<HubTradeEnd['why'], 'done'> | 'off'; by: 'you' | 'they' | 'server' };

export type HubDrop = { item: ItemInstanceWire; tier: Tier; value: number }; // value: what Salvage pays for it
// Everything about it, at once: it is over before the first case opens. What follows is the show.
export type HubBattleShow = {
  type: 'hub-battle-show';
  id: number;
  battle: number; // its number in the log
  caseId: CaseId;
  rounds: { you: HubDrop; they: HubDrop }[];
  sum: { you: number; they: number };
  won: 'you' | 'they' | 'both'; // both: the same value, everybody keeps their own
  startAt: number; // server clock
  endAt: number; // then the things are in the Locker; or when the winner skips
  coins: number; // your purse now
  // To work it out again: rounds from HMAC-SHA256(secret, `${yours}:${n}:${block}`), as in docs/casino.md.
  fair: { hash: string; secret: string; yours: string; n: number };
};
// The things are in the Locker now.
export type HubBattleDone = { type: 'hub-battle-done'; id: number; got: string[] }; // uids that are yours

// For everybody else there. A drop as it is drawn: whose it is and its uid are not said.
export type HubSeenDrop = { look: Look; quality: Quality[]; tier: Tier; value: number };
export type HubBattleSeen = {
  id: number; // of the battle
  a: { id: string; name: string }; // id of the connection; they may have left since
  b: { id: string; name: string };
  at: Vec3; // the middle between the two, on the floor, and which way a looks at b
  yaw: number;
  caseId: CaseId;
  rounds: HubBattleRounds;
  startAt: number;
  drops: { a: HubSeenDrop; b: HubSeenDrop }[]; // the rounds whose reels have begun to turn so far, never more
  won?: 'a' | 'b' | 'both'; // when the last one is known
};
// All that are going on, on arriving; after that each one again when a round begins to turn or it is over.
export type HubBattles = { type: 'hub-battles'; battles: HubBattleSeen[]; gone?: number[] };

export type HubServerMessage =
  | HubMeta | HubRequestsSet | HubOut | HubStatues | HubStalls | HubBoard | HubTimes | HubRun | HubFound
  | HubCars | HubParkNo | HubCarList | HubSold
  | HubCorner | HubSitNo
  | HubAsk | HubAsked | HubAskEnd | HubAskRefused
  | HubTradeState | HubTradeNo | HubTradeEnd | HubSaid
  | HubBattleTerms | HubBattleNo | HubBattleEnd | HubBattleShow | HubBattleDone | HubBattles;

// ── From the browser ────────────────────────────────────────────────────────
export type HubClientMessage =
  | { type: 'hub-enter'; name?: string; with?: string } // with: a friend's name, to land where they are
  | { type: 'hub-requests'; from: HubRequests }
  | { type: 'hub-awake' } // mouse, keys or pad used while standing still, sitting or carried by the floor. At most every 20 s
  | { type: 'hub-sit'; seat: number } // at a machine
  | { type: 'hub-stand' }
  | { type: 'hub-park'; place: number; show?: string[] } // show: uids of your own, as in 'hub-show'
  | { type: 'hub-unpark' }
  | { type: 'hub-show'; show: string[] } // which things stand on your car, by uid, in this order
  | { type: 'hub-car-look'; place: number | null } // the window at somebody's car, or your own; null: closed
  | { type: 'hub-ask'; to: string; kind?: 'battle'; place?: number } // place: a trade, asked at their car
  | { type: 'hub-ask-back'; id: number } // taken back
  | { type: 'hub-answer'; id: number; yes: boolean }
  | { type: 'hub-offer'; id: number; items: string[]; coins: number } // the whole of your half, every time
  | { type: 'hub-ready'; id: number; no: number; on: boolean }
  | { type: 'hub-confirm'; id: number; no: number }
  | { type: 'hub-wish'; id: number; uid: string; on: boolean }
  | { type: 'hub-say'; id: number; phrase: HubPhrase }
  | { type: 'hub-close'; id: number }
  | { type: 'hub-battle-terms'; id: number; caseId: CaseId; rounds: HubBattleRounds } // by either of the two
  | { type: 'hub-battle-agree'; id: number; no: number; mine: string } // mine: your own random number, 16 to 64 of 0-9a-f
  | { type: 'hub-battle-back'; id: number } // Agree taken back
  | { type: 'hub-battle-close'; id: number } // away from the terms page
  | { type: 'hub-battle-skip'; id: number }; // the winner has seen enough
