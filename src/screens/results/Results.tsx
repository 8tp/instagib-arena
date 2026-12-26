// After a match: everyone on a block, the more kills the higher. On top what it
// paid, below the vote, the Locker and the way out, which work from the first
// frame. In 3D on the map that was played, or drawn flat where that can't be
// (small windows, no 3D in time). The page never changes from flat to 3D.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Obj, Seconds, Slab, Sym } from '../../kit';
import type { ItemSlot, Look } from '../../game/items/types';
import { levelForXp } from '../../game/progression';
import { barRuns } from '../../juice/bar';
import { level } from '../../juice/level';
import { run } from '../../juice/loop';
import type { Point } from '../../juice/moves';
import { TwiceSign } from '../Event';
import { useFit } from '../fit';
import { lookColor, slabColor, type RobotLook } from '../look';
import { MIDDLE, PlaceBadge } from '../match/PlaceBadge';
import { usePicture, type PictureSpec } from '../pictures';
import { MODES } from '../match/modes';
import type { VoteMap } from '../Vote';
import { rankedTier } from '../../game/constants';
import { Feats } from './Feats';
import { ShelfNews } from './ShelfNews';
import type { Find } from '../live/find';
import { RematchGo, type Rematch } from './Rematch';
import { inTier, nextTier, playGains, playRated, playRow, rating, shows, signed, type Col, type Gains, type Playing, type Rated } from './play';
import type { Front, RowStage } from './row-stage';
import { kills, liftsOf, rowOf, type Mark, type Match, type Row, type Spot } from './rules';
import './results.css';

export type VoteNow = { maps: readonly VoteMap[]; mine: string | null; endsAt: number }; // endsAt: Date.now() clock
export type Gift = { slot: ItemSlot; look: Look };
export type ResultsProps = {
  match: Match;
  // null: the server hasn't answered yet. undefined: this match pays nothing.
  gains?: Gains | null;
  gift?: Gift | null; // what a new level gave
  unknown?: boolean; // nobody the server keeps anything for: a way to change that, where the coins would be
  rated?: Rated | null; // a ranked match: beside the row, before the coins
  unrated?: string; // or why it moved nothing, in the same place
  feats?: readonly string[]; // earned and not yet seen: after the coins
  onFeats?: (seen: readonly string[]) => void;
  shelf?: readonly string[]; // new on the Top Shelf with this match
  away?: boolean; // another page is over this one
  note?: string; // where the coins would be, for a match that pays none
  you: RobotLook;
  photo: string | null; // of the map, behind the flat version
  // The 3D row, already being built while the replays run. null: flat.
  row: Promise<RowStage | null> | null;
  vote: VoteNow | null;
  onVotePage: () => void;
  onVote: (map: string) => void; // small windows vote right here
  onAgain?: () => void;
  find?: Find; // after a ranked match: that button looks for the next one
  rematch?: Rematch | null; // ranked: the same two once more
  onLocker: () => void;
  onCase: () => void; // "Open case", once the meter is full
  emptied?: boolean; // they are all open: Locker again
  opening?: boolean; // pressed, the case page is on its way
  onLeave: () => void;
  onLogin?: () => void;
  onFlat?: () => void; // the page covers everything: no need to draw behind it
};

const WAIT_3D = 1500;
const WAIT_GAINS = 6000;

