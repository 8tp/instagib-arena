// The two tables behind reports and what staff do. Apart from the code that uses
// them, so that addresses.ts can clear them without importing it.
import { sqlite } from './sqlite';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_reports (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  at           INTEGER NOT NULL,
  reporter_id  TEXT NOT NULL DEFAULT '',  -- '' = a guest who owns nothing yet
  reporter_net TEXT NOT NULL DEFAULT '',  -- netHash (addresses.ts), for 90 days
  target_id    TEXT NOT NULL DEFAULT '',
  target_name  TEXT NOT NULL DEFAULT '',  -- as it was then
  target_net   TEXT NOT NULL DEFAULT '',
  reason       TEXT NOT NULL,
  weight       REAL NOT NULL,             -- a guest counts less
  facts        TEXT NOT NULL DEFAULT '{}',-- what the server saw (ReportFacts)
  closed_at    INTEGER NOT NULL DEFAULT 0,
  closed_by    TEXT NOT NULL DEFAULT '',
  outcome      TEXT NOT NULL DEFAULT '',  -- acted | nothing
  thanks       INTEGER NOT NULL DEFAULT 0 -- the letter to the reporter (instagib_inbox)
);
CREATE INDEX IF NOT EXISTS idx_reports_open ON instagib_reports(at) WHERE closed_at = 0;
CREATE INDEX IF NOT EXISTS idx_reports_closed ON instagib_reports(closed_at) WHERE closed_at > 0;
CREATE INDEX IF NOT EXISTS idx_reports_target ON instagib_reports(target_id, id);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON instagib_reports(reporter_id, at);
CREATE INDEX IF NOT EXISTS idx_reports_net ON instagib_reports(reporter_net, at) WHERE reporter_net <> '';
CREATE INDEX IF NOT EXISTS idx_reports_address ON instagib_reports(at) WHERE (reporter_net <> '' OR target_net <> '');

CREATE TABLE IF NOT EXISTS instagib_staff_actions (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  kind      TEXT NOT NULL,             -- src/game/staff-lists.ts
  reason    TEXT NOT NULL DEFAULT '',
  until     INTEGER NOT NULL DEFAULT 0,-- 0 = for good, or it has no length
  note      TEXT NOT NULL DEFAULT '',  -- for staff only
  prior     TEXT NOT NULL DEFAULT '{}',-- what an undo puts back
  done_by   TEXT NOT NULL,
  undone_at INTEGER NOT NULL DEFAULT 0,
  undone_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_staff_actions ON instagib_staff_actions(player_id, id);
`);

export const REPORT_DAYS = 180; // after it was closed
const old = sqlite.prepare('DELETE FROM instagib_reports WHERE closed_at > 0 AND closed_at < ?');
export const dropOldReports = (now = Date.now()): number => old.run(now - REPORT_DAYS * 86_400_000).changes;
