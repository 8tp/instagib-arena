// Wakes a Switch 2 Pro Controller on its cable. It says nothing to a computer until it was
// greeted over its second USB interface, which no system does; a browser with WebUSB can
// (Chrome, Edge, Opera), once somebody picked it in the browser's own window. From then on
// it is a controller like any other there, until it loses power: then the same again.
// What it wants to hear is from SDL's driver for it (SDL_hidapi_switch2.c, zlib license)
// and from what others saw work in a browser; docs/controllers.md has the sources.

// Only what is used of it; TypeScript doesn't know WebUSB.
type Out = { status?: string };
type In = { status?: string; data?: DataView };
export type UsbDevice = {
  readonly vendorId: number; readonly productId: number; readonly opened: boolean;
  readonly configuration: null | { interfaces: readonly { interfaceNumber: number; alternates: readonly { endpoints: readonly { endpointNumber: number; type: string; direction: string }[] }[] }[] };
  open(): Promise<void>; close(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>; releaseInterface(n: number): Promise<void>;
  transferOut(to: number, data: BufferSource): Promise<Out>;
  transferIn(from: number, size: number): Promise<In>;
  clearHalt(direction: 'in' | 'out', n: number): Promise<void>;
};
export type Usb = EventTarget & {
  getDevices(): Promise<UsbDevice[]>;
  requestDevice(how: { filters: { vendorId: number; productId: number }[] }): Promise<UsbDevice>;
};
export const usbOf = (): Usb | null => (typeof navigator === 'undefined' ? null : (navigator as unknown as { usb?: Usb }).usb ?? null);

const WHICH = { vendorId: 0x057e, productId: 0x2069 }; // this one and nothing else
const ours = (d: UsbDevice): boolean => d.vendorId === WHICH.vendorId && d.productId === WHICH.productId;
const PLACE = 1; // the interface for this; 0 is the controller itself and stays with the system

const FF = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff] as const;
export const GREETING: readonly (readonly [what: number, how: number, ...data: number[]])[] = [
  [0x07, 0x01],
  [0x0c, 0x02, 0x27, 0, 0, 0], // what it may send
  [0x11, 0x01],
  [0x0a, 0x08, 0x01, 0xff, 0xff, ...FF, 0x35, 0, 0x46, 0, 0, 0, 0, 0, 0, 0, 0], // vibration at rest
  [0x0c, 0x04, 0x27, 0, 0, 0], // … and send it
  [0x01, 0x0c],
  [0x01, 0x01],
  [0x09, 0x07, 0x01, 0, 0, 0, 0, 0, 0, 0], // the first light: you see that it worked
  [0x03, 0x0a, 0x09, 0, 0, 0], // the report a browser understands
  [0x03, 0x0d, 0x01, 0, ...FF], // go
];
const sentence = ([what, how, ...data]: (typeof GREETING)[number]): Uint8Array<ArrayBuffer> => new Uint8Array([what, 0x91, 0, how, 0, data.length, 0, 0, ...data]);
const hex = (d: ArrayLike<number>): string => Array.from(d, (b) => b.toString(16).padStart(2, '0')).join(' ');

export type UsbSay =
  | 'none' // no WebUSB here
  | 'ready'
  | 'opens'
  | 'on' // it was greeted; the browser shows it once a button on it is pressed
  | 'busy' // another program has it
  | 'broken';
let say: UsbSay = usbOf() ? 'ready' : 'none';
export const usbLog: string[] = []; // for ?uilab=padview: what was said, and the answers
const heard = new Set<() => void>();
export const onUsb = (fn: () => void): (() => void) => {
  heard.add(fn);
  return () => void heard.delete(fn);
};
export const usbNow = (): UsbSay => say;
const tell = (now: UsbSay): void => {
  say = now;
  for (const fn of [...heard]) fn();
};
const note = (line: string): void => {
  usbLog.push(line);
  if (usbLog.length > 60) usbLog.shift();
};

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const within = <T>(ms: number, p: Promise<T>): Promise<T | null> => Promise.race([p, wait(ms).then(() => null)]);

export async function greet(d: UsbDevice, pause = 50, patience = 150): Promise<void> {
  let has = false;
  try {
    if (!d.opened) await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    const ends = d.configuration?.interfaces.find((i) => i.interfaceNumber === PLACE)?.alternates[0]?.endpoints.filter((e) => e.type === 'bulk') ?? [];
    const to = ends.find((e) => e.direction === 'out')?.endpointNumber;
    const from = ends.find((e) => e.direction === 'in')?.endpointNumber;
    if (to === undefined) throw new Error('no way in');
    await d.claimInterface(PLACE);
    has = true;
    for (const s of GREETING) {
      const sent = await within(1000, d.transferOut(to, sentence(s)));
      if (sent?.status !== 'ok') {
        await d.clearHalt('out', to).catch(() => undefined); // or the next try fails too
        throw new Error(`${hex(s.slice(0, 2))}: ${sent?.status ?? 'silence'}`);
      }
      // It answers each. When it doesn't, the next one is said all the same.
      const answer = from === undefined ? null : await within(patience, d.transferIn(from, 64).catch(() => null));
      note(`${hex(s.slice(0, 2))} > ${answer?.data ? hex(new Uint8Array(answer.data.buffer, answer.data.byteOffset, Math.min(12, answer.data.byteLength))) : 'nothing'}`);
      await wait(pause);
    }
  } finally {
    if (has) await d.releaseInterface(PLACE).catch(() => undefined);
    await d.close().catch(() => undefined);
  }
}

const busy = new WeakSet<UsbDevice>();
async function wake(d: UsbDevice, again = 1500): Promise<boolean> {
  if (busy.has(d)) return false;
  busy.add(d);
  tell('opens');
  let why: unknown;
  try {
    // A second time: another tab of ours may be greeting it in this very moment.
    for (const ms of [0, again]) {
      if (ms) await wait(ms);
      try {
        await greet(d);
        tell('on');
        return true;
      } catch (e) {
        why = e;
        note(`${(e as Error).name}: ${(e as Error).message}`);
      }
    }
    tell(['SecurityError', 'NetworkError', 'InvalidStateError'].includes((why as Error).name) ? 'busy' : 'broken');
    return false;
  } finally {
    busy.delete(d);
  }
}

// From the very press on "Connect", or the browser doesn't open its window.
export async function askUsb(): Promise<boolean> {
  const usb = usbOf();
  if (!usb) return false;
  let d: UsbDevice;
  try {
    d = await usb.requestDevice({ filters: [WHICH] });
  } catch (e) {
    note(`${(e as Error).name}: ${(e as Error).message}`); // the window was closed, nothing was picked
    return false;
  }
  return wake(d);
}

let started = false;
// Picked before, on this computer: by itself, now and whenever it is plugged in.
export function startUsb(): void {
  const usb = usbOf();
  if (started || !usb) return;
  started = true;
  usb.addEventListener('connect', (e) => { if (ours((e as Event & { device: UsbDevice }).device)) void wake((e as Event & { device: UsbDevice }).device); });
  usb.addEventListener('disconnect', (e) => { if (ours((e as Event & { device: UsbDevice }).device)) tell('ready'); });
  void usb.getDevices().then((all) => { for (const d of all.filter(ours)) void wake(d); }, () => undefined);
}
