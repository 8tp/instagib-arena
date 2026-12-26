# Architecture

How Instagib Arena fits together: the client engine, the authoritative game
server, the netcode (including lag compensation and the anti-cheat boundary),
and the wire protocol.

For the high-level "what is this / how do I run it," see the
[README](../README.md). For the original (partly aspirational) design rationale,
see [`instagib-arena-plan.md`](instagib-arena-plan.md).

---

## 1. Topology

```
                    ┌──────────────────────── browser ────────────────────────┐
                    │  React (menus / HUD / lobby)   Three.js (<canvas> world) │
                    │            src/InstagibClient.tsx + src/game/*           │
                    └───────────────┬───────────────────────────┬─────────────┘
                                    │ /api/stats (HTTP)          │ /ws/instagib (WS)
                                    ▼                            ▼
                    ┌──────────────────────────  Node server  ─────────────────────────┐
                    │  express: static dist/ + stats API        ws: authoritative game  │
                    │  server/index.ts → server/stats.ts        server/instagib-game.ts │
                    │                    → server/db.ts (SQLite)                          │
                    └────────────────────────────────────────────────────────────────────┘
```

- **Dev:** Vite serves the client on `:5173` and proxies `/api` + `/ws` to the
  Node server on `:8787`. One origin in the browser.
- **Prod:** the Node server serves the built client *and* both endpoints from a
  single port. Same origin.

The browser only ever sees one origin, so the client derives its WebSocket URL
straight from `window.location` (`ws[s]://<host>/ws/instagib`) — no env config.

---

## 2. Client engine (`src/game/`)

React owns the **menus, HUD, and lobby UI**. Three.js owns the **canvas world**.
The page is `main.tsx` (the front page and a first picture) → `Shell.tsx` (menu,
settings, account; no Three.js) → `InstagibClient.tsx` (a match, with the engine).
Each side page of the menu is a download of its own, made when it is opened.

| Folder | What is in it |
| --- | --- |
| `src/kit/` | The look: colors, sizes and the two faces (`tokens.css`, `type.css`), and every button, field, tab, page and question made of them. |
| `src/screens/` | The screens, drawn from props alone. `live/` gives them the server's data; `lab/` gives them samples. |
| `src/juice/` | Motion and sound on top of them. |

They meet at exactly one seam: `InstagibClient.tsx` mounts a `<canvas>`,
constructs a `Game`, and subscribes to a HUD listener for per-frame state
(health-free, so: ammo cooldown, frags, killfeed, medals, banners). All
hot-path state lives in plain objects and typed arrays — never React state — so
the 60–144 Hz render loop never triggers reconciliation.

Module map:

