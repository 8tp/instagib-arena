// The weekly winners show off for a second: four more pictures of the same
// three, a little earlier and later in their pose, played like a flip book.
// Drawn when the page has nothing else to do, and not at all on slow machines.
import { useEffect, useRef, useState } from 'react';
import type { RobotLook } from '../../screens/look';
import { usePicture } from '../../screens/pictures';
import { level } from '../level';

const BEATS = [0.22, 0.44, -0.22, -0.44];
// Which picture when; 0 is the one that always stands there.
const ORDER = [0, 1, 2, 1, 0, 3, 4, 3, 0, 1, 2, 1, 0];
const FRAME = 85; // ms

export const SHOW_OFF = 'juice-show-off';

export function PodiumShow({ looks }: { looks: readonly (RobotLook | null)[] }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setGo(level() === 'full'), 2500);
    return () => window.clearTimeout(t);
  }, []);
  const spec = (beat: number) => (go ? ({ kind: 'podium', looks, beat } as const) : null);
  const pics = [usePicture(spec(BEATS[0])), usePicture(spec(BEATS[1])), usePicture(spec(BEATS[2])), usePicture(spec(BEATS[3]))];
  const box = useRef<HTMLSpanElement>(null);
  const ready = pics.every(Boolean);

  useEffect(() => {
    const host = box.current?.parentElement;
    const still = host?.querySelector<HTMLElement>('.p-winners');
    if (!ready || !host || !still || !box.current) return;
    const all = [still, ...box.current.querySelectorAll<HTMLElement>('img')];
    let playing: Animation[] = [];
    const show = () => {
      if (level() !== 'full' || playing.some((a) => a.playState === 'running')) return;
      playing = all.map((el, n) =>
        el.animate(ORDER.map((x, i) => ({ opacity: x === n ? 1 : 0, offset: i / ORDER.length, easing: 'step-end' })).concat({ opacity: n ? 0 : 1, offset: 1, easing: 'linear' }), { duration: FRAME * ORDER.length }),
      );
    };
    host.addEventListener(SHOW_OFF, show);
    return () => {
      host.removeEventListener(SHOW_OFF, show);
      playing.forEach((a) => a.cancel());
    };
  }, [ready]);

  return <span ref={box} aria-hidden='true'>{ready && pics.map((p, i) => <img key={i} src={p!.src} alt='' draggable={false} style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 'auto', opacity: 0 }} />)}</span>;
}
