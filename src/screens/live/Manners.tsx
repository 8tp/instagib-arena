// "Report Kettle": four reasons, one press, thanks. And what a muted or suspended
// player is told: what, until when, why, and who to write to.
import { useEffect, useState } from 'react';
import { toast } from '../../deck-core';
import { ABOUT, SUPPORT, type ReportReason } from '../../game/moderation';
import { Ask, kitSfx, Slab, Sym } from '../../kit';
import type { Question } from '../../moderation-now';
import { untilWords } from '../words';
import { REASONS, sendReport } from './report';
import './manners.css';

const THANKS_MS = 1000;

function Report({ q, onClose }: { q: Extract<Question, { about: 'report' }>; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [thanks, setThanks] = useState(false);
  useEffect(() => {
    if (!thanks) return;
    kitSfx.equip();
    const t = window.setTimeout(onClose, THANKS_MS);
    return () => window.clearTimeout(t);
  }, [thanks, onClose]);
  const press = async (r: ReportReason) => {
    if (reason) return;
    setReason(r);
    const no = await sendReport({ ...q.who, reason: r });
    if (!no) return setThanks(true);
    toast(no, { tone: 'warn', sound: 'uiError' });
    onClose();
  };
  return (
    <Ask title={thanks ? 'Thanks' : <>Report <span className='mn-name'>{q.name}</span></>} className={`mn-ask ${q.inMatch ? 'is-match' : ''}`} onClose={onClose} actions={!thanks && <Slab sound='back' onClick={onClose}>Cancel</Slab>}>
      {thanks ? <p className='mn-thanks' role='status'><Sym name='check' /><span className='k-x'>We'll look at it.</span></p> : (
        <div className='mn-why'>
          {REASONS.map(([id, word, sym]) => <Slab key={id} sym={sym} tone={reason === id ? 'yellow' : 'plum'} disabled={reason !== null && reason !== id} onClick={() => void press(id)}>{word}</Slab>)}
        </div>
      )}
    </Ask>
  );
}

const SAID = {
  suspended: ['Suspended', 'Practice and bots still work.'],
  muted: ['Muted', "You can play, but not write in chat."],
} as const;

function Stopped({ q, onClose }: { q: Extract<Question, { about: 'stop' }>; onClose: () => void }) {
  const [title, still] = SAID[q.what];
  return (
    <Ask title={title} className='mn-ask' onClose={onClose} actions={<Slab data-first tone='paper' onClick={onClose}>OK</Slab>}>
      <p className='k-x mn-until'>{q.stop.until ? `Until ${untilWords(q.stop.until)}` : 'For good'}, because of {ABOUT[q.stop.reason]}.</p>
      <p className='k-x'>{still}</p>
      <p className='k-x'>Did we get it wrong? <a href={`mailto:${SUPPORT}`}>{SUPPORT}</a></p>
    </Ask>
  );
}

export default function Manners({ q, onClose }: { q: Question; onClose: () => void }) {
  return q.about === 'report' ? <Report q={q} onClose={onClose} /> : <Stopped q={q} onClose={onClose} />;
}
