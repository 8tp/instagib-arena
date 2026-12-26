// Something of ours over the page: it has its own root, the page under it stays as it is.
import { type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { openLayer } from '../deck-core';
import '../kit';

let shut: (() => void) | null = null;
// Esc and `close` end it, and the place it was opened from is the place again.
export function openPanel(from: HTMLElement, draw: (close: () => void) => ReactNode, onClose?: () => void): void {
  shut?.();
  const host = document.createElement('div');
  host.className = 'k pad-panel';
  host.dataset.pad = 'only';
  document.body.append(host);
  const root = createRoot(host);
  const layer = openLayer({ covers: true });
  const close = (): void => {
    if (shut !== close) return;
    shut = null;
    window.removeEventListener('keydown', esc, true);
    layer();
    onClose?.();
    host.remove();
    window.setTimeout(() => root.unmount(), 0);
    if (from.isConnected) from.focus({ preventScroll: true });
  };
  const esc = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  shut = close;
  window.addEventListener('keydown', esc, true);
  root.render(draw(close));
}
