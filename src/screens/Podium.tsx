// Three players on the podium, with their name and number over their heads. It
// stands on whatever is under it; the page sets its width with --wide.
import type { RobotLook } from './look';
import { PodiumShow } from '../juice/menu/PodiumShow';
import { usePicture } from './pictures';
import './podium.css';

export type Winner = { name: string; big: string; look: RobotLook | null };

// `alive`: they show off now and then (home).
// `word`: on a step under it.
export function Podium({ top, className = '', alive, word }: { top: readonly Winner[]; className?: string; alive?: boolean; word?: string }) {
  const three = top.slice(0, 3);
  const pic = usePicture(three.length ? { kind: 'podium', looks: three.map((t) => t.look) } : null);
  return (
    <span className={`p-podium ${className}`} aria-hidden='true'>
      <img src='/ui/podium-empty.webp' alt='' draggable={false} />
      {pic && <img className='p-winners' src={pic.src} alt='' draggable={false} />}
      {word && three.length > 0 && <span className='p-front k-x'>{word}</span>}
      {pic && alive && <PodiumShow looks={three.map((t) => t.look)} />}
      {pic && three.map((t, i) => (
        <span key={i} className='p-win k-x' style={{ left: `${(pic.tops?.[i]?.x ?? 0.5) * 100}%`, bottom: `calc(${(pic.tops?.[i]?.y ?? 0.8).toFixed(3)} * var(--wide) + 5 * var(--u))` }}><span>{t.name}</span><b>{t.big}</b></span>
      ))}
    </span>
  );
}
