// The live picture on the settings page: the match behind the page, whole and small, or,
// from the menu, a street drawn with the settings as they are (stage/view.ts). It follows
// every change at once; without 3D a shipped picture stays there.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Settings } from '../app-types';
import { Crosshair } from './Crosshair';
import { useLive } from './pictures';
import type { Act, View } from './stage/view';

const STREET = '/ui/aim.webp';
const SHARP = 1.5; // pixels per pixel, at most
const EVERY = 30; // ms between two pictures of the match

// What has to happen in the picture for a change to be seen.
const ACTS: readonly (readonly [Act, readonly (keyof Settings)[]])[] = [
  ['zoom', ['zoomFov']],
  ['walk', ['viewmodelMotion']],
  ['shot', ['beamWidth', 'beamGlow', 'beamTime', 'push']],
  ['other', ['otherShots']],
  ['kill', ['killFx']],
];

// A group that stays at the top (.is-stuck) while rows scroll by: they fade out under its edge.
export function useUnder(inside: RefObject<Element | null>): void {
  useEffect(() => {
    const group = inside.current?.closest<HTMLElement>('.is-stuck');
    const list = group?.closest<HTMLElement>('.s-body');
    if (!group || !list) return;
    const fade = () => {
      const edge = group.getBoundingClientRect().bottom;
      for (let el = group.nextElementSibling as HTMLElement | null; el; el = el.nextElementSibling as HTMLElement | null) {
        const under = edge + 8 - el.getBoundingClientRect().top;
        if (under > 0) el.style.setProperty('--s-under', `${under.toFixed(1)}px`);
        else el.style.removeProperty('--s-under');
      }
    };
    list.addEventListener('scroll', fade, { passive: true });
    return () => list.removeEventListener('scroll', fade);
  }, [inside]);
}

export function LiveWindow({ settings }: { settings: Settings }) {
  const live = useLive();
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  const now = useRef(settings);
  const [up, setUp] = useState(false);
  const [small, setSmall] = useState(0.35); // the window against a whole screen

  useEffect(() => {
    const out = canvas.current;
    if (!out) return;
    const fit = () => {
      const k = Math.min(SHARP, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(out.clientWidth * k), Math.round(out.clientHeight * k)];
      setSmall(out.clientWidth / Math.max(1, window.innerWidth));
      if (out.width === w && out.height === h) return;
      [out.width, out.height] = [w, h];
      view.current?.set(now.current);
    };
    fit();
    const see = new ResizeObserver(fit);
    see.observe(out);
    let gone = false;
    let wait = 0;
    if (live && 'watch' in live) {
      const x = out.getContext('2d');
      let last = 0;
      live.watch((page) => {
        const t = performance.now();
        if (!x || t - last < EVERY) return;
        last = t;
        // The middle of a screen that has another shape.
        const k = Math.min(page.width / out.width, page.height / out.height);
        const [w, h] = [out.width * k, out.height * k];
        x.drawImage(page, (page.width - w) / 2, (page.height - h) / 2, w, h, 0, 0, out.width, out.height);
        setUp(true);
      });
    } else if (live) {
      // After the page itself has come in.
      wait = window.setTimeout(() => {
        import('./stage/view').then((m) => {
          if (!gone) view.current = new m.View(live, out, now.current, () => setUp(true));
        }).catch(() => undefined); // the shipped picture stays
      }, 250);
    }
    return () => {
      gone = true;
      window.clearTimeout(wait);
      see.disconnect();
      if (live && 'watch' in live) live.watch(null);
      view.current?.dispose();
      view.current = null;
      setUp(false);
    };
  }, [live]);

  useUnder(canvas);

  useEffect(() => {
    const was = now.current;
    now.current = settings;
    if (was === settings) return;
    view.current?.set(settings);
    for (const [act, keys] of ACTS) if (keys.some((k) => was[k] !== settings[k])) view.current?.play(act);
  }, [settings]);

  return (
    <div className='s-aim s-look'>
      <img src={STREET} alt='' draggable={false} />
      <canvas ref={canvas} className={up ? 'is-up' : ''} />
      <span style={{ scale: String(Math.max(0.5, small)) } as CSSProperties}><Crosshair cfg={settings.crosshair} /></span>
    </div>
  );
}
