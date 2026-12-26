// The intros on their own: ?introlab=touchdown&who=ozzy. Plays over and over; with `&hold` it
// stands still and window.__intro.at(seconds) shows any moment (pictures, videos, tests).
import { useEffect, useRef, useState } from 'react';
import '../../../kit';
import { createRenderer } from '../../renderer';
import { Robot } from '../../../screens/stage/robot';
import { IntroStage } from '../stage';
import { INTROS } from '../index';
import { IntroName } from '../../../ui/IntroName';
import { CAST } from './cast';
import type { IntroDef } from '../types';

const q = new URLSearchParams(window.location.search);
const hold = q.has('hold');
let clock = 0;
if (hold) performance.now = () => clock; // coils and capes keep the intro's time

type Api = { at: (t: number) => Promise<void>; sec: number; draws: () => number };

export default function IntroLab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [def, setDef] = useState<IntroDef | null>(null);
  const [t, setT] = useState(-1);
  const who = CAST[q.get('who') ?? 'ozzy'] ?? CAST.ozzy;
  useEffect(() => {
    let live = true;
    let raf = 0;
    let undo = () => {};
    void (async () => {
      const d = await (INTROS[q.get('introlab') ?? ''] ?? INTROS.touchdown)();
      const renderer = createRenderer(canvas.current!, q.has('low'));
      renderer.shadowMap.enabled = true;
      renderer.setPixelRatio(Number(q.get('dpr')) || Math.min(2, window.devicePixelRatio));
      const fit = () => renderer.setSize(window.innerWidth, window.innerHeight, false);
      fit();
      const r = new Robot(who.look, { gun: true });
      await Promise.all([r.dressed, document.fonts.load("100px 'Arena Big'")]);
      if (!live) return r.dispose();
      const stage = new IntroStage(renderer, { low: q.has('low'), calm: q.has('calm') });
      const actor = { root: r.group, ch: r.ch, gun: r.gun, anim: r.anim, gear: r.gear };
      setDef(d);
      stage.begin(d, actor, who.beam);
      stage.draw();
      undo = () => {
        stage.dispose();
        r.dispose();
        renderer.dispose();
      };
      window.addEventListener('resize', fit);
      const api: Api = {
        sec: d.sec,
        draws: () => renderer.info.render.calls,
        at: async (x) => {
          // Drawn on the way too: what is worn stands still when nobody has seen it for a while
          for (let u = x < stage.time ? 0 : stage.time; ; u = Math.min(x, u + 0.1)) {
            clock = u * 1000;
            stage.seek(u);
            stage.draw();
            if (u >= x) break;
          }
          setT(x);
          await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
          for (const a of document.getAnimations()) {
            a.pause();
            a.currentTime = Math.max(0, (x - d.name) * 1000);
          }
        },
      };
      (window as unknown as { __intro: Api }).__intro = api;
      if (hold) return;
      let was = performance.now();
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (stage.time > d.sec + 0.8) stage.begin(d, actor, who.beam);
        stage.frame((now - was) / 1000);
        was = now;
        setT(Math.floor(stage.time * 20) / 20);
      };
      raf = requestAnimationFrame(loop);
    })();
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      undo();
    };
  }, [who]);
  return (
    <div className='k' style={{ position: 'fixed', inset: 0, background: '#000', overflow: 'hidden' }}>
      <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} />
      {def && t >= def.name && !q.has('bare') && <IntroName name={who.name} side={def.words} />}
    </div>
  );
}
