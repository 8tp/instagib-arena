// The small chip that says which way the hill is while you can't see it. The HUD
// draws it (screens/match/HillTag.tsx) and leaves it here; the game moves it with
// every frame, by transform alone, so React never hears of it.
export const hillPointer: { el: HTMLElement | null } = { el: null };

// In parts of half the window: an oval that stays clear of the crosshair, the gun,
// the score and the kills. Wide windows only make it wider.
const WIDE = 0.8;
const HIGH = 0.6;
const BESIDE = 0.42; // rad: the middle of the top belongs to the clock and the kill badge
let side = 1;
let [w, h, sized] = [0, 0, -1000];

// `at`: the hill as the camera has it, in metres; `next`: it is the one that comes.
// Null: nothing to point at.
export function place(el: HTMLElement, at: { right: number; ahead: number; far: number; next: boolean } | null): void {
  const on = at ? '1' : '0';
  if (el.dataset.on !== on) el.dataset.on = on;
  if (!at) return;
  const next = at.next ? '1' : '0';
  if (el.dataset.next !== next) el.dataset.next = next;
  const now = performance.now();
  if (now - sized > 500) { // asking for the size can cost a layout
    sized = now;
    const parent = el.offsetParent as HTMLElement | null;
    [w, h] = [parent?.clientWidth ?? innerWidth, parent?.clientHeight ?? innerHeight];
  }
  // Straight ahead is up, beside you is the side, behind you the lower half of it.
  const turn = Math.atan2(at.right, at.ahead);
  if (Math.abs(turn) > 0.08) side = Math.sign(turn);
  const a = side * Math.max(BESIDE, Math.min(1.9, Math.abs(turn) * 1.35));
  const x = Math.sin(a) * WIDE * (w / 2);
  const y = -Math.cos(a) * HIGH * (h / 2);
  el.style.transform = `translate(${(w / 2 + x).toFixed(1)}px, ${(h / 2 + y).toFixed(1)}px) translate(-50%, -50%)`;
  const text = `${at.far}`;
  const [, arrow, num] = el.children as unknown as HTMLElement[]; // after the sign
  if (num && num.textContent !== text) num.textContent = text;
  if (arrow) arrow.style.transform = `rotate(${turn.toFixed(3)}rad)`;
}
