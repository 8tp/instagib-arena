// Inbound message budget for the game socket.
//
// A client sends ~66 messages a second (64Hz positions + a ping). When THIS
// process stalls, everything the players sent meanwhile arrives at once. The old
// guard counted messages per wall-clock second and closed the socket past 150,
// so one 1.5 s server stall disconnected everyone at the same moment.
//
// Now each socket has a token bucket: it refills at the same 150/s, holds a few
// seconds, and gets a fresh allowance (sized to the stall) after the loop was
// late. Messages over the budget are dropped — a position is absolute state, the
// next one replaces it — and only a socket that keeps overrunning is closed.

export const MSG_RATE_PER_S = 150;
const BURST_S = 4; // seconds of budget a quiet socket may hold (a Wi-Fi blip flushes at once)
const MAX_STALL_S = 30; // a longer stall grants no more than this
const CLOSE_AFTER_DROPS = 600; // dropped since the bucket was last healthy → sustained abuse
const BURST = MSG_RATE_PER_S * BURST_S;

export type FloodState = { tokens: number; at: number; epoch: number; dropped: number };
export type FloodVerdict = 'ok' | 'drop' | 'close';

export class FloodGuard {
  private epoch = 0;
  private grant = BURST;

  open(now: number): FloodState {
    return { tokens: BURST, at: now, epoch: this.epoch, dropped: 0 };
  }

  // The event loop was `ms` late: whatever piles up now is our fault. Every
  // socket gets a full bucket plus what it could rightly have sent meanwhile.
  stalled(ms: number): void {
    this.epoch += 1;
    this.grant = BURST + Math.min(MAX_STALL_S, Math.max(0, ms) / 1000) * MSG_RATE_PER_S;
  }

  admit(s: FloodState, now: number): FloodVerdict {
    if (s.epoch !== this.epoch) {
      s.epoch = this.epoch;
      s.tokens = this.grant;
      s.dropped = 0;
    } else if (s.tokens < BURST) {
      s.tokens = Math.min(BURST, s.tokens + (Math.max(0, now - s.at) / 1000) * MSG_RATE_PER_S);
    }
    s.at = now;
    if (s.tokens >= 1) {
      s.tokens -= 1;
      if (s.tokens > BURST / 2) s.dropped = 0; // back in good standing
      return 'ok';
    }
    s.dropped += 1;
    return s.dropped > CLOSE_AFTER_DROPS ? 'close' : 'drop';
  }
}
