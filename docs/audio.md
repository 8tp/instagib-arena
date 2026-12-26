# Sound

Four parts: effects (`src/game/sfx/`), the announcer (`src/game/announcer/`),
`src/game/audio.ts`, which owns the AudioContext and joins them, and the music (`src/music/`).

## For other modules

```ts
import { audio } from './audio';

audio.world('water-in', x, y, z, 1);          // at a place, heard in 3D
audio.ui('hill-capture');                     // not at a place
const pump = audio.loop('water-pump', 1, { x, y, z });   // null when no match runs
pump?.volume(0.5); pump?.move(x, y, z); pump?.stop();
audio.underwater(true);                       // on change only
audio.say('hill-captured', { onShow: () => showBanner() });
```

Safe at any time. Names are typed: `SAMPLES` in `sfx/samples.ts`, clips in
`announcer/clips.ts`. A set of files (`match`, `menu`, `case`, `hill`, `water`) loads the first
time one of its sounds is asked for; until then a synthesised stand-in plays.

Put the banner for an announced moment in `onShow`: it runs on the frame the voice
starts, or by itself within 0.35 s when the voice is busy, muted or missing.

## Menu, coins and cases

```ts
import { playUi, playXpFill, prepareCaseSounds } from './game/audio';

playUi('coinIn', i);          // the i-th coin of a run (0, 1, 2…): each a little higher, stops climbing at 12
const fill = playXpFill();    // the XP bar: always a handle, silent when nothing can play
fill.set(0.4); fill.stop();   // 0 → 1 as it fills; ends by itself after 12 s
prepareCaseSounds();          // when the Locker or a case screen opens
```

| `playUi` name | argument | sound |
|---|---|---|
| `coinIn`, `coinOut` | which coin of the run | a coin on a wooden table; out is a slide, each lower |
| `coinNo` | | two dull knocks on an empty drawer |
| `pip` | which pip, 0 to 2 | a peg pushed home, each higher |
| `pipFull` | | the latch drops |
| `levelUp` | | drum, wood and warm brass |
| `crateDrop`, `crateRattle`, `crateShot` | | shot = your rail, then planks |
| `reelTick` | 0 full speed … 1 last cell | wooden click, lower and heavier as it slows |
| `reelLand` | | wheel locks |
| `reveal` | 0 Common … 6 Unobtainable (`TIER_RANK`), 7 Anomalous | 0.4 s of wood up to 2.7 s of drums, brass and voices |
| `equipHat`, `equipGun`, `equipName` | | cloth, metal, name plate |
| `stamp` | 0 done, 1 win, -1 loss | a rubber stamp; win and loss add a chord |
| `slabPress`, `slabHover`, `menuWhoosh` | | wood on felt, the same barely touched, cloth |

Safe to call at any time and from timers: nothing sounds until the player has clicked
once, and only a click-type cue can wake the audio. Frequent ones have three or four
takes and never repeat one twice running; coins, hovers and reel ticks that land
together count as one. The menu's files (100 KB) load after the first click, the case
files (150 KB) on `prepareCaseSounds` or the first case sound. `UI_SAMPLES` in
`sfx/ui-sounds.ts` maps names to files.

A case battle of others in the Drive-in has the same sounds at its place (`sfx/case-at.ts`):

```ts
audio.playAt('crateDrop', x, y, z);         // on the Game's own AudioManager
audio.playAt('reveal', x, y, z, 1, tier);   // `tier` as for playUi: of the better of the two things
```

| `playAt` name | when |
|---|---|
| `crateDrop`, `crateRattle`, `crateShot` | both cases land, rattle, burst: one call for the two |
| `reveal` | with `crateShot` |
| `battleWon` | everything flies to the winner; not when it is equal |

One place for a whole battle, the same each time: that is how the three nearest are told
from the rest, which stay silent. Softer with distance, gone at 25 m, under the effects'
volume. `prepare('case')` when the first battle comes into sight, or its first sounds are missed.

The cars one sells from are heard the same way, up to 40 m; the last argument is which car it
is (`carNo` in `sfx/case-at.ts`):

```ts
audio.playAt('carIn', x, y, z, 1, carNo(id));
```

