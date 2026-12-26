// The maps' names for the menu, which has no maps loaded (tests/menu-maps.test.ts
// holds them against the maps themselves).
import { HUB_MAP, HUB_NAME } from '../../game/hub/protocol';

const NAMES: Record<string, string> = {
  backrooms: 'Backrooms',
  causeway: 'Causeway',
  containeryard: 'Container Yard',
  deepend: 'Deep End',
  derrick: 'Derrick',
  lounge: 'Lounge',
  nuketown: 'Cul-de-sac',
  reactor: 'Reactor',
  library: 'Overdue',
  training: 'Training Range',
  plaza: HUB_NAME,
};
export const mapName = (id: string): string => NAMES[id] ?? id;
// The Plaza opens with its map: the test above wants its name here on the same day.
export const PLAZA_OPEN = HUB_MAP in NAMES;
