// Ranked: your rating and what the next rank needs, Find match, duels going on
// now, and the ladder. Your robot stands on Find match (.p-on-go).
import { RANKED_TIERS, rankedTier } from '../game/constants';
import { PLACEMENT_GAMES as PLACEMENT, type RankedSeason } from '../game/ranked';
import { Bar, Page, Seconds, Slab, Sym } from '../kit';
import { Ladder, Nothing } from './Ladder';
import { rankedHeads, rankedRow, type BoardPlayer } from './Leaderboard';
import { ordinal } from './match/match-data';

export type RankedDuel = { id: string; map: string; players: readonly { name: string; kills: number }[] };
export type RankedMe = { rating: number; place: number | null; wins: number; losses: number; streak: number; placement?: number }; // placement: matches played of the first ones, before there is a rating to show

const FEW = 4; // rows; with fewer the ranks to climb fill the page
const nf = new Intl.NumberFormat('en');

function Rating({ me }: { me: RankedMe }) {
  const tier = rankedTier(me.rating);
  const next = [...RANKED_TIERS].reverse().find((t) => t.min > me.rating);
  const streak = Math.abs(me.streak);
  const placing = me.placement !== undefined;
  return (
    <section className='p-rating k-x' aria-label='You'>
      {placing ? (
        <>
          <h2 className='k-big'><Sym name='ranked' />Placement</h2>
          <p><b className='k-big'>{me.placement} of {PLACEMENT}</b></p>
          <Bar at={(me.placement ?? 0) / PLACEMENT} label='Placement' />
        </>
      ) : (
        <>
          <h2 className='k-big'><span style={{ color: tier.color }}><Sym name='ranked' /></span>{tier.name}</h2>
          <p><b className='k-big'>{nf.format(me.rating)}</b>{next && <span>{next.name} {nf.format(next.min)}</span>}</p>
          <Bar at={next ? (me.rating - tier.min) / (next.min - tier.min) : 1} label={next ? `To ${next.name}` : tier.name} />
        </>
      )}
      <p>
        {!placing && me.place !== null && <span>{me.place}{ordinal(me.place)}</span>}
        <span>{me.wins} {me.wins === 1 ? 'win' : 'wins'}</span>
        <span>{me.losses} {me.losses === 1 ? 'loss' : 'losses'}</span>
        {streak > 1 && <span>{streak} {me.streak > 0 ? 'wins' : 'losses'} in a row</span>}
      </p>
    </section>
  );
}

// Nobody on the ladder yet: the ranks there are to climb.
function Ranks({ at }: { at?: string }) {
  return (
    <ol className='r-ranks' aria-label='Ranks'>
      {RANKED_TIERS.map((t) => (
        <li key={t.name} className={`r-row ${t.name === at ? 'is-me' : ''}`} aria-current={t.name === at || undefined}>
          <span style={{ color: t.color }}><Sym name='ranked' /></span>
          <b className='k-big'>{t.name}</b>
          <span className='r-first'>{t.min > 0 && nf.format(t.min)}</span>
        </li>
      ))}
    </ol>
  );
}

const matches = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;

function Season({ s }: { s: RankedSeason }) {
  return (
    <p className='p-season k-x'>
      <span>{s.name} title{s.games < s.titleAt ? <>: <b>{s.games}</b> of {matches(s.titleAt)}</> : ' earned'}</span>
      {s.last && <span>{s.last.name}: {s.last.tier}</span>}
    </p>
  );
}

export function Ranked({ me, queue, wait = 0, alone, season, duels, ladder, mine, onFind, onCancel, onMeanwhile, onWatch, onBack, onRetry }: {
  me: RankedMe | null; // null: not known yet
  queue: { since: number } | null; // looking for someone
  wait?: number; // seconds until they can look again: not ready twice in a row
  alone?: boolean; // nobody else is looking
  season?: RankedSeason | null;
  duels: readonly RankedDuel[];
  ladder: readonly BoardPlayer[] | 'loading' | 'away'; mine?: BoardPlayer | null;
  onMeanwhile?: () => void; // a normal match, while the search goes on
  onFind: () => void; onCancel: () => void; onWatch: (id: string) => void; onBack: () => void; onRetry: () => void;
}) {
  const few = typeof ladder !== 'string' && ladder.length < FEW;
  return (
    <Page title='Ranked' onBack={onBack} className='p-page p-ranked'>
      {me && <Rating me={me} />}
      <i className='p-on-go' />
      {queue ? (
        <Slab className='p-go is-looking' sound='back' onClick={onCancel} aria-label='Cancel'>
          <span className='p-word'>Cancel</span>
          <span className='p-wait'><b className='k-big'><Seconds since={queue.since} /></b></span>
        </Slab>
      ) : <Slab tone='yellow' className='p-go' sound='go' anchor='play' disabled={wait > 0} onClick={onFind}><span className='p-word'>Find match</span>{wait > 0 && <span className='p-wait'><b className='k-big' role='timer'>{wait}</b></span>}</Slab>}
      <div className='p-main'>
        {queue && alone && (
          <div className='p-alone k-x' role='status'>
            <span>Nobody else is looking right now</span>
            {onMeanwhile && <Slab tone='paper' sym='play' sound='go' onClick={onMeanwhile}>Play meanwhile</Slab>}
          </div>
        )}
        {season && <Season s={season} />}
        {duels.length > 0 && (
          <ul className='p-duels' aria-label='Live'>
            {duels.slice(0, 3).map((d) => (
              <li key={d.id}>
                <Slab small sym='eye' count={d.map} aria-label={`Watch ${d.players.map((p) => p.name).join(' and ')} on ${d.map}`} onClick={() => onWatch(d.id)}>
                  {d.players.map((p, i) => <span key={p.name}>{i === 1 && <i>–</i>}{i === 0 ? <>{p.name} <b>{p.kills}</b></> : <><b>{p.kills}</b> {p.name}</>}</span>)}
                </Slab>
              </li>
            ))}
          </ul>
        )}
        <div className={`p-under ${few ? 'is-few' : ''}`}>
          {typeof ladder === 'string' ? <Nothing state={ladder} onRetry={onRetry} />
            : ladder.length > 0 && <Ladder label='Ranked' heads={rankedHeads} rows={ladder.map(rankedRow)} mine={mine && rankedRow(mine)} />}
          {few && (
            <>
              {(!me || me.placement !== undefined) && <p className='p-line k-x'>Your rank after {PLACEMENT} matches</p>}
              <Ranks at={me && me.placement === undefined ? rankedTier(me.rating).name : undefined} />
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
