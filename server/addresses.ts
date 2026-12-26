// IP addresses, and how they go again. One is kept for 90 days, to stop cheating
// and spam and to find faults; then it is taken out of the row and the row stays.
// Where nobody is behind a row (no account, no guest of their own) the name they
// typed goes with it, since nothing else would ever delete that. The privacy page
// promises this (docs/privacy-facts.md).
//
// Nothing needs an older address: the limits on requests count minutes and live in
// memory, there are no bans by address, the metrics look back 90 days at most. Only
// an offer that has been on the market for longer loses the check that buyer and
// seller sit behind different addresses.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dropOldErrors } from './browser-errors';
import { dropOldCopies } from './copies';
import './db'; // makes the tables
import './economy';
import { dropOldReports } from './moderation-tables';
import { dropOldMeetings } from './ranked-pairs';
import { databasePath, sqlite } from './sqlite';
import { matchIsLive } from './write-buffer';

export const ADDRESS_DAYS = 90;
const DAY_MS = 86_400_000;

// ── On an offer ──────────────────────────────────────────────────────────────
// There are few enough addresses to try them all, so a plain hash hides nothing.
// The key lies beside the database, not in it: a copy of the database alone tells
// no address. Lose it, and running offers lose the check above.
const KEY_BYTES = 32;
function secretKey(): Buffer {
  const file = path.join(path.dirname(databasePath), 'instagib-net.key');
  try {
    const key = fs.readFileSync(file);
    if (key.length === KEY_BYTES) return key;
  } catch { /* the first start */ }
  const key = randomBytes(KEY_BYTES);
  try {
    fs.writeFileSync(file, key, { mode: 0o600 });
  } catch (err) {
    console.error('[privacy] the key for addresses on offers was not saved', err);
  }
  return key;
}
const key = secretKey();
const plain = (ip: string): string => createHash('sha256').update(`instagib-net:${ip}`).digest('hex').slice(0, 24); // how offers stored it before
const keyed = (hash: string): string => createHmac('sha256', key).update(hash).digest('hex').slice(0, 32);

// '' = unknown, never matches.
export const netHash = (ip: string | undefined): string => (ip ? keyed(plain(ip)) : '');

// ── 90 days ──────────────────────────────────────────────────────────────────
// Each index holds only the rows with something left to clear, so finding them
// stays quick however long the log gets. The queries must say it word for word.
const LOG = `(ip <> '' OR (actor_id = '' AND actor_name <> ''))`;
const FEEDBACK = `(ip <> '' OR (player_id = '' AND (player_name <> '' OR user_agent <> '')))`;
sqlite.exec(`
CREATE INDEX IF NOT EXISTS idx_audit_address ON instagib_audit(ts) WHERE ${LOG};
CREATE INDEX IF NOT EXISTS idx_feedback_address ON instagib_feedback(ts) WHERE ${FEEDBACK};
CREATE INDEX IF NOT EXISTS idx_market_address ON instagib_market(created_at) WHERE seller_net <> '';
`);

export const CLEAR = {
  'log rows': `UPDATE instagib_audit SET ip = '', actor_name = CASE actor_id WHEN '' THEN '' ELSE actor_name END
    WHERE id IN (SELECT id FROM instagib_audit WHERE ${LOG} AND ts < @before ORDER BY ts LIMIT @limit)`,
  feedback: `UPDATE instagib_feedback SET ip = '', player_name = CASE player_id WHEN '' THEN '' ELSE player_name END,
      user_agent = CASE player_id WHEN '' THEN '' ELSE user_agent END
    WHERE id IN (SELECT id FROM instagib_feedback WHERE ${FEEDBACK} AND ts < @before ORDER BY ts LIMIT @limit)`,
  offers: `UPDATE instagib_market SET seller_net = ''
    WHERE id IN (SELECT id FROM instagib_market WHERE seller_net <> '' AND created_at < @before ORDER BY created_at LIMIT @limit)`,
  reports: `UPDATE instagib_reports SET reporter_net = '', target_net = ''
    WHERE id IN (SELECT id FROM instagib_reports WHERE (reporter_net <> '' OR target_net <> '') AND at < @before ORDER BY at LIMIT @limit)`,
};

// Offers from before the key, once: running ones keep their check, ended ones need none.
sqlite.transaction(() => {
  sqlite.exec(`UPDATE instagib_market SET seller_net = '' WHERE seller_net <> '' AND state <> 'active'`);
  const set = sqlite.prepare('UPDATE instagib_market SET seller_net = ? WHERE id = ?');
  for (const o of sqlite.prepare(`SELECT id, seller_net FROM instagib_market WHERE seller_net <> '' AND length(seller_net) = 24`).all() as { id: number; seller_net: string }[]) set.run(keyed(o.seller_net), o.id);
})();

// A few at a time with a pause between, and fewer while a match is on.
const PAUSE_MS = 100;
export async function clearOldAddresses(now = Date.now()): Promise<void> {
  const before = now - ADDRESS_DAYS * DAY_MS;
  const done: string[] = [];
  for (const [what, sql] of Object.entries(CLEAR)) {
    const clear = sqlite.prepare(sql);
    let n = 0;
    for (;;) {
      const limit = matchIsLive() ? 25 : 200;
      const { changes } = clear.run({ before, limit });
      n += changes;
      if (changes < limit) break;
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
    done.push(`${n} ${what}`);
  }
  console.log(`[privacy] addresses older than ${ADDRESS_DAYS} days cleared: ${done.join(', ')}`);
}

export function startPrivacyClearing(): void {
  const run = (): void => {
    clearOldAddresses().catch((err) => console.error('[privacy] clearing addresses failed', err));
    try { dropOldMeetings(Date.now()); } catch (err) { console.error('[privacy] deleting old meetings failed', err); }
    try { dropOldReports(); } catch (err) { console.error('[privacy] deleting old reports failed', err); }
    try { dropOldErrors(); } catch (err) { console.error('[privacy] deleting old browser errors failed', err); }
    try { dropOldCopies(databasePath); } catch (err) { console.error('[privacy] deleting old copies failed', err); }
  };
  setTimeout(() => {
    run();
    setInterval(run, DAY_MS).unref();
  }, 5 * 60_000).unref(); // not while the server is starting
}