type Form = 'desk' | 'tall' | 'wide'; // a phone upright, a phone on its side
const TALL = '(max-width: 700px) and (orientation: portrait)';
const WIDE = '(max-height: 480px) and (orientation: landscape)';
const ROOM = '(min-width: 1100px)';
const has = (q: string): boolean => window.matchMedia(q).matches;
const read = () => ({ form: (has(TALL) ? 'tall' : has(WIDE) ? 'wide' : 'desk') as Form, room: has(ROOM), w: window.innerWidth, h: window.innerHeight });
function useWindow() {
  const [now, set] = useState(read);
  useEffect(() => {
    const on = () => set(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return now;
}

export function useSeconds(endsAt: number | undefined): number {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const t = window.setInterval(() => set(Date.now()), 200);
    return () => window.clearInterval(t);
  }, [endsAt]);
  return endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
}

/* ── One player ────────────────────────────────────────────────────────── */

const WORDS = { win: 'Win', lost: 'Lost', draw: 'Draw' } as const;

function OnBlock({ mark, small }: { mark: NonNullable<Mark>; small?: boolean }) {
  if (mark.kind === 'number') return <span className='k-big r-number'>{mark.place}</span>;
  if (mark.kind === 'place') return <PlaceBadge place={mark.place} small={small} />;
  const word = WORDS[mark.kind];
  return (
    <svg className='m-place' viewBox='0 0 240 240' role='img' aria-label={word}>
      <image href={`/ui/badges/${mark.kind === 'win' ? 'win' : 'place-n'}.svg`} x='-12' y='-12' width='264' height='264' />
      {/* Red with a win, else the panels' color. */}
      {mark.kind === 'win' ? <text x='120' y='149' fontSize='78' style={{ fill: '#fbf0dc' }}>{word}</text> : <><path className='m-middle' d={MIDDLE[3]} /><text x='120' y='148' fontSize='80'>{word}</text></>}
    </svg>
  );
}

function Label({ s, short }: { s: Spot; short?: boolean }) {
  return (
    <>
      {!short && <span className='r-name' data-fit>{s.who.label ?? s.who.name}{s.who.bot && <small>Bot</small>}</span>}
      <span className='r-kills'>{short ? String(s.who.kills) : kills(s.who.kills, s.points)}</span>
      {s.note && <span className='r-note'>{s.note}</span>}
    </>
  );
}

function Bust({ look }: { look: RobotLook }) {
  const pic = usePicture({ kind: 'bust', look });
  return <span className='r-bust' aria-hidden='true'>{pic && <img src={pic.src} alt='' draggable={false} style={{ width: `${(pic.w * 100).toFixed(1)}%` }} />}</span>;
}

function VoterHead({ look, who }: { look: RobotLook; who: string }) {
  const pic = usePicture({ kind: 'head', look });
  return <span className='r-voter' data-who={who}>{pic && <img src={pic.src} alt='' draggable={false} style={{ height: `${pic.h * 100}%` }} />}</span>;
}

// Draws nothing: has the pictures made beforehand. Put this up when the match
// ends, so the heads are there when the page is.
export function ResultsPictures({ match, you, flat, onReady }: { match: Match; you?: RobotLook; flat?: boolean; onReady?: () => void }) {
  const [looks] = useState(() => {
    const row = rowOf(match).spots.map((s) => s.who.look);
    return you && !row.includes(you) ? [...row, you] : row;
  });
  const [busts] = useState(() => flat || !has(ROOM));
  const got = useRef(0);
  const one = () => ++got.current === looks.length * (busts ? 2 : 1) && onReady?.();
  return looks.map((look, i) => (
    <Fragment key={i}>
      <Ask spec={{ kind: 'head', look }} got={one} />
      {busts && <Ask spec={{ kind: 'bust', look }} got={one} />}
    </Fragment>
  ));
}
function Ask({ spec, got }: { spec: PictureSpec; got?: () => void }) {
  const there = usePicture(spec) !== null;
  const tell = useRef(got);
  useEffect(() => { if (there) tell.current?.(); }, [there]);
  return null;
}

/* ── The page ──────────────────────────────────────────────────────────── */

export function Results(p: ResultsProps) {
  const [row] = useState<Row>(() => rowOf(p.match)); // whoever leaves now keeps their block
  const { form, room, w, h } = useWindow();
  const root = useRef<HTMLDivElement>(null);
  const small = form !== 'desk' || !room;
  const [flat, setFlat] = useState(small || p.row === null);
  const [stage, setStage] = useState<RowStage | null>(null);
  if (small && !flat) setFlat(true); // and it stays flat
  const show = flat ? 'flat' : stage ? 'row' : null;
  const { onFlat } = p;
  useEffect(() => { if (flat) onFlat?.(); }, [flat, onFlat]);

  const { row: building } = p;
  useEffect(() => {
    if (flat || !building) return;
    let gone = false;
    const late = window.setTimeout(() => !gone && setFlat(true), WAIT_3D);
    void building.then(async (s) => {
      const ok = s && (await s.ready);
      window.clearTimeout(late);
      if (gone) return;
      if (ok) setStage((had) => had ?? s);
      else setFlat(true);
    }, () => !gone && setFlat(true));
    return () => {
      gone = true;
      window.clearTimeout(late);
    };
  }, [flat, building]);

  // The camera is ours from the first frame to the last.
  useLayoutEffect(() => {
    if (show !== 'row' || !stage) return;
    stage.open();
    return run((dt) => stage.step(dt));
  }, [show, stage]);
  useEffect(() => { if (show === 'row') stage?.again(); }, [show, stage, w, h]);

  const fronts = useMemo(() => (show === 'row' && stage ? row.spots.map((_, i) => stage.frontOf(i, w / h)) : null), [show, stage, row, w, h]);
  const u = Math.max(0.69, Math.min(1.6, h / 810, w / 1440)); // --u, in pixels

  // ── The row comes up ──
  const [up, setUp] = useState(false);
  const playing = useRef<Playing | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !show) return;
    const cols = row.spots.map((_, i): Col | null => {
      const box = el.querySelector<HTMLElement>(`[data-spot="${i}"]`);
      const body = box?.querySelector<HTMLElement>('.r-body');
      const n = box?.querySelector<HTMLElement>('.r-kills');
      if (!box || !body || !n) return null;
      return {
        body, kills: n, name: box.querySelector('.r-name'), short: box.dataset.short !== undefined,
        mark: el.querySelector<HTMLElement>(`[data-mark="${i}"]`),
      };
    });
    const play = playRow(row, cols, show === 'row' ? stage : null, () => setUp(true));
    playing.current = play;
    return () => play.cancel();
  }, [show, stage, row]);

  // Names stay over their robots: a fixed gap above the hat or a raised hand,
  // and in the window. After the row's own steps, so they never trail behind.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !stage || show !== 'row') return;
    const names = row.spots.map((s, i) => {
      const lines = (s.who.me ? 36 : 32) + 29 + (s.note ? 27 : 0); // as in results.css
      const score = row.sides && Math.abs((fronts?.[i].x ?? 0) - 0.5) < 0.13;
      return { el: el.querySelector<HTMLElement>(`.r-who[data-spot="${i}"]`), least: Math.max(24 + lines * u, score ? 82 * u + lines * u : 0), wide: 0, up: 0 };
    });
    let frame = 0;
    const put = (dt: number) => {
      if (frame++ % 30 === 0) for (const n of names) { // name fonts arrive late
        const name = n.el?.querySelector<HTMLElement>('.r-name');
        n.wide = name?.offsetWidth ?? 0;
      }
      const at = names.map((n, i) => {
        const o = stage.over(i, w / h);
        return { x: o.x * w, y: Math.max(n.least, o.y * h - 8 * u), wide: n.wide };
      });
      liftsOf(at, 30 * u).forEach((up, i) => {
        const n = names[i];
        n.up += (up - n.up) * (dt ? 1 - Math.exp(-dt * 14) : 1); // hands go up and down: no jumps
        if (n.el) n.el.style.transform = `translate(${at[i].x.toFixed(1)}px, ${Math.max(n.least - 20, at[i].y - n.up).toFixed(1)}px)`;
      });
    };
    put(0);
    return run(put);
  }, [show, stage, row, fronts, w, h, u]);

  // ── What it paid ──
  const { gains } = p;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!up || gains) return;
    const t = window.setTimeout(() => setWaited(true), WAIT_GAINS);
    return () => window.clearTimeout(t);
  }, [up, gains]);
  const { rated } = p;
  const [told, setTold] = useState(!rated); // the rating stands: now the coins
  useLayoutEffect(() => {
    const box = root.current?.querySelector<HTMLElement>('[data-anchor="rated"]');
    if (!up || !rated || !box) return;
    const at = (s: string) => box.querySelector<HTMLElement>(s);
    const play = playRated(rated, {
      box, pips: [...box.querySelectorAll<HTMLElement>('.k-pips > *')], tier: at('.r-tier'), sym: at('.r-tier > span'), name: at('.r-tier > b'),
      num: at('[data-num]'), delta: at('.r-delta'), bar: at('.k-bar'), next: at('.r-next'),
    }, () => setTold(true));
    playing.current = play;
    return () => play.cancel();
  }, [up, rated]);
  const pays = up && told && gains && !waited ? gains : null;
  const [came, setCame] = useState(false); // a crate landed on the Locker
  const [landed, setLanded] = useState(false); // and all of it: now the achievements
  const open = came && !p.emptied;
  const color = slabColor(lookColor(p.you));
  const me = row.spots.findIndex((s) => s.who.me);
  const from = useCallback((): Point | null => {
    const r = root.current?.querySelector(`[data-mark="${me}"]`)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top - r.height * 0.6 } : null;
  }, [me]);
  const paid = useRef(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !pays || paid.current) return;
    const at = (n: string) => el.querySelector<HTMLElement>(`[data-anchor="${n}"]`);
    const play = playGains(pays, { coins: at('coins'), level: at('level'), meter: at('case'), gift: at('gift'), locker: at('locker'), from, color, caseReady: () => setCame(true), done: () => setLanded(true) });
    playing.current = { ...play, skip: play.skip };
    paid.current = true;
    return () => play.cancel();
  }, [pays, from, color]);

  const left = useSeconds(p.vote?.endsAt);
  const hold = !show;

  return (
    <div ref={root} className={`r-page is-${form} ${show === 'flat' ? 'is-flat' : ''} ${row.sides ? 'is-teams' : ''}`} style={{ '--n': row.spots.length } as CSSProperties}>
      {show === 'flat' && <div className='r-photo' style={p.photo ? { backgroundImage: `url(${p.photo})` } : undefined} />}
      <div className='r-shade' />
      {row.sides && !hold && <Score sides={row.sides} />}
      {show === 'row' && fronts?.map((at, i) => <InRow key={row.spots[i].who.id} s={row.spots[i]} i={i} at={at} n={row.spots.length} h={h} u={u} />)}
      {show === 'flat' && <Flat row={row} form={form} />}
      {!hold && <FitNames page={root} id={`${show}${w}${h}${form}`} />}
      {p.gift && <Ask spec={itemOf(p.gift, color)} />}
      {rated && up && <Rating r={rated} next={p.rematch && !p.rematch.off ? p.rematch.worth : ''} />}
      {!rated && p.unrated && up && <div className='r-rated k-x'><span className='r-placing'><span className='k-big'>{p.unrated}</span></span></div>}
      {p.note && !hold && <div className='r-paid k-x'>{p.note}</div>}
      {p.unknown && !hold && p.onLogin && <div className='r-paid k-x'><Slab tone='paper' className='r-login' onClick={p.onLogin}>Register to earn coins</Slab></div>}
      {pays && <Paid g={pays} gift={p.gift && itemOf(p.gift, color)} />}
      {up && told && (landed || waited || gains === undefined) && p.feats && (
        <Feats ids={p.feats} away={p.away} room={row.sides || rated ? 2 : 3} onSeen={p.onFeats} />
      )}
      {up && told && (landed || waited) && !!p.shelf?.length && <ShelfNews ids={p.shelf} under={!!p.feats?.length} />}
      {form === 'desk' ? (
        <div className='r-go'>
          {p.vote ? (
            <Slab tone='yellow' className='r-vote' data-first onClick={p.onVotePage} anchor='vote' aria-label={left > 0 ? `Vote, ${left} seconds` : 'Vote'}>
              <span className='k-big r-word'>Vote</span>
              <Left s={left} />
              <span className='r-maps' data-modes={p.vote.maps.some((m) => m.mode) ? '' : undefined}>
                {p.vote.maps.slice(0, 3).map((m) => (
                  <span key={m.id} data-map={m.id}>
                    <span className='r-pic'><img src={m.picture} alt='' draggable={false} />{m.mode && <Sym name={MODES[m.mode][0]} />}<Voters m={m} mine={p.vote?.mine} you={p.you} /></span>
                    <span className='r-map'>{m.name}</span>
                    {m.mode && m.mode !== 'ffa' && <span className='r-mode'>{MODES[m.mode][1]}</span>}
                  </span>
                ))}
              </span>
            </Slab>
          ) : (
            <>
              {p.rematch && <RematchGo r={p.rematch} />}
              {p.onAgain && <Again p={p} second={!!p.rematch && !p.rematch.off} />}
            </>
          )}
          <Ways p={p} open={open} />
        </div>
      ) : (
        <>
          {p.vote && (
            <div className='r-list'>
              <div className='r-head k-x'><span className='k-big r-word'>Vote</span><Left s={left} /></div>
              {p.vote.maps.slice(0, 3).map((m) => (
                <Slab key={m.id} tone={m.id === p.vote?.mine ? 'yellow' : 'plum'} wide aria-pressed={m.id === p.vote?.mine} onClick={() => p.onVote(m.id)}>
                  <img className='r-pic' src={m.picture} alt='' draggable={false} />
                  <span className='r-map'>{m.name}{m.mode && m.mode !== 'ffa' && <span className='r-mode'><Sym name={MODES[m.mode][0]} />{MODES[m.mode][1]}</span>}</span>
                  <Voters m={m} mine={p.vote?.mine} you={p.you} />
                </Slab>
              ))}
            </div>
          )}
          <div className='r-go'>
            {!p.vote && p.rematch && <RematchGo r={p.rematch} />}
            {!p.vote && p.onAgain && <Again p={p} second={!!p.rematch && !p.rematch.off} />}
            <Ways p={p} open={open} />
          </div>
        </>
      )}
    </div>
  );
}

