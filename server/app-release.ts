// What is out of the desktop game, read from its own update channel: the signed `channel.json`
// the game itself asks for a newer version (docs/RELEASES.md in github.com/8tp/instagib-native).
// So a release shows here by itself, without one of the website.
//
//   APP_CHANNEL_URL    where that file lies. Unset: there is no download page, and no button.
//   APP_CHANNEL_KEYS   the game's public keys as in engine/update/src/names.rs, `p256:04…` and
//                      `ed25519:…`. Without them nothing counts.
//   APP_SIGNED=on      Windows and macOS know who made it: the page no longer shows their warnings.
//
// Whoever can change that server can change the file, so nothing of it is believed before the
// signature was checked, and a file that lies anywhere but beside the channel is refused.

import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import type { Request, Response } from 'express';
import { INSTALLERS, SYSTEMS, type AppRelease } from '../src/game/app-release';

const KEEP_MS = 10 * 60_000;
// After one that failed: not hammered, and not left for ten minutes.
const RETRY_MS = 60_000;
const FETCH_MS = 5_000;
// As the game has them (engine/update/src/channel.rs).
const MOST_BYTES = 64 * 1024;
const MOST_PACKAGE = 512 * 1024 * 1024;
const PURPOSE = Buffer.from('instagib update channel 1\n');
const KNOWN = new Set<string>([...SYSTEMS, ...Object.values(INSTALLERS)]);

type Key = { kind: 'ed25519' | 'p256'; key: KeyObject };

// What stands before the bare key in the form Node reads ("a public key of this kind follows").
const SPKI = { ed25519: '302a300506032b6570032100', p256: '3059301306072a8648ce3d020106082a8648ce3d030107034200' };
// Half the order of P-256: with s there is always a second signature that fits, and only the lower one counts.
const HALF_ORDER = Buffer.from('7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8', 'hex');

export function keysOf(said: string | undefined): Key[] {
  return (said ?? '').split(/[\s,]+/).filter(Boolean).flatMap((text) => {
    const [, ed, point] = /^(?:ed25519:([0-9a-f]{64})|p256:(04[0-9a-f]{128}))$/i.exec(text) ?? [];
    const kind = ed ? 'ed25519' : 'p256';
    try {
      if (ed || point) return [{ kind, key: createPublicKey({ key: Buffer.from(SPKI[kind] + (ed ?? point), 'hex'), format: 'der', type: 'spki' }) } satisfies Key];
    } catch {
      // A point that is on no curve is no key.
    }
    console.warn('[app] APP_CHANNEL_KEYS holds something that is no key: left out');
    return [];
  });
}

function verifies({ kind, key }: Key, signed: Buffer, signature: Buffer): boolean {
  if (kind === 'ed25519') return verify(null, signed, key, signature);
  return signature.compare(HALF_ORDER, 0, 32, 32, 64) <= 0 && verify('sha256', signed, { key, dsaEncoding: 'ieee-p1363' }, signature);
}

const isName = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}$/.test(t);
const isPath = (t: unknown): t is string => typeof t === 'string' && t.split('/').length <= 4 && t.split('/').every(isName);

/** What the file says is out; null while the release is paused. Throws for a file that isn't ours or in order. */
export function readChannel(bytes: Buffer, from: URL, keys: readonly Key[]): AppRelease | null {
  const must = (fine: boolean, why: string) => { if (!fine) throw new Error(why); };
  must(bytes.length <= MOST_BYTES, 'it is too long');
  const envelope = JSON.parse(bytes.toString('utf8')) as { payload?: unknown; signature?: unknown };
  const [payload, signature] = [envelope?.payload, envelope?.signature].map((t) => Buffer.from(typeof t === 'string' ? t : '', 'base64'));
  must(signature.length === 64 && keys.some((k) => verifies(k, Buffer.concat([PURPOSE, payload]), signature)), 'the signature is not ours');
  const said = JSON.parse(payload.toString('utf8')) as Record<string, unknown>;
  const { schema, channel, version, date, paused, packages } = said;
  must(schema === 1 && channel === 'public', 'it is of another kind');
  if (typeof version !== 'string' || !/^\d{1,4}\.\d{1,4}\.\d{1,5}$/.test(version)) throw new Error('the version is none');
  if (typeof date !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) throw new Error('the date is none');
  if (!Array.isArray(packages) || packages.length > 8) throw new Error('there are no packages');
  const files: AppRelease['files'] = {};
  for (const p of packages as Record<string, unknown>[]) {
    if (typeof p?.system !== 'string' || !KNOWN.has(p.system)) continue;
    if (!isPath(p.path)) throw new Error('a package lies somewhere else');
    if (!Number.isSafeInteger(p.size) || (p.size as number) < 1 || (p.size as number) > MOST_PACKAGE) throw new Error('a package has a strange size');
    files[p.system] = { url: new URL(p.path, from).href, size: p.size as number };
  }
  return paused === false && Object.keys(files).length ? { version, date, files } : null;
}

function addressOf(said: string | undefined): URL | null {
  if (!said?.trim()) return null;
  try {
    const url = new URL(said.trim());
    if (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) return url; // or a trial on this machine
  } catch {
    // Told below.
  }
  console.warn('[app] APP_CHANNEL_URL is no https address: no download page');
  return null;
}

const from = addressOf(process.env.APP_CHANNEL_URL);
const keys = from ? keysOf(process.env.APP_CHANNEL_KEYS) : [];
export const appOffered = from !== null;
export const appSigned = process.env.APP_SIGNED?.trim().toLowerCase() === 'on';

let last: AppRelease | null = null;
let next = 0;
let asking: Promise<void> | null = null;

async function ask(url: URL): Promise<void> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_MS), redirect: 'error' });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      if (size > MOST_BYTES) throw new Error('it is too long');
      parts.push(part);
    }
    last = readChannel(Buffer.concat(parts), url, keys);
    next = Date.now() + KEEP_MS;
  } catch (e) {
    // One that was good before still counts.
    next = Date.now() + RETRY_MS;
    console.warn('[app] the channel of the desktop game:', e instanceof Error ? e.message : e);
  }
}

/** What is out, or null: nothing yet, or nobody can say. Never throws. */
export async function appRelease(): Promise<AppRelease | null> {
  if (!from) return null;
  if (Date.now() >= next) asking ??= ask(from).finally(() => { asking = null; });
  // Only who comes first waits for it.
  if (asking && !last) await asking;
  return last;
}

/** /api/app-release, for the button on the front page. {}: nothing is out. */
export async function tellAppRelease(_req: Request, res: Response): Promise<void> {
  const out = await appRelease();
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(out ?? {});
}
