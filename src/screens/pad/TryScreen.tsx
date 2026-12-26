// The screen in the drawn controller: the street, turned by the right stick, with robots to
// hit. The menu's renderer draws it; where that one is busy with a match, photographs do.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '../../app-types';
import { playUi, previewHit } from '../../game/audio';
import { padNow } from '../../pad/now';
import { tryout } from '../../pad/tryout';
import { playOf } from '../../settings/play';
import { Crosshair } from '../Crosshair';
import { HitMark } from '../match/Hud';
import { useLive } from '../pictures';
import { flatTry } from './flat-try';
import { feel, usePaint } from './paint';

const SHARP = 1.5; // pixels per pixel, at most
const AWAKE = 4000; // ms after the last touch until the robots only walk at half the pictures
// A small screen shows the middle of the big one, or nothing in it could be aimed at.
const closer = (s: Settings): Settings => ({ ...s, fov: s.fov * 0.62, zoomFov: s.zoomFov * 0.62 });
type Painter = { fired(hit: number | null): void; frame(dt: number, live: boolean): void; dispose(): void; set?(s: Settings): void };

// Nothing it draws hangs on how the controller is set: a slider moves without it.
const same = (a: { settings: Settings }, b: { settings: Settings }): boolean => (Object.keys(b.settings) as (keyof Settings)[]).every((k) => k === 'pad' || a.settings[k] === b.settings[k]);
export const TryScreen = memo(function TryScreen({ settings }: { settings: Settings }) {
  const live = useLive();
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<Painter | null>(null);
  const now = useRef(settings);
  const seen = useRef(true);
  const touched = useRef(-Infinity);
  const skip = useRef(0);
  const pace = useRef({ dt: 1 / 60, half: false, up: 0 });
  const [mark, setMark] = useState(0);
  const [small, setSmall] = useState(0.35);
  const game = useMemo(() => tryout((hit) => {
    const { hitSound, killVolume } = playOf(now.current);
    painter.current?.fired(hit);
    playUi('slabPress');
    if (hit === null) return;
    setMark((n) => n + 1);
    if (hitSound !== 'off') previewHit(hitSound);
    previewHit('kill', killVolume);
  }), []);

  useEffect(() => {
    now.current = settings;
    painter.current?.set?.(closer(settings));
  }, [settings]);

  useEffect(() => {
    const out = canvas.current;
    if (!out) return;
    const fit = () => {
      const k = Math.min(SHARP, window.devicePixelRatio || 1);
      [out.width, out.height] = [Math.max(2, Math.round(out.clientWidth * k)), Math.max(2, Math.round(out.clientHeight * k))];
      setSmall(out.clientWidth / Math.max(1, window.innerWidth));
      painter.current?.set?.(closer(now.current));
    };
    fit();
    const size = new ResizeObserver(fit);
    size.observe(out);
    const eye = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; });
    eye.observe(out);
    let gone = false;
    const flat = () => { painter.current = flatTry(out, game, { wide: closer(now.current).fov, near: closer(now.current).zoomFov }); };
    let wait = 0;
    if (live && 'renderer' in live) {
      wait = window.setTimeout(() => {
        import('../stage/view-try').then((m) => { if (!gone) painter.current = new m.TryView(live, out, closer(now.current), () => undefined, game); }).catch(() => { if (!gone) flat(); });
      }, 250);
    } else flat();
    return () => {
      gone = true;
      window.clearTimeout(wait);
      size.disconnect();
      eye.disconnect();
      painter.current?.dispose();
      painter.current = null;
    };
  }, [live, game]);

  usePaint((dt, t) => {
    if (!seen.current) return;
    const { tools } = padNow;
    const moves = feel.there || !!feel.thumb;
    if (feel.thumb || feel.far > 0.2 || (feel.there && Array.from(tools!.now.values).some((v) => v > 0.2))) touched.current = t;
    if (moves) game.step(dt, feel.there && tools ? tools.play : null, feel.thumb && { ...feel.thumb, s: feel.pad });
    skip.current += dt;
    // A computer that can't keep up gets every second picture of the street: the sliders and
    // the dots are what has to be quick.
    const p = pace.current;
    if (painter.current && !p.half && (p.up += dt) > 1) {
      p.dt += (dt - p.dt) * 0.05;
      p.half = p.dt > 1 / 42;
    }
    if (skip.current < (t - touched.current > AWAKE ? 1 / 31 : p.half ? 1.5 * dt : 0)) return;
    painter.current?.frame(Math.min(0.1, skip.current), moves);
    skip.current = 0;
  });

  const { hitMark, hitColor } = playOf(settings);
  return (
    <>
      <canvas ref={canvas} />
      <span className='sc-aim' style={{ scale: String(Math.max(0.55, small)) }}>
        <Crosshair cfg={settings.crosshair} />
        {mark > 0 && <HitMark key={mark} shape={hitMark} color={hitColor} />}
      </span>
    </>
  );
}, same);
