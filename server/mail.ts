// Mail to players, through Cloudflare Email Sending's REST API. Two kinds only: a
// link to set a new password, and a note that an account's email was changed.
//
// No address, link or token is ever logged: a line here says what kind of mail it
// was and which numbers Cloudflare answered with. The metrics count mails, too,
// without saying whose they were.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Statement } from 'better-sqlite3';
import { logEventLater } from './db';
import { databasePath, sqlite } from './sqlite';

const API = 'https://api.cloudflare.com/client/v4';
const DAY_MS = 86_400_000;
const TIME_LIMIT_MS = 10_000;
const TRY_AGAIN_MS = 3_000;

// ── Settings ─────────────────────────────────────────────────────────────────
export type MailSettings = {
  how: 'send' | 'file' | 'off'; // file: development, nothing leaves the computer
  missing: string[]; // why it is off
  url: string;
  token: string;
  from: string; // people write back to it, so the game shows it as the support address
  site: string; // where the links lead. From here only: a Host header can be forged
  perDay: number;
};
export function mailSettings(env: NodeJS.ProcessEnv): MailSettings {
  const production = env.NODE_ENV === 'production';
  const account = env.EMAIL_ACCOUNT?.trim() ?? '';
  const token = env.EMAIL_TOKEN?.trim() ?? '';
  const base = (!production && env.EMAIL_API) || API;
  const perDay = Number(env.EMAIL_PER_DAY || 300);
  const missing = [
    !/^[0-9a-f]{32}$/i.test(account) && 'EMAIL_ACCOUNT',
    !/^\S{20,}$/.test(token) && 'EMAIL_TOKEN',
    production && !env.APP_BASE_URL?.startsWith('https://') && 'APP_BASE_URL',
  ].filter((x) => x !== false);
  return {
    how: missing.length === 0 ? 'send' : production ? 'off' : 'file',
    missing,
    url: `${base}/accounts/${account}/email/sending/send`,
    token,
    from: env.EMAIL_FROM?.trim() || 'support@instagib.win',
    site: env.APP_BASE_URL ? new URL(env.APP_BASE_URL).origin : 'http://localhost:5173',
    perDay: Number.isInteger(perDay) && perDay >= 0 ? perDay : 300,
  };
}
export const mail = mailSettings(process.env);
if (mail.how === 'off') console.log(`[mail] off: no ${mail.missing.join(', ')}`);

// ── How many ─────────────────────────────────────────────────────────────────
// The account the mails go out from has one limit for everything that uses it, so
// the game keeps to a share of it. A restart doesn't start the day over.
const countStmt = `SELECT COUNT(*) FROM instagib_audit WHERE event = 'mail' AND ts >= ?`;
let day = -1;
let today = 0;
function sentToday(now: number): number {
  const d = Math.floor(now / DAY_MS);
  if (d !== day) {
    today = sqlite.prepare(countStmt).pluck().get(d * DAY_MS) as number;
    day = d;
  }
  return today;
}
export const mailLeft = (now = Date.now()): boolean => sentToday(now) < mail.perDay;

export type MailDay = { date: string; sent: number; bounced: number; failed: number };
let perDayStmt: Statement | null = null;
export function mailMetrics(days: number, now = Date.now()): { today: number; perDay: number; on: boolean; days: MailDay[] } {
  perDayStmt ??= sqlite.prepare(
    `SELECT CAST(ts/${DAY_MS} AS INTEGER) AS d, json_extract(detail, '$.result') AS result, COUNT(*) AS n
       FROM instagib_audit WHERE event = 'mail' AND ts >= ? GROUP BY d, result ORDER BY d`,
  );
  const from = (Math.floor(now / DAY_MS) - Math.max(1, Math.min(90, days)) + 1) * DAY_MS;
  const byDay = new Map<number, MailDay>();
  for (const r of perDayStmt.all(from) as { d: number; result: Exclude<Result, 'full' | 'off'>; n: number }[]) {
    const row = byDay.get(r.d) ?? { date: new Date(r.d * DAY_MS).toISOString().slice(0, 10), sent: 0, bounced: 0, failed: 0 };
    row[r.result] = r.n;
    byDay.set(r.d, row);
  }
  return { today: sentToday(now), perDay: mail.perDay, on: mail.how !== 'off', days: [...byDay.values()] };
}

