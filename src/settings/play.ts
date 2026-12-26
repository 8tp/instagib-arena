// The gun, the beam, the hit and what stands on the screen: the settings a player who
// has played others looks for first. Everything here may be unset, and unset is how the
// game comes: nothing saved before there was such a setting changes. No Three.js here.
//
// One line per setting: a number [as it comes, least, most] or its choices, the one it
// comes with first.
const NUMBERS = {
  gunSize: [1, 0.6, 1.2],
  killVolume: [1, 0, 1], // your own kills' burst
  // Your own beam (names and ranges from game/fx/fx-settings.ts fxLevels)
  beamWidth: [1, 0.5, 1.5],
  beamGlow: [1, 0.4, 1],
  beamTime: [1, 0.5, 1.5],
} as const;
const CHOICES = {
  gunSide: ['right', 'middle', 'left'],
  hitMark: ['cross', 'ring', 'dots', 'off'],
  hitSound: ['tick', 'bell', 'knock', 'off'],
  names: ['always', 'near', 'off'], // over enemies you can see; your team's always show
  killFeed: ['on', 'off'],
  lookUp: ['up', 'down'], // mouse forward
  otherShots: ['full', 'less'], // other players' beams and wall hits
  killFx: ['full', 'less'], // sparks, parts and paint
  push: ['on', 'off'], // the push of the view with your shot
} as const;
const HIT_COLOR = '#ff4d2e';

type Choices = { [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number] };
export type Play = { [K in keyof typeof NUMBERS]: number } & Choices & { hitColor: string };
export type HitSound = Play['hitSound'];
export type GunSide = Play['gunSide'];

export const PLAY = {
  ...Object.fromEntries(Object.entries(NUMBERS).map(([k, v]) => [k, v[0]])),
  ...Object.fromEntries(Object.entries(CHOICES).map(([k, v]) => [k, v[0]])),
  hitColor: HIT_COLOR,
} as Play;
export const rangeOf = (key: keyof typeof NUMBERS) => NUMBERS[key];

// With everything that is unset filled in.
export const playOf = (s: Partial<Play>): Play => {
  const out = { ...PLAY };
  for (const k of Object.keys(PLAY) as (keyof Play)[]) if (s[k] !== undefined) Object.assign(out, { [k]: s[k] });
  return out;
};

// From saved settings and from a pasted code: anything else becomes "unset".
export function cleanPlay(p: { [K in keyof Play]?: unknown }): Partial<Play> {
  const out: Record<string, unknown> = {};
  for (const [k, [, least, most]] of Object.entries(NUMBERS)) {
    const v = p[k as keyof Play];
    out[k] = typeof v === 'number' && Number.isFinite(v) ? Math.max(least, Math.min(most, v)) : undefined;
  }
  for (const [k, all] of Object.entries(CHOICES)) {
    const v = p[k as keyof Play];
    out[k] = (all as readonly unknown[]).includes(v) ? v : undefined;
  }
  out.hitColor = typeof p.hitColor === 'string' && /^#[0-9a-f]{6}$/i.test(p.hitColor) ? p.hitColor : undefined;
  return out;
}
