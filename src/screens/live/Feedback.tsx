// A bug or an idea, to the people who make the game (POST /api/feedback).
import { useState } from 'react';
import { apiFetch } from '../../backend';
import { Ask, Pick, Slab, TextField } from '../../kit';

type Kind = 'bug' | 'feature' | 'general';
const KINDS = [{ id: 'bug', label: 'Bug' }, { id: 'feature', label: 'Idea' }, { id: 'general', label: 'Other' }] as const;
const LEAST = { title: 3, body: 10 }; // the server's rules
const WRONG: Record<string, string> = { rate_limited: 'Too many at once. Try again later.', network: 'No connection. Try again.' };

export function Feedback({ name, onClose }: { name?: string; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('bug');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [state, setState] = useState<'write' | 'busy' | 'sent'>('write');
  const [wrong, setWrong] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const short = title.trim().length < LEAST.title;
  const thin = body.trim().length < LEAST.body;

  const send = async () => {
    setTried(true);
    if (state !== 'write' || short || thin) return;
    setState('busy');
    setWrong(null);
    const why = await apiFetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ type: kind, title: title.trim(), body: body.trim(), name }),
    }).then(async (r) => (r.ok ? null : ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'server_error'), () => 'network');
    if (why) setWrong(WRONG[why] ?? 'That didn’t work. Try again.');
    setState(why ? 'write' : 'sent');
  };

  if (state === 'sent') return <Ask title='Thanks!' onClose={onClose} actions={<Slab tone='yellow' data-first onClick={onClose}>Done</Slab>} />;
  return (
    <Ask title='Feedback' onClose={onClose} actions={<><Slab tone='yellow' busy={state === 'busy'} onClick={() => void send()}>Send</Slab><Slab onClick={onClose} sound='back'>Cancel</Slab></>}>
      <Pick label='What it is' value={kind} choices={KINDS} onChange={setKind} />
      <TextField label='Title' value={title} maxLength={120} data-first onChange={setTitle} wrong={tried && short ? 'A few words' : null} />
      <div className='k-label'>
        <label className='k-x' htmlFor='feedback-text'>{kind === 'bug' ? 'What happened?' : 'Tell us'}</label>
        <div className={`k-field ${tried && thin ? 'is-wrong' : ''}`}><textarea id='feedback-text' value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} /></div>
        {(wrong || (tried && thin)) && <span className='k-wrong k-x' role='alert'>{wrong ?? 'A little more'}</span>}
      </div>
    </Ask>
  );
}
