// A report on its way to the server: who, and one of four reasons. The question
// (Manners.tsx) and the killcam's list (KillReport.tsx) send the same.
import { apiFetch } from '../../backend';
import type { ReportAsk, ReportReason, ReportReply } from '../../game/moderation';
import type { SymbolName } from '../../kit';

export const REASONS: readonly [id: ReportReason, word: string, sym: SymbolName][] = [
  ['cheating', 'Cheating', 'target'],
  ['name', 'Name', 'name'],
  ['chat', 'Chat', 'chat'],
  ['leaving', 'Leaving or stalling', 'leave'],
];
const WHY_NOT: Partial<Record<string, string>> = { limit: 'Enough reports for today', gone: 'They are gone', away: 'No connection' };

// null: it's in. Otherwise why not.
export async function sendReport(ask: ReportAsk): Promise<string | null> {
  const r: ReportReply | { ok: false; error: 'away' } = await apiFetch('/api/report', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(ask),
  }).then((a) => a.json() as Promise<ReportReply>).catch(() => ({ ok: false, error: 'away' }));
  return r.ok ? null : WHY_NOT[r.error] ?? 'Not sent';
}
