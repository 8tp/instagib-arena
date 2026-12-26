# Inventory & Economy (v3) — design spec

Status: in development on `feat/inventory-economy`. This file is the contract every track
codes against. Shared types live in `src/game/items/types.ts` (THREE-free, client + server).

Pillars (unchanged): **cosmetic only** — nothing here touches aim, movement, hits or visibility;
**server authoritative** — the client never mints, prices or moves items; **credits are earned,
never bought** — no real money anywhere.

References: TF2 (item instances, qualities, unusual-as-attribute, strange counters, trading),
Krunker (7 tiers, spins, market with listing tax, level-gated trading), CS2 (wear/pattern seed,
per-tier odds each ~4–5× rarer). Research notes: see the PR description.

---

## 1. Items: definitions vs instances

- **ItemDef** (static, in code — `src/game/items/catalog.ts`): what an item *is* — id, slot,
  name, blurb, tier, art key (the code-built model / effect it renders), `tradable`, and which
  cases drop it. Ids are stable forever (`hat.tophat`, `face.aviators`, `back.cape.crimson`…).
- **ItemInstance** (DB row, `instagib_items`): one owned copy — `uid` (random 12-char id), `def`,
  `mint` (serial per def: "#37"), `quality`, `attrs`, `origin`, `tradable`, `created_at`,
  `owner_id`, `state` (`owned | listed | traded-away | salvaged | revoked`, and `battle`: won, while it is still being shown).
- **Defaults** (bare head, stock finish, cyan beam, pulse finisher, cheer emote, slate card…) are
  *virtual*: everyone has them, they're not instances, not tradable.
- **Player cards** stay **unlockable by level** (entitlements, not instances, not tradable, not in cases) — like titles.
- **Titles** stay achievement/level-earned and **bound** (untradable instances minted on grant).
  Announcer packs stay level-gated entitlements (not items).

### Slots
`hat · face · back · dye · finish (railgun skin) · beam (rail colour) · finisher · spawn · emote ·
intro · parting · card · nameColor · title · car`. A `car` is parked at the Drive-in (docs/hub.md): always bound, in no case, no Salvage, and in nobody's Looks. The old `unusual` slot is **gone**: an unusual effect is an
**attribute of a hat (or emote) instance** (TF2 style). Face = visor/mask/goggles/moustache on the
head bone's front; back = backpacks, jetpacks, wings, quivers, **capes** (spring-simulated).

### Dyes (`dye` slot)
A dye recolours your armour for everyone who sees you (Krunker-style player skins, our own
looks). Data: `src/game/dyes.ts` (THREE-free); renderer: the character shader
(`character/body.ts`, `uDye*` uniforms, keyed by `pattern`) via `Character.wearDye()`.
Default `dye.none` = the natural name-keyed skin. Tiers: Common gloss solids → Uncommon
matte/metal → Rare two-tones/stripes → Epic chrome/pearl → Legendary animated (Chroma Cycle,
Hardlight, Aurora, Mainframe) → Relic (Magma Core, Spectre, Vantablack, Nebula) →
Unobtainable (Event Horizon, one achievement). Drops from the Gear + Vault cases.
**Fairness:** solids stay in the natural skins' luminance band; dark patterns carry a bright
fresnel rim / glowing detail; nothing is actually transparent; TDM team colours and the
viewer's bright-enemy colour always override a dye. Animated dyes run off one shared wall
clock and slow down under reduced effects.

### Tiers (7)
Every price, odd, promise and payout in this document is one line in `src/game/economy-numbers.ts`.
The admin page (Economy, "New players, hour by hour") shows cases opened, repeats and ⛁ an hour for real
new players next to what `scripts/economy-sim.mts` predicts for these numbers.

| tier | colour | standard case | Vault | salvage (⛁) | buy outright (⛁) |
|---|---|---|---|---|---|
| Common | `#b0b7c3` grey | 50% | 20% | 20 | 75 |
| Uncommon | `#5ec46b` green | 27% | 30% | 26 | 150 |
| Rare | `#4b8dff` blue | 12.5% | 27% | 40 | 300 |
| Epic | `#a855f7` purple | 6.5% | 15% | 100 | 800 |
| Legendary | `#f59e0b` orange | 3% | 6% | 350 | 2,000 |
| Relic | `#ef4444` red | 1% | 2% | 1,500 | 6,000 |
| Unobtainable | `#ff4fd8` pink→iridescent | never | never | 10,000 | no |

