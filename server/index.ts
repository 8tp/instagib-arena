// Instagib Arena — standalone server.
//
// One Node process hosts everything on a single port:
//   • the built web client (dist/, in production)
//   • the stats API           ->  /api/stats
//   • the authoritative game   ->  /ws/instagib  (WebSocket)
//
// In development this process only serves /api and /ws/instagib; the Vite dev
// server hosts the client and proxies those paths here (see vite.config.ts), so
// the browser always talks to a single origin — same as production.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { WebSocketServer, type WebSocket } from 'ws';
import { statsRouter } from './stats';
import { leaderboardRouter } from './leaderboard';
import { rankedRouter } from './ranked';
import { eventsNow } from './events';
import { weeklyRouter } from './weekly';
import { appSizes } from './app-release';
import { feedbackRouter } from './feedback';
import { telemetryRouter } from './telemetry';
import { mountSeoPages, NOT_FOUND_HTML } from './seo-pages';
import { shellFor } from './pages/shell';
import { casinoRouter } from './casino-routes';
import { economyRouter } from './economy-routes';
import { friendsRouter } from './friends';
import { reportsRouter } from './reports';
import { startBattles } from './battles';
import { startTradeSweep } from './trades';
import { startPrivacyClearing } from './addresses';
import { countVisit } from './visits';
import { startGuestPrune } from './guests';
import { accountId, authRouter } from './auth';
import { adminUsernamesFromEnv } from './account-names';
import { passwordRouter, privatePage } from './password-reset';
import { adminApiTokenEnabled, adminRouter, connectCasino, setLiveCountsSource } from './admin';
import { isAdminId, syncAdminsFromEnv } from './db';
import { connectDesk } from './admin-desk';
import { count } from './day-totals';
import { attachInstagibWs } from './instagib-game';
import { allowedOrigin, clientIp, isPortalOrigin, portalCors, protectApi } from './security';
import { openFor } from './where-open';
import { isStopping, stopOnSignal } from './shutdown';

const INSTAGIB_WS_PATH = '/ws/instagib';

// Process-level safety net: a single uncaught throw (a `ws` internal error, a
// timer callback, an unexpected exception) must NOT take the whole server — and
// every connected player — down. Log and keep serving; the alpha favors uptime.
process.on('uncaughtException', (err) => console.error('[fatal] uncaughtException', err));
process.on('unhandledRejection', (reason) => console.error('[fatal] unhandledRejection', reason));

const dev = process.env.NODE_ENV !== 'production';
const host = process.env.HOST || (dev ? '127.0.0.1' : '0.0.0.0');
const port = parseInt(process.env.PORT || '8787', 10);

const distDir = path.join(process.cwd(), 'dist');
const indexHtml = path.join(distDir, 'index.html');
const hasBuild = fs.existsSync(indexHtml);

const app = express();
app.disable('x-powered-by');
// Forwarded identity is resolved by clientIp() for both HTTP and WebSockets.
// Keep Express's independent XFF trust disabled on Railway's variable edge chain.
app.set('trust proxy', false);

// Security headers on every response. The app is a single same-origin bundle —
// Vite-built JS/CSS under /assets, game assets (.glb/.ogg) and the /ws/instagib
// socket are all same-origin — so a tight CSP costs nothing: scripts and
// connections (incl. the same-origin WebSocket) are 'self'; styles allow inline
// (React style props + the Play-of-the-Match <style> tag) and Google Fonts;
// images allow data:/blob: for three.js canvas textures. frame-ancestors 'none'
// + X-Frame-Options block clickjacking. HSTS is prod-only (TLS lives at the
// platform edge); sending it in local http dev would poison the browser.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  // Cloudflare Web Analytics: the edge injects its beacon script, which reports
  // to cloudflareinsights.com. Nothing else third-party runs.
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  // blob:/data: are needed by three.js: GLTFLoader decodes GLB-embedded textures
  // (e.g. the character model) by creating a blob: URL and fetch()-ing it, which
  // connect-src governs — without blob: those textures silently fail to load.
  "connect-src 'self' blob: data: https://cloudflareinsights.com",
  "worker-src 'self' blob:",
  "form-action 'self'",
].join('; ');
app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(), camera=(), microphone=(), payment=(), gamepad=(self), hid=(self), usb=(self)', // controllers, their gyro, waking a Switch 2's: only this page
  );
  if (!dev) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

