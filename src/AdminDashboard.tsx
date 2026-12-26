// The staff page (/admin): places at the left, the search on top, and somebody's page
// over all of it. Only for admins: here so nobody else sees an empty page, on the
// server for real (every /api/admin route answers others as if it wasn't there).
// Its look is the menu's: src/kit, with the tables in src/admin/desk.css.
import './admin/admin.css';
import './admin/items.css';
import './admin/desk.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './auth';
import { Cap, Slab, Sym, Tabs, Toasts } from './kit';
import type { Desk } from './admin/desk';
import { DeskContext, PLACE, PLACES, readRoute, useKept, writeRoute, type Place, type Route } from './admin/desk-core';
import { Finder } from './admin/Finder';
import { Economy } from './admin/Economy';
import { Game } from './admin/Game';
import { Growth } from './admin/Growth';
import { Log } from './admin/Log';
import { Person } from './admin/Person';
import { Players } from './admin/Players';
import { Queue } from './admin/Queue';
import { Send } from './admin/Send';
import { Tech } from './admin/Tech';
import { Today } from './admin/Today';

const UNDO_FOR = 12_000;
const MAC = /Mac|iP/.test(navigator.platform);

export default function AdminDashboard() {
  const auth = useAuth();
  if (!auth.ready) return <div className='k adm desk-door' />;
  if (!auth.account?.isAdmin) {
    return (
      <div className='k adm desk-door'>
        <h1 className='k-big'>Staff only</h1>
        <p>{auth.account ? 'Your account isn’t one of ours.' : 'Sign in to the game with a staff account first.'}</p>
        <Slab tone='yellow' href='/play'>To the game</Slab>
      </div>
    );
  }
  return <DeskPage name={auth.account.username} />;
}

function DeskPage({ name }: { name: string }) {
  const [route, setRoute] = useState<Route>(() => readRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(readRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const to = useCallback((r: Route) => { window.location.hash = writeRoute(r); }, []); // the browser's Back works
  const go = useCallback((place: Place, sub = '', who = '') => to({ place, sub, name: who, who: '' }), [to]);
  const open = useCallback((id: string) => to({ ...readRoute(window.location.hash), who: id }), [to]);

  const queue = useKept<Desk>('/api/admin/queue');
  const { reload } = queue;
  const [changed, setChanged] = useState(0);
  const [done, setDone] = useState<{ text: string; undo?: () => Promise<boolean> } | null>(null);
  const did = useCallback((text: string, undo?: () => Promise<boolean>) => {
    setDone({ text, undo });
    setChanged((n) => n + 1);
    void reload();
  }, [reload]);
  const [finding, setFinding] = useState(false);
  const now = useMemo(() => ({ go, open, did, queue, changed }), [go, open, did, queue, changed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && !!e.target.closest('input, textarea, [contenteditable]');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setFinding((f) => !f);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [route.place, route.sub]);

  const waiting = queue.data?.waiting ?? 0;
  const { place } = route;
  return (
    <DeskContext.Provider value={now}>
      <div className='k adm desk'>
        <nav className='desk-rail'>
          <a href='/play' aria-label='To the game'><img src='/ui/logo.webp' alt='' width={760} height={266} draggable={false} /></a>
          <Tabs side label='Places' value={place} onChange={(p) => go(p)} controls='desk-body'
            tabs={PLACES.map((p) => ({ id: p, label: PLACE[p].word, sym: PLACE[p].sym, count: p === 'queue' && waiting > 0 ? <b className='desk-n'>{waiting}</b> : undefined }))} />
          <span className='desk-me'>{name}</span>
        </nav>
        <main className='desk-main'>
          <header className='desk-top'>
            <h1 className='k-big'>{PLACE[place].word}</h1>
            <span id='desk-tools' />
            <button type='button' className='desk-find' onClick={() => setFinding(true)}><Sym name='search' />Find anything<Cap>{MAC ? '⌘ K' : 'Ctrl K'}</Cap></button>
          </header>
          <div className='desk-body' id='desk-body' ref={body} role='tabpanel' aria-label={PLACE[place].word}>
            {place === 'today' && <Today />}
            {place === 'queue' && <Queue first={route.sub} />}
            {place === 'players' && <Players />}
            {place === 'growth' && <Growth />}
            {place === 'game' && <Game />}
            {place === 'economy' && <Economy />}
            {place === 'tech' && <Tech />}
            {place === 'send' && <Send sub={route.sub} name={route.name} />}
            {place === 'log' && <Log />}
          </div>
        </main>
        {route.who && <Person key={route.who} who={route.who} onClose={() => to({ ...route, who: '' })} />}
        {finding && <Finder onClose={() => setFinding(false)} />}
        {done && <Done key={done.text} {...done} onOver={() => setDone(null)} onUndone={(ok) => { setDone(null); did(ok ? 'Taken back' : 'That couldn’t be taken back'); }} />}
        <Toasts />
      </div>
    </DeskContext.Provider>
  );
}

// What was just done, and taking it back for a while (Z).
function Done({ text, undo, onOver, onUndone }: { text: string; undo?: () => Promise<boolean>; onOver: () => void; onUndone: (ok: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const back = useCallback(async () => {
    if (!undo) return;
    setBusy(true);
    onUndone(await undo());
  }, [undo, onUndone]);
  const latest = useRef({ onOver, back });
  useEffect(() => { latest.current = { onOver, back }; });
  useEffect(() => {
    const t = window.setTimeout(() => latest.current.onOver(), undo ? UNDO_FOR : 2600);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'z' || e.repeat || !undo) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return;
      e.preventDefault();
      void latest.current.back();
    };
    window.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [undo]);
  return (
    <div className='desk-done' role='status'>
      <Sym name='check' /><span>{text}</span>
      {undo && <Slab small tone='paper' sym='undo' busy={busy} onClick={() => void back()} count={<Cap>Z</Cap>}>Take back</Slab>}
    </div>
  );
}
