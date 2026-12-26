// World-theme registry: map id → look (world/looks/<mapId>.ts). Types and
// helpers live in theme-kit.ts and are re-exported here for the renderer.
import { LEVEL_ZERO } from './looks/backrooms';
import { VOID } from './looks/causeway';
import { NIGHTPORT } from './looks/containeryard';
import { POOL_HALL } from './looks/deepend';
import { RUSTDUSK } from './looks/derrick';
import { LOUNGE } from './looks/lounge';
import { DUSK } from './looks/nuketown';
import { PLAZA_LOOK } from './looks/plaza';
import { REACTOR } from './looks/reactor';
import { LIBRARY_LOOK } from './looks/library';
import { LAB } from './looks/training';
import type { WorldTheme } from './theme-kit';

export * from './theme-kit';

const BY_MAP: Record<string, WorldTheme> = {
  causeway: VOID,
  reactor: REACTOR,
  lounge: LOUNGE,
  nuketown: DUSK,
  containeryard: NIGHTPORT,
  derrick: RUSTDUSK,
  deepend: POOL_HALL,
  backrooms: LEVEL_ZERO,
  library: LIBRARY_LOOK,
  training: LAB,
  plaza: PLAZA_LOOK,
};

// Theme for a map id (unknown maps get the neutral lab look).
export function themeForMapId(id: string | undefined): WorldTheme {
  return (id && BY_MAP[id]) || LAB;
}
