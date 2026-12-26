// Behind the level on Home: what the next levels bring, today's and this week's
// goals, achievements, your numbers. Numbers, bars and pictures, no sentences.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ItemSlot, Look } from '../game/items/types';
import { Bar, Coins, Page, Pick, Slab, Sym, Tabs, type SymbolName, type TabDef } from '../kit';
import { Nothing } from './Ladder';
import type { RobotLook } from './look';
import { usePicture } from './pictures';
import './side.css';
import './progress.css';

export type ProgressTab = 'level' | 'goals' | 'feats' | 'stats';
export type Reward =
  | { type: 'coins'; amount: number }
  | { type: 'case'; count: number }
  | { type: 'item'; name: string; slot?: ItemSlot; look?: Look; color?: string; art?: ReactNode }; // art: what has no 3D picture (a font, a card)
export type LevelStep = { level: number; rewards: readonly Reward[]; ready?: boolean }; // ready: can be collected
export type Goal = { id: string; name: string; sym: SymbolName; have: number; of: number; coins: number; xp: number; ready?: boolean };
export type GoalSet = { goals: readonly Goal[]; left: string; cases: number }; // cases: for finishing all of them
export type Feat = { id: string; name: string; how: string; group: string; have: number; of: number; got: boolean; medal: ReactNode; show?: (n: number) => string };
export type Stat = { name: string; value: string; unit?: string; more?: string };

// The robot beside the rewards tries on what the next level brings.
export function wearNext(look: RobotLook, road: readonly LevelStep[], level: number): RobotLook {
  const item = road.find((s) => s.level > level)?.rewards.find((r) => r.type === 'item' && r.slot && r.look);
  return item?.type === 'item' && item.slot && item.look ? { ...look, items: { ...look.items, [item.slot]: item.look } } : look;
}

const nf = new Intl.NumberFormat('en');
type Show = 'all' | 'close' | 'got';
const SHOW = [{ id: 'all', label: 'All' }, { id: 'close', label: 'Almost there' }, { id: 'got', label: 'Earned' }] as const;

// Pictures are drawn one after another: only those of the levels in view and
// the next few are asked for.
function useNear(list: RefObject<HTMLElement | null>, count: number): ReadonlySet<number> {
  const [near, setNear] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const io = new IntersectionObserver((seen) => {
      const come = seen.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.level));
      if (come.length) setNear((had) => new Set([...had, ...come]));
    }, { root: el, rootMargin: '0px 40%' });
    for (const li of el.children) io.observe(li);
    return () => io.disconnect();
  }, [list, count]);
  return near;
}

function RewardPicture({ r, near }: { r: Reward; near: boolean }) {
  const item = near && r.type === 'item' && r.slot && r.look ? { slot: r.slot, look: r.look, color: r.color ?? '#a4dd2b' } : null;
  const pic = usePicture(item && { kind: 'item', ...item });
  if (r.type === 'coins') return <img className='u-coin' src='/ui/coin.svg' alt='' draggable={false} />;
  if (r.type === 'case') return <img className='u-crate' src='/ui/crate.webp' alt='' draggable={false} />;
  return r.art ? near && <>{r.art}</> : pic && <img src={pic.src} alt='' draggable={false} style={{ height: `${Math.max(0.86, pic.h) * 100}%` }} />;
}
const rewardName = (r: Reward) => (r.type === 'coins' ? nf.format(r.amount) : r.type === 'case' ? (r.count > 1 ? `${r.count} cases` : 'Free case') : r.name);

