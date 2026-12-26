# Admin Metrics API

A read-only HTTP API for pulling game metrics + traffic, designed for scripts,
dashboards, and agents (no browser login required). It exposes the same
aggregates the in-app `/admin` dashboard renders, plus a one-call consolidated
report.

Metrics reads under `/api/admin/metrics/` accept **either** auth:

1. **A logged-in admin session** (cookie) — the browser dashboard path; can do
   everything including mutations.
2. **A bearer token** equal to the `ADMIN_API_TOKEN` env var — the headless path.
   **Read-only**: only GET/HEAD requests under `/metrics/` accept it. Other admin
   routes, including account lookup, audit logs, code lists and mutations, require
   an admin session. Whoever may not use a route gets the answer of one that doesn't
   exist: `404 {"error":"not_found"}`.

If `ADMIN_API_TOKEN` is unset, token auth is disabled entirely (session-only).

## Setup

```bash
# generate a strong token
openssl rand -hex 32
```

- **Local:** add `ADMIN_API_TOKEN=<token>` to your env (or `.env`) and start the server.
- **Production (Railway):** set `ADMIN_API_TOKEN` as a service variable and redeploy.
  The boot log prints `metrics api: … (token auth ENABLED)` when it's active.

Pass it as a header (either form works):

```bash
curl -H "Authorization: Bearer $ADMIN_API_TOKEN" https://instagib.win/api/admin/metrics/report
curl -H "X-Admin-Token: $ADMIN_API_TOKEN"        https://instagib.win/api/admin/metrics/report
```

## Endpoints (read-only — token or admin session)

| Method | Path | Query | Returns |
|---|---|---|---|
| GET | `/api/admin/metrics/report` | `days` (def 14), `sample` (def 200, max 200) | **One-call snapshot:** `{generatedAt, via, live, overview, timeseries, recentModeBreakdown, funnel, mail, weekly}` |
| GET | `/api/admin/metrics/overview` | — | KPIs: accounts, matches, kills/deaths, global accuracy, XP, avg lifetime, DAU/MAU stickiness, + 24h/7d/30d windows |
| GET | `/api/admin/metrics/timeseries` | `days` (def 30) | Dense daily series: matches / logins / registrations / active players (zero-filled) |
| GET | `/api/admin/metrics/retention` | `days` (def 14) | D1/D7 cohort retention by registration day |
| GET | `/api/admin/metrics/matches` | `limit` (def 50, max 200), `before` (keyset id) | Recent recorded matches (kills/deaths/won/headshots/accuracy/offline/xp/mode) |
| GET | `/api/admin/metrics/players` | `sort` (kills\|games\|level\|accuracy\|xp\|recent), `q`, `limit` (def 100) | Searchable player table |
| GET | `/api/admin/metrics/weekly` | `week` (def this one: Mondays since 5 Jan 1970) | The weekly challenge: players (guests among them), runs sent, how many of each medal, credits paid, runs hidden |
| GET | `/api/admin/weekly/runs` | `week` (def this one) | Every player's best run of a week, hidden ones and guests' too. `late`: ms it arrived later than it should have; `parted`: the tick from which the browser saw another run than the server |
| POST | `/api/admin/weekly/hide` | body `{id, week, hidden}` | Takes a run off the board, or puts it back. An admin's session only, not the token |
| GET | `/api/admin/metrics/live` | — | `{online, inMatch, rooms}` right now (same as the public `/api/live`) |
| GET | `/api/admin/metrics/funnel` | `days` (def 14, max 90) | Per day × source (`web`/`wavedash`/`guest`): menu views, match starts, practice-bot starts, registrations, sign-ins, recorded matches + distinct players |
The staff page itself doesn't use most of these any more: they read the whole log on the
game's thread, so on a big database a call can hold the game up for a moment. It uses the
day totals below. Of the token routes it still asks `weekly`, `ranked-pairs`,
`matches-by-time` and `feedback`.

### Admin-session-only (everybody else gets `404 not_found`)

| Method | Path | Body |
|---|---|---|
| GET | `/api/admin/lookup` | `?username=` → that account's admin/verified flags |
| GET | `/api/admin/audit` | `?event=&limit=` → recent audit events |
| GET | `/api/admin/reports` | `?state=closed` for the last 100 closed ones → reports by player, the heaviest first |
| GET | `/api/admin/reports/:id/said` | → a guest's reported chat lines. Reading them is a line in the log |
| GET | `/api/admin/today`, `/api/admin/queue`, `/api/admin/players`, `/api/admin/find`, `/api/admin/log` | what the pages Today, Queue, Players, the search and Log show |
| GET | `/api/admin/days` | `?back=7\|30\|90` → the totals of that many days, of as many before them, and day by day what a chart needs. The keys are in `server/day-totals.ts` and `server/match-counts.ts` |
| GET | `/api/admin/economy` | → coins and items held, who has most, prices of 30 days, odd sales; kept 10 minutes |
| GET | `/api/admin/economy/pace` | → what new players have after 1, 5 and 20 hours, next to the simulation |
| GET | `/api/admin/tech` | `?back=` → memory, database, download, and what broke in browsers |
| POST | `/api/admin/exported` | `{what, rows}`: before a table is saved as a file, so the log knows |
| POST | `/api/admin/reports/close` | `{reports: [ids], outcome: 'acted' \| 'nothing'}`; everybody who reported gets a thank-you letter |
| POST | `/api/admin/reports/reopen` | `{reports: [ids]}` |
| GET | `/api/admin/people/:idOrName` | → one player: numbers, standing, what was done, reports, who may be the same person |
| POST | `/api/admin/act` | `{player, kind, reason, length?, note?, name?, reports?}` (kinds, reasons and lengths: `src/admin/people.ts`, `src/game/moderation.ts`) |
| POST | `/api/admin/undo` | `{id}` of an action |
| POST | `/api/admin/verify` | `{username, verified?}` |
| POST | `/api/admin/grant` | `{username, admin?}` |

## The consolidated report

`GET /api/admin/metrics/report` is the recommended single call for analysis. Shape:

```jsonc
{
  "generatedAt": 1717800000000,
  "via": "token",                  // or "session"
  "live": { "online": 12, "inMatch": 8, "rooms": 3 },
  "overview": { "totalAccounts": …, "totalMatches": …, "globalAccuracy": …,
                "stickiness": …, "windows": { "day": …, "week": …, "month": … } },
  "timeseries": [ { "day": "2026-06-01", "matches": …, "logins": …,
                    "registrations": …, "activePlayers": … }, … ],
  "recentModeBreakdown": { "sampled": 200, "byMode": { "ffa": …, "duel": …,
                           "tdm": …, "ranked": …, "unknown": … },
                           "online": …, "offline": … },
  "mail": { "today": 4, "perDay": 300, "on": true,
            "days": [ { "date": "2026-06-01", "sent": …, "bounced": …, "failed": … } ] },
  "weekly": { "week": 2972, "id": "flick", "players": …, "guests": …, "runs": …,
              "bronze": …, "silver": …, "gold": …, "star": …, "paid": …, "hidden": … }
}
```

## Notes & caveats

- Token comparison is constant-time (`crypto.timingSafeEqual`); a wrong/missing
  token returns `404 not_found`.
- Metrics include player activity. Treat the token as a sensitive secret; it
  does not grant access to the `/audit` log.
- Match `mode` is read from the match audit detail; rows logged before mode
  tracking fall under `"unknown"` in `recentModeBreakdown`.
- All aggregates are read-only over data already stored (no new write paths); the
  API adds no load beyond the queries themselves.
