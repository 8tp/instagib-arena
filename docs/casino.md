# The games hall

Seven games for coins in the Drive-in. Coins are earned by playing, never bought and never paid out; nothing here
touches real money. Sitting down, lights, wins and jackpots as the others see them: `docs/hub.md`, "The corner".

| What | Where |
|---|---|
| Every number: bets, the largest win, the day's limit, the jackpots | `CASINO` in `src/game/economy-numbers.ts` |
| Rules, pay tables, reels: server and browser use the same | `src/game/casino/`: `rules.ts` first |
| Messages and REST | `src/game/casino/protocol.ts` |
| Chances and returns for the "i" pages | `src/game/casino/odds.ts` |
| Playing a past round again in the browser | `src/game/casino/check.ts` |
| The server | `server/casino-floor.ts` (messages, who may play), `server/casino-table.ts` (plays and writes), `server/casino.ts` (the house), `server/casino-book.ts` |
| The table's own thread | `server/casino-thread.ts` (the game's side), `server/casino-worker.ts` |
| Where it is open | `CASINO`, `server/where-open.ts` (below, "Off") |
| The browser's end of the messages, for a machine's window: `casinoTable` | `src/game/casino/table.ts` |
| Calculated / simulated / its cost | `scripts/casino-returns.mts` (40 s) / `scripts/casino-sim.mts` / `scripts/casino-load.mts` |
| The database's log on a thread of its own, so that bets make nobody wait | `server/wal-keeper.ts`, `server/wal-worker.ts` |

## The games

`HubSeat.game` on the map, the keys of `pots` and `game` in every message are the names in the first column.

| `game` | Shown as | Bets | Gives back |
|---|---|---|---|
| `popcorn` | Popcorn | 5 10 25 50 | 95.1 % |
| `double` | The Late Show | 5 10 25 50 | 95.0 % |
| `overcharge` | Overcharge | 5 10 25 | 95.0 % |
| `poker` | Jukebox Poker (video poker) | 5 10 25 50 | 98.3 % played well |
| `mines` | The Minefield | 5 to 250 | 98 % |
| `blackjack` | Blackjack | 5 to 250 | 99.4 % played well |
| `drop` | Drop | 5 to 250; middle 16 rows to 100, high 12 rows to 50, high 16 rows to 10 | 98.0 % |

**The largest bet** follows from one rule: no round pays more than 10,000 (`mostWon`), a jackpot apart. `betsFor(game, choice)`
gives the list to show; nothing is ever cut off afterwards. The three slot machines also have a largest bet of their own
(`pots.*.most`), so that a jackpot is always worth several bets.
**A day** (UTC): at most 2,000 lost, bets minus wins. Whoever has won today may lose that too. `left` in every answer. A round belongs to the day it began, with all that is staked and won in it.
**Fractions:** pays are hundredths. Half coins are not rounded away: they are kept (`change`) and paid out as soon as they
make a whole one, so a bet of 5 gets exactly what a bet of 50 gets.

### Slots

Every stop of a reel is equally likely, and what is above and below the line is the reel as it is. Lines count from the
left. Pays are times the whole bet, however many lines there are; the second number is how rare it is on one line.

**Popcorn**, the calm one: 3 reels of 22, 5 lines. Something comes in 57 % of spins, more than the bet in 24 %. Most: 50.5 times.

| Letter | T | R | B | S | C | K |
|---|---|---|---|---|---|---|
| Three | 50 (1 in 10,648) | 25 (1,331) | 8 (394) | 4 (133) | 2.5 (85) | 1.5 (36) |
| Two | | | | | | 0.5 (14) |

**The Late Show** (`double`), the big one with a show: 5 reels of 28, 10 lines. Something in 31 % of rolls, more than the bet in 15 %. One roll brings at most 150 times, a round 200 times.
`W` (the clapperboard) stands for any picture but the film reel `F`.

