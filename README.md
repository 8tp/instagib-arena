<div align="center">

<a href="https://instagib.win"><img src="docs/media/banner.webp" alt="Instagib Arena: a blue robot with a railgun on a street at sunset" width="100%"></a>

# Instagib Arena

**One railgun. One shot. One kill. Free, in your browser.**

<a href="https://instagib.win"><img src="docs/media/button-play.svg" alt="Play now on instagib.win" height="60"></a>&nbsp;&nbsp;<a href="https://wavedash.com/games/instagib-arena"><img src="docs/media/button-wavedash.svg" alt="Play on Wavedash" height="60"></a>

[![Version 2.0](https://img.shields.io/badge/version-2.0-ffc71f?style=flat-square&labelColor=432d57)](https://instagib.win/changelog) [![No download](https://img.shields.io/badge/no-download-ffc71f?style=flat-square&labelColor=432d57)](https://instagib.win) [![CI](https://img.shields.io/github/actions/workflow/status/8tp/instagib-arena/ci.yml?branch=main&label=CI&style=flat-square&labelColor=432d57&logo=githubactions&logoColor=fbf0dc)](https://github.com/8tp/instagib-arena/actions/workflows/ci.yml) [![License AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-ff4d2e?style=flat-square&labelColor=432d57)](LICENSE) [![Three.js](https://img.shields.io/badge/Three.js-WebGL-a4dd2b?style=flat-square&labelColor=432d57&logo=threedotjs&logoColor=fbf0dc)](https://threejs.org) [![TypeScript](https://img.shields.io/badge/TypeScript-end_to_end-a4dd2b?style=flat-square&labelColor=432d57&logo=typescript&logoColor=fbf0dc)](tsconfig.json) [![Node 24](https://img.shields.io/badge/Node-24-a4dd2b?style=flat-square&labelColor=432d57&logo=nodedotjs&logoColor=fbf0dc)](#quick-start)

</div>

Instagib Arena is a free, open source **browser FPS**: a multiplayer **arena shooter** where every hit is a kill. That is what [instagib](https://instagib.win/what-is-instagib) means. Everybody has the same railgun, so aim and movement decide. It runs on **Three.js and WebGL** with a Node server of its own, and it needs no download and no account.

<div align="center">

<a href="https://instagib.win/trailer.mp4"><img src="docs/media/trailer.webp" alt="Watch the trailer: two robots shoot at each other in the air between platforms in deep space" width="720"></a>

**[The game](#the-game)** · **[How it works](#how-it-works)** · **[Performance](#performance)** · **[Quick start](#quick-start)** · **[Documentation](#documentation)** · **[Contributing](#contributing)**

</div>

---

## The game

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/still-play.webp">
  <img src="docs/media/loop-play.webp" alt="Six seconds of a match on Deep End, seen by the player: a dive through the pool, and three kills with the railgun" width="100%">
</picture>
</p>

One hit is a kill, and after a shot the railgun needs 1.2 seconds. So you had better hit, or keep moving: strafe-jump, dash, boost off a floor or a wall, kick off the next wall. All moves with their numbers: [instagib.win/movement](https://instagib.win/movement).

### Modes

| Mode | Players | How you win |
| --- | --- | --- |
| **Free-for-all** | up to 8 | 25 kills, or 15 when only two or three play |
| **Team Deathmatch** | up to 8 | 40 kills as a team, Red against Blue |
| **[King of the Hill](https://instagib.win/king-of-the-hill)** | up to 8 | Points: one for every second alone on the marked spot. It moves every 45 seconds |
| **Duel** | 2 | 15 kills |
| **[Ranked duel](https://instagib.win/ranked)** | 2 | 15 kills, for your rank. With seasons, map bans and rematches |
| **Solo** | you and bots | As in a match, against bots as good as you want them |
| **[Training range](https://instagib.win/training)** | you | Nine drills, and a new weekly challenge every Monday |

A match lasts five minutes at most. On a tie the next kill wins. If too few people are on, bots fill the public rooms and leave when players join.

### Maps

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/still-maps.webp">
  <img src="docs/media/loop-maps.webp" alt="Robots arrive on five maps: a street at sunset, a swimming pool, a library, a bridge in space and a drilling tower" width="100%">
</picture>
</p>

<table>
<tr>
<td width="33%"><a href="https://instagib.win/maps/causeway"><img src="public/maps/causeway-card.webp" alt="Causeway: islands and bridges in deep space around one tower"></a><br><b>Causeway</b><br>Islands and bridges in deep space</td>
<td width="33%"><a href="https://instagib.win/maps/cul-de-sac"><img src="public/maps/cul-de-sac-card.webp" alt="Cul-de-sac: a street at sunset with two houses and a water tower"></a><br><b>Cul-de-sac</b><br>Two houses that face each other</td>
<td width="33%"><a href="https://instagib.win/maps/deep-end"><img src="public/maps/deep-end-card.webp" alt="Deep End: an indoor swimming pool with diving boards"></a><br><b>Deep End</b><br>A pool that fills and drains</td>
</tr>
<tr>
<td><a href="https://instagib.win/maps/backrooms"><img src="public/maps/backrooms-card.webp" alt="Backrooms: yellow office rooms without windows over a flooded floor"></a><br><b>Backrooms</b><br>Doors that lead somewhere else</td>
<td><a href="https://instagib.win/maps/reactor"><img src="public/maps/reactor-card.webp" alt="Reactor: a power plant with a glowing core"></a><br><b>Reactor</b><br>A power plant and its core</td>
<td><a href="https://instagib.win/maps/lounge"><img src="public/maps/lounge-card.webp" alt="Lounge: a living room and kitchen, seen as small as a rat"></a><br><b>Lounge</b><br>A living room, and you are tiny</td>
</tr>
<tr>
<td><a href="https://instagib.win/maps/overdue"><img src="public/maps/overdue-card.webp" alt="Overdue: a library in daylight"></a><br><b>Overdue</b><br>A library, made for duels</td>
<td><a href="https://instagib.win/maps/container-yard"><img src="public/maps/container-yard-card.webp" alt="Container Yard: a container terminal at night with a yellow crane"></a><br><b>Container Yard</b><br>A terminal at night, for duels</td>
<td><a href="https://instagib.win/maps/derrick"><img src="public/maps/derrick-card.webp" alt="Derrick: an oil refinery at dusk around a drilling tower"></a><br><b>Derrick</b><br>An oil refinery at dusk, for duels</td>
</tr>
</table>

### Robots, hats and medals

<table>
<tr>
<td width="50%"><img src="public/news/robots.webp" alt="The four robots side by side: Classic, Chunk, Dart and Crumb"></td>
<td width="50%"><img src="public/news/top-shelf.webp" alt="A yellow robot holding a gun made of stained glass"></td>
</tr>
<tr>
<td><b>Four robots</b> to play as, with hats, guns, dyes, rail colors, kill effects, emotes and player cards</td>
<td><b>The Top Shelf</b>: things you have to earn before you can buy them, with coins from playing</td>
</tr>
</table>

<p align="center"><img src="docs/media/medals/head.svg" alt="Medal for a headshot" width="84">&nbsp;<img src="docs/media/medals/double.svg" alt="Medal for a double kill" width="84">&nbsp;<img src="docs/media/medals/triple.svg" alt="Medal for a triple kill" width="84">&nbsp;<img src="docs/media/medals/quad.svg" alt="Medal for a quad kill" width="84">&nbsp;<img src="docs/media/medals/penta.svg" alt="Medal for a penta kill" width="84"><br>Medals for a headshot, and for a double, triple, quad and penta kill</p>

**Nothing costs real money.** Coins and items come from playing, and coins can't be bought, sold or paid out. Items change how you look, never how you play.

### The Drive-in

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/still-drive-in.webp">
  <img src="docs/media/loop-drive-in.webp" alt="The Drive-in at dusk: parked cars with things for sale, a big screen, and two robots trading a hat and shaking hands" width="100%">
</picture>
</p>

A [place to hang out](https://instagib.win/drive-in) between matches, for 32 people at a time and without a score. Climb the roofs, race the course, trade face to face, or park your own car and sell from it.

It also has a **games hall** with seven games of chance, and players can battle for the contents of cases. Both use only coins from the game. The chances are shown, there is a limit for each day, and you can switch the hall off in Settings.

<details>
<summary><b>What each game gives back</b></summary>
<br>
<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/chart-hall-dark.svg">
  <img src="docs/media/chart-hall-light.svg" alt="Of 100 coins bet, this many come back on average: Blackjack 99.4, Jukebox Poker 98.3, Drop 98, The Minefield at most 98, Popcorn 95.1, The Late Show 95, Overcharge 95" width="700">
</picture>
</p>

Calculated by [`scripts/casino-returns.mts`](scripts/casino-returns.mts). The rules and pay tables are in [`docs/casino.md`](docs/casino.md).
</details>

### Controls

| Action | Key |
| --- | --- |
| Move, aim, fire | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, mouse, left click |
| Jump | <kbd>Space</kbd>, again in the air, at a wall to kick off it, held to hop |
| Dash | <kbd>Shift</kbd> |
| Boost off a floor or wall close by | Right click |
| Scoreboard, menu | <kbd>Tab</kbd>, <kbd>Esc</kbd> |

Every key can be changed. **Controllers** for Xbox, PlayStation and Switch work in every menu and match, some with gyro aim ([what works in which browser](docs/controllers.md)). If flashing light bothers you, turn on "Reduced effects" in Settings, under Comfort, before you play.

---

## How it works

No game engine and no networking library: movement, netcode, bots and effects are in this repository.

| Part | Made with |
| --- | --- |
| Picture | [Three.js](https://threejs.org) on one canvas, WebGL |
| Menus and HUD | React 19, React Router, Tailwind CSS 4, built with [Vite](https://vite.dev) |
| Server | Node 24, Express and [`ws`](https://github.com/websockets/ws), one process on one port |
| Data | SQLite through `better-sqlite3`, no ORM |
| Language | TypeScript on both sides |

```mermaid
flowchart LR
  subgraph browser["Browser"]
    ui["React<br/>menus and HUD"] <--> engine["Three.js<br/>movement, shots, picture, sound"]
  end
  subgraph node["Node server, one process, one port"]
    http["Express<br/>the built game, pages, /api"]
    game["Game server<br/>rooms, hits, scores<br/>64 ticks a second"]
    db[("SQLite")]
    http --> db
    game --> db
  end
  ui <-->|"HTTP /api"| http
  engine <-->|"WebSocket /ws/instagib<br/>positions binary, the rest JSON"| game
  sounds["Sound store<br/>one packed file"] -.->|"when it is built"| http
  wavedash["Wavedash<br/>its own build of the game,<br/>same server"] <-->|"sign-in, API and match"| node
```

### From a click to a kill

The browser never reports a kill. It says where it shot and what time it was on the screen, and the server decides.

```mermaid
sequenceDiagram
  participant A as Shooter's browser
  participant S as Server
  participant R as Everybody in the room
  A->>A: Click: draws the beam and, if it looks like a hit, the hit marker
  A->>S: shoot: eye, direction, time on the screen
  S->>S: Too soon after the last shot, or an eye that can't be there? Dropped
  S->>S: Puts everybody back to where the shooter saw them
  S->>S: Finds the nearest one on the line, before the first wall
  S->>R: beam: seen and heard by the others, hit or miss
  S->>R: kill: who, whom, headshot or not
  R->>R: Kill feed, medals, score. The victim gets the killcam
```

How far back a shot may reach is limited by what the server itself measured for that player, and is never more than 500 ms. What the shooter saw and what the server looks up are the same positions, because both come from the same history.

### The life of a match

```mermaid
stateDiagram-v2
  direction LR
  state "Get ready, 3 s" as ready
  state "Match, 5 min at most" as live
  state "Overtime" as over
  state "Last kill, play of the game,<br/>results and vote" as vote
  [*] --> ready
  ready --> live
  live --> vote: the score is reached,<br/>or time is up
  live --> over: time is up, a tie
  over --> vote: the next kill
  vote --> ready: the next map, after about 24 s
```

Ranked duels end in a rating and an offer for a rematch instead of a vote. If you lose the connection, your place and score are kept for 20 seconds.

### The netcode in short

| What | How |
| --- | --- |
| **Rate** | Movement, uploads and snapshots run 64 times a second |
| **Size** | A player in a snapshot takes about 15 bytes. Positions are exact to 3.9 mm |
| **Others** | Drawn 55 to 220 ms in the past, depending on your connection, so that they move smoothly |
| **Loss** | If packets are missing, the others go on as they moved, for up to 120 ms |
| **Cheating** | The server checks speed, rate of fire, where a shot starts and every wall in between |

The long version: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Performance

What we measured, how, and what got worse with 2.0: [`docs/performance.md`](docs/performance.md).

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/chart-tick-dark.svg">
  <img src="docs/media/chart-tick-light.svg" alt="40 players on one Node process. Longest tick of the match 0.8 ms, of the Drive-in 2.5 ms, longest pause of the whole process 5.5 ms. The next tick of the match comes after 15.6 ms" width="100%">
</picture>
</p>

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/chart-start-dark.svg">
  <img src="docs/media/chart-start-light.svg" alt="From the address to a Play button you can press. On 3 Mbit/s 4.6 seconds before 2.0 and 1.7 with it, on 1.5 Mbit/s 7.1 and 2.8" width="100%">
</picture>
</p>

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/chart-data-dark.svg">
  <img src="docs/media/chart-data-light.svg" alt="What the server sends to each player: 7 kilobytes a second in a match of 8, 9.6 at the Drive-in with 32 people, 11.1 at a machine in the games hall" width="100%">
</picture>
</p>

---

## Quick start

You need [Node](https://nodejs.org) 24.

```bash
git clone https://github.com/8tp/instagib-arena.git
cd instagib-arena
npm install
npm run dev
```

Open <http://localhost:5173> and press Play. Vite serves the client there and passes `/api` and the game's socket on to the server on port 8787. The database is created on first start, in `data/`. No keys, no accounts, nothing else to set up.

### Production

```bash
npm run build   # the client, to dist/
npm start       # one server for everything, on port 8787
```

Or with Docker:

```bash
docker build -t instagib-arena .
docker run -p 8787:8787 -v "$PWD/data:/app/data" instagib-arena
```

TLS, Railway, backups and updates: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Sounds

The recorded effects, the announcer and the songs are **not in this repository**, because their terms don't allow handing them out as files. Without them the game still runs: most effects are synthesized, the announcer only shows its banners, and there is no music. How a build gets them: [`docs/audio.md`](docs/audio.md).

### Settings

Everything has a default. The ones that matter first:

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8787` | The port of the server |
| `DATA_DIR` | `./data` | Where the database is |
| `APP_BASE_URL` | _(unset)_ | The public address. Then only pages from there may open the game's socket |
| `TRUST_PROXY_HOPS` | `0`, on Railway `1` | How many proxies stand in front of the server |
| `ADMIN_USERNAMES` | _(unset)_ | Accounts that may open the staff page, `/admin` |
| `SERVER_BOTS` | `on` | Bots in public rooms |
| `CASINO` | `all` | Where the games hall and case battles are open: `all`, `site` (not on Wavedash) or `off` |

All of them: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md#4-environment-variables) and [`.env.example`](.env.example).

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Client and server together, both reload when you save |
| `npm run dev:lan` | The same, open to other devices in your network |
| `npm run typecheck` | Types of client and server |
| `npm run lint` | ESLint |
| `npm test` | All tests. One file: `node --import tsx --test tests/<name>.test.ts` |
| `npm run build`, `npm start` | The client for production, and the server |
| `npm run bots:sim` | Bots play whole matches without a picture |
| `npm run netcode:load` | A load test of the netcode against a local server |
| `npm run sounds` | Puts the recorded sounds in place |
| `npm run db:backup` | A copy of the database, also while the server runs |

### Where things are

```
src/
  pages/, Shell.tsx       the front page, the menu
  InstagibClient.tsx      a match: canvas, HUD, menus
  screens/, kit/, juice/  every screen, what it is made of, how it moves
  game/                   the engine
    game.ts               the main loop
    player.ts, locomotion.ts, weapon.ts   movement and the railgun
    net.ts, netcodec.ts   netcode, and the bytes on the wire
    maps/, world/         the maps, and how each one looks
    bot-*.ts, training/, hill/, hub/, casino/, items/
server/
  index.ts                HTTP, pages, the socket
  instagib-game.ts        rooms, hits, scores
  match-rules.ts          how a match ends
  db.ts, economy.ts, ranked.ts, hub.ts, casino.ts, …
  pages/                  the guide, privacy, terms
tests/                    one file for each subject
scripts/                  simulations, load tests, pictures, sounds
docs/                     see below
```

What the server shares with the client under `src/game/` never imports Three.js. `/?uilab=` on the dev server lists every screen with sample data.

---

## Documentation

| For | Read |
| --- | --- |
| **Start here** | [Architecture](docs/ARCHITECTURE.md): engine, movement, netcode, messages, cheating<br>[Deployment](docs/DEPLOYMENT.md): Docker, proxy, Railway, all settings, backups<br>[Performance](docs/performance.md): what we measured, and how |
| **The game** | [The Drive-in](docs/hub.md): trades, cars, case battles<br>[The games hall](docs/casino.md): rules, pay tables, fairness, limits<br>[Items and coins](docs/economy.md): cases, market, Top Shelf, events<br>[Progression](docs/progression.md): XP, levels, achievements<br>[Controllers](docs/controllers.md): what works in which browser |
| **Sound** | [Sound](docs/audio.md): effects, announcer, music, where the files come from |
| **Netcode** | [Load tests](docs/NETCODE-TCP-LOAD.md)<br>[The plan for UDP](docs/NETCODE-UDP-PLAN.md) |
| **Running it** | [Metrics API](docs/ADMIN-METRICS-API.md)<br>[Wavedash](docs/WAVEDASH.md)<br>[Portals](docs/distribution-kit.md): texts and pictures for each<br>[Privacy facts](docs/privacy-facts.md): every promise, and the code that keeps it |
| **Plans** | [Roadmap](docs/ROADMAP.md)<br>[The first plan](docs/instagib-arena-plan.md), kept as it was |

For players: [how to play](https://instagib.win/how-to-play), [movement](https://instagib.win/movement), [maps](https://instagib.win/maps), [questions and answers](https://instagib.win/faq), [what's new](https://instagib.win/changelog).

---

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) says how, and every pull request needs a yes to the [Contributor License Agreement](CLA.md). Before you open one:

```bash
npm run typecheck && npm run lint && npm test
```

You don't write code? The **Feedback** button in Settings reaches us too, or write to support@instagib.win.

**Found a security hole, or a way to cheat?** Please tell us in private: [SECURITY.md](SECURITY.md).

## License and credits

The code is under the **[GNU AGPL-3.0](LICENSE)**. You can run it, change it and pass it on. If you let others play a changed version over a network, you have to offer them its source under the same terms. For a license without these terms, ask [@8tp](https://github.com/8tp).

Models, sounds and fonts have terms of their own: [NOTICE](NOTICE). The fonts are under the [Open Font License](public/fonts/kit/OFL.txt).

<div align="center">
<br>
<a href="https://instagib.win"><img src="docs/media/button-play.svg" alt="Play now on instagib.win" height="60"></a>
</div>
