// The first visit: your name, your robot and its color, a case, and off. Your
// robot stands at the left (.w-stand) and shows every choice at once. Enter goes
// on, Esc skips the rest.
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Slab, Sym, TextField } from '../kit';
import { useModalStack } from '../deck-core';
import type { RobotLook } from './look';
import { usePicture } from './pictures';
import './welcome.css';

export type WelcomeStep = 'name' | 'look' | 'case' | 'go';
export type BodyChoice = { id: string; name: string };

function BodyTile({ body, look, on, onPick }: { body: BodyChoice; look: RobotLook; on: boolean; onPick: () => void }) {
  const pic = usePicture({ kind: 'robot', look: { ...look, body: body.id } });
  return (
    <Slab role='radio' aria-checked={on} tone={on ? 'paper' : 'plum'} mid className='w-body' sound={on ? 'none' : 'equip'} onClick={onPick}
      object={<span className='k-obj w-robot' aria-hidden='true'>{pic && <img src={pic.src} alt='' draggable={false} />}</span>}>
      {body.name}
    </Slab>
  );
}

export function Welcome({ steps, name: first, look, bodies, colors, refused = null, note, nameNote, onName, onDice, onLook, caseStep, onGo, onSignIn, onSkip, onStep }: {
  steps: readonly WelcomeStep[]; // Wavedash leaves out the name; no server, no case
  name: string;
  look: RobotLook; // as it is now, with the choices made here
  bodies: readonly BodyChoice[]; // the free ones
  colors: readonly { hex: string; name: string }[]; // the free ones
  refused?: { words: string } | null; // the name was fine at first and isn't now: back to it, with what is wrong
  nameNote?: ReactNode; // small, where the name is typed
  note?: ReactNode; // and under the last question
  onName: (name: string) => Promise<string | null>; // null: fine. Otherwise what is wrong, in a few words
  onDice: () => string;
  onLook: (change: { body?: string; color?: string }) => void;
  caseStep?: (next: () => void, back: (() => void) | undefined) => ReactNode; // the case screen brings its own picture and buttons
  onGo: (where: 'play' | 'range') => void | Promise<void>;
  onSignIn?: () => void;
  onSkip: () => void;
  onStep?: (step: WelcomeStep) => void; // for counting how far people get
}) {
  const [at, setAt] = useState(0);
  const [name, setName] = useState(first);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(refused);
  if (seen !== refused) {
    setSeen(refused);
    if (refused && steps.includes('name')) {
      setAt(steps.indexOf('name'));
      setWrong(refused.words);
    }
  }
  const isTop = useModalStack(true);
  const box = useRef<HTMLDivElement>(null);
  const step = steps[Math.min(at, steps.length - 1)];
  const next = () => setAt((n) => Math.min(steps.length - 1, n + 1));
  const calls = useRef({ onSkip, onStep });
  useEffect(() => { calls.current = { onSkip, onStep }; });
  useEffect(() => {
    calls.current.onStep?.(step);
    // Enter goes on without a click first.
    (box.current?.querySelector<HTMLElement>('input') ?? box.current?.querySelector<HTMLElement>('.w-next'))?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !isTop()) return;
      e.preventDefault();
      calls.current.onSkip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTop]);
  const go = async (where: 'play' | 'range') => {
    if (busy) return;
    setBusy(true);
    await onGo(where);
    setBusy(false);
  };
  const sendName = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    const bad = await onName(name.trim()).catch(() => null); // no server: any name will do
    setBusy(false);
    setWrong(bad);
    if (!bad) next();
  };
  if (step === 'case' && caseStep) return <div ref={box} className='w-page is-case'>{caseStep(next, at > 0 ? () => setAt(at - 1) : undefined)}</div>;
  return (
    <div ref={box} className={`w-page at-${step}`} role='dialog' aria-label='Welcome'>
      <i className='w-stand' />
      {step !== 'name' && name && <span className='w-tag k-x' aria-hidden='true'>{name}</span>}
      <div className='w-top'>
        {at > 0 && <Slab sym='back' sound='back' onClick={() => setAt(at - 1)}>Back</Slab>}
        <Slab className='w-skip' sound='back' onClick={onSkip}>Skip</Slab>
      </div>
      <div className='w-ask'>
        {step === 'name' && (
          <form onSubmit={(e) => void sendName(e)}>
            <h1 className='k-big k-x'>What should we call you?</h1>
            <TextField label='Name' hideLabel value={name} onChange={(v) => { setName(v); setWrong(null); }} wrong={wrong} maxLength={20} autoComplete='nickname' autoCapitalize='none' spellCheck={false}
              action={<Slab small sym='dice' aria-label='Another name' onClick={(e) => {
                setName(onDice());
                setWrong(null);
                if (e.detail && matchMedia('(hover: hover)').matches) box.current?.querySelector('input')?.focus(); // clicked: Enter goes on
              }} />} />
            <div className='k-acts'>
              <Slab tone='yellow' mid className='w-next' sound='go' busy={busy} disabled={!name.trim()} onClick={() => void sendName()}>Next</Slab>
              {onSignIn && <Slab mid className='w-other' sym='person' onClick={onSignIn}>Sign in</Slab>}
            </div>
            {nameNote && <div className='w-note'>{nameNote}</div>}
          </form>
        )}
        {step === 'look' && (
          <>
            <h1 className='k-big k-x'>Pick your robot</h1>
            <div className='w-bodies' role='radiogroup' aria-label='Robot'>
              {bodies.map((b) => <BodyTile key={b.id} body={b} look={look} on={(look.body ?? bodies[0].id) === b.id} onPick={() => onLook({ body: b.id })} />)}
            </div>
            {colors.length > 1 && <div className='w-colors' role='radiogroup' aria-label='Color'>
              {colors.map((c) => {
                const on = c.hex.toLowerCase() === look.color.toLowerCase();
                return (
                  <button key={c.hex} type='button' role='radio' aria-checked={on} aria-label={c.name} className='k-slab k-s w-color' style={{ '--b': c.hex, '--h': c.hex, '--l': `color-mix(in srgb, ${c.hex}, #241630 45%)` } as CSSProperties} onClick={() => onLook({ color: c.hex })}>
                    {on && <Sym name='check' />}
                  </button>
                );
              })}
            </div>}
            <div className='k-acts'><Slab tone='yellow' mid className='w-next' sound='go' onClick={next}>Next</Slab></div>
          </>
        )}
        {step === 'go' && (
          <>
            <h1 className='k-big k-x'>Played a shooter before?</h1>
            <div className='k-acts'>
              <Slab tone='yellow' mid className='w-next' sound='go' busy={busy} onClick={() => void go('play')}>Yes, play</Slab>
              <Slab tone='paper' mid className='w-next' sym='target' sound='go' onClick={() => void go('range')}>Warm up</Slab>
            </div>
            {note && <div className='w-note'>{note}</div>}
          </>
        )}
      </div>
    </div>
  );
}
