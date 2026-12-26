// What a pad is, from the name the browser gives it: "Xbox 360 Controller (XInput
// STANDARD GAMEPAD)", "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c
// Product: 0ce6)" in Chromium and Safari, "54c-ce6-DualSense Wireless Controller" in Firefox.
import type { PadFamily, PadModel } from './now';

export type PadId = { family: PadFamily; model: PadModel; vendor: number; product: number; sure: boolean };
// The ones with more buttons than the others, each with its own names for them.
const MODELS: Record<string, PadModel> = {
  '54c:df2': 'edge', '57e:2069': 'switch2', '45e:2e3': 'elite', '45e:b00': 'elite', '45e:b05': 'elite', '45e:b22': 'elite',
};
export function idOf(name: string): PadId {
  const long = /vendor:\s*([0-9a-f]{1,4})\s+product:\s*([0-9a-f]{1,4})/i.exec(name) ?? /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(name);
  const vendor = long ? parseInt(long[1], 16) : 0;
  const product = long ? parseInt(long[2], 16) : 0;
  const family: PadFamily | null =
    vendor === 0x054c || /playstation|dualsense|dualshock|\bps[345]\b/i.test(name) ? 'playstation'
      : vendor === 0x057e || /nintendo|switch|joy-?con|pro controller/i.test(name) ? 'nintendo'
        : vendor === 0x045e || /xbox|xinput/i.test(name) ? 'xbox' : null;
  return { family: family ?? 'xbox', model: MODELS[`${vendor.toString(16)}:${product.toString(16)}`] ?? '', vendor, product, sure: family !== null };
}
// Has a sensor that can be read here (gyro/), and which of them it is.
export type GyroKind = 'dualshock4' | 'dualsense' | 'switch';
export function gyroKind(vendor: number, product: number): GyroKind | null {
  if (vendor === 0x054c) return [0x05c4, 0x09cc, 0x0ba0].includes(product) ? 'dualshock4' : [0x0ce6, 0x0df2].includes(product) ? 'dualsense' : null;
  if (vendor === 0x057e) return [0x2006, 0x2007, 0x2009, 0x200e].includes(product) ? 'switch' : null;
  return null;
}