// Two frames later: names come after their blocks, and measuring them together
// with the first layout would be one long stop on a slow machine.
function FitNames({ page, id }: { page: RefObject<HTMLElement | null>; id: string }) {
  const [on, set] = useState(() => level() === 'off');
  useEffect(() => {
    if (on) return;
    let f = requestAnimationFrame(() => { f = requestAnimationFrame(() => set(true)); });
    return () => cancelAnimationFrame(f);
  }, [on]);
  return on ? <Fitted page={page} id={id} /> : null;
}
function Fitted({ page, id }: { page: RefObject<HTMLElement | null>; id: string }) {
  useFit(page, id);
  return null;
}

// Find match counts what it waits for: an opponent, or the half minute after two
// that were found and not taken.
function Again({ p, second }: { p: ResultsProps; second: boolean }) {
  const { find } = p;
  const on = find?.since ?? null;
  return (
    <Slab tone={second || on !== null ? 'plum' : 'yellow'} className={`r-vote is-again ${find ? 'r-find' : ''}`} data-first={second ? undefined : ''} data-finds={find ? '' : undefined} sound={on !== null ? 'back' : 'go'} disabled={!!find?.wait} onClick={p.onAgain} anchor='vote'>
      <span className='k-big r-word'>{on !== null ? 'Cancel' : find ? 'Find match' : 'Play again'}</span>
      {(on !== null || !!find?.wait) && <span className='k-big r-secs'>{on !== null ? <Seconds since={on} /> : find?.wait}</span>}
    </Slab>
  );
}

