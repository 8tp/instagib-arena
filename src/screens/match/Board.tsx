// The board: everybody in the match, live. Tab shows it alone; the pause menu
// has the same one beside its buttons.
import { memo, useRef, type CSSProperties } from 'react';
import { bigWord, Slab, Sym } from '../../kit';
import { useFit } from '../fit';
import { clock, inOrder, placeOf, SIDES, type MatchNow, type MatchPlayer, type Side } from './match-data';
import { MODES } from './modes';
import { PlaceBadge } from './PlaceBadge';
import { PlayerHead } from './Standing';

const bars = (ping: number) => (ping <= 40 ? 4 : ping <= 80 ? 3 : ping <= 130 ? 2 : 1);

function Ping({ p }: { p: MatchPlayer }) {
  if (p.bot) return <>–</>;
  if (p.ping === undefined || p.ping === null) return null;
  const on = bars(p.ping);
  return (
    <>
      <span className='b-ping' aria-hidden='true'>{[1, 2, 3, 4].map((i) => <i key={i} className={i <= on ? 'on' : ''} />)}</span>
      {Math.round(p.ping)}
    </>
  );
}

type OnReport = (p: MatchPlayer) => void; // the same function every time
type RowProps = { p: MatchPlayer; place?: number; full: boolean; ping?: boolean; onReport?: OnReport };
const same = (a: RowProps, b: RowProps) =>
  a.place === b.place && a.full === b.full && a.ping === b.ping && a.onReport === b.onReport
  && (Object.keys({ ...a.p, ...b.p }) as (keyof MatchPlayer)[]).every((k) => a.p[k] === b.p[k]);

const Row = memo(function Row({ p, place, full, ping, onReport }: RowProps) {
  return (
    <div role='row' className={`b-row ${p.me ? 'is-me' : ''}`} data-player={p.id}>
      {place !== undefined && <span role='cell' className='b-place k-big'>{place === 0 ? null : place <= 3 ? <PlaceBadge place={place} small /> : place}</span>}
      <span role='rowheader' className='b-who'>
        <span className='b-card' aria-hidden='true'>{p.card}</span>
        <PlayerHead p={p} />
        <span className='m-name k-x' data-fit=''>{p.label ?? p.name}</span>
        {p.bot && <small className='k-x'>Bot</small>}
        {onReport && !p.me && !p.bot && <Slab small sym='flag' className='b-report' title='Report' aria-label={`Report ${p.name}`} onClick={() => onReport(p)}>Report</Slab>}
      </span>
      <span role='cell' className='b-kills k-big'>{p.kills}</span>
      <span role='cell'>{p.deaths}</span>
      <span role='cell'>{p.accuracy === undefined || p.accuracy === null ? '–' : `${Math.round(p.accuracy)}%`}</span>
      {full && (
        <>
          <span role='cell' className='b-more'>{p.streak ?? '–'}</span>
          {ping && <span role='cell' className='b-small b-more'><Ping p={p} /></span>}
        </>
      )}
    </div>
  );
}, same);

function Heads({ hill, full, ping, title }: { hill: boolean; full: boolean; ping?: boolean; title?: boolean }) {
  return (
    <div role='row' className='b-heads'>
      {title && <span role='columnheader' aria-label='Place' />}
      <span role='columnheader' aria-label='Player' />
      <span role='columnheader'>{hill ? 'Points' : 'Kills'}</span>
      <span role='columnheader'>Deaths</span>
      <span role='columnheader'>Accuracy</span>
      {full && (
        <>
          <span role='columnheader' className='b-more'>Best streak</span>
          {ping && <span role='columnheader' className='b-more'>Ping</span>}
        </>
      )}
    </div>
  );
}

const rowsFor = (n: number) => ({ '--n': n }) as CSSProperties;

export function Board({ match, onReport }: { match: MatchNow; onReport?: OnReport }) {
  const { map, mode, goal, secondsLeft, overtime, players, sides, showPing } = match;
  const [sym, name] = MODES[mode];
  const mine: Side = players.find((p) => p.me)?.side ?? 0;
  const order = inOrder(players);
  const teams = sides ? ([mine, mine === 0 ? 1 : 0] as const).map((s) => ({ s, who: order.filter((p) => (p.side ?? mine) === s) })) : null;
  const most = teams ? Math.max(...teams.map((t) => t.who.length)) : players.length;
  const alone = players.length < 2 || players.every((p) => !p.kills); // training, or nobody has a kill yet: no places
  const box = useRef<HTMLElement>(null);
  useFit(box, `${showPing}${teams ? 't' : ''}${order.map((p) => p.name).join('\n')}`);
  return (
    <section ref={box} className={`b-board ${teams ? 'is-teams' : ''} ${most > 8 ? 'is-many' : ''} ${showPing ? '' : 'no-ping'}`} style={rowsFor(most)} aria-label='Scores'>
      <header>
        {map.picture && <img src={map.picture} alt='' draggable={false} />}
        <div>
          <h2 className={`k-big ${bigWord(map.name)}`}>{map.name}</h2>
          <p><Sym name={sym} />{name}{goal !== null && `, first to ${goal}`}</p>
        </div>
        {(overtime || secondsLeft !== null) && <span className='b-clock k-big' role='timer'>{overtime || secondsLeft === null ? 'Overtime' : clock(secondsLeft)}</span>}
      </header>
      {teams && sides ? (
        <div className='b-teams'>
          {teams.map(({ s, who }) => (
            <div key={s} role='table' aria-label={SIDES[s]}>
              <h3 className={`is-${SIDES[s]}`}>{SIDES[s]}<b className='k-big'>{sides[s]}</b></h3>
              <Heads hill={mode === 'hill'} full={false} />
              {who.map((p) => <Row key={p.id} p={p} full={false} onReport={onReport} />)}
            </div>
          ))}
        </div>
      ) : (
        <div role='table' aria-label={name}>
          <Heads hill={mode === 'hill'} full title ping={showPing} />
          {order.map((p) => <Row key={p.id} p={p} place={alone ? 0 : placeOf(p, players)} full ping={showPing} onReport={onReport} />)}
        </div>
      )}
    </section>
  );
}
