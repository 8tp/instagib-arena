// The dot at What's new: until this version's page was opened, and only for people who
// played before it. Somebody new is noted as having seen it when their first visit ends
// (Shell.tsx), so whoever has no note here knew the version before.
import { VERSION } from '../../game/version';

const KEY = 'instagib-news'; // the last version whose page was opened

export function newsDue(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== VERSION;
  } catch {
    return false; // nothing can be kept here: it would never go
  }
}
export function newsSeen(): void {
  try {
    window.localStorage.setItem(KEY, VERSION);
  } catch { /* storage blocked */ }
}
