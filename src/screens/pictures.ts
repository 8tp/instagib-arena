// Small pictures of robots and items (friends' heads, the weekly top three,
// everything in the locker). Screens ask here; whoever has a renderer running
// (the menu's stage, or the game in a match) lends it to draw them. So there is
// never a second WebGL context, and a page without 3D simply shows its
// stand-ins. No Three.js in this file.

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { WebGLRenderer } from 'three';
import { stillOf } from '../game/intros/still';
import type { CaseId, ItemSlot, Look } from '../game/items/types';
import type { RobotLook } from './look';

export type PictureSpec =
  | { kind: 'head'; look: RobotLook; turn?: number }
  | { kind: 'bust'; look: RobotLook } // head and shoulders, cut off straight
  | { kind: 'robot'; look: RobotLook; taunt?: string; at?: number; turn?: number; px?: number } // px: of the whole frame, 460 for a page
  | { kind: 'podium'; looks: readonly (RobotLook | null)[]; beat?: number } // beat: seconds of the pose further on
  | { kind: 'item'; slot: ItemSlot; look: Look; color: string; on?: string } // on: the gun its marks are on
  | { kind: 'case'; id: CaseId };

// Cut to what is drawn; `w` and `h` say how much of the frame that is (0..1), so
// a cap stays smaller than a top hat.
// `tops` (podium): where each winner's highest point is, in picture widths from
// the left and from the bottom.
export type Picture = { src: string; w: number; h: number; tops?: { x: number; y: number }[] };
export type PictureMaker = (spec: PictureSpec) => Promise<Picture | null>;

const KEEP = 260; // pictures kept; the oldest unused go first
const made = new Map<string, Picture>();
const waiting = new Map<string, { spec: PictureSpec; tell: Set<(p: Picture) => void> }>();
let ahead: PictureSpec[] = []; // nobody shows these yet, but the next click may
let maker: PictureMaker | null = null;
const lenders: PictureMaker[] = []; // a page over a page has its own: the one below draws again after it
let working = false;

const idle = (fn: () => void, timeout: number) => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout });
  else setTimeout(fn, 16); // Safari
};

// One at a time, between frames; what is on the page before what may be soon.
async function work() {
  if (working || maker === null) return;
  working = true;
  while (waiting.size || ahead.length) {
    await new Promise<void>((r) => idle(r, waiting.size ? 250 : 1500));
    if (maker === null) break;
    const [asked] = waiting;
    const spec = asked ? asked[1].spec : ahead.shift();
    if (!spec) continue;
    const key = asked ? asked[0] : JSON.stringify(spec);
    if (!asked && made.has(key)) continue;
    const pic = await maker(spec).catch(() => null);
    const job = waiting.get(key); // it may have been asked for meanwhile
    waiting.delete(key);
    if (!pic) continue;
    made.set(key, pic);
    if (made.size > KEEP) {
      const [old, gone] = made.entries().next().value as [string, Picture];
      made.delete(old);
      setTimeout(() => URL.revokeObjectURL(gone.src), 4000);
    }
    job?.tell.forEach((f) => f(pic));
  }
  working = false;
}

// Made long ago: an intro and a Parting Shot are pictures already.
const shipped = new Map<string, Picture>();
function shippedOf(spec: PictureSpec | null): Picture | null {
  const src = spec?.kind === 'item' ? stillOf(spec.look.d) : null;
  if (!src) return null;
  const pic = shipped.get(src) ?? { src, w: 1, h: 1 };
  shipped.set(src, pic);
  return pic;
}

// Draw these while nothing else is to be drawn, so they are there when they
// are asked for. A new list takes the place of the old one.
export function drawAhead(specs: readonly PictureSpec[]): () => void {
  const mine = specs.filter((s) => !shippedOf(s) && !made.has(JSON.stringify(s)));
  ahead = mine;
  void work();
  return () => { if (ahead === mine) ahead = []; };
}

// One picture for something that is no page. Call the result when it is not wanted any more.
export function askPicture(spec: PictureSpec, got: (p: Picture) => void): () => void {
  const key = JSON.stringify(spec);
  const have = made.get(key);
  if (have) {
    got(have);
    return () => {};
  }
  const job = waiting.get(key) ?? { spec, tell: new Set<(p: Picture) => void>() };
  job.tell.add(got);
  waiting.set(key, job);
  void work();
  return () => {
    job.tell.delete(got);
    if (!job.tell.size && waiting.get(key) === job) waiting.delete(key);
  };
}

// Lend a renderer; call the result to take it back.
export function lendPictures(m: PictureMaker): () => void {
  lenders.push(m);
  maker = m;
  void work();
  return () => {
    lenders.splice(lenders.indexOf(m), 1);
    maker = lenders.at(-1) ?? null;
    void work();
  };
}

// For the picture on the settings page that follows what you change. The menu's stage
// lends its renderer: `turn` hands it over for a moment and draws the page's own picture
// again in the same go, so nobody sees the other one there. A match shows itself:
// `watch` gets its canvas after every frame.
export type Live =
  | { renderer: WebGLRenderer; turn: (draw: () => void) => void }
  | { watch: (see: ((canvas: HTMLCanvasElement) => void) | null) => void };
const live: Live[] = [];
const wanting = new Set<() => void>();
export function lendLive(l: Live): () => void {
  const tell = () => wanting.forEach((f) => f());
  live.push(l);
  tell();
  return () => {
    live.splice(live.indexOf(l), 1);
    tell();
  };
}
export function useLive(): Live | null {
  return useSyncExternalStore((f) => { wanting.add(f); return () => wanting.delete(f); }, () => live.at(-1) ?? null);
}

// The picture, or null until there is one. While another picture of
// the same thing is drawn, the last one stays.
export function usePicture(spec: PictureSpec | null): Picture | null {
  const there = shippedOf(spec);
  const key = spec && !there ? JSON.stringify(spec) : '';
  const [got, setGot] = useState<{ key: string; pic: Picture } | null>(null);
  const ready = made.get(key);
  useEffect(() => {
    if (!key) return;
    const have = made.get(key);
    if (have) {
      made.delete(key); // used now: move to the young end
      made.set(key, have);
      return;
    }
    return askPicture(JSON.parse(key) as PictureSpec, (pic) => setGot({ key, pic }));
  }, [key]);
  if (!key) return there;
  return ready ?? got?.pic ?? null;
}
