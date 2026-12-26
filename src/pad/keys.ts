// What the pad does to a page, it does as if it was a key or typed.
export const key = (el: Element, k: string, code = k): boolean => {
  const how = { key: k, code, bubbles: true, cancelable: true };
  const e = new KeyboardEvent('keydown', how);
  el.dispatchEvent(e);
  el.dispatchEvent(new KeyboardEvent('keyup', how));
  return e.defaultPrevented;
};
// A key that stays down until `up`: for what has to be held (data-pad=hold).
export function hold(el: Element, k: string): { up: () => void } {
  const how = { key: k, code: k, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent('keydown', how));
  return { up: () => void el.dispatchEvent(new KeyboardEvent('keyup', how)) };
}
// As if it was typed or dragged: React listens to this.
export function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto = Object.getPrototypeOf(el) as object;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
