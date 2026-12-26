// Puts the recorded sound clips where the game reads them: sounds/ (git-ignored,
// served as /sounds). See docs/audio.md.
//
//   npm run sounds -- <folder>             the one with sfx/, voice/, music/ and intro/ in it, or a
//                                          checkout that has them in sounds/ or public/sounds/;
//                                          a trailer.mp4 beside them comes along
//   npm run sounds -- --pack <file.tar.gz> packs sounds/ and prints its checksum
//
// A build asks for them by itself (--if-set) when the environment says where they are:
//   SOUNDS_FROM    a folder, or the https address of that packed file
//   SOUNDS_SHA256  its checksum; an address without one is refused
//   SOUNDS_KEY     sent along as a bearer token, when set
// Nothing set, or anything wrong: says so and leaves what is there. Never fails a build.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const HOME = resolve(process.env.SOUNDS_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'sounds')); // (elsewhere: tests)
const NEW = `${HOME}.new`;
const OURS = /^(CREDITS\.txt|trailer\.mp4|(sfx|music|intro|corner|corner\/music)\/[a-z0-9_-]+\.mp3|voice\/[a-z]+\/([a-z0-9_-]+\.mp3|pack\.json))$/;
const MAX_BYTES = 200e6; // unpacked
const args = process.argv.slice(2);
const quiet = args.includes('--if-set');
const from = args.find((a) => !a.startsWith('--')) ?? process.env.SOUNDS_FROM;
const files = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }) : []).map((f) => String(f).replaceAll('\\', '/')).filter((f) => OURS.test(f)).sort();
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const put = (f, bytes) => {
  mkdirSync(dirname(join(NEW, f)), { recursive: true });
  writeFileSync(join(NEW, f), bytes);
};

function copyFolder(root) {
  const dir = [root, join(root, 'sounds'), join(root, 'public/sounds')].find((d) => existsSync(join(d, 'sfx')) && existsSync(join(d, 'voice')));
  if (!dir) throw new Error(`no sfx/ and voice/ in ${root}`);
  if (resolve(dir) === HOME) throw new Error('that is the folder they go to');
  for (const f of files(dir)) cpSync(join(dir, f), join(NEW, f));
}

async function download(address) {
  const want = process.env.SOUNDS_SHA256?.trim().toLowerCase();
  if (!want) throw new Error('SOUNDS_SHA256 is not set');
  const r = await fetch(address, {
    headers: process.env.SOUNDS_KEY ? { Authorization: `Bearer ${process.env.SOUNDS_KEY}` } : {},
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`the address answered ${r.status}`);
  const packed = Buffer.from(await r.arrayBuffer());
  if (sha256(packed) !== want) throw new Error('the checksum is not the expected one');
  unpack(gunzipSync(packed, { maxOutputLength: MAX_BYTES }));
}

// A plain tar: a 512-byte header, the file, padding. Only files named like ours
// are written, so nothing can land anywhere else.
function unpack(tar) {
  const text = (at, n) => tar.toString('utf8', at, at + n).split('\0')[0];
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const size = parseInt(text(at + 124, 12).trim() || '0', 8);
    const name = [text(at + 345, 155), text(at, 100)].filter(Boolean).join('/').replace(/^\.\//, '');
    if ((tar[at + 156] === 0 || tar[at + 156] === 48) && OURS.test(name)) put(name, tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

if (args[0] === '--pack') {
  if (!args[1] || !files(HOME).length) throw new Error('npm run sounds -- --pack <file.tar.gz>, with clips in sounds/');
  execFileSync('tar', ['-czf', resolve(args[1]), '--format', 'ustar', '-C', HOME, ...files(HOME)], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
  console.log(`[sounds] ${files(HOME).length} files packed\nSOUNDS_SHA256=${sha256(readFileSync(args[1]))}`);
} else if (from) {
  rmSync(NEW, { recursive: true, force: true });
  mkdirSync(NEW, { recursive: true });
  try {
    if (/^https?:/.test(from)) await download(from);
    else copyFolder(resolve(from));
    const got = files(NEW).length;
    if (!got) throw new Error('nothing there');
    rmSync(HOME, { recursive: true, force: true }); // the whole set is replaced, never mixed
    renameSync(NEW, HOME);
    console.log(`[sounds] ${got} files in sounds/`);
  } catch (e) {
    rmSync(NEW, { recursive: true, force: true });
    console.warn(`[sounds] not copied: ${e.message}`); // never the address: it may be private
    if (!quiet) process.exitCode = 1;
  }
} else if (!quiet) {
  console.log(files(HOME).length ? `[sounds] ${files(HOME).length} files in sounds/` : '[sounds] no clips: the game uses its own synthesised ones. npm run sounds -- <folder>');
}
