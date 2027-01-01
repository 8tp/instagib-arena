// What is out of the desktop game, read from its own update channel: the signed `channel.json`
// the game itself asks for a newer version (docs/RELEASES.md in github.com/8tp/instagib-native).
// So a release shows here by itself, without one of the website.
//
//   APP_CHANNEL_URL    where that file lies
//   APP_CHANNEL_KEYS   the game's public keys, all of them and in the order of `KEYS` in its
//                      engine/update/src/names.rs: a later one ends those before it for good
//   APP_SIGNED=on      Windows and macOS know who made it: the page no longer shows their warnings
//
// Without an address and a key there is no download page, and no button.
//
// Whoever can change that server can change the file, so nothing of it is believed before the
// signature was checked. What the game refuses is refused here too (engine/update/src/channel.rs):
// tests/fixtures/app-channel.json, which the game's own tests write, holds both to it. Two things are
// stricter here: a serial has to fit into a number, and a date has to have a month. An older file,
// signed as it is, does not come back either: the newest one we saw is kept (`inOrder`).

import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { fileFor, INSTALLERS, SYSTEMS, type AppRelease, type AppSizes } from '../src/game/app-release';
import { pluck, q } from './economy';

const LOOK_MS = 10 * 60_000;
// After a look that failed.
const RETRY_MS = 60_000;
const FETCH_MS = 5_000;
/** Nobody knows any more whether it is still to be had: then the page says so. */
const STALE_MS = 60 * 60_000;
const MOST_BYTES = 64 * 1024;
const MOST_PACKAGE = 512 * 1024 * 1024;
const PURPOSE = Buffer.from('instagib update channel 1\n');
const KNOWN = new Set<string>([...SYSTEMS, ...Object.values(INSTALLERS)]);

type Key = { kind: 'ed25519' | 'p256'; id: string; key: KeyObject };

// What stands before the bare key in the form Node reads ("a public key of this kind follows").
const SPKI = { ed25519: '302a300506032b6570032100', p256: '3059301306072a8648ce3d020106082a8648ce3d030107034200' };
// Half the order of P-256: with s there is always a second signature that fits, and only the lower one counts.
const HALF_ORDER = Buffer.from('7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8', 'hex');

