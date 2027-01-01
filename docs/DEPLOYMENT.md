# Deployment

Instagib Arena ships as **one Node process** that serves the built client, the
stats API, and the `/ws/instagib` game socket on a single port (default
`8787`). There's nothing else to run — no separate API tier, no external
services. Put a TLS terminator / reverse proxy in front and you're live.

For what the process actually does, see the [README](../README.md) and
[ARCHITECTURE](./ARCHITECTURE.md).

---

## 1. Docker

The repo includes a multi-stage [`Dockerfile`](../Dockerfile): a build stage
compiles the client to `dist/` and the server to `dist-server/`; a lean runtime
stage installs production deps only and copies both in. `server/`, `src/game/` and
`tsx` come along for `scripts/backup-db.ts`. The start command, with the memory
limits, is the `CMD` of the Dockerfile and nowhere else.

```bash
docker build -t instagib-arena .
docker run -p 8787:8787 -v "$PWD/data:/app/data" instagib-arena
```

The image uses Node 24 LTS on Debian 13, removes npm/Yarn from the runtime, and
drops to the `node` user before serving. Its entrypoint fixes data-volume
ownership so existing volumes from the former root process remain usable.

The SQLite stats DB lives at `/app/data`, so **mount a persistent volume there**
or you'll lose all stats/accounts when the container is replaced. Open
<http://localhost:8787>.

To configure, pass env vars with `-e`, e.g.:

```bash
docker run -p 8787:8787 -v "$PWD/data:/app/data" \
  -e APP_BASE_URL=https://arena.example.com \
  instagib-arena
```

---

## 2. Reverse proxy with TLS

Terminate TLS at a reverse proxy and forward to the container/process on
`localhost:8787`. The game uses a WebSocket on the **same origin** as the page
(`/ws/instagib`), so the proxy must let that connection upgrade.

### Caddy (recommended — WS upgrades are automatic)

```caddyfile
arena.example.com {
    reverse_proxy localhost:8787
}
```

Caddy provisions TLS automatically and proxies WebSocket upgrades transparently,
so `/ws/instagib` just works — no extra config.

### nginx

You must explicitly forward the `Upgrade` / `Connection` headers on the WS path
(`location /ws/instagib { proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_http_version 1.1; proxy_pass http://localhost:8787; }`),
otherwise the game socket fails to connect.

When fronting the app with a real domain, set `APP_BASE_URL` (see below) to that
HTTPS origin so the WebSocket origin allow-list accepts your browser clients.

---

## 3. Railway (recommended PaaS)

Instagib Arena is an ideal fit for Railway: one always-on container with
WebSockets, a persistent volume, and a free HTTPS domain. The repo ships a
[`railway.json`](../railway.json) that builds from the `Dockerfile` and
health-checks `/api/health`.

**One-time setup**

1. **Create the project** — Railway → _New Project → Deploy from GitHub_ (or
   `railway init` then `railway up`). It auto-detects the `Dockerfile` +
   `railway.json`.
2. **Add a Volume mounted at `/app/data`** (service → _Volumes_). The SQLite
   stats DB lives there; without it, stats reset on every redeploy.
3. **Pick the region closest to your players** (service → _Settings → Region_).
   It's an FPS — round-trip latency is the whole game, and you're single-region
   by design.
4. **Generate a domain** (_Settings → Networking → Generate Domain_) and set
   `APP_BASE_URL` to that `https://…up.railway.app` origin (_Variables_) — it's
   the WebSocket origin allow-list.
5. **Create your admin account** — register your own account first, then set
   `ADMIN_USERNAMES` (_Variables_) to that existing handle and redeploy. Public
   registration cannot claim a configured admin name. Promotion happens on boot.
   An admin who forgets the password gets no link by mail. In a shell on the server:
   `node --import tsx scripts/set-password.ts <name>`, then type the new password.

> **Critical: run exactly ONE instance.** The game server holds all room/match
> state in memory and stats in local SQLite, so it must not be horizontally
> scaled. Keep replicas at **1** (the default; `railway.json` also pins
> `numReplicas: 1`). Two+ instances would split players across isolated,
> non-communicating servers and fork the SQLite file.