function Ways({ p, open }: { p: ResultsProps; open: boolean }) {
  return (
    <>
      <Slab tone={open ? 'paper' : 'plum'} sym={open ? undefined : 'locker'} className={`r-locker ${open ? 'has-case' : ''} ${p.opening ? 'is-down' : ''} ${p.opening && level() !== 'off' ? 'is-opening' : ''}`} anchor='locker' onClick={open ? p.onCase : p.onLocker} object={open && <Obj src='/ui/crate.webp' className='r-crate' />}>{open ? 'Open case' : 'Locker'}</Slab>
      <Slab sym='leave' className='r-leave' onClick={p.onLeave}>Leave</Slab>
    </>
  );
}

// Nothing once the time is over: never 0.
export const Left = ({ s }: { s: number }) => (s > 0 ? <span className='k-big r-left-s'>{s}<small>s</small></span> : null);

function Voters({ m, mine, you }: { m: VoteMap; mine?: string | null; you: RobotLook }) {
  return (
    <span className='r-voters' aria-hidden='true'>
      {m.id === mine && <VoterHead who='me' look={you} />}
      {m.voters.slice(0, 4).map((v) => <VoterHead key={v.id} who={v.id} look={v.look} />)}
    </span>
  );
}

function Score({ sides }: { sides: readonly [number, number] }) {
  return (
    <div className='r-score' role='img' aria-label={`Red ${sides[0]}, Blue ${sides[1]}`}>
      {sides.map((n, i) => <span key={i} className={`k-big ${i ? 'is-blue' : 'is-red'} ${n > sides[1 - i] ? 'is-first' : ''}`}>{n}</span>)}
    </div>
  );
}

