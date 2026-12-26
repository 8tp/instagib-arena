# The Plaza

A place to hang out, jump around and trade face to face. No kills, no score, no timer.
Types and numbers: `src/game/hub/protocol.ts`. What stands where: `src/game/hub/places.ts`.
Players read `HUB_NAME`, "at the Drive-in"; the code, the map's id and this page say Plaza.

| | |
|---|---|
| Room | `server/hub.ts` |
| Requests | `server/hub-asks.ts` |
| The live trade | `server/hub-trade.ts`; checks and swap in `server/trades.ts`, shared with the Trades page |
| The case battle | `server/hub-battle.ts` (the two and the show), `server/battles.ts` (the one step in the database), `server/battle-rows.ts` (the table, limits, counts), `src/game/hub/battle.ts` (what is drawn: the server and a browser that checks) |
| Stalls, statues | `server/hub-places.ts` |
| Course, and what is remembered | `server/hub-course.ts`, `server/hub-marks.ts` |
| Who sits at which machine, lights, wins | `server/hub-corner.ts`; the games themselves: `docs/casino.md` |
| The same in the browser: `hubCorner` (sit, stand, who, wins) | `src/game/hub/corner.ts`; drawn by `seating.ts`, `corner-fx.ts` |

Everything goes over the game's socket as JSON, except positions and frames. Times are the
server's clock in ms unless a name says otherwise. `id` of a person is the connection's, as in a match.

## Being there

**In:** `{type:'hub-enter', name?, with?}`, after the usual `hello`, from the menu's connection or a new
one. `with` is a friend's account name. Up to 32 people, then a second Plaza opens; friends land
together, everybody else in the fullest one with a place left. Guests may come in.

**The answer** is a `joined` like a match's, so most of `NetClient` works as it is:

```json
{ "type": "joined", "roomId": "plaza-1", "mode": "hub", "ranked": false, "team": null, "mapId": "plaza",
  "spawn": { "x": 0, "y": 0.05, "z": 0, "yaw": 0 }, "state": "active", "resumeAt": 0, "fragLimit": 0, "endsAt": 0,
  "hub": { "up": 16, "down": 16, "people": 32, "requests": "everyone", "gate": { "ok": true },
           "stalls": 3, "secrets": ["cellar"], "best": 48210 } }
```

`mode` is `'hub'`, which is **not** a `GameMode`: nothing of a match (clock, score, vote, killcam, XP) applies.
Then come `meta` (everybody, `HubPerson[]`), `hub-statues`, `hub-stalls`, `hub-board`, `hub-times`.
A suspended player gets what they get for a match.

**Who is here:** `meta` once, on arriving. After that only `hub-meta` with those who are new or changed
(looks, name, `busy`, `trades`): merge it in by `id`. `peer-left {clientId}` takes one out.

**Positions.** The browser sends the same binary position as in a match, `up` times a second and only
while something changed (plus one a second at rest). From the course's start box on, and while a
`hub-run` is on: every tick, 64 a second, or the time is only as exact as the positions.
Frames are the same `BIN_STATE_SEATS`, always with everybody in them, `down` a second while anybody
moves, one a second when nobody does. So the interpolation delay must follow `down` (about 2 frames
plus jitter), not `INTERP_SNAPSHOT_MS`. After a rest the server repeats the last still frame
right before the first moving one, so nobody glides.

**Free:** `shoot` (same message, same cooldown) comes back as `beam` to everybody else and hits nobody;
`taunt`, `chat`, `loadout`, `hat` … as in a match. Fallen off: `respawn` with `reason:'void'`.
Reports and blocks go through the same routes as from a match (`/api/report` with the person's `id`,
`/api/friends/block`).

**Out:** `leave`. Also: joining, creating or watching a match on this connection. The server can take
somebody out: `hub-out {why}`: `asleep` (10 minutes without a key; `hub-awake` counts as one, and moving does, but not being carried by the floor),
`elsewhere` (the same account came in from another window: the newer one wins), `closed` (staff, the
account is gone, the server stops). A lost connection is out at once; coming back is `hub-enter`.

**A connection belongs to the session it came with.** Signed out (on any page of that browser), a new password, the account deleted, or signed
in on a ninth device since: `hub-out` `closed` and the line is cut, so the browser comes back as whoever its cookie says. Whoever they had a
trade or a battle open with hears `left`. Only a match that is running goes on to its end. `tests/session-over.test.ts`