`carIn` belongs to the moment it begins to roll (it stands after 1.8 s), `carOff` to the moment
it leaves (the starter first), `carHonk` whenever it honks, `carSold` when something is sold from
it. The motors are synthesized, one of its own for every car; `prepare('cars')` on entering
the Drive-in (280 KB), nothing outside of it.

## The announcer

`announcer.ts` decides what is said and when. It is plain logic with the clock and the
player passed in, tested on a fake clock in `tests/announcer.test.ts`.

- One line at a time. A line finishes, or fades over 60 ms where a word ends.
- A higher multi-kill replaces a lower one that is still waiting.
- A line that would start more than 1.2 s late is dropped. Match point, overtime,
  victory and defeat always get through.
- Always at natural speed and pitch. There is no browser speech synthesis: it sounds
  different on every machine and often says nothing.
- Each kill rings its sting at once, one step higher per kill in the chain, voice or not.

A chain (`medals.ts`) lives while each kill comes within 3.5 s of the one before.
Past five the words are ours: Overload, Meltdown, Blackout, Extinction.

While a line plays, the room tone drops 12 dB and your own gun and body 4 dB. Other
players' sounds are never turned down: hearing them is part of the game.

## Voice packs

`announcer/packs.ts` lists them, `announcer-lines.ts` holds what they say (it never
ships to the browser), `scripts/announcer-voices.ts` who voices them and how a take is
finished. Only the chosen pack downloads, once the menu is up, and never while a match is loading
(`src/downloads.ts`): until its files are in, effects use their stand-ins and a line that
comes too late shows only its banner.

```sh
npx tsx scripts/gen-announcers.ts takes arena --work <dir> --takes 3   # needs ELEVENLABS_API_KEY, costs credits
npx tsx scripts/gen-announcers.ts build arena --work <dir> --picks <picks.json>   # offline, needs ffmpeg
```

`picks.json` maps `arena/double-kill_1` to the take to use (1 when left out). A finished
line starts within 30 ms, and its loudest 400 ms sit at -14 LUFS in every pack.
Arena's multi-kill lines stay under 1.2 s, the time the rail takes to reload; other packs
run a little longer and fade at a word when the next kill comes.

Voices taken from the ElevenLabs library can be withdrawn by their owners; finished
clips stay ours to use, but new lines would need the runner-up named in
`announcer-voices.ts`.

## Music

Twelve songs of our own (six pieces, two takes each) and seven tunes for winning and
losing: `src/music/songs.ts`. The player is a download of its own that comes after the
menu, the effects and the voices, and never with music off.

```ts
import { quietMusic, useMusicPlace } from './music/signals';

useMusicPlace('match', mapId);     // where you are; a component says it for as long as it is there
const loud = quietMusic(0.2);      // under something that has to be heard …
loud();                            // … until it is over
```

- **Which song:** the one that hasn't been heard for the longest, never a piece that is
  among the last four (`rotation.ts`). The menu starts with one of its own two.
- **One into the next:** 3.5 s, as loud together as one alone, from a bar line of the song
  that goes (so a song keeps its tempo to the end). A skip takes 1 s, menu to match 1.4 s.
- **The end of a match:** the song goes with the last kill. The Winner card starts a tune: one of
  four for winning, one of three for losing, by chance, never the same twice running. Second
  and third in a free-for-all hear the end of a win tune (`turn`). Its first hit has 0.45 s
  before the announcer talks, and it goes under the play of the game. The next song comes
  with the results. Under 45 s of playing, alone, or with the switch or the music off, the
  short sting plays as before (`verdict.ts`).
- **Before the first press** nothing plays and no song is fetched; a browser that refuses is
  asked again with the next press. On a metered line only the play button starts it.
- **Not on Backrooms:** the hum is the point there. Not in a hidden tab.

**Nobody is worse off with music on.** It never reacts to other players. In a match it plays
at 0.3 of its volume, with 18 dB less around 300 Hz, where footsteps are: always, for everybody.
Rendered through the game's mixer and compared in third-octaves, 40 ms at a time, with the
room tone of three maps and every match song at the default volume (0.5):