app.use(cookieParser());
app.use('/api', portalCors);
app.use('/api', protectApi);
app.use(express.json({ limit: '16kb', inflate: false }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, build: hasBuild });
});
// Live concurrency for the lobby/landing "N playing now" readout (set after the
// game WS is attached below).
let liveCounts: () => {
  online: number;
  inMatch: number;
  rooms: number;
  loopLagMs: number;
  loopLagMaxMs: number;
} = () => ({
  online: 0,
  inMatch: 0,
  rooms: 0,
  loopLagMs: 0,
  loopLagMaxMs: 0,
});
// `hall: false`: the games hall is closed on the page that asks, so its "What's new" leaves it out.
// `app`: the desktop game is out.
app.get('/api/live', (req, res) => res.json({ ...liveCounts(), ...(!openFor(isPortalOrigin(req.get('origin'))) && { hall: false }), app: appSizes() }));
app.get('/api/events', (_req, res) => res.json(eventsNow()));
app.use('/api', authRouter);
app.use('/api', passwordRouter);
app.use('/api', statsRouter);
app.use('/api', leaderboardRouter);
app.use('/api', rankedRouter);
app.use('/api', weeklyRouter);
app.use('/api', feedbackRouter);
app.use('/api', telemetryRouter);
app.use('/api/casino', casinoRouter);
app.use('/api', economyRouter);
app.use('/api', friendsRouter);
app.use('/api', reportsRouter);
app.use('/api/admin', adminRouter);
// A page from before a release may ask for something that is gone.
app.use('/api', (_req, res) => void res.status(404).json({ error: 'not_found' }));

// Promote configured ADMIN_USERNAMES only after their accounts exist.
// Register your account first, then configure its name on Railway and redeploy.
{
  const admins = adminUsernamesFromEnv();
  const n = syncAdminsFromEnv(admins);
  if (admins.length) console.log(`[admin] ADMIN_USERNAMES=[${admins.join(', ')}] — ${n} synced`);
}

app.use(countVisit);
// Server-rendered content pages for search (server/seo-pages.ts).
mountSeoPages(app);

