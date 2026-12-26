import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startServer, testEnv } from './helpers/server';

testEnv('delete-race');
const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const { createGuest } = await import('../server/guests');
const { deleteAccount } = await import('../server/account-delete');

test('only the same guests still using the released name are renamed', async () => {
  await startServer();
  db.createUser({ id: 'owner', username: 'Taken', usernameLower: 'taken', pwHash: 'x', pwSalt: 'x', email: null, createdAt: Date.now() });
  const [registered, renamed, gone] = Array.from({ length: 3 }, () => createGuest('Taken'));
  const deleting = deleteAccount('owner');
  // No items or careers here. The first slice to yield is the guest scan.
  await new Promise<void>((resolve) => setImmediate(resolve));
  sqlite.prepare('UPDATE instagib_users SET is_guest = 0 WHERE id = ?').run(registered);
  sqlite.prepare("UPDATE instagib_users SET username = 'Other' WHERE id = ?").run(renamed);
  const row = sqlite.prepare('DELETE FROM instagib_users WHERE id = ? RETURNING rowid').pluck().get(gone);
  const replacement = createGuest('Taken');
  assert.equal(sqlite.prepare('SELECT rowid FROM instagib_users WHERE id = ?').pluck().get(replacement), row);
  assert.equal(await deleting, 'ok');
  assert.deepEqual([registered, renamed, replacement].map((id) => db.findUserById(id)?.username), ['Taken', 'Other', 'Taken']);
});
