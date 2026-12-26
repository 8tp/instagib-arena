// A stand-in for Cloudflare's mail address, and people with a browser each.
import { randomBytes, scryptSync } from 'node:crypto';
import { createServer } from 'node:http';
import { ORIGIN, pause, until, type TestServer } from './server';

export type Sent = { to: string; subject: string; text: string; html: string };
export type MailBox = { env: Record<string, string>; sent: Sent[]; status: number; to: (address: string, n?: number) => Promise<Sent[]>; quiet: () => Promise<void>; close: () => void };
export async function mailBox(): Promise<MailBox> {
  const sent: Sent[] = [];
  const api = createServer((req, res) => {
    let s = '';
    req.on('data', (d) => { s += d; });
    req.on('end', () => {
      const m = JSON.parse(s) as Sent;
      const good = box.status === 200;
      if (good) sent.push(m);
      res.writeHead(box.status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ success: good, errors: good ? [] : [{ code: 10004, message: `no mail for ${m.to}` }], result: good ? { delivered: [m.to] } : null }));
    });
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  api.unref(); // if the game's server never starts, the test fails and does not wait for this one
  const box: MailBox = {
    env: { NODE_ENV: 'test', EMAIL_API: `http://127.0.0.1:${(api.address() as { port: number }).port}`, EMAIL_ACCOUNT: 'a'.repeat(32), EMAIL_TOKEN: 'secret-token-for-the-test-0123456789', TRUST_PROXY_HOPS: '1' },
    sent,
    status: 200,
    to: (address, n = 1) => until(`${n} mail(s)`, () => { const all = sent.filter((m) => m.to === address); return all.length >= n && all; }),
    quiet: () => pause(250), // long enough for a mail that should not come
    close: () => { api.closeAllConnections(); api.close(); },
  };
  return box;
}

export const tokensIn = (m: Sent): string[] => [...m.text.matchAll(/\/reset#([A-Za-z0-9_-]{43})(?![\w-])/g)].map((x) => x[1]);

let seat = 0;
export type Browser = { cookie: string; ip: string; get: (path: string) => Promise<Reply>; post: (path: string, body: object) => Promise<Reply> };
export type Reply = { status: number; body: any; headers: Headers; ms: number };
export function browser(server: () => TestServer, ip = `198.51.${100 + (++seat >> 8)}.${seat & 255}`): Browser {
  const ask = async (path: string, init: RequestInit): Promise<Reply> => {
    const t0 = performance.now();
    const r = await fetch(`${server().http}/api${path}`, { ...init, headers: { ...init.headers, 'X-Forwarded-For': b.ip, ...(b.cookie && { Cookie: `igsession=${b.cookie}` }) } });
    const ms = performance.now() - t0;
    const set = /igsession=([^;]*)/.exec(r.headers.get('set-cookie') ?? '');
    if (set) b.cookie = set[1];
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers, ms };
  };
  const b: Browser = {
    cookie: '',
    ip,
    get: (path) => ask(path, {}),
    post: (path, body) => ask(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify(body) }),
  };
  return b;
}

// An account with a password that works, straight into the database.
export async function person(name: string, password: string, email: string | null): Promise<string> {
  const db = await import('../../server/db');
  const id = `id-${name.toLowerCase()}`;
  const pwSalt = randomBytes(16).toString('hex');
  db.createUser({ id, username: name, usernameLower: name.toLowerCase(), pwHash: password && scryptSync(password, pwSalt, 64).toString('hex'), pwSalt, email, createdAt: Date.now() });
  return id;
}