**Promises**, on top of the odds (`CASE_PROMISES`, all counted across every case and shown live as
"Legendary within 12"): Epic or better at least every 10 opens, Legendary or better every 40, a Relic
every 150, and no repeats in the first 6. After those 6, a roll that lands on an item the player
already holds is picked **again once from the same tier**, so the tier odds do not change. Counters
were started from the opens people had already made. Every case's tier odds, quality odds and promises
are published in-game to everyone and tested against the roller (`tests/progression.test.ts`).

**Buying outright** (`POST /api/items/buy {def}`) is for anything the current cases drop, Relics
included, so bad luck never keeps anyone from an item. A bought item rolls no qualities: Anomalous
stays luck only.

**Unobtainables** come from no case and no shop. Each is the reward of one Black achievement:
Oblivion (25 frags without dying), Voidcrown (end 150 streaks of 5), Celestial (200 frags from 50 m),
Event Horizon (300 frags mid-boost). Copies owned from before stay as they are.

### Qualities & attributes (rolled per instance at mint)
Internal quality ids are stable (stored in DB rows, listings, codes); players see
`QUALITY_LABEL` — `unusual` is shown as **Anomalous**, `strange` as **Tracked**.
- **Anomalous** (`unusual`; hats, emotes): an `effect` id from `UNUSUAL_EFFECTS`. Hat case: 5% per
  hat roll (Legendary+ hats 12%); Moves case emotes 5%. Shown as "Anomalous <Hat>" with the effect name.
- **Tracked** (`strange`; finishes, finishers, beams): 20%. Carries `kills` (server-counted, on the
  item, survives trades) and a rank name from `STRANGE_RANKS` (Tracked → Warm → Bright → Molten → Gold at
  10 / 100 / 500 / 2,500). A Tracked finish carries a kill-counter module on the gun model that
  ticks up live in-match and faces the camera during weapon inspect.
- **Hot Streak** (`killstreak`; finishes only): 12%. Sheens (Arc Blue, Solar Gold, Afterburn, Radium, Neon Mint, Ultraviolet,
  Magenta Surge) and streak eyes (Ember Crown, Wildfire, Mesmer Beam drop; four older ones are only
  owned) — `KS_SHEENS` / `KS_EFFECTS`, ids stable. `sheen` (colour glow on the gun while on a ≥5 streak) and,
  at 4%, **Blazing Streak** (`professional`): `sheen` + `ksEffect` (eye/visor particles while on a streak).
- **String Lights** (`festive`; finishes, hats): only from seasonal cases or admin — festive lights / wrapping.
- **Pattern** (finishes): `seed` 0–999 (pattern offset/scale variation). (Wear bands were retired;
  the old `wear` attribute is stripped from stored items at boot.)
- **Name tag** (admin or future item): `nameTag` string (profanity-filtered, 24 chars).
- **Admin custom**: `customName`, `customDesc`, `tint` (hex) — an admin can mint a one-off.
Multiple qualities stack (e.g. Tracked Professional Killstreak finish). Display order:
`[Anomalous] [Tracked rank] [Festive] [Killstreak/Professional] <name>`.

**Which attributes apply where** — `SLOT_ATTRS` (types.ts) is the single table: effect → hat, emote
(emotes: `taunt` effects only); kills → finish, beam, finisher; sheen + ksEffect → finish; festive →
hat, finish; seed → finish; tint → hat, face, back. Name tag / custom name / description / tier /
bound apply to every slot. The admin editor only offers applicable fields; `prepareAdminItem`
silently drops the rest (so codes/gifts saved before a rule change still grant).