| Letter | S Sheriff | V Viking | M Wizard | D Sleuth | P Popcorn | C Soda | G 3D glasses | T Ticket |
|---|---|---|---|---|---|---|---|---|
| Five | 100 (1 in 318,711) | 50 (44,819) | 30 (29,879) | 20 (29,879) | 10 (4,980) | 8 (4,980) | 5 (2,744) | 4 (2,342) |
| Four | 20 (24,516) | 12 (3,448) | 8 (3,585) | 5 (3,585) | 2.5 (830) | 2 (830) | 1.5 (457) | 1.5 (509) |
| Three | 5 (2,732) | 3 (534) | 2.5 (534) | 2 (534) | 1 (194) | 0.8 (194) | 0.5 (131) | 0.5 (139) |

**The show.** Three `F` anywhere: one roll in 96. 8 free rolls for three, 12 for four (one roll in 1,700), 20 for five (one in 70,825). Before them the player picks the film; each has reels of its own:

- **The Western:** every Wild that lands stays where it is until the end.
- **The Monster Movie:** the first roll counts once; after every roll that won, the next ones count one more, up to 10 times.

Three more `F` in one roll: 5 more rolls, at most 30 in all. When the round has brought 200 times the bet, the show ends there: sold out. The roll that opened it counts with it, so a bet of 50 brings 10,000 at most.
The show is worth 28.1 of the 95 %, whichever film it is.

| A show of 8 rolls, times the bet | On average | One in ten less than | Half less than | One in ten more than | One in a hundred more than | Nothing | Sold out |
|---|---|---|---|---|---|---|---|
| The Western | 24.9 | 2 | 13.5 | 61 | 173 | 3.1 % | 1 in 159 |
| The Monster Movie | 25.5 | 3 | 16.4 | 57 | 159 | 1.0 % | 1 in 171 |

The rolls outside a show are calculated, every window there is. Shows are played: 2 million of each, and what they give back is right to 0.02 % of the bet (Western 28.08, Monster Movie 28.12). With 12 rolls the
Western is worth more (59 to 50), with 8 the Monster Movie (25.5 to 24.9); all in all it is the same, and nobody has to work anything out.

**Overcharge**, the wild one: 3 reels of 32, one line. Something in 12 %, and then always at least double. Most: 400 times.
`Z` stands for any letter, and each one on the line doubles.

| Letter | Z | W | H | M | G | A |
|---|---|---|---|---|---|---|
| Three | 400 (1 in 4,096) | 35 (4,096) | 14 (1,214) | 6 (152) | 3 (64) | 2 (25) |
| with one `Z` | | 70 (1,365) | 28 (607) | 12 (152) | 6 (85) | 4 (45) |
| with two `Z` | | 140 (1,365) | 56 (910) | 24 (455) | 12 (341) | 8 (248) |

The letters are places for pictures; the look decides what they are.

**Jackpots.** One per kind of machine, from both cabinets and every Plaza. 2 % of each bet goes in, and the house puts in the base.
Drawn beside the reels, not on them: there is nothing to be "nearly" there. Every coin bet has the same chance, so a small bet is worth the same.

| | Base | A coin's chance | A bet of 25 | When it falls: half over | a tenth over |
|---|---|---|---|---|---|
| Popcorn | 300 | 1 in 12,500 | 1 in 500 | 473 | 876 |
| The Late Show | 600 | 1 in 24,000 | 1 in 960 | 933 | 1,705 |
| Overcharge | 1,250 | 1 in 50,000 | 1 in 2,000 | 1,943 | 3,553 |

| Gives back | Reels | 2 % of the bets | The base | All |
|---|---|---|---|---|
| Popcorn | 90.70 % | 2.00 % | 2.40 % | 95.10 % |
| The Late Show | 90.49 % | 2.00 % | 2.50 % | 94.99 % |
| Overcharge | 90.50 % | 2.00 % | 2.50 % | 95.00 % |

### Drop

8, 12 or 16 rows; at each pin left or right with the same chance. Several balls at once: each is a bet of its own.
From the outermost pocket to the middle one, times the bet (the other half is the same):