// ── Sending ──────────────────────────────────────────────────────────────────
export type Mail = { kind: 'reset' | 'email-changed'; to: string; subject: string; text: string; html: string };
export type Result = 'sent' | 'bounced' | 'failed' | 'full' | 'off';

type Answer = {
  success?: boolean;
  errors?: { code?: unknown }[];
  result?: { delivered?: unknown[]; queued?: unknown[]; permanent_bounces?: unknown[]; suppressed_recipients?: unknown[] } | null;
};
// The street with the game's name on it, at the top of every mail. It travels inside the
// mail: nothing is loaded when one is opened, and Outlook shows it without asking.
const PICTURE = path.join(process.cwd(), 'server/mail.jpg');
const picture = existsSync(PICTURE) ? readFileSync(PICTURE).toString('base64') : null;
const attachments = picture ? [{ content: picture, filename: 'instagib.jpg', type: 'image/jpeg', disposition: 'inline', content_id: 'top' }] : undefined;

// `why`: numbers only. Cloudflare's own words could repeat the address.
type Try = { result: 'sent' | 'bounced' | 'failed' | 'busy'; why: string };
async function post(m: Mail, s: MailSettings): Promise<Try> {
  let status = 0;
  try {
    const r = await fetch(s.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: m.to, from: { address: s.from, name: 'Instagib Arena' }, reply_to: s.from, subject: m.subject, text: m.text, html: m.html, attachments }),
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
      redirect: 'error', // never carry the token anywhere else
    });
    status = r.status;
    const a = (await r.json().catch(() => ({}))) as Answer;
    const codes = (a.errors ?? []).map((e) => Number(e.code)).filter(Number.isFinite);
    const why = [status, ...codes].join(' ');
    if (r.ok && a.success) {
      const reached = (a.result?.delivered?.length ?? 0) + (a.result?.queued?.length ?? 0) > 0;
      const refused = (a.result?.permanent_bounces?.length ?? 0) + (a.result?.suppressed_recipients?.length ?? 0) > 0;
      return { result: refused && !reached ? 'bounced' : 'sent', why };
    }
    if (codes.includes(10205)) return { result: 'bounced', why }; // on Cloudflare's list of dead addresses
    return { result: status === 429 || status === 409 || status >= 500 ? 'busy' : 'failed', why };
  } catch (err) {
    // No answer, or none in time. The error itself may quote the request.
    return { result: 'busy', why: status ? `${status} cut off` : err instanceof Error && err.name === 'TimeoutError' ? 'no answer in time' : 'no connection' };
  }
}

export async function deliver(m: Mail, s: MailSettings, wait = TRY_AGAIN_MS): Promise<{ result: 'sent' | 'bounced' | 'failed'; why: string }> {
  let t = await post(m, s);
  if (t.result === 'busy') {
    await new Promise((resolve) => setTimeout(resolve, wait));
    t = await post(m, s);
  }
  return { result: t.result === 'busy' ? 'failed' : t.result, why: t.why };
}

