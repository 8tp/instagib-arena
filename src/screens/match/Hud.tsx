// What lies over the picture while you play, except what a kill sets off (that is
// src/juice/hud): the clock, the crosshair with everything around it, and the
// place where all of it stands. Drawn at 1440x810 (design.md, "HUD").
//
// People aim through this. Nothing stands within 270 px of the crosshair but its
// own marks; the bottom right and the bottom middle belong to the gun and the
// hands. While you play only transform and opacity move, each on its own layer,
// so the browser draws it without the page.
import { memo, useLayoutEffect, useRef, type CSSProperties, type Ref, type RefObject } from 'react';
import type { CrosshairConfig } from '../../app-types';
import { KillLines, type KillLine } from '../../juice/hud/KillLines';
import { MatchFeedback } from '../../juice/hud/MatchFeedback';
import type { BadgePlace, JuiceMode, MatchJuice, MatchState } from '../../juice/hud/match-juice';
import { PLAY, type Play } from '../../settings/play';
import { Crosshair } from '../Crosshair';
import { clock } from './match-data';
import './theme.css';
import './hud.css';

// Something that runs once from when it happened: `id` goes up each time (0:
// never yet), `late` is how long ago that was when we heard of it, in ms. `off`:
// it ended before its time, as a reload does when you come back.
export type Run = { id: number; seconds: number; late?: number; off?: boolean };
export type Aim = {
  crosshair: CrosshairConfig;
  rail: Run; // your last shot; the ring fills until the next one is ready
  dash: Run;
  boost: boolean; // something to boost off is close enough
  hit: number; // another number with each kill of yours
  mark?: HitLook;
};
// What a hit of yours looks like (Settings, Crosshair).
export type HitLook = { shape: Play['hitMark']; color: string };

type Part = [ref: RefObject<HTMLElement | null>, frames: Keyframe[]];
// Made once and only started again: a shot costs no new element and no layout.
// `once`: not again while it still runs.
function useRun({ id, seconds, late = 0, off = false }: Run, parts: () => Part[], once = false): void {
  const made = useRef<Animation[]>([]);
  const make = useRef(parts);
  const seen = useRef(id);
  useLayoutEffect(() => {
    made.current = make.current().flatMap(([ref, frames]) => {
      const a = ref.current?.animate?.(frames, { duration: Math.max(1, seconds * 1000) });
      a?.cancel();
      return a ? [a] : [];
    });
    return () => made.current.forEach((a) => a.cancel());
  }, [seconds]);
  useLayoutEffect(() => {
    if (id === seen.current || !id) return;
    seen.current = id;
    if (once && made.current[0]?.playState === 'running') return;
    for (const a of made.current) {
      a.cancel();
      a.currentTime = Math.max(0, late);
      a.play();
    }
    // `late` belongs to the shot, not to a later render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useLayoutEffect(() => {
    if (off) made.current.forEach((a) => a.cancel());
  }, [off]);
}
const there: Keyframe[] = [{ opacity: 1 }, { opacity: 1 }];

