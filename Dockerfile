# Instagib Arena — multi-stage image.
#
# Build stage: install everything (incl. dev deps) and produce the client
# bundle in dist/ and the server in dist-server/. Runtime stage: a lean image with
# only production deps and those two. The sources of the server come along for
# scripts/backup-db.ts, which runs them through tsx.

# --- build: compile the client bundle and the server ------------------------
FROM node:24-trixie-slim AS build
WORKDIR /app
# Install deps first so this layer caches across source-only changes.
COPY package*.json ./
RUN npm ci
COPY . .
# Stops here while /privacy has a gap only the owner can fill, or a page has no date.
RUN node --import tsx scripts/page-dates.ts --check
# The recorded sound clips are not in the repository (docs/audio.md). Railway hands
# its variables to a build only when they are declared; none reach the runtime image.
ARG SOUNDS_FROM SOUNDS_SHA256 SOUNDS_KEY
RUN npm run build && npm run build:server

# --- runtime: serve dist/ + the game/stats server ---------------------------
FROM node:24-trixie-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787
# Production deps only. better-sqlite3 pulls a prebuilt linux/Node 24 binary
# (prebuild-install), so no C/C++ toolchain is needed here.
COPY package*.json ./
RUN apt-get update && apt-get install -y --no-install-recommends gosu \
    && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
RUN npm ci --omit=dev && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
# For the backup script: the server's database code and the game modules it imports.
# Nothing else of src/ is here (tests/image.test.ts).
COPY server ./server
COPY src/game ./src/game
COPY tsconfig*.json ./
COPY scripts/backup-db.ts scripts/set-password.ts ./scripts/
COPY scripts/docker-entrypoint.sh /usr/local/bin/instagib-entrypoint
RUN chmod 755 /usr/local/bin/instagib-entrypoint
ENTRYPOINT ["instagib-entrypoint"]
EXPOSE 8787
# The SQLite stats DB lives at /app/data — mount a persistent volume there so it
# survives container churn. On Railway, attach a Railway Volume at /app/data
# (the platform rejects a Dockerfile `VOLUME`); for plain Docker, bind-mount it:
# `docker run -v "$PWD/data:/app/data" …`.
#
# The two limits. Node sizes its heap by the memory of the machine, and this one runs on
# a big one: new objects got up to 128 MB of their own, where the game does as well with
# 16 (8 a half). The other limit is a safety net: with 128 people in full rooms the game
# holds about 40 MB of the 512. Reaching it ends the process at once, matches and all.
CMD ["node", "--max-semi-space-size=8", "--max-old-space-size=512", "dist-server/index.js"]
