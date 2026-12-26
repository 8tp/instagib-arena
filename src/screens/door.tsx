// A page behind a button. Its code is loaded ahead and then it is simply there:
// through Suspense React holds a page back for 300 ms even when nothing is left
// to load.
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';

export function door<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let page: ComponentType<P> | null = null;
  const ready = async (): Promise<void> => {
    page ??= (await load()).default;
  };
  function Door({ meanwhile, ...p }: P & { meanwhile?: ReactNode }) {
    const [Page, setPage] = useState(() => page);
    useEffect(() => {
      if (Page) return;
      let here = true;
      void ready().then(() => here && setPage(() => page), () => {});
      return () => { here = false; };
    }, [Page]);
    return Page ? <Page {...(p as unknown as P)} /> : meanwhile;
  }
  return { ready, Door };
}
