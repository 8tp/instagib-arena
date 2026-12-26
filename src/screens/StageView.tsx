// The picture behind the menu: a shipped still at once, and the live stage over
// it when the page has settled. The 3D code is only downloaded here.

import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { PLAIN_INTRO } from '../game/items/catalog';
import type { ItemSlot, Look } from '../game/items/types';
import type { RobotLook } from './look';
import type { Stage, Stand } from './stage/stage';
import type { PlaceId } from './stage/places';
import { useStreet } from '../ui/sharp-street';
import './stage.css';

const IntroFilm = lazy(() => import('./IntroFilm'));
const PartingFilm = lazy(() => import('./PartingFilm'));
const PlainFilm = lazy(() => import('./PlainFilm'));

const UPRIGHT = '(max-aspect-ratio: 4/5)'; // the same shape the stage drops the crowd at

// Where the page's layout puts it, whatever is sliding in or out right now.
function placeOf(el: HTMLElement) {
  let [x, y] = [0, 0];
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return { left: x, top: y, width: el.offsetWidth, height: el.offsetHeight };
}

export type StageHandle = {
  taunt: (id: string) => void;
  play: (slot: ItemSlot, id: string, look?: Look) => void;
  react: (part: string) => void; // just equipped
  film: (f: Film | null) => void; // an intro or a Parting Shot over the whole window; null: it is called off
};
export type Film = { id: string; look: RobotLook; name: string };

export function StageView({ place, you, stand, taunt, live = true, low = false, flat = false, plain = false, active = true, turns = false, onHead, ref }: {
  place: PlaceId;
  you: RobotLook | null;
  stand: string | null; // selector of what your robot stands on: its bottom centre, and its height if it has one
  taunt?: string; // what it does now and then
  live?: boolean; // false: lowest graphics or reduced effects: a still, drawn once
  low?: boolean;
  flat?: boolean; // no 3D at all (no graphics card): only the still
  plain?: boolean;
  active?: boolean;
  turns?: boolean; // drag to turn the robot
  onHead?: (x: number, y: number) => void;
  ref?: Ref<StageHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [shown, setShown] = useState(false);
  const street = useStreet(place === 'street' && !live && !low && !flat); // else the live one lies over it, or the machine is weak
  const [film, setFilm] = useState<{ n: number; f: Film; stage: Stage } | null>(null);
  const ended = (n: number) => setFilm((f) => (f?.n === n ? null : f));
  const now = useRef({ place, you, taunt, active, onHead });
  useEffect(() => { now.current = { place, you, taunt, active, onHead }; });
  useImperativeHandle(ref, () => ({ taunt: (id) => stage.current?.playTaunt(id), play: (slot, id, look) => stage.current?.play(slot, id, look), react: (part) => stage.current?.react(part),
    film: (f) => setFilm((was) => (f && stage.current ? { n: (was?.n ?? 0) + 1, f, stage: stage.current } : null)) }), []);

  // Where the feet go, measured from the page's own layout.
  const measure = useRef<() => Stand | null>(() => null);
  useEffect(() => {
    const find = () => {
      const el = stand ? document.querySelector<HTMLElement>(stand) : null;
      const b = box.current && placeOf(box.current);
      if (!el || !b?.width || !b.height) return null;
      const r = placeOf(el);
      return { u: (r.left + r.width / 2 - b.left) / b.width, v: (r.top + r.height - b.top) / b.height, tall: r.height > 4 ? r.height / b.height : undefined };
    };
    measure.current = find;
    const go = () => stage.current?.setStand(find());
    go();
    const obs = new ResizeObserver(go);
    if (box.current) obs.observe(box.current);
    void document.fonts.ready.then(go);
    if (!stand) return () => obs.disconnect();
    // It may only come with its page, and goes with it.
    let on: Element | null = null;
    const look = () => {
      const el = document.querySelector(stand);
      if (el === on) return;
      if (on) obs.unobserve(on);
      if (el) obs.observe(el);
      on = el;
      go();
    };
    look();
    const seen = new MutationObserver(look);
    seen.observe(box.current?.parentElement ?? document.body, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      seen.disconnect();
    };
  }, [stand, place]);

  useEffect(() => {
    if (flat) return;
    let gone = false;
    const wait = window.setTimeout(() => {
      import('./stage/stage').then(async (m) => {
        await m.ready(() => !gone);
        const c = canvas.current;
        if (gone || !c) return;
        const n = now.current;
        const s = new m.Stage(c, { live, low, plain, place: n.place, you: n.you, taunt: n.taunt, stand: measure.current(), onHead: (x, y) => now.current.onHead?.(x, y) });
        stage.current = s;
        s.setActive(n.active);
        await s.start();
        if (!gone) setShown(true);
      }).catch(() => undefined); // no WebGL: the still stays
    }, live ? 0 : 300);
    return () => {
      gone = true;
      window.clearTimeout(wait);
      stage.current?.dispose();
      stage.current = null;
      setFilm(null);
      setShown(false);
    };
  }, [live, low, flat, plain]);

  const look = JSON.stringify(you);
  useEffect(() => stage.current?.setPlace(place), [place]);
  useEffect(() => stage.current?.setYou(now.current.you), [look]);
  useEffect(() => stage.current?.setTaunt(taunt ?? ''), [taunt]);
  useEffect(() => stage.current?.setActive(active), [active]);

  // Your robot glances at the pointer.
  useEffect(() => {
    if (!live || flat) return;
    const move = (e: PointerEvent) => {
      const b = box.current?.getBoundingClientRect();
      if (b && e.pointerType === 'mouse' && !e.buttons) stage.current?.glance((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [live, flat]);

  // Turning: drag anywhere on the picture.
  useEffect(() => {
    const el = box.current;
    if (!turns || !el) return;
    let x = 0;
    const move = (e: PointerEvent) => {
      stage.current?.spin((e.clientX - x) * 0.011);
      x = e.clientX;
    };
    const up = () => window.removeEventListener('pointermove', move);
    const down = (e: PointerEvent) => {
      x = e.clientX;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up, { once: true });
      window.addEventListener('pointercancel', up, { once: true });
    };
    el.addEventListener('pointerdown', down);
    return () => {
      el.removeEventListener('pointerdown', down);
      up();
    };
  }, [turns]);

  return (
    <div ref={box} className={`k-stage ${turns ? 'turns' : ''}`} aria-hidden='true'>
      <picture>
        {place === 'street' && <source media={UPRIGHT} srcSet='/ui/street-tall.webp' />}
        <img src={place === 'street' ? street : '/ui/room.webp'} alt='' draggable={false} fetchPriority='high' />
      </picture>
      {!flat && <canvas key={`${live}${low}${plain}`} ref={canvas} className={shown ? 'on' : ''} />}
      {film && <Suspense fallback={null}>{film.f.id.startsWith('parting.')
        ? <PartingFilm key={film.n} {...film.f} stage={film.stage} low={low} onEnd={() => ended(film.n)} />
        : film.f.id === PLAIN_INTRO ? <PlainFilm key={film.n} {...film.f} onEnd={() => ended(film.n)} />
        : <IntroFilm key={film.n} {...film.f} stage={film.stage} onEnd={() => ended(film.n)} />}</Suspense>}
    </div>
  );
}
