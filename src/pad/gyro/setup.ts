// "Gyro aim" on or off: whether it can be, and the line to the pad that is in use. What
// the Controller tab shows about it comes from here.
import { gyroKind } from '../families';
import type { Hands } from '../hands';
import type { Pads } from '../read';
import { tellPad } from '../now';
import type { PadSettings } from '../settings';
import { hidOf, isPad, Sensor, type HidDevice } from './hid';

export type GyroSay =
  | 'browser' // it has no WebHID
  | 'none' // this pad has no sensor
  | 'waits' // no pad yet
  | 'ready' // it could be turned on
  | 'opens'
  | 'pick' // on, but nobody picked the pad on this computer yet
  | 'broken' // picked, and it says nothing
  | 'on';
let say: GyroSay = 'waits';
let sensor: Sensor | null = null;
let context: { pads: Pads; hands: Hands; settings: () => PadSettings; failed: () => void } | null = null;
let trying = '';
let grace = 0; // ms: just turned on, and the setting is on its way

const heard = new Set<() => void>();
export const onGyro = (fn: () => void): (() => void) => {
  heard.add(fn);
  return () => void heard.delete(fn);
};
export const gyroNow = (): GyroSay => say;
const tell = (now: GyroSay): void => {
  if (say === now) return;
  say = now;
  for (const fn of [...heard]) fn();
  tellPad(); // what is on the back comes and goes with it
};

const wanted = (): boolean => !!context && (context.settings().gyro || context.settings().backs);
const ours = (d: HidDevice): boolean => {
  const id = context?.pads.id;
  return !!id && d.vendorId === id.vendor && d.productId === id.product && isPad(d);
};
async function connect(device: HidDevice): Promise<boolean> {
  const kind = gyroKind(device.vendorId, device.productId);
  if (!kind || !context) return false;
  if (sensor?.device === device && sensor.live()) {
    context.hands.turned = sensor.motion;
    grace = performance.now() + 3000;
    tell('on');
    return true;
  }
  await drop();
  tell('opens');
  const s = new Sensor(device, kind);
  try {
    await s.open();
  } catch {
    await s.close();
    tell('broken');
    // It was on, maybe in a match: rather no gyro than no controller, and not again by itself.
    if (wanted()) context.failed();
    return false;
  }
  sensor = s;
  context.pads.line = s;
  context.hands.turned = s.motion;
  grace = performance.now() + 3000;
  tell('on');
  return true;
}
async function drop(): Promise<void> {
  const s = sensor;
  sensor = null;
  if (context) context.pads.line = context.hands.turned = null;
  await s?.close();
}

// Turning it on: from the very press, or the browser doesn't open its window.
export async function askGyro(): Promise<boolean> {
  const hid = hidOf();
  const id = context?.pads.id;
  if (!hid || !id || !gyroKind(id.vendor, id.product)) return false;
  let had = (await hid.getDevices().catch(() => [])).find(ours);
  if (!had) {
    try {
      had = (await hid.requestDevice({ filters: [{ vendorId: id.vendor, productId: id.product }] })).find(ours);
    } catch { /* no press the browser believes in, or a frame that may not */ }
  }
  if (!had) {
    tell('pick');
    return false;
  }
  return connect(had);
}
// `still`: the other one of gyro and back buttons is on, and they share the line.
export const gyroOff = (still = false): void => {
  grace = still ? performance.now() + 3000 : 0;
  if (still) return;
  if (context) context.hands.turned = null;
  if (sensor?.long && sensor.live()) return tell('ready'); // the buttons still come from it
  void drop().then(look);
};
export const calibrate = (): Promise<boolean> => sensor?.motion.calibrate() ?? Promise.resolve(false);
export const gyroMotion = () => sensor?.motion ?? null;

// Called now and then: another pad, a setting that changed, a line that went quiet.
export function look(): void {
  if (!context) return;
  const { pads, settings } = context;
  const { id } = pads;
  const wants = wanted();
  if (sensor) {
    sensor.point = settings().trigger;
    if (!wants && performance.now() > grace) return gyroOff();
    if (sensor.live()) {
      context.hands.turned = sensor.motion;
      return tell('on');
    }
    if (say === 'on') trying = ''; // it fell asleep or was pulled out: try again
  }
  if (!hidOf()) return tell('browser');
  if (!id) return tell('waits');
  if (!gyroKind(id.vendor, id.product)) return tell(id.sure || id.vendor ? 'none' : 'waits');
  if (!wants) return tell('ready');
  if (say === 'opens') return;
  const key = `${id.vendor}:${id.product}`;
  if (trying === key) return;
  trying = key;
  // Picked before, on this computer: no window.
  void hidOf()!.getDevices().then((all) => {
    const had = all.find(ours);
    if (had) void connect(had);
    else tell('pick');
  }, () => tell('pick'));
}

export function gyroSetup(pads: Pads, hands: Hands, settings: () => PadSettings, failed: () => void): void {
  context = { pads, hands, settings, failed };
  hidOf()?.addEventListener('connect', () => { trying = ''; });
  look();
  window.setInterval(look, 700);
}