function Levels({ level, at, xp, of, road, onCollect }: { level: number; at: number; xp: number; of: number; road: readonly LevelStep[]; onCollect?: (level: number) => void }) {
  const list = useRef<HTMLOListElement>(null);
  // Opens at the next one, with the last one you got still in sight.
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('.is-next');
    if (el && list.current) list.current.scrollLeft = el.offsetLeft - el.offsetWidth * 1.2;
  }, [level]);
  const next = road.find((s) => s.level > level)?.level;
  const near = useNear(list, road.length);
  return (
    <>
      <header className='u-level k-x'>
        <h2 className='k-big'>Level {level}</h2>
        <span>{of > 0 ? `${nf.format(xp)} of ${nf.format(of)} XP` : 'Top level'}</span>
        <Bar at={at} label={`Level ${level}`} />
      </header>
      <ol ref={list} className='u-road p-scroll' tabIndex={0} aria-label='Rewards'>
        {road.map((s) => {
          const got = s.level <= level && !s.ready;
          return (
            <li key={s.level} data-level={s.level} data-rewards={Math.min(2, s.rewards.length)} className={`${got ? 'is-got' : ''} ${s.level === next ? 'is-next' : ''} ${s.ready ? 'is-ready' : ''}`}>
              <b className='k-big'>{s.level}</b>
              {s.rewards.slice(0, 2).map((r, i) => <span key={i} className='u-reward'><span className='u-art'><RewardPicture r={r} near={near.has(s.level)} /></span><span>{rewardName(r)}</span></span>)}
              {got && <Sym name='check' />}
              {s.ready && onCollect && <Slab small mid wide tone='yellow' sound='go' aria-label={`Collect level ${s.level}`} onClick={() => onCollect(s.level)}>Collect</Slab>}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Goals({ name, set, onCollect }: { name: string; set: GoalSet; onCollect?: (id: string) => void }) {
  const done = set.goals.filter((g) => g.have >= g.of).length;
  return (
    <section className='u-goals' aria-label={name}>
      <header className='k-x'>
        <h2>{name}</h2><span>{set.left}</span>
        <span className='u-set' aria-label={set.cases ? `${done} of ${set.goals.length}, for ${set.cases} ${set.cases === 1 ? 'case' : 'cases'}` : undefined}>{done} of {set.goals.length}{set.cases > 0 && <img src='/ui/crate.webp' alt='' draggable={false} />}{set.cases > 1 && `x${set.cases}`}</span>
      </header>
      <ul>
        {set.goals.map((g) => {
          const full = g.have >= g.of;
          return (
            <li key={g.id} className={full && !g.ready ? 'is-got' : ''} data-goal={g.id}>
              <Sym name={g.sym} />
              <span className='u-what'><b>{g.name}</b><Bar at={g.of ? g.have / g.of : 0} label={g.name} /></span>
              <span className='u-count'>{full ? <Sym name='check' /> : `${g.have} of ${g.of}`}</span>
              {g.ready && onCollect ? <Slab small tone='yellow' sound='go' aria-label={`Collect ${g.name}`} onClick={() => onCollect(g.id)}><Coins value={g.coins} gain /></Slab>
                : <span className='u-pay'>{g.coins > 0 && <Coins value={g.coins} gain />}<small>+{g.xp} XP</small></span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Feats({ feats, hidden }: { feats: readonly Feat[]; hidden: number }) {
  const [show, setShow] = useState<Show>('all');
  const got = feats.filter((f) => f.got).length;
  const list = show === 'all' ? feats : show === 'got' ? feats.filter((f) => f.got) : feats.filter((f) => !f.got && f.have > 0).sort((a, b) => b.have / b.of - a.have / a.of).slice(0, 12);
  const groups = show === 'close' ? [''] : [...new Set(list.map((f) => f.group))];
  return (
    <>
      <header className='u-top k-x'>
        <Pick label='Show' value={show} choices={SHOW} onChange={setShow} />
        <span>{got} of {feats.length + hidden}</span>
      </header>
      <div className='u-feats p-scroll'>
        {list.length === 0 && <Nothing state='none' word='None yet' />}
        {groups.map((g) => (
          <section key={g} aria-label={g || undefined}>
            {g && <h2 className='k-x'>{g}</h2>}
            <ul>
              {list.filter((f) => !g || f.group === g).map((f) => (
                <li key={f.id} className={f.got ? 'is-got' : ''}>
                  <span className='u-medal' aria-hidden='true'>{f.medal}</span>
                  <span className='u-what'>
                    <b>{f.name}</b><small>{f.how}</small>
                    {!f.got && f.of > 1 && <span className='u-far'><Bar at={f.have / f.of} label={f.name} /><small>{f.show?.(f.have) ?? nf.format(f.have)} of {f.show?.(f.of) ?? nf.format(f.of)}</small></span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

// The first three are the big ones, beside your card.
function Stats({ stats, card }: { stats: readonly Stat[]; card?: ReactNode }) {
  const one = (s: Stat) => <div key={s.name}><dt>{s.name}</dt><dd className='k-big'>{s.value}{s.unit && <small> {s.unit}</small>}</dd>{s.more && <dd>{s.more}</dd>}</div>;
  return (
    <div className={`u-stats k-x ${card ? 'has-card' : ''}`}>
      {card && <div className='u-card'>{card}</div>}
      <dl className='u-first'>{stats.slice(0, 3).map(one)}</dl>
      <dl className='u-rest'>{stats.slice(3).map(one)}</dl>
    </div>
  );
}

export function Progress({ tab, onTab, level, at, xp, of, road, steps, daily, weekly, feats, hidden = 0, stats, card, state = 'ready', onCollectLevel, onCollectGoal, onBack, onRetry }: {
  tab: ProgressTab; onTab: (t: ProgressTab) => void;
  level: number; at: number; xp: number; of: number; // of: XP the next level needs; 0 at the top
  road: readonly LevelStep[]; // only levels that give something
  steps?: GoalSet | null; daily: GoalSet | null; weekly: GoalSet | null; // steps: the first things to do, until they are done
  feats: readonly Feat[]; hidden?: number;
  stats: readonly Stat[]; card?: ReactNode; // your player card, 34em wide
  state?: 'ready' | 'loading' | 'away';
  onCollectLevel?: (level: number) => void; onCollectGoal?: (id: string) => void;
  onBack: () => void; onRetry: () => void;
}) {
  const waiting = [...(daily?.goals ?? []), ...(weekly?.goals ?? [])].filter((g) => g.ready).length;
  const tabs: readonly TabDef<ProgressTab>[] = [
    { id: 'level', label: 'Rewards', sym: 'gift', count: road.filter((s) => s.ready).length || undefined },
    { id: 'goals', label: 'Goals', sym: 'target', count: waiting || undefined },
    { id: 'feats', label: 'Achievements', sym: 'crown' },
    { id: 'stats', label: 'Stats', sym: 'bars' },
  ];
  return (
    <Page title='Progress' onBack={onBack} className='p-page has-tabs u-progress'>
      <div className='p-tabs'><Tabs side label='Progress' tabs={tabs} value={tab} onChange={onTab} controls='progress' /></div>
      <i className='p-stand' />
      <div id='progress' role='tabpanel' className={`p-main u-${tab}-tab`}>
        {state !== 'ready' ? <Nothing state={state} onRetry={onRetry} /> : (
          <>
            {tab === 'level' && <Levels level={level} at={at} xp={xp} of={of} road={road} onCollect={onCollectLevel} />}
            {tab === 'goals' && <>{steps && <Goals name='First steps' set={steps} />}{daily && <Goals name='Today' set={daily} onCollect={onCollectGoal} />}{weekly && <Goals name='This week' set={weekly} onCollect={onCollectGoal} />}</>}
            {tab === 'feats' && <Feats feats={feats} hidden={hidden} />}
            {tab === 'stats' && <Stats stats={stats} card={card} />}
          </>
        )}
      </div>
    </Page>
  );
}
