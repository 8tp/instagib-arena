// What pays for a case: what costs nothing first, today's before the ones that keep.
// The page may know less than the server (today's was opened in another tab, or the day
// turned over): then it asks again, and never takes coins for one that was to be free.
import type { CaseInfo, CasePay, CasesResp, OpenCaseResp, Res } from '../../economy/api';

export type Purse = { coins: number; rolls: number; daily: boolean };
export const purseOf = (r: Pick<CasesResp, 'credits' | 'freeRolls' | 'dailyAvailable'>): Purse => ({ coins: r.credits, rolls: r.freeRolls, daily: !!r.dailyAvailable });

type Box = Pick<CaseInfo, 'id' | 'premium'>;
// Free ones are for the usual cases, never for the Vault.
export const waitingFor = (c: Pick<Box, 'premium'>, p: Purse): number => (c.premium ? 0 : p.rolls + (p.daily ? 1 : 0));
export const payWith = (c: Pick<Box, 'premium'>, p: Purse): CasePay => (c.premium ? 'credits' : p.daily ? 'daily' : p.rolls > 0 ? 'roll' : 'credits');

type Server = { cases: () => Promise<Res<CasesResp>>; openCase: (id: Box['id'], pay: CasePay) => Promise<Res<OpenCaseResp>> };

// Opens one and keeps `p` true to what the server says.
export async function openWith(c: Box, p: Purse, server: Server): Promise<Res<OpenCaseResp>> {
  let pay = payWith(c, p);
  let r = await server.openCase(c.id, pay);
  if (!r.ok) {
    const now = await server.cases();
    if (now.ok) Object.assign(p, purseOf(now));
    if (r.reason === 'daily_used') p.daily = false;
    if (r.reason === 'no_rolls') p.rolls = 0;
    const next = payWith(c, p);
    const gone = r.reason === 'daily_used' || r.reason === 'no_rolls'; // (after a lost answer it may have opened)
    if (gone && next !== 'credits' && next !== pay) r = await server.openCase(c.id, (pay = next));
  }
  if (r.ok) Object.assign(p, { coins: r.credits, rolls: r.freeRolls, daily: p.daily && pay !== 'daily' });
  return r;
}
