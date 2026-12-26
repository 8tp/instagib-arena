// Waits for a pad. A browser says nothing about one before a button on it is pressed.
import type { Usb } from './usb';

export function watchPads(): void {
  let come = (): void => {
    come = () => undefined;
    void import('./layer').then((m) => m.start(), () => { come = again; });
  };
  const again = come;
  window.addEventListener('gamepadconnected', () => come());
  try {
    if (navigator.getGamepads?.().some(Boolean)) come(); // it was there before the page
    // A Switch 2 Pro Controller they once picked here stays silent until it is greeted.
    const { usb } = navigator as unknown as { usb?: Usb };
    const greet = (): void => void import('./usb').then((m) => m.startUsb(), () => undefined);
    usb?.addEventListener('connect', greet, { once: true });
    void usb?.getDevices().then((all) => { if (all.length) greet(); }, () => undefined);
  } catch { /* a frame that may not */ }
}
