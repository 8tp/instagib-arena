// What somebody aims with: the mouse, a controller, one day a finger. The client finds it
// out and says so, the server passes it on, and a small mark beside the name shows it.
export type AimKind = 'keys' | 'pad' | 'touch';
export const readAimKind = (v: unknown): AimKind => (v === 'pad' || v === 'touch' ? v : 'keys');

const SURE_MS = 3000; // nothing but the stick for this long: it is a controller
export class AimWatch {
  otherAt = -Infinity; // the last mouse or key
  private since = 0; // the first turn with a pad after that
  constructor(public kind: AimKind = 'keys') {}

  // The mouse turned the view.
  mouse(now: number): void {
    this.kind = 'keys';
    this.other(now);
  }
  // A key or a click. Who types a line in the chat still aims with their pad.
  other(now: number): void {
    this.otherAt = now;
    this.since = 0;
  }
  // The pad turned the view.
  pad(now: number): void {
    if (this.kind === 'pad') return;
    this.since ||= now;
    if (now - this.since >= SURE_MS) this.kind = 'pad';
  }
}
