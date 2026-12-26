// The line to a pad's sensor: WebHID, in Chrome, Edge and Opera, after somebody picked
// the pad in the browser's own window once. While it runs, the whole pad is read from it:
// a pad that was switched to its long report may not be understood by the browser any more.
import type { GyroKind } from '../families';
import type { Line, Reading } from '../read';
import { Motion } from './motion';
import { dualsense, DUALSENSE_CLOCK, dualshock4, DUALSHOCK_CLOCK, moved, sonyScale, SWITCH_STEP, switchPad, switchScale, switchSensor, switchStick, type Scale } from './reports';

// Only what is used of it; TypeScript doesn't know WebHID.
export type HidDevice = EventTarget & {
  readonly opened: boolean; readonly vendorId: number; readonly productId: number; readonly productName: string;
  readonly collections: readonly { usagePage?: number; usage?: number; inputReports?: readonly { reportId?: number }[] }[];
  open(): Promise<void>; close(): Promise<void>;
  sendReport(id: number, data: BufferSource): Promise<void>;
  receiveFeatureReport(id: number): Promise<DataView>;
};
type InputReport = Event & { readonly reportId: number; readonly data: DataView };
export type Hid = EventTarget & {
  getDevices(): Promise<HidDevice[]>;
  requestDevice(how: { filters: { vendorId: number; productId?: number }[] }): Promise<HidDevice[]>;
};
export const hidOf = (): Hid | null => (typeof navigator === 'undefined' ? null : (navigator as unknown as { hid?: Hid }).hid ?? null);

const LIVE_MS = 250;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const isPad = (d: HidDevice): boolean => d.collections.some((c) => c.usagePage === 1 && (c.usage === 4 || c.usage === 5));

export class Sensor implements Line {
  readonly motion = new Motion();
  readonly vendor: number;
  readonly product: number;
  point = 0.35;
  private readonly now = moved();
  private last = -Infinity; // ms
  private clock = -1;
  private scale: Scale = sonyScale(null, false);
  private readonly nin = switchScale();
  private side: 'both' | 'left' | 'right' = 'both';
  private reply: { id: number; done: (d: DataView) => void } | null = null;
  private count = 0;
  // Asked for its long report over Bluetooth it keeps sending that until it is turned off,
  // and the browser may not read its buttons any more: then this line has to stay.
  long = false;

  constructor(readonly device: HidDevice, readonly kind: GyroKind) {
    this.vendor = device.vendorId;
    this.product = device.productId;
    if (kind === 'switch') this.side = device.productId === 0x2006 ? 'left' : device.productId === 0x2007 ? 'right' : 'both';
  }

  live(): boolean {
    return performance.now() - this.last < LIVE_MS;
  }
  copy(out: Reading): void {
    out.axes.set(this.now.axes);
    out.values.set(this.now.values);
  }

  // Resolves once movement comes in; throws if it doesn't.
  async open(): Promise<void> {
    const { device } = this;
    if (!device.opened) await device.open();
    device.addEventListener('inputreport', this.on as EventListener);
    if (this.kind === 'switch') await this.wakeSwitch();
    else await this.wakeSony();
    for (let i = 0; i < 40 && !this.live(); i++) await wait(50);
    if (!this.live()) throw new Error('silent');
  }
  async close(): Promise<void> {
    this.device.removeEventListener('inputreport', this.on as EventListener);
    this.last = -Infinity;
    await this.device.close().catch(() => undefined);
  }

  private readonly on = (e: InputReport): void => {
    if (this.reply && e.reportId === 0x21) this.reply.done(e.data);
    const at = performance.now();
    const was = this.last;
    if (this.read(e.reportId, e.data, was === -Infinity ? 0 : (at - was) / 1000)) this.last = at;
  };
  // `gap`: seconds since the last one by our clock, for when the pad's own makes no sense.
  read(id: number, d: DataView, gap: number): boolean {
    const m = this.now;
    if (this.kind === 'switch') {
      if (!switchPad(id, d, this.nin, m, this.side)) return false;
      this.motion.see(m, SWITCH_STEP, this.point);
      return true;
    }
    const ds5 = this.kind === 'dualsense';
    if (!(ds5 ? dualsense : dualshock4)(id, d, this.scale, m)) return false;
    const { step, wrap } = ds5 ? DUALSENSE_CLOCK : DUALSHOCK_CLOCK;
    let dt = this.clock < 0 ? 0 : ((m.clock - this.clock + wrap) % wrap) * step;
    this.clock = m.clock;
    if (dt > 0.1 || (dt === 0 && gap > 0.002)) dt = Math.min(gap, 0.05);
    this.motion.see(m, dt, this.point);
    return true;
  }

  // Asking a PlayStation pad how its sensor measures also makes it send the long report
  // over Bluetooth.
  private async wakeSony(): Promise<void> {
    const wireless = this.device.collections.some((c) => c.inputReports?.some((r) => r.reportId === (this.kind === 'dualsense' ? 0x31 : 0x11)));
    const ds4 = this.kind === 'dualshock4';
    this.long = wireless;
    const d = await this.device.receiveFeatureReport(ds4 && !wireless ? 0x02 : 0x05).catch(() => null);
    this.scale = sonyScale(d, ds4 && wireless);
  }

  private async wakeSwitch(): Promise<void> {
    // By cable it wants to be greeted first; over Bluetooth there is no such report.
    for (const n of [2, 3, 2, 4]) {
      await this.device.sendReport(0x80, new Uint8Array([n])).catch(() => undefined);
      await wait(40);
    }
    await this.tell(0x03, [0x30]); // the long report
    await this.tell(0x40, [0x01]); // the sensor on
    const own = await this.memory(0x8026, 26);
    const sensor = own && own.getUint8(0) === 0xb2 && own.getUint8(1) === 0xa1 ? new DataView(own.buffer, own.byteOffset + 2, 24) : await this.memory(0x6020, 24);
    if (sensor) switchSensor(this.nin, sensor);
    const sticks = await this.memory(0x603d, 18);
    if (!sticks) return;
    this.nin.left = switchStick(new DataView(sticks.buffer, sticks.byteOffset, 9), false) ?? this.nin.left;
    this.nin.right = switchStick(new DataView(sticks.buffer, sticks.byteOffset + 9, 9), true) ?? this.nin.right;
  }
  private async tell(what: number, how: readonly number[]): Promise<DataView | null> {
    const still = [0x00, 0x01, 0x40, 0x40]; // no vibration
    const data = new Uint8Array([this.count++ & 15, ...still, ...still, what, ...how]);
    for (let i = 0; i < 3; i++) {
      const answer = new Promise<DataView | null>((done) => {
        this.reply = { id: what, done: (d) => { if (d.byteLength > 14 && d.getUint8(13) === what) done(d); } };
        setTimeout(() => done(null), 120);
      });
      await this.device.sendReport(0x01, data).catch(() => undefined);
      const d = await answer;
      this.reply = null;
      if (d) return d;
    }
    return null;
  }
  private async memory(from: number, size: number): Promise<DataView | null> {
    const d = await this.tell(0x10, [from & 255, from >> 8, 0, 0, size]);
    if (!d || d.byteLength < 19 + size || d.getUint16(14, true) !== from) return null;
    return new DataView(d.buffer.slice(d.byteOffset + 19, d.byteOffset + 19 + size));
  }
}
