import type { Settings } from '../../app-types';
import { HudStoreContext, type HudStore } from '../../hud-store';
import { MatchHud } from '../live/MatchHud';

export const BenchHud = ({ store, settings, info }: { store: HudStore; settings: Settings; info: { fragLimit: number | null } }) => (
  <HudStoreContext.Provider value={store}><MatchHud settings={settings} goal={info.fragLimit} earns /></HudStoreContext.Provider>
);
