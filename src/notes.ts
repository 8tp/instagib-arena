// News that comes by itself (an achievement, what a level brought, a friend's
// answer), as the menu's toasts: one after another, and never over a dialog or
// a case being opened. What a dialog cuts short before it could be read comes
// again after it. An answer to something you just did is a toast() of its own.
import { covered, dismissToast, onCover, toast, TOAST_EXIT_MS } from './deck-core';
import type { UiSoundName } from './game/audio';

const SHOW_MS = 2600;
const SEEN_MS = 1200;
const AFTER_MS = 400; // the dialog is gone first

export type Note = {
  text: string;
  feat?: { coins: number }; // an achievement
  sound?: UiSoundName | 'none';
  said?: () => void; // it shows now
  seen?: () => void; // somebody could read it
};

let waiting: Note[] = [];
let shown: { note: Note; id: number; read: boolean } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function next(): void {
  timer = undefined;
  shown = null;
  if (covered()) return; // onCover goes on
  const note = waiting.shift();
  if (!note) return;
  shown = { note, id: toast(note.text, { tone: 'ok', ttl: SHOW_MS, sound: note.sound, feat: note.feat }), read: false };
  note.said?.();
  timer = setTimeout(read, SEEN_MS);
}

function read(): void {
  if (!shown) return;
  shown.read = true;
  shown.note.seen?.();
  timer = setTimeout(next, SHOW_MS + TOAST_EXIT_MS - SEEN_MS);
}

onCover(() => {
  if (!covered()) {
    if (waiting.length && !shown && !timer) timer = setTimeout(next, AFTER_MS);
    return;
  }
  clearTimeout(timer);
  timer = undefined;
  if (!shown) return;
  dismissToast(shown.id);
  if (!shown.read) waiting.unshift(shown.note);
  shown = null;
});

/** Say this when it is its turn. Call the result to take back what nobody has read yet. */
export function tell(notes: readonly Note[]): () => void {
  waiting.push(...notes);
  if (!shown && !timer) timer = setTimeout(next, 0);
  return () => { waiting = waiting.filter((n) => !notes.includes(n)); };
}
