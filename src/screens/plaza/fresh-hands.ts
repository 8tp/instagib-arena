// The trade window opens while you run, shoot or type, and its last page while you press
// something else. Nothing on it takes a key or a button that was already down, or that
// comes in the same rush: only after hands were still for a moment is a press meant for it.
export const STILL = 350; // ms

export class FreshHands {
  private readonly down = new Set<string>(); // keys that went down for this page
  private meant = false;

  constructor(private last: number) {}

  press(now: number): boolean { // a mouse button, a finger, a controller's button
    if (!this.meant && now - this.last >= STILL) this.meant = true;
    this.last = now;
    return this.meant;
  }
  key(code: string, repeat: boolean, now: number): boolean {
    if (repeat) {
      if (this.down.has(code)) return true;
      this.last = now; // still down from before
      return false;
    }
    if (!this.press(now)) return false;
    this.down.add(code);
    return true;
  }
  up(code: string): boolean {
    return this.down.delete(code);
  }
}

// For one page, until the returned function is called.
export function freshHands(): () => void {
  const hands = new FreshHands(performance.now());
  let skip = false; // the click that belongs to a press before
  const no = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onKey = (e: KeyboardEvent) => { if (!hands.key(e.code, e.repeat, performance.now())) no(e); };
  // (Space presses a button when it comes up. The rest of the page may hear of it.)
  const onUp = (e: KeyboardEvent) => { if (!hands.up(e.code)) e.preventDefault(); };
  const onDown = (e: Event) => {
    skip = !hands.press(performance.now());
    if (skip) no(e);
  };
  const onClick = (e: MouseEvent) => {
    if (skip || (!e.detail && !hands.press(performance.now()))) no(e); // no detail: a key or a controller
    skip = false;
  };
  const all = [['keydown', onKey], ['keyup', onUp], ['pointerdown', onDown], ['click', onClick]] as [string, EventListener][];
  for (const [what, fn] of all) window.addEventListener(what, fn, true);
  return () => { for (const [what, fn] of all) window.removeEventListener(what, fn, true); };
}