**Searching for a match while here.** Send `ranked-queue`, `ranked-ready`, `ranked-cancel`, `duel-ask`,
`duel-reply` on this connection, exactly as from the menu. An ongoing search keeps its place when it is
sent again. `matched` / `duel-answer` with a `roomId` means: go there, as from the menu. The server has
taken you out of the Plaza by then, and an open trade has ended with nothing changed.
Unranked needs no search: `quickmatch` on a new connection.

**In the menu:** `presence` has `hub`: how many are in the Plaza now. In the friends list, `inHub: true`.

## The place

| Message | When | What |
|---|---|---|
| `hub-statues` | on arriving, when one changes (looked at every 10 min) | up to three `HubStatue`: last week's challenge, top of ranked, most kills. Missing = nobody yet: leave the pedestal empty |
| `hub-stalls` | on arriving, when one changes (within 2 s of a sale; a free one is filled within 15 s), when somebody parks or drives off | all `HubStall`, up to 12; `place` is the spot and stays the same while the thing is on sale. A spot with a car on it is not among them, nor is a thing shown on a car |
| `hub-cars` | on arriving, when one changes | the parked cars: "Your car is your booth" |
| `hub-board` | on arriving, when it changes (at most every 5 s) | `online`, `here`, `searching` (ranked), and the public matches: mode, map, names, bots, places, `join` = one can walk in |
| `hub-times` | on arriving, when it changes | today's ten best on the course (day = UTC) |

**Buying at a stall** is the market's own `POST /api/market/buy {id}`, with its answers and limits.
Nothing is held for whoever stands in front: the first one gets it, the other one `not_active`.

**Looking at a stall** counts when you stand within 3 m of it; **a secret** when you stand in its box:
`hub-found {what, id, n, of}`, once each per account (guests: no message is kept).

**The course** is watched by the server from positions: `hub-run` `start` (left the start box), `gate`,
`done` (with `medal` 0-3, `best`, `place` today), `off`. The clock on the screen runs from `at`;
the time that counts is the one in `done`. While it runs, the movement check of a match applies.

## Your car is your booth

The 12 spots of `HubPlaces.stalls` are for players to park on. What a car sells is a listing in the Market and nothing else:
`server/market.ts` with its floor, fee, limits and escrow. Constants: `HUB_CARS`. Nothing here is kept: a car is there while its owner is.

**Parking:** `{type:'hub-park', place, show?}`, within 3 m of the spot (the server allows 4.5). It answers with `hub-cars` to everybody,
or `hub-park-no {place, why}`: `gate` (as for trading, `joined.hub.gate` says what is missing; guests look), `taken`, `far`, `fast` (5 s
between two times). One each: whoever parks on another spot moves there. **Driving off:** `{type:'hub-unpark'}`. Leaving the Plaza
in any way does it too, also for a match. Sitting at a machine, trading or a battle don't: the car stays.

**`hub-cars {cars, gone?}`**: on arriving all of them, after that only the ones that are new or changed, each as a whole `HubCar`. Changes are
gathered: four times a second at most, parking and driving off at once.

- `who` is the owner's `id`. The sign and the paint are in their `HubPerson`: name, `looks.nameFont`, `looks.emblem`, `looks.dye`, `looks.beam`.
- `at`: until `at + inMs` it rolls in, honks and opens the trunk. Later than that it simply stands there (whoever arrives sees no parade).
- `gone`: these drive off. For `offMs` the spot stays `taken`; then something from the Market is on it again.
- `car`: which one, an id from `src/game/hub/cars.ts`. It is what the owner has equipped in the slot `car`, as in the Locker
  (`POST /api/inventory/equip`, then `loadout` on this connection as after any change). The parked one changes at once.
  `car` is in nobody's `looks`, here or in a match.

**What stands on it:** up to three (`show`). The owner picks with `{type:'hub-show', show: [uid, …]}` or says so while parking; the browser
remembers the choice, the server doesn't. What isn't theirs or not on sale is left out, and free places are filled with the most expensive
of the rest, so a car with three things on sale always shows three. The choice goes by thing: with a new price it keeps its place.
`sale` is the number for the sign.