**Notes**

- Railway injects `PORT`; the server already binds to it — no port config needed.
- WebSockets + TLS are handled at Railway's edge, so `/ws/instagib` works on the
  generated domain with no extra setup.
- Use a plan where the service **does not sleep** — a sleeping multiplayer server
  means dead lobbies (idle-sleep is a hobby-tier behavior).
- Healthcheck is `/api/health` (already set in `railway.json`).
- Railway stops reading `railway.json` on 1 January 2027. The start command does not depend
  on it (it is the Dockerfile's `CMD`); the health check, the ten seconds for a clean stop
  and the single replica then have to be set on the service itself.
- Cost: a small always-on container is a few dollars/month on usage pricing.

### Other PaaS (fly.io, Render, …)

Same single-service shape: build the `Dockerfile`, bind the injected `PORT`,
mount a volume at `/app/data`, set `APP_BASE_URL`, and keep it to **one
instance**. On **fly.io**: `fly launch` detects the Dockerfile, `fly volumes
create data`, mount it at `/app/data` in `fly.toml`; TLS + WS upgrades are
automatic.

---

## 4. Environment variables

All are optional; see [`.env.example`](../.env.example) for the canonical list.
In containers/PaaS, set them in the platform's env config rather than a `.env`
file.

| Variable        | Default                    | Purpose                                                                                          |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------ |
| `PORT`          | `8787`                     | Port the Node server listens on (set this to the PaaS-injected port).                            |
| `HOST`          | `0.0.0.0` (prod)           | Bind address.                                                                                     |
| `DATA_DIR`      | `./data`                   | Directory for runtime data (the SQLite DB). Point this at your mounted volume if not `/app/data`.|
| `DATABASE_PATH` | `./data/instagib.sqlite`   | Explicit DB file path (overrides `DATA_DIR`).                                                     |
| `SERVER_BOTS`   | `on`                       | `off` removes the bots that fill public rooms (five fighters, or 3 v 3).                 |
| `CASINO`        | `all`                      | Where the games hall and case battles are open: `all`, `site` (not for who plays on Wavedash) or `off` ([`casino.md`](casino.md)). Where they are closed, the guide and "What's new" leave them out. |
| `SERVER_BOTS_MAX` | `64`                     | Most bots on the whole server at once (about 0.05% of a core each).                               |
| `MATCH_TIME_LIMIT_SEC` | `300`               | Length of a casual match; the leader wins, on a tie the next kill does.                           |
| `PAD_PULL`, `PAD_SLOW` | `0.2`, `0`     | Aim assist for controllers: the share of an enemy's movement that the view goes along with, and how much slower a stick turns near one. 0 to 0.4, both 0 is off ([controllers.md](controllers.md#aim-assist-and-the-small-controller-beside-a-name)). |
| `SOUNDS_FROM`, `SOUNDS_SHA256`, `SOUNDS_KEY` | _(unset)_ | **Build time.** Where the recorded clips are, their checksum and token ([audio.md](audio.md#where-the-files-are)). Unset: the game ships with synthesised effects and no announcer voice. |
| `APP_BASE_URL`  | _(unset)_                  | Exact public origin for browser writes and WebSockets. When set, other origins are rejected. |
| `TRUST_PROXY_HOPS` | `1` on Railway, `0` elsewhere | Trusted ingress count; XFF proxies count from the right. The backend must be reachable only through those proxies. |
| `TRUST_PROXY_HEADER` | `x-real-ip` on Railway, `x-forwarded-for` elsewhere | Railway overwrites the visitor IP in `X-Real-IP`; other proxies use the configured XFF chain. |
| `EMAIL_ACCOUNT`, `EMAIL_TOKEN` | _(unset)_ | Cloudflare account ID and an API token that may send email: mail for lost passwords. Also needs an `https` `APP_BASE_URL`, where the links lead. Unset: "Forgot password?" shows the support address. |
| `EMAIL_FROM`    | `support@instagib.win`     | Sender, and the support address the game shows.                                                  |
| `EMAIL_PER_DAY` | `300`                      | Most mails a day, all kinds together.                                                             |
| `APP_CHANNEL_URL`, `APP_CHANNEL_KEYS` | _(unset)_ | The desktop game ([instagib-native](https://github.com/8tp/instagib-native)): the `https` address of its signed `channel.json`, and all its public keys (`p256:04…`, `ed25519:…`, a space between them) in the order of `KEYS` in the game's `names.rs`: once the site has seen a file signed with a later key, the ones before it no longer count. With both there is a `/download` page, and a Download button on the front page once a version is out. The server looks every ten minutes, so a new version or a pause shows by itself. An older file never comes back, and one that nobody could confirm for an hour is no longer offered. |
| `APP_SIGNED`    | _(unset)_                  | `on` once the programs carry a certificate that Windows and macOS know: `/download` no longer speaks of their warnings. Until then it says to compare the checksum first. |
| `ADMIN_USERNAMES` | _(unset)_                | Comma/space-separated admin usernames (case-insensitive). Existing accounts promoted on boot; configured names cannot register.   |

> `DATA_DIR` / `DATABASE_PATH` must resolve to your persistent volume. With the
> Docker image's default `/app/data` volume, the defaults already do.

## Proxy identity and security checks

The image's entrypoint prepares the ownership of an existing volume and starts the game
as the unprivileged Node user. Railway skips it, and the memory limits, when a start
command is configured: leave that field empty, in `railway.json` and in the service's settings.

For Cloudflare → Railway → game server, Railway is the one trusted immediate
proxy. A production check on 2026-09-29 verified that Railway overwrites
`X-Real-IP` to the visitor's address on both `instagib.win` and the public
Railway URL, even when the caller supplies another value. This is the shared
identity source for HTTP, WebSockets and game rewards. Railway's XFF chain also
contains another edge address, so selecting its rightmost value gives the wrong
identity. `CF-Connecting-IP` is ignored because direct Railway callers can forge
it. See [Railway's request headers](https://docs.railway.com/networking/public-networking/specs-and-limits).

Outside Railway, configure only append-only proxy hops that cannot be bypassed;
the default trusts no proxy. Do not increase `TRUST_PROXY_HOPS` to expose
client-supplied headers.

The cookie session expires after 30 days on the server, and session tokens are
stored as SHA-256 hashes. Existing sessions older than that require a new login.
Metrics bearer tokens authorize only reads under `/api/admin/metrics/`.

Run `npm run test:security`, `npm run typecheck`, `npm run lint`,
`npm run build`, and `npm audit` before shipping. CI runs these checks and CodeQL
analyzes JavaScript/TypeScript on every push/PR and weekly. GitHub dependency
alerts, security updates, secret scanning and push protection must remain enabled.

## Restarts and deploys

On SIGTERM the server settles every live match at once (everyone keeps what they
played; no rating moves), writes what was queued, notes its open rooms, and exits
within about two seconds. Players reconnect by themselves and land in the same
room on the next process, invite codes included, for ten minutes.
`drainingSeconds` in `railway.json` gives it ten seconds before it is killed.

## Backups

```sh
node --import tsx scripts/backup-db.ts /path/to/folder --keep 7   # or a file name
```

Safe while the server runs. It copies one consistent snapshot, checks it, opens a
restored copy with the server's own database code, and only then gives the file
its name; anything wrong exits with code 1 and leaves no file. The copy contains
password hashes and emails: keep it private, and somewhere other than the volume
it protects. Restoring is described at the top of the script.

### Going back from v2

Stop the server first. Restore the `instagib-before-v2-until-YYYY-MM-DD.sqlite`
copy from the data directory, moving the current database and its `-wal` and
`-shm` files aside together. This loses play since the update. Move the copy, don't
leave it lying there: the next first start of v2 takes a copy it finds for its own
and makes no new one.

To keep that play, keep the current database and run this before starting the
old server. It signs out guests because the old version treats their sessions
as registered accounts.

```sql
DELETE FROM instagib_sessions WHERE user_id IN (SELECT id FROM instagib_users WHERE is_guest = 1);
```