| Risk | Rows | Pockets | Gives back | Outermost, either side |
|---|---|---|---|---|
| low | 8 | 5 2.1 1.2 1 0.4 | 97.97 % | 1 in 128 |
| low | 12 | 8 2.5 1.8 1.3 1 1 0.6 | 98.00 % | 1 in 2,048 |
| low | 16 | 14 7 2.5 1.7 1.2 1.2 1 1 0.6 | 98.00 % | 1 in 32,768 |
| middle | 8 | 12 3.5 1.4 0.7 0.2 | 97.97 % | |
| middle | 12 | 30 10 4 1.9 1.2 0.5 0.4 | 97.99 % | |
| middle | 16 | 100 38 10 5 2.5 1.5 1 0.5 0.4 | 98.00 % | |
| high | 8 | 28 5 1.4 0.2 0.2 | 97.97 % | |
| high | 12 | 160 23 8 1.8 0.8 0.2 0.2 | 97.99 % | |
| high | 16 | 1000 130 27 9 4 1.9 0.2 0.2 0.2 | 98.01 % | |

### The Minefield

25 tiles (0 to 24, row by row), 1 to 24 mines. After each open tile the round is worth 98 % of what would be even
(`minePays`), to the hundredth below: 97.3 to 98 % whenever one stops. Take it any time after the first tile.
The round ends by itself, paid in full, when every free tile is open or when one more could be worth over 10,000;
`mineLadder(mines, bet, 10_000)` is the whole ladder, to be shown before betting (3 mines: 21 tiles at a bet of 5, 16 at 250).

### Jukebox Poker

One pack of 52. Five cards, keep any, the others are replaced once.
Royal flush 200, straight flush 50, four of a kind 25, full house 9, flush 6, straight 4, three of a kind 3, two pairs 2,
jacks or better 1. Played the best way 98.28 % (every hand, every one of its 32 draws calculated).

### Blackjack

Against the house, everybody their own hand. Every card comes from a full pack, so counting is of no use and no card before changes the next one.
Hit, stand, double on any two cards, split two of the same rank once (aces get one card each). 21 stands by itself. The house stands on
every 17 and looks at its hidden card first when it shows an ace or a ten. Blackjack 2.5 times the bet, a win 2, even 1. No insurance.
Played the best way 99.43 %.

That is over time. A pot that has not fallen for long makes its machine worth more than the bet for as long as it is there: from 1,160 at Popcorn, 2,280 at The Late Show and 4,750 at Overcharge.
Three in a hundred pots get that far. What a pot holds was bet there before, so the house loses nothing by it, and the largest bet still wins it only once in 250 (Popcorn), 480 or 2,000 rounds.

## What it does to coins

Somebody who plays earns 500 to 800 coins an hour among people (`docs/economy.md`). All below from `scripts/casino-sim.mts`.

**Nobody earns here on average: the house keeps a part of every bet, in every game**

| | The house keeps, calculated | Played: rounds of 25 | The house kept (± two standard errors) |
|---|---|---|---|
| Popcorn | 4.9 % | 1,004,000 | 4.9 % ± 0.5 |
| The Late Show | 5.0 % | 201,000 | 3.6 % ± 2.2 |
| Overcharge | 5.0 % | 1,766,000 | 5.8 % ± 1.3 |
| Video poker | 1.7 % with the best play there is | 350,000, played simply | 3.3 % ± 0.7 |
| The Minefield | 2.0 to 2.7 % | 104,000 with 3 mines, 3 tiles | 2.1 % ± 0.4 |
| Blackjack | 0.6 % with the best play there is | 194,000 | 0.6 % ± 0.5 |
| Drop | 2.0 % | 600,000 low, 12 rows; 390,000 high, 16 rows | 1.9 % ± 0.1; 3.2 % ± 1.9 |

The slots with an average jackpot. One exception: while a jackpot stands higher than 1,160 (Popcorn), 2,280 (The Late Show) or 4,750 (Overcharge), the next bet on that machine is worth more than it costs. That
is so for 3 pots in 100. Over all bets the machine still keeps its 5 %, because the coins in the pot are the players' own.

