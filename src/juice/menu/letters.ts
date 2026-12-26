// A name in its new font or colour: the letters pop up one after the other. The
// text is whole again right after, so ligatures and joined scripts are only
// apart while they move.
import { level } from '../level';
import { act, OUT } from './play';

const running = new WeakMap<HTMLElement, () => void>();

export function popLetters(el: HTMLElement | null): void {
  if (!el || level() === 'off') return;
  running.get(el)?.();
  const text = el.textContent ?? '';
  const parts = [...text];
  if (!parts.length || el.children.length) return;
  const step = Math.min(24, 200 / parts.length);
  const box = document.createDocumentFragment();
  const spans = parts.map((c) => {
    const s = document.createElement('span');
    s.style.cssText = 'display:inline-block;white-space:pre;transform-origin:50% 100%';
    s.textContent = c;
    s.setAttribute('aria-hidden', 'true');
    box.appendChild(s);
    return s;
  });
  // React keeps its own text node: it is only taken out while the letters move.
  const own = el.firstChild;
  if (own) el.replaceChild(box, own);
  const back = (): void => {
    window.clearTimeout(t);
    running.delete(el);
    if (!own || !spans[0].isConnected) return;
    el.insertBefore(own, spans[0]);
    for (const s of spans) s.remove();
  };
  const t = window.setTimeout(back, 190 + step * parts.length + 40);
  running.set(el, back);
  spans.forEach((s, i) => act(s, [
    { transform: 'translateY(28%) scale(1.15,.5)', easing: OUT },
    { transform: 'translateY(-16%) scale(.94,1.14)', offset: 0.45, easing: 'ease-in-out' },
    { transform: 'none' },
  ], 190, { delay: i * step, fill: 'backwards' }));
}

// A new border, picture or effect goes over the card from the left: a band of
// light, and the card gives a little.
export function sweepCard(card: HTMLElement | null): void {
  if (!card || level() === 'off') return;
  act(card, [{ transform: 'scale(1.035,.97)', easing: OUT }, { transform: 'scale(.995,1.01)', offset: 0.55 }, { transform: 'none' }], 240);
  const window_ = document.createElement('i');
  window_.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:inherit;z-index:3';
  const band = document.createElement('i');
  band.style.cssText = 'position:absolute;top:-20%;bottom:-20%;left:0;width:34%;background:linear-gradient(90deg,rgba(255,250,240,0),rgba(255,250,240,.75) 60%,rgba(255,250,240,0));transform:translateX(-110%) skewX(-14deg)';
  window_.appendChild(band);
  card.appendChild(window_);
  const a = band.animate([{ transform: 'translateX(-110%) skewX(-14deg)' }, { transform: 'translateX(320%) skewX(-14deg)' }], { duration: 260, easing: 'cubic-bezier(.3,.1,.5,1)' });
  a.onfinish = a.oncancel = () => window_.remove();
}
