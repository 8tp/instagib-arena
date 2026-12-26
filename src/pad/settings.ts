// What can be set about a pad, and what comes out of whatever was saved. It is kept
// in the settings (Settings.pad) and nowhere else, for each kind of pad its own.
import type { PadId } from './families';
import { cleanStick, DEFAULT_STICK, STICK_LIMITS, type StickSettings } from '../game/stick-look';

// Where a button sits, as browsers count them (the "standard" layout).
export const BUTTONS = [
  'a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home',
  'touch', 'p1', 'p2', 'p3', 'p4', // the touchpad's click or Switch's Capture; what is on the back (glyphs.ts has the names)
] as const;
export type PadButton = (typeof BUTTONS)[number];
export const at = (b: PadButton): number => BUTTONS.indexOf(b);

export const PAD_ACTIONS = [
  { id: 'fire', label: 'Fire' },
  { id: 'boost', label: 'Boost' },
  { id: 'jump', label: 'Jump' },
  { id: 'dash', label: 'Dash' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'center', label: 'Center view' },
  { id: 'gyro', label: 'Gyro pause' },
  { id: 'inspect', label: 'Inspect gun' },
  { id: 'taunt', label: 'Taunt' },
  { id: 'gg', label: 'Say “Good game”' },
  { id: 'nice', label: 'Say “Nice shot”' },
  { id: 'chat', label: 'Chat' },
  { id: 'scores', label: 'Scoreboard' },
  { id: 'pause', label: 'Menu' },
] as const;
export type PadAction = (typeof PAD_ACTIONS)[number]['id'];
export type PadBinds = Record<PadAction, readonly [PadButton | '', PadButton | '']>;

// Nothing you need while you run and aim takes a thumb off a stick: that is what the
// shoulders are for. Jump and Dash are on the face too, where people look for them.
export const DEFAULT_BINDS: PadBinds = {
  fire: ['rt', ''], boost: ['lt', ''], jump: ['lb', 'a'], dash: ['rb', 'b'], zoom: ['ls', 'rs'], center: ['x', ''], gyro: ['touch', ''],
  inspect: ['y', ''], taunt: ['up', ''], gg: ['left', ''], nice: ['right', ''], chat: ['down', ''], scores: ['view', ''], pause: ['menu', ''],
};

export type PadSettings = StickSettings & { // … the right stick
  binds: PadBinds;
  deadMove: number; // of the left stick's way
  trigger: number; // how far down it fires
  rumble: boolean;
  symbols: 'auto' | 'xbox' | 'playstation' | 'nintendo';
  gyro: boolean;
  backs: boolean; // a DualSense Edge's back buttons: the sensor's line is open, gyro or not
  gyroWhen: 'always' | 'zoom' | 'hold';
  gyroTurn: number; // 1: turn it 10°, the view turns 10°
  gyroTilt: number;
};
export const DEFAULT_PAD: PadSettings = {
  ...DEFAULT_STICK, binds: DEFAULT_BINDS, deadMove: 0.12, trigger: 0.35, rumble: true, symbols: 'auto',
  gyro: false, backs: false, gyroWhen: 'always', gyroTurn: 2, gyroTilt: 1.5,
};
type Num = keyof typeof STICK_LIMITS | 'deadMove' | 'trigger' | 'gyroTurn' | 'gyroTilt';
export const PAD_LIMITS: Record<Num, readonly [min: number, max: number, step: number]> = {
  ...STICK_LIMITS, deadMove: [0, 0.4, 0.01], trigger: [0.05, 0.9, 0.05],
  gyroTurn: [0.2, 8, 0.1], gyroTilt: [0.2, 8, 0.1],
};

const isButton = (v: unknown): v is PadButton => (BUTTONS as readonly unknown[]).includes(v);
// Anything at all in, settings that work out: it was typed in as a code, or an older
// version saved it. A button does one thing.
export function cleanPad(saved: unknown): PadSettings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const out: PadSettings = { ...DEFAULT_PAD, ...cleanStick(s) };
  for (const k of Object.keys(PAD_LIMITS) as Num[]) {
    const v = s[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(PAD_LIMITS[k][1], Math.max(PAD_LIMITS[k][0], v));
  }
  for (const k of ['rumble', 'gyro', 'backs'] as const) if (typeof s[k] === 'boolean') out[k] = s[k];
  if (['xbox', 'playstation', 'nintendo'].includes(s.symbols as string)) out.symbols = s.symbols as PadSettings['symbols'];
  if (['zoom', 'hold'].includes(s.gyroWhen as string)) out.gyroWhen = s.gyroWhen as PadSettings['gyroWhen'];
  if (s.binds && typeof s.binds === 'object') {
    const had = s.binds as Record<string, unknown>;
    const taken = new Set<PadButton>();
    const one = (v: unknown): PadButton | '' => {
      if (!isButton(v) || taken.has(v)) return '';
      taken.add(v);
      return v;
    };
    const binds = {} as Record<PadAction, readonly [PadButton | '', PadButton | '']>;
    const isNew: PadAction[] = [];
    for (const { id } of PAD_ACTIONS) {
      const v = had[id];
      if (Array.isArray(v)) binds[id] = [one(v[0]), one(v[1])];
      else isNew.push(id);
    }
    for (const id of isNew) binds[id] = [one(DEFAULT_BINDS[id][0]), one(DEFAULT_BINDS[id][1])]; // … if they are free
    out.binds = binds;
  }
  return out;
}

