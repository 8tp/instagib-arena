// A stand-in for the real player card: picture,
// robot, and the foot in the player's color. 34em wide, like the real one.
import { usePicture } from '../pictures';
import { nameFace } from './name-face';
import { YOU } from './sample';
import art from './match/card-you.webp';

export function LabCard() {
  const robot = usePicture({ kind: 'robot', look: { ...YOU, items: { ...YOU.items, back: undefined } }, taunt: 'emote.flex', at: 0.9, turn: -0.2 });
  return (
    <div style={{ position: 'relative', height: '19.6em', borderRadius: '.5em', overflow: 'hidden', background: `var(--k-you) url(${art}) 50% 0 / 100% 14.8em no-repeat`, boxShadow: '0 .5em 1.4em rgba(36,22,48,.4)' }}>
      {robot && <img src={robot.src} alt='' style={{ position: 'absolute', right: '3em', bottom: '3.4em', height: '15.4em' }} />}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '4.8em', display: 'flex', alignItems: 'center', gap: '1em', padding: '0 1.4em', background: 'var(--k-you)', color: 'var(--k-ink)' }}>
        <b className='k-big' style={{ fontSize: '2.6em', padding: '.12em .35em', borderRadius: '.12em', background: 'var(--k-ink)', color: 'var(--k-cream)' }}>12</b>
        <span style={{ ...nameFace('round'), fontSize: '2.5em', lineHeight: 1 }}>biscuit</span>
      </div>
    </div>
  );
}