| | without music | with music |
|---|---|---|
| Others' rails at 8, 15, 25 m | always over it | always over it |
| A footstep at 8 m | 100 % | 100 % |
| A footstep at 15 m | 100 % | 98 % |
| A footstep at 25 m | 97 % | 73 % |
| Somebody running at 25 m, in any second | 100 % | 95 % (worst song 92 %) |

Turned up to full, the player hears less of far footsteps; that is their choice. A new or
louder song has to be measured again: the volume in `player.ts` and the filter in `decks.ts`
belong together, and a test holds the default.

A song is one MP3 at 112 kbit/s and -16 LUFS, 1.5 to 1.8 MB for two minutes; the browser
keeps it for a year (`?v=` in the address: raise `VERSION` when a file changes). An hour of
play loads each of them once, 21 MB with the tunes, and nothing after that.

```sh
npx tsx scripts/gen-music.ts takes --work <dir> --only surf    # needs ELEVENLABS_API_KEY, 13.75 credits a second
npx tsx scripts/gen-music.ts build --work <dir> --out <dir>    # offline, needs ffmpeg
```

Terms (ElevenLabs Music, read 25 December 2026): a paid plan covers a game that has earned
less than $500,000 in total; past that it needs their enterprise plan within 60 days. The songs may
not be offered as a collection to download or reuse.

## The corner

The games hall in the Drive-in. `src/game/hub/corner-sounds.ts` is the table (which moment
makes which sound, and how loud), `src/game/hub/corner-ears.ts` plays it.

```ts
import { cornerEars, playCorner } from '../../game/hub/corner-ears';
cornerEars.sit('drop');                                // the window opens; sit(null): it closes
scene.onCue = ({ name, pitch }) => playCorner(name, pitch); // a cue's name is the sound's name
cornerEars.won(what, seat);                            // somebody else won, over there
cornerEars.step(ear, casino, seats, taken);            // each frame; step(null): you left
```

A window calls `cue(name)` on the frame where the thing happens. Nothing ever waits for a sound,
and an unknown name is silent (a warning in development, and `tests/corner-sounds.test.ts` fails).

| What comes back | Cue | You hear | Others hear |
| --- | --- | --- | --- |
| nothing | `nothing` | only the machine coming to rest | nothing |
| less than the bet | `back` | one coin, no win sound | nothing |
| the bet | `same` | two dry taps | nothing |
| more | `win`, 1 | the machine's notes | the same, up to 8 m |
| a good win | `win`, 2 | its whole figure | the same, up to 12 m |
| a big one | `win`, 3 | drums and brass; `final` when the number stands | the hall's bell, in the hall |
| the jackpot | `dark`, then the bell | 0.4 s of silence, bell, band, coins | bell and coins, the whole lot |

- **It never flatters.** No sound for losing, none for "almost", none from an empty machine.
  What is silent on purpose is listed there as `SILENT`.
- **One key.** Everything with a pitch is on F, G, A, C or D, like the hall's tune: many machines
  at once are one band. `note(n)` counts steps on those five.
- **The next bet cuts in.** A win fades at once, a big one goes on quietly underneath.
- **The tune** ("Night Shift", 40 bars, 100 s) plays behind the wall as bass only, open inside, a
  little louder at a machine. The lot's songs are gone 9 m from the hall: never both. It
  follows the music slider, everything else the one for effects.
- **Files:** `sounds/corner/` and `sounds/corner/music/`. The tune comes at 15 m, a machine's own
  sounds when you sit down, what others win when you walk in. All of it is let go when you leave
  the Drive-in. With the hall closed nothing is fetched. Changed a file? Raise `VERSION`.
- Without the files the hall is silent; nothing stands in for them.

## Effects: synthesised or recorded

Both were rendered through the game's mixer and compared (loudness, attack, spectrum).