**A day's coins: 600 on the table, bets of 25 (Drop high: 10), at most 300 rounds**

| | Bet in all | Kept on average | Half have less than | Nothing left | Doubled | Luckiest of 100 |
|---|---|---|---|---|---|---|
| Popcorn | 4,364 | 384 | 13 | 68 % | 13 % | 2,940 |
| The Late Show | 3,035 | 488 | 15 | 82 % | 12 % | 7,172 |
| Overcharge | 2,340 | 576 | 0 | 87 % | 10 % | 10,816 |
| Jukebox Poker, played simply | 5,282 | 418 | 0 | 58 % | 14 % | 2,600 |
| The Minefield, 3 mines, 3 tiles | 7,237 | 440 | 437 | 13 % | 0.5 % | 1,130 |
| Blackjack | 7,585 | 568 | 550 | 25 % | 9 % | 1,700 |
| Drop, low, 12 rows | 7,500 | 449 | 443 | 0 % | 0 % | 783 |
| Drop, high, 16 rows | 2,716 | 522 | 277 | 34 % | 13 % | 2,810 |

**An hour of small bets: 600 coins, bets of 5, one after the other**

| | Rounds | Kept on average | Nothing left | Doubled | Luckiest of 100 |
|---|---|---|---|---|---|
| Popcorn | 1,014 | 368 | 41 % | 5 % | 1,681 |
| The Late Show | 643 | 446 | 60 % | 15 % | 3,205 |
| Overcharge | 593 | 418 | 79 % | 13 % | 6,074 |
| Jukebox Poker, played simply | 450 | 542 | 0 % | 1 % | 1,195 |
| The Minefield, 3 mines, 3 tiles | 450 | 550 | 0 % | 0 % | 715 |
| Blackjack | 360 | 590 | 0 % | 0 % | 820 |
| Drop, low, 12 rows | 1,800 | 419 | 0 % | 0 % | 574 |

**Everything on it: 5,000 coins, the largest bet.** It ends at the day's limit for most: half go home with 3,000 to 4,350. The luckiest
of 100 has 16,000 at blackjack and 17,000 at Overcharge and The Late Show, of 1,000 about 25,000: four Relics' worth.

**The corner in a day** (20 minutes each at two games, up to 500 coins at stake, mostly small bets):

| People a day | Bet | Coins that go away for good | Any jackpot | Popcorn | The Late Show | Overcharge |
|---|---|---|---|---|---|---|
| 5 | 15,400 | 550, 110 each | every 4 days | every 7 days | every 18 days | every 33 days |
| 32 | 98,800 | 3,500, 110 each | 1.5 a day | every day | every 3 days | every 5 days |

So a visit costs about 110 coins on average, what ten minutes of matches bring, and the corner takes a little out of the economy. It is not a way to earn: over time no game gives back more than is bet. With half as many bets as assumed the jackpots
fall half as often, never smaller; the base and the chance are one line each to change when there are more people.

## Fair

A round's numbers are `HMAC-SHA256(secret, "yours:n:block")`, block 0, 1, 2 …, read as 32-bit numbers from the left. For a number below `m`
it is taken modulo `m`; what is over the largest multiple of `m` is thrown away, so none is likelier. The order is the one in `rules.ts`.

- `secret`: 64 hex digits, the server's, its own for each player. Its SHA-256 (of the digits as text) is known before the first round, and so is that of the one after it.
- `yours`: the player's own number, 1 to 32 letters, digits, `-` or `_`. Made up at random until they change it.
- `n`: the number of the round. It counts every round of an account, in every game, and never comes twice.

A new secret on request (`POST /api/casino/fair`); then the old one is shown and every round played with it can be checked. Not while a round is open. `checkRound(round, list)` in `check.ts` plays it again
in the browser and compares, but not with the hash that comes along: `list` is what **this browser wrote down before the round** (`addPromise()` with each answer of `/api/casino/fair`, when sitting down and
after a new secret; localStorage). `promised` is null if it had nothing by then. How many coins were in a jackpot can't be worked out again, only that it fell: the page says so.
At The Late Show the jackpot is drawn after the first roll and before the show, so no film changes it; an open pick says nothing about it.
What may still be open is never sent: the house's second card, the mines, the next card, that there is a jackpot in a round that has not been bet.