### Equipped look (broadcast)
Equipped = `slot → uid` (server-validated: you own it and it's `owned`). What other players see is
a compact **Look** per slot: `{ d: defId, e?: effect, s?: sheen, k?: ksEffect, f?: 1 (festive),
p?: seed, t?: tint, r?: rank }` carried in the room `meta`. Tracked kill counts are NOT broadcast
per tick; the killcam card may show "Molten Railgun — 1,234 kills".

## 2. Cases ("rolls")

Cases are opened directly with credits or a **free roll** token (no keys). Standard 100 ⛁,
Vault 400 ⛁. Families:
| case | pool |
|---|---|
| Hat Case | hats (Anomalous chance) |
| Gun Case (`weapon`) | finishes + beams |
| Gear Case (`accessory`) | face + back + dye + name colour |
| Moves Case | emotes + finishers + spawn effects + intros + Parting Shots |
| Vault Case (premium) | everything; tier odds shifted up |
Roll = tier (fixed odds) → def uniformly among that tier in the pool → qualities → mint. RNG:
`crypto.randomInt`. Every open is logged (`item_events` + audit).
Duplicates are allowed; five spare Commons salvage into a case. What an achievement gave can't be
salvaged (it comes once).

### Custom gun models
High-tier finishes carry `data.model` (cosmetics.ts) → a CUSTOM railgun model + signature VFX
(src/game/gun/custom/): Legendary (Spectrum, Wyrmfang, Tesla Coilgun), Relic (Reaper, Seraph),
Unobtainable (Oblivion, Celestial — the most extreme VFX; one achievement each, or admin mint) and the staff
**Sovereign Regalia**. Same screen footprint/fairness as the standard gun.

### Staff "Sovereign" set (bound, admin-only, Unobtainable)
Sovereign Crown (hat), Sovereign Mantle (back), Sovereign Visor (face), Sovereign Regalia (gun),
Sovereign beam (gilded), Sovereign card, name colour, title. Granted to staff as bound instances.

## 3. Credits and free cases, in / out
Earned only, never sold for money.

**Free standard cases**
| from | cases |
|---|---|
| a new account | 1, and one more after its first finished match |
| the daily free case | 1 a UTC day |
| **the case meter** (`src/game/case-meter.ts`) | 1 every 3 finished matches, any mode |
| levels | level 2, every 3rd to 50, every 5th after; 2 more at 37, 41, 44, 47 |
| all three dailies / both weeklies | 1 / 2, once per period |
| achievements | Gold 1, Black 3 |

The meter counts a match on the server only if the player finished it, was there for at least half of
it (and a minute), fired 10 shots and moved 100 m. Practice in the browser counts too: 10 shots, a
minute apart. Together, practice and matches with nobody but server bots fill it at most 6 times
(2 cases) a UTC day. It never empties.

**Credits**: a tenth of match XP; dailies 25–40 ⛁, weeklies 150–200 ⛁; some levels; achievements
10 / 25 / 50 / 100 ⛁ by tier; 100 ⛁ to start. Salvage gives back about half a case's price on
average (54 of 100 ⛁), so salvaging everything always loses.
Out: cases, buying outright, market tax, listing fee.

### What that adds up to
`node --import tsx scripts/economy-sim.mts` plays 240 made-up accounts of each kind through the real
server code for 20 one-hour days (about a minute). Before = the same script on the code before v2.
Repeats are salvaged at once and everything goes into standard cases, so this is the upper end.

| | opens | Legendary+ | Relic | Anomalous | repeats | different items |
|---|---|---|---|---|---|---|
| **Half people, half bots** 1 h | 7 → 18 | 8% → 52% | 2% → 22% | 7% → 33% | 7% → 5% | 7 → 17 |
| 5 h | 19 → 63 | 26% → 100% | 5% → 48% | 15% → 80% | 16% → 24% | 16 → 48 |
| 20 h | 64 → 247 | 58% → 100% | 18% → 100% | 36% → 99% | 40% → 58% | 38 → 103 |
| **Always people** 1 h | 8 → 20 | 12% → 53% | 3% → 23% | 6% → 39% | 7% → 6% | 7 → 19 |
| 5 h | 25 → 69 | 30% → 100% | 9% → 53% | 19% → 80% | 21% → 26% | 20 → 51 |
| 20 h | 87 → 290 | 68% → 100% | 23% → 100% | 53% → 100% | 47% → 63% | 46 → 108 |
| **Always alone with bots** 1 h | 6 → 12 | 8% → 34% | 3% → 7% | 6% → 23% | 5% → 2% | 6 → 12 |
| 5 h | 11 → 44 | 17% → 99% | 5% → 32% | 11% → 63% | 9% → 16% | 10 → 37 |
| 20 h | 34 → 162 | 38% → 100% | 10% → 98% | 24% → 97% | 25% → 47% | 26 → 85 |

"Alone with bots" is a public room nobody else came to; only the first six such matches of a day fill
the meter and move goals. Free cases a day, without the bought ones: 4.8 alone with bots, 6.7 with people.

The first hour is spread out: 3 cases before playing, 6 after the first match, then one or two a match.
The second pick on a repeat takes about a quarter of the repeats away (measured at 5 hours, always people).

## 3b. Daily free case + Seasons
- **Daily free case** — one free open of any STANDARD case (not the Vault) per UTC day per account
  (`instagib_stats.last_daily_case`). Same roll as a paid open (odds + qualities). Separate from
  banked free rolls. `POST /api/cases/open {caseId, pay:'credits'|'roll'|'daily'}`;
  `GET /api/cases` adds `dailyAvailable` / `nextDailyAt` / `season`.
  (Replaced the Daily Spin wheel, retired 2026-09-29; spin-won items keep origin `spin`.)
- **Seasons** — every ItemDef has a season (`season`, absent = 0; `seasonOf()`); all launch items are
  **Season 0 — Origins**. Cases drop only `CURRENT_SEASON` defs (incl. Vault unobtainables). A new
  season rotates the whole case pool: older items stop dropping but stay owned/tradable/equippable and
  show their season tag. To start one: add a `SeasonDef` to `SEASONS`, tag the new defs `season: N`,
  bump `CURRENT_SEASON` (client + server ship together).

## 3c. Events
The calendar is `server/events.ts` (UTC); what of it shows is `src/game/events.ts`. Two repeat by rule,
the others staff put on once (Send, Events), and either can be stopped there.

| event | when | what |
|---|---|---|
| Double XP weekend | every second Friday 18:00 to Monday 00:00 | twice the XP of a match |
| Rush hour | every day 20:00 to 21:00 | twice the coins of a match |
| Double XP, Coin day | staff | twice the XP, or the coins, of a match |
| Map of the week | staff | nothing extra: it is in every vote |
| Hill night | staff | nothing extra: Play leads into the hill |

- **Only the match itself**: goals, first steps, levels, achievements, salvage, sales and gifts pay what
  they always do. Double XP does not double the coins. The daily practice allowance stays what it is.
- **Never more than twice**: two events at once are a yes, not a factor.
- It counts if the event was on at any moment of the match. The "2x" beside a kill comes from the server
  with the kill, so it only shows where the match will pay it.
- **No conditions**: on for everybody online, without a limit and without having to know anything. Whoever
  plays exactly that hour every day for 20 days, always against people, gets 57 % more coins (38 % if half
  of it is against bots only) and opens 377 cases instead of 287 (made-up accounts through the real server
  code, as in `economy-sim.mts`, which itself plays without events). That is meant to be generous; it is set by its
  length or how often it comes (`byRule` in `server/events.ts`), not who gets it.
- Given out: `event.xp`, `event.coins` (and `.n`, matches) in the day totals.

## 4. Market (fixed-price listings)
- List an owned tradable instance for a price ≥ floor (= tier salvage × 1.5, min 5) and ≤
  1,000,000. **Listing fee 2%** (min 1, non-refundable) + **sale tax 10%** (seller gets 90%).
- Listed items are escrowed (state `listed`, can't equip/trade/salvage); unlist anytime.
- Max 25 active listings per seller. A listing can't be bought by its seller.
- Browse/filter by slot, tier, quality, effect; sort by price/newest. Per-def **price history**
  (last 50 sales) + **suggested price** (median of last 10 sales of the same def+quality).
- Buy is one DB transaction: credits move, tax burned, item owner flips, events logged.

Anti-abuse (security review): a seller receives ≤ 10,000 ⛁ / 24 h from sales; buyer and seller on
the same (hashed) network can't deal; public market GETs are rate-limited per IP; suggested prices
come from `def`/`quality` snapshotted on the listing row (indexed) and are memoised.

## 4b. Top Shelf (earned, then bought, then yours for good)
A tab of its own in the Market. Each row (`src/game/top-shelf.ts`) names an item, a goal and a price.
Meet the goal once and the thing may be bought; from then on it is bound.
- **Bound means bound:** never traded, listed, given or salvaged, in no case, one per account
  (`BOUND(id)`). Locked things are shown whole, with how far one is.
- **Goals are the server's.** They read the same career counts as the achievements
  (`shelfStats`), so what people did before counts from the first day. Reaching a goal is written once
  (`instagib_shelf`) and stays, also if a rank falls later.
- **A perfect match** = won, played to the end, never hit, 10 kills or more, at least half of them on
  people, in a public or ranked room. Private and offline matches don't count.
- **Ranked goals** count from 5 ranked games on, best of the current and past seasons.
- **First Wave Hat** (price 0) goes to accounts that played a match before 2.0, to its end or not. Who that is gets decided
  once, at the first start after the release, from the match log and the stats, and is written down
  (`first_wave_at` in `instagib_meta`). Accounts made through Wavedash count like any other.
  - **On release day** set `RELEASED_2_0` in `server/top-shelf.ts` to the moment of the release, in ms (UTC);
    0 = not set, nobody has the hat. A start before that moment gives
    nothing yet; it happens at that moment, or at the next start after it.
  - It is checked against `letter_v2_at` in `instagib_meta`: the moment this database first ran 2.0, written
    by 2.0 itself. If the two are 3 days or more apart, the server logs an error, gives nobody the hat and
    tries again at the next start. That catches a typo, nothing else.
  - Setting it later works too: the match log keeps every match, and only those before `RELEASED_2_0` count.
  - Guests from before 2.0 were logged without an id, so they can't be recognized.
- **Cars** for the Drive-in (docs/hub.md, "Your car is your booth"). Everybody has the hatchback.

  | Car | Goal | Price |
  |---|---|---|
  | Pickup | level 10 | 300 |
  | Muscle Car | level 40 | 1,500 |
  | Sports Car | level 60 | 3,000 |
  | Supercar | level 100, or Master in ranked once | 8,000 |
  | Monster Truck | 10 Rush hours | free |

  A Rush hour counts once, however many matches: one finished online while it was on, by the same rule that
  pays twice the coins. Counted from the first Rush hour on (`rush` in the career, `server/achievements.ts`).
- **News:** a line in the results, a dot on the Market until the tab was opened.

## 5. Trading (direct offers)
- Offer = `{ to, giveItems[], giveCredits, getItems[], getCredits, note? }` (≤ 8 items per side).
  Recipient accepts or declines; the sender can cancel. Accept re-validates every item/credit and
  swaps atomically; any change = a new offer (offers are immutable). Offers expire after 48 h.
- Gates (both sides): logged in, **level ≥ 5 and ≥ 10 recorded matches**, account age ≥ 24 h.
  Max 20 accepted trades/day; an **allowance of 5,000 coins/day** per account. It counts the coins of a trade
  (either way) and what comes in in things, at what Salvage pays for their tier: less what goes out, and less the
  coins paid for it, which count already. A gift counts, a fair swap or purchase does not count twice, and nobody
  gains more than 5,000 a day, from however many accounts. One thing never counts more than the whole 5,000, so an
  Unobtainable can be given away: to somebody who has had nothing else that day, one. A case battle (docs/hub.md) is one of the 20, and what
  one side paid counts toward the 5,000. People of one house may trade and give: nothing goes by network.
- Bound items (titles, founder, road rewards, admin items flagged bound) never trade/list.

## 6. Reset + onboarding (migration)
- `instagib_stats.unlocked` is copied to `legacy_unlocked` (kept for audit, never read again);
  `unlocked`/`equipped`/`case_keys` are cleared; equipped resets to defaults.
- Every existing account gets, once (idempotent flag `econ_v3`): credits `300 + 25 × level`
  (cap 3,000) and free rolls by level: L1–4: 3, L5–9: 5, L10–19: 8, L20+: 12. Plus a bound
  **Founder** title instance for accounts created before the deploy.
- Earned titles are re-minted as bound instances from career stats; admins get the staff items as
  bound instances.

## 7. Admin
Match rows in the audit log carry `credits` (paid: match + challenges + road) and, for online
matches, `durationMs` (the player's time in the match). Concurrency is sampled once a minute into
`instagib_concurrency` (pruned to 90 days). The dashboard's economy / engagement / cohort /
concurrency views read `server/admin-metrics.ts`.
Admin API + dashboard tab: search a player's inventory; mint any def with chosen quality/attrs
(or a custom one-off: name, description, tint, effect, tier incl. Unobtainable, bound or not);
grant credits / free rolls; revoke an item (state `revoked`, logged); view an item's provenance.

## 7b. Redeem codes + mail
Server `server/rewards.ts`, `server/letters.ts`; types `RewardBundle` / `InboxMessageWire` / `RedeemCodeWire` / `RedeemResult`.
- **Reward bundle** — `{credits?, rolls?, items?: [{def, quality?, attrs?, tier?, bound?}]}` (≤1M ⛁, ≤1000 rolls,
  ≤10 items). Validated at creation (`prepareBundle` → `prepareAdminItem`) and re-validated at grant time.
- **Codes** (`instagib_codes`, `instagib_code_redemptions`) — admin creates (custom `A-Z0-9-` 3–32 chars, or a random
  `XXXX-XXXX-XXXX`), with max uses (0 = ∞), expiry, min level, note; can deactivate. A player redeems once
  (`POST /api/codes/redeem {code}`): credits/rolls/items (origin `code`) granted in ONE transaction + an inbox receipt.
  Brute-force guard: 10 failed attempts / 10 min per account and per IP.
- **Inbox** (`instagib_inbox`) — `GET /api/inbox` (`?summary=1` → the counts, with `waiting` and `newest`),
  `POST /api/inbox/:id/read` (`all` ok), `POST /api/inbox/:id/claim` (attachments minted, origin `gift`, once).
  Kinds: `gift` (claimable), `code` (receipt), `system` (text only).
- **Admin** — `GET/POST /api/admin/codes`, `POST /api/admin/codes/:code/active`, `GET /api/admin/codes/:code/redemptions`,
  `POST /api/admin/rewards/validate`.
  Staff defs are always bound. Everything is audited.
- **Letters** (`instagib_letters`) — one row per letter from us, to everybody who had an account when it was
  sent (`all`), to those who had played in the last N days by then (`active`), or to `one` player. Sending
  writes that row and nothing else. A player's copy is made in `instagib_inbox` when they next ask for their
  mail, once per player and letter (unique index). Guests get none, unless one is addressed to them. It can
  have an end date; Stop means no further copies. Pictures and the one button come from `src/game/letters.ts`.
  `GET/POST /api/admin/letters`, `/letters/count`, `/letters/:id/stop`; `to: 'me'` sends it to yourself.
- **Right now** — `POST /api/admin/now {text, minutes}`: one line over every socket, in memory, 10 minutes at
  most, shown in the menu, the results and the pause menu, never over the arena (`server/letters-live.ts`).
- **The letter of 2.0** goes out by itself, once, at the first start with that version (`sendReleaseLetter`): two free
  cases and the title First Wave, which has no other source.

## 8. In-game taunts
Taunt key (default `G`) plays your equipped emote in-match: the camera swings to a third-person
orbit around you for the clip, you can't fire while taunting (movement locked for the clip,
cancel by jumping), the server relays a `taunt` event to the room so everyone sees it, and an
**unusual taunt** plays its effect around you. 3 s cooldown.

## 8b. Intros
What opens your play of the game, for everybody in the room (`intro` slot, `Look` with only an id). Everyone
has Portrait (`intro.plain`, the opening there always was); six more drop from the Moves and the Vault case:
High Noon, Gunsmoke (Rare), Tea Break, Comic (Epic), Touchdown, Statue (Legendary). They are 2.6 s long like
Portrait, are skipped like it, and give way to it with less motion or when one isn't ready in time.
Picking one in the Locker or the Market plays it with your own robot. A new one: `src/game/intros/defs/`,
its item in `catalog.ts`, its pictures with `scripts/intro-pictures.mjs`, its sounds in `sounds/intro/`;
look at it with `?introlab=`.
Six more items moved nothing in `scripts/economy-sim.mts` beyond its own noise (20 h: 248 / 287 / 160 opens).

## 8c. Parting Shots
What your kill puts on the screen of whoever it hit (`parting` slot, `Look` with only an id). Only they see
and hear it, over the first 0.95 s of their killcam and never in live play; a finisher is how the body
bursts, for everybody. The name of who it was stands above all of them, and none is longer than the default.

| Parting Shot | Tier | From |
|---|---|---|
| Red Edge (`parting.red`) | Common | everybody has it |
| Shattered, Splat | Common | Moves and Vault case |
| Frostbite, Bad Signal | Uncommon | Moves and Vault case |
| Denied, Bite | Rare | Moves and Vault case |
| Ducks | Epic | Moves and Vault case |
| Swallowed | Relic | Moves and Vault case |
| Curtains | Legendary | Top Shelf: end 25 streaks, 2,000 coins; bound |

Tier odds are what they were. Nine more items moved nothing in `scripts/economy-sim.mts` beyond its own
noise (20 h: 238 / 284 / 160 opens). The killer's looks come from the server with the room's `meta`, so
nothing about it is reported by a page; an account that never chose one has nothing saved and shows Red
Edge. Bots wear one now and then (`bot-looks.ts`). Whoever has reduced effects on, or "Parting Shots" off
(Settings, Comfort), always gets Red Edge. On the lowest graphics they do without filters, blending and the
shader of Swallowed (`src/game/swallow.ts`), which is a drawn spiral there. Flashing stays under the limit
for a quarter of the picture; measure a new one.

The pictures they are made of are drawn by `scripts/parting-art.mjs` into `src/assets/parting/art/` and
fetched once somebody in the room wears that one (`src/game/parting-art.ts`). A new one: a kind in
`src/game/parting.ts`, its item in `catalog.ts`, its look in `src/ui/kill-screen.tsx`, its pictures for
Locker, Market and case with `scripts/parting-pictures.mjs`, its sound as in docs/audio.md; look at it with
`?uilab=parting&kind=ducks`, and `&low` for the light version.

## 9. Tables (server)
- `instagib_items(uid PK, owner_id, def, mint, quality TEXT(json array), attrs TEXT(json),
  origin, tradable INT, state, created_at, updated_at)` + indexes (owner_id,state), (def).
- `instagib_item_events(id PK, uid, ts, kind, from_id, to_id, meta TEXT)` — mint / trade /
  list / unlist / sale / salvage / equip? (no) / revoke / admin.
- `instagib_mint_counters(def PK, next INT)`.
- `instagib_market(id PK, uid, seller_id, price, created_at, state, buyer_id, sold_at)`.
- `instagib_trades(id PK, from_id, to_id, give TEXT, get TEXT, give_credits, get_credits, note,
  state, created_at, resolved_at)`.
- `instagib_shelf(player_id, id, reached_at, seen, bought_at, PK(player_id, id))` — Top Shelf goals
  reached and things bought.
- `instagib_stats` new cols: `free_rolls INT`, `econ_v3 INT`,
  `legacy_unlocked TEXT`, `equipped_items TEXT(json slot→uid)`.

## 10. API (REST, cookie auth; all writes rate-limited + transactional)
- `GET /api/inventory` → `{ items: ItemInstanceWire[], equipped: slot→uid, credits, freeRolls }`
- `POST /api/inventory/equip {slot, uid|null}` → `{ ok, equipped, looks }`
- `POST /api/inventory/salvage {uids[]}` → `{ ok, credits, removed }`
- `GET /api/cases` → case defs + your pity/free rolls; `POST /api/cases/open {caseId, useRoll}`
  → `{ ok, item: ItemInstanceWire, tier, credits, freeRolls }`
- `GET /api/market?slot&tier&quality&q&sort&page` · `GET /api/market/history/:def` ·
  `POST /api/market/list {uid, price}` · `POST /api/market/unlist {id}` ·
  `POST /api/market/buy {id}` · `GET /api/market/mine`
- `GET /api/shelf` → goals, progress, what is owned · `POST /api/shelf/buy {id}` · `POST /api/shelf/seen`
  (`GET /api/inventory` adds `shelf` = number of new things)
- `GET /api/trades` · `POST /api/trades/offer {…}` · `POST /api/trades/:id/accept|decline|cancel`
- `GET /api/players/:name/inventory` (public, tradable items only, for building offers)
- Admin: `POST /api/admin/items/mint`, `POST /api/admin/items/revoke`, `POST /api/admin/grant`
  `{player, credits?, rolls?}`, `GET /api/admin/items/:uid/history`, `GET /api/admin/inventory/:player`
- WS: `{type:'equipLooks'}` is no longer needed — the client sends `{type:'loadout', uids}` and
  the server resolves Looks from the DB; `{type:'taunt'}` → broadcast `{type:'taunt', id, look}`.

---

## 11. Server implementation notes (as built)

Files: `server/economy.ts` (tables, migration, mint, entitlements, equip/looks, salvage, cases,
strange, admin ops), `server/market.ts`, `server/trades.ts`, `server/economy-routes.ts` (REST),
admin routes in `server/admin.ts`, WS in `server/instagib-game.ts`, shared connection `server/sqlite.ts`.

- **Entitlements vs instances.** Cards, titles, announcer packs and the staff name colour are
  *entitlements*: an owned-def set computed live (`entitlementsFor`): defaults ∪ level-gated cards /
  announcers ∪ achievement titles (from career stats) ∪ `title.founder` (account created before the
  v3 deploy, `instagib_meta.econ_v3_at`) ∪ staff-only card/name/title (live from `is_admin`) ∪
  credit-priced cards/titles bought before the reset (`legacy_unlocked`, grandfathered). Nothing is
  minted for them. Everything else equippable is an instance.
- **Equip tokens.** `equipped_items` maps slot → token: an instance `uid`, or `def:<id>` for a
  virtual default / entitlement (`def:title.champion`, `def:card.ember`, `def:gun.stock`). `uid: null`
  clears the slot (→ stock default). Every read re-validates (an item that was listed / traded /
  salvaged / revoked silently drops out and the map is pruned).
- **Free rolls** open any *standard* case; the Vault (premium) needs credits.
- **Tier fallback.** Pools with no defs at a rolled tier fall to the nearest lower tier (then higher).
  `GET /api/cases` reports the EFFECTIVE odds (`odds`) and the configured ones (`nominalOdds`).
  With the Common finishes/beams added, every standard case now realises its nominal odds
  (100k-roll sim, Weapon: 60.4 / 24.6 / 10.1 / 3.5 / 1.2 / 0.3 %).
- **Market.** Fee `max(1, round(2%))` on listing (non-refundable); tax `max(1, ceil(10%))` burned on
  sale; floor `max(5, ceil(salvage × 1.5))` of the instance tier; ≤ 25 active listings. **List and buy
  both apply the trade gate** (level ≥ 5, ≥ 10 matches, account ≥ 24 h; errors `gate_level|matches|age`)
  and buying is capped at **5,000 ⛁ of purchases per rolling 24 h** (`daily_spend`, `need` = remaining),
  so alts can't funnel credits past the trade cap.
- **Trades.** Gates at offer *and* accept for both parties; max 10 pending outgoing per sender;
  credits per offer ≤ 5,000; 20 accepted trades / rolling 24 h and 5,000 credits / rolling 24 h
  per account, coins and things that came in together (`daily_credits`; `gains` in `server/trades.ts`, kept with the trade as
  `from_gain`, `to_gain`), looked at when it is accepted. Items are not escrowed (an offer whose item was listed/moved fails at accept as
  `offer_stale`). Expiry sweep every minute + lazily.
- **Origin** on the instance row is updated on transfer (`market` / `trade`); the full history is in
  `instagib_item_events` (mint / list / unlist / sale / trade / salvage / revoke).
- **New accounts** get 100 ⛁ + 1 roll (a second after their first finished match), through the same onboarding call as migrated ones, the
  moment they register (`createUser`).
- **Admin promotion** mints the staff instances (bound, origin `admin`); demotion revokes them.

### REST (all JSON; errors `{ ok:false, error }`, guest → 401, rate-limit → 429)
See §10 for routes. Shapes: `GET /api/inventory` → `{ items, equipped, looks, credits, freeRolls,
entitlements }`; `POST /api/inventory/equip {slot, uid|null}` → `{ ok, equipped, looks }`;
`POST /api/inventory/salvage {uids}` → `{ ok, credits, gained, removed }`; `GET /api/cases` (guests OK)
→ `{ cases: [{id,name,blurb,cost,premium,slots,odds,nominalOdds,pool,qualityOdds}], qualityOdds,
credits, freeRolls }`; `POST /api/cases/open {caseId, useRoll}` → `{ ok, item, tier, credits,
freeRolls, usedRoll }`; market list → `{ ok, listing, credits, fee }`, buy → `{ ok, item, price,
credits }`; `GET /api/market` → `{ listings, page, pageSize, total }` (listing = `{id, price, sellerId,
seller, createdAt, item, tier, suggested}`); `GET /api/trades` → `{ incoming, outgoing, history, gate }`.

### WS
- Client → server: `{type:'loadout', uids: string[]}` (uids or `def:<id>` tokens; unknown / foreign /
  unearned ones are dropped), `{type:'taunt'}`.
- Server → clients: `meta.players[i].looks` (a `Loadout`) plus the legacy per-slot fields derived from
  it; `{type:'taunt', id, look}` (to everyone in the room incl. the sender; `look` = the emote Look,
  with `e` = unusual effect). Kill broadcasts still carry `finisher` (the killer's finisher def id).
- Old per-slot messages (`hat`, `railColor`, …) are ignored except that they make the server re-read
  the account's persisted equipment.
- Taunts are ignored outside an `active` room (map vote / podium / dead players); verified with a scripted
  15-frag duel: a dead player's `taunt` is dropped, and match end credits the equipped Tracked item
  (`attrs.kills` = counted frags).
