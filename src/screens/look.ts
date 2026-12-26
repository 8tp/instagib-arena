// What a robot looks like, without any 3D: shared by the screens, the live
// stage and the pictures.

import { dyeById } from '../game/dyes';
import type { Loadout } from '../game/items/types';

export type RobotLook = {
  color: string; // '#rrggbb', worn when there is no dye
  who?: string; // whose robot, for dyes that no two wear alike
  items: Loadout;
  body?: string; // body.classic | body.chunk | body.dart | body.crumb
};

export const lookColor = (l: RobotLook): string => dyeById(l.items.dye?.d)?.a ?? l.color;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

// The player's color as a slab with dark words on it: a dark color is
// lightened until the words read (4.5:1 against the ink).
export function slabColor(hex: string): string {
  const c = rgb(hex);
  const ink = luminance([36, 22, 48]) + 0.05;
  for (let i = 0; i < 20 && (luminance(c) + 0.05) / ink < 4.8; i++) for (let k = 0; k < 3; k++) c[k] += (255 - c[k]) * 0.1;
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}