if (hasBuild) {
  // Long-cache fingerprinted assets; never cache the HTML shell.
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`) || filePath.includes(`${path.sep}sounds${path.sep}music${path.sep}`)) {
          // Vite fingerprints these (content-hashed filenames) → safe forever. The songs
          // carry a version in their address (src/music/songs.ts), and are the largest files.
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          // Stable-named public files: models/*.glb, sounds/**/*.{ogg,mp3},
          // cover.webp, fonts. Previously sent with NO Cache-Control, so every
          // visit revalidated (304 round-trips) or cold-downloaded multi-MB files
          // through the Node origin — which shares its egress with the realtime
          // game socket. A player surge cold-loading these (soldier.glb is 2.1MB)
          // is what starved the WS traffic and spiked everyone's ping. Cache them:
          // a day fresh + a week serving stale while revalidating. Names don't
          // change, so NOT immutable — bust by renaming or a ?v= query if needed.
          res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        }
      },
    }),
  );
  // SPA fallback: every non-API GET serves index.html so client routes
  // (e.g. /play) deep-link and reload correctly.
  //
  // Per-route canonical: the shell hardcodes `canonical: https://instagib.win/`,
  // but a page that self-canonicalizes to a DIFFERENT url gets folded into it
  // by Google ("Alternate page with proper canonical tag") — which conflicts
  // with the sitemap listing /play as indexable. For the small allowlist of
  // indexable routes, rewrite them, and the title and description (pages/shell.ts).
  // Variants are built once per process (the shell only changes on deploy).
  const CANONICAL_ROUTES = ['/play'];
  const shellHtml = fs.readFileSync(indexHtml, 'utf8');
  const shellByRoute = new Map<string, string>();
  for (const route of CANONICAL_ROUTES) shellByRoute.set(route, shellFor(route, shellHtml));
  // Client routes (src/main.tsx). The dev labs and admin stay reachable but
  // out of the index; anything else is a real 404 rather than a soft-404 shell.
  const INDEXED_ROUTES = new Set(['/', '/play']);
  const NOINDEX_ROUTES = new Set(['/admin', '/lockerlab', '/cardlab', '/gunlab', '/fxlab', '/customgunlab', '/reset']);
  // app.get also answers HEAD (Express sends the headers without the body).
  app.get(/.*/, (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    const route = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
    // The staff page is there for staff only; for everybody else there is no such page.
    if ((!INDEXED_ROUTES.has(route) && !NOINDEX_ROUTES.has(route)) || (route === '/admin' && !isAdminId(accountId(req)))) {
      res.status(404).type('html').send(NOT_FOUND_HTML);
      return;
    }
    if (NOINDEX_ROUTES.has(route)) res.setHeader('X-Robots-Tag', 'noindex');
    if (route === '/reset') privatePage(res);
    res.type('html').send(shellByRoute.get(route) ?? shellHtml);
  });
} else if (!dev) {
  console.warn(
    '[server] No dist/ build found. Run `npm run build` before `npm start`.',
  );
}

// Terminal error handler — a malformed/oversized JSON body (express.json throws)
// returns a clean 4xx instead of Express's default 500 + stack-trace leak.
app.use((err: Error & { type?: string; status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'payload_too_large' });
    return;
  }
  if (err?.status === 415) {
    res.status(415).json({ error: 'unsupported_encoding' });
    return;
  }
  if (err?.type === 'entity.parse.failed' || err?.status === 400) {
    res.status(400).json({ error: 'bad_request' });
    return;
  }
  console.error('[http] unhandled route error', err);
  count('tech.errors');
  res.status(500).json({ error: 'server_error' });
});

const server = http.createServer({ headersTimeout: 10_000, requestTimeout: 30_000 }, app);
server.maxHeadersCount = 64;
server.on('error', (err) => console.error('[server] error', err));

// Game socket runs on the same HTTP server so it shares the port (and any TLS
// terminator / tunnel in front of it). `maxPayload` caps a single inbound frame
// (legit game messages are a few hundred bytes) so a modified client can't OOM
// the process with one giant frame; perMessageDeflate off avoids decompression
// amplification.
const instagibWss = new WebSocketServer({
  noServer: true,
  maxPayload: 16 * 1024,
  perMessageDeflate: false,
});
const game = attachInstagibWs(instagibWss);
({ liveCounts } = game);
stopOnSignal(server, instagibWss, game.close);
// Let the token-gated metrics API report live concurrency too (one-call /report).
setLiveCountsSource(liveCounts);
connectDesk({ live: liveCounts, here: game.whoIsHere });
connectCasino(game.casino);
instagibWss.on('error', (err) => console.error('[ws] server error', err));