## Messages

Over the game's WebSocket, from an account that sits at the machine (`hub-sit`). Coins are whole numbers, `won` and `change` hundredths.

| To the server | |
|---|---|
| `{type:'casino'}` | After sitting down and after a lost connection. Answer `casino` |
| `{type:'casino-bet', n, game, bet, risk?, rows?, mines?}` | `n` = `next` from the last answer. `risk` and `rows` for Drop, `mines` for The Minefield |
| `{type:'casino-move', n, step, move}` | For The Minefield, poker, blackjack and the pick at The Late Show; `n` and `step` from the last `casino-round` |

| Move | |
|---|---|
| `open:12`, `take` | The Minefield: open tile 12; take what it is worth |
| `draw:03` | Poker: keep the cards at places 0 and 3 (`draw:` keeps none, `draw:01234` all), in rising order |
| `film:western`, `film:monster` | The Late Show: tonight's film, when three film reels have opened a show |
| `hit` `stand` `double` `split` | Blackjack; those that are possible now, coins and limit counted, are in `can` |

| From the server | |
|---|---|
| `casino` | `{open, coins, change, left, day, next, round}`. `round`: the open one of the game they sit at, or null. Also when the corner closes or opens |
| `casino-round` | A bet or a move was played: `{n, step, game, bet, risk?, rows?, mines?, staked, done, can, view, won, coins, change, left, day, next, closes?, by?}` |
| `casino-no` | It was not, and nothing was taken: `{what:'bet'\|'move', n, why, …}` |

`view` holds what may be seen (`View` in `rules.ts`):

| Game | While it is open | Once `done` |
|---|---|---|
| Slots | The Late Show, only when a show has opened: `spins: [the first]`, `show: {rolls}` | `spins: [{stops, pays}]`, the first and then those of a show (below); `jackpot`: coins, only if it fell. The letters: `at(MACHINES[game], stops, reel, row)`, the lines that pay: `readWindow(MACHINES[game], stops)` |
| `drop` | | `path` (`l` or `r` a row), `pocket` |
| `mines` | `open` (tiles), `now`, `next`: what it is worth now and after one more, hundredths of the bet | and `laid`: where the mines were. `now` 0: hit one |
| `poker` | `cards`, `hand` | `cards`, `hand`, `held` (places) |
| `blackjack` | `house: [open card]`, `hands: [{cards, bet}]`, `at`: the hand being played | the whole `house`, `hands` with `end`: `blackjack` `won` `even` `lost` |

**A show at The Late Show** (`game: 'double'`). A bet that opens one is not `done`: `can: ['film']`, `view.show.rolls` is 8, 12 or 20, `view.spins[0]` is the roll that opened it
(its `pays` counts, but nothing is paid yet; a jackpot is not told yet either). The answer to `film:…` is the whole show at once:

| `view.show` | |
|---|---|
| `rolls` | It opened with so many |
| `film` | `western` or `monster` |
| `pays` | What the show brought, in hundredths of the bet: all of `spins` but the first |
| `soldOut` | `true`: the most there is was reached, the show ended with that roll |

| `view.spins[1…]` | |
|---|---|
| `stops` | On the reels of **that film**: `const m = machineOf('double', film)` |
| `pays` | What this roll brought, `times` counted. In the last roll of a sold-out show only what was missing |
| `stay` | Western: every place (`reel * ROWS + row`) where a Wild stands in this roll. Those not in the roll before have just landed |
| `times` | Monster Movie: this roll counts so many times, 1 to 10. After each roll that won it is one more |
| `more` | Rolls it added, only if it did (5; fewer when that would be more than 30) |

The letters in sight, the Wilds that stay with them: `windowOf(m, stops, stay)[reel][row]`. The lines that pay: `readWindow(m, stops, stay).lines` (before `times`). Rolls left after
roll `i`: `rolls` + every `more` up to and with `i` − `i`. Nobody has to keep the pick in the browser: after a lost connection the open round comes with `casino`, and once picked it is played and paid.

