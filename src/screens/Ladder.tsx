// A list of players with their place and numbers: the leaderboard, ranked, the
// weekly challenge. The number the list is sorted by is the big one.
import { memo, useRef, type CSSProperties, type ReactNode } from 'react';
import { Slab } from '../kit';
import { useFit } from './fit';
import type { RobotLook } from './look';
import { PlaceBadge } from './match/PlaceBadge';
import { usePicture } from './pictures';
import './player.css';
import './side.css';

export type LadderRow = {
  id: string;
  place: number; // 0: none
  name: string;
  label?: ReactNode; // the name in its own font and color, with its badges
  look?: RobotLook | null; // no look, no head
  me?: boolean;
  cells: readonly ReactNode[];
  note?: string; // beside the name
  act?: ReactNode;
  mark?: boolean; // nobody: a line between the players, as a medal's limit. Only `label` and `cells`
};
export type LadderHead = {
  label: string;
  wide: number; // of 1440
  small?: number; // px on a phone; 0: not there
  on?: boolean; // the list is sorted by it
  onPick?: () => void; // can be sorted by it: on a phone only the number it is sorted by is there
};
const more = (h: LadderHead) => (h.small === 0 || (h.onPick && !h.on) ? 'r-more' : '');

export function HeadPicture({ look }: { look: RobotLook }) {
  const pic = usePicture({ kind: 'head', look });
  return <span className='m-head' aria-hidden='true'>{pic && <img src={pic.src} alt='' draggable={false} style={{ height: `${pic.h * 100}%` }} />}</span>;
}

const Row = memo(function Row({ row, heads, heads3d, className = '' }: { row: LadderRow; heads: readonly LadderHead[]; heads3d: boolean; className?: string }) {
  if (row.mark) {
    return (
      <div role='row' className='w-mark'>
        <span role='rowheader' className='r-who'>{row.label}</span>
        {heads.map((h, i) => <span key={h.label} role='cell' className={more(h)}>{row.cells[i]}</span>)}
      </div>
    );
  }
  return (
    <div role='row' className={`r-row ${row.me ? 'is-me' : ''} ${className}`}>
      <span role='cell' className='r-place k-big'>{row.place > 3 ? row.place : row.place > 0 ? <PlaceBadge place={row.place} small /> : '–'}</span>
      <span role='rowheader' className='r-who'>
        {heads3d && (row.look ? <HeadPicture look={row.look} /> : <span className='m-head' />)}
        <span className='m-name' data-fit=''>{row.label ?? row.name}</span>
        {row.note && <small>{row.note}</small>}
      </span>
      {heads.map((h, i) => <span key={h.label} role='cell' className={`${h.on || (i === 0 && !heads.some((x) => x.on)) ? 'r-first' : ''} ${more(h)}`}>{row.cells[i]}</span>)}
      {row.act && <span role='cell' className='r-act'>{row.act}</span>}
    </div>
  );
});

export function Ladder({ rows, mine, heads, label, act, empty }: {
  rows: readonly LadderRow[];
  mine?: LadderRow | null; // your row, when you are further down than the list goes
  heads: readonly LadderHead[];
  label: string;
  act?: number; // width of the button at the end, of 1440
  empty?: ReactNode; // instead of the rows; what it can be sorted by stays
}) {
  const box = useRef<HTMLDivElement>(null);
  useFit(box, `${heads.length}${rows.map((r) => r.name).join('\n')}`);
  const cols = (small: boolean) => [
    ...heads.filter((h) => !small || !more(h)).map((h) => (small ? `${h.small ?? 60}px` : `calc(${h.wide} * var(--u))`)),
    ...(act ? [small ? '56px' : `calc(${act} * var(--u))`] : []),
  ].join(' ');
  const heads3d = !!mine?.look || rows.some((r) => r.look);
  return (
    <div ref={box} className='r-table' role='table' aria-label={label} style={{ '--cols': cols(false), '--cols-s': cols(true) } as CSSProperties}>
      <div role='row' className='r-heads k-x'>
        <span role='columnheader' aria-label='Place' />
        <span role='columnheader' aria-label='Player' />
        {heads.map((h) => (
          <span key={h.label} role='columnheader' className={h.small === 0 ? 'r-more' : ''} aria-sort={h.on ? 'descending' : undefined}>
            {h.onPick ? <Slab small tone={h.on ? 'paper' : 'plum'} sound={h.on ? 'none' : 'tab'} aria-pressed={h.on} onClick={() => !h.on && h.onPick?.()}>{h.label}</Slab> : h.label}
          </span>
        ))}
        {act ? <span /> : null}
      </div>
      {empty || (
        <div className='r-scroll p-scroll' role='rowgroup' tabIndex={-1}>
          {rows.map((r) => <Row key={r.id} row={r} heads={heads} heads3d={heads3d} />)}
        </div>
      )}
      {mine && <div role='rowgroup' className='r-mine'><Row row={{ ...mine, me: true }} heads={heads} heads3d={heads3d} /></div>}
    </div>
  );
}

// Instead of rows: still on its way, no server, or nothing yet.
export function Nothing({ state, word, onRetry, children }: { state: 'loading' | 'away' | 'none'; word?: string; onRetry?: () => void; children?: ReactNode }) {
  if (state === 'loading') return <div className='p-none k-x' role='status' aria-label='Loading'><span className='k-busy p-busy' aria-hidden='true'><i /><i /><i /></span></div>;
  return (
    <div className='p-none k-x' role='status'>
      {state === 'away' ? 'No connection' : word}
      {state === 'away' && onRetry && <Slab sym='redo' onClick={onRetry}>Try again</Slab>}
      {children}
    </div>
  );
}
