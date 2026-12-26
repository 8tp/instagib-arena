// What the large picture says about one copy: how often it changed hands, and for what it
// was last sold. Asked once.
import { econ } from '../../economy/api';

export type Facts = { trades: number; last: number | null };
const known = new Map<string, Promise<Facts | null>>();
const ask = async (uid: string): Promise<Facts | null> => {
  const r = await econ.hubItem(uid);
  return r.ok ? { trades: r.trades, last: r.last?.price ?? null } : null;
};
export function factsOf(uid: string): Promise<Facts | null> {
  let f = known.get(uid);
  if (!f) {
    f = ask(uid);
    known.set(uid, f);
    void f.then((x) => { if (!x) known.delete(uid); });
  }
  return f;
}
export const forgetFacts = (uids: readonly string[]): void => uids.forEach((u) => known.delete(u)); // it changed hands
export const knowFacts = (uid: string, f: Facts): void => void known.set(uid, Promise.resolve(f)); // the lab