A card is 0 to 51: `rankOf` 0 = two … 12 = ace, `suitOf` clubs, diamonds, hearts, spades (`cards.ts`).

- **`won` is what came back, the bet with it.** `winStep(round)` says how big it is: `over` (no more than was bet: no win sound), `win`, `good` (from 5 times),
  `big` (from 20 times), `jackpot`. The others in the Plaza are told by the same steps.
- `coins` is the purse after it: show it when the reels have stopped. The others hear of a win only after `showsFor(round)` ms (`show.ts`): set there how long yours takes.
- One round open per game; at different games several can be. For Drop send the next bet at once with `n` + 1, no need to wait for the answer.
- `why`: `closed`, `seat` (not sitting at this game), `gate` (level 5, 10 matches, 24 hours, no guest), `bet` (no such bet), `coins`, `limit` (`left` says how much), `open` (finish that one: `round`),
  `old` (sent twice, or from the other window: go on with `next` and `round`), `move`, `fast` (again after `ms`), `error` (ours).
- 4 bets a second, 8 at once; 8 moves a second, 16 at once. Every message has exactly one answer.
- An open round stays open over a lost connection, getting up and a restart. After 10 minutes (`closes`) it is ended without a decision, also when a move comes later than that: The Minefield takes, or gives the bet back if no tile
  was opened; blackjack stands; poker keeps everything; The Late Show plays the Western. If they still sit there they get the `casino-round` with `by: 'time'`.

**REST** (signed in, no seat needed)

| | |
|---|---|
| `GET /api/casino/fair` | `{yours, hash, then, from, next, busy}`: in use since round `from`; `then` is the hash of the secret after this one; `busy`: a round is open |
| `POST /api/casino/fair` `{yours?}` | `{was: {secret, hash, yours, from, to}, now: …as above}`. 409 `open` while a round is |
| `GET /api/casino/rounds?before=` | `{rounds: [{n, at, game, bet, staked, won, jackpot, …}]}`, 50, the newest first. The last 2,000 are kept, for 30 days |
| `GET /api/casino/rounds/:n` | One of them with `moves`, `view`, `hash`, `yours` and `secret` (null while it is in use) |

**Off.** The server alone decides, and the browser shows what `hub-corner.open` says: no build and no upload is needed.

| `CASINO` | |
|---|---|
| `all`, or nothing | The hall and the case battles are open for everybody |
| `site` | Only on our own page. Who plays on a portal (Wavedash) is refused both. The others in the same lot go on |
| `off`, or a word nobody knows | Closed for everybody, the battles too |

Set it and restart. Who is on a portal is told by the Origin of their connection, which the browser writes and a page can't change; not by the account, so somebody who has linked Wavedash plays on our page like everybody else.
The first message, `welcome`, says it with `noHall: true`, so the settings leave out the switch for the hall; and everybody else in the lot gets `noBattles` with that person, so nobody offers them one. For whom it is closed the server sends `{type: 'hub-corner', open: false}` on arriving and nothing more of the hall or of others' battles; `hub-sit-no` and `hub-ask-no` (`kind: 'battle'`) say `closed`. The others see `noBattles` on that person.
"What's new" in the menu leaves the hall and the battles out where `/api/live` says `hall: false`; the site's own pages (`hallOpen` in `server/pages/page.ts`) only with `off`.

Without a restart: the switch on the staff page, for everybody. And each player's own setting. When it closes for everybody, open rounds are ended at once, as after 10 minutes, and paid; with `site`, those of portal players after their 10 minutes.

## Achievements

