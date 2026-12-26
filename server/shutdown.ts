// Stopping on purpose: a deploy sends SIGTERM and kills the process a few
// seconds later. Everything that must not be lost happens at once, in the
// signal handler: matches are settled and queued rows written. What is left is
// giving the sockets a moment to send their last message.

import type { Server } from 'node:http';
import type { WebSocketServer } from 'ws';
import { sqlite } from './sqlite';
import { letGoOfWal } from './wal-keeper';
import { checkpoint, flushWrites } from './write-buffer';

const LINGER_MS = 1_500;
const RESTARTING = 1012; // the WebSocket close code for "service restart"

let stopping = false;
export const isStopping = (): boolean => stopping;

export function stopOnSignal(server: Server, wss: WebSocketServer, settleMatches: () => void): void {
  const stop = (signal: string) => {
    if (stopping) return process.exit(1); // asked twice
    stopping = true;
    const t0 = performance.now();
    for (const step of [settleMatches, flushWrites, checkpoint]) {
      try {
        step();
      } catch (err) {
        console.error('[shutdown] step failed', err);
      }
    }
    console.log(`[shutdown] ${signal}: matches settled and written in ${Math.round(performance.now() - t0)} ms`);

    let leaving = false;
    const leave = async () => {
      if (leaving) return;
      leaving = true;
      await letGoOfWal(); // it reads the log, and then we could not empty it
      try {
        flushWrites();
        sqlite.close();
      } catch (err) {
        console.error('[shutdown] closing the database failed', err);
      }
      process.exit(0);
    };
    // Requests already being answered finish; then nothing is left and we go.
    let left = 2;
    const done = () => { if (--left === 0) void leave(); };
    server.close(done);
    server.closeIdleConnections();
    wss.close(done); // fires when the last client is gone
    for (const ws of wss.clients) ws.close(RESTARTING);
    setTimeout(() => void leave(), LINGER_MS);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
