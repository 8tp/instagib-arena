// What you do beside putting things in: Ready, a word, leave.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { HUB_PHRASES, HUB_TRADE, type HubPhrase } from '../../game/hub/protocol';
import { Cap, kitSfx, Seconds, Slab } from '../../kit';

export function ReadySlab({ ready, until, can, onReady }: { ready: boolean; until: number | null; can: boolean; onReady: (on: boolean) => void }) {
  if (until && can) {
    return (
      <Slab className='pz-ready is-waiting' mid disabled aria-label='Something changed'>
        <i key={until} className='pz-wait' style={{ '--wait': `${HUB_TRADE.waitMs}ms` } as CSSProperties} /><b className='k-big'><Seconds until={until} /></b>
      </Slab>
    );
  }
  return <Slab tone={ready ? 'paper' : 'yellow'} className='pz-ready' mid sym={ready ? 'check' : undefined} aria-pressed={ready || undefined} disabled={!can} sound={ready ? 'back' : 'go'} onClick={() => onReady(!ready)}>Ready<Cap pad='Enter' code='KeyR'>R</Cap></Slab>;
}

export function Say({ onSay }: { onSay: (p: HubPhrase) => void }) {
  const [open, setOpen] = useState(false);
  const say = (p: HubPhrase) => { setOpen(false); onSay(p); };
  const last = useRef(say);
  useEffect(() => { last.current = say; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const p = HUB_PHRASES[Number(e.key) - 1];
      if (p && !e.repeat && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement && e.target.type !== 'range')) { kitSfx.press(); last.current(p.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <span className='pz-say' onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); setOpen(false); } }}>
      <Slab data-first sym='chat' aria-label='Say something' aria-expanded={open} onClick={() => setOpen((o) => !o)} />
      {open && <span>{HUB_PHRASES.map((p, i) => <Slab key={p.id} small tone='paper' onClick={() => say(p.id)}><Cap pad=''>{i + 1}</Cap>{p.text}</Slab>)}</span>}
    </span>
  );
}
