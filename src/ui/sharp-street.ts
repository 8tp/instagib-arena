// The painted street twice as sharp (80 kB), for windows that would stretch the small
// one until it looks soft. It is asked for when the page has loaded and is quiet, so
// Play never waits for it; until it is here, and without it, the small one shows.
import { useEffect, useState } from 'react';

const SMALL = '/ui/street.webp', SHARP = '/ui/street-sharp.webp'; // 1760x800 and 3520x1600, both from ?uilab=bake

// 1920x1080 stretches it 1.35 times, which nobody sees; 1440x810 on a sharp screen 2.03 times.
export function needsSharp(width: number, height: number, ratio: number): boolean {
  if (width / height <= 4 / 5) return false; // upright windows have a picture of their own
  return Math.max(width / 1760, height / 800) * ratio >= 1.5;
}

export function useStreet(still = true): string {
  const [src, setSrc] = useState(SMALL);
  useEffect(() => {
    const saves = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!still || saves || !needsSharp(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1)) return;
    let gone = false;
    let wait = 0;
    const get = () => {
      wait = window.setTimeout(() => {
        const img = new Image();
        img.fetchPriority = 'low';
        img.src = SHARP;
        img.decode().then(() => { if (!gone) setSrc(SHARP); }, () => undefined);
      }, 1500);
    };
    if (document.readyState === 'complete') get();
    else window.addEventListener('load', get, { once: true });
    return () => {
      gone = true;
      window.clearTimeout(wait);
      window.removeEventListener('load', get);
    };
  }, [still]);
  return src;
}
