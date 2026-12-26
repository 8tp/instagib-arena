// The terms of a case battle, in the trade window's place: what each of you puts in, that the
// winner takes all of it, what counts, and which cases. Either of you may change them; both
// agree to the same ones by holding the button.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as Key, type CSSProperties } from 'react';
import type { HubBattle } from '../../game/hub/battle-talk';
import { HUB_BATTLE, type HubBattleRounds } from '../../game/hub/protocol';
import { CASES, TIERS, TIER_META, type CaseDef, type CaseId } from '../../game/items/types';
import { Coins, focusIn, kitSfx, Pick, Slab, Sym } from '../../kit';
import { usePicture } from '../pictures';
import { freshHands } from './fresh-hands';
import { Hold } from './Hold';
import { Title, type Who } from './Stand';
import { useWaiting } from './use-waiting';
import { battleStopped } from './words';
import './trade.css';
import './battle.css';

const short = (c: CaseDef) => c.name.replace(/ Case$/, '');
const percent = (p: number) => `${Number((p * 100).toFixed(1))}%`;

function CasePic({ id }: { id: CaseId }) {
  const pic = usePicture({ kind: 'case', id });
  return pic ? <img src={pic.src} alt='' draggable={false} /> : <Sym name='crate' className='pz-none' />;
}

function Side({ of, word, caseId, rounds, cost, agreed, theirs }: { of: Who; word: string; caseId: CaseId; rounds: number; cost: number; agreed: boolean; theirs?: boolean }) {
  return (
    <div className={`bt-side ${theirs ? 'is-theirs' : ''} ${agreed ? 'is-in' : ''}`} role='group' aria-label={`${word}: ${rounds} cases, ${cost} coins${agreed ? ', agreed' : ''}`}>
      <div style={{ '--n': word.length } as CSSProperties}>
        <Title of={of}>{word}</Title>
        <span className='bt-pays'><Coins value={cost} />{agreed && <Sym name='check' className='bt-in' />}</span>
      </div>
      <span className={`bt-cases is-${rounds}`}>{Array.from({ length: rounds }, (_, i) => <span key={i} style={{ '--i': i } as CSSProperties}><CasePic id={caseId} /></span>)}</span>
    </div>
  );
}

function CasePick({ value, onChange }: { value: CaseId; onChange: (id: CaseId) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const onKey = (e: Key) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = (CASES.findIndex((c) => c.id === value) + step + CASES.length) % CASES.length;
    kitSfx.press();
    onChange(CASES[to].id);
    box.current?.querySelectorAll<HTMLElement>('[role=radio]')[to]?.focus();
  };
  return (
    <div ref={box} className='bt-pick' role='radiogroup' aria-label='Which case' onKeyDown={onKey}>
      {CASES.map((c) => {
        const on = c.id === value;
        return (
          <button key={c.id} type='button' role='radio' aria-checked={on} tabIndex={on ? 0 : -1} className='pz-thing' aria-label={`${c.name}, ${c.cost} coins`} onClick={() => { if (!on) { kitSfx.press(); onChange(c.id); } }}>
            <span className='pz-pic'><CasePic id={c.id} /></span>
            <span className={`pz-face k-${on ? 'paper' : 'plum'}`}><b>{short(c)}</b><Coins value={c.cost} /></span>
          </button>
        );
      })}
    </div>
  );
}

export function Battle({ talk, who, them }: { talk: HubBattle; who: Who; them: Who }) {
  const now = useSyncExternalStore(talk.watch, talk.get);
  const t = now.terms!;
  const { name } = t.with;
  const page = useRef<HTMLDivElement>(null);
  const [changed, setChanged] = useState(0); // how often they changed the terms
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the moment itself: new terms, a new wait
  const from = useMemo(() => talk.agreeFrom(), [talk, t.no]);
  const waiting = useWaiting(from);
  const kind = CASES.find((c) => c.id === t.caseId)!;

  useLayoutEffect(() => freshHands(), []); // nothing here takes a key that was already down
  useEffect(() => focusIn(page.current), [t.you, t.stopped]); // (the button may be another one)
  const agreed = useRef(t.you);
  useEffect(() => { agreed.current = t.you; });
  useEffect(() => {
    const awake = () => talk.awake();
    const onKey = (e: KeyboardEvent) => {
      awake();
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return;
      e.preventDefault();
      kitSfx.back();
      if (agreed.current) talk.back();
      else talk.close();
    };
    const all = [['keydown', onKey], ['pointermove', awake], ['focusin', awake]] as [string, EventListener][];
    for (const [what, fn] of all) window.addEventListener(what, fn);
    return () => { for (const [what, fn] of all) window.removeEventListener(what, fn); };
  }, [talk]);
  useEffect(() => talk.on((e) => {
    if (e.kind !== 'theirs') return;
    kitSfx[({ terms: 'open', agree: 'go', back: 'back' } as const)[e.what]]();
    if (e.what === 'terms') setChanged((n) => n + 1);
  }), [talk]);

  return (
    <div ref={page} className='k pz bt' role='dialog' aria-label={`Case battle with ${name}`}>
      <section className='bt-pot'>
        <Side of={who} word='You' caseId={t.caseId} rounds={t.rounds} cost={t.cost} agreed={t.you} />
        <div className='bt-all'>
          <h2 className='k-big'>Winner takes everything</h2>
          <p>Equal: each keeps their own</p>
        </div>
        <Side of={them} word={name} caseId={t.caseId} rounds={t.rounds} cost={t.cost} agreed={t.they} theirs />
        {changed > 0 && <i key={changed} className='bt-new' />}
      </section>
      <section className='bt-terms'>
        <CasePick value={t.caseId} onChange={(id) => talk.change(id, t.rounds)} />
        <div className='bt-rounds'>
          <h3>Rounds</h3>
          <Pick<HubBattleRounds> label='Rounds' value={t.rounds} choices={HUB_BATTLE.rounds.map((id) => ({ id, label: `${id}` }))} onChange={(n) => talk.change(t.caseId, n)} />
        </div>
        <div className='bt-worth'>
          <h3>What counts</h3>
          <ul>
            {TIERS.filter((i) => kind.odds[i] > 0).map((i) => (
              <li key={i} style={{ '--t': TIER_META[i].color } as CSSProperties} aria-label={`${TIER_META[i].label}: worth ${TIER_META[i].salvage}, chance ${percent(kind.odds[i])}`} title={TIER_META[i].label}>
                <b>{TIER_META[i].salvage.toLocaleString('en-US')}</b><small>{percent(kind.odds[i])}</small>
              </li>
            ))}
          </ul>
          <p>Promises don’t count here</p>
        </div>
      </section>
      <footer className='pz-acts bt-acts'>
        {t.stopped ? <p className='bt-stopped' role='status'>{battleStopped(t.stopped, name)}</p>
          : t.you ? <Slab data-first tone='paper' sym='check' sound='back' className='bt-go' aria-pressed onClick={() => talk.back()}>Waiting</Slab>
            : <Hold key={t.no} ms={HUB_BATTLE.holdMs} wait={waiting ? HUB_BATTLE.waitMs : 0} onDone={() => talk.agree(t.no)}>Hold to battle</Hold>}
        <Slab sym='leave' sound='back' data-pad='out' onClick={() => talk.close()}>Leave</Slab>
        {t.left <= 3 && <small className='bt-left'>{t.left === 1 ? 'Last one today' : `${t.left} left today`}</small>}
      </footer>
    </div>
  );
}
