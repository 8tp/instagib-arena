// Everything about one player, over whatever is open. It comes up from every name.
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { itemDef } from '../game/items/catalog';
import { focusIn, keepIn, kitSfx, Slab, Sym } from '../kit';
import { useModalStack } from '../deck-core';
import { weekStart } from '../game/training/weekly';
import { MEDAL_WORDS } from '../screens/weekly-words';
import type { Part, Thing } from '../screens/locker-data';
import { plainRobot } from '../screens/live/you';
import { thingOf } from '../screens/live/shelves';
import { Bit } from '../screens/live/Ware';
import { Act } from './Act';
import { Before, Marks, MatchTable, Maybe, Reports, Said } from './Case';
import type { Person as All, PersonMatch, PersonMore } from './desk';
import { useDesk, useKept } from './desk-core';
import { compact, fmt } from './format';
import { modeSym, modeWord } from './game-words';
import { drawItems } from './item-pictures-late';
import { LogLines } from './Log';
import { minutes, share } from './numbers';
import { toAct } from './people-words';
import { Nothing, Why, Wrong } from './parts';
import { ago, at, old } from './when';

export function Person({ who, onClose }: { who: string; onClose: () => void }) {
  const { changed } = useDesk();
  const { data: p, wrong, reload } = useKept<All>(`/api/admin/people/${encodeURIComponent(who)}`, 0);
  useEffect(() => { if (changed) void reload(); }, [changed, reload]);
  const isTop = useModalStack(true);
  const box = useRef<HTMLDivElement>(null);
  const title = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    focusIn(box.current);
    kitSfx.open();
    const onKey = (e: KeyboardEvent) => {
      if (!isTop() || !box.current) return;
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        kitSfx.back();
        close.current();
      } else keepIn(e, box.current);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, [isTop]);
  return (
    <div className='d-over' onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className='d-person' role='dialog' aria-modal='true' aria-labelledby={title} ref={box} tabIndex={-1}>
        <header>
          <h2 id={title}>{p?.name ?? (wrong ? 'Not found' : '')}</h2>
          {p && <Marks p={p} />}
          <Slab small sym='close' sound='back' onClick={onClose} aria-label='Close' className='d-shut' />
        </header>
        {!p && wrong && <Wrong says={wrong.includes('404') ? 'There is no such account. It may be deleted.' : wrong} again={() => void reload()} />}
        {p && <Body p={p} />}
      </div>
    </div>
  );
}

function Fact({ word, how, children }: { word: string; how?: string; children: ReactNode }) {
  return <div><dt>{how ? <Why says={how}>{word}</Why> : word}</dt><dd>{children}</dd></div>;
}

