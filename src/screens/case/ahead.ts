// What a case page would wait for. Call prepareCases() when a case is about to be
// offered; the page then takes the answer that is already on its way. What it returns
// ends it: nothing of this runs on into the next match.
import { econ } from '../../economy/api';
import { prepareScenery } from '../../game/world/prebaked';
import { door } from '../door';

export const cases = door(() => import('./Cases'));

const FRESH_MS = 30_000; // older than that, other pages may have changed it
let ahead: ReturnType<typeof econ.cases> | null = null;
let askedAt = 0;
const fresh = (): boolean => ahead !== null && performance.now() - askedAt < FRESH_MS;
export function prepareCases(): () => void {
  let wanted = true;
  if (!fresh()) {
    ahead = econ.cases();
    askedAt = performance.now();
  }
  void prepareScenery('nuketown', () => wanted, true);
  void cases.ready().catch(() => {});
  return () => { wanted = false; };
}
export function shopAhead(): ReturnType<typeof econ.cases> {
  const a = fresh() ? ahead! : econ.cases();
  ahead = null; // coins and waiting cases change: asked again next time
  return a;
}
// Coins were spent or earned since: that answer is no longer true.
export function forgetShop(): void {
  ahead = null;
}
