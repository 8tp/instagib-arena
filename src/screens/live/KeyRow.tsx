// The keys at the bottom left of a match, as the pause menu has them, for somebody new:
// through 3, 2, 1, and in the very first match ten seconds longer. Who that is: keys-due.ts.
import { memo, useEffect, useState, useSyncExternalStore } from 'react';
import type { Settings } from '../../app-types';
import { shallowEqual, useHudSlice } from '../../hud-store';
import { KeyHints } from '../match/MatchMenu';
import { keysDue, matchBegan, matchesHere, onKeysDue } from './keys-due';

const SURE_MS = 500; // the countdown can start a moment after the match opened
const LONGER_MS = 10_000 - SURE_MS;

// `open`: nothing lies over the match any more. `count`: it only counts, ranked, or the
// range's first minute, whose boards say the same keys.
// It lives as long as one match: the HUD goes with the results.
export const KeyRow = memo(function KeyRow({ keys, open, count }: { keys: Settings['keybinds']; open: boolean; count: boolean }) {
  const due = useSyncExternalStore(onKeysDue, keysDue);
  const { counts, plays, plaza, busy } = useHudSlice((h) => ({
    counts: h.warmupMsLeft > 0,
    plays: h.locked && h.warmupMsLeft <= 0 && !h.practice && (h.netStatus === 'off' || h.netPeers > 0),
    plaza: h.hub !== null,
    busy: !!(h.killcam || h.vote || h.matchOver || h.chat.open),
  }), shallowEqual);
  const [now, setNow] = useState<'before' | 'longer' | 'over'>('before');
  const begins = open && plays && now === 'before';
  useEffect(() => {
    if (!begins) return;
    const t = window.setTimeout(() => setNow(matchBegan() === 1 ? 'longer' : 'over'), SURE_MS);
    return () => window.clearTimeout(t);
  }, [begins]);
  useEffect(() => {
    if (now !== 'longer') return;
    const t = window.setTimeout(() => setNow('over'), LONGER_MS);
    return () => window.clearTimeout(t);
  }, [now]);
  if (!due || count || busy) return null;
  return <KeyHints keys={keys} plaza={plaza} on={counts || now === 'longer' || (begins && matchesHere() === 0)} />;
});
