# What /privacy and /terms promise, and what keeps the promise

The words are in `server/pages/legal.ts`. Whoever changes one of these places changes the page
too. "Hand" means that no code does it: somebody has to.

## Privacy

| The page says | Kept by |
| --- | --- |
| Play without account, email or real name | `server/auth.ts` `/auth/guest`: a name is optional; the game socket takes players without a session |
| No cookie for just looking or playing | `res.cookie` appears only in `/auth/guest` (first case, or the first weekly run: `toGuest` in `src/weekly-run.ts`, after the page has shown `GuestNote`), `/auth/wavedash`, `signUp`, `/auth/login`, and `/auth/me` renews a guest's |
| One cookie, `igsession`, 30 days | `server/auth.ts` `cookieOpts`, `server/db.ts` `SESSION_MAX_AGE` (the page reads this number) |
| Settings, name, training times and the last songs heard stay in the browser | `src/settings/stored.ts`, `src/game/training/bests.ts`, `src/music/here.ts` (localStorage); nothing uploads them. A controller's buttons and gyro are read in the browser and stay there: nothing in `src/pad` can send, `tests/pad.test.ts` |
| Online, the name and the crosshair are sent along, for the others in the match and whoever watches. The crosshair is stored nowhere | `{type:'crosshair'}` in `src/game/net.ts`, `crosshair` in the player list of `server/instagib-game.ts`: memory only |
| With a controller, online: where the right stick is goes along with each look, its settings once. Compared with the view, stored nowhere; nothing else about the controller is sent | `encodePosTick` in `src/game/netcodec.ts`, `{type:'stick'}` and `{type:'aim'}` in `src/game/net.ts`; `server/stick-check.ts` is memory only; `tests/pad-fair.test.ts` |
| If they don't fit: no help and no small controller until the match is over. Three matches in a row: a note for a person, deleted like a report | `StickCheck` and `OddSticks` in `server/stick-check.ts`, `oddStick` in `server/reports.ts`; `tests/stick-check.test.ts`, `tests/pad-staff.test.ts` |
| A guest is deleted 30 days after the last visit | `server/guests.ts` `pruneGuests`, `WIPE`, `forget`; `tests/guest-wipe.test.ts` |
| The password is scrambled, we can't read it | `server/auth.ts` `hashPw`: scrypt with a salt per person |
| Letters in the game are kept with the account, with when they were opened and collected, and go with it | `instagib_inbox` and `instagib_letters`: `server/letters.ts`, `server/rewards.ts`, `WIPE` in `server/guests.ts`, `server/account-delete.ts`; `tests/letters.test.ts` |
| Email is optional; two mails only: a link for a new password, and a note to the old address when the email changed | `signUp` in `server/auth.ts`, `/auth/email` in `server/password-reset.ts`; `resetMail` and `emailChangedMail` in `server/mail.ts` |
| Opening a mail loads nothing: the picture at the top is attached to it (`cid:`), no links to pictures, no counters | `attachments` and `page` in `server/mail.ts`; `tests/mail.test.ts` |
| Change it or take it out at any time; other players never see it | `/auth/email` with an empty address; `tests/account-email.test.ts` |
| The link works once, for an hour; we keep a scrambled copy that long | `LINK_MS`, `pruneLinks` and `instagib_password_links` in `server/password-reset.ts` |
| No email in the log, and not to whom a mail went; those lines lose the IP address after 90 days and go with the account | `tests/email-privacy.test.ts` |
| Cloudflare sends the mails and keeps address and subject for 31 days | `server/mail.ts`; Cloudflare's Email Service documentation, read on 25 December 2026. Hand: “Email preview” is off in Cloudflare (Email Sending, instagib.win, Settings), else it keeps the whole mail for about 7 days |
| Mail to support@instagib.win lies in an ordinary mailbox and is deleted on request | Hand: Cloudflare passes it on; no code deletes it |
| Wavedash tells us ID and name; no password | `server/wavedash.ts` `verifyWavedashIdentity`, `wavedashAccount` |
| Totals, achievements and scores go to Wavedash | `src/wavedash.ts` `syncWavedashCareer` |
| What others see: name, level, items, stats, card, boards, online | `/players/:name/card`, `/players/:name/inventory` (`server/economy-routes.ts`), `server/leaderboard.ts`, presence in `server/instagib-game.ts` |
| Who met whom in ranked, per day, and who won: deleted after 30 days. Staff see the pairs where nearly always the same one wins | `server/ranked-pairs.ts` (`KEEP_DAYS`, the page reads it; `dropOldMeetings`, `oneSidedPairs`), `tests/ranked-repeat.test.ts` |
| At the Drive-in: who you have traded with (one line a pair, no more than the trade itself says), stalls, secrets, best time, your case battles (with whom, which case, what came out, who won), that something was sold from the car, and what the games hall's achievements count (coins bet in all, which games, a few firsts), for as long as the account; nothing for guests | `server/hub-marks.ts`, `server/battle-rows.ts`, `WIPE` in `server/guests.ts`, `SHARED` in `server/account-delete.ts` (the other side keeps the count, not who it was); `tests/hub-room.test.ts` |
| Rounds in the games hall (game, bet, result): deleted after 30 days, also of those who don't come back. What was lost today, and the numbers rounds are drawn from: as long as the account | `KEEP_ROUNDS_DAYS`, `forgetOld`, `forgetNext` in `server/casino-book.ts`, `WIPE` in `server/guests.ts`; `tests/casino.test.ts` |
| Everybody there sees name and looks, the car you park and what you have on sale, that you have just bought something on show (nothing of it is kept; who bought what before is only in the seller's own list), at which machine you sit and what you win at it, never a loss; a board shows the last five large wins (name, game, amount; at most 30 days old), or who plays where, both without those who appear offline; today's best times | `boardRooms` in `server/instagib-game.ts`, `boardName` in `server/hub-places.ts`, `lastLarge` in `server/casino-book.ts`, `timesToday` in `server/hub-marks.ts`, `server/hub-corner.ts`, `server/hub-cars.ts`; `tests/hub.test.ts`, `tests/hub-corner.test.ts`, `tests/hub-cars.test.ts` |
| In a match everybody sees whether you aim with a controller | `aim` in the player list of `server/instagib-game.ts`; `tests/aim-kind.test.ts` |
| Friends see that you are in a match, and can join a public one that is not ranked and has room, unless you appear offline | `server/friends.ts`, `server/friends-live.ts` |
| A weekly run is sent as a recording of moves, turns and shots, and played again | `src/game/training/tape.ts`, `server/weekly.ts`, `server/run-worker.ts` |
| The recording goes when the week after is over; the result stays on that week's board | `dropTapes` in `server/weekly.ts`, every hour; `tests/weekly.test.ts` |
| Guests are not on the weekly board until they register | `LISTED` in `server/weekly.ts`; `tests/weekly.test.ts` |
| Admins see every weekly result and can take one off | `/api/admin/weekly/runs` and `/weekly/hide` in `server/admin.ts` |
| Chat is not saved, except the last ten lines of somebody who is reported for chat; 50 lines of the menu's chat in memory | `server/instagib-game.ts` case `'chat'`, `CHAT_HISTORY_MAX`; `said` and `noteLine` in `server/witness.ts` are memory only, `takeReport` in `server/reports.ts` writes them down; `tests/reports.test.ts` |
| A report: who, about whom, why, what the server saw, both addresses scrambled for 90 days | `takeReport` in `server/reports.ts`, `reports` in `CLEAR` (`server/addresses.ts`) |
| Nobody is told who reported them | `/api/report` answers the same whoever it is; no letter in `server/moderation.ts` says so; `tests/reports.test.ts` |
| Nothing happens by itself | only `server/admin-people.ts` calls `act` in `server/moderation.ts` |
| Reports are deleted 180 days after they were closed | `REPORT_DAYS` and `dropOldReports` in `server/moderation-tables.ts`, once a day from `startPrivacyClearing`; the page reads the number |
| We tell a player what we did, and keep it with the account | `letterFor` in `server/moderation.ts` (table `instagib_staff_actions`; it goes with the account, `SHARED` in `server/account-delete.ts`) |
| Admins see which accounts have played from the same address; nobody is blocked for that | `maybeSame` in `server/reports.ts`, read from the log's addresses, so for 90 days |
| A filter stops the worst words; chat can be hidden | `server/profanity.ts`; `hideChat` in `src/screens/settings-rows.tsx` |
| What the log holds | every `logEvent` and `logEventLater` in `server/` |
| Hitting almost every shot writes a line for a person | `recordAim` in `server/instagib-game.ts` (`aim.outlier`) |
| IP addresses are removed after 90 days, from the log, feedback and offers; without an account or a guest of their own, the typed name (and in feedback the browser) goes too | `clearOldAddresses` in `server/addresses.ts`, `tests/addresses.test.ts`; the page reads `ADDRESS_DAYS` |
| The market stores a scrambled IP address with an offer, until it ends or 90 days | `netHash` in `server/addresses.ts` (its key lies beside the database), column `seller_net` |
| Feedback is stored with name, IP address and browser | `server/feedback.ts` |
| An error sends the message and the file, nothing about who; it is cut before it is stored and gone after 30 days | `watchErrors` in `src/telemetry.ts` (only errors in our own files, three a page at most); `plainError`, `ERROR_DAYS` and `dropOldErrors` in `server/browser-errors.ts`; `tests/admin-days.test.ts` |
| What is only counted: maps, modes, votes, ranked searches, how matches go with a mouse and with a controller, where a visit came from, browser, system, loading time, frame rate, graphics | `count` in `server/day-totals.ts` (table `instagib_day_totals`: day, key, number); `server/match-counts.ts`, `server/aim-counts.ts`, `server/visits.ts`, `counted` in `server/telemetry.ts`, sent by `src/run-report.ts`; the test "no key leads back to anybody" in `tests/admin-days.test.ts` |
| How many new players come back is a number per day | `server/first-days.ts` |
| The log knows three steps of a visit: menu, match started, practice started | `trackStep` in `src/telemetry.ts`, `server/telemetry.ts` |
| Cloudflare counts visits | Web Analytics, added at the edge; allowed in the CSP of `server/index.ts` |
| A browser that can't reach us may tell Cloudflare | the `nel` and `report-to` headers Cloudflare adds |
| Fonts, sounds and pictures come from our own server | `public/`; the CSP allows Google Fonts, nothing asks for it |
| Delete account in Settings: everything goes, what is also somebody else's stays with “Deleted player” | `server/account-delete.ts`, `tests/account-delete.test.ts` |
| Nobody can take the name for 30 days | `NAME_HOLD_MS` in `server/gone.ts`; the page reads it |
| Wavedash keeps what we sent; starting there again makes a new account | nothing in `server/wavedash.ts` deletes on their side |
| Copies of the database, for so many days | `scripts/backup-db.ts --keep`. Hand: who runs it and how often |
| We don't sell data; we answer and delete for parents | Hand |

## Terms

| The page says | Kept by |
| --- | --- |
| Coins and items can't be bought with or turned into money | no payment code anywhere; `docs/economy.md` |
| The games hall: coins only, for fun, chances shown, the same for everybody | `server/casino.ts`, `src/game/casino/odds.ts`; `tests/casino-returns.test.ts`, `tests/casino.test.ts` |
| Case battles: each pays for their own, both agree first, the winner gets everything | `server/battles.ts`, `server/hub-battle.ts`; `tests/hub-battle.test.ts` |
| Items never make anyone stronger | the hard rules in `CLAUDE.md`; one hit box for all: `HIT_RADIUS`, `HIT_HEIGHT` |
| The chances of every case are shown | `GET /api/cases` (`casesInfo`), shown on the case screen |
| We can take back items | `adminRevoke` in `server/economy.ts` |
| We can warn, mute, rename, take off the leaderboards, reset a rating, suspend | `act` in `server/moderation.ts` |
| We can close an account | Hand: suspending for good is what we have |
| The code is AGPL 3.0, the recorded sounds are not | `LICENSE`, `NOTICE`, `docs/audio.md` |