// Name over the head, and what is on the block, over the 3D picture.
function InRow({ s, i, at, n, h, u }: { s: Spot; i: number; at: Front; n: number; h: number; u: number }) {
  const high = (at.foot - at.top) * h;
  const big = s.who.me || s.mark?.kind === 'win';
  let size = 0;
  let y = (at.top + at.foot) / 2 * h;
  if (s.mark && s.who.me) {
    size = Math.max(96 * u, Math.min(122 * u, high * 0.84));
    // On a low block it stands out over the top, never far below.
    if (high < size) y = Math.min(y + 2 * u, at.foot * h + 6 * u - size / 2);
  } else if (s.mark) size = s.mark.kind === 'number' ? 80 * u : Math.min(big ? 96 * u : 72 * u, big ? 96 * u : high * 0.86);
  return (
    <>
      <div className={`r-who k-x ${s.who.me ? 'is-me' : ''} ${s.who.left ? 'is-gone' : ''} ${n > 5 ? 'is-many' : n > 3 ? 'is-some' : ''}`} data-spot={i}>
        <span className='r-body' data-player={s.who.id} tabIndex={0}><Label s={s} /></span>
      </div>
      {s.mark && <span className='r-mark k-x' data-mark={i} style={{ left: `calc(${(at.x * 100).toFixed(2)}% - ${(size / 2).toFixed(1)}px)`, top: (y - size / 2).toFixed(1) + 'px', width: `${size.toFixed(1)}px`, height: `${size.toFixed(1)}px` }}><OnBlock mark={s.mark} small={!s.who.me} /></span>}
    </>
  );
}

