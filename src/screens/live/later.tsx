// A page whose code is only fetched when somebody goes there. Not through
// Suspense: React holds such a page back for 300 ms even when it is loaded.
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { toast } from '../../deck-core';
import { Page } from '../../kit';
import { renew } from '../../use-new-build';
import { missed } from './missed';

export type Later<P> = {
  ahead: () => void; // on the way to its button
  Go: ComponentType<P & { title: string; onBack: () => void }>;
};

// Something small that is only sometimes wanted (a sheet): null until it is here.
export function useLoaded<T>(want: boolean, load: () => Promise<{ default: T }>): T | null {
  const [got, setGot] = useState<{ it: T } | null>(null);
  const how = useRef(load);
  useEffect(() => {
    if (!want || got) return;
    let here = true;
    how.current().then((m) => here && setGot({ it: m.default }), () => here && toast('No connection', { tone: 'err' }));
    return () => { here = false; };
  }, [want, got]);
  return got?.it ?? null;
}

export function later<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): Later<P> {
  let got: ComponentType<P> | null = null;
  let asked: Promise<unknown> | null = null;
  const ask = () => (asked ??= load().then((m) => { got = m.default; }, (e: unknown) => {
    asked = null; // offline, or a new release: the next click tries again
    throw e;
  }));
  function Go({ title, ...p }: P & { title: string; onBack: () => void }) {
    const [It, setIt] = useState(() => got);
    const back = p.onBack;
    useEffect(() => {
      if (It) return;
      let here = true;
      // Gone with a release: the new page is loaded.
      ask().then(() => here && setIt(() => got), () => void renew().then((on) => on || (here && missed(back))));
      return () => { here = false; };
    }, [It, back]);
    return It ? <It {...(p as unknown as P)} /> : <Page title={title} onBack={back}>{null}</Page>;
  }
  return { ahead: () => void ask().catch(() => undefined), Go };
}
