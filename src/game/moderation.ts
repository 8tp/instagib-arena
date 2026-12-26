// Reporting somebody, and what staff can do about it: the words the game and the
// server share. Part of the first load, so only what a player's page needs; what
// staff see is in src/admin/people.ts.

export const REPORT_REASONS = ['cheating', 'name', 'chat', 'leaving'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
// `id`: who it was in this match (their connection). `name`: an account, from a card or a list.
export type ReportAsk = { reason: ReportReason; id?: string; name?: string };
export type ReportError = 'bad_request' | 'self' | 'bot' | 'gone' | 'limit';
export type ReportReply = { ok: true } | { ok: false; error: ReportError };

// Why staff did something.
export const ACTION_REASONS = [...REPORT_REASONS, 'matches', 'other'] as const;
export type ActionReason = (typeof ACTION_REASONS)[number];
// After "because of".
export const ABOUT: Record<ActionReason, string> = {
  cheating: 'cheating',
  name: 'your name',
  chat: 'what you wrote in chat',
  leaving: 'leaving or stalling matches',
  matches: 'arranged matches',
  other: 'breaking the rules',
};

export const SUPPORT = 'support@instagib.win';
// What somebody may not do for now. `until`: server clock, 0 = for good.
export type Restriction = { until: number; reason: ActionReason };
// (The server's messages carry it as `until` and `why`.)
export const restrictionIn = (m: { until?: number; why?: ActionReason }): Restriction | undefined => (m.why ? { until: m.until ?? 0, reason: m.why } : undefined);
export type Standing = { muted: Restriction | null; suspended: Restriction | null };
