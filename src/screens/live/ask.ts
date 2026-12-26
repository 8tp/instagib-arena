// A question to our own server; null when there is no answer.
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../backend';

export async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await apiFetch(path, { credentials: 'same-origin' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export type Asked<T> = T | 'loading' | 'away';

// For a page: on its way, no connection, or the answer.
export function useAsked<T>(path: string): [Asked<T>, () => void] {
  const [got, setGot] = useState<{ path: string; is: Asked<T> }>({ path, is: 'loading' });
  const [n, setN] = useState(0);
  useEffect(() => {
    let here = true;
    void get<T>(path).then((d) => here && setGot({ path, is: d ?? 'away' }));
    return () => { here = false; };
  }, [path, n]);
  const again = useCallback(() => {
    setGot({ path, is: 'loading' });
    setN((x) => x + 1);
  }, [path]);
  return [got.path === path ? got.is : 'loading', again];
}
