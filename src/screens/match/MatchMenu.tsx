// Tab and the pause menu, one screen: how you are doing at the top left, the
// board beside it. The pause menu adds its buttons and the keys, and a deeper
// shade. The match goes on behind both.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { bigWord, cameFrom, Cap, focusIn, Slab } from '../../kit';
import { padNow, type PadSign } from '../../pad/now';
import { usePad } from '../../pad/use';
import { keyName } from '../keys';
import { Board } from './Board';
import type { MatchNow, MatchPlayer } from './match-data';
import { Standing } from './Standing';
import './theme.css';
import './match.css';

const SURE_MS = 3000;
const SAID_MS = 2000;

export type PauseMenu = {
  go?: string; // the yellow button's word: "Play" while you have not played yet
  secs?: number; // until it starts: beside "Play"
  onResume?: () => void; // left out: nothing to go back to
  onSettings?: () => void;
  onInvite?: () => void | Promise<unknown>; // copies the match's link; left out when nobody can join
  code?: string; // the match's, for typing in: beside "Invite friends"
  leave?: string;
  onLeave: () => void;
  askLeave?: string; // ranked: leaving costs something. Ask first, and say what: 'You lose the match'
  keys?: Partial<Record<string, string>>; // the player's own
  onReport?: (p: MatchPlayer) => void; // online: a button on everybody else's row
  tab?: string; // what the scores key opens, if not the scores: the range's drills
  plaza?: boolean; // nothing to shoot at there, and no scores …
  who?: ReactNode; // … but who is there
};

type Hint = { word: string; pad: PadSign; codes: string[] };
function hints(k: NonNullable<PauseMenu['keys']>, tab = 'Scores', plaza = false): Hint[] {
  const one = (word: string, pad: PadSign, ...codes: (string | undefined)[]): Hint => ({ word, pad, codes: [codes.find((c) => c) ?? ''] });
  const list: Hint[] = [
    { word: 'Move', pad: 'L', codes: [k.forward, k.left, k.back, k.right].map((c) => c ?? '') },
    one('Jump', 'jump', k.jump),
    one('Dash', 'dash', k.dash),
    ...(plaza ? [] : [one('Fire', 'fire', k.fire, k.fireAlt, 'Mouse0')]),
    one('Boost', 'boost', k.boost, k.boostAlt, 'Mouse2'),
    ...(plaza ? [one('Third person', 'nice', k.view)] : []),
    one(plaza ? 'People' : tab, 'scores', k.scoreboard),
  ];
  return list.map((h) => ({ ...h, codes: h.codes.filter(Boolean) })).filter((h) => h.codes.length);
}

// The row at the bottom. `on`: in the match itself it comes and goes (KeyRow.tsx).
export function KeyHints({ keys, tab, plaza, on }: { keys: NonNullable<PauseMenu['keys']>; tab?: string; plaza?: boolean; on?: boolean }) {
  const pad = usePad();
  return (
    <ul className='m-keys k-x' aria-label={pad ? 'Buttons' : 'Keys'} data-on={on}>
      {hints(keys, tab, plaza).map((h) => (!pad ? <li key={h.word}>{h.codes.map((c) => <Cap key={c}>{keyName(c)}</Cap>)}{h.word}</li> : padNow.sign?.(h.pad) && <li key={h.word}><Cap pad={h.pad}>{h.word}</Cap>{h.word}</li>))}
    </ul>
  );
}

// True for a while after it is set.
function useFor(ms: number): [boolean, (on: boolean) => void] {
  const [on, set] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = window.setTimeout(() => set(false), ms);
    return () => window.clearTimeout(t);
  }, [on, ms]);
  return [on, set];
}

function Menu({ go = 'Resume', secs, onResume, onSettings, onInvite, code, leave = 'Leave', onLeave, askLeave, keys, tab, plaza, stops }: PauseMenu & { stops: boolean }) {
  const [sure, setSure] = useFor(SURE_MS);
  const [copied, setCopied] = useFor(SAID_MS);
  return (
    <>
      <nav className='m-menu' aria-label='Menu'>
        {onResume && <Slab tone='yellow' className='m-resume' onClick={() => { cameFrom(null); onResume(); }}>{go}{!!secs && <b role='timer'>{secs}</b>}</Slab>}
        {onSettings && <Slab sym='settings' data-to='settings' onClick={() => { cameFrom('settings'); onSettings(); }}>Settings</Slab>}
        {onInvite && <Slab sym={copied ? 'check' : 'people'} count={code} onClick={() => { void Promise.resolve(onInvite()).then(() => setCopied(true), () => undefined); }}><span aria-live='polite'>{copied ? 'Link copied' : 'Invite friends'}</span></Slab>}
        <Slab sym='leave' tone={sure ? 'red' : 'plum'} sound='back' data-pad={stops && !askLeave ? 'out' : undefined} onClick={() => (askLeave && !sure ? setSure(true) : onLeave())}><span aria-live='polite'>{sure ? `Sure? ${askLeave}` : leave}</span></Slab>
      </nav>
      {keys && <KeyHints keys={keys} tab={tab} plaza={plaza} />}
    </>
  );
}

// `title`: what keeps you from playing ("Waiting for players", "Match is full"),
// in place of the scores. Then only the buttons do something.
export function MatchMenu({ match, pause, title, music }: { match?: MatchNow; pause?: PauseMenu; title?: string; music?: ReactNode }) {
  // Keys go to this menu, but nothing is lit until the player uses them.
  const box = useRef<HTMLDivElement>(null);
  const paused = !!pause;
  useEffect(() => {
    if (!paused) return;
    focusIn(box.current);
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
  }, [paused]);
  return (
    <div
      ref={box}
      className={`m-page ${pause ? 'is-paused' : ''}`}
      tabIndex={pause ? -1 : undefined}
      role={pause ? 'dialog' : undefined}
      aria-label={pause ? title ?? 'Menu' : undefined}
      // As today: a click anywhere but on a button goes back into the match.
      onClick={pause?.onResume && !title ? (e) => { if (!(e.target as Element).closest('button')) pause.onResume?.(); } : undefined}
      onKeyDown={pause?.onResume && (!title || pause.go === 'Play') ? (e) => {
        const play = e.key === 'Enter' && pause.go === 'Play' && e.target === e.currentTarget; // no button has the focus
        if (!play && (title || e.key !== 'Escape')) return;
        e.preventDefault();
        pause.onResume?.();
      } : undefined}
    >
      <div className='m-shade' />
      {title && <h1 className={`m-title k-big ${bigWord(title)}`} role='status'>{title}</h1>}
      {match && <Standing match={match} />}
      {pause && <Menu {...pause} stops={title !== undefined} />}
      {pause && music && <div className='m-music'>{music}</div>}
      {match && <Board match={match} onReport={pause?.onReport} />}
      {pause?.plaza && pause.who}
    </div>
  );
}
