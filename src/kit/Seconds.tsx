import { useEffect, useState } from 'react';

// The time, often enough for whole seconds. `on` false: it stands still.
export function useNow(on = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

// Up from `since` as 1:05, or down to `until` as 24. Both on this computer's clock.
export function Seconds({ since, until }: { since?: number; until?: number }) {
  const now = useNow();
  if (until !== undefined) return <span className='k-secs' role='timer'>{Math.max(0, Math.ceil((until - now) / 1000))}</span>;
  const s = Math.max(0, Math.floor((now - (since ?? now)) / 1000));
  return <span className='k-secs' role='timer'>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}
