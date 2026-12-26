# Portal kit

What Wavedash, CrazyGames and Y8 ask for, what we have, what is missing, and the texts to paste.
Their pages were read on 25 December 2026. The game is on Wavedash; the other two are only prepared.

Sizes: **S** is one small change, **M** a few days' worth of changes across several files, **L** a
project of its own.

## The rules that shape a build

| | Wavedash | CrazyGames | Y8 |
| --- | --- | --- | --- |
| Ads | None needed | None in the first stage. In the full stage through their SDK, between matches | Only through their SDK. None needed |
| Outside links | No rule found | A community link in the menu is fine if it doesn't lead to a playable game. Invites must lead to their page | None at all. Invites must lead to their page |
| Accounts | Ours are hidden there, their sign-in is used | Ours are hidden from the first day. In the full stage their sign-in is a must | Theirs only |
| Their SDK | A build with it runs only there | From the full stage on | For accounts and ads |
| Updates | When we like | There no later than anywhere else | Each one is reviewed |

Sources: Wavedash [documentation](https://docs.wavedash.com) and
[developer agreement](https://wavedash.com/developer-agreement), CrazyGames
[requirements](https://docs.crazygames.com/requirements/intro/), Y8
[requirements](https://docs.y8.com/studio/game-requirements/).

---

## Texts

### Description

[`design/marketing/wavedash-description.txt`](../design/marketing/wavedash-description.txt) is the
one text for all three. For CrazyGames and Y8 leave out the line about friends until invites work
there. The paragraph "Good to know" stays as long as the games hall is open there: see
[Games of chance and trades](#games-of-chance-and-trades).

### Short

- **Name:** Instagib Arena
- **One line:** One railgun, and every hit is a kill.
- **Two sentences:** A fast first-person shooter where every hit kills. Dash, boost and kick off
  walls, then take the shot before somebody else does.

### Controls

> WASD: move. Mouse: aim. Left click: fire. Right click: boost off a floor or wall. Space: jump, and
> again in the air. Shift: dash. Tab: scores. Esc: menu.

With a controller, as it comes (Xbox names):

> Left stick: move. Right stick: aim. RT: fire. LT: boost off a floor or wall. LB: jump, and again in
> the air. RB: dash. View: scores. Menu: menu.

Where a form asks for the input, it is keyboard and mouse, and controller. No touch.

### Games of chance and trades

What to answer when a form or a reviewer asks. All of it is plain in the description too.

| Question | Answer |
| --- | --- |
| Simulated gambling? | **Yes.** At the Drive-in there is a hall with games of chance: three slot machines (Popcorn, The Late Show, Overcharge), Jukebox Poker, Blackjack, The Minefield and Drop. They are played with coins earned in the game |
| Other things decided by chance? | Yes. Cases with random items, and case battles: two players open the same cases, and the more valuable haul takes everything. The chances are shown in the game |
| Can players spend real money? | No. There is nothing to buy: no coins, no cases, no items, no pass |
| Can players win or cash out real money? | No. Coins and items can't be sold for money or paid out, and the [terms](https://instagib.win/terms) forbid trading them for money |
| Can players trade with each other? | Yes, items and coins: face to face, by offer and on a market. From level 5, after ten matches and a day |
| Can they talk to each other? | Yes, in a text chat with a word filter. It can be hidden, and players can be reported |
| Limits? | The hall opens at level 5, after ten matches and a day. At most 2,000 coins can be lost there in a day. Each player can switch it off in Settings |

A yes to simulated gambling can raise the age rating, and some countries have rules of their own for
it. If a portal wants the hall closed, the server's switch does that (`CASINO`, see
[`casino.md`](casino.md)). Then take "Good to know" out of the description and answer again.

### Tags

| Portal | Tags |
| --- | --- |
| Wavedash | Action, Shooter, FPS, Multiplayer, Arena Shooter. Action and Shooter are missing today. If there is room: Competitive |
| CrazyGames | Shooting, FPS, multiplayer, first person. Pick what their form offers |
| Y8 | Shooting, multiplayer, first person shooter, WebGL |

No other game's name in a text, title or tag.

### Update notes for Wavedash

They go in with the release. The notes come from [`src/game/whats-new.ts`](../src/game/whats-new.ts),
which also fills "What's new" in the game and [/changelog](https://instagib.win/changelog), so change
them there. This prints the command:

```sh
node --import tsx scripts/wavedash-notes.ts BUILD_ID
```

Nothing is listed that players already had: the lines of 2.0 were checked against the live version
before it (`ee1085b`). Set its `date` to the day of the release, then run `scripts/page-dates.ts`.
A patch is an entry without pictures: a line on the page, no dot in the menu, and
[`version.ts`](../src/game/version.ts) stays.

### Update notes for players

For Discord. Our own page is [/changelog](https://instagib.win/changelog).

> **The big update**
>
> **The Drive-in.** A place to hang out between matches. Climb the roofs, race the course, trade face to
> face, or park your own car and sell from it. There is also a hall with games for coins, and case
> battles for two. No money in any of it, and you can switch the hall off.
>
> **King of the Hill.** Be alone on the marked spot and you get a point a second. It moves every
> 45 seconds. You find it in the vote after a match.
>
> **New maps.** Deep End has a pool that fills and drains. Backrooms has doors that don't lead where
> you think. Overdue is a library for duels. Cul-de-sac takes the place of Nuketown.
>
> **Ranked.** Search while you play something else, ban a map, ask for a rematch. Ten matches in a
> season earn you a title. You now need five matches to be on the ladder, so some names are missing
> until they have played them.
>
> **Friends.** See who is on, join them, or ask for a duel. It doesn't change your rating.
>
> **Every Monday** there is a new weekly challenge, with medals and coins.
>
> **Rush hour.** Every day, matches pay double coins for an hour. Every second weekend they pay double XP.
>
> **The Top Shelf.** Guns, hats and more that you have to earn before you can buy them. If you played a
> match before this update, the First Wave Hat is waiting there. It's free.
>
> **Cases.** One free for every third match you finish. If you played before, look in your mail:
> there may be free cases for the levels you already have.
>
> **Also:** four robots, six intros for your play of the game, a new training range, a faster start and fewer stutters. A match lasts five
> minutes at most, and on a tie the next kill wins.

---

## Pictures and video

Covers, ready in [`design/marketing/covers/`](../design/marketing/covers). The logo is the only
text on them, as Wavedash and CrazyGames ask.

| File | For |
| --- | --- |
| `cover-1920x1080.jpg` | Wavedash cover, CrazyGames landscape, Y8 landscape promo |
| `cover-800x1200.jpg` | CrazyGames portrait |
| `cover-800x800.jpg` | CrazyGames square |
| `cover-1080x1920.jpg` | Y8 portrait promo |
| `cover-760x570.jpg` | Y8 game card promo |

The clip is ready: 20 seconds on Deep End, 60 frames a second, no cut, no sound, no mouse pointer, no
captions, no logo. The first kill comes in the first second. At about 40 MB each, the two files are too
big for the repository, so whoever publishes the game keeps them.

| File | For |
| --- | --- |
| `clip-1920x1080.mp4` (41 MB) | Wavedash, CrazyGames landscape, Y8 |
| `clip-1080x1620.mp4` (36 MB) | CrazyGames portrait. The same match, drawn upright |

How it was made: it is the game itself, a match against seven bots, but nobody sat at the mouse. A
program played, with an aim that wobbles and misses, and the game drew the match frame by frame, not
in real time. The names and the HUD are hidden. If a portal asks, say so. If one wants a recording of
a person playing, record a new one.

What the portals take:

| | Length | Size | Notes |
| --- | --- | --- | --- |
| Wavedash | 5 s to 5 min, the first 10 s are shown | up to 200 MB | 16:9 |
| CrazyGames | 15 to 20 s | up to 50 MB | 16:9 **and** 2:3. They would like the cover as its first frame |
| Y8 | at least 15 s, the first 20 are shown | up to 50 MB | 16:9, at least 1280 x 720. One continuous recording, no trailer |

**Missing: screenshots for Y8 (S).** Real play, not the menu: at least one of 760 x 570 and one of
1280 x 720, better five each from different maps.

---

## Wavedash

Upload, cloud IDs and accounts: [`WAVEDASH.md`](WAVEDASH.md). The text, pictures, clip and tags
change in the Developer Portal, without a new build, and are live at once.

- [ ] Upload the new clip first. It is the first thing a visitor sees.
- [ ] Description, cover and tags from this kit. A cover may hold no text but the title.
- [ ] The content rating: robots, no blood, a game about shooting each other. Simulated gambling: yes.
      The answers are under [Games of chance and trades](#games-of-chance-and-trades).
- [ ] Put the recorded sounds in place (`npm run sounds`), then `npm run build:wavedash`. Without
      them the build works, but with synthesized sounds.
- [ ] Try the build on wavedash.com, signed in and not: first visit, match, invite, menu.
- [ ] Publish with the update notes. Leave the Creator Fund box unticked; for a first build it is
      ticked by default.
- [ ] The game collects data itself, so their agreement (2.11) wants a privacy notice. The first
      visit links to `/privacy`.

**Later (S to M, server):** Wavedash can now
[tell our server when a player deletes their account there](https://docs.wavedash.com/api/webhooks).
We don't listen yet, so our half of the account stays until they delete it in the game.

---

## CrazyGames

Two stages. **Basic Launch** is the test: 7 to 21 days, at least 500 plays, no ads.
**Full Launch** follows only if they pick the game. What they call strong: 10 minutes of play on
average, 10 to 15 % back the next day, 80 % of visitors playing for at least a minute. A test can be
restarted once, and only in its first 7 days.

They also take games in a frame from our own server, but uploading the client, as on Wavedash, is
better: they recommend it, and `server/index.ts` can go on forbidding frames.

### Basic Launch

| They ask | We have | Missing | Size |
| --- | --- | --- | --- |
| At most 50 MB and 1,500 files | 416 files, 9.6 MB, about 15 MB with the recorded sounds | Nothing | |
| Playing within 20 s | Page and game are 0.8 MB packed | Nothing | |
| Text of at least 11 px at 800 x 450 | The smallest is 12.7 px (HUD). Menu, first visit, settings and HUD measured at three of their sizes, nothing is cut off | Nothing | |
| Same physics at any refresh rate | A fixed step of 64 a second | Nothing | |
| English, original, fit for age 12 | Robots, no blood, a word filter in chat and names | Ask first whether games of chance for coins are fine for age 12, or close the hall there. Some internal file names and item IDs want new names | S |
| Only relative paths: the game runs in a subfolder | Vite can do it (`--base ./`) | Tried: it starts in a frame in a subfolder, but the menu pictures, badges and sounds are missing. 18 built files still ask for them from `/` | S |
| No sign-in but theirs | Hidden on Wavedash by one flag | The same for this build | S |
| No fullscreen of our own | | We go fullscreen on every "Play" (`requestPlay` in `src/InstagibClient.tsx`) | S |
| Nothing that leads to a playable version elsewhere | The front page with its links isn't in portal builds | Invite links: hide them for now. `/privacy` has a Play button; portals need it without | S |
| A privacy notice for new players | The first visit says what we store and links to the page | Nothing | |
| Our server lets them in | `PORTAL_ORIGINS` takes exact addresses; theirs looks like `https://<name>.game-files.crazygames.com` | One setting on release day. Guests' cookies already work in a frame | S |
| Works in Chrome and Edge | | Try it in Edge. Try Safari, or have it switched off there | S |
| Works on a Chromebook with 4 GB | 60 frames a second in a hidden browser with the processor slowed down 6 times, on lowest graphics | A real one. Without a good result they switch the game off there | S |
| Three covers | Ready | Nothing | |
| Two clips | Ready | The cover as the first frame, if we want to do them the favor | S |

Together: **M**. Most of it is one new build mode beside `wavedash`.

### Full Launch

| They ask | We have | Missing | Size |
| --- | --- | --- | --- |
| Their SDK, with start and stop of play | | A script tag and two calls | S |
| Their account signs you in, with their name and picture | The way it works for Wavedash: `server/wavedash.ts`. Their token is checked the same way | The same for them, with their keys and our game's ID | M |
| In the game after one click at most | "Skip" on the first visit | New players straight into a match, name and case afterwards | M |
| Tell them the room, and let friends join | Rooms with codes, links, joining mid-match | Three SDK calls, and joining from their page | M |
| A party gets its own room at once | Private matches | Open one without the menu | S |
| The same people stay together after a match | The room goes on to the next map | Nothing | |
| Their switches for chat and sound | "Hide chat", volume sliders | Obey theirs before ours | S |
| Ads through the SDK, between matches | A break of about 25 s after each match | One call, sound off meanwhile, and going on without an ad | S |

Together: **L**.

---

## Y8

The client can be uploaded, as on Wavedash. They would rather have that than a frame: a server of
our own is no reason for one. People review every game and every update.

| They ask | We have | Missing | Size |
| --- | --- | --- | --- |
| Guests can play | Yes | Nothing | |
| Their account instead of ours | The way it works for Wavedash | Their SDK, and our server asks theirs who a token belongs to | M |
| Progress is saved | On our server | Comes with the account | |
| Silence and a pause when you look away, but an online match goes on for the others | The keys are let go | Sound goes on, and so does a match against bots | S to M |
| No links out | | As for CrazyGames, and the privacy link too: the text has to stand in the game | S |
| Invites lead to their page | | Hide them, or build them on their page's address | S |
| Runs with an ad blocker | No ads | Nothing | |
| A dropped player doesn't break the match | Yes: the place is held, then given up | Nothing | |
| Screenshots, promo pictures, clip | The promo pictures and the clip | Screenshots | S |
| A true answer about AI | | Say yes for the cover and the announcer's voices, and for code | |
| A studio, approved by them | | To be opened. The name can't be changed later | |

Together: **M**, most of it shared with CrazyGames. Their terms (section 10) say that a game without
their logo or intro may not be posted; their developer pages don't ask for one.
