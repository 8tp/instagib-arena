// Times as staff read them: short, in their own time zone.
const DAY = 86_400_000;
export function ago(ts: number, now = Date.now()): string {
  if (!ts) return 'never';
  const m = (now - ts) / 60_000;
  if (m < 1) return 'now';
  if (m < 60) return `${Math.floor(m)} min ago`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} h ago`;
  if (m < 60 * 24 * 60) return `${Math.floor(m / 60 / 24)} d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export const at = (ts: number): string => new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const clock = (ts: number): string => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const span = (ms: number): string => {
  const m = Math.max(0, ms) / 60_000;
  return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)} min` : m < 60 * 24 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60 / 24)} days`;
};
// How old an account is: a new one says something about a report.
export const old = (made: number, now = Date.now()): string => (made ? (now - made < DAY ? 'made today' : `${span(now - made)} old`.replace(/^1 days/, '1 day')) : '');
export const until = (ts: number, now = Date.now()): string => (ts === 0 ? 'for good' : ts - now < 48 * 3_600_000 ? `${Math.max(1, Math.round((ts - now) / 3_600_000))} h more` : `until ${new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`);