function toFile(m: Mail): void {
  const dir = path.join(path.dirname(databasePath), 'mail');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${m.kind}`);
  appendFileSync(`${file}.txt`, `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}`, { mode: 0o600 });
  appendFileSync(`${file}.html`, m.html.replace('cid:top', `data:image/jpeg;base64,${picture}`), { mode: 0o600 });
  console.log(`[mail] ${m.kind}: in ${dir}`);
}

export async function sendMail(m: Mail): Promise<Result> {
  if (mail.how === 'off') return 'off';
  if (!mailLeft()) {
    console.error(`[mail] ${m.kind} not sent: ${mail.perDay} today already (EMAIL_PER_DAY)`);
    return 'full';
  }
  today++; // before the answer, or several at once would go over the limit
  let result: 'sent' | 'bounced' | 'failed' = 'sent';
  if (mail.how === 'file') toFile(m);
  else {
    const done = await deliver(m, mail);
    result = done.result;
    if (result !== 'sent') console.error(`[mail] ${m.kind} ${result}: ${done.why}`);
  }
  logEventLater({ event: 'mail', detail: { kind: m.kind, result } });
  return result;
}

// ── The words ────────────────────────────────────────────────────────────────
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// The narrow heavy letters each system has: Apple's, Android's, Windows'.
const FACE = `font-family:'Avenir Next Condensed','sans-serif-condensed','Arial Narrow',Arial,Helvetica,sans-serif;font-weight:800;`;
// The game's colors (src/kit/tokens.css). Tables and inline styles, because that is
// what mail programs understand; the <!--[if mso]> parts are for Outlook on Windows.
const top = picture
  ? `<img src="cid:top" width="480" alt="Instagib Arena" style="${FACE}display:block;width:100%;height:auto;border:0;border-radius:8px 8px 0 0;font-size:30px;line-height:60px;color:#ffc71f;">`
  : `<div style="${FACE}padding:0 0 20px;font-size:30px;line-height:34px;color:#ffc71f;">Instagib Arena</div>`;
const page = (rows: string[]): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><title>Instagib Arena</title>
<style>:root{color-scheme:light only}@media (max-width:480px){.out{padding:0 0 28px!important}.in{padding:26px 22px 24px!important}.top img,.in{border-radius:0!important}.foot{padding-left:22px!important}}</style></head>
<body style="margin:0;padding:0;background:#2e183c;" bgcolor="#2e183c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#2e183c" style="background:#2e183c;"><tr><td class="out" align="center" style="padding:36px 16px;">
<!--[if mso]><table role="presentation" width="480" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td class="top" style="font-size:0;line-height:0;">${top}</td></tr>
<tr><td class="in" bgcolor="#fbf0dc" style="background:#fbf0dc;border-radius:0 0 8px 8px;border-bottom:7px solid #d8c6a4;padding:30px 34px 28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows.join('\n')}
</table>
</td></tr>
<tr><td class="foot" style="${FACE}padding:18px 0 0 34px;font-size:17px;line-height:22px;"><a href="${esc(mail.site)}" style="color:#ffc71f;text-decoration:none;">${esc(new URL(mail.site).host)}</a></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>
`;
const big = (s: string): string => `<tr><td style="${FACE}padding:0 0 16px;font-size:38px;line-height:40px;color:#241630;word-break:break-word;">${esc(s)}</td></tr>`;
const small = (s: string): string => `<tr><td style="${FACE}font-weight:600;padding:0 0 4px;font-size:18px;line-height:24px;color:#5b4766;">${s}</td></tr>`;
const button = (label: string, href: string): string => `<tr><td style="padding:0 0 26px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#ffc71f" style="background:#ffc71f;border-radius:5px;border-bottom:7px solid #c67c00;mso-padding-alt:15px 28px 13px;"><a href="${esc(href)}" style="${FACE}display:inline-block;padding:15px 28px 13px;font-size:23px;line-height:26px;color:#241630;text-decoration:none;">${esc(label)}</a></td></tr></table></td></tr>`;

export function resetMail(to: string, links: { name: string; token: string }[]): Mail {
  const all = links.map((l) => ({ name: l.name, href: `${mail.site}/reset#${l.token}` }));
  return {
    kind: 'reset',
    to,
    subject: all.length === 1 ? `Set a new password for ${all[0].name}` : 'Set a new password',
    text: `${all.map((l) => `${l.name}\nSet a new password: ${l.href}\n`).join('\n')}\n${all.length === 1 ? 'Works' : 'Each works'} for 1 hour.\nDidn't ask? Do nothing.\n\nInstagib Arena\n`,
    html: page([...all.flatMap((l) => [big(l.name), button('Set a new password', l.href)]), small(all.length === 1 ? 'Works for 1 hour.' : 'Each works for 1 hour.'), small(`Didn't ask? Do nothing.`)]),
  };
}

export function emailChangedMail(to: string, name: string, removed: boolean): Mail {
  const what = removed ? 'Your email was removed.' : 'Your email was changed.';
  return {
    kind: 'email-changed',
    to,
    subject: `${name}: ${what.slice(0, -1).toLowerCase()}`,
    text: `${name}\n${what}\n\nNot you? Write to ${mail.from}.\n\nInstagib Arena\n`,
    html: page([big(name), small(`<span style="color:#241630;">${what}</span>`), small(`Not you? Write to <a href="mailto:${esc(mail.from)}" style="color:#241630;">${esc(mail.from)}</a>.`)]),
  };
}