Eight, category Games hall in `src/game/achievements.ts`. Each gives a title and nothing else, no coins and no case (`featCredits`, `featCases`): what somebody bets for must not pay for betting. The highest goal in coins is 10,000.
`deeds` in `server/casino.ts` counts a round in the transaction that ends it, so round and achievement are written together or not at all; sums and marks are the `hall:…` rows of `server/hub-marks.ts`.
Quit While Ahead is the floor's (`ahead` in `casino-floor.ts`): ten rounds and twice what was bet since sitting down, and nothing open or on its way when they get up. It is forgotten when the server stops.
Grand Tour asks for all seven games (`TOUR`). The message `{type: 'achievement', ids}` comes when the reels have stopped.
Where the hall is closed for somebody, `/api/achievements` leaves the category out and `/api/inventory` says `hallShut: true`, so the card editor doesn't offer its titles; one that is already theirs stays.

## The windows

`src/screens/casino/`, fetched when somebody sits down for the first time. `Casino.tsx` opens the one of the seat's game; all seven have one.

- **One folder per machine:** a `…Machine.tsx` (React: buttons, keys, what the table says) and a scene (`Scene` in `scene.ts`: a canvas over a baked picture, 1440 × 810 units, by the menus' own clock). The controls are at the
  same place on all of them (`Machine.tsx`). Every number on a screen or an "i" page comes from the server's tables.
- **The purse** is `till.ts`: the server's counts a win at once, the one on the screen only when the picture has got that far (`pay`, `settle`). Shown are whole coins; halves wait in `change`.
- **The Late Show's film** is picked by a press of its own. Space and the button hurry a step, never the pick. A lost connection comes back to the posters.
- **Popcorn and Overcharge** (`trio/`) are one scene with three reels, `Trio.ts`, and two fronts: the cart whose corn pops (`Popcorn.ts`), the transformer whose needle goes as high as the win (`Overcharge.ts`). While the reels run the
  needle only trembles: it says nothing before they stand.
- **How long** a result takes is in `show.ts`, checked against the windows. Change a pace in a window and there.
- **Past rounds:** the "i" page leads to the last six; the browser plays them again (`book.ts`, `Past.tsx`). A green check: the same, and promised before. A gray one: the same, but this browser had not written the promise down.
- **Seeing them:** `/?uilab=casino&show=slots` (`popcorn`, `overcharge`, `drop`, `blackjack`, `poker`, `mines`), the house in the browser with the server's rules. `&film` stops the clock: `__casino.act('western')`, `__casino.step(1 / 60)`; the names are in `lab/CasinoLab.tsx`.

## What it costs

All bets are played and written on a thread of its own, because any write may have to wait for the disk, and on the game's thread every match would wait with it. The game's thread takes the message, looks who sits where
and passes the answer on. If that thread stops, the rounds are played on the game's as long as it takes (a minute, then it is started again), and those without an answer are dealt again: a number is played only once.

Measured with `scripts/casino-load.mts` on a shared Linux machine: a match of six, and a full hall, 32 people who bet as fast as they may (122 bets and 71 moves a second), 4 times 40 seconds each:

| | Nobody bets | 32 bet |
|---|---|---|
| Longest pause of the game's loop | 7.1 to 7.8 ms | 7.1 to 7.6 ms |
| 999 of 1,000 are below | 2.1 to 4.3 ms | 2.3 to 2.7 ms |
| Processor, all threads | 40 to 50 ms a second | 120 to 130 ms a second |

So a full hall costs 80 ms of one core a second, 14 of them on the game's thread, in pieces of 0.03 ms (one in 1,000 over 0.5 ms; the longest in 160 seconds 4.6 ms, 3 of 46,000 over 2 ms), 23 MB of memory and 1.7 MB a second
written to the log. They have their answer within 15 ms (the measurement looks no more often), one in 100 waits longer than 31 to 77 ms, the longest 290 ms: that was the disk. On the game's thread the same waits were pauses of 86 to 281 ms, one in 4 of 6 runs.
Starting the thread, with the first who plays, takes the game 1 to 4 ms once. Not measured: the disk of the live server.

The log is folded into the database by a second thread (`wal-worker.ts`), and bets wait while it is at the disk, 2 seconds at most. If somebody writes without a pause and never looks, it first tries again; above twice its
limit it keeps everybody from writing for one small fold (20 to 80 ms on a slow disk).
