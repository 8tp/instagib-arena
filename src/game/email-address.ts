// What counts as an email address, the same for the forms and the server.

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const DOMAIN = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;

// The address as they wrote it, without the spaces around it; null: not one.
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim();
  const at = email.lastIndexOf('@');
  if (email.length > 254 || at < 1 || at > 64) return null;
  return LOCAL.test(email.slice(0, at)) && DOMAIN.test(email.slice(at + 1)) ? email : null;
}

// Two spellings of one mailbox. (Addresses are ASCII, like SQLite's lower().)
export const sameEmail = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

// "h…@g….com": enough to know your own again, not enough to read somebody else's.
export function shortEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return `${email[0]}…@${email[at + 1]}…${email.slice(email.lastIndexOf('.'))}`;
}