**The window at a car:** `{type:'hub-car-look', place}` within 3 m, for one's own too. `hub-car-list` comes with everything on sale there,
those on show first, then the most expensive, and comes again whenever something changes, until `{type:'hub-car-look', place: null}`, another
car, or it drives off (`gone`).
- **Buy** is `POST /api/market/buy {id}` with the Market's answers. A price never changes under an `id`: a new price is a new listing, the old
  one answers `not_active`. So the price confirmed is the price paid.
- **Setting up:** `POST /api/market/list {uid, price}` and `/api/market/unlist {id}`, as in the Market. The car follows by itself. A new price
  is both of them and costs the fee again (2 %, at least 1 coin): say so before.
- **Ask for a trade:** `{type:'hub-ask', to: who, place}`. It goes by how far you are from the car; the owner may be anywhere in the
  Plaza. Their `hub-ask` has `place` too: somebody stands at your car. No car of theirs there (any more): `gone`. Everything else as in "Asking for a trade". The two may be far
  apart then, so nobody turns to anybody. Not for a battle.

**Sold:** `hub-sold {place, thing, to?, got?}`, to everybody there, for anything of a parked owner's (on show or not) and for what stands on a
free spot, wherever it was bought. `to`: the buyer, if they are in this Plaza; else it just goes. `got`: only in the message to whoever sold it, the coins after
the Market's cut. A thing neither on the car nor on a free spot comes from its owner's car. It comes before the `hub-cars` or `hub-stalls` without the thing, so it can fly from where it stands. Taken off sale is not sold: nothing but the new `hub-cars`.

**The cars** (`cars.ts`) are things like a hat, in the slot `car`: bound, in no case, no way to sell or salvage them. All show three and sell the
same. The hatchback is everybody's. What the other five want is on the Top Shelf (docs/economy.md, 4b); one from staff is bound too, whatever they tick.
The counts for it: `soldTo(id)` in `server/market.ts` (sold to so many different people), `hubCounts(id).partners` in `server/hub-marks.ts`.
Two people on the same network can trade, but the Market lets them neither buy nor sell to each other, at a car too: `same_network`.

## The corner

The machines, as everybody in the Plaza sees them. What is played there, bets and results: `docs/casino.md`.
Nothing here says what somebody bet or lost.

**One message from the server, `hub-corner`.** All of it on arriving, after that only what is new, together
and at most four times a second:

| Part | |
|---|---|
| `open` | `false`: the shutter is down. Also when the server has no games at all. Nobody sits there then. It can be so for you alone, by the page you play on (`CASINO=site`, `docs/casino.md`): then nothing more of the corner or of others' battles comes |
| `seats` | `{seat, who, on?}`, on arriving only those that are taken. `seat` is the number in `HubPlaces.seats`, `who` the person's `id` or `null` (free again), `on`: a round is being played, the light is on |
| `wins` | `{seat, who, name, what, coins?}`: `win`, `good`, `big`, `jackpot`. `coins` only with the last two. Comes when the one who plays sees it, not before; also to themselves, whose browser leaves it out. A jackpot is for the whole lot |
| `pots` | the jackpots by `HubSeat.game`, at most every 2 s. Let the numbers roll up to it |
| `last` | `{name, game, coins, jackpot?}`, the newest first: the last five large wins in all lots, for the board at the gate. From 1,000 coins on (`HUB_CORNER.lastFrom`), and every jackpot. Always the whole list, when it changes. Without those who appear offline or are not on the leaderboards; names as they are now (looked at every ten minutes) |

**Sitting down:** `{type:'hub-sit', seat}`, within 2.5 m (the server allows 4). The answer is `hub-corner` with your
`id` on that seat, or `hub-sit-no {seat, why}`: `closed`, `gate` (as for trading: level 5, 10 matches, 24 hours;
guests watch), `taken`, `far`, `busy` (a trade is open). When it comes, put your own body on the seat's spot: the server
has done so, in the frames too, and does not listen to your positions until you get up.
**Getting up:** `{type:'hub-stand'}`. You stand on the same spot. Leaving the Plaza, a lost connection, a match and
closing the corner get you up as well. An open round is not lost by that (`docs/casino.md`).
Whoever sits has `busy`: they can't be asked for a trade, and requests that were open are over.

