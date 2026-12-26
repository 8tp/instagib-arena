# Wavedash distribution

Public game: https://wavedash.com/games/instagib-arena

Developer Portal: https://wavedash.com/dev-portal/8tp/instagib-arena

`wavedash.toml` targets the Instagib Arena project under the **8tp** team. The
Wavedash build hosts the browser client; the authoritative server and APIs stay
at `https://instagib.win`. `.env.wavedash` contains public build settings only.
The Wavedash SDK is injected by the platform and initialized when the game menu
mounts. Memory routing handles Wavedash's `/embed` entrypoint.

## Upload an update

Install the official CLI: https://docs.wavedash.com/getting-started/quickstart

Authenticate with `wavedash auth login`, or supply `WAVEDASH_TOKEN` through your
shell's secret manager. Never add the API key to a Vite environment variable,
source file, build, or commit.

```sh
npm run sounds            # the recorded sounds; without them the build has synthesized ones
npm run build:wavedash
wavedash build push -m "Describe the update"
```

Configure the public and playtest `WAVEDASH_GAME_CLOUD_IDS` on the server
(see Accounts below). Wavedash's frame hostname is
`<gameCloudId>-<8-digit user hash>-<8-digit build hash>.builds.wavedashcdn.com`.
The first hash changes per player. An exact hostname copied from the developer's
browser would reject everyone else, breaking both sign-in and multiplayer.
The server accepts that exact HTTPS format for the configured game clouds only;
other games, lookalike hosts, ports, and additional subdomains remain blocked.

`CASINO=site` on the server and a restart close the Drive-in's games hall and case
battles for players on Wavedash only; no new build is needed (`docs/casino.md`, "Off").
`PORTAL_ORIGINS` can still list explicit origins for other trusted portals, but
is not needed for Wavedash once the game cloud IDs are configured. New players
and new builds do not require origin variable changes.

Open the returned playtest URL and verify loading, multiplayer, solo play, and
account sign-in. Then:

```sh
wavedash publish BUILD_ID --yes
```

Railway's variable changes rebuild the configured GitHub branch. Until this
server patch is merged there, use `railway variable set --skip-deploys` and
deploy the patched checkout with `railway up --detach` after changing variables.
Otherwise an automatic rebuild can replace the portal support with older code.

## Games of chance

The games hall at the Drive-in and case battles are open here as on the site. The listing says so, and
what to answer in the content rating is in
[`distribution-kit.md`](distribution-kit.md#games-of-chance-and-trades). The server's switch closes both
if Wavedash asks for it (`CASINO`, [`casino.md`](casino.md)).

## Accounts and server permissions

Trusted portal origins receive credentialed CORS, the resource-policy header
required by Wavedash's isolated frame, permission for API writes, and WebSocket
access. Other cross-site writes remain blocked. Portal login creates a Secure,
HttpOnly, SameSite=None, Partitioned cookie; the ordinary website retains its
first-party SameSite=Lax session. Wavedash builds automatically exchange the signed-in player's gameplay JWT
for an Instagib session. The server verifies RS256 against Wavedash's JWKS,
issuer, audience, expiry, gameplay scope, and `WAVEDASH_GAME_CLOUD_IDS`.
Configure both the public and playtest cloud IDs (not the developer project ID):

```
WAVEDASH_GAME_CLOUD_IDS=mx766dp51dw5hdazmky9js6k3s8g28j3,mx71jy4adp5eh9p0hap6c3qk5s8g2wqc
```

The stable Wavedash user ID maps to a separate Instagib account. Existing names
are never automatically linked or promoted to staff. The account shares the
same server-backed XP, inventory, career, ranked access, and site leaderboards
as a regular account. Passwordless platform accounts cannot use password login.
Ordinary username/password accounts remain available in both builds.

## Platform career

Six numeric stats are defined: `total_kills`, `total_deaths`, `total_games`,
`total_wins`, `best_kill_streak`, and `headshots`. The visible numeric descending
leaderboards are `career-frags`, `career-wins`, and `best-kill-streak`.
Achievements: `first_frag` (1 frag), `first_win` (1 win), `centurion` (100 frags),
`rail_master` (1,000 frags), and `unstoppable` (10-frag streak).

The client reads authenticated server career totals on sign-in, every 15 seconds,
and when the page becomes visible. Bot/practice XP never enters these totals.
It writes through the injected SDK, checks stat readiness, flushes immediately,
and reports failed persistence. Best-score updates are idempotent. Instagib's
server remains the canonical source of progress; no client POST can submit
online career totals. Wavedash's public SDK permits client score writes, so its
platform boards do not add a separate server-verified anti-cheat guarantee.
No developer API key is needed or included in the browser or game backend.

## Room invites

Wavedash builds share the public game page, for example:
`https://wavedash.com/games/instagib-arena?wvdsh_join=JM9M2`.
Wavedash forwards `wvdsh_join` as `getLaunchParams().join`; the client validates
and uppercases that Railway room code, then joins after account sign-in and
first-run onboarding. The map comes from the authoritative server.

These are custom launch parameters for our existing Railway rooms, not Wavedash
SDK lobby IDs. `getLobbyInviteLink()` requires membership in a Wavedash SDK lobby,
so it is not used for these room codes. Copy buttons use Wavedash's `copyLink()`
to access the host page's clipboard. Ordinary site invites still use `/play?join=`.
Never share a player's `builds.wavedashcdn.com` iframe URL: it belongs to that
player's session and does not launch a fresh Wavedash identity for the invitee.

## Store assets

The listing's description, pictures, clip, tags, input (keyboard and mouse, controller) and
language live in the Developer Portal, change without a new build, and are live at once.

- **Cover:** `design/marketing/covers/cover-1920x1080.jpg`. Wavedash allows no text on a cover but the
  game's title, so nothing else goes on it.
- **Description:** `design/marketing/wavedash-description.txt`.
- **Tags, clip, update notes and the checklist for a release:**
  [`distribution-kit.md`](distribution-kit.md).
