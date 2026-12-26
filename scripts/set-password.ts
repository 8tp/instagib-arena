// Sets the password of one account, on the server itself: the way back in for an
// admin, who gets no link by mail (server/password-reset.ts).
//
//   node --import tsx scripts/set-password.ts <name>
//
// The password is typed after that, unseen, or comes through standard input. Never
// as an argument: those end up in the shell's history and the list of processes.
//
// Safe while the server runs; the database is found the way the server finds it
// (DATABASE_PATH, or DATA_DIR). Every session of the account ends. A match that is
// open on it goes on until it is left: the running server isn't told.

import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import Database from 'better-sqlite3';

const fail = (message: string): never => {
  console.error(`[password] FAILED: ${message}`);
  process.exit(1);
};

// In a terminal readline does the echo, and here it writes to nowhere.
async function readPassword(): Promise<string> {
  const terminal = process.stdin.isTTY === true;
  const lines = createInterface({ input: process.stdin, output: new Writable({ write: (_chunk, _enc, done) => done() }), terminal });
  if (terminal) process.stderr.write('New password: ');
  try {
    for await (const line of lines) return line;
    return '';
  } finally {
    if (terminal) process.stderr.write('\n');
  }
}

if (process.argv.length !== 3) fail('usage: set-password.ts <name>, and the password through standard input');
const file = path.resolve(process.env.DATABASE_PATH || path.join(process.env.DATA_DIR || 'data', 'instagib.sqlite'));
if (!existsSync(file)) fail(`no database at ${file}`);
const db = new Database(file, { fileMustExist: true });
db.pragma('busy_timeout = 10000');
db.pragma('secure_delete = ON'); // as the server does: the old hash doesn't stay in the file

const account = db.prepare('SELECT id, username FROM instagib_users WHERE username_lower = ? AND is_guest = 0').get(process.argv[2].toLowerCase()) as { id: string; username: string } | undefined;
if (!account) fail('no account with that name');
const { id, username } = account!;
const password = await readPassword();
if (password.length < 6 || password.length > 200) fail('a password has 6 to 200 characters');

// As hashPw in server/auth.ts does it; tests/set-password.test.ts signs in with it.
const salt = randomBytes(16).toString('hex');
const hash = scryptSync(password, salt, 64).toString('hex');
try {
  const ended = db.transaction(() => {
    if (db.prepare('UPDATE instagib_users SET pw_hash = ?, pw_salt = ? WHERE id = ?').run(hash, salt, id).changes !== 1) throw new Error('the account is gone');
    db.prepare('DELETE FROM instagib_password_links WHERE user_id = ?').run(id);
    db.prepare(`INSERT INTO instagib_audit (ts, event, actor_id, actor_name, detail) VALUES (?, 'password.reset', ?, ?, '{"from":"script"}')`).run(Date.now(), id, username);
    return db.prepare('DELETE FROM instagib_sessions WHERE user_id = ?').run(id).changes;
  }).immediate();
  db.close();
  console.log(`[password] set. Sessions ended: ${ended}`);
  process.exit(0); // an open terminal would keep it waiting
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}