**For the games' side of the server** there is one object, `corner` (`server/hub-corner.ts`), on what `attachInstagibWs`
returns and inside `instagib-game.ts` as `hub.corner`:

```ts
corner.run({ open: () => boolean, pots: () => Record<string, number>, last?: () => CornerLast[] }); // once, at the start; the first two are read once a second at most, `last` (large wins from before) only now
corner.seat(playerId);                   // { seat, game } where they sit, or null. Ask before a bet
corner.tell(playerId, seat, what, more?); // what happened: 'play' | 'over' | 'win' | 'good' | 'big' | 'jackpot'
```

`play`: a round begins, the light goes on. `over`: it is done, without a win. The four wins end the round too.
`more.inMs`: in how many ms the player's own screen shows it (the reels are still turning), at most 15 s.
`more.coins`: what was won. A pot whose jackpot has not been shown yet stays where it was. `tell` writes nothing, never throws,
and may be called for every round: what is too much is left out here. The seat is the one the round was played on, also
if they have got up since.

## Asking for a trade

`{type:'hub-ask', to}`. The browser offers it within 3 m and while looking at somebody; the server
allows 4.5 m, because both are moving. Show it for people with `trades` and without `busy`.

- At somebody's car: `place` with it ("Your car is your booth").
- To them: `hub-ask {id, from:{id,name,friend,card}, until}`. They answer `hub-answer {id, yes}`.
- To you: `hub-asked {id, to, name, until}`, or `hub-ask-no {to, why, need?, until?}`.
- To both when it is over: `hub-ask-end {id, why}`: `yes`, `no`, `late` (20 s), `back` (`hub-ask-back`), `gone`.
  After `yes` comes the first `hub-trade`.

The same person can be asked again after 30 s, after a No in 5 minutes (`again`, with `until`); three
requests of one's own at a time (`too_many`). If both ask each other, that is a Yes.
Setting: `{type:'hub-requests', from:'everyone'|'friends'|'nobody'}`; kept with the account, answered
with `hub-requests` (the same message). Whoever is blocked gets `refuses`, the same as for the setting.
Your own gate is in `joined.hub.gate`: level 5, 10 matches, 24 hours.

## The trade

After every change both get the whole trade as they see it: `hub-trade` (`HubTradeState`). Nothing to
add up, nothing to remember. Send the whole of your half each time:

`{type:'hub-offer', id, items:[uid…], coins}` (up to 8 things; coins with or without them).

| Step | Send | Rules |
|---|---|---|
| 1. Offers | `hub-offer` | gives the offer a new number `no`, takes away both Readys, `readyFrom` = 3 s from now |
| 2. Ready | `hub-ready {id, no, on}` | only for the current `no`, not before `readyFrom`, not with nothing on both sides |
| 3. Last page | – | both Ready: `locked: true`. `hub-offer` is now refused (`locked`); `hub-ready` with `on:false` opens it again, with a new number |
| 4. Confirm | `hub-confirm {id, no}` | after holding for a second; not before `confirmFrom`. Both, for the same `no`: the swap |
| 5. Done | – | `hub-trade-end {why:'done', gave, got, coins, trade}` |

**What to show.** `fresh`: things that came with the last change, they glow. `coinsWere`: that change was to the
coins, and this stood there before it. `coinsTop`: more coins have stood there in this trade; the most of it stays beside the
number, crossed out, until as much is there again. `taken`: was offered in this trade and is not any more; it stays
as a crossed-out shadow, "taken out" (the eight most precious ones). `wished`: what the other one would like of theirs, it blinks. Under `you` that is what
*they* want of yours. `purse` and `coinsMax` are the limits for the coins. The day's allowance counts things that come in
as well (docs/economy.md §5); as either half can still change, that is looked at when both are Ready: `hub-trade-no` `ready` `daily_credits`,
and `whose` says for whom it is too much today.
`warn`, in red: `nothing`; `much_more` (worth three times what you get, and 100 coins or more apart,
measured by what things sell for); `coins_down` (`was`, `now`: you get fewer coins than once stood there); `swapped` (`uid` lies there now, `was` lay there before: the same
thing, but better).

**Also:** `hub-wish {id, uid, on}` "I'd like this" (one of theirs, changes nothing); `hub-say {id, phrase}`,
one of `HUB_PHRASES`, to both as `hub-trade-say`; `hub-close {id}`.

