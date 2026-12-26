import { toast } from '../../deck-core';

// A page that can't be fetched: offline, or its file went with a new release.
// Back to where somebody came from, and a red toast says it.
export function missed(back: () => void): void {
  toast(navigator.onLine === false ? 'No connection' : 'Couldn’t load, try again', { tone: 'err' });
  back();
}