| Sound | Now | Why |
|---|---|---|
| Your rail | recorded crack over the synth | the synth's ring lasted as long as the reload, so it never stopped in a fight |
| Others' rails | synth, untouched | how far and loud they carry is gameplay |
| Kill | recorded splat over the synth's thump | the synth alone is two thirds bass |
| Your own death, the killcam | recorded blow, pieces and burst over a synth | one sound of 0.25 s, mostly below 120 Hz: on a laptop it was quieter than your own shot |
| Parting Shots | recorded | glass, paint, ice, a stamp, ducks: a synth only hints at them |
| Wall impact, near miss | recorded | the synth is 6 to 11 dB thinner and reads as a click |
| Hit, headshot, rail ready | synth | the recorded ones hiss and start late |
| Jump, land, dash, wall-jump, boost, footsteps | synth | instant, by surface, and footsteps must carry exactly as before |
| Clicks, toggles, XP ticks | synth | nothing to gain from a download |
| Coins, meter, cases, equipping, stamp, big buttons | recorded | wood, metal and cloth; the synth's versions read as chimes and beeps |
| Level up, achievement, play of the game | recorded | real weight |
| Hill, water | recorded | new |
| Intros (`src/game/intros`) | recorded | two files each, effects and music, from the first picture on; silent without them (`sfx/intro-sound.ts`) |

Effects (never the voice) vary a little in pitch on every play. `scripts/gen-sfx.ts`
holds the prompts and recipes. `scripts/sfx-render.mjs` renders every sound to a WAV and
prints its level; nothing may exceed -1 dBFS.

Credits and terms: `sounds/CREDITS.txt`, next to the clips.

## Your own death

The heaviest moment of a match (`sfx/death-sfx.ts`): about twice as loud as your own shot over
its first 0.4 s, and not more, because you hear it often. It has its own way to the speakers
(`Mixer.blow`), past the water, the replay filter and every duck, and its own voices, so a
fight cannot cut it short. Everything in the world falls away under it for half a second
(`Mixer.drop`), is back at a bit more than half by 0.95 s and whole after 2.4 s, by itself.
Hit ticks and the announcer stay as they are; the music goes down with the world.

```ts
audio.death(1, wet);          // wet: your head was under water (left out: it is now)
audio.killcam('burst');       // your robot, in front of the camera
audio.killcam('zoom', 0.6);   // the flight to your killer, arriving after 0.6 s
audio.parting('shattered');   // what your killer put on your screen, with its first picture
audio.killcam('end');         // you are back, or it was cut short: safe at any moment
```

A Parting Shot is one recorded mix per kind (`parting-<kind>` in `sfx/samples.ts`; Splat, Bite and
Ducks have three), timed to its picture: a new keyframe in `ui/kill-screen.css` needs a new mix. It
stays about 10 dB under the death sound, leaves the bass to it, comes through the burst and the
flight, and ends with the killcam. `sfx/parting-sfx.ts` holds what stands in while a file is
missing, on the same moments. Red Edge is the death sound alone. The menu plays the same through
`hearParting(kind)`; `preparePartingSounds()` fetches the files where one can be picked.

## Where the files are

The recorded clips are not in this repository: they may be used in the game, but not
handed out as a sound library. They live in `sounds/` (git-ignored) and are served as
`/sounds/sfx`, `/sounds/voice`, `/sounds/music`, `/sounds/intro`, `/sounds/corner` (the games hall) and `/sounds/CREDITS.txt`; a build copies them into `dist`.

The trailer that link previews play (`og:video` in `index.html`) travels with them as
`sounds/trailer.mp4`. A build for the site puts it at `/trailer.mp4`; the Wavedash build leaves it out.

```sh
npm run sounds -- <folder>             # a folder that has sfx/, voice/, music/ and intro/, or a checkout with one
npm run sounds -- --pack clips.tar.gz  # packs sounds/ into one file and prints its SOUNDS_SHA256
```

A build fetches them by itself (`prebuild`) when these are set, which is how production
gets them:

| Variable | |
| --- | --- |
| `SOUNDS_FROM` | the https address of the packed file (or a folder) |
| `SOUNDS_SHA256` | its checksum; an address without one is refused |
| `SOUNDS_KEY` | sent as `Authorization: Bearer …`, for an address that isn't public |

If anything is missing or wrong the build says so in one line and goes on. Without the
clips everything still builds and runs: effects fall back to the
synthesised stand-ins, the announcer shows its banners silently, and nothing asks the
server for files it doesn't have.
