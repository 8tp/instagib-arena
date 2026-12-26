// What there is to put in: your things, or theirs to say "I'd like this". Small symbols for
// the kinds; the shelf goes along with the wheel, the mouse, the arrow keys and the pad.
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { ItemInstanceWire } from '../../game/items/types';
import { Coins, kitSfx, Slab, Sym, Tabs, Track, type TabDef } from '../../kit';
import { level } from '../../juice/level';
import { BIG, STEP, wheelStep, type Purse } from './coins';
import { Stand, type Who } from './Stand';
import { KINDS, type Good, type Kind, type Pile } from './things';
import { useDrag } from './use-drag';

export type Whose = 'yours' | 'theirs';
export type Part = 'all' | 'wished' | 'coins' | Kind;
const FEW = 8; // no more than that: nothing to sort

const only = (words: string) => <span className='pz-hide'>{words}</span>;

export function Bag({ whose, part, onWhose, onPart, name, piles, inIt, wished, purse, who, onLook, onPut, onTake, onWish }: {
  whose: Whose;
  part: Part;
  onWhose: (w: Whose) => void;
  onPart: (p: Part) => void;
  name: string; // the other one's
  piles: readonly Pile[] | null; // of whoever's tab it is; null: on their way
  inIt: ReadonlySet<string>; // uids on the counter
  wished: ReadonlySet<string>; // yours: they would like these. Theirs: you would
  purse: Purse;
  who: Who;
  onLook: (g: Good | null) => void;
  onPut: (i: ItemInstanceWire) => void;
  onTake: (uid: string) => void;
  onWish: (uid: string) => void;
}) {
  const mine = whose === 'yours';
  const asked = (p: Pile) => p.copies.some((c) => wished.has(c.uid) && !inIt.has(c.uid));
  const all = piles ?? [];
  const some = mine && all.some(asked);
  const kinds = all.length > FEW ? KINDS.filter((k) => all.some((p) => p.kind === k.id)) : [];
  const tabs: TabDef<Part>[] = [
    { id: 'all', label: only('Everything'), sym: 'locker' },
    ...(mine ? [{ id: 'coins', label: <><img src='/ui/coin.svg' alt='' />{only('Coins')}</> } as const] : []), // one step with a pad
    ...(some ? [{ id: 'wished', label: only(`${name} would like these`), sym: 'heart', isNew: part !== 'wished' } as const] : []),
    ...kinds.map((k) => ({ id: k.id, label: only(k.label), sym: k.sym })),
  ];
  const here = tabs.some((t) => t.id === part) ? part : 'all';
  const shown = here === 'all' ? all : here === 'wished' ? all.filter(asked) : all.filter((p) => p.kind === here);
  return (
    <div className='pz-bag'>
      <div className='pz-tabs'>
        <Tabs label='Whose things' value={whose} onChange={onWhose} controls='pz-shelf' tabs={[{ id: 'yours', label: 'Yours', isNew: wished.size > 0 && !mine }, { id: 'theirs', label: name }]} />
        {tabs.length > 1 && <Tabs label='Kinds' value={here} onChange={onPart} controls='pz-shelf' tabs={tabs} />}
      </div>
      {here === 'coins' ? <Tray purse={purse} /> : (
        <Shelf key={`${whose} ${here}`} empty={piles && !shown.length ? 'Nothing to trade' : null}>
          {shown.map((p, n) => {
            const out = p.copies.filter((c) => !inIt.has(c.uid));
            const last = p.copies.filter((c) => inIt.has(c.uid)).at(-1);
            const on = mine ? !out.length : p.copies.some((c) => wished.has(c.uid));
            const wish = mine && !on && asked(p);
            const theirs = !mine && !out.length; // it lies there already
            return (
              <Stand key={p.t.key} good={p} who={who} count={out.length} first={!n} tab={n ? -1 : 0} tone={on ? 'paper' : 'plum'} state={wish ? 'is-wished' : theirs ? 'is-in' : ''} onLook={(l) => onLook(l ? p : null)}
                say={theirs ? 'it is in' : !mine ? 'I’d like this' : on ? 'take it out' : 'put it in'}
                mark={mine ? on ? <Sym name='check' /> : wish && <i className='pz-hand'><Sym name='heart' /></i> : on ? <Sym name='heart' /> : theirs && <Sym name='check' />}
                onPress={() => {
                  if (theirs) return kitSfx.no();
                  if (!mine) return onWish(p.copies.find((c) => wished.has(c.uid))?.uid ?? out[0].uid);
                  // The one they would like, if they said which.
                  if (on) onTake(last!.uid);
                  else onPut(out.find((c) => wished.has(c.uid)) ?? out[0]);
                }} />
            );
          })}
        </Shelf>
      )}
    </div>
  );
}

export function Shelf({ empty, children }: { empty: string | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useDrag(box, level() === 'off');
  // One of them has the focus, and the arrows go on from it.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, End: Infinity, Home: -Infinity }[e.key];
    if (!by) return;
    const things = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
    const at = things.indexOf(document.activeElement as HTMLElement);
    const to = things[Math.max(0, Math.min(things.length - 1, at + by))];
    if (!to || at < 0) return;
    e.preventDefault();
    for (const t of things) t.tabIndex = t === to ? 0 : -1;
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: level() === 'off' ? 'auto' : 'smooth' });
  };
  return <div ref={box} className='pz-shelf' id='pz-shelf' role='tabpanel' aria-label='Things' onKeyDown={onKey}>{empty ? <p className='pz-empty'>{empty}</p> : children}</div>;
}

// Coins, set with anything: pull the track, press a step, turn the wheel, hold an arrow.
const STEPS = [BIG, 500] as const;
function Tray({ purse: { now, most, why, set, add } }: { purse: Purse }) {
  const kept = useRef({ by: 0 });
  const top = Math.max(STEP, Math.ceil(most / STEP) * STEP);
  const full = now >= most;
  return (
    <div className='pz-tray' id='pz-shelf' role='tabpanel' aria-label='Coins' onWheel={(e) => add(wheelStep(kept.current, e.deltaY))}>
      <Slab small sym='minus' aria-label={`${STEP} less`} sound='none' disabled={!now} onClick={() => add(-STEP)} />
      <div className='pz-track'>
        <Track first label='Coins you give' value={Math.min(now, top)} min={0} max={top} step={STEP} onChange={(v) => set(Math.min(v, most))} show={(v) => `${v} coins`} off={!most} />
        <p className={full ? 'is-full' : ''}><span>0</span><span>{why}<Coins value={most} /></span></p>
      </div>
      <Slab small sym='plus' aria-label={`${STEP} more`} sound='none' disabled={full} onClick={() => add(STEP)} />
      {STEPS.map((n) => <Slab key={n} small mid sound='none' disabled={full} onClick={() => add(n)}>+{n}</Slab>)}
      <Slab small mid sound='none' disabled={full} onClick={() => set(most)}>All</Slab>
    </div>
  );
}
