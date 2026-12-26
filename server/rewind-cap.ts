import type { WebSocket } from 'ws';

// How far back a shot may rewind the other players.
//
// A shot names the moment its shooter was seeing. Honest shots are at most a
// round trip plus the client's interpolation delay old, plus whatever that
// player's own uploads are running late right now (a lost packet holds up the
// shot and the positions around it alike). Anything older is a modified client
// reaching into the past, so the claim is capped at what the SERVER measured.

export const MAX_REWIND_MS = 500; // hard ceiling: exact lag comp up to ~470 ms RTT
const INTERP_DELAY_CEILING_MS = 220; // INTERP_ADAPTIVE_MAX_MS in src/game/net.ts
const SLACK_MS = 40; // one frame + clock rounding on both ends
const SAMPLES = 4;

// Round trip measured with protocol pings: the browser answers them itself, so
// the page has no say in the number (it can only make itself look slower).
export class RttProbe {
  private samples: number[] = [];
  private sent = 0;

  ping(socket: WebSocket): void {
    if (socket.readyState !== socket.OPEN) return;
    this.sent = performance.now();
    const stamp = Buffer.alloc(8);
    stamp.writeDoubleLE(this.sent);
    socket.ping(stamp);
  }

  pong(data: Buffer): void {
    if (data.length !== 8 || this.sent === 0 || data.readDoubleLE() !== this.sent) return;
    this.samples.push(performance.now() - this.sent);
    if (this.samples.length > SAMPLES) this.samples.shift();
  }

  // The slowest of the last few round trips; null before the first answer.
  worst(): number | null {
    return this.samples.length > 0 ? Math.max(...this.samples) : null;
  }
}

// `lateMs`: how far this player's newest upload trails their best recent one.
export function rewindCap(rttMs: number | null, lateMs: number): number {
  if (rttMs === null) return MAX_REWIND_MS;
  return Math.min(MAX_REWIND_MS, rttMs + INTERP_DELAY_CEILING_MS + Math.max(0, lateMs) + SLACK_MS);
}
