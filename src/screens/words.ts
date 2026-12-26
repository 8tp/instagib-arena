// Times as the screens write them.
export function timeLeft(ms: number): string {
  const min = Math.max(1, Math.floor(ms / 60_000));
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h left`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} left`;
}

// "2:00 PM" today, "Friday, January 3, 2:00 PM" on any other day.
export function untilWords(at: number, now = Date.now()): string {
  const today = new Date(at).toDateString() === new Date(now).toDateString();
  return new Intl.DateTimeFormat('en-US', { ...(!today && { weekday: 'long', month: 'long', day: 'numeric' }), hour: 'numeric', minute: '2-digit' }).format(at);
}

const DAY_MS = 86_400_000;
export const longDay = (at: number): string => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
// How long ago something came: as a day once that is easier to read.
export function ago(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  if (ms < DAY_MS) return `${Math.floor(min / 60)} h ago`;
  const d = Math.floor(ms / DAY_MS);
  return d > 30 ? longDay(Date.now() - ms) : d === 1 ? 'Yesterday' : `${d} days ago`;
}

// Seconds of a run on the course, to the hundredth: 34.21, 1:04.50.
export const runSeconds = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}` : s.toFixed(2));

export function runTime(ms: number): string {
  const tenths = Math.round(ms / 100);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