| Module            | Responsibility |
| ----------------- | -------------- |
| `game.ts`         | The main loop. Owns the scene, camera, match state, HUD/medal orchestration, and the net client. Entry point for everything. |
| `player.ts`       | The local player: a **kinematic capsule** character controller (not a physics rigid body). |
| `locomotion.ts`   | The movement math: ground friction/accel, Quake-style **air acceleration** (capped projection onto wishdir), dash, double-jump, wall-jump. |
| `weapon.ts`       | Railgun: cooldown, client-side hitscan ray, tracer/impact spawning. |
| `map.ts`          | Builds the rendered arena from a map's boxes + its look: lightmap bake, merged per-slot meshes, trim, dressing. |
| `arena-map-data.ts` | **THREE-free.** The map registry (`MAPS`, `mapById`) and the `ArenaMap` type. Each arena's collision boxes, bounds and hand-placed spawns live in `maps/<id>.ts`, authored with the helpers in `maps/kit.ts` (`shell`, `B`, `steps`, `sym`, tagged boxes). |
| `world/looks/<id>.ts` | Each map's look: procedural texture recipes, baked light rig, per-tag slots/tints, floor inlays, skyline, sky, fog, exposure. `world/themes.ts` maps ids to looks; `world/theme-kit.ts` holds the types + light helpers. |
| `water/`          | Deep End's pool. `tide.ts`, `pool.ts` and `physics.ts` (**THREE-free**: the water level as a function of match time, and swimming) are shared by the player, the bots and the tests; `view.ts` and the shaders load only on a map with a pool; `shade.ts` also has them in a plain form for computers without a graphics chip (`plainWater`, chosen in `settings/gfx-auto.ts`); `sfx.ts` names the sounds. Nothing is sent over the network: every client reads the same match clock. |
| `spawns.ts`       | **THREE-free.** Which spawn a player gets and which way they face: one rule for the server, solo play and bots. |
| `duel-starts.ts`  | **THREE-free.** The two places a duel opens from (`ArenaMap.duel`), out of sight of each other. Used by the server until the match goes live; after that `spawns.ts` decides. |
| `hill/`           | King of the Hill. `hills.ts` (where they are; chosen with `scripts/hill-sim.ts`, which plays whole matches with bots), `rules.ts`, `spawning.ts` (never in sight of one), `bots.ts`, `worth.ts` (XP) and `wire.ts` are shared with the server; `client.ts`, `marker.ts` and `pointer.ts` draw it. A new map needs three to five hills here (`tests/hill.test.ts` asks). |
| `floors.ts`       | **THREE-free.** How far a step carries on each floor (`ArenaMap.floors`: box tag to a factor, 1 = everywhere else). Bots hear it (`bot-brain.ts`) as players do (`sfx/floor-ears.ts`). Only Overdue has such a table. |
| `arena-data.ts`   | **THREE-free.** Server view of the maps (bounds + spawns, derived from `MAPS`), the map pools, vote constants, room-code length — the table both client and server read. |
| `constants.ts`    | **THREE-free.** Tunables: frag limit, cooldowns, speeds, eye height, sensitivity defaults, keybinds. |
| `types.ts`        | **THREE-free.** Shared structural types (`Vec3`, `AABB`, …). |
| `net.ts`          | Client netcode: the `LobbyClient`, snapshot buffering, and **interpolation** of remote players against a delayed render clock. |
| `remote-player.ts`| A remote avatar: skinned model, interpolated transform, nameplate. |
| `bots.ts`         | Offline bot body: model, animation, cosmetics, respawn; wraps a `BotBrain`. Offline only — bots have map geometry; the online server does not. |
| `bot-brain.ts`    | **THREE-free.** Bot AI: perception (view cone + LOS, hearing gunfire/footsteps, memory, spawn reads), human-like aim (smoothed crosshair chasing a lagged *perceived* target), nav-driven movement with real jumps/boosts, combat strafing and repositioning, per-difficulty skill (`BOT_DIFFICULTY` in `constants.ts`). |
| `bot-nav.ts`      | **THREE-free.** Per-map nav graph built from the boxes (standing nodes; walk / jump / double-jump / boost / drop links; core component; per-node visibility → power positions), A*, box spatial index, spawn helpers. QA headless with `npm run bots:sim`. |
| `audio.ts`        | The match's sound: owns the AudioContext, routes effects (`sfx/`) and announcer lines (`announcer/`), and exports `audio` for other modules. See `docs/audio.md`. |
| `effects.ts`      | Tracers, impacts, muzzle flashes, hit sparks. |
| `renderer.ts`     | WebGL renderer + environment setup. |
| `textures.ts`     | Procedural texture generation. |
| `medals.ts`       | Kill chains, streaks and one-off medals; which of them the announcer says. |
| `input.ts`        | Pointer lock, mouse-to-yaw/pitch with raw-input + cm/360 sensitivity, keybind resolution. |
| `cosmetics.ts`    | **THREE-free.** The single cosmetic manifest — every kill-effect / rail-colour / hat / unusual / card / emote, its rarity + unlock source, and the cross-slot helpers (`slotOf`, `defaultUnlockedIds`, `levelGrantsAt`) the progression backend reads. |
| `progression.ts`  | **THREE-free.** XP curve + level math shared by client (XP bar) and server (level grants). |
| `challenges.ts`   | **THREE-free.** Daily/weekly challenge definitions + period keys. |
| `hats.ts`         | `WornHat`: a glTF hat seated on the model's `mixamorigHead` each frame (auto-fit, world-follower) + the "unusual" additive particle effects. |
| `emotes.ts`       | Procedural emote poses (`buildEmoteRig` + `applyEmote`): whole-body transforms + arm-bone overrides layered on the idle clip. Shared by the results + the Locker preview. |
| `intros/`         | What opens the play of the game. `defs/` (one file each: the robot's clip, the camera, the light, what is built), `stage.ts` plays one, `lens.ts` draws it (low graphics: straight onto the canvas), `show.ts` adds a robot in somebody's clothes, `match.ts` has it ready when a match ends: rehearsed behind the loading screen or in the countdown, a little per frame, else the plain opening. The Locker and the Market play them through `src/screens/stage/intro.ts`. |
| `character-preview.ts` | `CharacterPreview`: the Locker's live 3D loadout viewer (soldier + hat/unusual + emote + showcase rail beam → kill burst), one focused view per tab. |

The three **THREE-free** modules are the contract between client and server: the
server imports `constants`, `arena-data`, and `types` directly and never pulls in
a renderer.

A match that is loading has the connection to itself. `src/downloads.ts` decides that: the
client's code and the arena's lightmap go first (`comesFirst`, `useGoFirst`), while sounds, the
menu's scenery and the big loading picture go through `whenQuiet`: they stop when Play is
pressed and go on when the arena stands. Anything new that can wait belongs in `whenQuiet` too.

---

## 3. Movement model

Movement is the skill ceiling, so it is hand-rolled rather than handed to a
physics engine. The player is a kinematic capsule:

- **Ground:** friction then acceleration toward `wishdir`, capped at run speed.
- **Air:** acceleration is applied as a *projection* of `wishdir` onto velocity
  with a separate air cap — the classic Q3 trick that lets strafe-jumping
  accelerate you past straight-run speed.
- **Dash:** an impulse along the input direction on a cooldown.
- **Jumps:** ground jump + a limited number of air jumps; **wall-jump** when
  touching a wall.

The same tunables (`constants.ts`) feed both the client controller and the
server's sanity checks, so honest movement never trips anti-cheat.

---

## 4. Netcode

### Connection & clock

On connect the server sends `welcome { clientId, serverTime }`. The client
periodically `ping { ts }` / receives `pong { ts, serverTime }` to estimate RTT
and align to the **server clock**, trusting the lowest-RTT of the last 8 pongs
(the least-queued, most symmetric sample) and slewing toward it. Everything
time-related (snapshot interpolation, lag-comp rewind) is expressed in
server-clock milliseconds.

### Snapshots & interpolation

The server broadcasts a `state` snapshot at **64 Hz** to every occupied room as
a **binary frame** (`src/game/netcodec.ts`): positions/angles quantized to i16
(3.9 mm / ~0.005° steps), the player as a one-byte seat number, frags/deaths/invuln/ping
in one or two bytes each — ~15 bytes per player per tick, no `JSON.parse` on the hot
path. (A client that does not say `seats` in its `hello` is from before and gets the older
frame: the same values with the whole id, 27 bytes.) Slow-changing identity
(name, team, cosmetics, badges) rides a separate **`meta` channel** sent only
on change, so the per-tick row is all numbers.

The client buffers snapshots and **renders remote players in the past** by a
**ping-aware** interpolation delay: each snapshot's *age on arrival*
(estimated server now − its timestamp, measured in the same clock the delay is
applied in, so clock-estimate error cancels) goes into a ~4 s window; the
target is the window's 3rd-largest age + one snapshot interval + 10 ms,
clamped to 55–220 ms. The applied delay moves toward the target at a bounded,
asymmetric rate (rises ≤ 4 %, falls ≤ 2 % playback speed), so the render clock
never wobbles with arrival timing — the failure mode of the earlier EMA-driven
buffer. A 20 ms-ping player renders remotes ~50 ms closer to real time than
the old fixed 110–170 ms; a 150 ms-ping player no longer underruns.
`?interp=fixed` restores the fixed, roster-scaled schedule. On buffer underrun
(loss / a stall) remotes **dead-reckon** from their last velocity for up to
120 ms instead of freezing. The local player is **not** interpolated — it's
simulated immediately for responsiveness.

Both hot messages cross a **transport seam** (`sendUnreliable` /
`onUnreliableBytes`) rather than touching the WebSocket directly. Today the
seam is backed by the same WS; it exists so an unreliable datagram transport
(WebTransport/QUIC — see `docs/NETCODE-UDP-PLAN.md`) can carry them without
touching game code. Snapshots are idempotent absolute state, so a lost or
reordered frame is simply skipped.

### Position updates

The client uploads `pos` every sim tick (**64 Hz**) as a 26-byte binary frame
(`BIN_POS_TICK`) that carries the pose **and the client's sim tick**. That tick
is the point: the client steps its sim inside `requestAnimationFrame`, so on a
60 Hz display every ~16th frame flushes two uploads together, 144 Hz alternates
~14/21 ms gaps, and any hitch flushes several at once. Stamped by *arrival*,
each flush read as "no time passed, then a jump" and every viewer saw that
player micro-stutter even at 20 ms ping (and the speed clamp, dividing by the
arrival gap, dropped real movement). Stamped by *tick*, samples sit exactly
15.625 ms apart on the sender's own timeline whatever the frame pacing or the
network did.

With a controller 8 more bytes follow: where the right stick was since the last
one. `server/stick-check.ts` compares them with the view ([controllers.md](controllers.md)).

The server plays each sender's timeline back at `now − playout`, where
`playout` covers the 95th percentile of that sender's recent arrival lateness
(~2.5 s window) + half a tick, slewed at bounded asymmetric rates. Rare late
bursts (a sender's GC pause) are bridged by ≤ 48 ms of extrapolation instead
of raising everyone's view of that player; clients send one unchanged pose
before going quiet, so a stop is always zero velocity and extrapolation can't
coast past it. A `HOLD` flag marks gaps where sends were skipped because
nothing changed. Anti-speedhack, on a monotonic arrival clock: the speed
clamp's dt is the claimed sim dt but never more than the real time since the
last accepted upload + 50 ms (banked time can't be spent in one blink), and the
sim clock may not run ahead of its lead baseline by more than 250 ms (a
persistent overrun re-seeds rather than freezing an honest player). Uploads are
sanity-checked (finite, in-arena coordinates, bounded angles wrapped in closed
form, a u32 tick). Legacy `BIN_POS` uploads (no tick) still use the older
arrival-time resampler.

The resampled-and-quantized pose is what goes into BOTH the snapshot and the
lag-comp **position history** — so what a shooter renders and what the server
rewinds to are equal *by construction*.

Harnesses: `scripts/netcode-jitter.ts` (uplink smoothness, legacy vs tick
stamping, emulated frame pacing/hitches/jitter), `scripts/netcode-view.ts`
(end-to-end through the real `NetClient`, emulated downlink stalls),
`scripts/netcode-stress.ts` (server load), `scripts/netcode-load.ts`.

---

## 5. Server authority & lag compensation

The server decides **every hit**. The client never reports a kill — it reports a
*shot ray*.

When a player fires, the client sends:

```
shoot { ox, oy, oz,  dx, dy, dz,  maxDist?,  renderTime? }
```

- `o*` — ray origin (the shooter's eye), `d*` — ray direction (normalized server-side).
- `maxDist` — the distance at which the shot hit a **wall** on the client. The
  server owns no map geometry, so the client supplies this wall cap; the server
  only needs to know "the ray was occluded at this range."
- `renderTime` — the server-clock time the shooter was *displaying others at*
  (i.e. the interpolation delay). This is the key to lag comp.

The server then, for the shooter's room:

1. **Rewinds** every other player to `renderTime` by interpolating their
   position history — reconstructing what the shooter actually saw.
2. Builds each rewound player's **AABB hitbox** (`PLAYER_RADIUS` × `PLAYER_HEIGHT`)
   and raycasts the shot against them.
3. Takes the **nearest** hit inside `maxDist` (so walls still block) and resolves
   a kill — headshot if the hit Y is in the top fraction of the box.

A kill broadcasts `kill { killerId, victimId, headshot, victimPos, respawnPos }`;
the victim is respawned server-side with brief spawn invulnerability. Reaching
the frag limit opens the end-of-match map vote.

This is why online play has **no bots**: bots need map geometry to navigate, and
the server intentionally has none.

---

## 6. Anti-cheat boundary

Because the server is authoritative for hits and score, a modified client is the
threat model. The server is *geometry-free*, so anti-cheat is distance/rate
based rather than occlusion based:

- **Fire-rate gate** — shots faster than the railgun cooldown (minus a small
  jitter tolerance) are dropped.
- **Shot-origin sanity** — the ray origin must be within a few meters of the
  shooter's authoritative server-side eye, so a modified client can't place the
  origin flush against a victim and fire "through" walls.
- **Speed clamp** — `pos` updates implying faster-than-possible movement are
  rejected (they'd otherwise poison both the broadcast snapshot and the
  lag-comp rewind buffer).
- **Rewind clamp** — a shot may only rewind targets so far into the past, so a
  spoofed `renderTime` can't resurrect long-dead positions.
- **Message-rate flood guard** — a socket exceeding an inbound message budget per
  second is closed.

These make modified clients *bounded*, not impossible — stats are explicitly
unranked and best-effort.

---

## 7. Rooms, lobby & map voting (`server/instagib-game.ts`)

Every match is a **Room**. A socket is either a **lister** (browsing the lobby)
or **in** exactly one room. Each room has a **mode** (`ffa` | `duel` | `tdm` | `hill`)
chosen at create/quick-match time (its **home** mode; a vote can play another one); the mode drives capacity and the win
condition, evaluated server-side after every kill:

- **FFA** — first player to `MATCH_FRAG_LIMIT` ends the match → map vote.
- **Duel** — capacity 2. A single continuous 1v1 race: first to
  `DUEL_FRAG_LIMIT` ends the match → map vote (no rounds, no between-round
  pauses). A mid-match leave forfeits to the survivor. **Ranked Duel** reuses
  this exact format (a room with `isRanked`), five-minute clock and overtime
  included, but ends in an Elo update + room dissolve instead of a vote. Leaving,
  or a dropped connection that isn't back in 20 s, is a loss, but only to somebody
  who is there: if both go, the match has no result (`settleQuit`). Every way out
  has a case in `tests/ranked-ways-out.test.ts`.
  - **Queue** (`server/ranked-queue.ts`, no sockets in it): a place belongs to the
    account and goes along into other matches, watching and training. Two who fit get
    `ranked-found` and ten seconds for Ready and one struck map; the maps are those of
    `RANKED_MAP_POOL` that both clients can draw. Not ready twice in a row costs 30 s.
    A client says `ranked-queue { ready: true }` if it can show the question; an older
    one counts as ready and only queues from the menu. After the match the same
    question comes once more, with `rematch: true`.
  - **In the client** `src/game/ranked-line.ts` holds where the player stands, whatever
    connection is open; a page reads it with `useRanked()`. `src/use-ranked.ts` has the
    keys, the sound and the way from any match into the ranked one.
  - **Rating**: `recordRankedResult` in `server/db.ts`. Five placement matches with
    bigger steps, and nobody sees a rating, rank or place before the fifth. The same two
    again on one day count ½, ¼, then nothing (`server/ranked-pairs.ts`).
  - **Seasons** are those of the cases (`CURRENT_SEASON`). The first start with a new one
    keeps what everybody reached, moves the ratings halfway back to 1000 and gives a
    title for ten matches or more (`server/ranked-season.ts`).
- **Duel with a friend**, unrated (`server/friend-duel.ts`, `src/game/friend-duel.ts`):
  `duel-ask` by name, a minute for `duel-reply`, and a yes makes a private duel and
  calls both into it from wherever they are. No answer, appearing offline, no friend and
  no such name all look the same to the one who asks.
- **TDM** — players are balanced onto two teams on join (`team` index 0/1).
  Friendly fire is rejected in `handleShoot`; the first team whose summed frags
  reach `TDM_FRAG_LIMIT` wins (the win rides `vote-start` as `winnerTeam`).
- **King of the Hill** (`hill`) — one marked place at a time, for 45 s; the next
  one shows for the last 10. Every full second that one side is alone on it is a
  point, kept in the same field as frags. Everyone for themselves up to five
  fighters, two teams from six, dealt when the match starts. Rules, places and
  spawns: `src/game/hill/` (**THREE-free** except `client.ts` and `marker.ts`);
  `server/hill.ts` runs them, solo play runs the same ones. The `hill` message
  goes out when something about it changes, never with a snapshot.

- **Quick-match** drops you into the fullest joinable public room, or makes one.
- **Create** makes a public ("Custom Lobby") or private (invite-code) room.
- **Join** enters a room by id/code; fails with `join-failed { reason }` if it's
  gone or full.

Lobby listers receive `rooms` updates (public, occupied rooms only). When a
player reaches the frag limit the room enters a **vote**: `vote-start` ships a
ballot of maps (excluding the current one), the third of them with another mode
(`server/ballot.ts`: the hill in every room but duels, free-for-all in a hill
room), so nobody has to leave their room to play it; players `vote { mapId }`;
`vote-update` streams the tally; `vote-result` picks the winner (random on ties),
resets the scoreboard, and repositions everyone onto the new map after a short
breather. Empty rooms are reaped on a grace timer (longer for never-joined
invite rooms so a shared code doesn't race a reap).

---

## 8. Wire protocol summary

**Client → server:** `hello` · `list` · `create` · `quickmatch` · `join` ·
`leave` · `vote` · `pos` · `ping` · `shoot`
(`create` and `quickmatch` carry a `mode` — `ffa` | `duel` | `tdm` | `hill`; `hello`
says which later modes a client knows, so an old one never gets into a hill room.)

**Server → client:** `welcome` · `rooms` · `created` · `matched` · `joined` ·
`join-failed` · `peer-joined` · `peer-left` · `state` · `kill` · `respawn` ·
`vote-start` · `vote-update` · `vote-result` · `round` · `hill` · `pong`
(`welcome` carries `noHall` where the games hall and the case battles are closed, see
`docs/casino.md`; `joined` carries `mode`/`team`/`roundsToWin`; `state` players carry `team`;
`vote-start` carries `winnerTeam` for TDM; `round` is the Duel between-round
reset with the round tally.)

The wire format is JSON. (The original plan called for a hand-packed binary
snapshot path; JSON is what ships today and is comfortable at the current snapshot
rate — see the plan doc for the binary-protocol notes if you want to revisit it.)

---

## 9. Stats subsystem

`/api/stats` (Express, `server/stats.ts`) is auth-free:

- First request mints a random id into an `httpOnly`, `SameSite=Lax` cookie
  (`igpid`); subsequent requests carry it back. No login, no external provider.
- `GET` returns the player's aggregate stats; `POST` records one match.
- Reported integers are **clamped** server-side, then applied as an **atomic
  SQL upsert** (`column + delta`, with `max()` for bests) in `server/db.ts`, so
  concurrent submits can't clobber each other.

The store is a few SQLite tables created on first import — no ORM, no migrations
(additive columns are added via guarded `ALTER TABLE`). It lives under `DATA_DIR`
(default `./data`).

**Progression** rides the same cookie + table. `POST /api/stats` derives XP from
the clamped delta (curve `floor(100·n^1.5)`), grants level-gated unlocks + credits,
and returns `xpGained` / `level` / `leveledUp` / `newUnlocks` / `creditsGained`.
`GET /api/profile` returns level / XP / credits / unlocked + equipped cosmetics;
`POST /api/equip`, `/api/shop/buy`, `/api/shop/open-case`, and `/api/challenges*`
manage the Locker + daily/weekly challenges. Definitions live in the THREE-free
`src/game/cosmetics.ts` manifest (no DB rows for cosmetic definitions). In MP the
`igpid` cookie also rides the WS upgrade so the game server can **ownership-check**
cosmetic equips.

`GET /api/leaderboard?sort=kills|wins|accuracy|kd&window=all|weekly|daily&limit=N`
(`server/leaderboard.ts`) — one prepared statement per (sort × window), no user
input reaching SQL. `all` reads `instagib_stats`; `weekly`/`daily` read
`instagib_period_stats` (buckets keyed `d:YYYYMMDD` / `w:<Monday>`, upserted on
online matches only). It pins the caller's own rank, floors the accuracy board at
≥5 games and K/D at ≥100 kills, and only surfaces players with `total_games > 0`. To keep the board from
being trivially inflated, `POST /api/stats` is rate-limited (a dependency-free
in-memory sliding window: ~30 submits per identity per minute, keyed by the player
cookie or IP).
```
