import { useEffect, useState } from 'react';
import { Slab, type SymbolName } from '../kit';

const SURE_MS = 3000;

// What can't be taken back asks once more, on the same spot.
export function Sure({ sym, title, name, onYes }: { sym: SymbolName; title: string; name: string; onYes: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), SURE_MS);
    return () => window.clearTimeout(t);
  }, [sure]);
  return <Slab small sym={sure ? undefined : sym} tone={sure ? 'red' : 'plum'} title={title} aria-label={sure ? `${title} ${name}, sure?` : `${title} ${name}`} sound='back' onClick={() => (sure ? onYes() : setSure(true))}>{sure ? 'Sure?' : undefined}</Slab>;
}
