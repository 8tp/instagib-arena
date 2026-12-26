import type { Loadout, Look } from '../../items/types';
import type { RobotDef } from './kit';

// The robots a player can be. Looks only: one hitbox and one size for all of
// them (tests/robot-size.test.ts holds them to it). Classic is built into
// body.ts; the others are one small file, fetched the first time somebody in
// view wears one of them.
export const BODY_IDS = ['body.classic', 'body.chunk', 'body.dart', 'body.crumb'] as const;
export type BodyId = (typeof BODY_IDS)[number];
export const CLASSIC: BodyId = 'body.classic';

export function toBodyId(id: string | null | undefined): BodyId {
  return BODY_IDS.includes(id as BodyId) ? (id as BodyId) : CLASSIC;
}

// The robot a loadout wears; missing (an old client) or unknown (a newer one) is
// Classic. The `body` slot itself belongs to items/types.ts.
export function bodyOfLooks(looks: Loadout | undefined): BodyId {
  return toBodyId((looks as { body?: Look } | undefined)?.body?.d);
}

let defs: Record<Exclude<BodyId, 'body.classic'>, RobotDef> | null = null;
let loading: Promise<boolean> | null = null;

// Resolves true once `id` can be drawn; false if its file never came (offline, a
// new release), and then the wearer simply stays Classic.
export function loadBody(id: BodyId): Promise<boolean> {
  if (bodyReady(id)) return Promise.resolve(true);
  loading ??= import('./index').then(
    (m) => {
      defs = m.ROBOTS;
      return true;
    },
    () => {
      loading = null; // the next wearer tries again
      return false;
    },
  );
  return loading;
}

export const bodyReady = (id: BodyId): boolean => id === CLASSIC || defs !== null;

export function robotDef(id: BodyId): RobotDef | null {
  return id === CLASSIC ? null : (defs?.[id as Exclude<BodyId, 'body.classic'>] ?? null);
}
