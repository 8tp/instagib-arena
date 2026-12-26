// CASINO: where the games hall and the case battles are open. `all`, also without a word:
// everywhere. `site`: on our own page, not for those who play on a portal such as Wavedash.
// `off`: nowhere. A word nobody knows closes too. Read by the server alone, so a restart is
// enough: the browser shows what it is told.
//
// Who is on a portal is told by the Origin of their connection (security.ts): the browser
// writes it, and a page can neither change it nor leave it out. Not by the account: whoever
// has linked Wavedash plays on our own page like everybody else.
export type Where = 'all' | 'site' | 'off';

export function whereOpen(): Where {
  const said = (process.env.CASINO ?? '').trim().toLowerCase() || 'all';
  return said === 'all' || said === 'site' ? said : 'off';
}
export const openFor = (portal: boolean): boolean => whereOpen() === 'all' || (whereOpen() === 'site' && !portal);