export function keysOf(said: string | undefined): Key[] {
  return (said ?? '').split(/[\s,]+/).filter(Boolean).flatMap((text) => {
    const [, ed, point] = /^(?:ed25519:([0-9a-f]{64})|p256:(04[0-9a-f]{128}))$/.exec(text) ?? [];
    const kind = ed ? 'ed25519' : 'p256';
    // As the channel names the key it is signed with.
    const id = ed ? ed.slice(0, 16) : `p256-${point?.slice(2, 18)}`;
    try {
      if (ed || point) return [{ kind, id, key: createPublicKey({ key: Buffer.from(SPKI[kind] + (ed ?? point), 'hex'), format: 'der', type: 'spki' }) } satisfies Key];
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

function must(fine: boolean, why: string): asserts fine {
  if (!fine) throw new Error(why);
}
const isText = (t: unknown): t is string => typeof t === 'string';
const isWhole = (n: unknown, least: number, most: number): n is number => Number.isSafeInteger(n) && (n as number) >= least && (n as number) <= most;
const isName = (t: unknown): t is string => isText(t) && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}$/.test(t);
// Below the channel's own folder: no way up, no other host.
const isPath = (t: unknown): t is string => isText(t) && t.split('/').length <= 4 && t.split('/').every(isName);
const isShort = (lines: unknown) => Array.isArray(lines) && lines.length <= 12 && lines.every((l) => isText(l) && l !== '' && [...l].length <= 240 && !/\p{Cc}/u.test(l));

function versionOf(t: unknown): number[] {
  must(isText(t) && /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(t), 'a version is three numbers');
  return t.split('.').map(Number);
}
const isBefore = (a: number[], b: number[]): boolean => {
  const at = a.findIndex((n, i) => n !== b[i]);
  return at >= 0 && a[at] < b[at];
};

function bytesOf(t: unknown): Buffer {
  const bytes = Buffer.from(isText(t) ? t : '', 'base64');
  must(bytes.length > 0 && bytes.toString('base64') === t, 'it is not a signed file');
  return bytes;
}
// A byte that is no UTF-8 would else pass as a question mark.
const jsonOf = (bytes: Buffer) => JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)) as Record<string, unknown> | null;

/** One that is signed by us and in order. `release`: null while it is paused, or for no system we know. */
export type Channel = { key: string; serial: number; digest: string; release: AppRelease | null };

/** Throws for a file that isn't ours, or that the game wouldn't follow. */
export function readChannel(bytes: Buffer, from: URL, keys: readonly Key[], name = 'public'): Channel {
  must(bytes.length <= MOST_BYTES, 'it is too long');
  const envelope = jsonOf(bytes);
  const [payload, signature] = [bytesOf(envelope?.payload), bytesOf(envelope?.signature)];
  const key = keys.find((k) => k.id === envelope?.keyId);
  must(key !== undefined, 'it is signed with a key we do not know');
  must(signature.length === 64 && verifies(key, Buffer.concat([PURPOSE, payload]), signature), 'the signature is not ours');

  const said = jsonOf(payload);
  must(said?.schema === 1 && said.channel === name, 'it is of another kind');
  const { serial, version, date, notes, share, paused, least = '', keys: leadsTo = [], packages } = said;
  must(isWhole(serial, 1, Number.MAX_SAFE_INTEGER), 'it has no serial');
  must(isText(date) && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date), 'the date is none');
  must(isWhole(share, 0, 100), 'the share is none');
  const { en, ja = [] } = (notes ?? {}) as { en?: unknown; ja?: unknown };
  must(isShort(en) && isShort(ja), 'the notes are too long');
  must(typeof paused === 'boolean', 'nobody can say whether it is paused');
  // For the release tool. Nobody takes a key from there.
  must(Array.isArray(leadsTo) && leadsTo.every(isText), 'its keys are no list');
  const number = versionOf(version);
  must(least === '' || !isBefore(number, versionOf(least)), 'it is itself too old for the server');

  must(Array.isArray(packages) && packages.length >= 1 && packages.length <= 8, 'there are no packages');
  const files: AppRelease['files'] = {};
  const systems = new Set<string>();
  for (const p of packages as (Record<string, unknown> | null)[]) {
    must(isName(p?.system), 'a system has a strange name');
    must(isPath(p.path), 'a package lies somewhere else');
    must(isWhole(p.size, 1, MOST_PACKAGE), 'a package has a strange size');
    must(isText(p.build) && /^[0-9a-fA-F]{7,40}$/.test(p.build), 'a package has no build');
    must(isText(p.sha256) && /^[0-9a-f]{64}$/.test(p.sha256), 'a package has no SHA-256');
    must(!systems.has(p.system), 'one package for each system');
    systems.add(p.system);
    if (KNOWN.has(p.system)) files[p.system] = { url: new URL(p.path, from).href, size: p.size, sha256: p.sha256 };
  }
  const release = !paused && Object.keys(files).length ? { version: version as string, date, files } : null;
  return { key: key.id, serial, digest: createHash('sha256').update(payload).digest('hex'), release };
}

// ── Which one is the newest ──────────────────────────────────────────────────
type Seen = Pick<Channel, 'key' | 'serial' | 'digest'>;

/** The newest file we saw. It counts from the moment it is known, a pause above all, and is kept in
 *  the database, so that a new start of the server forgets nothing. What the database does not take
 *  is offered to it again with the next look. */
export function memory() {
  const at = `k = 'app_channel'`;
  let seen: Seen | null = null;
  let saved: Seen | null = null;
  let damaged = false;
  try {
    const said = pluck(`SELECT v FROM instagib_meta WHERE ${at}`).get() as string | undefined;
    const { key, serial, digest } = (said === undefined ? {} : JSON.parse(said)) as Partial<Seen>;
    if (said !== undefined) {
      must(isText(key) && isWhole(serial, 1, Number.MAX_SAFE_INTEGER) && isText(digest), 'it is not what we wrote');
      saved = seen = { key, serial, digest };
    }
  } catch (e) {
    // An older file would pass for the newest one. Somebody has to look at it.
    damaged = true;
    console.error(`[app] no download page's files: nobody can say which channel was the last (instagib_meta, ${at}):`, e);
  }

  return {
    /** There was something before, whatever it was. */
    ever: () => damaged || seen !== null,
    /** As in the game: a later key ends those before it, whatever their serials, and under one key
     *  the serial only rises. Throws for one that comes after another one. */
    inOrder({ key, serial, digest }: Channel, keys: readonly Key[]): void {
      must(!damaged, 'nobody can say which one was the last');
      const rank = (id: string) => keys.findIndex((k) => k.id === id);
      if (seen) {
        // Which keys that one has ended, only the longer list knew.
        must(rank(seen.key) >= 0, 'APP_CHANNEL_KEYS lacks the key of the last one');
        const ahead = rank(key) - rank(seen.key);
        must(ahead >= 0, 'its key was followed by another one');
        must(ahead > 0 || serial >= seen.serial, 'it is older than the one before');
        must(ahead > 0 || serial > seen.serial || digest === seen.digest, 'two of them have one number');
      }
      seen = { key, serial, digest };
    },
    save(): void {
      if (!seen || (seen.key === saved?.key && seen.serial === saved.serial && seen.digest === saved.digest)) return;
      q(`INSERT INTO instagib_meta (k, v) VALUES ('app_channel', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v`).run(JSON.stringify(seen));
      saved = seen;
    },
  };
}

