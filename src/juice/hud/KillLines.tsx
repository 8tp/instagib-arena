// Who shot whom, top right. A new line slides in from the edge and the others
// move down; each is there for 3.6 s. Yours are brighter than the others, and your kills
// have a line around them; a robot head means headshot. Only transform and opacity move, by CSS alone.
import { memo } from 'react';
import { headSvg } from './badge-art';
import { PlayerName } from '../../ui/PlayerName';
import { KillGun } from '../../screens/KillGun';
import { TeamMark } from '../../screens/match/TeamMark';
import './match.css';

export type KillLine = {
  id: number;
  by: string;
  to: string;
  head?: boolean;
  mine?: boolean; // your kill
  dead?: boolean; // your death
  byFont?: string; // the player's own name font (card-parts.ts)
  toFont?: string;
  byBot?: boolean; // run by the server: a small word says so
  toBot?: boolean;
  // Team match: the names wear their team's color, and yours has the mark.
  bySide?: NameSide;
  toSide?: NameSide;
};
export type NameSide = { color: string; ours: boolean }; // any CSS color
const Who = ({ name, font, side, bot }: { name: string; font?: string; side?: NameSide; bot?: boolean }) => (
  <span className='mj-name' style={{ '--side': side?.color } as React.CSSProperties} data-side={side ? '' : undefined}>
    {side?.ours && <TeamMark />}
    <span><PlayerName name={name} font={font} base='kit' weight={800} /></span>
    {bot && <small>Bot</small>}
  </span>
);
const HEAD = { __html: headSvg() };
const Line = memo(function Line({ l, at }: { l: KillLine; at: number }) {
  return (
    <div className='mj-place-line' style={{ '--n': at } as React.CSSProperties}>
      <div className='mj-line' data-kind={l.mine ? 'mine' : l.dead ? 'dead' : ''}>
        <Who name={l.by} font={l.byFont} side={l.bySide} bot={l.byBot} />
        <KillGun className='mj-gun' />
        {l.head && <i className='mj-skull' dangerouslySetInnerHTML={HEAD} />}
        <Who name={l.to} font={l.toFont} side={l.toSide} bot={l.toBot} />
      </div>
    </div>
  );
});

// Newest first; four at most. calm: "Reduce effects", they only fade.
export const KillLines = memo(function KillLines({ lines, calm }: { lines: readonly KillLine[]; calm?: boolean }) {
  return (
    <div className='mj-lines' data-calm={calm ? '1' : undefined}>
      {lines.slice(0, 4).map((l, i) => <Line key={l.id} l={l} at={i} />)}
    </div>
  );
});
