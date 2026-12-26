import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { screenMotion } from './screen-motion';

const LIMIT_MS = 400;

export function Screens({ name, children }: { name: string; children: ReactNode }) {
  const [old, setOld] = useState<{ name: string; node: ReactNode } | null>(null);
  const last = useRef({ name, node: children });
  const oldEl = useRef<HTMLDivElement>(null);
  const newEl = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(name);
  if (shown !== name) {
    setShown(name);
    if (screenMotion()) setOld(last.current);
  }
  useEffect(() => { last.current = { name, node: children }; });
  useLayoutEffect(() => {
    if (!old) return;
    let live = true;
    const done = () => { if (live) setOld(null); };
    const timer = window.setTimeout(done, LIMIT_MS);
    const motion = screenMotion();
    if (motion && oldEl.current && newEl.current) {
      void Promise.resolve(motion({ from: old.name, to: name, old: oldEl.current, into: newEl.current })).then(done, done);
    } else done();
    return () => { live = false; window.clearTimeout(timer); };
    // Only a new `old` starts a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [old]);
  return (
    <>
      {old && <div key={old.name} ref={oldEl} className='k-screen' data-screen={old.name} data-leaving='' inert>{old.node}</div>}
      <div key={name} ref={newEl} className='k-screen' data-screen={name}>{children}</div>
    </>
  );
}
