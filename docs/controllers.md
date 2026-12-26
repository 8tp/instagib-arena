# Controllers

The game takes any controller the browser knows, on the first press. The code is in `src/pad/`.
Without a controller only `now.ts`, `use.ts` and `watch.ts` are in the first load; the rest is
fetched when a pad shows up.

## What works where (read on 25 December 2026)

| | Chrome, Edge, Opera | Firefox | Safari |
| --- | --- | --- | --- |
| Buttons and sticks | yes | yes | yes |
| Vibration | yes | no: it only has an older way that is on its way out | yes |
| Sound after a button | yes: a button counts as a click | needs one click or key ("Click for sound") | needs one click or key |
| Gyro aim | yes, by WebHID | no WebHID | no WebHID |
| Switch 2 Pro Controller | Chrome and Edge, by cable, after "Connect" once. No Bluetooth, no vibration, no gyro for now | no | no |

Drawn as: Xbox, PlayStation, Nintendo. Anything unknown is drawn as Xbox. Xbox controllers have
no gyro. Gyro is read from DualShock 4, DualSense, DualSense Edge, Switch Pro and Joy-Cons.

- [Browser support, MDN's data](https://github.com/mdn/browser-compat-data) and
  [the `gamepad` policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Permissions-Policy%2Fgamepad).
- A button as a click: [Chromium](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/modules/gamepad/navigator_gamepad.cc);
  Safari doesn't ([217675](https://bugs.webkit.org/show_bug.cgi?id=217675), [264179](https://bugs.webkit.org/show_bug.cgi?id=264179));
  Firefox has [a test for it](https://searchfox.org/firefox-main/source/testing/web-platform/tests/gamepad/gamepad-grants-user-activation-manual.tentative.html), and nothing we found says that it is released.
- Reports: [Linux' PlayStation driver](https://github.com/torvalds/linux/blob/master/drivers/hid/hid-playstation.c),
  [notes on Switch pads](https://github.com/dekuNukem/Nintendo_Switch_Reverse_Engineering),
  [SDL's Switch driver](https://github.com/libsdl-org/SDL/blob/main/src/joystick/hidapi/SDL_hidapi_switch.c).
- Switch 2 Pro Controller: by cable it says nothing until it was greeted over USB (`src/pad/usb.ts`).
  What it wants to hear, in which order its buttons come, and that its sticks end at about 0.8:
  [SDL's Switch 2 driver](https://github.com/libsdl-org/SDL/blob/main/src/joystick/hidapi/SDL_hidapi_switch2.c)
  and a browser project that did the same with WebUSB and measured what Chrome then shows,
  [kaillera-next, pull request 79](https://github.com/kwilson21/kaillera-next/pull/79). Our lines are
  written from what they say, not copied. Its gyro is left out: what we read about its reports
  doesn't agree ([HIDMaestro 66](https://github.com/hifihedgehog/HIDMaestro/issues/66),
  [wavebird 25](https://github.com/murphyjt/wavebird/pull/25)).
- What is on the back: [Chromium's gamepad code](https://github.com/chromium/chromium/tree/main/device/gamepad)
  tells an Xbox Elite's four paddles apart only on Windows. Elsewhere they copy the buttons chosen in
  Xbox's own program, and the page says so. A DualSense Edge's back and Fn buttons aren't in it at all:
  they come with the sensor's report ([where they stand in it](https://github.com/libsdl-org/SDL/blob/main/src/joystick/hidapi/SDL_hidapi_ps5.c)).
  "Back buttons" in Settings opens that line and leaves gyro aim off; the browser asks once.
- Turning in "player space": [GyroWiki](http://gyrowiki.jibbsmart.com/blog:player-space-gyro-and-alternatives-explained).

## What can't be done, and why

- **Gyro without a question.** The browser shows its own window once, with a mouse click or a
  button press behind it. No page can pick the controller for somebody.
- **Gyro in Firefox and Safari.** They have no way to read the sensor. The row in Settings says so.
- **Gyro inside another site's frame** (Wavedash, portals) only if that site writes
  `allow="gamepad; hid"` on the frame. Buttons and sticks need `gamepad` there too.
- **The home button.** The computer keeps it. It can't be bound.
- **Email and password on our keyboard.** Those are typed on a real one: it says so.
- **The paddles of an Elite on a Mac.** The browser only sees the buttons they copy.
- **A Switch 2 Pro by Bluetooth.** The browser doesn't get it.

## How it feels: the Controller tab

`src/game/stick-look.ts` is all the right stick does, one file for the page, the match and the server.
`src/screens/pad/` draws it: `Console.tsx` (the controller, its screen is the menu's street), `Curve.tsx`,
`paint.ts` (the one loop, only while the tab is open). Trying it out runs the same `Hands` as a match
(`padNow.tools.play`) on `src/pad/tryout.ts`, which is a `PadGame` like the match is. Over a match the
renderer is busy: there `flat-try.ts` turns photographs of that street (`scripts/try-pictures.mjs`).

- **One setup for each kind** (`PAD_KINDS`): `Settings.pad.by[kind]` keeps only what differs from how the
  game comes. The one in your hands counts, and "Reset page" puts only that one back. A setup from before,
  one for all, is where each kind begins.
- **The curve** goes through two points, at 30 % and at 70 % of the way. Four are ready, any other pair is
  your own: the two yellow grips.
- **Aim assist** is a switch here, `assist` ([below](#aim-assist-and-the-small-controller-beside-a-name)). The
  robots on the drawn street give it too. The curve knows nothing about it, and nothing else in `src/pad/` knows
  where a player stands (`tests/pad.test.ts`).

Why it comes as it comes, for a game where one shot decides:

| | As it comes | Why |
| --- | --- | --- |
| Curve | Smooth: slow near the middle, 11 % of the speed at 30 % of the way | Small corrections win a one-shot fight. Other games come with such a curve too ([Call of Duty's "Standard"](https://allthings.how/best-modern-warfare-4-controller-settings-for-deadzone-and-response-curve/)). Straight is there for those who train with it, as [Aimlabs](https://aimlabs.com/articles/?p=4425) says to begin with |
| Dead zone | 10 % | Aimlabs begins at about 5 % and goes up until nothing drifts; Call of Duty comes with 15. Where a stick rests is already taken off, so this is only for trembling |
| Full speed at | 92 % | Old sticks don't reach their end everywhere. Halo has [the same setting](https://www.windowscentral.com/best-halo-infinite-controller-settings) |
| Edge boost | +160°/s, there after 0.25 s | To turn around without making aiming fast. In Apex it is the "extra yaw", and [some switch it off](https://exputer.com/features/apex-alc/) to have the same speed everywhere: 0 does that |
| Zoomed in | 60 % | |

"Quick" is fast from the middle on and flat after it, like Call of Duty's "Dynamic". Overwatch's
[dual zone](https://us.forums.blizzard.com/en/overwatch/t/controller-settings-brief-guide-for-new-players/727561),
slow until 90 % and then at once all of it, is "Fine" with a boost without a ramp.

## Rules

- The left stick is never faster than the keys (`tests/pad-match.test.ts`). In the weekly challenge
  it goes eight ways, because a run is recorded as keys and played again by the server.
- Look speeds are degrees per second, the same at any frame rate.
- Buttons and gyro stay in the browser. Online the server is told that you aim with a controller, because the
  others see it, and with each look where the right stick was. It compares the two and keeps neither
  (below). Settings are kept with the others (`Settings.pad`).
- Pulled out in a match, it opens the pause menu and says "Controller disconnected"; the feet stop.
  Back in, or with another controller, one press goes on, and that press fires nothing. A click on
  Resume goes on with the mouse. Against bots the match waits. Online it can't: nobody is safe from
  shots for pulling a plug.
- The server treats a controller like the keys and never holds its player back
  (`tests/pad-match.test.ts`, against the real server).
- "Next song" is a key without a button: the player stands in the pause menu.
- `padNow.playing` answers "is somebody playing?" for mouse and pad. Don't ask
  `document.pointerLockElement`: with a pad nobody catches the mouse. Use `isCaught()`.

## Aim assist, and the small controller beside a name

One rule stands over both: **saying "controller" must never be worth anything to somebody with a mouse.**

1. The help is so small, and hangs so much on the stick, that a mouse is still clearly better.
2. Whoever says they have a controller turns like a stick. The server compares the two.
3. The small controller beside a name follows what the server saw.

This doesn't make cheating impossible. It makes this way of cheating a bad deal.

### What it does

Near an enemy you can see, the view goes along with **a fifth of that enemy's own movement**, and never
faster than 18 degrees a second (`src/game/pull.ts`, `src/pad/assist.ts`). "Near" is on the body or a little
beside it: at most 2.5 degrees. All of it up to 25 m, less from there, nothing from 65 m on. With
only the left stick in use it is about a third of that.

It never does any of this:

| Never | Kept by `tests/pad-assist.test.ts` |
| --- | --- |
| Turn the view with both sticks at rest | "with the sticks at rest nothing turns" |
| Turn it because of somebody who stands still, or because you run, turn or jump | "somebody who stands still never moves the view" |
| Move to an enemy, or to the head. It follows movement, it doesn't know a place to go to | "never pulled up to the head" |
| Jump over to somebody who runs through in front | "takes nothing along" |
| Know about anybody behind a wall, with a spawn shield, or of your own team | "nobody behind a wall" |
| Help more at another frame rate | "the same help at 30 frames as at 360" |
| Touch a shot: its direction, its moment, the hit box. The server's hit test knows nothing about it | nothing in `server/` hands it over |

It is off with gyro aim, for three seconds after the mouse or a key, in ranked, in drills where a best is
kept, in the weekly challenge, and with "Aim assist" off in Settings (`mayHelp` in `src/game/nearby.ts`,
`Hands` in `src/pad/hands.ts`).

### Why a fifth, and why nothing gets slower

`scripts/pad-bench.ts` lets made-up players aim at the real bots on nine maps. They are as quick and as
exact as people in published tests: a mouse gets
[3.8](https://www.yorku.ca/mack/gi2009.html) to
[4.7 bits a second](https://www.csit.carleton.ca/~rteather/pdfs/CHI2017_fitts_game_controllers.pdf), a
thumbstick [1.5 to 2](https://www.yorku.ca/mack/FuturePlay1.html). Hits a minute in half an hour on each map:

| | Casual | Good | Expert |
| --- | --- | --- | --- |
| Stick with the pull, against the same stick without | +14 % (±10) | +9 % (±5) | +4 % (±4) |
| Stick with the pull, against a mouse | -73 % | -66 % | -58 % |
| **A mouse that a program turns into a stick, with the pull, against the same mouse as it is** | **-8 %** (±4) | **-6 %** (±3) | **-4 %** (±2) |

- **It is a small help.** Honest about it: for good players it is hardly more than what chance does in a match.
- At 0.3 the stick gains nothing we could measure, and the disguised mouse comes closer (-6, -4, -3 %).
- **Slowing the stick near an enemy**, as other games do, helps whoever aims well with something else. With a
  quarter slower the disguised mouse was as good as the plain one, and with both it was 4 to 8 % better. So it
  is built and stays at 0.
- The made-up players don't aim by strafing and don't zoom. The bench can say what a disguise is worth. How the help
  feels, only people can.

Others help more. Black Ops 7 goes along with somebody in full only while the right stick follows them
([November 2025](https://www.callofduty.com/patchnotes/2025/11/call-of-duty-black-ops-7-preseason-patch-notes)),
which is where ours comes from. Apex called its own "too strong" and took a quarter off on PC
([Season 22](https://www.ea.com/games/apex-legends/apex-legends/news/shockwave-patch-notes)).
Halo [slows the stick and goes along with whoever strafes](https://www.halopedia.org/Magnetism), less with distance.

### What the server looks at

With each look the page sends where the right stick was, and once how that stick is set. `server/stick-check.ts`
runs the same curve over it (`src/game/stick-look.ts`) and compares. Whatever no stick, no pull and no slow
connection explains is added up over 150 degrees of turning. If more than a fifth of the turning is left over in
four of five such stretches, or half of ten shots go beside the view, then for the rest of that match there is
no help and no small controller. Nothing else happens, and the next match believes them again. A new
connection doesn't.

An honest player must never lose it. So there is room for lost packets, 30 to 360 frames, a stick that
drifts or only knows all or nothing, zoom, doors, and changing over to the mouse. The worst of 288 made-up honest
sticks had 7 % left over, and three real matches with the made controller 0 %.

After three matches in a row that don't fit, the staff's queue gets one line, "Not like a controller", at most
once a month for a person. No machine bans, kicks or mutes anybody for it.

### Ways around it that we tried

| | Does it work? | What it is worth against just using the mouse |
| --- | --- | --- |
| A program or an adapter turns the mouse into a stick, or a made-up `Gamepad` in the page | Yes. **The server can't see it**: to everybody it is a real stick | 4 to 8 % fewer hits |
| Gyro, sent as a stick by Steam | Yes, the same | 54 to 64 % fewer hits than a mouse. For somebody with gyro it is between nothing and 10 % more |
| A changed page that turns with the mouse and makes up a stick to go with it | Yes, as long as a stick could turn like that | Between nothing and 6 % more hits. Whoever changes the page could write an aimbot instead, and that is what `recordAim` and reports are for |
| The same, and the stick doesn't fit | No: noticed after about 600 degrees of turning | Nothing |
| The mouse for one shot, then back | No: a mouse or a key takes the help for three seconds, and the small controller goes at once | Nothing |
| Reconnecting, or saying it again | No: it is still the same match | Nothing |
| A changed page that says "gyro", or sends no stick | It gets the small controller, for that we take its word | Nothing: with gyro there is no help |

If one of these ever pays, make the help smaller.

### Turning it down, and finding out if it is right

- The server sends both numbers when somebody joins: `PAD_PULL` and `PAD_SLOW`
  ([DEPLOYMENT.md](DEPLOYMENT.md)). Both 0: off for everybody at once, without a new version. Without a server, against
  bots, the numbers in `src/game/pull.ts` count.
- `/admin`, Game, "What they aim with": hits a minute and accuracy with a mouse, with a controller, with a
  controller and its help, and with gyro, for four groups of levels (`server/aim-counts.ts`). A match counts for what somebody
  aimed with for four fifths of it, not in ranked and not with only bots. If the third column comes near the first, turn it down.

## A new page

It works by itself: directions go to whatever lies there, A presses, B goes out, the shoulders
change tabs, the right stick scrolls. On a slider the D-pad changes it and the left stick goes on to what
lies beside it. For that a page only has to be honest about itself:

- Things to press are buttons, links, fields or have a role. `Slab`, `Tabs`, `Switch`, `Slider`
  and the others in `src/kit` do that.
- One big yellow `Slab` is the main action. It gets A, or X when the frame is elsewhere.
- `data-first` where another place should be first.
- Esc closes it, and the way out has `sound='back'`: with the `back` symbol, or in a dialog. That
  button gets B. `data-pad='out'` says so for any other, like "Leave" while
  you wait for players or watch a match. In the pause menu B goes on playing.
- Two arrows beside each other (`back` and `next`, neither a way out) get the shoulder buttons, where
  there are no tabs.
- A tab list has `role='tablist'`.
- The small row at the bottom right only says what no sign on the page says: "Select" where the frame
  is, "Scroll", "Back" where no button carries B. `data-does='Vote'` on a button puts a better word
  there than "Select".
- **A key in a text goes into `<Cap>`** (`src/kit`). It shows the key, or the controller's button
  for whoever has one in their hands:
  - `<Cap>Enter</Cap>`, `Esc`, `Space`, `Tab`, `1` to `4` need nothing else. While 1 to 4 or Enter
    are shown in a match, the D-pad and the button for "Inspect" press them.
  - `<Cap pad='dash'>{keyName(keys.dash)}</Cap>` for something you do (`PAD_ACTIONS` in `settings.ts`).
  - `<Cap pad='yes'>`, `'no'`, `'L'`, `'R'` for A, B and the sticks. `pad=''` shows nothing.
  - `<Cap pad='center' code='KeyR'>R</Cap>` for a key that no action has: while the hint is there, the
    button for `center` presses R.
  - `plain` for text that isn't in a cap with the keyboard.
- On a canvas: `padNow.tools?.paint(g, 'jump', size)`.
- `data-pad='no'` takes something out of the way, `data-pad='only'` keeps everything else out.
- `data-pad='sticks'`: both sticks are tried out there. While it is in the picture the right one scrolls
  nothing, and with the frame on it only the D-pad goes on. It shows by itself that it is the one.
- `.is-stuck` on the first thing of a column that stays at the top while rows go by under it: what it
  covers counts as scrolled away, and the frame never stops under it.

## Every place that names a key

| Where | Keyboard and mouse | Controller |
| --- | --- | --- |
| `ui/LoadingScreen.tsx`, tips | the keys for boost, dash, jump, scores | their buttons |
| `screens/match/MatchMenu.tsx`, the key row on the loading screen, in the first matches and in the menu | WASD, jump, dash, fire, boost, scores | left stick and buttons |
| `ui/replay-cards.tsx`, winner and play of the game | Skip `Space` | Skip `A` |
| `ui/training/TrainingHud.tsx` | `Enter`, the scores key, the restart key, `1` to `9` for the drills | Inspect, Scores, Chat; the D-pad and `A` in the list |
| `game/training/first-marks.ts`, boards in the first minute | mouse, forward, fire, jump, boost, dash | sticks and buttons |
| `screens/Called.tsx`, a friend asks while you play | `Esc` to answer | Menu |
| `screens/RankedFound.tsx` | `1` to `3`, `Enter` | D-pad and Inspect in a match; the frame and `A` in the menu |
| `screens/live/KillReport.tsx`, on the killcam | Report `R`, then `1` to `4` | the button for "Center view", then the D-pad: left, up, right, down |
| `admin/`, the staff page: find, take back, the open reports | `Ctrl K`, `Z`, `J` `K` `1` to `4` `X` `Enter` | nothing: the frame goes to the same buttons |
| `screens/settings-rows.tsx`, Controls | the keys to change | the same: these are the keyboard's. The controller's are in its own tab |
| `game/game.ts`, "Click the arena to play" | when the mouse is let go | never: nothing has to be caught |
| `screens/Home.tsx` and `pages/Landing.tsx`, "Needs a controller or a keyboard and mouse" | on a phone or tablet | gone with the first button, and Play works (`pad/touch.ts`) |
| `pad/layer.ts`, "Click for sound", on a touch device "Tap for sound" | never | once, where a button doesn't count as a click |

A page that brings another one uses `Cap`, and adds a line here.

## Fifteen minutes with real controllers

Only real ones can prove these. Chrome on a Mac or Windows, Steam closed, the riskiest first. If something
is wrong, `/?uilab=padview` shows what the browser gives, and "Copy all of it" takes it along.

**Switch 2 Pro, by cable** (tried only with a made one so far)
1. Settings, Controller, "Switch 2 Pro", Connect, pick it, press A. The page draws a Switch controller.
2. Every button once: the same one lights up, A is the right one, B the lower one, and GL, GR and C are there.
3. Both sticks all the way round: the dots reach the dashed ring and rest in the middle.
4. Play a match. Pull the cable and plug it in: does it need Connect again?

**DualSense Edge, by cable, then over Bluetooth**
1. The signs are cross, circle, square and triangle.
2. "Back buttons" on, pick it once in the browser's window, put Jump on a back button, jump with it.
3. Gyro aim on. Turn it left: the view goes left. Tip it up: up. On the table the view stands still.
4. The same over Bluetooth. **Nobody has tried it**: do all buttons still work? If the controller doesn't
   answer, gyro turns itself off and says "Gyro off: no answer". Then turn gyro off: do the buttons work?
5. Close the page and open it again. Gyro is on without a question.

**Xbox, an Elite if there is one**
1. Press A on the front page without touching the mouse. The frame appears. A again: Play. Is there sound?
2. Play a match. Does it shoot at the right moment? Does it shake when you hit?
3. Pull it out while you run: the menu opens and says so. Back in, one press goes on and fires nothing.
4. An Elite's paddles: four buttons of their own on Windows, copies on a Mac, and the page says so.

**How it feels**: Settings, Controller. The four curves, "Turning", "Edge boost" and where the triggers
fire, with the street on the drawn controller to try them on.

## Filming with the fake controller

`scripts/fake-pad.js` is a controller made of code. Paste it into the browser's console on the page,
then:

```js
fakePad.plug('xbox');                          // or 'playstation', 'nintendo'
await fakePad.tap('a');                        // the frame appears
// The Locker: along the shelf, put something on, next shelf
for (let i = 0; i < 6; i++) { await fakePad.tap('right'); await new Promise((r) => setTimeout(r, 350)); }
await fakePad.tap('a'); await fakePad.tap('rb');
// A match: run, look around softly, jump, fire
fakePad.stick('left', 0, -1);
await fakePad.sweep('right', 0.5, 0, 900);     // starts and ends slowly
await fakePad.tap('lb'); fakePad.hold('rt'); fakePad.let('rt');
fakePad.stick('left', 0, 0);
```

Move the real mouse as little as possible: from 8 pixels on it takes over.
