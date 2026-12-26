// How you are doing, top left: your place, your kills on the way to the goal,
// and the one to catch (or, when you lead, the one behind you) on the bar. In a
// team match both scores instead of the place. The HUD, Tab and the pause menu
// show the same one in the same spot.
import type { CSSProperties } from 'react';
import { Head, Sym } from '../../kit';
import { lookColor, slabColor } from '../look';
import { usePicture } from '../pictures';
import { inOrder, placeOf, SIDES, type MatchNow, type MatchPlayer } from './match-data';
import { PlaceBadge } from './PlaceBadge';
import '../player.css';

export function PlayerHead({ p, className }: { p: MatchPlayer; className?: string }) {
  const pic = usePicture({ kind: 'head', look: p.look });
  return (
    <span className={`m-head ${className ?? ''}`} aria-hidden='true'>
      {pic ? <img src={pic.src} alt='' draggable={false} style={{ height: `${pic.h * 100}%` }} /> : <Head color={slabColor(lookColor(p.look))} />}
    </span>
  );
}

const share = (n: number, of: number) => Math.min(1, Math.max(0, n / of));

function Rival({ p, goal }: { p: MatchPlayer; goal: number }) {
  const at = Math.min(0.95, Math.max(0.09, share(p.kills, goal))) * 100;
  return (
    <>
      <span className='m-rival-head' style={{ left: `${at}%` }}><PlayerHead p={p} /></span>
      <span className='m-rival k-x' style={at > 50 ? { right: `${100 - at}%` } : { left: `${at}%` }}><span className='m-name'>{p.label ?? p.name}</span><span>{p.kills}</span></span>
    </>
  );
}

export function Standing({ match }: { match: MatchNow }) {
  const { players, goal, sides, run = 0 } = match;
  const me = players.find((p) => p.me);
  if (!me) return null;

  if (sides) {
    const mine = me.side ?? 0;
    const order = [mine, mine === 0 ? 1 : 0] as const;
    return (
      <div className='m-standing is-teams'>
        {order.map((s) => <span key={s} className={`m-side k-big is-${SIDES[s]}`} role='img' aria-label={`${SIDES[s]} ${sides[s]}`}>{sides[s]}</span>)}
        {goal !== null && (
          <span className={`m-bar is-${SIDES[mine]}`}>
            <b style={{ transform: `scaleX(${share(sides[mine], goal)})` }} />
            <i className={`is-${SIDES[order[1]]}`} style={{ left: `${share(sides[order[1]], goal) * 100}%` }} />
          </span>
        )}
      </div>
    );
  }

  const order = inOrder(players);
  const at = order.indexOf(me);
  const place = placeOf(me, players);
  const rival = place > 1 ? order[at - 1] : order[at + 1];
  return (
    <div className='m-standing'>
      {players.length > 1 && <PlaceBadge place={place} />}
      <div>
        <span className='m-kills k-big' aria-label={`${me.kills}${goal === null ? '' : ` of ${goal}`} kills`}>{me.kills}{goal !== null && <small>/{goal}</small>}</span>
        {goal !== null && (
          <span className='m-bar' style={{ '--at': share(me.kills, goal) } as CSSProperties}>
            <b style={{ transform: `scaleX(${share(me.kills, goal)})` }} />
            {rival && <Rival p={rival} goal={goal} />}
          </span>
        )}
      </div>
      {run >= 3 && <span className='m-run k-big' aria-label={`${run} in a row`}><Sym name='flame' />{run}</span>}
    </div>
  );
}
