// The search over everything (⌘K or /): players, codes, feedback, and the places of
// this page by what is on them.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useModalStack } from '../deck-core';
import { kitSfx, Sym, type SymbolName } from '../kit';
import { getJSON } from './api';
import type { Found } from './desk';
import { PLACE, PLACES, useDesk, type Place } from './desk-core';
import { useListNav } from './listnav';
import { ago } from './when';

// Words somebody may look for, and where they are.
const ABOUT: Record<Place, string> = {
  today: 'online now broken health server disk compared', queue: 'reports feedback names mail bugs ideas', players: 'accounts guests staff suspended muted search',
  growth: 'new accounts coming back sources time played funnel first visit', game: 'maps modes left early ranked weekly training hill', economy: 'coins cases items market trades',
  tech: 'fps loading browsers errors memory database', send: 'letters events double weekend gifts codes grant items coins check mark', log: 'who did what audit history',
};
type Row = { key: string; group: string; sym: SymbolName; word: ReactNode; more: string; go: () => void };
const NONE: Found = { players: [], codes: [], feedback: [] };

export function Finder({ onClose }: { onClose: () => void }) {
  const { go, open } = useDesk();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; is: Found }>({ q: '', is: NONE });
  const t = q.trim();
  useEffect(() => {
    if (!t) return;
    let on = true;
    const timer = window.setTimeout(() => void getJSON<Found>(`/api/admin/find?q=${encodeURIComponent(t)}`).then((r) => { if (on && r.ok) setFound({ q: t, is: r.data }); }), 90);
    return () => { on = false; window.clearTimeout(timer); };
  }, [t]);
  const rows = useMemo((): Row[] => {
    const low = t.toLowerCase();
    const is = t ? found.is : NONE;
    return [
      ...is.players.map((p): Row => ({ key: `p${p.id}`, group: 'Players', sym: 'person', word: p.name, more: `${p.guest ? 'Guest, level' : 'Level'} ${p.level}, seen ${ago(p.seen)}`, go: () => open(p.id) })),
      ...PLACES.filter((p) => !low || PLACE[p].word.toLowerCase().includes(low) || ABOUT[p].split(' ').some((w) => w.startsWith(low))).map((p): Row => ({ key: `g${p}`, group: 'Places', sym: PLACE[p].sym, word: PLACE[p].word, more: '', go: () => go(p) })),
      ...is.codes.map((c): Row => ({ key: `c${c.code}`, group: 'Codes', sym: 'tag', word: c.code, more: c.note, go: () => go('send', 'codes') })),
      ...is.feedback.map((f): Row => ({ key: `f${f.id}`, group: 'Feedback', sym: 'chat', word: f.title, more: f.name, go: () => go('queue', 'feedback', String(f.id)) })),
    ];
  }, [t, found, go, open]);
  const id = useId();
  const pick = (i: number) => { const r = rows[i]; if (r) { onClose(); kitSfx.press(); r.go(); } };
  const nav = useListNav(rows.length, { onPick: pick, onEscape: onClose, listId: id });
  const on = nav.active < 0 ? 0 : nav.active;
  useModalStack(true);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <div className='d-over is-finder' onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className='d-finder' role='dialog' aria-modal='true' aria-label='Find anything'>
        <label><Sym name='search' />
          <input
            ref={input} value={q} placeholder='A player, a code, feedback, a place' autoComplete='off' spellCheck={false} role='combobox' aria-expanded='true' aria-controls={id} aria-activedescendant={nav.optId(on)}
            onChange={(e) => { setQ(e.target.value); nav.setActive(0); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && nav.active < 0) { e.preventDefault(); pick(0); } else nav.onKeyDown(e); }}
          />
        </label>
        <ul id={id} role='listbox' aria-label='Found'>
          {rows.map((r, i) => (
            <li key={r.key} role='presentation'>
              {rows[i - 1]?.group !== r.group && <h3>{r.group}</h3>}
              <div id={nav.optId(i)} role='option' aria-selected={i === on} onPointerMove={() => nav.setActive(i)} onClick={() => pick(i)}><Sym name={r.sym} /><b>{r.word}</b><span>{r.more}</span></div>
            </li>
          ))}
          {rows.length === 0 && <li className='d-dim'>{found.q === t ? `Nothing with “${t}” in it.` : ''}</li>}
        </ul>
      </div>
    </div>
  );
}