// The same heights, numbers and badges without 3D: plain blocks, heads on top.
function Flat({ row, form }: { row: Row; form: Form }) {
  const phone = form !== 'desk';
  return (
    <div className={`r-flat ${row.spots.length > 3 ? 'is-full' : ''}`}>
      {row.spots.map((s, i) => {
        const short = phone && !s.who.me && s.place !== 1;
        const other = row.spots[i - 1];
        return (
          <div key={s.who.id} data-player={s.who.id} tabIndex={0} className={`r-col is-${s.tone} ${s.foot ? `on-${s.foot}` : ''} ${s.who.left ? 'is-gone' : ''} ${other && row.sides && other.who.side !== s.who.side ? 'is-next-team' : ''}`} data-spot={i} data-short={short ? '' : undefined} style={{ '--h': (0.22 + (0.78 * s.who.kills) / row.best).toFixed(4), ...(s.tone === 'me' ? { '--mine': slabColor(lookColor(s.who.look)) } : {}) } as CSSProperties}>
            <div className='r-body'>
              <div className='r-top'>
                <span className={`r-who k-x ${s.who.me ? 'is-me' : ''}`}><Label s={s} short={short} /></span>
                {s.who.left ? null : <Bust look={s.who.look} />}
              </div>
              <div className='r-block'>
                {s.mark && <span className='r-mark k-x' data-mark={i}><OnBlock mark={s.mark} small={phone || !s.who.me} /></span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const itemOf = (g: Gift, color: string): PictureSpec => (g.slot === 'body' ? { kind: 'bust', look: { color, body: g.look.d, items: {} } } : { kind: 'item', slot: g.slot, look: g.look, color });
function GiftPicture({ spec }: { spec: PictureSpec }) {
  const pic = usePicture(spec);
  return <span className='r-gift' data-anchor='gift' aria-hidden='true'>{pic && <img src={pic.src} alt='' draggable={false} />}</span>;
}

const nf = new Intl.NumberFormat('en');

// A ranked match: the rank, the rating and what it changed by. One of the first
// matches says which one it was, and the last of those shows the rank.
function Rating({ r, next: worth }: { r: Rated; next?: string }) {
  const kind = shows(r);
  const tier = rankedTier(r.to);
  const next = nextTier(tier);
  const by = r.to - r.from;
  return (
    <div className='r-rated k-x' data-anchor='rated' role='group' aria-label='Ranked'>
      {r.placement && (
        <span className='r-placing'>
          <span className='k-big'>Placement {r.placement.n} of {r.placement.of}</span>
          <span className='k-pips' aria-hidden='true'>{Array.from({ length: r.placement.of }, (_, i) => <span key={i} className={i < r.placement!.n ? 'on' : ''}><Sym name='ranked' /></span>)}</span>
        </span>
      )}
      {kind !== 'placement' && (
        <>
          <span className='r-tier k-big'><span className='m-own' style={{ '--own': tier.color } as CSSProperties}><Sym name='ranked' /></span><b>{tier.name}</b></span>
          <span className='r-rating k-big'><span data-num>{rating(r.to)}</span>{kind === 'rating' && by !== 0 && <span className={`r-delta ${by < 0 ? 'is-down' : ''}`}>{signed(by)}</span>}</span>
          <span className={`k-bar ${by < 0 ? 'is-down' : ''}`}><b className='is-had' style={{ transform: `scaleX(${inTier(r.to)})` }} /><b className='is-new' style={{ transform: `scaleX(${inTier(r.to)})` }} /></span>
          <span className='r-next'>{next ? `${next.name} ${rating(next.min)}` : ' '}</span>
        </>
      )}
      {(r.worth || worth) && <span className='r-less'>{r.worth || worth}</span>}
    </div>
  );
}

function Paid({ g, gift }: { g: Gains; gift?: PictureSpec | null }): ReactNode {
  const runs = barRuns(g.xp.from, g.xp.to);
  const last = runs[runs.length - 1];
  const togo = g.meter ? g.meter.of - g.meter.have : 0;
  return (
    <div className='r-paid k-x'>
      <span className='r-coins k-big' data-anchor='coins' role='img' aria-label={`plus ${g.coins} coins`}>+<span data-num>{nf.format(g.coins)}</span><img src='/ui/coin.svg' alt='' draggable={false} />{!!g.twice?.coins && <TwiceSign className='r-twice' />}</span>
      <span className='r-stat' data-anchor='level'>
        <span>Level <span data-num>{levelForXp(g.xp.to)}</span>{!!g.twice?.xp && <TwiceSign className='r-twice' of={{ xp: true }} />}</span>
        {/* Light: what was there. Yellow: this match. */}
        <span className='k-bar'><b className='is-had' style={{ transform: `scaleX(${last && runs.length === 1 ? last.from : 0})` }} /><b className='is-new' style={{ transform: `scaleX(${last?.to ?? 0})` }} /></span>
        {gift && <GiftPicture spec={gift} />}
      </span>
      {g.meter && (
        <span className='r-stat' data-anchor='case'>
          <span>{togo > 0 ? `Case in ${togo}` : 'Free case'}</span>
          <span className='k-pips' data-anchor='pips'>{Array.from({ length: g.meter.of }, (_, i) => <span key={i} className={i < g.meter!.have ? 'on' : ''}><Sym name='crate' /></span>)}</span>
        </span>
      )}
    </div>
  );
}

