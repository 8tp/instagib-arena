# What we measured

Every number has its place, its date and its way of measuring. What got worse with 2.0 is in here too.
The charts are drawn by [`scripts/readme-charts.ts`](../scripts/readme-charts.ts).

## The server with 40 players

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/chart-tick-dark.svg">
  <img src="media/chart-tick-light.svg" alt="40 players on one Node process. Longest tick of the match 0.8 ms, of the Drive-in 2.5 ms, longest pause of the whole process 5.5 ms. The next tick of the match comes after 15.6 ms" width="100%">
</picture>
</p>

32 people at the Drive-in and a match of 8, in one Node process. At the Drive-in: twelve parked cars with twelve things each, two case battles, everybody else at the machines or walking about.

| | Only the match | With the full Drive-in |
| --- | --- | --- |
| Tick of the match, 64 a second: mean | 0.14 ms | 0.12 ms |
| 99 of 100 are shorter than | 0.39 ms | 0.36 ms |
| the longest | 2.9 ms | 0.8 ms |
| Tick of the Drive-in, 16 a second: mean, 99 of 100, longest | | 0.47, 1.33, 2.5 ms |
| Longest pause of the whole process | 5.8 ms | 5.5 ms |
| Processor, all threads | 46 ms a second | 106 ms a second |

After ten minutes of it, the process held 246 MB, and the heap was as large as at the start (44 MB, 45 before). In those ten minutes other work was going on on the machine. The longest tick of the match was 4.7 ms, of the Drive-in 8.8 ms.

**How:** [`scripts/hub-load.mts`](../scripts/hub-load.mts) on a shared Linux machine, December 25, 2026, 40 seconds for each column, with the memory limits of the [Dockerfile](../Dockerfile). The players are connections from the same machine, so no real line is in between.

```bash
node --import tsx scripts/hub-load.mts 40      # both columns
node --import tsx scripts/hub-load.mts 40 10   # and ten minutes after that
```

## What the server sends

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/chart-data-dark.svg">
  <img src="media/chart-data-light.svg" alt="What the server sends to each player: 7 kilobytes a second in a match of 8, 9.6 at the Drive-in with 32 people, 11.1 at a machine in the games hall" width="100%">
</picture>
</p>

Counted on the socket, in the same run.

## 2.0 against the version before

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/chart-start-dark.svg">
  <img src="media/chart-start-light.svg" alt="From the address to a Play button you can press. On 3 Mbit/s 4.6 seconds before 2.0 and 1.7 with it, on 1.5 Mbit/s 7.1 and 2.8" width="100%">
</picture>
</p>

Smaller is better in every row. "Slow computer" is the same computer with its processor made six times slower.

| | Before | 2.0 |
| --- | --- | --- |
| Play can be pressed, 3 Mbit/s | 4.6 s | 1.7 s |
| Play can be pressed, 1.5 Mbit/s | 7.1 s | 2.8 s |
| From the address to moving in the arena, with 4 s in the menu, 3 Mbit/s | 11.0 s | 8.3 s |
| the same, 1.5 Mbit/s | 13.6 s | 10.7 s |
| Loaded before anything can be pressed | 134.5 kB | 100.8 kB |
| One picture on a slow computer, lowest graphics, Causeway | 13.3 ms | 9.2 ms |
| the same, default graphics, Causeway | 23.5 ms | 19.0 ms |
| the same, default graphics, Derrick | 20.1 ms | 16.7 ms |
| Data for each player in an hour, full room | 43.6 MB | 28.8 MB |

**What got worse, in whole or in part:**

| | Before | 2.0 |
| --- | --- | --- |
| Slowest 1 % of the gaps between two pictures in a fight, slow computer, lowest graphics | 19.3 ms | 21.0 ms |
| First shot of a match, same computer and graphics | 37 ms | 43 ms |
| Second shot, same computer and graphics | 25 ms | 46 ms |
| From the address to moving in the arena, pressing everything at once, 1.5 Mbit/s | 10.5 s | 10.8 s |
| One full room on the server | 4.6 % of a core, 109 MB | 4.9 %, 127 MB |
| Six full rooms on the server | 13.7 % of a core, 155 MB | 14.5 %, 137 MB |
| Data in an hour, alone with bots | 10.9 MB | 18.6 MB |

**How:** both versions in turns on one Linux machine with 16 threads and small built-in AMD graphics, December 25, 2026, in Chromium, with a slowed line for the loading times. It was a build of 2.0 from the same day, before the Drive-in went in. The browser scripts for this are not in the repository.

## What the games in the hall give back

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/chart-hall-dark.svg">
  <img src="media/chart-hall-light.svg" alt="Of 100 coins bet, this many come back on average: Blackjack 99.4, Jukebox Poker 98.3, Drop 98, The Minefield at most 98, Popcorn 95.1, The Late Show 95, Overcharge 95" width="100%">
</picture>
</p>

Calculated, not measured: [`scripts/casino-returns.mts`](../scripts/casino-returns.mts) works them out from the rules, and [`tests/casino-returns.test.ts`](../tests/casino-returns.test.ts) fails if one moves. The rules are in [casino.md](casino.md).

## Not measured

- The processor and the disk of the live server.
- Real lines with loss at this size. For the netcode alone there are the [load tests](NETCODE-TCP-LOAD.md).