// ── One setup for each kind ─────────────────────────────────────────────────
// Their sticks and triggers aren't alike. Kept is only what differs from how the game
// comes. An older version kept one for all of them: that is where the others start.
export const PAD_KINDS = ['xbox', 'elite', 'playstation', 'edge', 'nintendo', 'switch2', 'other'] as const;
export type PadKind = (typeof PAD_KINDS)[number];
export const kindOf = (id: Pick<PadId, 'model' | 'family' | 'sure'>): PadKind => id.model || (id.sure ? id.family : 'other');
const SENSOR: readonly PadKind[] = ['playstation', 'edge', 'nintendo'];
export type PadSaved = Partial<PadSettings> & { by?: Partial<Record<PadKind, Partial<PadSettings>>>; last?: PadKind };

const ownOf = (saved: unknown, kind: PadKind): unknown => {
  const by = (saved as PadSaved | undefined)?.by;
  return (by && typeof by === 'object' ? by[kind] : undefined) ?? saved;
};
let last: { saved: unknown; kind: PadKind; clean: PadSettings } | null = null;
export function padSettings(saved: unknown, kind: PadKind): PadSettings {
  if (last?.saved !== saved || last?.kind !== kind) {
    last = { saved, kind, clean: cleanPad(ownOf(saved, kind)) };
    if (!SENSOR.includes(kind)) last.clean.gyro = false; // left from another one: it can't be turned off here, and takes the aim assist away
  }
  return last!.clean;
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
export const lessPad = (p: PadSettings): Partial<PadSettings> => Object.fromEntries(Object.entries(p).filter(([k, v]) => !same(v, DEFAULT_PAD[k as keyof PadSettings])));
// Null puts this one back to how the game comes. Nothing left to keep: undefined.
export function savePad(saved: unknown, kind: PadKind, next: PadSettings | null): PadSaved | undefined {
  const { by, last: _was, ...old } = (saved && typeof saved === 'object' ? saved : {}) as PadSaved;
  const all: NonNullable<PadSaved['by']> = {};
  for (const k of PAD_KINDS) {
    const own = k === kind ? next && lessPad(next) : by?.[k];
    // An empty one says "as it comes", where there is an older one for all.
    if (own && (Object.keys(own).length || Object.keys(old).length)) all[k] = own;
    else if (k === kind && Object.keys(old).length) all[k] = {};
  }
  if (!Object.keys(all).length && !Object.keys(old).length) return undefined;
  return { ...old, by: all, last: kind };
}
// Which setup the page shows before a pad said what it is.
export const lastKind = (saved: unknown): PadKind => {
  const k = (saved as PadSaved | undefined)?.last;
  return k && PAD_KINDS.includes(k) ? k : 'xbox';
};

// To give away, like the crosshair's.
export const encodePad = (p: PadSettings): string => `IGP-${btoa(JSON.stringify(lessPad(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
export function decodePad(code: string): PadSettings | null {
  const body = /^\s*IGP-([\w-]{2,4000})\s*$/i.exec(code)?.[1];
  if (!body) return null;
  try {
    const got: unknown = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
    return got && typeof got === 'object' && !Array.isArray(got) ? cleanPad(got) : null;
  } catch {
    return null;
  }
}

// Whoever had this button gets the old one, so nothing ends up without. Says who.
export function bindTo(binds: PadBinds, action: PadAction, slot: 0 | 1, button: PadButton | ''): { binds: PadBinds; moved: PadAction | null } {
  const old = binds[action][slot];
  const next = { ...binds } as Record<PadAction, readonly [PadButton | '', PadButton | '']>;
  let moved: PadAction | null = null;
  if (button) {
    for (const { id } of PAD_ACTIONS) {
      for (const i of [0, 1] as const) {
        if (next[id][i] !== button || (id === action && i === slot)) continue;
        next[id] = i ? [next[id][0], old] : [old, next[id][1]];
        if (id !== action) moved = id;
      }
    }
  }
  next[action] = slot ? [next[action][0], button] : [button, next[action][1]];
  return { binds: next, moved };
}
// Button by number to what it does. Menu always opens the menu, or nobody finds back.
export function actionsOf(binds: PadBinds): (PadAction | null)[] {
  const out: (PadAction | null)[] = BUTTONS.map(() => null);
  for (const { id } of PAD_ACTIONS) for (const b of binds[id]) if (b) out[at(b)] = id;
  out[at('menu')] ??= 'pause';
  return out;
}