// ── Where it lies ────────────────────────────────────────────────────────────
function addressOf(said: string | undefined): URL | null {
  try {
    const url = new URL(said?.trim() ?? '');
    if (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) return url; // or a trial on this machine
  } catch {
    // None.
  }
  return null;
}

/** Null, and one line in the log if half of it is there. */
export function placeOf(env: NodeJS.ProcessEnv): { from: URL; keys: readonly Key[] } | null {
  const [url, said] = [env.APP_CHANNEL_URL?.trim(), env.APP_CHANNEL_KEYS?.trim()];
  if (!url && !said) return null;
  const [from, keys] = [addressOf(url), keysOf(said)];
  if (from && keys.length) return { from, keys };
  console.warn(`[app] no download page: ${from ? 'APP_CHANNEL_KEYS holds no key' : 'APP_CHANNEL_URL is no https address'}`);
  return null;
}

const place = placeOf(process.env);
export const appOffered = place !== null;
export const appSigned = process.env.APP_SIGNED?.trim().toLowerCase() === 'on';

// Read once, when the first file has come: this module is there before the tables are.
let kept: ReturnType<typeof memory> | null = null;
const seen = () => (kept ??= memory());
let last: { release: AppRelease | null; at: number } | null = null;
let next = 0;

async function fetched(url: URL): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_MS), redirect: 'error' });
  if (res.status !== 200 || !res.body) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status}`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early ends the answer too.
  for await (const part of res.body) {
    size += part.length;
    must(size <= MOST_BYTES, 'it is too long');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Looks what is out. Never throws: one that was good before still counts, for a while. */
export async function look(): Promise<void> {
  if (!place) return;
  let wait = RETRY_MS;
  try {
    const channel = readChannel(await fetched(place.from), place.from, place.keys);
    seen().inOrder(channel, place.keys);
    last = { release: channel.release, at: Date.now() };
    seen().save();
    wait = LOOK_MS;
  } catch (e) {
    console.warn('[app] the channel of the desktop game:', e instanceof Error ? e.message : e);
  }
  next = Date.now() + wait;
}

// The server looks by itself, so nobody who visits has to wait for another host, but for those
// who come in the first moment.
const first = look();
if (place) {
  const again = (): void => void setTimeout(() => void look().then(again), Math.max(0, next - Date.now())).unref();
  void first.then(again);
}

/** `release`: what is out. Else `ever` says whether there was something to have before.
 *  `keep`: how many seconds somebody may go by it. */
export type Out = { release: AppRelease | null; ever: boolean; keep: number };
const current = (): AppRelease | null => (last && Date.now() - last.at < STALE_MS ? last.release : null);
export async function appRelease(): Promise<Out> {
  await first;
  const release = current();
  // Not beyond the moment in which nobody would offer it any more.
  const until = Math.min(next, release && last ? last.at + STALE_MS : Infinity);
  return { release, ever: seen().ever(), keep: Math.min(300, Math.max(0, Math.floor((until - Date.now()) / 1000))) };
}

/** For the button on the front page, beside how many play: how large it is for each system. Nothing while nothing is out. */
export function appSizes(): AppSizes | undefined {
  const release = current();
  return release ? Object.fromEntries(SYSTEMS.flatMap((s) => { const file = fileFor(release, s); return file ? [[s, file.size]] : []; })) : undefined;
}
