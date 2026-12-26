import { useEffect, useRef, useState } from 'react';
import { usePicture } from '../pictures';
import type { PlaceId } from '../stage/places';
import { Stage } from '../stage/stage';
import { robot, YOU } from './sample';

type Out = { __cut?: object; __still?: string; __uiWait?: boolean; __uiReady?: boolean };
const out = window as unknown as Out;
const what = new URLSearchParams(window.location.search).get('place') ?? 'street';
const done = (url: string) => {
  out.__still = url;
  out.__uiReady = true;
};

const q = new URLSearchParams(window.location.search);
const FRONT = robot(`#${q.get('color') ?? 'e8894f'}`, q.get('hat') ?? undefined, q.has('gun') ? { finish: { d: `gun.${q.get('gun')}` } } : {});
const STAND = { u: 757 / 1440, v: 690 / 810 };

// Cut to what is drawn; out.__cut says where that was.
async function cut(url: string): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  [c.width, c.height] = [img.width, img.height];
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  const { data } = x.getImageData(0, 0, c.width, c.height);
  let [l, t, r, b] = [c.width, c.height, 0, 0];
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 4) continue;
    const at = (i - 3) / 4;
    const [px, py] = [at % c.width, Math.floor(at / c.width)];
    [l, t, r, b] = [Math.min(l, px), Math.min(t, py), Math.max(r, px + 1), Math.max(b, py + 1)];
  }
  const k = c.width / window.innerWidth;
  out.__cut = { left: l / k, top: t / k, width: (r - l) / k, height: (b - t) / k };
  const part = x.getImageData(l, t, r - l, b - t);
  [c.width, c.height] = [r - l, b - t];
  x.putImageData(part, 0, 0);
  return c.toDataURL('image/png');
}

// Draws the shipped stills: ?uilab=bake&place=street|room|podium, window
// 1760x800 (street-sharp: street at 3520x1600; street-tall: street at 720x1280); &place=robot&body=body.dart one robot; &place=front the robot of the front page, 1440x810 at 2x. Then window.__still holds it.
export default function BakeLab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const body = new URLSearchParams(window.location.search).get('body');
  const podium = usePicture(!drawn ? null : what === 'podium' ? { kind: 'podium', looks: [] } : body ? { kind: 'robot', look: { color: YOU.color, body, items: { finish: YOU.items.finish } } } : null);
  useEffect(() => {
    if (!canvas.current) return;
    out.__uiWait = true;
    if (what === 'front') {
      // Where Home has your robot, in a 1440x810 window.
      const front = new Stage(canvas.current, { live: false, place: 'street', you: FRONT, stand: STAND });
      void front.start().then(() => cut(front.freeze())).then(done);
      return () => front.dispose();
    }
    const place: PlaceId = what === 'room' ? 'room' : 'street';
    const s = new Stage(canvas.current, { live: true, place, you: null, stand: null });
    s.setActive(false);
    void s.start().then(() => {
      if (what !== 'podium' && what !== 'robot') done(s.freeze());
      setDrawn(true);
    });
    return () => s.dispose();
  }, []);
  useEffect(() => {
    if (!podium) return;
    void fetch(podium.src).then((r) => r.blob()).then((b) => {
      const read = new FileReader();
      read.onload = () => done(String(read.result));
      read.readAsDataURL(b);
    });
  }, [podium]);
  return <canvas ref={canvas} style={{ width: '100vw', height: '100vh' }} />;
}
