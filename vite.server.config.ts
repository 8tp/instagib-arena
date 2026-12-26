import { defineConfig } from 'vite';

// The game server as one JavaScript file (npm run build:server), for production. It
// saves the memory of the TypeScript loader and its compiler, about 45 MB for as long
// as the server runs. Development, scripts and tests run server/index.ts itself.
// Beside it the thread that plays weekly runs again, which server/run-queue.ts starts
// by its file name, the one that keeps the database's log (server/wal-keeper.ts), the one
// where the games corner is played (server/casino-thread.ts), and in assets/ the code they
// share.
export default defineConfig({
  publicDir: false,
  build: {
    ssr: true,
    rollupOptions: { input: { index: 'server/index.ts', 'run-worker': 'server/run-worker.ts', 'wal-worker': 'server/wal-worker.ts', 'casino-worker': 'server/casino-worker.ts' } },
    outDir: 'dist-server',
    target: 'node24',
    minify: false,
  },
});
