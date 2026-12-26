// What the killcam and the end-of-match replays show on the page: the card is the
// stage. The killcam's is a live camera (game/replay-chase.ts) with the hit over its first
// second and their plate after it; the winner and the play of the game have theirs here, over the whole window, with
// the robot on the canvas in front of it (game/replay-stage.ts).
//
// The layers, bottom to top: the canvas, a picture coming down or going up, the
// canvas while it holds only the robot, the words. So nothing here may wrap them all
// in a stacking context.
//
// Every overlay takes data and nothing else. The whole look, motion included, is in
// replay-cards.css, driven by data-beat (enter → hold → leave, or clip while a replay
// runs) and data-calm (reduced effects); nothing here moves from React state.
import './replay-cards.css';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { botShortName } from '../game/bot-name';
import { cardPicture } from '../game/card-look';
import type { PartingKind } from '../game/parting';
import type { CardPayload, KillcamState, PomState, ReplayBeat, ReplayStar } from '../game/types';
import { Head } from '../kit/bits';
import { Cap } from '../kit/fields';
import { IntroName } from './IntroName';
import { KillScreen } from './kill-screen';
import { slabColor } from '../screens/look';
import { SIDES } from '../screens/match/match-data';
import { PlaceBadge } from '../screens/match/PlaceBadge';
import { CardArt, Drawn, Numbers, Pins, Plate } from './player-plate';
import { PlayerName } from './PlayerName';

// ── Killcam ──────────────────────────────────────────────────────────────────

const ENTER_MS = 1300;

// The moment itself: whoever looked away for it still knows, and by whom, until the plate is there.
export function Hurt({ by, font, color, screen, calm, low, bent }: { by: string; font?: string; color: string; screen: PartingKind; calm: boolean; low?: boolean; bent?: boolean }) {
  const name = botShortName(by) ?? by;
  return (
    <>
      <KillScreen kind={screen} color={color} calm={calm} low={low} bent={bent} />
      <div className='rc-by' role='status' style={{ '--c': slabColor(color) } as CSSProperties}>
        <small>Killed by</small>
        <b data-long={name.length > 9 || undefined}><PlayerName name={name} font={font} /></b>
      </div>
    </>
  );
}

export function KillcamInfo({ cam, remaining, total, leaving, calm, hint }: { cam: KillcamState; remaining: number; total: number; leaving: boolean; calm: boolean; hint?: ReactNode }) {
  const [come, setCome] = useState<ReplayBeat>('enter');
  const beat = leaving ? 'leave' : come;
  const { card, color } = cam.killer;
  useEffect(() => {
    const hold = window.setTimeout(() => setCome('hold'), ENTER_MS);
    return () => window.clearTimeout(hold);
  }, [cam.killerId]);
  return (
    <div className='k rc-over rc-killcam' data-beat={beat} data-calm={calm || undefined}>
      <Hurt by={card.name} font={card.font} color={color} screen={cam.screen} calm={calm} low={cam.low} bent={!cam.low} />
      <div className='rc-foot'>
        <Pins card={card} />
        <div className='rc-line'>
          <Plate star={cam.killer}>
            {cardPicture(card.style) && <div className='rc-strip'><CardArt card={card} color={color} around='card' /></div>}
            <Numbers card={card} />
            {/* (It can't be skipped, so it doesn't say so: only the time left.) */}
            <Left total={total} left={remaining} />
          </Plate>
          {hint}
        </div>
      </div>
    </div>
  );
}

// The time left: a line along the bottom of the panel it is in.
function Left({ total, left }: { total: number; left: number }) {
  const [first] = useState(left); // (the animation counts on from here by itself)
  return <i className='rc-left k-run' style={{ animationDuration: `${total}s`, animationDelay: `${first - total}s` }} aria-hidden />;
}

// ── The end of the match ─────────────────────────────────────────────────────

type Picture = { id: number; star: ReplayStar; kind: 'winner' | 'intro'; team: PomState['team'] };
const isPicture = (p: PomState) => p.star !== null && !p.opening && (p.phase === 'winner' || p.phase === 'intro');
const GONE_MS = 450; // it has lifted, or the next one lies over it

// The full-screen pictures: the one that is up, and the one before it on its way out.
function Pictures({ pom, calm, onDown }: { pom: PomState; calm: boolean; onDown: (id: number) => void }) {
  const [list, setList] = useState<Picture[]>([]);
  const now = isPicture(pom) ? pom.id : null;
  if (now !== null && !list.some((p) => p.id === now)) {
    setList([...list.slice(-1), { id: now, star: pom.star!, kind: pom.phase as Picture['kind'], team: pom.phase === 'winner' ? pom.team : null }]);
  }
  const old = list.some((p) => p.id !== now);
  useEffect(() => {
    if (!old) return;
    const t = window.setTimeout(() => setList((l) => l.filter((p) => p.id === now)), GONE_MS);
    return () => window.clearTimeout(t);
  }, [old, now]);
  return list.map((p) => (
    <div key={p.id} className='k rc-pic' data-kind={p.kind} data-state={p.id === now ? pom.beat : now === null ? 'lift' : 'under'} data-calm={calm || undefined}
      onAnimationEnd={(e) => { if (e.target === e.currentTarget) onDown(p.id); }}>
      <div className='rc-pic-in'>
        {p.team ? <div className='pl-art rc-side' data-side={SIDES[p.team.side]} /> : <CardArt card={p.star.card} color={p.star.color} around='window' />}
        <div className='rc-dark' />
      </div>
      <div className='rc-words' data-team={p.team ? '' : undefined}>
        {p.kind === 'intro' ? <Words lines={['Play of', 'the game']} /> : p.team ? <Words lines={[SIDES[p.team.side], 'wins']} /> : <Words lines={['Winner']} />}
        {p.kind === 'winner' && (p.team ? <div className='rc-score'>{Math.max(...p.team.scores)} – {Math.min(...p.team.scores)}</div> : <PlaceBadge place={1} />)}
      </div>
    </div>
  ));
}