**Refused:** `hub-trade-no {what, why, whose?, uid?, need?}`. `old`: the number is not the current one,
the next `hub-trade` is already on its way. `early`: too soon. If the swap itself is refused
(`what:'swap'`: sold meanwhile, not enough coins, a limit), nothing has changed hands, what is gone is
taken out, and the trade starts from step 1 with a new number.

**The end:** `hub-trade-end {why, by}`. `closed`; `left` (the Plaza, or lost the connection); `match`;
`asleep` (2 minutes without doing anything: send `hub-awake` while the mouse moves in the window);
`blocked`; `staff`; `elsewhere` (came in from another window); `restart`. Except for `done`, nothing has
changed hands.

**What they have:** `GET /api/players/:name/inventory` (what may be traded), your own: `GET /api/inventory`.
**The large card on hovering:** `GET /api/hub/item/:uid` → `{ok, made, trades, sales, last: {price, at} | null, usual}`:
when it was made, how often it changed hands, what this one last sold for, what its kind goes for.

## The case battle

Two people open the same cases side by side. Whoever's things are worth more in Salvage gets all of them.

**Asking** is asking for a trade with `kind:'battle'`: `{type:'hub-ask', to, kind:'battle'}`. `hub-ask`, `hub-asked` and
`hub-ask-no` then say `kind:'battle'` too; answer, time, limits and the "Trade requests" setting are the same, and a No
or the 30 seconds count for both kinds. If both ask each other, that is a yes, but only when they ask the same. Two more ways to be refused: `daily_battles`, `closed`. There are battles while
`hub-corner.open` is true: they close together with the machines. Don't offer to ask somebody with `noBattles`: there are none where they play. Whoever is on the terms page or in a battle has `busy`.

**The terms**, after the Yes: `hub-battle` (`HubBattleTerms`) to both, and again after every change. They begin with
three rounds of the Hat Case, because one is equal in a third of all cases; with one round, if three are too much for either
(coins or a limit). Either of the two may change them:

| Send | Rules |
|---|---|
| `hub-battle-terms {id, caseId, rounds}` | any case, 1, 3 or 5 rounds. A new number `no`, both have not agreed any more, `agreeFrom` = 2 s from now |
| `hub-battle-agree {id, no, mine}` | after holding for a second. Only for the current `no`, not before `agreeFrom`, not while `stopped`. `mine`: a random number the browser makes up, 16 to 64 letters of 0-9a-f |
| `hub-battle-back {id}` | not agreed after all |
| `hub-battle-close {id}` | away: `hub-battle-end` to both, nothing has happened |

What the page has to say: which case, how many rounds, what each pays (`cost`), **the winner takes everything**, equal: everybody
keeps their own; what counts is Salvage, which goes by tier alone: Common 20, Uncommon 26, Rare 40, Epic 100, Legendary 350, Relic
1,500 (`SALVAGE`; an Anomalous or Tracked one counts no more than a plain one); and that the odds are the plain ones: "Legendary
within 40" and the others neither count here nor go on here. No free cases. `stopped` says why it can't begin and whose
fault it is: coins, ten battles a day, the corner's daily limit, the limits of trading.
Refused: `hub-battle-no {what, why, whose?, need?}`. The page closes by itself with `hub-battle-end {why, by}`: the reasons of
`hub-trade-end`, and `off` (battles have just been closed).

**The battle.** Both have agreed to the same `no`: coins, things and winner are done in one step in the database, and both get the
whole of it: `hub-battle-show` (`HubBattleShow`), rounds with item, tier and `value`, `sum`, `won`. From here on nothing can change
it: leaving, a lost connection, a restart. **The rest is a show**, on the server's clock and the same for everybody:

| When | What |
|---|---|
| `startAt` | the two face each other, the cases fall |
| `BEAT.spins` before round n is known | its cases burst, and its two reels turn, in step |
| `startAt + firstMs + n * roundMs` | round n (from 0) is known: the second of the two has stopped, the sums rise |
| `endAt` | over: `hub-battle-done {got}`. **Only now are the things in the Locker**, and only now does any page, list or number say anything of it |

