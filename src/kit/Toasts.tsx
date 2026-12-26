// A word about what just happened ("Copied", "No connection"): small slabs that
// come and go by themselves. Mounted once; anything says it with toast().
import { createPortal } from 'react-dom';
import { useToasts } from '../deck-core';
import { Coins } from './bits';
import { Sym } from './symbols';

export function Toasts() {
  const list = useToasts();
  return createPortal(
    <div className='k k-toasts' aria-live='polite'>
      {list.map((t) => (
        <span key={t.id} className={`k-toast is-${t.tone} ${t.leaving ? 'is-leaving' : ''}`}>
          {(t.tone === 'ok' || t.tone === 'err') && <Sym name={t.feat ? 'crown' : t.tone === 'ok' ? 'check' : 'close'} />}{t.text}
          {!!t.feat?.coins && <Coins value={t.feat.coins} gain />}
        </span>
      ))}
    </div>,
    document.body,
  );
}