function Body({ p }: { p: All }) {
  const { go } = useDesk();
  const { career: c, recent: r, more: m } = p;
  const open = p.reports.filter((x) => !x.closedAt);
  const closed = p.reports.filter((x) => x.closedAt);
  return (
    <div className='d-person-in k-more'>
      <div>
        <dl className='d-nums'>
          <Fact word='Level'>{c.level}</Fact>
          <Fact word='Matches'>{fmt(c.games)}</Fact>
          <Fact word='K/D' how='Kills for each death, over everything.'>{c.kills + c.deaths ? (c.kills / Math.max(1, c.deaths)).toFixed(2) : '–'}</Fact>
          <Fact word='Hits' how={`Of all their shots. In their last ${r?.n ?? 30} matches against people: ${r?.accuracy === null || !r ? 'none yet' : share(r.accuracy)}.`}>{c.accuracy === null ? '–' : share(c.accuracy)}</Fact>
          <Fact word='Headshots' how='Of their kills.'>{c.kills ? share(c.headshots / c.kills) : '–'}</Fact>
          <Fact word='Rating' how={p.rating ? `After ${p.rating.games} ranked matches.` : 'Never played ranked.'}>{p.rating ? fmt(p.rating.rating) : '–'}</Fact>
          <Fact word='Coins'>{compact(m.coins)}</Fact>
          <Fact word='Items' how={`${m.items.listed} of them are up for sale. ${m.rolls} free cases to open.`}>{fmt(m.items.n)}</Fact>
          <Fact word='Friends'>{m.friends}</Fact>
          <Fact word='Seen'>{ago(m.seen || c.since)}</Fact>
        </dl>
        <p className='d-dim'>{[p.guest ? `First seen ${at(c.since)}` : `Account made ${at(c.since)} (${old(c.since)})`, m.hasMail ? 'has an email address' : 'no email address', m.wavedash && 'plays on Wavedash'].filter(Boolean).join(', ')}.</p>
        <Wears m={m} who={p.name} />
        <Matches list={m.matches} />
        {m.weekly.length > 0 && (
          <section>
            <h3>Weekly challenge</h3>
            <ul className='d-rows'>
              {m.weekly.map((w) => <li key={w.week}><b>{new Date(weekStart(w.week)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</b><span>{fmt(w.score)} points, {(MEDAL_WORDS[w.medal] ?? '').toLowerCase() || 'no medal'}</span><span className='d-dim'>{w.tries} {w.tries === 1 ? 'try' : 'tries'}{w.hidden && ', taken off the board'}</span></li>)}
            </ul>
          </section>
        )}
      </div>
      <div>
        <Act who={p} reason={open[0] && toAct(open[0])} reports={open.map((x) => x.id)} />
        {!p.guest && <div className='d-kinds'><Slab small sym='mail' onClick={() => go('send', 'letters', p.id)}>Send a letter</Slab><Slab small sym='crate' onClick={() => go('send', 'items', p.id)}>Items</Slab></div>}
        {open.length > 0 && (
          <section>
            <h3>Open reports</h3>
            <Reports list={open} />
            <MatchTable reports={open} career={c} recent={r} />
          </section>
        )}
        <Said lines={open.flatMap((r) => r.facts.chat ?? [])} />
        <Before name={p.name} list={p.actions} />
        <Maybe list={p.maybe} />
        {closed.length > 0 && <section><h3>Closed reports</h3><Reports list={closed} /></section>}
        {p.made.all > 0 && <p className='d-dim'>Reported somebody {p.made.all} {p.made.all === 1 ? 'time' : 'times'}, {p.made.useful} of them led to something.</p>}
        {m.letters.length > 0 && (
          <section>
            <h3>Letters to them</h3>
            <ul className='d-rows'>{m.letters.map((l) => <li key={l.id}><b>{l.title || 'A gift'}</b><span className='d-dim'>{l.read ? 'read' : 'not read yet'}, {ago(l.at)}</span></li>)}</ul>
          </section>
        )}
        <section>
          <h3>Log</h3>
          {m.log.length ? <LogLines lines={m.log} of={p.id} /> : <Nothing title='Nothing yet' />}
        </section>
      </div>
    </div>
  );
}

// Pictures as in the Locker, each name on a line in the color of its rarity.
function Wears({ m, who }: { m: PersonMore; who: string }) {
  const you = plainRobot(who);
  const worn = m.look.map((l): Thing => { const d = itemDef(l.def); return { key: l.slot, part: l.slot as Part, id: l.def, name: d?.name ?? l.def, tier: d?.tier ?? 'common', own: true, on: true }; });
  const some = m.items.best.length + worn.length > 0;
  useEffect(() => { if (some) void drawItems(); }, [some]);
  if (!some) return null;
  return (
    <>
      {worn.length > 0 && <section><h3>Wears</h3><div className='d-things k-x'>{worn.map((t) => <Bit key={t.key} t={t} you={you} name={who} />)}</div></section>}
      {m.items.best.length > 0 && <section><h3>Best items</h3><div className='d-things k-x'>{m.items.best.map((i) => <Bit key={i.uid} t={thingOf(i)} you={you} name={who} />)}</div></section>}
    </>
  );
}

function Matches({ list }: { list: PersonMatch[] }) {
  return (
    <section>
      <h3>Last matches</h3>
      {list.length === 0 && <Nothing title='None yet'>Their matches show up here, the newest first.</Nothing>}
      {list.length > 0 && (
        <table className='d-table is-tight'>
          <thead><tr><th scope='col'>Mode</th><th scope='col' className='is-num'>Kills</th><th scope='col' className='is-num'>Deaths</th><th scope='col' className='is-num'>Hits</th><th scope='col' className='is-num'>Time</th><th scope='col' className='is-num'>When</th></tr></thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id}>
                <th scope='row'><Sym name={x.offline ? 'target' : modeSym(x.mode)} />{x.offline ? 'Practice' : modeWord(x.mode)}{x.won && <i className='d-mark is-staff'>Won</i>}{x.left && <i className='d-mark is-bad'>Left early</i>}{x.bots && <i className='d-mark'>Only bots</i>}</th>
                <td>{x.kills}</td><td>{x.deaths}</td><td>{Math.round(x.accuracy)}%</td><td>{x.ms ? minutes(x.ms) : '–'}</td><td>{ago(x.at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
