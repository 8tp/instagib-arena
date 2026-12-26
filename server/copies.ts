// A copy of the whole database, made before a change that can't be undone. It holds
// what players have deleted since, so it has an end: the date is in its name, and it
// goes by itself, two weeks after it was made. Only files with such a name are touched.

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const COPY_DAYS = 14;
const DAY_MS = 86_400_000;
const COPY = /^instagib-before-[a-z0-9-]+-until-(\d{4}-\d{2}-\d{2})\.sqlite$/;

// Holds the server up while it writes: only before it takes connections.
export function copyBefore(sqlite: Database.Database, what: string, now = Date.now()): string {
  const folder = path.dirname(sqlite.name);
  const file = path.join(folder, `instagib-before-${what}-until-${new Date(now + COPY_DAYS * DAY_MS).toISOString().slice(0, 10)}.sqlite`);
  const temp = path.join(folder, `.instagib-before-${what}.tmp`);
  // A start interrupted during VACUUM must never leave a finished-looking copy.
  fs.rmSync(temp, { force: true });
  const { bavail, bsize } = fs.statfsSync(folder);
  const pages = sqlite.pragma('page_count', { simple: true }) as number;
  const size = sqlite.pragma('page_size', { simple: true }) as number;
  if (bavail * bsize < pages * size) throw new Error('Not enough free space for the database copy');
  try {
    fs.closeSync(fs.openSync(temp, 'wx', 0o600));
    sqlite.prepare('VACUUM INTO ?').run(temp);
    if (fs.existsSync(file)) throw new Error(`${path.basename(file)} is there already`); // never replace an earlier copy
    fs.renameSync(temp, file);
    return file;
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function beforeV2(sqlite: Database.Database): void {
  if (process.env.SKIP_COPY === '1') return;
  const table = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?");
  if (!table.get('instagib_users') || !sqlite.prepare('SELECT 1 FROM instagib_users LIMIT 1').get()) return;
  if (table.get('instagib_meta') && sqlite.prepare("SELECT 1 FROM instagib_meta WHERE k = 'letter_v2_at'").get()) return;
  try {
    const folder = path.dirname(sqlite.name);
    // A previous start may have stopped between the copy and the release letter.
    const earlier = fs.readdirSync(folder).find((name) => name.startsWith('instagib-before-v2-until-') && COPY.test(name));
    if (earlier) {
      const copy = new Database(path.join(folder, earlier), { readonly: true });
      try {
        if (!copy.prepare('SELECT 1 FROM instagib_users LIMIT 1').get()) throw new Error('The pre-v2 copy has no accounts');
      } finally { copy.close(); }
      return;
    }
    console.log(`[startup] saved ${copyBefore(sqlite, 'v2')}`);
  } catch (cause) {
    throw new Error('Cannot save the pre-v2 database copy. Check disk space and permissions. Set SKIP_COPY=1 to proceed without a copy.', { cause });
  }
}

export function dropOldCopies(databasePath: string, now = Date.now()): void {
  const folder = path.dirname(databasePath);
  const today = new Date(now).toISOString().slice(0, 10);
  for (const name of fs.readdirSync(folder)) {
    const until = COPY.exec(name)?.[1];
    if (!until || until >= today) continue;
    fs.rmSync(path.join(folder, name));
    console.log(`[privacy] ${name} deleted`);
  }
}
