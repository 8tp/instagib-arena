// The drawn half of a player card, as ready-made markup. Loaded on its own, the
// first time a card needs it (use-art.ts).
import { drawBorder } from './borders';
import { H, layerHtml, W, type Layer } from './draw';
import { FX } from './fx';
import './parts.css';
import { SCENES } from './scenes';
import './scenes.css';

const made = new Map<string, string>();
function html(key: string, layers: () => Layer[] | undefined, w = W, h = H): string {
  const k = `${key}:${w}x${h}`;
  let t = made.get(k);
  if (t === undefined) made.set(k, (t = (layers() ?? []).map((l) => layerHtml(l, w, h)).join('')));
  return t;
}
export const sceneHtml = (scene: string): string => html(`s:${scene}`, () => SCENES[scene]?.());
export const fxHtml = (id: string): string => html(`f:${id}`, () => FX[id]?.());
// (Around a card, unless told another size: the replays put one around the window.)
export const frameHtml = (id: string, w = W, h = H): string => html(`b:${id}`, () => drawBorder(id, w, h)?.under, w, h);
export const overHtml = (id: string, w = W, h = H): string => html(`o:${id}`, () => drawBorder(id, w, h)?.over, w, h);
