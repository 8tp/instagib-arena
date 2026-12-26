import { useEffect, useState } from 'react';
import { econ } from '../../economy/api';
import { loadSeen } from '../../economy/seen';

// How many of their things the Locker has not shown them yet: "2 new" on its
// door. Before the first visit to the Locker nothing counts as new, as there.
export function useUnseen(name: string, home: boolean): number {
  const [got, setGot] = useState({ name, n: 0 });
  useEffect(() => {
    const seen = home && loadSeen(name);
    if (!seen) return;
    let here = true;
    void econ.inventory().then((r) => here && r.ok && setGot({ name, n: r.items.filter((i) => !seen.has(i.uid)).length }));
    return () => { here = false; };
  }, [name, home]);
  return got.name === name ? got.n : 0;
}
