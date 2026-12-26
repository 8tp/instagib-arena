// The Parting Shots over a picture of a killcam: ?uilab=parting plays them in turn.
// &kind=shattered: only that one. &at=0.4: standing still there (0 to 1), without the name
// (scripts/parting-pictures.mjs). &calm, &low, &color=ff00aa.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as THREE from 'three';
import { PARTING_KINDS, partingOf } from '../../game/parting';
import { Swallow } from '../../game/swallow';
import { KILL_SCREEN_SEC, KillScreen } from '../../ui/kill-screen';
import { Hurt } from '../../ui/replay-cards';
import back from './parting-back.webp';

const q = new URLSearchParams(window.location.search);
const one = q.get('kind');
const kinds = one ? [partingOf({ parting: { d: `parting.${one}` } })] : PARTING_KINDS;
const color = `#${q.get('color') ?? 'e8d53a'}`;

// The picture itself, swallowed, as the game does it.
function Swallowed({ at }: { at: number | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<(sec: number) => void>(() => undefined);
  useEffect(() => {
    const c = canvas.current!, r = new THREE.WebGLRenderer({ canvas: c, preserveDrawingBuffer: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), hole = new Swallow(scene);
    r.setSize(c.clientWidth, c.clientHeight, false);
    draw.current = (sec) => { hole.set(sec); r.render(scene, cam); };
    const t = new THREE.TextureLoader().load(back, () => { scene.background = t; draw.current(at === null ? 0 : at * KILL_SCREEN_SEC); });
    t.colorSpace = THREE.SRGBColorSpace;
    const from = performance.now();
    if (at === null) r.setAnimationLoop(() => draw.current((performance.now() - from) / 1000));
    return () => { r.setAnimationLoop(null); hole.dispose(); t.dispose(); r.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a place in it is set below
  }, []);
  useEffect(() => { if (at !== null) draw.current(at * KILL_SCREEN_SEC); }, [at]);
  return <canvas ref={canvas} style={{ position: 'absolute', width: '100%', height: '100%' }} />;
}

export default function PartingLab() {
  const [n, setN] = useState(0);
  const kind = kinds[n % kinds.length];
  const [low, bent] = [q.has('low'), kind === 'swallowed' && !q.has('low')];
  const [at, setAt] = useState(q.has('at') ? +q.get('at')! : null);
  useEffect(() => {
    (window as unknown as { __parting: (at: number) => void }).__parting = (x) => flushSync(() => setAt(x));
    if (at !== null) return;
    const t = window.setInterval(() => setN((x) => x + 1), 1700);
    return () => window.clearInterval(t);
  }, [at]);
  return (
    <div className='rc-over rc-killcam' data-calm={q.has('calm') || undefined}>
      <img src={back} alt='' style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} />
      {bent && <Swallowed key={n} at={at} />}
      {at !== null
        ? <KillScreen kind={kind} color={color} progress={at} low={low} bent={bent} />
        : <Hurt key={n} by='Vex' color={color} screen={kind} calm={q.has('calm')} low={low} bent={bent} />}
    </div>
  );
}
