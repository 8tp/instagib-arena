import { useEffect, useState } from 'react';

// Three seconds in which nobody can be ready: long enough to see what changed.
export function useWaiting(until: number): boolean {
  const [over, setOver] = useState(0); // the wait that has ended
  useEffect(() => {
    const t = window.setTimeout(() => setOver(until), Math.max(0, until - Date.now()));
    return () => window.clearTimeout(t);
  }, [until]);
  return over !== until;
}
