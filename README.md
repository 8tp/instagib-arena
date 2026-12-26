<div align="center">

# ⚡ Instagib Arena

**One railgun. One shot. One kill.**

A browser-based, server-authoritative instagib FPS.<br/>
No health bars, no loadouts — the whole game is **aim and movement**.

<a href="https://instagib.win"><strong>▶ &nbsp;PLAY NOW — instagib.win</strong></a><br/>
<sub>free · no download · no install · optional account</sub>

<br/>

[![CI](https://github.com/8tp/instagib-arena/actions/workflows/ci.yml/badge.svg)](https://github.com/8tp/instagib-arena/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-end_to_end-3178c6.svg)](tsconfig.json)

<br/>

<img src="public/cover.webp" alt="Instagib Arena, an instagib FPS in the browser" width="720" />

<sub>Raw **Three.js** rendering · **64 Hz binary netcode** with lag compensation · one **Node** process (Express + `ws` + SQLite)</sub>

</div>

---

## Features

- **One-shot railgun.** No health, no armor, no other weapons. Pure duel of aim + movement.
- **Fast movement.** Strafe-jump acceleration, air control, double-jump, wall-jump, a directional dash, and a boost off any floor or wall close by.
- **Game modes.** Free-for-all, **Team Deathmatch** (Red vs Blue), **King of the Hill**, **Duel** (1v1) and **Ranked Duel** (Elo, needs an account). Bots keep public rooms going until people join.
- **Server-authoritative multiplayer** with serious netcode (see [below](#the-netcode)):
  - Lag compensation — the server rewinds every target to the shooter's render time before raycasting hitboxes. What you saw is what you hit.
  - 64 Hz binary snapshots, clock sync, ping-aware interpolation of the other players, dead-reckoning through packet loss.
  - Anti-cheat: fire-rate gate, shot-origin sanity, horizontal **and vertical** speed clamps, message-rate flood guard, and an **aim outlier watch** that writes a note for a person to look at. It never touches the match.
  - **Reconnect / session resume** — a mid-match drop holds your slot + score for a grace window.
- **Rooms & lobby.** Quick-match, open matches anyone can join or watch, and private matches with a link. After a match: the last kill and the play of the game, everybody's robot on the map just played, and a **vote** for the next map.
- **The Drive-in.** A place without a score, always open from the menu, for 32 people at a time: a playground of roofs and cars, a course against the clock, third person, trades face to face, and your own car to sell from ([`docs/hub.md`](docs/hub.md)).
- **Games hall and case battles.** Games of chance at the Drive-in, played with coins earned in the game: the server draws everything, every past round can be checked in the browser, and there is a limit for each day. No money goes in or out. `CASINO=off` closes both ([`docs/casino.md`](docs/casino.md)).
- **Weekly challenge.** Every Monday another task in the training range, the same for everybody, with as many tries as you like. The best medal pays credits once.
- **Progression.** XP, levels, credits, achievements, daily and weekly **challenges**, and a bonus for the first win of the day. A guest keeps what they earn for 30 days after their last visit; signing up turns the guest into an account.
- **Items.** Four robots, hats, guns, dyes, rail colors, kill effects, emotes, player cards and intros for the play of the game, from levels, cases, a market and trades, and from the **Top Shelf**: things one has to earn before one can buy them. Coins are earned in the game and can't be bought. Purely visual, never an advantage. Checked server-side.
- **Events.** Rush hour (every day, double coins for an hour), a double XP weekend every second week, and what staff put on: a coin day, the map of the week, a hill night. They count for everybody who is online.
- **Offline play.** Matches against bots that see, hear and aim like people, at the difficulty you choose, and a **training range** with nine drills.
- **Juice + feedback.** Killcams, medals, an announcer with several voice packs, hit markers, and a crosshair you can change.
- **Leaderboards.** All-time, weekly and daily, for accounts.
- **Friends.** See who is on, join them, invite them.
- **Accessibility.** Reduced effects (no shake, no flashes), captions for the announcer, a screen-reader live region, a bright-enemy aid, every key can be changed, UI scaling.
- **Admin dashboard** (`/admin`). KPIs, activity and retention, matches and players, and an inbox for the feedback sent from inside the game.

---

## The netcode

The hot path is engineered like a real arena shooter, not a tech demo. The
short version:

| Piece | How it works |
| --- | --- |
| **Tick rates** | Client sim, position upload, and server snapshots all run at **64 Hz**. Hits are event-driven and sub-tick. |
| **Binary wire** | The two hot messages are hand-packed binary ([`netcodec.ts`](src/game/netcodec.ts)): state rows quantize position to i16 (3.9 mm) → **~30–35 B/player/tick**; everything rare stays JSON. |
| **State/meta split** | Per-tick snapshots carry only numbers; identity + cosmetics ride a separate `meta` channel sent **only on change**. |
| **Anti-alias resample** | The server resamples every player's received positions to one consistent instant (per-sender adaptive lag, 20–180 ms) before snapshotting — and records **the same pose** into lag-comp history, so render == rewind *by construction*. |
| **Lag compensation** | Shots carry the shooter's `renderTime`; the server rewinds every hitbox to exactly what was on the shooter's screen (favor-the-shooter). How far back a shot may reach is capped by what the server itself measured for that player, and never more than 500 ms ([`rewind-cap.ts`](server/rewind-cap.ts)). |
| **Interpolation** | The delay follows each client's own latency: 55 to 220 ms, from the age of the last 4 s of snapshots, and it moves so slowly (at most 4 % of playback speed) that nobody sees it. Dead-reckoning covers brief loss. |
| **Transport** | WebSocket with Nagle off + backpressure-aware sends, behind a **transport seam** that's ready for QUIC datagrams — a WebTransport channel is built and E2E-tested, gated on UDP ingress ([the plan](docs/NETCODE-UDP-PLAN.md)). |
| **Headroom** | The 64 Hz loop holds **1200 simulated clients** on one core ([`scripts/netcode-stress.ts`](scripts/netcode-stress.ts)); `loopLagMs` on `/api/live` is the always-on event-loop health gauge. |

Deep dives: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ·
[`docs/NETCODE-UDP-PLAN.md`](docs/NETCODE-UDP-PLAN.md) ·
[`docs/NETCODE-TCP-LOAD.md`](docs/NETCODE-TCP-LOAD.md)

---

## Tech stack

| Layer        | Choice                                                              |
| ------------ | ------------------------------------------------------------------ |
| Rendering    | [Three.js](https://threejs.org) (imperative, single `<canvas>`)    |
| Client app   | React 19 + React Router, bundled by [Vite](https://vitejs.dev)     |
| Styling      | Tailwind CSS v4                                                     |
| Game server  | Node.js + [`ws`](https://github.com/websockets/ws), run via `tsx`  |
| HTTP / API   | Express (static client + stats/auth/admin APIs)                     |
| Store        | SQLite via `better-sqlite3` (no ORM, no migrations)                |
| Language     | TypeScript end to end                                               |

No game engine, no networking library, no framework on the hot path — the
interesting parts are all in this repo.

---

## Quick start

**Prerequisites:** Node **24 LTS** (the build/toolchain needs it). With
[`fnm`](https://github.com/Schniz/fnm) or `nvm`, e.g. `fnm use 24`.

```bash
git clone https://github.com/8tp/instagib-arena.git
cd instagib-arena
npm install
npm run dev
```

`npm run dev` runs two processes together (via `concurrently`):

- **Vite** dev server on <http://localhost:5173> — the client, with HMR.
- **Game server** on `:8787` — the WebSocket game + APIs.

Vite proxies `/api` and `/ws/instagib` to the game server, so the browser always
talks to a **single origin** — exactly like production. Open
<http://localhost:5173> and press **Play**.

You can also run them separately: `npm run dev:web` and `npm run dev:server`.

### Production

```bash
npm run build      # vite build -> dist/
npm start          # NODE_ENV=production tsx server/index.ts
# or both at once:
npm run serve
```

In production the **single Node server** (default port `8787`) serves the built
client from `dist/`, the APIs under `/api`, and the game socket at
`/ws/instagib` — all on one port. Put any TLS terminator / reverse proxy /
CDN in front of it; the WebSocket rides the same origin. See
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the Railway + Cloudflare setup
the live site runs on.

---

## Controls

| Input              | Action                              |
| ------------------ | ----------------------------------- |
| Mouse              | Aim                                 |
| Left click         | Fire (one shot, one kill)           |
| `W` `A` `S` `D`    | Move                                |
| `Space`            | Jump, again in the air: double-jump, held: hop |
| `Shift`            | Dash (directional, on a cooldown)   |
| Right click        | Boost off a floor or wall close by  |
| `Space` at a wall  | Wall-jump                           |
| `Tab`              | Scoreboard                          |
| `Esc`              | Release mouse / open the menu       |

All keybinds, mouse sensitivity (cm/360), FOV, crosshair, and volumes are
configurable in the in-game **Settings** menu and persist in `localStorage`. The moves with their
numbers: [instagib.win/movement](https://instagib.win/movement).

Or play with a controller, in every menu and match: [`docs/controllers.md`](docs/controllers.md).

---

## Game modes

| Mode | Players | Win condition |
| ---- | ------- | ------------- |
| **Free-for-all** | up to 8 | First to 25 kills, or to 15 when only two or three play. |
| **Team Deathmatch** | up to 8 | Red vs Blue, no friendly fire. First team to 40 kills. |
| **King of the Hill** | up to 8 | Alone on the marked spot: a point a second, and it moves. |
| **Duel** | 2 | First to 15 kills. |
| **Ranked Duel** | 2 | First to 15 kills, for Elo. Needs an account; leaving forfeits. |

Every match also ends after five minutes: the leader wins, and in a tie the next kill does.
The limits live in `src/game/constants.ts`, shared by the client and the server; how a match ends is
in `server/match-rules.ts`.

---

## Configuration

Set these in your process manager or shell. All are optional; the ones that matter first:

| Variable        | Default            | Purpose                                                        |
| --------------- | ------------------ | -------------------------------------------------------------- |
| `PORT`          | `8787`             | Port the Node server listens on.                               |
| `HOST`          | `0.0.0.0` (prod)   | Bind address.                                                  |
| `DATA_DIR`      | `./data`           | Directory for runtime data (the SQLite DB).                    |
| `DATABASE_PATH` | `./data/instagib.sqlite` | Explicit DB file path (overrides `DATA_DIR`).           |
| `APP_BASE_URL`  | _(unset)_          | Production WebSocket origin allow-list. When set, only browsers loading the app from this origin may open the game socket. Unset = same-origin only. |
| `ADMIN_USERNAMES` | _(unset)_        | Comma-separated account names auto-promoted to admin.          |
| `TRUST_PROXY_HOPS` | `1` on Railway, else `0` | How many proxies in front of the server to believe about addresses. |
| `SERVER_BOTS`   | `on`               | Bots in public rooms; `off` turns them off.                    |
| `CASINO`        | `all`              | Where the games hall and case battles are open: `all`, `site` (not for who plays on Wavedash) or `off`. Where they are closed, the guide and "What's new" don't mention them. |
| `SOUNDS_FROM`   | _(unset)_          | Where the build gets the recorded sounds ([`docs/audio.md`](docs/audio.md)). |

The full list, with what each one is for: [`.env.example`](.env.example).

---

## Project structure

```
instagib-arena/
├─ index.html             # Vite entry
├─ src/
│  ├─ main.tsx            # React root + router
│  ├─ pages/Landing.tsx   # the front page
│  ├─ Shell.tsx           # /play: the menu first, the game behind it
│  ├─ InstagibClient.tsx  # the game client: canvas mount, match, menus
│  ├─ screens/            # every screen of the menu, the match and the results
│  ├─ kit/                # buttons, type, colors, symbols
│  ├─ juice/              # motion of the menu
│  ├─ economy/            # items, cases, market, trades (client side)
│  ├─ AdminDashboard.tsx  # /admin
│  └─ game/               # the Three.js engine (framework-agnostic)
│     ├─ game.ts          #   main loop
│     ├─ player.ts        #   movement: strafe-jump, dash, boost, wall-jump
│     ├─ weapon.ts        #   railgun + hitscan
│     ├─ maps/, world/    #   the maps, and how each one looks
│     ├─ net.ts           #   client netcode: interpolation, clock sync
│     ├─ netcodec.ts      #   binary wire codec (shared with the server)
│     ├─ bots.ts, bot-*.ts #  bots (offline and on the server)
│     ├─ replay*.ts       #   replays: recorder, codec, cameras, viewer
│     ├─ training/        #   the training range and its drills
│     ├─ character/, wearables/, gun/, items/
│     └─ …
├─ server/
│  ├─ index.ts            # http + express static + /api + WS upgrade routing
│  ├─ instagib-game.ts    # authoritative game server (rooms, lag comp, anti-cheat)
│  ├─ match-rules.ts      # how a match ends, per mode
│  ├─ db.ts               # better-sqlite3 store
│  ├─ auth.ts, guests.ts, account-delete.ts, addresses.ts
│  ├─ economy.ts, market.ts, trades.ts, friends.ts
│  ├─ stats.ts, leaderboard.ts, ranked.ts, challenge.ts, achievements.ts
│  ├─ admin.ts, feedback.ts
│  ├─ seo-pages.ts        # the pages a search engine reads: guides, maps, privacy, terms, sitemap
│  └─ pages/              #   their texts
├─ tests/                 # one file per subject, `npm test`
├─ scripts/               # load tests, bot simulation, sounds, page dates
├─ public/                # fonts, pictures, robots.txt
└─ docs/                  # architecture, netcode, operations (see below)
```

The modules under `src/game/` that the server imports are deliberately Three.js-free: the server
owns spawns, tunables and the wire format without pulling in a renderer.

---

## Documentation

| Doc | What's inside |
| --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How the pieces fit: engine modules, netcode, lag compensation, anti-cheat boundary, wire protocol. |
| [`docs/NETCODE-UDP-PLAN.md`](docs/NETCODE-UDP-PLAN.md) | The TCP head-of-line ceiling and the WebTransport/QUIC migration (phases, status, host constraints). |
| [`docs/NETCODE-TCP-LOAD.md`](docs/NETCODE-TCP-LOAD.md) | Load-harness methodology + the baselines the netcode is held to. |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Production setup: Railway origin + Cloudflare CDN in front. |
| [`docs/ADMIN-METRICS-API.md`](docs/ADMIN-METRICS-API.md) | Token-gated read-only metrics API for dashboards/monitoring. |
| [`docs/progression.md`](docs/progression.md) | XP / levels / credits / unlock design. |
| [`docs/economy.md`](docs/economy.md) | Items, cases, market, trades, the Top Shelf and events. |
| [`docs/hub.md`](docs/hub.md) | The Drive-in: every message, trades face to face, cars, case battles. |
| [`docs/casino.md`](docs/casino.md) | The games hall: rules, pay tables, fairness, limits. |
| [`docs/audio.md`](docs/audio.md) | Sounds and voices: how they work, where they come from. |
| [`docs/privacy-facts.md`](docs/privacy-facts.md) | Every promise on the privacy page, and the code that keeps it. |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Where this is going. |
| [`docs/WAVEDASH.md`](docs/WAVEDASH.md) | The Wavedash build, sign-in and invites. |
| [`docs/distribution-kit.md`](docs/distribution-kit.md) | Portals: what each one asks for, what we have, what is missing, and the texts and pictures. |
| [`docs/instagib-arena-plan.md`](docs/instagib-arena-plan.md) | The original design doc (some of it aspirational). |

---

## Accounts and privacy

Accounts are **optional**. You play as a guest, and can sign up with a name and a password; an email
address is optional too. What the game stores, for how long and who else sees it is on
[instagib.win/privacy](https://instagib.win/privacy).

Online matches are scored by the server, and only they count for the leaderboards, career stats and
rank. Matches against bots on your own computer are reported by the client: they give a little XP, up to
a limit per day, and nothing else. A weekly run is played again on the server, which works out the
result itself.

---

## Audio assets

Most effects are **synthesized** with the Web Audio API at runtime; a few short
recorded effects and the announcer's voice packs are files that are **not in this
repository** (`npm run sounds` puts them in place; the game runs without them). How it all works,
what was made with what, and how to regenerate it: [`docs/audio.md`](docs/audio.md).
The sound files have their own terms, in the `CREDITS.txt` that comes with them.

---

## npm scripts

| Script             | What it does                                              |
| ------------------ | -------------------------------------------------------- |
| `npm run dev`      | Vite client + game server together (dev).                |
| `npm run dev:web` / `dev:server` | Each on its own.                            |
| `npm run build`    | Production client build to `dist/`.                      |
| `npm start`        | Run the production server (expects `dist/`).             |
| `npm run serve`    | `build` then `start`.                                    |
| `npm run typecheck`| Type-check client and server projects.                   |
| `npm run lint`     | ESLint.                                                  |
| `npm test`         | Every test. One file: `node --import tsx --test tests/<name>.test.ts`. |
| `npm run sounds`   | Put the recorded sounds in place ([`docs/audio.md`](docs/audio.md)). |
| `npm run build:wavedash` | The build for Wavedash.                            |
| `node --import tsx scripts/page-dates.ts` | After changing a page's text: its "last changed" date. |
| `npm run netcode:load` | Netcode load harness against a local server.         |

---

## Contributing

PRs and issues welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Contributions
require agreeing to the lightweight [Contributor License Agreement](CLA.md) via
the checkbox in the pull request template. Found a bug or have an idea? Use the
in-game **Feedback** button (it lands in the admin panel) or
[open an issue](https://github.com/8tp/instagib-arena/issues/new/choose).

## Security

Report vulnerabilities — and any way to cheat (forge stats, bypass server
validation) — privately. See [SECURITY.md](SECURITY.md).

## License

The **source code** is licensed under the **GNU AGPL-3.0** — see [`LICENSE`](LICENSE).
The AGPL is strong copyleft: if you run a modified version as a network service, you
must offer your users the corresponding source under the same terms.

**Game assets** (3D models, audio) are licensed separately — see [`NOTICE`](NOTICE).

**Commercial / dual licensing:** to use this code in a closed-source or commercial
product without the AGPL's obligations, a separate commercial license is available —
contact [@8tp](https://github.com/8tp).
