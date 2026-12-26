// Match chat, bottom left. A line goes by itself after a while; the browser does
// the fading, so nothing is drawn again for it.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ChatLine } from '../../game/types';
import '../../kit';
import { CHAT_CLIENT_MAX_LEN } from '../../lobby/helpers';
import { NameBadges } from '../../ui/badges';
import { padNow } from '../../pad/now';
import { PlayerName } from '../../ui/PlayerName';
import '../match/theme.css';
import '../match/hud.css';

const STAYS = 7800; // ms, then it fades

function Line({ l, stay }: { l: ChatLine; stay: boolean }) {
  const [left] = useState(() => Math.max(0, STAYS - (Date.now() - l.at)));
  return (
    <p className={stay ? '' : 'is-going'} style={{ '--left': `${left}ms` } as CSSProperties}>
      <b><PlayerName name={l.name} font={l.font} base='kit' weight={800} /><NameBadges admin={l.admin} verified={l.verified} /></b>
      {l.text}
    </p>
  );
}

function Write({ onSend, onCancel }: { onSend: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => { // not the key that opened it
      field.current?.focus();
      if (padNow.on && field.current) padNow.tools?.type(field.current);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className='k-field'>
      <input
        ref={field} value={text} maxLength={CHAT_CLIENT_MAX_LEN} placeholder='Say something' aria-label='Message' autoComplete='off'
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation(); // nothing typed here is for the game
          if (e.key !== 'Enter' && e.key !== 'Escape') return;
          e.preventDefault();
          if (e.key === 'Enter') onSend(text.trim()); // empty just closes it
          else onCancel();
        }}
      />
    </div>
  );
}

export function Chat({ chat, onSend, onCancel }: { chat: { open: boolean; lines: readonly ChatLine[] }; onSend: (text: string) => void; onCancel: () => void }) {
  return (
    <div className='k is-match o-chat' role='log' aria-label='Chat'>
      {chat.lines.map((l) => <Line key={`${l.id}${chat.open}`} l={l} stay={chat.open} />)}
      {chat.open && <Write onSend={onSend} onCancel={onCancel} />}
    </div>
  );
}