`hub-battle-skip {id}`: the winner has seen enough, and it is `endAt` now, for everybody. From the loser it does nothing: their
browser may close its own window. When it is equal, it takes both. Your coins are gone at once: what it costs is no secret.
`hub-battle-done` comes wherever you are by then, also in a match. Whoever lost the connection finds the things in the Locker.

**Everybody else** sees it: `hub-battles` (`HubBattleSeen`): who, where (`at`, the middle between the two, and `yaw` from a to b), and
the rounds whose reels have begun, never the ones to come: what is in a round has to be on its cards. On arriving all that go on; after that the one that is new or has a round more;
`won` when the last one is known; `gone`: take it away. The two get these as well (`id` is the `battle` of their own show). After a skip
everybody is told how it ended, and `gone` comes `lastMs` later.

**The reels** (`src/game/hub/battle-reel.ts`) are worked out from the number of the battle and the round, so everybody sees the same turn, the
same cards beside the thing and the same one stop first. They know nothing of what was drawn, and neither do their endings
(`src/screens/case/spin.ts`, the same for a case opened alone). An older browser bursts both cases when a round is known: that still fits.

**Fair:** `hash` stands on the terms page before either browser has sent its number. `hub-battle-show.fair` has the server's number, both
of theirs (`yours` = a's, a dash, b's; a is who asked) and the battle's: anybody can work it out again. For each round first a's case,
then b's: `drawBattle(caseId, rounds, draw)` in `src/game/hub/battle.ts`, the function the server uses.
In the browser: `checkBattle(show, agreed)` in `src/game/hub/battle-check.ts` says whether it was the battle agreed to (`terms`), whether the
server's number is the promised one (`hash`), whether yours went in at its place (`yours`), and whether everything follows from them (`rounds`).
**`agreed` is what this browser keeps itself when it sends `hub-battle-agree`**: `{caseId, rounds, first, hash}` of that terms page and the `mine`
it sent; never what the show says. `first` on the terms page: you asked, you are a. The other one's number only the other one can check.
Load it only when somebody asks: it brings the list of things along.

**Until the show is over** the things are the winner's in a state of their own (`battle`), which no list, page, count or number
knows: not to be worn, sold, traded or salvaged. `reveal` makes them ordinary ones and writes the line for the staff's log. A server
that starts looks for shows that were broken off (`startBattles`). `tests/hub-battle-leaks.test.ts` asks every GET there is.

**Not the same as opening a case:** the promises, the free case of the day, "no doubles" in the first cases, the achievements for cases
opened and the staff's number of cases opened know nothing of a battle. Per case it brings 54 in Salvage where one opened alone
brings 65 (Vault 89 and 93), because the promises are missing: `scripts/battle-sim.mts`.

**Limits**, for each of the two: ten battles in 24 hours, each is one of the twenty trades, what one side pays counts toward the 5,000
coins a day in trades, and all of what you pay toward the daily limit of the machines, won or lost.

## For the map

- Id `plaza`, in `MAPS` but in no pool of a match. Within ±128 m in each direction (frames hold no more),
  spawns around one lively square, `hub: HubPlaces` with stalls (12), statues (3), board, course, secrets, and `seats` for the corner.
- `stalls`: where one stands at the trunk of a parked car, `yaw` towards the lane. Number and place stay: what players have looked at is kept by
  number. **All cars have the same one collision box, and it is there on a free spot too.** The server knows the map only without cars; if the box came and went, one could be standing in it.
- `seats`: the floor under the hips, `yaw` towards the machine, `game` as `docs/casino.md` names it. A body can stand there
  (free of boxes, 0.38 m around), so a stool gets no collision box. `stand: true` where there is no stool.
- The server checks movement as in a match while the course runs, and lets be otherwise. Speed over the
  ground above 1.6 times `MAX_HORIZONTAL_SPEED` is cut, also on boost lines.

- The map is `src/game/maps/plaza.ts`, its look `src/game/world/looks/plaza.ts`. `look` in `hub` is what everybody faces on
  arriving (the screen). `HIDDEN` boxes collide and are not drawn; `SHAPED` ones (`shape.<color>`) collide, are baked like
  walls and are drawn as what they are: `RIDES` by `hub/rides.ts`, the rest by `lot.ts`, `hall.ts` and `snacks.ts`.