// The title of the play as the menu shows it (screens/PlainFilm.tsx).
export function TitlePicture({ card, color, state }: { card: CardPayload; color: string; state: 'hold' | 'lift' }) {
  return (
    <div className='k rc-pic' data-kind='intro' data-state={state}>
      <div className='rc-pic-in'><CardArt card={card} color={color} around='window' /><div className='rc-dark' /></div>
      <div className='rc-words'><Words lines={['Play of', 'the game']} /></div>
    </div>
  );
}

function Words({ lines }: { lines: string[] }) {
  return (
    <h2 data-lines={lines.length}>
      {lines.map((l, i) => <span key={l} style={{ '--i': i } as CSSProperties}>{l} </span>)}
    </h2>
  );
}

// The ones about to be hit, in order; a hit one is struck out.
function Heads({ pom }: { pom: PomState }) {
  return (
    <div className='rc-heads' aria-hidden>
      {pom.targets.map((t, i) => (
        <span key={i} data-hit={i < pom.hitId || undefined} style={{ '--i': i } as CSSProperties}>
          {t.head ? <Drawn of={t.head} /> : <Head color='#6d5a80' />}
          <svg viewBox='0 0 40 40'>
            <path d='M7 7l26 26M33 7L7 33' stroke='#241630' strokeWidth='11' />
            <path d='M8 8l24 24M32 8L8 32' stroke='#ff4d2e' strokeWidth='6' />
          </svg>
        </span>
      ))}
    </div>
  );
}

function HitMark({ headshot }: { headshot: boolean }) {
  return (
    <svg className='rc-hit' data-head={headshot || undefined} viewBox='0 0 42 42' aria-hidden>
      <path d='M8 8l7 7M34 8l-7 7M8 34l7-7M34 34l-7-7' />
    </svg>
  );
}

// ── THE KILL BADGE ── The only place in the replays that knows what one looks like:
// put the match's own badges in here and nothing else changes. It is mounted anew for
// every hit of the play (CinematicOverlay) and gone after its animation. `chain` =
// kills in one go so far: 2 to 5 have a drawing; a headshot alone is a smaller badge
// without a word. Its place and its motion: .rc-badge in replay-cards.css.
const BADGES = ['double', 'triple', 'quad', 'penta'];
const NAMES = ['Double kill', 'Triple kill', 'Quad kill', 'Penta kill', 'Overload', 'Meltdown', 'Blackout', 'Extinction'];
function KillBadge({ chain, headshot }: { chain: number; headshot: boolean }) {
  if (chain < 2 && !headshot) return null;
  const n = chain - 2;
  return (
    <div className='rc-badge' data-small={n < 0 || undefined}>
      <img src={`/ui/badges/${n < 0 ? 'head' : BADGES[Math.min(n, BADGES.length - 1)]}.svg`} alt='' draggable={false} />
      {n >= 0 && <span>{NAMES[Math.min(n, NAMES.length - 1)]}</span>}
    </div>
  );
}

export function CinematicOverlay({ pom, calm, crosshair, onPictureDown }: { pom: PomState; calm: boolean; crosshair: ReactNode; onPictureDown: (id: number) => void }) {
  const { star, phase } = pom;
  const clip = phase === 'finale' || phase === 'potg' || phase === 'outro';
  // The plate stays where it is from the title to the last frame of the play.
  const group = phase === 'finale' || phase === 'winner' ? phase : 'play';
  const kills = group === 'play' ? undefined : <b>{star?.kills}</b>;
  // (No line of ours = the title they wear. Never "Champion": that is one of those titles.)
  const sub = phase === 'finale' ? 'Final kill' : phase === 'winner' ? (pom.team ? `Best of ${SIDES[pom.team.side]}` : undefined) : clip ? 'Play of the game' : undefined;
  return (
    <>
      <Pictures pom={pom} calm={calm} onDown={onPictureDown} />
      {star && pom.opening?.named && <div className='k rc-over'><IntroName name={star.name} side={pom.opening.side} /></div>}
      {star && !pom.opening && (
        <div className={`k rc-over rc-${group}`} data-beat={pom.beat} data-calm={calm || undefined}>
          {clip && <div className='rc-shade' />}
          {clip && !pom.outside && phase !== 'outro' && crosshair}
          {clip && pom.hitId > 0 && !pom.outside && <HitMark key={`x${pom.hitId}`} headshot={pom.hitHeadshot} />}
          {phase !== 'finale' && clip && pom.hitId > 0 && <KillBadge key={`b${pom.hitId}`} chain={pom.hitChain} headshot={pom.hitHeadshot} />}
          <div className='rc-foot' key={group}>
            {clip && <Heads pom={pom} />}
            <div className='rc-line'>
              <Plate star={star} left={kills} sub={sub} />
              <span className='rc-skip'>
                Skip <Cap>Space</Cap>
                <Left key={pom.id} total={pom.total} left={pom.remaining} />
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