// Connection caps so a flood can't exhaust slots/memory on a public alpha.
// Env-overridable so load/stress tests can raise them from a single host (and so
// ops can retune without a code change); the defaults are the production values.
const MAX_WS_TOTAL = parseInt(process.env.MAX_WS_TOTAL || '600', 10);
// A classroom shares one address, and every player holds a socket or two.
const MAX_WS_PER_IP = parseInt(process.env.MAX_WS_PER_IP || '60', 10);
let wsTotal = 0;
const wsPerIp = new Map<string, number>();
server.on('upgrade', (req, socket, head) => {
  const { url } = req;
  const pathname = url ? url.split('?')[0] : '';
  if (pathname !== INSTAGIB_WS_PATH || isStopping()) {
    socket.destroy();
    return;
  }
  if (!allowedOrigin(req.headers.origin, req.headers.host || '', true)) {
    socket.destroy();
    return;
  }
  const ip = clientIp(req);
  if (wsTotal >= MAX_WS_TOTAL || (wsPerIp.get(ip) ?? 0) >= MAX_WS_PER_IP) {
    socket.destroy(); // over capacity — drop before allocating a game slot
    return;
  }
  // Disable Nagle's algorithm on the game socket. Our hot path is many small
  // frames (64Hz position upload + 64Hz snapshots, ~100 bytes each); with Nagle
  // on, the kernel can hold a small write waiting to coalesce it with the next
  // one (interacting badly with delayed-ACK), adding up to ~40ms of latency and
  // jitter to every update. A realtime game wants frames out immediately. (The
  // upgrade event types the stream as a bare Duplex; the runtime object is a
  // net/TLS Socket that has setNoDelay — guard so it's a no-op if it ever isn't.)
  (socket as { setNoDelay?: (on: boolean) => void }).setNoDelay?.(true);
  instagibWss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
    wsTotal++;
    wsPerIp.set(ip, (wsPerIp.get(ip) ?? 0) + 1);
    (ws as WebSocket & { isAlive?: boolean }).isAlive = true;
    ws.on('pong', () => {
      (ws as WebSocket & { isAlive?: boolean }).isAlive = true;
    });
    ws.on('error', (err) => console.error('[ws] socket error', err));
    ws.on('close', () => {
      wsTotal = Math.max(0, wsTotal - 1);
      const n = (wsPerIp.get(ip) ?? 1) - 1;
      if (n <= 0) wsPerIp.delete(ip);
      else wsPerIp.set(ip, n);
    });
    instagibWss.emit('connection', ws, req);
  });
});

// Heartbeat: terminate sockets that stop answering pings (half-open TCP, yanked
// network) so dead peers don't hold game slots until the app-level stale sweep.
const WS_HEARTBEAT_MS = 15_000;
let lastHeartbeat = Date.now();
const wsHeartbeat = setInterval(() => {
  // A round that fires late means WE were frozen, with the answers still unread
  // in the socket buffers: judge nobody on it.
  const late = Date.now() - lastHeartbeat > WS_HEARTBEAT_MS + 1_000;
  lastHeartbeat = Date.now();
  for (const ws of instagibWss.clients) {
    const w = ws as WebSocket & { isAlive?: boolean };
    if (w.isAlive === false && !late) {
      ws.terminate();
      continue;
    }
    w.isAlive = false;
    try {
      ws.ping();
    } catch {
      /* socket already closing */
    }
  }
}, WS_HEARTBEAT_MS);
wsHeartbeat.unref();
startTradeSweep(); // expire stale trade offers (48 h)
startBattles(); // the things of a case battle whose show a restart broke off
startGuestPrune(); // guests nobody can sign in to any more (30 days)
startPrivacyClearing(); // IP addresses (90 days), copies made before a migration (14 days)

server.listen(port, host, () => {
  console.log(`> Instagib Arena server ready on http://${host}:${port}`);
  console.log(`>   game socket:  ws://${host}:${port}${INSTAGIB_WS_PATH}`);
  console.log(`>   stats api:    http://${host}:${port}/api/stats`);
  console.log(
    `>   metrics api:  http://${host}:${port}/api/admin/metrics/report ` +
      `(token auth ${adminApiTokenEnabled ? 'ENABLED' : 'disabled — set ADMIN_API_TOKEN'})`,
  );
  if (!hasBuild && dev) {
    console.log('>   dev mode: run `npm run dev:web` (Vite) for the client.');
  }
});