// The ring is two halves that turn into view one after the other.
const Reload = memo(function Reload({ rail }: { rail: Run }) {
  const ring = useRef<HTMLElement>(null);
  const right = useRef<HTMLElement>(null);
  const left = useRef<HTMLElement>(null);
  useRun(rail, () => [
    [ring, there],
    [right, [{ transform: 'rotate(-135deg)' }, { transform: 'rotate(45deg)', offset: 0.5 }, { transform: 'rotate(45deg)' }]],
    [left, [{ transform: 'rotate(45deg)' }, { transform: 'rotate(45deg)', offset: 0.5 }, { transform: 'rotate(225deg)' }]],
  ]);
  return <i ref={ring} className='o-ring'><i><i ref={right} /></i><i><i ref={left} /></i></i>;
});
const Dash = memo(function Dash({ dash }: { dash: Run }) {
  const bar = useRef<HTMLElement>(null);
  const fill = useRef<HTMLElement>(null);
  useRun(dash, () => [[bar, there], [fill, [{ transform: 'scaleX(0)' }, { transform: 'none' }]]]);
  return <i ref={bar} className='o-dash'><i ref={fill} /></i>;
});
const HIT: Run = { id: 0, seconds: 0.34 };
const MARK: HitLook = { shape: PLAY.hitMark, color: PLAY.hitColor };
// Drawn round the crosshair, outside the reload ring; the four dots are strokes without length.
const MARKS = {
  cross: 'M21 21l10 10M59 21L49 31M21 59l10-10M59 59L49 49',
  ring: 'M40 9a31 31 0 1 1 0 62a31 31 0 1 1 0-62',
  dots: 'M24 24h.01M56 24h.01M24 56h.01M56 56h.01',
} as const;
export const HitMark = memo(function HitMark({ shape, color, ref }: HitLook & { ref?: Ref<SVGSVGElement> }) {
  if (shape === 'off') return null;
  const d = MARKS[shape];
  const fat = shape === 'dots' ? 5 : 0;
  return <svg ref={ref} className='o-hit' viewBox='0 0 80 80' strokeLinecap={fat ? 'round' : undefined} aria-hidden='true'><path d={d} stroke='#0c0c0e' strokeWidth={9 + fat} /><path d={d} stroke={color} strokeWidth={5 + fat} /></svg>;
});
const Hit = memo(function Hit({ n, calm, look }: { n: number; calm: boolean; look: HitLook }) {
  const mark = useRef<SVGSVGElement>(null);
  useRun({ ...HIT, id: n }, () => [[mark as unknown as RefObject<HTMLElement>, calm
    ? [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }]
    : [{ transform: 'scale(1.5)', opacity: 1 }, { transform: 'none', opacity: 1, offset: 0.15 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.6 }, { transform: 'scale(1.2)', opacity: 0 }]]], true); // the server's word comes a moment after our own guess
  return <HitMark ref={mark} {...look} />;
});

// How far the player's own crosshair reaches, so the ring always lies around it.
const reach = (c: CrosshairConfig): number => Math.max(c.style === 'dot' ? c.dotSize : c.gap + c.size + (c.style === 'circle' ? c.thickness : 0), c.dotSize) + (c.outline ? c.outlineThickness : 0);

export const HudAim = memo(function HudAim({ aim, calm = false }: { aim: Aim; calm?: boolean }) {
  return (
    <div className='o-aim' style={{ '--reach': `${Math.ceil(reach(aim.crosshair))}px` } as CSSProperties} aria-hidden='true'>
      <Crosshair cfg={aim.crosshair} />
      <Reload rail={aim.rail} />
      <Dash dash={aim.dash} />
      <svg className={`o-boost ${aim.boost ? 'is-on' : ''}`} viewBox='0 0 80 20'><path d='M9.5 1.5 5 10l4.5 8.5M70.5 1.5 75 10l-4.5 8.5' /><path d='M9.5 1.5 5 10l4.5 8.5M70.5 1.5 75 10l-4.5 8.5' /></svg>
      <Hit key={aim.mark?.shape} n={aim.hit} calm={calm} look={aim.mark ?? MARK} />
    </div>
  );
});

// Hangs from the top edge. Its number is red for the last ten seconds, and in overtime.
export const HudClock = memo(function HudClock({ seconds, overtime }: { seconds: number | null; overtime?: boolean }) {
  if (seconds === null && !overtime) return null;
  return <div className={`o-clock ${overtime || (seconds ?? 99) <= 10 ? 'is-last' : ''}`} role='timer'>{overtime || seconds === null ? 'Overtime' : clock(Math.max(0, seconds))}</div>;
});

// One short line under the clock, where nothing else is happening: "Reconnecting".
export const HudNote = memo(function HudNote({ children }: { children: string }) {
  return <div className='o-note' role='status'>{children}</div>;
});

export function Hud({ state, lines, seconds, overtime, note, aim, badges, mode, onReady }: {
  state: MatchState | null; // null: nobody to compare with (training, watching)
  lines: readonly KillLine[]; // newest first
  seconds: number | null;
  overtime?: boolean;
  note?: string | null;
  aim: Aim | null; // null: you are not playing right now
  badges: BadgePlace; // the "Kill badge" setting
  mode: JuiceMode;
  onReady?: (j: MatchJuice | null) => void;
}) {
  return (
    <div className='o-hud'>
      <i className='o-shade is-left' />
      <i className='o-shade is-right' />
      <HudClock seconds={seconds} overtime={overtime} />
      {note && <HudNote>{note}</HudNote>}
      <KillLines lines={lines} calm={mode === 'calm'} />
      <MatchFeedback state={state} badges={badges} mode={mode} onReady={onReady} />
      {aim && <HudAim aim={aim} calm={mode === 'calm'} />}
    </div>
  );
}
