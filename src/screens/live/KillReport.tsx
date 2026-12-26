// Report whoever just got you, without letting go of the mouse: a key while their
// card is up, then 1 to 4. The list waits a few seconds, on into your next life; it
// takes no other key.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '../../app-types';
import { shallowEqual, useHudSlice } from '../../hud-store';
import { Cap, kitSfx, Sym } from '../../kit';
import { keyName } from '../keys';
import { REASONS, sendReport } from './report';
import './kill-report.css';

const WAITS_MS = 7000;
const THANKS_MS = 1300;
const KEYS = ['KeyR', 'KeyT', 'KeyU', 'KeyP', 'KeyN'];

// The first of them the player has nothing else on. (`restart` is only for the range.)
export function useReportKey(keys: Settings['keybinds']): string {
  return useMemo(() => {
    const used = new Set(Object.entries(keys).filter(([what]) => what !== 'restart').map(([, code]) => code));
    return KEYS.find((k) => !used.has(k)) ?? '';
  }, [keys]);
}

type Asked = { id: string; name: string; high: boolean; said: string | null; done: boolean };

export function KillReport({ code, hidden }: { code: string; hidden: boolean }) {
  const h = useHudSlice((s) => ({ id: s.killcam && !s.killcam.killer.bot ? s.killcam.killerId : null, name: s.killcam?.killer.name ?? '', high: !!s.killcam?.killer.card.pins?.length, chat: s.chat.open, over: s.matchOver !== null || s.vote !== null }), shallowEqual);
  const [asked, setAsked] = useState<Asked | null>(null);
  const now = useRef({ h, asked });
  useEffect(() => { now.current = { h, asked }; });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const { h, asked } = now.current;
      if (e.repeat || h.chat || hidden) return;
      if (e.code === code && (h.id || asked)) {
        if (asked?.said) return;
        kitSfx[asked ? 'back' : 'open']();
        setAsked(asked || !h.id ? null : { id: h.id, name: h.name, high: h.high, said: null, done: false });
        return;
      }
      const n = asked && !asked.said ? ['1', '2', '3', '4'].indexOf(e.code.replace(/^(Digit|Numpad)/, '')) : -1;
      if (!asked || n < 0) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // not for whatever else they have on it
      kitSfx.press();
      setAsked({ ...asked, said: REASONS[n][1] });
      void sendReport({ id: asked.id, reason: REASONS[n][0] }).then((no) => {
        if (!no) kitSfx.equip();
        setAsked((a) => a && a.id === asked.id ? { ...a, said: no ?? 'Thanks', done: true } : a);
      });
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [code, hidden]);
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => setAsked(null), asked.done ? THANKS_MS : WAITS_MS);
    return () => window.clearTimeout(t);
  }, [asked]);
  if (!asked || hidden || h.over) return null;
  return (
    <div className={`k is-match kr ${asked.high ? 'is-high' : ''}`} role='status' data-done={asked.done || undefined}>
      <b><Sym name='flag' /><span>{asked.name}</span></b>
      {asked.done ? <p>{asked.said}</p> : <ol>{REASONS.map(([id, word], i) => <li key={id} className={asked.said === word ? 'is-it' : asked.said ? 'is-not' : ''}><Cap>{i + 1}</Cap>{word}</li>)}</ol>}
    </div>
  );
}

// On the killcam, beside the killer's card.
export const ReportHint = ({ code }: { code: string }) => <span className='rc-skip'>Report <Cap pad='center' code={code}>{keyName(code)}</Cap></span>;