- What stands on the twelve spots (`SPOTS`) is drawn by `hub/booths.ts`. Every frame `sceneryOf(mapMesh)?.park(cars, stalls, people, clock)`:
  the parked cars by spot, what is on the free ones, who everybody is, and the server's clock. A car parked just now rolls in, one that is
  gone drives off, a free spot has a car of the house. All cars are one draw (`car-bodies.ts`, `car-paint.ts`), all signs, tags and pictures of
  things another (`boards.ts`). The things themselves stand only in the nearest two within 11 m, on low graphics in the nearest one.
  A body fits the box of `carBoxes(open)`, whatever car it is.
- `Shapes.casts('no' | 'only')`: small parts cast no shadow, and a simple hull can cast for something finer. People farther than 13 m cast none.
- What the boxes can't show (slopes, the slide, stools, the screen, the shutters) is `src/game/hub/scenery.ts`. It loads only
  there; `sceneryOf(mapMesh)` is the way to it, and works before it has loaded.
- The big screen (`src/game/hub/screen.ts`): give `scenery.update` every body, and whoever stands in the projector's light
  throws a real shadow. At most 16 at once with the film; on low graphics a still and at most 8.
- `hub.casino`: where the jackpots, the large board and the dealer go, and the shutters. When the corner is off:
  `sceneryOf(mapMesh)?.setCasino(false)` for the eyes and `closeCasino(map)` (`hub/casino.ts`) for the feet, on the server too.
- `tests/plaza.test.ts` runs the course and the hop lines with the real player. Move a box and it says which jump is gone.
- A floor that carries you (a slide, the car wash): `carries(box, x, z)` from `maps/kit.ts`, metres a
  second. It is in the shared movement (`src/game/carry.ts`, `Player.step`): you walk on it as on any
  floor and keep your speed when you leave it. The server asks `carryUnder(map.boxes, feet)`.
  A slide is a stair of such boxes, each 0.25 m long and at most 0.4 m lower than the one before:
  nobody hops on the way down, only a jump or a boost leaves it. For a slow start, let the speed grow
  from box to box. The slope itself is only drawn.

## What it costs

Measured with `scripts/hub-load.mts` on a shared Linux machine, with the two memory limits of the Dockerfile: 32 people, twelve cars with twelve
things each, two case battles, and everybody else at the machines or walking, beside a match of eight. 40 seconds each:

| | Only the match | With the full Drive-in |
|---|---|---|
| Match tick: mean, 99 of 100 below, longest | 0.14, 0.39, 2.9 ms | 0.12, 0.36, 0.8 ms |
| Drive-in tick, 16 a second | | 0.47, 1.33, 2.5 ms |
| Longest pause of the game's loop | 5.8 ms | 5.5 ms |
| Processor, all threads | 46 ms a second | 106 ms a second |
| To each player in the match | 7.0 kB a second | 7.0 kB a second |

To each at a machine 11.1 kB a second, in a battle or walking about 9.6. After ten minutes of it, 43,396 bets and 36 battles, the heap
holds what it held at the start (44 MB, 45 before), 246 MB in all; other work was going on on that machine, and the longest tick of the match was 4.7 ms, the
Drive-in's 8.8. Not measured: the processor and the disk of the live server.

## What counts

Kept per account (`server/hub-marks.ts`, `hubCounts(id)`). Seven achievements read it (category Drive-in in `src/game/achievements.ts`, `lotView` in
`server/achievements.ts`): partners 1, 5 and 25, a case battle won, a thing sold from the car, the course, and its gold time. They pay what their tier pays,
and the Plaza looks at once after a trade, a battle that has been shown, a sale and a best time (`earned` in `server/hub.ts`).

- **Different partners**: once each, in the Plaza and on the Trades page alike, both past the gate, and only for a
  trade with at least one thing in it that these two have not passed between them before. Coins alone don't count.
- **Things on both sides, and coins with them**; **presents** (a thing for nothing): how many different partners.
- Stalls looked at, secrets found, the best time on the course and the best medal; that something was sold from the car.
- Case battles (`battleCounts(id)` in `server/battle-rows.ts`): how many different people somebody has beaten; the longest row of wins
  (a loss ends it, an equal one doesn't, the same person counts once in it); how many different people by 20 or less, one Common.

More than ten messages about a trade in one second are dropped, and the
answer is `too_fast`, once. `hub-close` always works. So send the half after dragging, not while.
