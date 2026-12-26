// "Did you mean nova@gmail.com?" A hint and never a no: unusual addresses exist.
import { cleanEmail } from '../game/email-address';

// Most players' mail is at one of these.
const OFTEN = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me', 'protonmail.com'];
// Real ones that look like a slip of one of those.
const ALSO_REAL = new Set([...OFTEN, 'mail.com', 'ymail.com', 'email.com', 'gmx.com', 'gmx.net', 'live.com', 'me.com', 'mac.com', 'aol.com', 'outlook.co', 'hotmail.co', 'yahoo.co', 'pm.me']);
const ENDINGS: Record<string, string> = { con: 'com', cmo: 'com', ocm: 'com', vom: 'com', xom: 'com', cim: 'com', com: 'com', comm: 'com', coom: 'com', cpm: 'com', nte: 'net', ney: 'net', ogr: 'org', orh: 'org' };

// How many letters are missing, too many, wrong or swapped.
function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

export function meantEmail(typed: string): string | null {
  const email = cleanEmail(typed);
  if (!email) return null;
  const at = email.lastIndexOf('@');
  const domain = email.slice(at + 1).toLowerCase();
  if (ALSO_REAL.has(domain)) return null;
  const dot = domain.lastIndexOf('.');
  const ending = domain.slice(dot + 1);
  const mended = `${domain.slice(0, dot)}.${Object.hasOwn(ENDINGS, ending) ? ENDINGS[ending] : ending}`;
  const near = OFTEN.find((o) => slips(mended, o) <= (o.length > 9 ? 2 : 1)) ?? mended;
  return near === domain ? null : `${email.slice(0, at)}@${near}`;
}
